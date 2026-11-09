"""Synthetic training data.

IMPORTANT: there is no labelled disaster-outcome dataset in this repository. This module simulates
plausible weather/location situations and labels them with the transparent rules in rules.py plus noise
(so the learned model is not a bit-for-bit copy of the rules). The resulting models therefore capture
the rules' behaviour and smooth over their hard edges; they are NOT validated against real events.
Every model artefact is stamped `trainedOn: synthetic` and the API surfaces it.
To use real data, replace `generate()` with a loader that returns the same columns + a `level` label.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .features import FEATURES, HAZARDS, CLIMATOLOGY_30D
from .rules import RULES, level_index


def generate(n: int = 24000, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    month = rng.integers(1, 13, n)
    ang = 2 * np.pi * (month - 0.5) / 12
    monsoon = np.isin(month, [6, 7, 8, 9])
    pre_monsoon = np.isin(month, [3, 4, 5, 6])
    cyc_season = np.isin(month, [4, 5, 6, 10, 11, 12])

    lat = rng.uniform(7, 36, n)
    is_coastal = rng.random(n) < 0.28
    is_hilly = (rng.random(n) < 0.22) | (lat > 29)
    tags = {h: (rng.random(n) < p) for h, p in
            zip(HAZARDS, [0.35, 0.40, 0.18, 0.35, 0.30, 0.28])}
    tags["cyclone"] &= is_coastal
    tags["landslide"] &= is_hilly | (rng.random(n) < 0.05)

    # "Regime" per row: calm, wet spell, extreme rain, heat event, cyclone-like wind. Mixing regimes
    # guarantees the rarer Severe cases are present in training (real data would be far more skewed).
    regime = rng.choice(5, n, p=[0.42, 0.22, 0.12, 0.14, 0.10])
    clim = np.array([CLIMATOLOGY_30D[m] for m in month], dtype=float)

    base_rain = np.where(monsoon, rng.gamma(1.2, 14, n), rng.gamma(0.5, 5, n))
    r1 = np.where(regime == 1, base_rain * rng.uniform(2, 5, n), base_rain)
    r1 = np.where(regime == 2, rng.uniform(60, 320, n), r1)
    r1 = np.where(regime == 4, r1 + rng.gamma(1.5, 10, n) * is_coastal, r1)
    rain_days = rng.dirichlet(np.ones(5), n) * (r1[:, None] * rng.uniform(1.0, 3.2, n)[:, None])
    rain_days[:, 0] = np.maximum(rain_days[:, 0], r1 * 0.9)
    r_series = rain_days
    precip_1d = r_series.max(1)
    precip_3 = r_series[:, :3].sum(1)
    precip_5 = r_series.sum(1)
    prob = np.clip(20 + precip_1d * 1.2 + rng.normal(0, 12, n), 0, 100)

    heat_base = np.where(pre_monsoon, rng.normal(37, 3.5, n), rng.normal(31, 4, n))
    heat_base = np.where(regime == 3, rng.normal(43.5, 2.8, n), heat_base)
    heat_base -= np.where(is_hilly, 6, 0) + np.where(lat > 28, 3, 0)
    heat_base -= np.clip(precip_1d / 12, 0, 6)
    tmax_max = np.clip(heat_base + rng.normal(0, 1.2, n), 5, 50)
    tmax_mean = np.clip(tmax_max - rng.uniform(0.2, 2.5, n), 3, 50)
    apparent = tmax_max + np.clip((rng.uniform(25, 90, n) - 50) / 12, -1, 4)
    tmin_max = np.clip(tmax_mean - rng.uniform(6, 14, n), -5, 33)

    gust = np.clip(rng.gamma(2.2, 11, n), 3, 140)
    gust = np.where((regime == 4) & is_coastal & cyc_season, rng.uniform(55, 190, n), gust)
    wind = np.clip(gust * rng.uniform(0.4, 0.7, n), 1, 120)
    humidity = np.clip(rng.normal(np.where(monsoon, 82, 52), 14, n), 8, 100)
    pressure = np.clip(rng.normal(1008, 4, n) - np.where((regime == 4) & is_coastal, rng.uniform(4, 28, n), 0), 940, 1030)

    wet30 = clim * rng.gamma(2.5, 0.4, n) * np.where(regime == 1, 1.6, 1.0) + precip_5 * 0.5
    dry = rng.random(n) < 0.18  # prolonged-dry situations
    wet30 = np.where(dry, clim * rng.uniform(0.0, 0.35, n), wet30)
    precip_5 = np.where(dry, precip_5 * 0.1, precip_5)

    df = pd.DataFrame({
        "temp_max_max": tmax_max, "temp_max_mean": tmax_mean, "apparent_max": apparent, "temp_min_max": tmin_max,
        "precip_1d_max": precip_1d, "precip_3d_sum": precip_3, "precip_5d_sum": precip_5, "precip_prob_max": prob,
        "gust_max": gust, "wind_max": wind, "humidity": humidity, "pressure": pressure, "precip_30d": wet30,
        "is_coastal": is_coastal.astype(float), "is_hilly": is_hilly.astype(float), "lat": lat,
        **{f"tag_{h}": tags[h].astype(float) for h in HAZARDS},
        "month_sin": np.sin(ang), "month_cos": np.cos(ang),
    })[FEATURES]

    rows = df.to_dict("records")
    for h, fn in RULES.items():
        teacher = np.array([fn(r) for r in rows])
        noisy = np.clip(teacher + rng.normal(0, 0.07, n), 0, 1)  # label noise: the world is not the rulebook
        df[f"level_{h}"] = [level_index(v) for v in noisy]
        df[f"rule_{h}"] = teacher
    return df
