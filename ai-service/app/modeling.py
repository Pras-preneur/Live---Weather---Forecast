"""Training, persistence and loading of the per-hazard models."""
from __future__ import annotations

import json
import logging
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score, cohen_kappa_score, f1_score
from sklearn.model_selection import train_test_split

from .features import FEATURES, HAZARDS, LEVELS
from .rules import RULES
from .synthetic import generate

log = logging.getLogger("ai.model")
MODEL_VERSION = "1.0.0"


def make_classifier(algo: str, seed: int):
    """sklearn HistGradientBoosting by default; XGBoost / LightGBM when installed and requested."""
    algo = (algo or "sklearn").lower()
    if algo == "xgboost":
        try:
            from xgboost import XGBClassifier
            return "xgboost", XGBClassifier(n_estimators=250, max_depth=5, learning_rate=0.08, subsample=0.9, objective="multi:softprob", random_state=seed, n_jobs=2)
        except ImportError:
            log.warning("xgboost not installed; using scikit-learn")
    if algo == "lightgbm":
        try:
            from lightgbm import LGBMClassifier
            return "lightgbm", LGBMClassifier(n_estimators=250, num_leaves=24, learning_rate=0.08, subsample=0.9, random_state=seed, n_jobs=2, verbose=-1)
        except ImportError:
            log.warning("lightgbm not installed; using scikit-learn")
    return "sklearn", HistGradientBoostingClassifier(max_iter=220, learning_rate=0.08, max_depth=6, l2_regularization=0.5, random_state=seed, early_stopping=False)


def expected_score(proba: np.ndarray, classes: np.ndarray) -> np.ndarray:
    """Probability-weighted risk in 0..1 (level midpoints), robust to classes missing from training."""
    mid = {0: 0.10, 1: 0.33, 2: 0.58, 3: 0.88}
    return sum(proba[:, i] * mid[int(c)] for i, c in enumerate(classes))


def train(n: int = 24000, seed: int = 7, algo: str = "sklearn", out_dir: str | Path = "models") -> dict[str, Any]:
    t0 = time.time()
    df = generate(n, seed)
    X = df[FEATURES].to_numpy(dtype=float)
    models, metrics = {}, {}
    used = algo
    for h in HAZARDS:
        y = df[f"level_{h}"].to_numpy()
        Xtr, Xte, ytr, yte, _, rte = train_test_split(X, y, df[f"rule_{h}"].to_numpy(), test_size=0.2, random_state=seed, stratify=y if np.bincount(y).min() >= 2 else None)
        used, clf = make_classifier(algo, seed)
        if used in ("xgboost", "lightgbm"):  # these need contiguous class ids
            present = np.unique(ytr)
            if len(present) != 4:
                used, clf = make_classifier("sklearn", seed)
        clf.fit(Xtr, ytr)
        pred = clf.predict(Xte)
        proba = clf.predict_proba(Xte)
        score = expected_score(proba, clf.classes_)
        metrics[h] = {
            "accuracy": round(float(accuracy_score(yte, pred)), 4),
            "macroF1": round(float(f1_score(yte, pred, average="macro")), 4),
            "withinOneLevel": round(float(np.mean(np.abs(pred - yte) <= 1)), 4),
            "quadraticKappa": round(float(cohen_kappa_score(yte, pred, weights="quadratic")), 4),
            "meanAbsDiffVsRules": round(float(np.mean(np.abs(score - rte))), 4),
            "classBalanceTrain": {LEVELS[i]: int(c) for i, c in enumerate(np.bincount(ytr, minlength=4))},
            "testRows": int(len(yte)),
        }
        models[h] = clf
    meta = {
        "version": MODEL_VERSION, "algorithm": used, "trainedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "trainedOn": "synthetic", "rows": int(n), "seed": seed, "features": FEATURES, "hazards": HAZARDS, "levels": LEVELS,
        "medians": {k: float(v) for k, v in df[FEATURES].median().items()},
        "metrics": metrics, "sklearn": sklearn.__version__, "trainSeconds": round(time.time() - t0, 1),
        "caveat": "Trained on simulated situations labelled by documented rules, not on observed disaster outcomes. Metrics measure agreement with those rules on held-out simulated data, not real-world accuracy.",
    }
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    joblib.dump(models, out / "models.joblib")
    (out / "model_meta.json").write_text(json.dumps(meta, indent=2))
    return meta


def load(model_dir: str | Path = "models"):
    d = Path(model_dir)
    mp, jp = d / "models.joblib", d / "model_meta.json"
    if not (mp.exists() and jp.exists()):
        return None
    meta = json.loads(jp.read_text())
    if meta.get("sklearn") != sklearn.__version__ or meta.get("features") != FEATURES:
        log.warning("Stored model was built with a different scikit-learn/feature set; it will be retrained")
        return None
    return joblib.load(mp), meta


def load_or_train(model_dir: str | Path = "models", **kw):
    got = load(model_dir)
    if got:
        return got
    log.info("No usable model found; training a new one (takes a few seconds)")
    meta = train(out_dir=model_dir, **kw)
    return joblib.load(Path(model_dir) / "models.joblib"), meta
