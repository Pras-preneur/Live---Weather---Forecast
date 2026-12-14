"""Weather Preparedness AI Service (FastAPI).

POST /api/v1/analyze   per-hazard risk for a location + forecast
GET  /api/v1/model-info  model card summary (algorithm, training data kind, metrics)
GET  /health
Phase 6 adds NVIDIA Nemotron explanations on top of /analyze output.
"""
from __future__ import annotations

import logging
import os
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, Header, HTTPException

from . import modeling
from . import llm
from .schemas import AnalyzeRequest, ExplainRequest
from .service import analyze

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper(), format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ai")
MODEL_DIR = os.getenv("MODEL_DIR", "models")
STATE: dict = {"models": None, "meta": None}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        STATE["models"], STATE["meta"] = modeling.load_or_train(
            MODEL_DIR, n=int(os.getenv("TRAIN_ROWS", "24000")), algo=os.getenv("ML_ALGORITHM", "sklearn"))
        log.info("Models ready: %s (%s, trained on %s)", STATE["meta"]["version"], STATE["meta"]["algorithm"], STATE["meta"]["trainedOn"])
    except Exception:  # keep the process up so /health can report the problem
        log.exception("Model initialisation failed")
    yield


app = FastAPI(title="Weather Preparedness AI Service", version="0.6.0", lifespan=lifespan)


def require_token(x_service_token: str | None = Header(default=None)) -> None:
    """Callers (the Node API) must present AI_SERVICE_TOKEN. It is optional only outside production."""
    expected = os.getenv("AI_SERVICE_TOKEN")
    if not expected and os.getenv("APP_ENV") == "production":
        raise HTTPException(status_code=503, detail="AI_SERVICE_TOKEN is not configured")
    if expected and not (x_service_token and secrets.compare_digest(x_service_token, expected)):
        raise HTTPException(status_code=401, detail="Invalid or missing service token")


@app.get("/health")
@app.get("/api/v1/health")
def health() -> dict:
    ready = STATE["models"] is not None
    return {
        "status": "ok" if ready else "degraded", "service": "weather-preparedness-ai", "phase": 6, "modelReady": ready,
        "modelVersion": (STATE["meta"] or {}).get("version"),
        "nvidiaKeyConfigured": bool(os.getenv("NVIDIA_API_KEY")),  # boolean only, never the key
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/v1/model-info", dependencies=[Depends(require_token)])
def model_info() -> dict:
    if not STATE["meta"]:
        raise HTTPException(status_code=503, detail="Model not ready")
    m = STATE["meta"]
    return {k: m[k] for k in ("version", "algorithm", "trainedAt", "trainedOn", "rows", "hazards", "levels", "features", "metrics", "caveat")}


@app.post("/api/v1/analyze", dependencies=[Depends(require_token)])
def analyze_endpoint(req: AnalyzeRequest) -> dict:
    if not STATE["models"]:
        raise HTTPException(status_code=503, detail="Model not ready")
    try:
        return analyze(req.model_dump(mode="python"), STATE["models"], STATE["meta"])
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


@app.post("/api/v1/explain", dependencies=[Depends(require_token)])
def explain_endpoint(req: ExplainRequest) -> dict:
    """Plain-language explanation of an analysis. Always succeeds: falls back to a template if the LLM fails."""
    return llm.explain(req.model_dump(mode="python"), req.language)
