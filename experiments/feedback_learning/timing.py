# SPDX-License-Identifier: MIT
"""Separate personal readings from their schedule at the fixed 24-hour horizon."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

for key in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import numpy as np

import aggregate
import personal_fit as fit
import personal_score as metrics
import personal_swap as swap
import personal_time as pt
import records
import scoring

ARMS = ("early", "timing", "own", "others", "both")
CLOCK = (5, 7, 8)
VALUE = (0, 1, 2, 3, 4, 6, 9)


def design(x, j, arm):
    """The target chosen here is an assay index, never its measured value."""
    if arm not in ARMS or not 0 <= j < pt.D:
        raise ValueError("Unrecognized treatment of values")
    early = x[:, 0, :]
    if arm == "early":
        return early
    last = x[:, -1, 2:].reshape(len(x), pt.D, 10)
    cols = [early, last[:, :, CLOCK].reshape(len(x), -1)]
    for k in range(pt.D):
        if arm == "both" or arm == ("own" if j == k else "others"):
            cols.append(last[:, k, VALUE])
    return np.column_stack(cols)


def predict(source, sites, s, arm):
    pred = {name: np.empty((len(x), pt.D)) for name, (_, x, _) in sites.items()}
    for j, rows in enumerate(source.mask.T):
        model = fit.tree().fit(design(source.x, j, arm)[rows], source.y[rows, j] / s[j])
        for key, (_, x, _) in sites.items():
            pred[key][:, j] = np.maximum(0, s[j] * model.predict(design(x, j, arm)))
    return pred


def forecast(folder, demo, output):
    original = json.loads(aggregate.reference("personal_forecast").read_bytes())
    ids, x, _ = pt.challenge(folder, "a")
    a = pt.Panel(x, records.outcomes(folder, "a", ids)[:, pt.COLS]).subset(
        x[:, 0, 0] >= 18
    )
    if aggregate.numeric(a.x) != original["source"]["fit"]["histories"]:
        raise ValueError("Different training histories")
    if aggregate.numeric(a.y) != original["source"]["fit"]["measurements"]:
        raise ValueError("Different training targets")
    s = fit.scales(a)
    sites = pt.populations(folder, demo)
    results = {name: {} for name in sites}
    for arm in ARMS:
        print("Fitting", arm, flush=True)
        for name, v in predict(a, sites, s, arm).items():
            results[name][arm] = v
    locks = {}
    for name, (keys, x, _) in sites.items():
        old = original["predictions"][name]
        digest = {k: aggregate.numeric(v) for k, v in results[name].items()}
        if (
            aggregate.numeric(keys) != old["order"]
            or aggregate.numeric(x) != old["histories"]
            or digest["early"] != old["forecasts"]["point"]["learned_6"]
        ):
            raise ValueError("Failed to reproduce initial predictions and histories")
        locks[name] = digest
    info = {
        "labs": pt.TESTS,
        "units": pt.UNITS,
        "parent": aggregate.digest(original),
        "models": locks,
    }
    aggregate.emit("timing_forecast", info, output)
    return sites, results, s


def gains(loss):
    """Split value added after timing by averaging the two addition orders."""
    early, timing, own, others, both = (loss[k] for k in ARMS)
    return {
        "total": early - both,
        "schedule": early - timing,
        "measurements": timing - both,
        "target": ((timing - own) + (others - both)) / 2,
        "others": ((timing - others) + (own - both)) / 2,
        "target_last": others - both,
        "others_last": own - both,
    }


def exchange(panel, use, pred, s, strict, *, repeats=scoring.REPEATS):
    extra = panel.x[:, -1, 7::10] - panel.x[:, 0, 7::10]
    if np.any(extra < 0):
        raise ValueError("Earlier draws disappeared")
    strata = np.minimum(extra, 2) if strict else np.zeros_like(extra)
    out = {"methods": ["timing", "own update", "exchanged update"], "tests": {}}
    for j, name in enumerate(pt.TESTS):
        pairs = []
        base = pred["early"][:, j]
        for r in range(3 if strict else 1):
            keep = use & panel.mask[:, j] & (strata[:, j] == r)
            ix, _ = swap.neighbors(panel.x, keep, base, s[j])
            pairs.append(ix)
        joint = np.vstack(pairs)
        if len(joint) * 2 < swap.MINIMUM:
            continue
        if len(np.unique(joint)) != joint.size:
            raise ValueError("Duplicate pair member")
        q = swap.assay(
            joint,
            pred["timing"][:, j],
            pred["both"][:, j],
            panel.y[:, j],
            s[j],
            repeats=repeats,
        )
        distance = abs(np.diff(base[joint], axis=1)) / s[j]
        q["mean_match_gap"] = distance.mean()
        q["max_match_gap"] = distance.max()
        q["mean_timing_gap"] = q.pop("mean_scaled_gap")
        q["max_timing_gap"] = q.pop("max_scaled_gap")
        out["tests"][name] = q
    if len(out["tests"]) == pt.D:
        out["loss"] = np.mean(
            [out["tests"][key]["mae"] / s[j] for j, key in enumerate(pt.TESTS)], axis=0
        )
    return out


def evaluate(panel, use, pred, s, *, repeats=scoring.REPEATS):
    mask = panel.mask & use[:, None]
    errors = {k: abs(v - panel.y) for k, v in pred.items()}
    scores = {k: metrics.value(v, mask) for k, v in errors.items()}
    return {
        "by_test": mask.sum(0),
        "mae": scores,
        "loss": {k: np.mean(v / s) for k, v in scores.items()},
        "gains": metrics.changes(gains(errors), mask, s, repeats=repeats),
        "original_pairs": exchange(panel, use, pred, s, False, repeats=repeats),
        "count_matched": exchange(panel, use, pred, s, True, repeats=repeats),
    }


def score(folder, demo, output):
    sites, results, s = forecast(folder, demo, None)
    truth = pt.evaluation(folder, demo, sites)
    out = {
        "labs": pt.TESTS,
        "units": pt.UNITS,
        "scales": s,
        "seed": swap.SEED,
        "replicates": scoring.REPEATS,
        "cohorts": {
            k: evaluate(truth[k][0], truth[k][1], v, s) for k, v in results.items()
        },
    }
    aggregate.emit("timing", out, output)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("stage", choices=("forecast", "score"))
    p.add_argument("--data", type=Path, required=True)
    p.add_argument("--eicu", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    func = forecast if args.stage == "forecast" else score
    func(args.data, args.eicu, args.output)


if __name__ == "__main__":
    main()
