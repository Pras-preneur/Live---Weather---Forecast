"""Turns a request into a risk analysis: features -> per-hazard ML score, rule score, blended level,
confidence, and the factors that drove the result (for the explanation layer in Phase 6)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import numpy as np

from .features import FEATURES, HAZARDS, LEVELS, build_features, to_vector
from .modeling import expected_score
from .rules import LEVEL_CUTS, level_index, rule_scores

ML_WEIGHT = 0.6  # blended score = 0.6 * ML + 0.4 * rules; rules anchor the extremes, ML smooths the edges
DISAGREE = 0.30

# (label, unit, kind). kind: "num" shows value + unit, "flag" is a yes/no property of the place.
FACTOR_TEXT = {
    "precip_1d_max": ("Heaviest one-day forecast rain", "mm", "num"), "precip_3d_sum": ("Forecast rain over 3 days", "mm", "num"),
    "precip_5d_sum": ("Forecast rain over 5 days", "mm", "num"), "precip_prob_max": ("Highest chance of rain", "%", "num"),
    "precip_30d": ("Rain in the last 30 days", "mm", "num"), "temp_max_max": ("Highest forecast temperature", "°C", "num"),
    "temp_max_mean": ("Average forecast daytime temperature", "°C", "num"), "apparent_max": ("Highest 'feels like' temperature", "°C", "num"),
    "temp_min_max": ("Warmest forecast night", "°C", "num"), "gust_max": ("Strongest forecast wind gust", "km/h", "num"),
    "wind_max": ("Strongest forecast sustained wind", "km/h", "num"), "humidity": ("Humidity", "%", "num"), "pressure": ("Air pressure", "hPa", "num"),
    "is_coastal": ("Coastal location", "", "flag"), "is_hilly": ("Hilly / mountainous terrain", "", "flag"),
    "tag_flood": ("Area is flood-prone", "", "flag"), "tag_heavy_rainfall": ("Area gets heavy-rain events", "", "flag"),
    "tag_cyclone": ("Area is cyclone-prone", "", "flag"), "tag_heatwave": ("Area is heat-wave-prone", "", "flag"),
    "tag_drought": ("Area is drought-prone", "", "flag"), "tag_landslide": ("Area is landslide-prone", "", "flag"),
}
# Inputs a hazard actually depends on for its confidence (missing => lower confidence).
NEEDS = {"flood": ["precip_30d"], "landslide": ["precip_30d"], "drought": ["precip_30d"], "cyclone": ["pressure", "gust_max"], "heatwave": ["humidity"], "heavy_rainfall": []}


def _level_from_score(score: float) -> str:
    return LEVELS[level_index(score)]


def _factors(clf, row: np.ndarray, medians: np.ndarray, base_score: float, values: dict[str, float], top: int = 3) -> list[dict[str, Any]]:
    """Occlusion: reset one input at a time to its training median and see how much the score falls."""
    variants = []
    idx = [i for i, k in enumerate(FEATURES) if k in FACTOR_TEXT]
    for i in idx:
        r = row.copy()
        r[i] = 0.0 if FACTOR_TEXT[FEATURES[i]][2] == "flag" else medians[i]
        variants.append(r)
    scores = expected_score(clf.predict_proba(np.vstack(variants)), clf.classes_)
    out = []
    for i, s in zip(idx, scores):
        k = FEATURES[i]
        drop = float(base_score - s)
        label, unit, kind = FACTOR_TEXT[k]
        v = values[k]
        if drop < 0.03 or (kind == "flag" and v < 0.5):
            continue
        out.append({"feature": k, "label": label, "value": (None if kind == "flag" else round(v, 1)), "unit": unit, "impact": round(drop, 3)})
    out.sort(key=lambda d: -d["impact"])
    return out[:top]


def analyze(req: dict[str, Any], models: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    loc, wx = req["location"], req["weather"]
    row = build_features(
        lat=loc["lat"], is_coastal=bool(loc.get("isCoastal")), is_hilly=bool(loc.get("isHilly")), hazard_tags=loc.get("hazardTags") or [],
        daily=wx["daily"], current=wx.get("current"), precip_30d=req.get("precip30dMm"), on=req.get("asOf"),
    )
    vec = np.array(to_vector(row.values), dtype=float)
    medians = np.array([meta["medians"][k] for k in FEATURES], dtype=float)
    rules = rule_scores(row.values)
    hazards = []
    for h in HAZARDS:
        clf = models[h]
        ml = float(expected_score(clf.predict_proba(vec.reshape(1, -1)), clf.classes_)[0])
        rs = float(rules[h])
        score = ML_WEIGHT * ml + (1 - ML_WEIGHT) * rs
        notes, conf = [], 2  # 2 High, 1 Medium, 0 Low
        miss = [m for m in NEEDS[h] if m in row.missing]
        if miss:
            conf -= 2 if h == "drought" else 1
            notes.append("Recent rainfall was not available, so a typical value for the month was assumed." if "precip_30d" in miss else f"Some inputs were missing ({', '.join(miss)}); typical values were assumed.")
        if abs(ml - rs) > DISAGREE:
            conf -= 1
            notes.append("The statistical model and the rule-based check disagree; treat this level with extra caution.")
        if row.clipped:
            conf -= 1
            notes.append("Some inputs were outside the usual range and were limited.")
        hazards.append({
            "hazard": h, "level": _level_from_score(score), "score": round(score, 3), "mlScore": round(ml, 3), "ruleScore": round(rs, 3),
            "confidence": ["Low", "Medium", "High"][max(0, conf)], "notes": notes,
            "factors": _factors(clf, vec, medians, ml, row.values) if score >= LEVEL_CUTS[0] else [],
        })
    ranked = sorted(hazards, key=lambda d: -d["score"])
    top = ranked[0]
    return {
        "location": {k: loc.get(k) for k in ("code", "name", "lat", "lon")},
        "generatedAt": datetime.now(timezone.utc).isoformat(), "validFor": "the next 5 days",
        "overall": {"level": top["level"], "hazard": top["hazard"], "score": top["score"]},
        "hazards": ranked,
        "riskParam": ",".join(f"{d['hazard']}:{d['level']}" for d in ranked),
        "inputs": {"missing": row.missing, "clipped": row.clipped, "features": {k: round(v, 2) for k, v in row.values.items()}},
        "model": {"version": meta["version"], "algorithm": meta["algorithm"], "trainedOn": meta["trainedOn"], "trainedAt": meta["trainedAt"]},
        "disclaimer": "Advisory information only. This is a statistical estimate, not an official warning. Always follow official IMD / NDMA / local authority warnings.",
    }
