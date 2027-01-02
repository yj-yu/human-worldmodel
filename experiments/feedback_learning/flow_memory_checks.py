# SPDX-License-Identifier: MIT
"""Comparisons with the source visit exchanged or the target level differenced."""

from __future__ import annotations

from itertools import combinations

import numpy as np

from flow_memory_model import ARMS, BOTH, fit
from flow_score import contrast, per_person


def change(x, y):
    """Paired loss difference with intact visits and a deletion diagnostic."""
    d = per_person(np.asarray(x) - np.asarray(y))
    deleted = (d.sum() - d) / (len(d) - 1)
    return {**contrast(d), "omit_one": [deleted.min(), deleted.max()]}


def compare_conditions(truth, reference, single):
    """Both targets must use only the third condition as auxiliary input."""
    changes = {}
    for source, k in [(1, "cycling"), (0, "breakfast")]:
        other = 1 - source
        obs = truth[:, 2] - truth[:, other]
        baseline = reference[:, 2] - reference[:, other]
        updated = single[:, source, 2] - single[:, source, other]
        e = {"zero": abs(obs), "joint": abs(baseline - obs), "rate": abs(updated - obs)}
        changes[k] = {
            "source": ARMS[source],
            "difference": [ARMS[2], ARMS[other]],
            "mae": {m: err.mean() for m, err in e.items()},
            "rate_minus_joint": change(e["rate"], e["joint"]),
        }
    return changes


def check_link(y, pred, pop):
    """Input arrays have shape two by histories by times."""
    if len(y) != 2 or pred.shape != y.shape or pop.shape != y.shape[1:]:
        raise ValueError("Expected a pair of profiles and their common prediction")
    errors = np.stack([pop - y, pred - y, pred[::-1] - y])
    squared = np.mean(errors**2, axis=(1, 3))
    expected = np.mean((y[1] - y[0]) * (pred[1] - pred[0]), axis=1)
    discrepancy = np.max(abs(squared[2] - squared[1] - expected))
    if discrepancy > 1e-10 or not np.all(np.isfinite(errors)):
        raise ArithmeticError("Exchange identity failed")
    return abs(errors).mean((1, 3)), squared, discrepancy


def summarize(loss):
    return {
        k: row.mean()
        for k, row in zip(("joint", "own", "exchanged"), loss, strict=True)
    }


def exchange(obs, mass):
    pairings = list(combinations(range(len(obs)), 2))
    idx = np.argsort(mass, kind="stable").reshape(-1, 2)
    close = {tuple(sorted(pair)) for pair in idx}
    take = []
    amounts = []
    squares = []
    worst = 0.0
    for u, v in pairings:
        people = [u, v]
        training = np.delete(obs, people, axis=0)
        f = fit(training, np.delete(mass, people))
        held = obs[people]
        # Compute separately in both directions to check the exchange.
        pred = []
        for h, source in enumerate(BOTH):
            values = held[:, list(source)]
            original, c = f.predict(h, source, values)
            flip, _ = f.predict(h, source, values[::-1])
            if not np.array_equal(original[::-1], flip):
                raise ArithmeticError("Different predictions after exchange")
            for factor in c:
                f.check(h, factor)
            pred.append(original)
        x, s, disc = check_link(held[:, :, 0], np.stack(pred, axis=1), f.rate)
        worst = max(worst, disc)
        amounts.append(x)
        squares.append(s)
        take.append((u, v) in close)

    def summary(a):
        overall = a.mean(-1)
        if len(a) != 3 or a.ndim != 3:
            raise ValueError("Expected method by pair by history")
        d = overall[1] - overall[2]
        return {
            **summarize(overall),
            "pairs": len(d),
            "own_better": np.sum(d < -1e-12),
            "tied": np.sum(abs(d) <= 1e-12),
            "own_worse": np.sum(d > 1e-12),
        }

    result = {"max_discrepancy_in_trillionths": worst * 1e12}
    for label, errors in [("mae", amounts), ("mse", squares)]:
        all_pairs = np.stack(errors, axis=1)
        result[label] = {
            "all": summary(all_pairs),
            "exercise": summary(all_pairs[:, :, 1:]),
            "mass_neighbors_exercise": summary(all_pairs[:, take, 1:]),
        }
    return result
