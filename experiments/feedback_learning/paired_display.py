# SPDX-License-Identifier: MIT
"""Two draws with uniform position laws. Optimize the frequencies on one screen."""

from __future__ import annotations

import numpy as np
from scipy.optimize import linear_sum_assignment

import scoring

SEED = 314115
NAMES = ("single", "independent", "without_replacement", "paired")


def prepare(bits):
    x = np.asarray(bits)
    if (
        x.ndim != 2
        or not 2 <= len(x)
        or not 1 <= x.shape[1] <= 8
        or not np.all((x == 0) | (x == 1))
    ):
        raise ValueError("Need two or more profiles with one to eight binary fields")
    return x.astype(np.int64)


def distances(x):
    """All Hamming costs in integers, even for repeated profiles."""
    s = x.sum(1)
    return s[:, None] + s[None, :] - 2 * (x @ x.T)


def match(d):
    """Maximize total Hamming distance, then minimize exact repeats."""
    n = len(d)
    row, col = linear_sum_assignment((d == 0).astype(np.int64) - (n + 1) * d)
    if not (np.array_equal(row, np.arange(n)) and np.array_equal(np.sort(col), row)):
        raise ArithmeticError("Not a permutation")
    return col


def partner(bits):
    """Draw i uniformly. Show case i and case partner(bits)[i]."""
    return match(distances(prepare(bits)))


def rounding(p):
    """Least variance of a two-position frequency for each coordinate separately."""
    remainder = np.mod(2 * p, 1.0)
    return remainder * (1 - remainder) / 4


def screen(bits, truth):
    """Analytic expectations over positions. Category Brier is summed, not averaged."""
    x = prepare(bits)
    n, width = x.shape
    d = distances(x)
    order = match(d)
    chosen = d[np.arange(n), order]
    # The count of equal pairs must attain its unavoidable minimum.
    mult = np.bincount(x @ (1 << np.arange(width)), minlength=1 << width)
    if (chosen == 0).sum() != max(0, 2 * mult.max() - n):
        raise ArithmeticError("Excess equal profiles")
    # After the assignment is fixed, compare against a held-out vector.
    t = np.asarray(truth)
    if t.shape != (width,) or not np.all((t == 0) | (t == 1)):
        raise ValueError("Expected one complete binary truth")
    code = int(t @ (1 << np.arange(width)))
    q = x.mean(0)
    p = mult / n
    base = np.array([np.mean((q - t) ** 2), 1.0 + p @ p - 2 * p[code]])
    one = np.array([np.mean(q * (1 - q)), 1.0 - p @ p])
    floor = np.array([np.mean(rounding(q)), rounding(p).sum()])
    # The two vectors are (fraction of fields that differ, probability of distinct profiles).
    independent = np.array([2 * one[0], one[1]])
    apart = np.array([chosen.sum() / (n * width), np.mean(chosen != 0)])
    gaps = np.array([np.zeros(2), independent, independent * (n / (n - 1)), apart])
    # Var[(X+Y)/2] = Var[X] - E[(X-Y)^2]/4.
    # A pattern mismatch changes two coordinates of the one-hot vector.
    variance = one - gaps * np.array([0.25, 0.5])
    if np.any(variance[-1] < floor - 1e-12) or np.any(
        variance[-1] > variance[2] + 1e-12
    ):
        raise ArithmeticError("Invalid variance bounds")
    if abs(variance[-1, 1] - floor[1]) > 1e-12:
        raise ArithmeticError("Categorical lower bound missed")
    # Expected Brier score of the empirical point mass at a uniformly tied medoid.
    costs = d.sum(1)
    best = x[costs == costs.min()]
    pm = np.bincount(best @ (1 << np.arange(width)), minlength=1 << width) / len(best)
    medoids = np.array(
        [
            [(best != t).mean(), 2 * (best != t).any(1).mean()],
            [np.mean((best.mean(0) - t) ** 2), 1 + pm @ pm - 2 * pm[code]],
        ]
    )
    attainable = 2 * np.minimum(x.sum(0), n - x.sum(0)).sum()
    exact = int(chosen.sum() == attainable)
    return base, one, floor, gaps, variance, medoids, exact


def summarize(banks, truth, *, repeats=scoring.REPEATS):
    """Aggregate across complete stays. Retain no row-level releases."""
    if banks.ndim != 3 or truth.shape != (len(banks), banks.shape[2]) or not len(banks):
        raise ValueError("Unmatched outcome rows")
    rows = [screen(x, y) for x, y in zip(banks, truth, strict=True)]
    base, one, floor, gaps, v, med, exact = map(np.asarray, zip(*rows, strict=True))
    score = base[:, None, :] + v
    diff = score[:, -1, 0] - score[:, 1, 0]
    estimates = np.concatenate(
        [
            w @ diff / len(diff)
            for w in scoring.boot(len(diff), seed=SEED, repeats=repeats)
        ]
    )
    vmean = v.mean(0)
    ratio = [
        float(a / b) if b > 1e-14 else None
        for a, b in zip(one.mean(0), vmean[-1], strict=True)
    ]
    return {
        "stays": len(banks),
        "positions": banks.shape[1],
        "fields": banks.shape[2],
        "columns": ["mean_by_field", "summed_over_profiles"],
        "full_brier": base.mean(0),
        "medoid_as_point_mass": med[:, 0].mean(0),
        "medoid_law": med[:, 1].mean(0),
        "count_attaining_all_field_bounds": int(exact.sum()),
        "variance_lower_bound": floor.mean(0),
        "independent_draws_for_equal_variance": ratio,
        "pairs_minus_independent": {
            "difference": diff.mean(),
            "ci95": scoring.ci(estimates),
            "replicates": repeats,
            "seed": SEED,
        },
        "screens": {
            name: {
                "brier": score[:, j, :].mean(0),
                "variance": vmean[j],
                "different_fields": gaps[:, j, 0].mean() if j else None,
                "different_profiles": gaps[:, j, 1].mean() if j else None,
            }
            for j, name in enumerate(NAMES)
        },
    }
