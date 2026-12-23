"""Post hoc age-conditioned version of the frozen Memory model.

Only the original training group. No participants or workbook fields in
the exported weights, and no refitting in the browser or evaluation code.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import night_study as base
    from . import night_train as train
else:
    import night_study as base
    import night_train as train

data = base.data
k = base.k
PLAN = "2e57638864c9bc079e822cfb2aa746c54d03c2c4"
OUT = Path(__file__).with_name("night_age_fit.json")


def bucket(age):
    if not np.isfinite(age) or int(age) != age:
        raise ValueError("Expected integer age in years")
    return max(25, min(95, 5 * ((int(age) + 2) // 5)))


def feature(age):
    return (bucket(age) - 60) / 20


def fit(directory):
    model = base.trained()
    nights, summary = data.read(directory, "train")
    if any(n.person % 2 for n in nights):
        raise ValueError("Training split mismatch")
    obs = k.design(nights)
    time, current, x, target = obs.pairs()
    _, night = np.nonzero(obs.valid)
    z = np.array([feature(n.age) for n in nights])
    np.testing.assert_array_equal(model.chain, train.table(current, target, 5))
    w = train.logistic(current, np.column_stack((x, z[night])), target, model.chain)
    return {
        "plan": PLAN,
        "base": base.WEIGHTS,
        "inputs": summary,
        "pairs": len(time),
        "age": w,
    }


def generator(weights, age):
    if weights["base"] != base.WEIGHTS or weights["plan"] != PLAN:
        raise ValueError("Wrong training version")
    w = np.array(weights["age"], float)
    if w.shape != (5, k.MEMORY + 1, 5) or not np.isfinite(w).all():
        raise ValueError("Invalid age coefficients")
    model = base.trained()
    # The feature is fixed for one forecast. Absorb it into the intercept.
    w[:, 0, :] += w[:, -1, :] * feature(age)
    model.linear["memory"] = w[:, :-1, :].copy()
    return model


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = (
        json.dumps(fit(args.directory), allow_nan=False, separators=(",", ":")) + "\n"
    )
    if args.write:
        OUT.write_text(result)
    elif OUT.read_text() != result:
        raise SystemExit("Different age parameters")
    print("Verified age coefficients")
