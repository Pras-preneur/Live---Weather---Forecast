"""CLI: python -m app.train [--rows 24000] [--algo sklearn|xgboost|lightgbm] [--out models]"""
import argparse
import json

from . import modeling

if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Train the per-hazard risk models on the synthetic dataset")
    p.add_argument("--rows", type=int, default=24000)
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--algo", default="sklearn", choices=["sklearn", "xgboost", "lightgbm"])
    p.add_argument("--out", default="models")
    a = p.parse_args()
    meta = modeling.train(n=a.rows, seed=a.seed, algo=a.algo, out_dir=a.out)
    print(json.dumps({k: meta[k] for k in ("version", "algorithm", "trainedOn", "rows", "trainSeconds")}, indent=2))
    for h, m in meta["metrics"].items():
        print(f"{h:15s} acc={m['accuracy']:.3f} macroF1={m['macroF1']:.3f} within1={m['withinOneLevel']:.3f} kappa={m['quadraticKappa']:.3f}")
