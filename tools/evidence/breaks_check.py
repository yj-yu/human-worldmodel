"""Independent algebra for BREAKS_PROTOCOL, with no fit or state imports.

At the nominal samples each five-minute exposure has already ended. A
normalized exponential's remaining contribution is simply exp(-lag/tau).
Solve augmented least squares, including in all refitted bootstrap samples.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

if __package__:
    from . import breaks_data as source
else:
    import breaks_data as source

OPTIONS = {"point": (0,), "closing": (-4, -3, -2, -1, 0), "following": (1, 2, 3, 4, 5)}


def remaining(window):
    return np.array(
        [
            [
                sum(
                    math.exp(-(hour + offset - end) / tau)
                    for end in (55, 105, 155)
                    for offset in OPTIONS[window]
                    if end <= hour + offset
                )
                / len(OPTIONS[window])
                for tau in (10, 90)
            ]
            for hour in (60, 120, 180)
        ]
    )


def betas(y, window, w):
    """y is L minus C per visit time. Count each unique person together."""
    x = remaining(window)
    # Fit to the sum of the labels for each possible training count.
    # Bin calls by count instead of forming batched normal equations.
    n = len(y)
    lookup = np.zeros((n + 1, 2, 3))
    for count in range(1, n + 1):
        a = np.vstack([np.tile(x, (count, 1)), np.eye(2)])
        rhs = np.vstack([np.eye(3), np.zeros(((count - 1) * 3 + 2, 3))])
        lookup[count] = np.linalg.lstsq(a, rhs, rcond=None)[0]
    sums = y[w].sum(axis=1)
    times = (w[:, :, None] == w[:, None, :]).sum(axis=-1)
    train = sums[:, None, :] - times[:, :, None] * y[w]
    return (lookup[n - times] @ train[..., None])[..., 0]


def independent(values, change, window, samples=10000):
    visits = values[:, :, 1:].copy()
    if change:
        visits -= values[:, :, :1]
    n = len(visits)
    truth = visits[:, 2] - visits[:, 1]
    light = visits[:, 1] - visits[:, 0]
    draws = np.random.default_rng(31907).choice(n, (samples, n))
    order = np.vstack([np.arange(n), draws])
    design = remaining(window) * (6 - 3.2) / 3.2
    predicted = betas(light, window, order) @ design.T
    error = np.abs(truth[order] - predicted)[:, :, :2].mean(2)
    baseline = np.abs(truth[:, :2]).mean(1)
    diff = error - baseline[order]
    return {
        "observed": truth.mean(0),
        "mean": predicted[0].mean(0),
        "mae": error[0].mean(),
        "zero_mae": baseline.mean(),
        "minus_zero": diff[0].mean(),
        "held_out_interval": np.percentile(diff[0, draws].mean(1), [2.5, 97.5]),
        "refitted_interval": np.percentile(diff[1:].mean(1), [2.5, 97.5]),
        "refitted_median": np.median(diff[1:].mean(1)),
    }


def verify(values, stats):
    errors = []
    checks = 0
    for key, a in values.items():
        for window, conditions in stats["channels"][key].items():
            for mode, table in conditions.items():
                candidate = independent(a, mode == "change", window)
                report = table["estimates"]["M-L"]
                match = report["estimates"]["light"]
                for name, value in candidate.items():
                    if name == "observed":
                        actual = report["observed"]
                    elif name == "zero_mae":
                        actual = report["estimates"]["zero"]["first_two"]["mae"]
                    elif name == "mean":
                        actual = match["mean"]
                    else:
                        actual = match["first_two"][name]
                    errors.append(float(np.max(np.abs(np.array(actual) - value))))
                    checks += int(np.size(value))
                if key == "hr" and mode == "raw" and window == "closing":
                    for name, value in candidate.items():
                        if name == "observed":
                            value = value[:2]
                        if name == "mean":
                            name = "predicted"
                            value = value[:2]
                        errors.append(
                            float(
                                np.max(np.abs(np.array(stats["primary"][name]) - value))
                            )
                        )
                        checks += int(np.size(value))
    if not errors or max(errors) > 5.1e-9:
        raise ValueError("Recomputed comparisons differ from the published numbers")
    return {"comparisons": checks, "max_absolute_error": max(errors)}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", type=Path)
    values, _ = source.load(p.parse_args().input)
    stats = json.loads(Path(__file__).with_name("breaks_results.json").read_bytes())
    print(verify(values, stats))
