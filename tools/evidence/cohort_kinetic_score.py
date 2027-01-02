"""Open the late plasma window only after rechecking all locked forecasts."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

from . import cohort_kinetic_lock as lock
from . import cohort_kinetic_methods as methods
from . import cohort_kinetic_plan as plan
from . import cohort_kinetic_source as source

SHA = "e14343b37fb47ee658ea012918764c83d6501a1beb19f6c5ed22b3d7b186cbc9"
COMMIT = "33d3a3f5f524218b275b5eb7b2f91f698061aa38"
FILE = plan.FILE.with_name("cohort_kinetic_score.json")


def read(directory, cache=None):
    raw = lock.FILE.read_bytes()
    if sha256(raw).hexdigest() != SHA:
        raise ValueError("Forecast summary changed")
    pred = lock.forecasts(directory, cache)
    if lock.aggregate(pred) != json.loads(raw):
        raise ValueError("Check locked forecasts before scoring")
    return pred, source.read(directory, future=True)


def evaluate(directory, cache=None):
    predictions, outcomes = read(directory, cache)
    primary = methods.score(predictions, outcomes)
    first = source.read(directory)
    bank = plan.bank(history=plan.REGIMEN[-10:])
    alternate = methods.score(methods.predict(bank, first), outcomes)
    return lock.rounded(
        {
            "version": 1,
            "credit": plan.CREDIT,
            "reuse": "https://creativecommons.org/licenses/by-sa/4.0/",
            "changes": "Aligned dose times and molar units, paired forecasts and shuffle summaries.",
            "plan_commit": lock.PLAN,
            "forecast_commit": COMMIT,
            "forecast_sha256": SHA,
            "target_hours": plan.HELD.tolist(),
            "primary": primary,
            "ten_dose_sensitivity": alternate,
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--cache", type=Path)
    opts = cli.add_mutually_exclusive_group(required=True)
    opts.add_argument("--write", action="store_true")
    opts.add_argument("--check", action="store_true")
    args = cli.parse_args()
    out = evaluate(args.directory, args.cache)
    if args.write:
        FILE.write_text(
            json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != out:
        raise ValueError("Check scoring summary")
    print(out["primary"]["differences"]["all_five-prior"])
