"""HTTP layer. Needs fastapi + httpx (installed from requirements.txt); skipped where they are absent."""
import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")
from fastapi.testclient import TestClient  # noqa: E402

BODY = {"location": {"code": "IN-KA", "name": "Karnataka", "lat": 12.9, "lon": 77.5, "isHilly": True, "hazardTags": ["flood"]},
        "weather": {"current": {"temperatureC": 27, "humidityPct": 80, "pressureHpa": 1008}, "daily": [{"tempMaxC": 29, "tempMinC": 22, "precipitationMm": 120, "precipitationProbabilityPct": 90, "windGustMaxKmh": 40}] * 3},
        "precip30dMm": 300}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("MODEL_DIR", str(tmp_path))
    monkeypatch.setenv("TRAIN_ROWS", "3000")
    import importlib
    import app.main as m
    importlib.reload(m)
    with TestClient(m.app) as c:
        yield c


def test_health_and_analyze(client):
    h = client.get("/health").json()
    assert h["modelReady"] and h["status"] == "ok"
    r = client.post("/api/v1/analyze", json=BODY)
    assert r.status_code == 200 and r.json()["hazards"] and "riskParam" in r.json()
    assert client.get("/api/v1/model-info").json()["trainedOn"] == "synthetic"


def test_validation_and_token(client, monkeypatch):
    assert client.post("/api/v1/analyze", json={"location": {"lat": 999, "lon": 1}, "weather": {"daily": []}}).status_code == 422
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret-token")
    assert client.post("/api/v1/analyze", json=BODY).status_code == 401
    assert client.post("/api/v1/analyze", json=BODY, headers={"x-service-token": "wrong"}).status_code == 401
    assert client.post("/api/v1/analyze", json=BODY, headers={"x-service-token": "secret-token"}).status_code == 200
    assert client.get("/health").status_code == 200  # health stays open for orchestrators


def test_explain_endpoint_falls_back_without_key(client, monkeypatch):
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    body = {"place": "Karnataka", "language": "en", "analysis": {"overall": {"level": "High", "hazard": "flood"}, "hazards": [{"hazard": "flood", "level": "High", "confidence": "High", "factors": [], "notes": []}]}}
    r = client.post("/api/v1/explain", json=body)
    assert r.status_code == 200 and r.json()["source"] == "template" and r.json()["whatToDo"]
    assert client.post("/api/v1/explain", json={**body, "language": "fr"}).status_code == 422
    assert client.post("/api/v1/explain", json={"analysis": {"overall": {"level": "Extreme", "hazard": "x"}, "hazards": []}}).status_code == 422


def test_production_requires_token(client, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    assert client.post("/api/v1/analyze", json=BODY).status_code == 503
    assert client.get("/health").status_code == 200
