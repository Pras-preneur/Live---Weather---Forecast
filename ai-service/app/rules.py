"""Transparent rule-based hazard scores (0..1).

Two jobs:
  1. the fallback / sanity baseline that ML output is compared with, and
  2. the "teacher" that labels the synthetic training set (see synthetic.py), because no labelled
     disaster-outcome dataset ships with this project. Thresholds follow public IMD categories where one
     exists (24 h rainfall bands, heat-wave temperature criteria, wind/cyclone categories); the
     susceptibility weights are judgement calls and are documented in docs/model-card.md.
"""
from __future__ import annotations

import numpy as np

LEVEL_CUTS = (0.20, 0.45, 0.70)  # score -> Low / Moderate / High / Severe


def interp(x, xs, ys):
    return float(np.interp(x, xs, ys))


def level_index(score: float) -> int:
    return int(sum(score >= c for c in LEVEL_CUTS))


def _clip01(v: float) -> float:
    return float(min(1.0, max(0.0, v)))


def heavy_rainfall(f: dict) -> float:
    # IMD 24 h bands: heavy 64.5, very heavy 115.6, extremely heavy 204.5 mm
    base = interp(f["precip_1d_max"], [0, 15.6, 64.5, 115.6, 204.5, 300], [0, 0.05, 0.35, 0.65, 0.90, 1.0])
    conf = 0.85 + 0.15 * f["precip_prob_max"] / 100
    return _clip01(base * conf * (1 + 0.08 * f["tag_heavy_rainfall"] + 0.05 * f["is_hilly"]))


def flood(f: dict) -> float:
    base = interp(f["precip_3d_sum"], [0, 50, 150, 300, 500], [0, 0.10, 0.40, 0.75, 1.0])
    wet_ground = interp(f["precip_30d"], [0, 150, 400, 800], [0, 0.0, 0.08, 0.18])
    return _clip01(base * (1 + 0.30 * f["tag_flood"] + 0.12 * f["is_coastal"]) + wet_ground * (base > 0.05))


def cyclone(f: dict) -> float:
    wind = interp(f["gust_max"], [0, 40, 60, 90, 120, 180], [0, 0.05, 0.25, 0.55, 0.80, 1.0])
    low_p = interp(f["pressure"], [980, 990, 1000, 1008], [0.35, 0.20, 0.08, 0.0])
    exposure = 1.0 if f["is_coastal"] else 0.35
    return _clip01((wind + low_p * (wind > 0.1)) * exposure * (1 + 0.12 * f["tag_cyclone"]))


def heatwave(f: dict) -> float:
    t = max(f["temp_max_max"], 0.85 * f["temp_max_max"] + 0.15 * f["apparent_max"])
    base = interp(t, [30, 37, 40, 43, 45, 48], [0, 0.10, 0.35, 0.65, 0.85, 1.0])
    warm_night = 0.08 * (f["temp_min_max"] >= 30)
    humid = 0.06 * (f["humidity"] >= 60 and f["temp_max_max"] >= 36)
    return _clip01(base * (1 + 0.10 * f["tag_heatwave"]) + warm_night * (base > 0.1) + humid * (base > 0.1))


def drought(f: dict) -> float:
    # Needs a recent-rainfall figure; with an imputed climatological value the deficit is ~0, so the
    # score stays low rather than inventing a drought.
    from .features import CLIMATOLOGY_30D  # local import avoids a cycle at module load
    ang = float(np.arctan2(f["month_sin"], f["month_cos"])) % (2 * np.pi)
    month = int(round(ang * 12 / (2 * np.pi) + 0.5)) % 12 or 12
    expected = CLIMATOLOGY_30D[month]
    deficit = 1 - min(1.0, f["precip_30d"] / max(expected, 30.0))
    dry_ahead = 1 - min(1.0, f["precip_5d_sum"] / 25.0)
    hot = interp(f["temp_max_mean"], [30, 35, 40], [0, 0.5, 1.0])
    base = 0.55 * deficit + 0.25 * dry_ahead + 0.20 * hot
    return _clip01((base - 0.35) / 0.55 * (1 + 0.25 * f["tag_drought"]))


def landslide(f: dict) -> float:
    base = interp(f["precip_3d_sum"], [0, 60, 120, 250, 400], [0, 0.10, 0.40, 0.80, 1.0])
    wet_ground = interp(f["precip_30d"], [0, 200, 500], [0, 0.05, 0.20])
    exposure = 1.0 if f["is_hilly"] else 0.12
    return _clip01((base + wet_ground * (base > 0.05)) * exposure * (1 + 0.20 * f["tag_landslide"]))


RULES = {"flood": flood, "heavy_rainfall": heavy_rainfall, "cyclone": cyclone, "heatwave": heatwave, "drought": drought, "landslide": landslide}


def rule_scores(f: dict) -> dict[str, float]:
    return {h: fn(f) for h, fn in RULES.items()}
