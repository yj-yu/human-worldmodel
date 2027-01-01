"""Fit cross-sectional glucose quantiles using only NHANES 2011–March 2020."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

from human_worldmodel.trials import fasting as fit

from . import cohort_sources as source
from . import cohort_survey as survey

PLAN = Path(__file__).with_name("EXPOSURE_COHORT_FASTING_PLAN.md")
SMOOTH = 0.5 / fit.SPAN


def weighted(values, mass, p):
    j = np.argsort(values)
    return float(values[j[np.searchsorted(np.cumsum(mass[j]), p)]])


def loss(beta, x, y, w, p):
    delta = y - x @ beta
    neff = survey.effective(w)
    g = np.r_[0, beta[1:]] / neff
    value = w @ (p * delta + SMOOTH * np.logaddexp(0, -delta / SMOOTH)) + 0.5 * (
        beta @ g
    )
    grad = x.T @ (w * (expit(-delta / SMOOTH) - p)) + g
    return value, grad


def regress(x, y, w, p):
    initial = np.zeros(x.shape[1])
    initial[0] = weighted(y, w, p)
    z = minimize(
        loss,
        initial,
        args=(x, y, w, p),
        jac=True,
        method="BFGS",
        options={"gtol": 1e-10, "maxiter": 1000},
    )
    if not np.all(np.isfinite(z.x)) or np.max(np.abs(z.jac)) > 5e-7:
        raise ValueError("Quantile regression did not converge")
    return z.x


def build(samples):
    f = samples.loc[(samples.fast > 0) & np.isfinite(samples.fpg) & (samples.fpg > 0)]
    if set(f.cycle) != set(source.TRAIN):
        raise ValueError("Unexpected releases in training")
    mg = f.fpg.to_numpy()
    y = (mg - fit.CENTER) / fit.SPAN
    w = survey.weights(f, fast=True)
    weights = {}
    for method in fit.SPECS:
        x = fit.design(f, method)
        weights[method] = [regress(x, y, w, p).round(8).tolist() for p in fit.PROBS]
    return {
        "format": "hwm.fasting.v1",
        "plan": sha256(PLAN.read_bytes()).hexdigest(),
        "training": {
            "cycles": list(source.TRAIN),
            "n": len(f),
            "effective_n": round(float(survey.effective(w)), 2),
            "n_supported": int(f.fpg.between(75, 260).sum()),
            "sources": sha256(
                json.dumps(
                    {
                        k: source.HASHES["survey"][k]
                        for k in source.links("fit")["survey"]
                    },
                    sort_keys=True,
                ).encode()
            ).hexdigest(),
        },
        "quantiles": fit.PROBS,
        "response": [fit.CENTER, fit.SPAN],
        "scale": fit.SCALE,
        "terms": fit.SPECS,
        "weights": weights,
        "constant": [weighted(mg, w, p) for p in fit.PROBS],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    r = build(survey.train(args.folder))
    if args.write:
        fit.FILE.write_text(json.dumps(r, indent=2, allow_nan=False) + "\n")
    fitted = fit.model()
    if json.loads(json.dumps(r, allow_nan=False)) != fitted:
        raise ValueError("Training output differs from published coefficients")
    print(fitted["training"])
    print(sha256(fit.FILE.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
