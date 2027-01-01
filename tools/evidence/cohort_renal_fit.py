"""Fit the masked eGFR models on the four specified releases only."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from human_worldmodel.trials import renal as fit

from . import cohort_quantiles as q
from . import cohort_sources as source
from . import cohort_survey as survey
from .cohort_renal_survey import period

PLAN = Path(__file__).with_name("EXPOSURE_COHORT_RENAL_PLAN.md")


def build(sample, missing):
    if set(sample.cycle) != set(source.TRAIN) or q.PROBS != fit.PROBS:
        raise ValueError("Unexpected training release or quantile")
    filtration = sample.egfr.to_numpy()
    if not np.all(np.isfinite(filtration) & (filtration > 0)):
        raise ValueError("Invalid target")
    y = (filtration - fit.CENTER) / fit.SPAN
    w = survey.weights(sample)
    weights = {}
    for method in fit.SPECS:
        x = fit.design(sample, method)
        weights[method] = [
            q.regress(x, y, w, p, 0.5 / fit.SPAN, 2).round(8).tolist()
            for p in fit.PROBS
        ]
    outside = ~sample.egfr.between(*fit.BOUNDS).to_numpy()
    return {
        "format": "hwm.renal.v1",
        "plan": sha256(PLAN.read_bytes()).hexdigest(),
        "training": {
            "cycles": list(source.TRAIN),
            "n": len(sample),
            "missing_bun": int(missing),
            "effective_n": round(float(survey.effective(w)), 2),
            "outside": int(outside.sum()),
            "share_outside": round(float(w @ outside), 7),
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
        "bun_reference": fit.BUN_REFERENCE,
        "scale": fit.SCALE,
        "terms": fit.SPECS,
        "weights": weights,
        "constant": [q.weighted(filtration, w, p) for p in fit.PROBS],
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    training, _, missing = period(args.folder, source.TRAIN)
    candidate = build(training, missing)
    if args.write:
        fit.FILE.write_text(json.dumps(candidate, indent=2, allow_nan=False) + "\n")
    if json.loads(json.dumps(candidate, allow_nan=False)) != fit.model():
        raise ValueError("Training output differs from published coefficients")
    print(candidate["training"])
    print(sha256(fit.FILE.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
