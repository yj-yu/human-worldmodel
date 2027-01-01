"""Seal the Chicago design at enrollment, then freeze the month-18 replay.

No row, study identifier, or individual forecast is written to disk.
Target identities are held out of the first-year fit for evaluation.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import landmark as lm

from . import cohort_chicago_metrics as metrics
from . import cohort_chicago_source as src
from .cohort_chicago_metrics import r

PLAN = Path(__file__).with_name("cohort_chicago_plan.json")
LOCK = Path(__file__).with_name("cohort_chicago_lock.json")


def hashes():
    files = [
        "src/human_worldmodel/trials/landmark.py",
        "tools/evidence/cohort_chicago.py",
        "tools/evidence/cohort_chicago_metrics.py",
        "tools/evidence/cohort_chicago_source.py",
    ]
    return {
        name: hashlib.sha256((src.ROOT / name).read_bytes()).hexdigest()
        for name in files
    }


def plan(x):
    if any(name in x for name in ("h6", "h12", "h18", "h24")):
        raise ValueError("Use the baseline reader only")
    data = {}
    for label, mask in (
        ("all", np.ones_like(x["first"])),
        ("program_first", x["first"]),
        ("usual_first", ~x["first"]),
    ):
        data[label] = {
            "n": int(mask.sum()),
            "start_mean": r(x["h0"][mask].mean()),
            "female": int(x["female"][mask].sum()),
            "latino_hispanic": int(x["latino"][mask].sum()),
            "age_ge60": int((x["age"][mask] >= 60).sum()),
            "bmi_missing": int(np.isnan(x["bmi"][mask]).sum()),
            "below_8": int((x["h0"][mask] < 8).sum()),
        }
    return {
        "data": src.DOI,
        "article": "10.1001/jamanetworkopen.2023.33629",
        "credit": "Sharp et al., UIC INDIGO v1 (2023). Original records in copyright. New aggregate analysis under README reuse terms.",
        "source_sha256": [src.COHORT[1], src.VISITS[1]],
        "hashes": hashes(),
        "primary": "Year 2 complete periods. Paired MAE of update minus entry in HbA1c pp.",
        "seed": metrics.SEED,
        "resamples": metrics.B,
        "min_group": metrics.MIN_CELL,
        "models": {
            key: [lm.COLUMNS[j] for j in ids] for key, ids in lm.FEATURES.items()
        },
        "penalty": lm.PENALTY,
        "bmi_fill": lm.MISS_BMI,
        "enrollment": data,
    }


def verify(path, doc, *, create=False):
    if create:
        with path.open("x") as f:
            f.write(
                json.dumps(doc, allow_nan=False, ensure_ascii=False, indent=2) + "\n"
            )
    if json.loads(path.read_bytes()) != doc:
        raise ValueError("Analysis changed since it was sealed")


def forecasts(x):
    if "h24" in x or "h18" not in x:
        raise ValueError("Stop after month 18")
    first = lm.period(x, 1)
    test = lm.period(x, 2)
    y = lm.labs(x["h12"])
    pred = lm.forecasts(first, y, test)
    radius = lm.radius(first, y)
    estimates = lm.illustration_fit(first, y)
    mask = test.available
    if min(mask.sum(), lm.fit_needed(first, y).sum()) < metrics.MIN_CELL:
        raise ValueError("Insufficient participants")
    return {
        "plan_sha256": hashlib.sha256(PLAN.read_bytes()).hexdigest(),
        "through_month": 18,
        "training_periods": int(lm.fit_needed(first, y).sum()),
        "forecast_periods": int(mask.sum()),
        "mean_radius": r(radius[mask].mean()),
        "forecasts": {
            key: {
                "mean": r(pred[key][mask].mean()),
                "sd": r(pred[key][mask].std(ddof=1)),
            }
            for key in metrics.SCORED
        },
        "illustration_only": {
            k: np.round(v, 10).tolist() for k, v in estimates.items()
        },
    }


def run(baseline, visits=None, *, create=False):
    doc = plan(src.read(baseline))
    verify(PLAN, doc, create=create and visits is None)
    if visits is None:
        return doc
    x = src.read(baseline, visits, through=18)
    lock = forecasts(x)
    verify(LOCK, lock, create=create)
    return lock


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("baseline", type=Path)
    cli.add_argument("--through18", type=Path)
    cli.add_argument(
        "--write",
        action="store_true",
        help="Create only. Never overwrite the design or forecasts.",
    )
    args = cli.parse_args()
    doc = run(args.baseline, args.through18, create=args.write)
    print(doc["forecasts"] if args.through18 else doc["enrollment"])


if __name__ == "__main__":
    main()
