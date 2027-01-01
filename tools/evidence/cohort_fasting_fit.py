"""Fit cross-sectional glucose quantiles using only NHANES 2011–March 2020."""

from __future__ import annotations

import argparse
import json
from functools import partial
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import fasting as fit

from . import cohort_quantiles as q
from . import cohort_sources as source
from . import cohort_survey as survey

PLAN = Path(__file__).with_name("EXPOSURE_COHORT_FASTING_PLAN.md")
SMOOTH = 0.5 / fit.SPAN


loss = partial(q.loss, smooth=SMOOTH, ridge=1)
regress = partial(q.regress, smooth=SMOOTH, ridge=1)
weighted = q.weighted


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
