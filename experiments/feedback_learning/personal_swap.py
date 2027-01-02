# SPDX-License-Identifier: MIT
"""Compare a person's own update with an exchanged update at the same landmark."""

from __future__ import annotations

import numpy as np

import personal_time as pt
import scoring

SEED = 81934
MINIMUM = 50
AGES = ((18, 45), (45, 65), (65, np.inf))


def strata(x):
    age = x[:, 0, 0]
    sex = x[:, 0, 1]
    for lo, hi in AGES:
        for s in (0, 1):
            yield (age >= lo) & (age < hi) & (sex == s)


def neighbors(x, ok, early, scale):
    """Matching depends only on the six-hour prediction, age and sex.

    Use the outcome mask to define eligibility. Matching never sees y values
    or the forecast update. The original rows are in sorted key order.
    """
    pairs = []
    for rows in strata(x):
        idx = np.flatnonzero(rows & ok)
        order = idx[np.argsort(early[idx], kind="stable")]
        pairs.append(order[: 2 * (len(order) // 2)].reshape(-1, 2))
    full = np.vstack(pairs)
    distance = np.abs(early[full[:, 0]] - early[full[:, 1]]) / scale
    return full[distance <= 0.25], len(full)


def scores(b, z, d):
    """For each pair retain the proposed updates but exchange recipients."""
    raw = b + d[:, ::-1]
    own = b + d
    swap = raw.clip(min=0)
    paired_difference = (((raw - z) ** 2 - (own - z) ** 2) / 2).sum(1)
    e = z - b
    product = (e[:, 0] - e[:, 1]) * (d[:, 0] - d[:, 1])
    np.testing.assert_allclose(paired_difference, product, rtol=5e-10, atol=5e-10)
    return own, swap, raw, product


def assay(pairs, early, late, y, scale, *, repeats):
    b = early[pairs]
    z = y[pairs]
    d = late[pairs] - b
    own, other, raw, product = scores(b, z, d)
    err = np.stack([b - z, own - z, other - z], axis=2)
    mae = abs(err).mean((0, 1))
    difference = abs(err[:, :, 1]) - abs(err[:, :, 2])
    delta = difference.mean(1)
    less = (difference < -1e-12).sum()
    more = (difference > 1e-12).sum()
    n = len(pairs)
    res = np.concatenate(
        [w @ delta / n for w in scoring.boot(n, seed=SEED, repeats=repeats)]
    )
    gap = abs(b[:, 0] - b[:, 1]) / scale
    return {
        "pairs": n,
        "mean_scaled_gap": gap.mean(),
        "max_scaled_gap": gap.max(),
        "zero_truncations": int((raw < 0).sum()),
        "mae": mae,
        "bias": err.mean((0, 1)),
        "difference": delta.mean(),
        "ci95": scoring.ci(res),
        "own_lower_equal_higher": [less, 2 * n - less - more, more],
        "pre_truncation_squared_gain": product.mean(),
    }


def matched(panel, use, pred, s, *, repeats=scoring.REPEATS):
    early = pred["learned_6"]
    late = pred["learned_24"]
    out = {"methods": ["initial", "own", "exchanged"], "tests": {}}
    counts = []
    for j, key in enumerate(pt.TESTS):
        pairs, n = neighbors(panel.x, use & panel.mask[:, j], early[:, j], s[j])
        counts.append([n, len(pairs)])
        if 2 * len(pairs) < MINIMUM:
            continue
        out["tests"][key] = assay(
            pairs, early[:, j], late[:, j], panel.y[:, j], s[j], repeats=repeats
        )
    out["before_after_matching_limit"] = counts
    if len(out["tests"]) == pt.D:
        out["loss"] = np.mean(
            [out["tests"][k]["mae"] / s[j] for j, k in enumerate(pt.TESTS)], axis=0
        )
    return out
