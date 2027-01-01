"""Verify both Chicago locks before evaluating the second-year endpoint.

Run only on the original UIC sources outside the repository. No individual
identifiers, case forecasts or participant measurements appear in the output.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago as audit
from . import cohort_chicago_metrics as metrics
from . import cohort_chicago_source as src

PLAN_COMMIT = "4edb0d0c1a2ade0d8d6df695838209cea772b2e6"
FILE = Path(__file__).with_name("cohort_chicago_score.json")


def score(baseline, visits):
    audit.run(baseline, visits)
    plan = json.loads(audit.PLAN.read_bytes())
    x = src.read(baseline, visits, through=24)
    first = lm.period(x, 1)
    test = lm.period(x, 2)
    overlap = first.available & test.available & np.isfinite(lm.labs(x["h24"]))
    return {
        "source": src.DOI,
        "credit": plan["credit"],
        "plan_commit": PLAN_COMMIT,
        "lock_sha256": hashlib.sha256(audit.LOCK.read_bytes()).hexdigest(),
        "seed": metrics.SEED,
        "resamples": metrics.B,
        "primary": plan["primary"],
        "complete_both": int(overlap.sum()),
        "year2": metrics.evaluate(x, 2),
        "year1": metrics.evaluate(x, 1),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("visits", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = score(args.baseline, args.visits)
    audit.verify(FILE, result, create=args.write)
    for k in ("year2", "year1"):
        doc = result[k]["complete"]
        print(k, doc["n"], doc["observed_mean"])
        print({j: v["mae"] for j, v in doc["models"].items()})
        print(doc["mae_differences"]["update-entry"])


if __name__ == "__main__":
    main()
