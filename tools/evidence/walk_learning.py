"""Preregistered choices in docs/16-learning-roadmap.md (commit 03b6817).

Predict heart rate conditional on an assigned treadmill stage. Fit and
calibrate on different participants. Export only population coefficients
and aggregate transfer errors, never participant rows or predictions.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
import pandas as pd
import treadmill as tm

FEATURES = (
    "age_years",
    "rest_bpm",
    "pretest_fitness",
    "predicted_warmup_bpm",
    "warmup_observed_minus_predicted_bpm",
    "speed_kmh",
    "grade_pct",
    "predicted_increase_bpm",
)
PLAN = Path(__file__).with_name("walk_validation.json")


def split(n):
    permutation = np.random.default_rng(42).permutation(n)
    pivot = (3 * n) // 4
    return permutation[:pivot], permutation[pivot:]


def design(rows, profile):
    """Return n people × two stages × predictors. No later pulse in the design."""
    initial = profile[:, 0]
    sample = rows[tm.HR[0]].to_numpy() - initial
    x = np.stack(
        [
            np.column_stack(
                [
                    rows[tm.PROFILE].to_numpy(),
                    initial,
                    sample,
                    rows[tm.SPEED[j]],
                    rows[tm.GRADE[j]],
                    profile[:, j] - initial,
                ]
            )
            for j in (1, 2)
        ],
        axis=1,
    )
    if not np.isfinite(x).all():
        raise ValueError("Non-finite model inputs")
    return x


def fit(x, error):
    """Separate intercepts, standardization and ridge estimates for 5 and 8 min."""
    if not len(x) or x.shape[:-1] != error.shape or not np.isfinite(error).all():
        raise ValueError("Missing or unpaired training outcomes")
    center = x.mean(axis=0)
    scale = x.std(axis=0)
    scale[scale < 1e-10] = 1.0
    z = (x - center) / scale
    intercept = error.mean(axis=0)
    target = error - intercept
    weights = []
    for j in range(2):
        block = z[:, j]
        # Divide by N before adding the fixed penalty. The intercept is unpenalized.
        lhs = block.T @ block / len(x) + 0.1 * np.eye(x.shape[-1])
        rhs = block.T @ target[:, j] / len(x)
        weights.append(np.linalg.solve(lhs, rhs))
    return {
        "center": center,
        "scale": scale,
        "intercept": intercept,
        "weights": np.stack(weights),
    }


def correction(model, x):
    z = (x - model["center"]) / model["scale"]
    adjust = model["intercept"] + (z * model["weights"]).sum(axis=-1)
    return np.clip(adjust, -20, 20)


def radius(error):
    # Order statistic on participant blocks, not on the pooled time points.
    q = math.ceil(0.90 * (len(error) + 1))
    if q > len(error) or not np.isfinite(error).all():
        raise ValueError("Not enough complete calibration pairs")
    return float(np.sort(np.abs(error).max(axis=1))[q - 1])


def paired(learned, adjusted):
    delta = (np.abs(learned) - np.abs(adjusted)).mean(axis=1)
    rng = np.random.default_rng(42)
    means = np.concatenate(
        [
            delta[rng.integers(0, len(delta), size=(100, len(delta)))].mean(axis=1)
            for _ in range(50)
        ]
    )
    return [delta.mean(), *np.quantile(means, [0.025, 0.975])]


def score(error):
    absolute = np.abs(error)
    return {
        "mae": absolute.mean(),
        "byStage": absolute.mean(axis=0),
        "bias": error.mean(axis=0),
        "absoluteP90": np.quantile(absolute, 0.90),
    }


def assess(errors, age, half):
    if not all(
        v.shape == (len(age), 2) and np.isfinite(v).all() for v in errors.values()
    ):
        raise ValueError("Unpaired evaluation")
    reference, learned = errors["adjusted"], errors["learned"]
    summary = {name: score(err) for name, err in errors.items()}
    ci = paired(learned, reference)
    included = np.abs(learned).max(axis=1) <= half
    strata = []
    for lo, hi in [(18, 29), (30, 39), (40, 49)]:
        sel = (age >= lo) & (age <= hi)
        if not sel.any():
            raise ValueError("Missing age group")
        strata.append(
            {
                "years": [lo, hi],
                "people": int(sel.sum()),
                "coverage": included[sel].mean(),
                "adjustedMae": np.abs(reference[sel]).mean(),
                "learnedMae": np.abs(learned[sel]).mean(),
            }
        )
    rules = {
        "improvement": ci[2] < 0,
        "bias": max(abs(summary["learned"]["bias"])) <= 2,
        "noninferiority": (
            max(summary["learned"]["byStage"] - summary["adjusted"]["byStage"]) <= 1
            and max(r["learnedMae"] - r["adjustedMae"] for r in strata) <= 1
        ),
        "interval": (included.mean() >= 0.85 and half <= 25),
    }
    return {
        "people": len(learned),
        "minutes": [5, 8],
        "errors": summary,
        "pairedMaeChangeAnd95": ci,
        "ageBands": strata,
        "simultaneous": {
            "halfWidth": half,
            "width": 2 * half,
            "included": int(included.sum()),
            "coverage": included.mean(),
        },
        "rules": rules,
        "advanceToReplication": all(rules.values()),
    }


def run(directory):
    dev = pd.concat([tm.cohort(directory, s) for s in ("", "_B")], ignore_index=True)
    if len(dev) != 2423:
        raise ValueError("Unexpected development sample")
    train, cal = split(len(dev))
    profile = tm.predict(dev)["profile"]
    x = design(dev, profile)
    target = dev[tm.HR[1:]].to_numpy() - profile[:, 1:]
    model = fit(x[train], target[train])
    increments = np.median(
        dev[tm.HR[1:]].to_numpy()[train] - dev[[tm.HR[0]]].to_numpy()[train], axis=0
    )
    half = radius(correction(model, x[cal]) - target[cal])

    # No refitting or tuning after accessing the transfer period.
    test = tm.cohort(directory, "_C")
    if len(test) != 1266:
        raise ValueError("Unexpected transfer sample")
    predictions = tm.predict(test)
    fixed = predictions["profile"][:, 1:]
    recent = test[[tm.HR[0]]].to_numpy()
    estimates = {
        "mechanism": fixed,
        "adjusted": predictions["adjusted"][:, 1:],
        "persistence": np.broadcast_to(recent, fixed.shape),
        "median": recent + increments,
        "learned": fixed + correction(model, design(test, predictions["profile"])),
    }
    actual = test[tm.HR[1:]].to_numpy()
    evaluation = assess(
        {name: y - actual for name, y in estimates.items()},
        test.RIDAGEYR.to_numpy(),
        half,
    )
    return {
        "design": "03b6817",
        "units": "bpm",
        "fitYears": "1999-2002",
        "testYears": "2003-04",
        "train": len(train),
        "calibration": len(cal),
        "features": FEATURES,
        "model": model,
        "medianChanges": increments,
        "evaluation": evaluation,
    }


def portable(value):
    if isinstance(value, dict):
        return {k: portable(v) for k, v in value.items()}
    if isinstance(value, np.ndarray):
        return portable(value.tolist())
    if isinstance(value, (list, tuple)):
        return [portable(v) for v in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), 8)
    if isinstance(value, np.bool_):
        return bool(value)
    return value


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, help="Checksummed CVX, BPX and DEMO files")
    out = p.add_mutually_exclusive_group()
    out.add_argument("--check", action="store_true")
    out.add_argument("--write", action="store_true")
    args = p.parse_args()
    result = portable(run(args.directory))
    text = json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    if args.write:
        PLAN.write_text(text, encoding="utf-8")
    if args.check and json.loads(PLAN.read_text(encoding="utf-8")) != result:
        raise SystemExit("Walking-model results changed")
    print(json.dumps(result["evaluation"], allow_nan=False))
