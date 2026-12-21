"""Exploratory basis of log-insulin measurements and frozen direct fits."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_fit as f
else:
    import challenge_fit as f


PLAN = "ba3ba884bd5cd72232f04fc62146eb3210ac8cf0"
OUTPUT = Path(__file__).with_name("challenge_insulin_fit.json")
AXES = ("level", "rise", "late")
KEYS = ("none", *AXES, "all", "ratio")
# Each row maps a coordinate back to the three normalized observations.
INVERSE = np.array([[1.0, 1.0, 1.0], [-2 / 3, 1 / 3, 1 / 3], [0, -0.5, 0.5]])


def components(z):
    if z.shape[-1] != 3:
        raise ValueError("Supply the three earlier insulin samples")
    return np.stack(
        (z.mean(-1), z[..., 1:].mean(-1) - z[..., 0], z[..., 2] - z[..., 1]), axis=-1
    )


def design(key, known):
    if key not in KEYS or known.shape[1:] != (3, 2):
        raise ValueError("Direct forecast through 60 minutes only")
    x = f.m.encode(known)
    g = x[:, :, 0]
    base = np.column_stack((np.ones(len(known)), g[:, 0], g[:, 1:] - g[:, :1]))
    if key == "none":
        return base
    if key == "ratio":
        if (known[:, 1:, 1] <= 0).any():
            raise ValueError("Unshifted log ratio requires positive readings")
        addition = np.log(known[:, 2, 1] / known[:, 1, 1])
    else:
        features = components(x[:, :, 1])
        addition = features if key == "all" else features[:, AXES.index(key)]
    return np.column_stack((base, addition))


def solve(x, y, penalty):
    if penalty not in f.m.PENALTIES:
        raise ValueError("Unknown penalty")
    p = np.eye(x.shape[1])
    p[0, 0] = 0
    return np.linalg.solve(x.T @ x + penalty * p, x.T @ y)


def train(key, series):
    known = series[:, :3]
    x = design(key, known)
    y = (series[:, 4, 0] - series[:, 0, 0]) / 40
    losses = {}
    for p in f.m.PENALTIES:
        delta = np.array(
            [
                x[i] @ solve(np.delete(x, i, 0), np.delete(y, i), p)
                for i in range(len(x))
            ]
        )
        prediction = np.maximum(0, series[:, 0, 0] + delta * 40)
        losses[p] = np.abs(prediction - series[:, 4, 0]).mean()
    choice = f.m.choose(losses)
    return {
        "penalty": choice,
        "weights": solve(x, y, choice).round(11).tolist(),
        "development_mae": np.asarray(list(losses.values())).round(9).tolist(),
    }


def predict(key, coef, known):
    return np.maximum(
        0, known[:, 0, 0] + design(key, known) @ np.asarray(coef["weights"]) * 40
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    panel = f.d.development(args.root)[0]
    fitted = {k: train(k, panel) for k in KEYS}
    obj = {
        "plan": PLAN,
        "n": len(panel),
        "source": f.d.TRAIN,
        "penalties": f.m.PENALTIES,
        "models": fitted,
    }
    text = json.dumps(obj, indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUTPUT.read_text():
            raise SystemExit("Insulin fits changed")
    else:
        OUTPUT.write_text(text)
    for key, item in fitted.items():
        print(key, item["penalty"], min(item["development_mae"]))


if __name__ == "__main__":
    main()
