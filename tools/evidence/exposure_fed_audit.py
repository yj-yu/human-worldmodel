"""Separate the residual present at 4 h from the subsequent relative change.

These are post-comparison diagnostics. Neither the grid nor the original
decision criterion is changed. Output includes the terminal observations.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_fed_test as test
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
d = test.d


def decomposition(net, mg, v):
    history = d.inputs(v, 4)
    z = net.forecast(mg, history)
    t = np.array(sorted(k for k in v if k >= 4))
    y = np.array([v[h] for h in t])
    q = z["plasma"][np.searchsorted(net.clock, t)]
    if t[0] != 4 or t[1] != 6:
        raise ValueError("Expected paired draws")
    level = np.log(q[0] / y[0])
    change = np.log((q[1:] / q[0]) / (y[1:] / y[0]))
    difference = np.log(q[1:] / y[1:])
    np.testing.assert_allclose(level + change, difference, atol=1e-13)
    return {
        "t": t,
        "observed": y,
        "estimated": q,
        "observed_fall": 1 - y[1] / y[0],
        "estimated_fall": 1 - q[1] / q[0],
        "level": level,
        "change": change,
        "total": difference,
        "bias": difference.mean(),
        "slope_bias": change.mean(),
        "scaled": d.W.score(q * y[0] / q[0], y, t, 4)["mae"] / max(v.values()),
        "weights": z["effective"],
    }


def run(folder):
    data = test.src.study(folder)
    result = {}
    for key, (v, mg, events) in data.items():
        a = d.model.bank(tuple(v), events, test.SPEED)
        result[key] = decomposition(a, mg, v)
    t = tuple(sorted({h for k in test.PRIMARY for h in data[k][0]}))
    comparison = {}
    for order in (3, 5):
        output = {}
        for name, mode, speed in (
            ("regional", "direct", 1),
            ("release", "release", test.SPEED),
        ):
            net = d.model.bank(t, 1, speed, mode, order)
            individual = {}
            for k in test.PRIMARY:
                v, mg, _ = data[k]
                individual[k] = d.group(net, mg, v, 4)
            output[name] = {
                "profile": individual,
                "mean": d.pooled(list(individual.values())),
            }
        comparison[str(order)] = output
    return {"anchor": result, "sensitivity": comparison}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()
    audit = simplify(run(args.folder))
    args.out.write_text(json.dumps(audit, indent=2, allow_nan=False) + "\n")
    for k, v in audit["anchor"].items():
        print(k, [round(v[q], 4) for q in ("level", "slope_bias", "bias", "scaled")])
    for k, v in audit["sensitivity"].items():
        print(
            k, {i: [x["mean"]["normalized"], x["mean"]["factor"]] for i, x in v.items()}
        )
