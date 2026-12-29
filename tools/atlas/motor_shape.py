"""Exploratory checks of the shape of the left-minus-right hand response.

See MOTOR_SHAPE_PLAN.md for the timing and scope of these decisions.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import motor_sequence as seq
else:
    import motor_sequence as seq

PLAN = "6e30a53b83923cdb0a523a0ec0972ceb9d05d553"
FILE = Path(__file__).with_name("motor_shape_results.json")
MODELS = ("fixed", "flexible", "motionFixed", "motionFlexible", "symmetric", "learned")


def kernel(shift=0.0, scale=1.0):
    t = np.maximum(0.0, (np.arange(16) * 2.2 - shift) / scale)
    density = np.exp(-t) * (t**5 / math.factorial(5) - t**15 / (6 * math.factorial(15)))
    return density / density.sum()


def basis():
    return np.column_stack([kernel(), kernel(0.1) - kernel(-0.1), kernel(scale=1.1) - kernel(scale=0.9)])


def design(order, model):
    if model not in MODELS:
        raise ValueError("Unknown hand response")
    codes = seq.code(order, seq.TIMES, seq.STEP if model.startswith("motion") else 0)
    if model == "symmetric":
        signed = np.array([0.0, 1.0, -1.0, 0.0, 0.0, 0.0])[codes]
        predictors = seq.io.mt.history(signed[:, None], 12)[:, :, 0]
    elif model in ("flexible", "motionFlexible"):
        x = seq.io.mt.history(np.eye(6)[codes, 1:], 16)
        predictors = np.einsum("tlc,lb->tcb", x, basis()).reshape(seq.FRAMES, 15)
    else:
        return seq.design(codes, "fixed" if model == "motionFixed" else model)
    return np.column_stack([np.ones(seq.FRAMES), predictors])


def check(scans, fraction=0.0, motion=True):
    threshold = np.array([310, 308, 414, 214]) * fraction
    scans = [s for s in scans if np.all(s.sites >= threshold)]
    folds = list(seq.blocks(scans))
    cohort = np.array([s.person for s in scans])
    metadata = {
        "people": len(np.unique(cohort)),
        "runs": len(scans),
        "folds": len(folds),
        "orders": len({s.order for s in scans}),
        "frames": sum(int(s.keep.sum()) for s in scans),
    }
    if not folds or min(len(set(cohort[train])) for train, _ in folds) < 2:
        return {**metadata, "unscorable": True}
    keep = np.stack([s.keep for s in scans])
    columns = np.stack([s.observed if motion else s.sensitivity for s in scans])
    y = columns[:, :, 0] - columns[:, :, 1]
    observed = np.where(keep, y, 0.0)
    errors = {}
    for method in MODELS:
        all_x = {order: design(order, method) for order in {s.order for s in scans}}
        x = np.stack([all_x[s.order] for s in scans])
        tx = x.transpose(0, 2, 1)
        xx = tx @ (x * keep[:, :, None])
        xy = tx @ observed[:, :, None]
        prediction = np.full_like(y, np.nan)
        penalty = seq.STRENGTH if method in ("learned", "symmetric") else 0.0
        for train, test in folds:
            b = seq.solve(xx[train].sum(axis=0), xy[train].sum(axis=0), penalty)
            prediction[test] = (x[test] @ b)[:, :, 0]
        if not np.isfinite(prediction[keep]).all():
            raise ValueError("Incomplete held-out predictions")
        errors[method] = np.array(
            [
                seq.io.mt.error(y[which], prediction[which])
                for person in np.unique(cohort)
                for which in [keep & (cohort == person)[:, None]]
            ]
        )
    paired = {}
    for method, values in errors.items():
        if method == "learned":
            continue
        diff = values - errors["learned"]
        paired[method] = {
            **seq.people(diff),
            "improved": int((diff > 0).sum()),
            "worse": int((diff < 0).sum()),
            "tied": int((diff == 0).sum()),
        }
    return {**metadata, "rmse": {k: seq.io.mt.quartiles(v) for k, v in errors.items()}, "paired": paired}


def analysis(scans):
    return {
        "plan": PLAN,
        "outcome": "left minus right hand region (% BOLD), RMSE in pp",
        "gain": "comparator minus original learned within participant",
        "main": check(scans),
        "atLeastHalf": check(scans, 0.5),
        "atLeastThreeQuarters": check(scans, 0.75),
        "withoutMotionRegressors": check(scans, motion=False),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    scans, _ = seq.io.select(seq.io.load(args.folder))
    result = analysis(scans)
    first = json.loads((seq.io.HERE / "motor_sequence_results.json").read_text(encoding="utf8"))["refit"][
        "leftRightHand"
    ]
    if (
        first["paired"]["fixed"] != result["main"]["paired"]["fixed"]
        or first["rmse"]["learned"] != result["main"]["rmse"]["learned"]
    ):
        raise ValueError("Reference fit differs from first analysis")
    value = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.write:
        FILE.write_text(value, encoding="utf8")
    elif FILE.read_text(encoding="utf8") != value:
        raise SystemExit("Update " + FILE.name)
    for k in ("main", "atLeastHalf", "atLeastThreeQuarters", "withoutMotionRegressors"):
        s = result[k]
        print(k, s["runs"], s.get("paired", {}).get("flexible", "unscorable"))


if __name__ == "__main__":
    main()
