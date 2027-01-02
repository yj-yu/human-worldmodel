# SPDX-License-Identifier: MIT
"""Separate risk estimation noise from reuse of the same simulated cases."""

from __future__ import annotations

import numpy as np

import sampling_check as sc

SEED = 8331247
TARGETS = ("integrated", "own", "other")
CONTRASTS = ((1, 2), (2, 0), (1, 0))


def partner(values):
    n = len(values)
    if not n or n % 2:
        raise ValueError("Need disjoint pairs of banks")
    return values[np.arange(n) ^ 1]


def indicators(draws, flags, present, target):
    own = draws.mean(1)
    other = partner(own)
    events = np.stack(
        [
            sc.events(draws - v, flags, present)
            for v in (target, own[:, None], other[:, None])
        ],
        axis=2,
    )
    return events, own


def tally(events):
    """Counts on the three bits (1,2,4). Variance is for the sum, not a mean."""
    observations = events.astype(np.int64)
    n, floors, _ = observations.shape
    table = np.array(
        [np.bincount(row, minlength=8) for row in (observations @ [1, 2, 4]).T]
    )
    blocks = observations.reshape(n // 2, 2, floors, 3).sum(1)
    diffs = np.stack([blocks[:, :, a] - blocks[:, :, b] for a, b in CONTRASTS], axis=2)
    return table, diffs.var(axis=0, ddof=1) * len(blocks)


def summary(hist, variance):
    data = {}
    for k, key in enumerate(sc.FLOORS):
        h = hist[k]
        numbers = h @ ((np.arange(8)[:, None] & np.array([1, 2, 4])) != 0)
        comparison = {
            f"{TARGETS[a]}-{TARGETS[b]}": {
                "difference": int(numbers[a] - numbers[b]),
                "simulation_se": np.sqrt(variance[k, j]),
            }
            for j, (a, b) in enumerate(CONTRASTS)
        }
        data[key] = {
            "histogram": h.tolist(),
            "counts": dict(zip(TARGETS, numbers.tolist(), strict=True)),
            "contrasts": comparison,
        }
    return data


def run(study):
    from tools.evidence import cohort_stroke_fit as fit

    import ist_pairs as ist

    x, arms, _, _, _, par = ist.prepared(study)
    states, codes, observed = sc.grid()
    hist = np.zeros((3, 8), np.int64)
    variance = np.zeros((3, 3))
    absolute = 0.0
    squared = 0.0
    for i, (history, assignment) in enumerate(zip(x[:, :8], arms, strict=True)):
        if i % 100 == 0:
            print("Comparing targets", i, len(x), flush=True)
        mass, risk = sc.evaluate(states, history, assignment, par)
        target = mass @ risk
        cdf = np.cumsum(mass)
        if abs(cdf[-1] - 1) > 1e-10 or np.any(np.diff(cdf) < 0):
            raise ArithmeticError("Invalid CDF")
        cdf /= cdf[-1]
        rng = np.random.Generator(np.random.PCG64(np.random.SeedSequence([SEED, i])))
        ix = np.searchsorted(cdf, rng.random((sc.BANKS, sc.DRAWS)), side="right")
        hits, own = indicators(risk[ix], codes[ix], observed[ix], target)
        h, v = tally(hits)
        hist += h
        variance += v
        absolute += np.abs(own - target).mean()
        squared += ((own - target) ** 2).mean()
    n = len(x)
    if not np.all(hist.sum(1) == n * sc.BANKS):
        raise ArithmeticError("Invalid counts")
    return fit.simplify(
        {
            "seed": SEED,
            "recipients": n,
            "banks": n * sc.BANKS,
            "per_recipient": sc.BANKS,
            "size": sc.DRAWS,
            "absolute_error": absolute / n,
            "squared_error": squared / n,
            "events": summary(hist, variance),
        },
        12,
    )
