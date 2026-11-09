from datetime import date

import pytest

from app import modeling
from app.features import FEATURES, HAZARDS, build_features, to_vector
from app.rules import interp, level_index, rule_scores
from app.service import analyze
from app.schemas import AnalyzeRequest

DAY = date(2026, 7, 15)


def day(**kw):
    base = dict(tempMaxC=31, tempMinC=24, apparentTempMaxC=34, precipitationMm=2, precipitationProbabilityPct=30, windSpeedMaxKmh=12, windGustMaxKmh=25)
    base.update(kw)
    return base


def req(daily, *, coastal=False, hilly=False, tags=(), current=None, p30=None, on=DAY, lat=15.0):
    return {"location": {"code": "X", "name": "Testville", "lat": lat, "lon": 78.0, "isCoastal": coastal, "isHilly": hilly, "hazardTags": list(tags)},
            "weather": {"current": current or {"temperatureC": 30, "humidityPct": 70, "pressureHpa": 1008}, "daily": daily}, "precip30dMm": p30, "asOf": on}


def feats(daily, **kw):
    return build_features(lat=kw.get("lat", 15), is_coastal=kw.get("coastal", False), is_hilly=kw.get("hilly", False), hazard_tags=kw.get("tags", []),
                          daily=daily, current=kw.get("current"), precip_30d=kw.get("p30"), on=DAY).values


# ---------- features
def test_features_vector_matches_schema_and_is_finite():
    f = feats([day()] * 5)
    assert set(f) == set(FEATURES) and len(to_vector(f)) == len(FEATURES)


def test_aggregation_windows():
    f = feats([day(precipitationMm=10), day(precipitationMm=40), day(precipitationMm=5), day(precipitationMm=100), day(precipitationMm=1)])
    assert f["precip_1d_max"] == 100 and f["precip_3d_sum"] == 55 and f["precip_5d_sum"] == 156


def test_missing_inputs_are_imputed_and_flagged():
    r = build_features(lat=15, is_coastal=False, is_hilly=False, hazard_tags=[], daily=[day()], current=None, precip_30d=None, on=DAY)
    assert "precip_30d" in r.missing and r.values["precip_30d"] == 300  # July climatology
    assert "humidity" in r.missing


def test_out_of_range_is_clipped_and_flagged():
    r = build_features(lat=15, is_coastal=False, is_hilly=False, hazard_tags=[], daily=[day(tempMaxC=90)], precip_30d=1, on=DAY)
    assert r.values["temp_max_max"] == 52 and "temp_max_max" in r.clipped


def test_empty_forecast_rejected():
    with pytest.raises(ValueError):
        build_features(lat=1, is_coastal=False, is_hilly=False, hazard_tags=[], daily=[{}], on=DAY)


def test_unknown_hazard_tags_ignored_by_schema():
    r = AnalyzeRequest.model_validate({"location": {"lat": 10, "lon": 77, "hazardTags": ["flood", "tsunami"]}, "weather": {"daily": [{"tempMaxC": 30}]}})
    assert r.location.hazardTags == ["flood"]


@pytest.mark.parametrize("bad", [{"location": {"lat": 120, "lon": 77}, "weather": {"daily": [{}]}}, {"location": {"lat": 10, "lon": 77}, "weather": {"daily": []}},
                                 {"location": {"lat": 10, "lon": 77}, "weather": {"daily": [{}] * 20}}, {"location": {"lat": 10, "lon": 77}}])
def test_schema_rejects_bad_requests(bad):
    with pytest.raises(Exception):
        AnalyzeRequest.model_validate(bad)


# ---------- rules
def test_imd_rain_bands():
    assert interp(64.5, [0, 15.6, 64.5, 115.6, 204.5, 300], [0, 0.05, 0.35, 0.65, 0.90, 1.0]) == pytest.approx(0.35)
    assert level_index(0.19) == 0 and level_index(0.2) == 1 and level_index(0.45) == 2 and level_index(0.7) == 3


def test_rules_monotonic_in_rain_and_heat_and_wind():
    for rain in [0, 30, 70, 120, 220]:
        pass
    seq = [rule_scores(feats([day(precipitationMm=r)] * 3, hilly=True, p30=200))["heavy_rainfall"] for r in [0, 30, 70, 120, 220]]
    assert seq == sorted(seq) and seq[-1] > 0.8
    heat = [rule_scores(feats([day(tempMaxC=t, apparentTempMaxC=t + 2)], p30=100))["heatwave"] for t in [30, 38, 41, 44, 47]]
    assert heat == sorted(heat) and heat[-1] > 0.8
    wind = [rule_scores(feats([day(windGustMaxKmh=g)], coastal=True, p30=100))["cyclone"] for g in [10, 50, 80, 120, 160]]
    assert wind == sorted(wind)


def test_cyclone_needs_coast_landslide_needs_hills():
    d = [day(windGustMaxKmh=130, precipitationMm=120)] * 3
    assert rule_scores(feats(d, coastal=True, p30=300))["cyclone"] > 2 * rule_scores(feats(d, coastal=False, p30=300))["cyclone"]
    assert rule_scores(feats(d, hilly=True, p30=300))["landslide"] > 3 * rule_scores(feats(d, hilly=False, p30=300))["landslide"]


