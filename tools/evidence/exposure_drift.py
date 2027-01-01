"""Retrospective, reciprocal temporal transfer after a failed freeze.

The two groups belong to the same trial. See EXPOSURE_DRIFT_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import mean

import numpy as np

from . import exposure_shape as s
from .exposure_train import simplify

d = s.d
OUT = Path(__file__).with_suffix(".json")
PLAN = "89c6a5fb2152e5fa695f9a493c0e7338d40178cf"
FROZEN = ("graded", "hold")
SIMPLE = ("constant", "matched")


def parameters(model, key):
    fit = model["fits"]["graded"]
    return model["baseline"][key], fit["power"], fit["inhibition"][key]


def single(model, key, points, omit=None):
    if len(points) != len(d.GLUCOSE) or not all(0.0 <= z <= 100.0 for z in points):
        raise ValueError("Expected one valid donor series")
    if omit is not None and (type(omit) is not int or not 0 <= omit < len(points)):
        raise ValueError("Unknown stage")
    t, p, _ = parameters(model, key)

    def loss(v):
        y = s.profile(t, v[0], "graded", p)
        return np.array(
            [a - b for i, (a, b) in enumerate(zip(y, points, strict=True)) if i != omit]
        )

    x, check = s.minimize(loss, [[0.18], [0.5], [0.82]], [0.0], [0.99])
    if check["delta_sse"] > 1e-5:
        raise ArithmeticError("Check donor optimum")
    return x[0]


def update(model, two, source, donor, omit=None):
    """This function has no access to target 14-day observations."""
    target = next(k for k in d.GROUPS if k != source)
    t, p, h = parameters(model, target)
    _, _, h0 = parameters(model, source)
    after = single(model, source, donor, omit=omit)
    relative = (1.0 - after) / (1.0 - h0)
    new = 1.0 - relative * (1.0 - h)
    final = min(0.99, max(0.0, new))
    return {
        "source": source,
        "target": target,
        "donor_change": [h0, after],
        "multiplier": relative,
        "target_change": [h, final],
        "clipped": new != final,
        "predicted": s.profile(t, final, "graded", p),
        "frozen": s.profile(t, h, "graded", p),
        "previous": list(two[target]),
    }


def predict(model, two, source, donor):
    v = update(model, two, source, donor)
    x = np.subtract(donor, two[source])
    values = np.array(v["previous"])
    curves = {
        "updated": v["predicted"],
        "graded": v["frozen"],
        "hold": v["previous"],
        "constant": np.clip(values + np.mean(x), 0.0, 100.0),
        "matched": np.clip(values + x, 0.0, 100.0),
    }
    omit = [
        update(model, two, source, donor, omit=j)["predicted"]
        for j in range(len(d.GLUCOSE))
    ]
    extremes = [
        update(
            model,
            two,
            source,
            np.clip(np.add(donor, sign * d.PIXELS / d.SCALE[source]), 0, 100),
        )["predicted"]
        for sign in (-1, 1)
    ]
    return {"update": v, "curves": curves, "omit": omit, "extremes": extremes}


def score(y, actual):
    error = np.subtract(y, actual)
    return {
        "mae": float(np.mean(abs(error))),
        "bias": float(np.mean(error)),
        "errors": error,
    }


def audit(model, estimates, actual):
    key = estimates["update"]["target"]
    t, p, _ = parameters(model, key)
    ref = single(model, key, actual)
    curves = {**estimates["curves"], "in_sample": s.profile(t, ref, "graded", p)}
    baseline = curves["updated"]
    stats = {name: score(v, actual) for name, v in curves.items()}
    for name, v in curves.items():
        stats[name]["bounds"] = s.c.interval(
            zip(baseline, actual, strict=True),
            zip(v, actual, strict=True),
            d.PIXELS / d.SCALE[key],
        )
    return {
        "target": key,
        "target_fitted": ref,
        "in_sample": curves["in_sample"],
        "scores": stats,
        "against_frozen": all(
            stats["updated"]["mae"] < stats[k]["mae"] for k in FROZEN
        ),
        "against_simple": all(
            stats["updated"]["mae"] < stats[k]["mae"] for k in SIMPLE
        ),
        "omit_mae": [score(y, actual)["mae"] for y in estimates["omit"]],
        "shift_mae": [score(y, actual)["mae"] for y in estimates["extremes"]],
    }


def run():
    development = d.readings("hours48")
    training = s.learn(d.readings("baseline"), development)
    future = d.readings("day14")
    outcomes = {}
    for source in d.GROUPS:
        result = predict(training, development, source, future[source])
        target = result["update"]["target"]
        outcomes[target] = {**result, "audit": audit(training, result, future[target])}
    avg = {
        k: mean(v["audit"]["scores"][k]["mae"] for v in outcomes.values())
        for k in (*FROZEN, *SIMPLE, "updated", "in_sample")
    }
    return {
        "plan": PLAN,
        "outcomes": outcomes,
        "mae": avg,
        "passed": all(v["audit"]["against_frozen"] for v in outcomes.values()),
        "beats_simple_pooled": all(avg["updated"] < avg[k] for k in SIMPLE),
        "beats_simple_each": all(
            v["audit"]["against_simple"] for v in outcomes.values()
        ),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    results = run()
    dest.write_text(json.dumps(simplify(results), indent=2, allow_nan=False) + "\n")
    print(results["mae"])
    print(
        results["passed"], results["beats_simple_pooled"], results["beats_simple_each"]
    )
