"""Independent first-permutation audit of every forecast width and test inclusion.

The reference uses least squares on augmented design matrices, literal group
maxima, sorted order statistics and test comparisons on the original scale.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_bands import METHODS, SCOPES, SLOTS

if __package__:
    from . import blood_bands as analysis
else:
    import blood_bands as analysis


def ridge(x, y):
    inputs = x[:60]
    sigma = np.std(inputs, axis=0)
    centered = x - inputs.mean(axis=0)
    z = np.divide(centered, sigma, out=np.zeros_like(x), where=sigma > 1e-12)
    p = x.shape[1]
    intercept = y[:60].mean(axis=0)
    augmented = np.vstack([z[:60], np.eye(p) * np.sqrt(6)])
    targets = np.vstack([y[:60] - intercept, np.zeros((p, y.shape[1]))])
    slopes = np.linalg.lstsq(augmented, targets, rcond=None)[0]
    return intercept + z @ slopes


def predictions(rows):
    expected = {m: [] for m in METHODS}
    indices = []
    for cut in (2, 3, 4):
        prefix, after = rows[:, :cut], rows[:, cut:]
        h = prefix.reshape(91, -1)
        y = after.reshape(91, -1)
        baseline = np.tile(prefix[:, 0], 5 - cut)
        x = (prefix[:, 1:] - prefix[:, :1]).reshape(91, -1)
        result = {
            "joint": ridge(h, y),
            "latest": ridge(prefix[:, -1], y),
            "fasting": ridge(prefix[:, 0], y),
            "change": ridge(x, y - baseline) + baseline,
            "carry": np.tile(prefix[:, -1], 5 - cut),
            "median": np.tile(np.median(y[:60], axis=0), (91, 1)),
            "own": np.column_stack(
                [ridge(prefix[:, :, j], after[:, :, j]) for j in range(3)]
            )
            .reshape(91, 3, 5 - cut)
            .transpose(0, 2, 1)
            .reshape(91, -1),
        }
        for method, output in expected.items():
            output.append(result[method])
        indices.extend([cut] * y.shape[1])
    return np.stack([np.hstack(expected[m]) for m in METHODS]), np.asarray(indices)


def independent(data):
    truth = np.column_stack([data[:, k:].reshape(91, -1) for k in (2, 3, 4)])
    values, origins = predictions(data)
    differences = values - truth
    spread = np.maximum(np.linalg.norm(differences[:, :60], axis=1) / np.sqrt(60), 1e-6)
    norm = np.abs(differences[:, 60:90] / spread[:, None, :])
    half = np.empty((7, 3, 18))
    for j, origin in enumerate(origins):
        for s, columns in enumerate(([j], origins == origin, slice(None))):
            worst = norm[:, :, columns].max(axis=2)
            half[:, s, j] = spread[:, j] * np.sort(worst, axis=1)[:, 24]
    measured = np.exp(truth[90])
    lower = np.exp(values[:, 90, None, :] - half)
    upper = np.exp(values[:, 90, None, :] + half)
    return (lower <= measured) & (measured <= upper), np.log(upper / lower)


def audit(folder):
    if (
        METHODS != ("own", "joint", "latest", "fasting", "change", "carry", "median")
        or SCOPES != ("point", "visit", "series")
        or len(SLOTS) != 18
    ):
        raise ValueError("Wrong prediction order")
    raw, _ = analysis.study.cohort(folder)
    permutation = np.random.default_rng(261228).permutation(91)
    error, count = 0.0, 0
    for base in (raw[:, :3].mean(axis=1), raw[:, 2]):
        levels = np.concatenate([base[:, None], raw[:, 3:]], axis=1)
        hits, widths = analysis.replay(levels, [permutation])
        for i, held in enumerate(permutation):
            # Move one cyclically chosen participant to the last row.
            ix = np.r_[permutation[i + 1 :], permutation[: i + 1]]
            reference, measured = independent(np.log(levels[ix]))
            np.testing.assert_array_equal(hits[0, held], reference)
            error = max(error, float(np.max(np.abs(widths[0, held] - measured))))
            count += reference.size
    if error > 1e-10:
        raise ValueError("Log widths differ")
    return {"intervals": count, "max_log_width_error": error}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(audit(parser.parse_args().folder))
