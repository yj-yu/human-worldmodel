# SPDX-License-Identifier: MIT
"""Post hoc controls for the 60 minute readout, with identical information."""

from __future__ import annotations

import argparse
import os
from itertools import combinations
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
import flow
import flow_bounds as fb
import flow_fit as ff
import flow_score

MID = 5
HORIZONS = {"70-120": slice(None), "90-120": slice(2, None)}


def empirical(rate, readout):
    """Training participants x histories x 12. All predictions are nonnegative."""
    current = rate[:, :, MID]
    future = rate[:, :, ff.LATE]
    if readout.shape != (3,) or current.shape[1] != 3 or future.shape[-1] != 6:
        raise ValueError("Need three visits and six later rates")
    mean = future.mean(0)
    offset = readout[:, None] - current.mean(0)[:, None]
    centered = current - current.mean(0)
    # Frisch-Waugh-Lovell after removal of history intercepts.
    denominator = (centered**2).sum()
    slope = (
        ((future - mean) * centered[:, :, None]).sum((0, 1)) / denominator
        if denominator
        else np.zeros(6)
    )
    return {
        "arm_mean": mean,
        "carry": np.broadcast_to(readout[:, None], mean.shape),
        "change": np.maximum(0, mean + offset),
        "direct": np.maximum(0, mean + offset * slope),
    }


def constrained(f, readout, direct):
    """60 minute reading or an absolute-error projection of the direct forecast."""
    r = f.rate[:, ff.LATE]
    measured = f.box.clip(readout / f.rate[:, MID])
    projected = fb.best_absolute(r, direct, f.box)
    return {
        "updated": measured[:, None] * r,
        "projected": projected[:, None] * r,
        "shared": f.shared * r,
    }


def evaluate(folds, y):
    errors = []
    edges = np.zeros(3, dtype=int)
    for i, (f, chosen) in enumerate(folds):
        if chosen["learned"] != ff.Rule(1, "60"):
            raise ValueError("The initial timing choice changed")
        reading = y[i, :, MID]
        proposals = empirical(np.delete(y, i, axis=0), reading)
        proposals.update(constrained(f, reading, proposals["direct"]))
        target = y[i, :, ff.LATE]
        r = f.rate[:, ff.LATE]
        # This row alone can see the held late targets before scoring.
        proposals["hindsight"] = r * fb.best_absolute(r, target, f.box)[:, None]
        losses = {name: abs(value - target) for name, value in proposals.items()}
        errors.append(losses)
        base = reading / f.rate[:, MID]
        edges += np.array(
            [
                (base <= f.box.low).sum(),
                ((base > f.box.low) & (base < f.box.high)).sum(),
                (base >= f.box.high).sum(),
            ]
        )
    if edges.sum() != 3 * len(y):
        raise AssertionError("Missing reading")
    results = {}
    for k, horizon in HORIZONS.items():
        data = {
            name: np.stack([e[name][:, horizon] for e in errors]).mean((1, 2))
            for name in errors[0]
        }
        results[k] = {
            "mae": {name: v.mean() for name, v in data.items()},
            "updated_minus": {
                name: flow_score.contrast(data["updated"] - v)
                for name, v in data.items()
                if name != "updated"
            },
            "projected_minus_direct": flow_score.contrast(
                data["projected"] - data["direct"]
            ),
        }
    curves = {
        "estimated": y.mean(0),
        "nominal": np.stack([f.rate for f, _ in folds]).mean(0),
        "low": np.stack([f.box.low * f.rate for f, _ in folds]).mean(0),
        "high": np.stack([f.box.high * f.rate for f, _ in folds]).mean(0),
    }
    return {
        "boundary_counts": {
            "low": int(edges[0]),
            "interior": int(edges[1]),
            "high": int(edges[2]),
        },
        "history_means": curves,
        "comparison": results,
    }


def pair_error(f, rate):
    if rate.shape != (2, 3, 12):
        raise ValueError("Need two people with all three histories")
    scale = f.box.clip(rate[:, :, MID] / f.rate[:, MID])
    own = scale[:, :, None] * f.rate[None, :, ff.LATE]
    other = own[::-1]
    target = rate[:, :, ff.LATE]
    return np.stack([abs(own - target), abs(other - target)])


def exchange(obs):
    losses = []
    for pair in combinations(range(len(obs)), 2):
        f = ff.fitted(np.delete(obs, pair, axis=0))
        losses.append(pair_error(f, obs[list(pair), :, 0, :]))
    if len(losses) != 66:
        raise ValueError("Expected 66 pairs")
    table = {}
    for name, horizon in HORIZONS.items():
        # Pair x assignment x 2 participants x 3 histories x target times.
        err = np.stack(losses)[..., horizon].mean((2, 3, 4))
        delta = err[:, 0] - err[:, 1]
        table[name] = {
            "own": err[:, 0].mean(),
            "swapped": err[:, 1].mean(),
            "own_minus_swapped": delta.mean(),
            "own_better": int((delta < -1e-12).sum()),
            "tied": int((abs(delta) <= 1e-12).sum()),
            "own_worse": int((delta > 1e-12).sum()),
        }
    return table


def controls(lock, folds, obs):
    summary = evaluate(folds, obs[:, :, 0, :])
    return {
        "labs": lock["labs"],
        "units": lock["units"],
        "digest": aggregate.digest(lock),
        "minutes": lock["minutes"],
        "arm_order": lock["arm_order"],
        **summary,
        "exchange": exchange(obs),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    lock, folds, obs = flow.fit(args.bath, None)
    aggregate.emit("flow_controls", controls(lock, folds, obs), args.output)


if __name__ == "__main__":
    main()
