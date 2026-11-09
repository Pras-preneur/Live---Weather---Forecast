"""Feature engineering: turns the API request (location + forecast) into one flat numeric row.

Pure functions, no I/O. Used identically for training data generation and for live /analyze
requests, so the model never sees a feature that is computed differently at serve time.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date
from typing import Any, Mapping, Sequence

HAZARDS = ["flood", "heavy_rainfall", "cyclone", "heatwave", "drought", "landslide"]
LEVELS = ["Low", "Moderate", "High", "Severe"]

FEATURES = [
    "temp_max_max", "temp_max_mean", "apparent_max", "temp_min_max",
    "precip_1d_max", "precip_3d_sum", "precip_5d_sum", "precip_prob_max",
    "gust_max", "wind_max", "humidity", "pressure", "precip_30d",
    "is_coastal", "is_hilly", "lat",
    "tag_flood", "tag_heavy_rainfall", "tag_cyclone", "tag_heatwave", "tag_drought", "tag_landslide",
    "month_sin", "month_cos",
]

# Plausible physical range for each continuous input. Values are clipped to it (and flagged) so one
# bad sensor value or an exotic request can't push a model far outside what it has seen.
RANGES = {
    "temp_max_max": (-10, 52), "temp_max_mean": (-10, 52), "apparent_max": (-15, 65), "temp_min_max": (-20, 36),
    "precip_1d_max": (0, 600), "precip_3d_sum": (0, 1200), "precip_5d_sum": (0, 1800), "precip_prob_max": (0, 100),
    "gust_max": (0, 250), "wind_max": (0, 200), "humidity": (0, 100), "pressure": (880, 1060), "precip_30d": (0, 3000),
    "lat": (5, 38),
}

# Typical 30-day rainfall (mm) by calendar month for India as a whole: a coarse climatology used ONLY
# when the caller cannot supply recent rainfall. Imputed values are flagged in `missingInputs`.
CLIMATOLOGY_30D = {1: 15, 2: 20, 3: 25, 4: 40, 5: 70, 6: 220, 7: 300, 8: 280, 9: 190, 10: 90, 11: 35, 12: 15}


@dataclass
class FeatureRow:
    values: dict[str, float]
    missing: list[str]      # inputs that were absent and imputed
    clipped: list[str]      # inputs that were out of range and clipped


def _nums(seq: Sequence[Mapping[str, Any]] | None, key: str, n: int | None = None) -> list[float]:
    out = []
    for d in (seq or [])[:n]:
        v = d.get(key) if isinstance(d, Mapping) else getattr(d, key, None)
        if isinstance(v, (int, float)) and math.isfinite(v):
            out.append(float(v))
    return out


def _max(xs: list[float], default: float | None = None) -> float | None:
    return max(xs) if xs else default


def build_features(
    *, lat: float, is_coastal: bool, is_hilly: bool, hazard_tags: Sequence[str],
    daily: Sequence[Mapping[str, Any]], current: Mapping[str, Any] | None = None,
    precip_30d: float | None = None, on: date | None = None,
) -> FeatureRow:
    current = current or {}
    missing: list[str] = []
    day = on or date.today()

    tmax = _nums(daily, "tempMaxC", 5)
    tmin = _nums(daily, "tempMinC", 5)
    app = _nums(daily, "apparentTempMaxC", 5)
    rain = _nums(daily, "precipitationMm", 5)
    prob = _nums(daily, "precipitationProbabilityPct", 5)
    gust = _nums(daily, "windGustMaxKmh", 5)
    wind = _nums(daily, "windSpeedMaxKmh", 5)
    if not (tmax or rain):
        raise ValueError("daily forecast with temperature or precipitation is required")

    cur_t = current.get("temperatureC")
    raw: dict[str, float | None] = {
        "temp_max_max": _max(tmax, cur_t),
        "temp_max_mean": (sum(tmax) / len(tmax)) if tmax else cur_t,
        "apparent_max": _max(app, _max(tmax, cur_t)),
        "temp_min_max": _max(tmin),
        "precip_1d_max": _max(rain, 0.0),
        "precip_3d_sum": sum(rain[:3]) if rain else 0.0,
        "precip_5d_sum": sum(rain[:5]) if rain else 0.0,
        "precip_prob_max": _max(prob),
        "gust_max": _max(gust, current.get("windGustKmh")),
        "wind_max": _max(wind, current.get("windSpeedKmh")),
        "humidity": current.get("humidityPct"),
        "pressure": current.get("pressureHpa"),
        "precip_30d": precip_30d,
        "lat": lat,
    }
    defaults = {"temp_min_max": (raw["temp_max_mean"] or 30) - 9, "precip_prob_max": 30.0, "gust_max": 20.0, "wind_max": 12.0,
                "humidity": 60.0, "pressure": 1008.0, "precip_30d": float(CLIMATOLOGY_30D[day.month]),
                "temp_max_max": 30.0, "temp_max_mean": 30.0, "apparent_max": 30.0}
    clipped: list[str] = []
    values: dict[str, float] = {}
    for k in ["temp_max_max", "temp_max_mean", "apparent_max", "temp_min_max", "precip_1d_max", "precip_3d_sum", "precip_5d_sum",
              "precip_prob_max", "gust_max", "wind_max", "humidity", "pressure", "precip_30d", "lat"]:
        v = raw[k]
        if v is None or not math.isfinite(v):
            v = defaults[k]
            missing.append(k)
        lo, hi = RANGES[k]
        if v < lo or v > hi:
            clipped.append(k)
            v = min(hi, max(lo, v))
        values[k] = float(v)
    values["is_coastal"] = 1.0 if is_coastal else 0.0
    values["is_hilly"] = 1.0 if is_hilly else 0.0
    tags = set(hazard_tags or [])
    for h in HAZARDS:
        values[f"tag_{h}"] = 1.0 if h in tags else 0.0
    ang = 2 * math.pi * (day.month - 0.5) / 12
    values["month_sin"], values["month_cos"] = math.sin(ang), math.cos(ang)
    return FeatureRow(values=values, missing=missing, clipped=clipped)


def to_vector(values: Mapping[str, float]) -> list[float]:
    return [float(values[k]) for k in FEATURES]