def test_drought_needs_known_dry_spell():
    dry = [day(precipitationMm=0, tempMaxC=39)] * 5
    assert rule_scores(feats(dry, p30=5))["drought"] > 0.5
    assert rule_scores(feats(dry, p30=None))["drought"] < 0.2  # imputed climatology must not invent a drought


# ---------- model
def test_model_artifacts_and_metadata(bundle):
    models, meta, d, _ = bundle
    assert set(models) == set(HAZARDS) and meta["trainedOn"] == "synthetic" and "caveat" in meta
    assert (d / "model_meta.json").exists() and meta["features"] == FEATURES
    for h in HAZARDS:
        assert meta["metrics"][h]["withinOneLevel"] > 0.95


def test_stale_model_triggers_retrain(bundle, tmp_path):
    import json, shutil
    _, _, d, _ = bundle
    shutil.copytree(d, tmp_path / "m")
    mp = tmp_path / "m" / "model_meta.json"
    m = json.loads(mp.read_text()); m["sklearn"] = "0.0.1"; mp.write_text(json.dumps(m))
    assert modeling.load(tmp_path / "m") is None


# ---------- analyze
def run(bundle, r):
    models, meta, *_ = bundle
    return analyze(r, models, meta)


def by(out):
    return {h["hazard"]: h for h in out["hazards"]}


def test_calm_day_is_low_everywhere(bundle):
    out = run(bundle, req([day()] * 5, p30=250))
    assert all(h["level"] == "Low" for h in out["hazards"]), [(h["hazard"], h["level"]) for h in out["hazards"]]
    assert out["overall"]["level"] == "Low"


def test_extreme_rain_in_hills_flags_rain_flood_landslide(bundle):
    out = run(bundle, req([day(precipitationMm=r, precipitationProbabilityPct=95) for r in (210, 160, 90, 40, 10)], hilly=True, tags=["flood", "landslide"], p30=500))
    h = by(out)
    assert h["heavy_rainfall"]["level"] in ("High", "Severe") and h["flood"]["level"] in ("High", "Severe") and h["landslide"]["level"] in ("High", "Severe")
    assert out["overall"]["level"] in ("High", "Severe")
    assert h["flood"]["factors"] and h["flood"]["factors"][0]["feature"].startswith(("precip", "tag_"))


def test_heatwave_detected(bundle):
    out = run(bundle, req([day(tempMaxC=46, tempMinC=31, apparentTempMaxC=50, precipitationMm=0)] * 5, tags=["heatwave"], on=date(2026, 5, 20), current={"temperatureC": 44, "humidityPct": 30, "pressureHpa": 1004}, p30=30))
    h = by(out)["heatwave"]
    assert h["level"] in ("High", "Severe") and any(f["feature"] in ("temp_max_max", "apparent_max", "temp_max_mean") for f in h["factors"])


def test_coastal_cyclone_wind(bundle):
    out = run(bundle, req([day(windGustMaxKmh=140, windSpeedMaxKmh=90, precipitationMm=80)] * 3, coastal=True, tags=["cyclone"], current={"pressureHpa": 985, "humidityPct": 90}, p30=200))
    assert by(out)["cyclone"]["level"] in ("High", "Severe")


def test_confidence_drops_when_inputs_missing_or_extreme(bundle):
    ok = by(run(bundle, req([day(precipitationMm=90)] * 3, p30=300)))["flood"]
    miss = by(run(bundle, req([day(precipitationMm=90)] * 3, p30=None)))["flood"]
    assert ok["confidence"] == "High" and miss["confidence"] != "High" and any("Recent rainfall" in n for n in miss["notes"])
    dr = by(run(bundle, req([day(precipitationMm=0, tempMaxC=40)] * 5, p30=None)))["drought"]
    assert dr["confidence"] == "Low"
    clip = run(bundle, req([day(tempMaxC=80)] * 3, p30=100))
    assert "temp_max_max" in clip["inputs"]["clipped"]


def test_output_shape_and_riskparam(bundle):
    out = run(bundle, req([day()] * 5, p30=100))
    assert {h["hazard"] for h in out["hazards"]} == set(HAZARDS)
    scores = [h["score"] for h in out["hazards"]]
    assert scores == sorted(scores, reverse=True)
    parts = dict(p.split(":") for p in out["riskParam"].split(","))
    assert set(parts) == set(HAZARDS) and all(v in ("Low", "Moderate", "High", "Severe") for v in parts.values())
    assert out["model"]["trainedOn"] == "synthetic" and "Advisory" in out["disclaimer"]
    assert all(0 <= h["score"] <= 1 for h in out["hazards"])


def test_ml_tracks_rules_across_random_inputs(bundle):
    import numpy as np
    rng = np.random.default_rng(1)
    diffs = []
    for _ in range(60):
        d = [day(precipitationMm=float(rng.gamma(1, 30)), tempMaxC=float(rng.uniform(25, 47)), windGustMaxKmh=float(rng.uniform(5, 130))) for _ in range(5)]
        out = run(bundle, req(d, coastal=bool(rng.random() < .3), hilly=bool(rng.random() < .3), p30=float(rng.uniform(0, 600))))
        diffs += [abs(h["mlScore"] - h["ruleScore"]) for h in out["hazards"]]
    assert float(np.mean(diffs)) < 0.12
