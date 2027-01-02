"""Lock aggregate forecasts with no access to held concentration values."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_kinetic_methods as methods
from . import cohort_kinetic_plan as plan
from . import cohort_kinetic_source as source

PLAN = "c9d4143f04cef4dfb961b9aadd905523c6ae643c"
PLAN_SHA = "f1d733a89b96fb9e898f758e1000cd8179c14905a2387b9d3c80182b1a19346d"
FILE = plan.FILE.with_name("cohort_kinetic_lock.json")


def rounded(obj):
    if isinstance(obj, float):
        return round(obj, 7)
    if isinstance(obj, list):
        return list(map(rounded, obj))
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    return obj


def prior(cache=None):
    if sha256(plan.FILE.read_bytes()).hexdigest() != PLAN_SHA:
        raise ValueError("Study specification changed")
    bank = np.load(cache, allow_pickle=False) if cache else plan.bank()
    if plan.design(bank) != json.loads(plan.FILE.read_bytes()):
        raise ValueError("Check reference grid, simulation software or generator")
    return bank


def forecasts(directory, cache=None):
    bank = prior(cache)
    measured = source.read(directory, future=False)
    return methods.predict(bank, measured)


def aggregate(predictions):
    files = [Path(obj) for obj in (methods.__file__, source.__file__, __file__)]
    return rounded(
        {
            "status": "pre-score",
            "credit": plan.CREDIT,
            "plan": PLAN,
            "plan_sha256": PLAN_SHA,
            "source": plan.DOI,
            "n": 6,
            "observations": 30,
            "target_hours": plan.HELD.tolist(),
            "aggregate_predictions": methods.describe(predictions),
            "sha256": {p.name: sha256(p.read_bytes()).hexdigest() for p in files},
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
    out = aggregate(forecasts(args.directory, args.cache))
    if args.write:
        FILE.write_text(
            json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != out:
        raise ValueError("Check the locked forecasts")
    print(sha256(FILE.read_bytes()).hexdigest())
