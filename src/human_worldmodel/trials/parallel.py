"""Finite-population parallel trials, conditional on a fixed synthetic cohort.

An exercise in random allocation. The same background deviation is used in
every potential outcome for one participant. No outcomes are fitted here.
"""

from __future__ import annotations

import math
from itertools import combinations

import numpy as np

from . import generator as g
from . import response as r

SCHEMES = ("simple", "age-sex", "renal-glucose")
DRAWS = 400
MAX_N = 5000
# Illustrative scale from week 12 placebo HbA1c change, NCT01370005.
# This does not estimate the residual variance in a different study.
REFERENCE_SD = 0.6


def _slots(n, candidates):
    """Original zero-based draw indices, possibly sparse after screening."""
    if candidates is None:
        return np.arange(n, dtype=np.uint32)
    ids = np.asarray(candidates)
    if (
        ids.shape != (n,)
        or ids.dtype.kind not in "ui"
        or np.any((ids < 0) | (ids >= MAX_N))
        or len(np.unique(ids)) != n
    ):
        raise ValueError("Need unique original candidate positions")
    return ids.astype(np.uint32)


def ranks(n, seed, candidates=None):
    """Disjoint counter slots for background variation and the 400 allocations.

    Slot 19 of generator.uniforms(seed, n, offset=8192*j) yields the
    same rank ordering, without materializing its other 31 slots.
    """
    n = g.integer(n, 1, MAX_N, "n")
    seed = g.integer(seed, 0, 2**32 - 1, "seed")
    index = (
        _slots(n, candidates)[None, :]
        + np.arange(DRAWS, dtype=np.uint32)[:, None] * 8192
    )
    x = (index * 32 + 20) * np.uint32(0x9E3779B9) + np.uint32(seed)
    x ^= x >> 16
    x *= np.uint32(0x85EBCA6B)
    x ^= x >> 13
    x *= np.uint32(0xC2B2AE35)
    x ^= x >> 16
    return x


def blocks(q, scheme, arms):
    n = len(q["age"])
    if scheme == "simple":
        key = np.zeros(n, dtype=int)
    elif scheme == "age-sex":
        key = 2 * np.searchsorted([45, 65], q["age"], side="right") + q[
            "female"
        ].astype(int)
    elif scheme == "renal-glucose":
        key = 2 * (q["egfr"] < 60) + (q["a1c"] >= 8.5).astype(int)
    else:
        raise ValueError("Unknown randomization scheme")
    parts = [np.flatnonzero(key == s) for s in np.unique(key)]
    if min(map(len, parts)) < arms:
        raise ValueError(
            f"Each occupied stratum needs at least {arms} participants. Increase n or use simple allocation."
        )
    return parts


def background(seed, n, sd, candidates=None):
    slots = _slots(n, candidates)
    u = g.uniforms(seed, int(slots.max()) + 1)[slots]
    return sd * np.sqrt(-2 * np.log(u[:, 16])) * np.cos(2 * np.pi * u[:, 17])


def allocate(q, y, scheme, seed, draw, *, candidates=None):
    """Potential HbA1c changes by arm. Return stratum-standardized estimates.

    Arm sizes within a stratum differ by at most one. Continue the arm
    rotation from the preceding stratum to preserve overall balance.
    """
    n = len(q["age"])
    a = len(y)
    parts = blocks(q, scheme, a)
    order = ranks(n, seed, candidates)
    totals = np.zeros((a, DRAWS))
    selected = np.full(n, -1, dtype=int)
    weights = np.zeros(n)
    start = 0
    for group in parts:
        m = len(group)
        share = m / n
        ranked = group[np.argsort(order[:, group], axis=1)]
        for j in range(a):
            ids = ranked[:, (j - start) % a :: a]
            totals[j] += share * y[j, ids].mean(axis=1)
            chosen = ids[draw]
            selected[chosen] = j
            weights[chosen] = share / len(chosen)
        start = (start + m) % a
    if np.any(selected < 0):
        raise RuntimeError("Unassigned participant")
    return parts, selected, weights, totals


def variance(x, y, nx, ny):
    """Exact variance of a mean difference under complete randomization."""
    return max(
        0.0,
        float(
            np.var(x, ddof=1) / nx
            + np.var(y, ddof=1) / ny
            - np.var(x - y, ddof=1) / len(x)
        ),
    )


def run(
    q,
    p,
    *,
    seed,
    mg=10,
    weeks=24,
    arms=3,
    scheme="simple",
    sd=REFERENCE_SD,
    draw=1,
    candidates=None,
):
    """Randomize two or three fixed oral study arms. Draw is one-based.

    Each profile has the same fixed unobserved background change in
    every arm. No independent treatment/noise samples enter a re-draw.
    """
    n = g.integer(len(q["age"]), 1, MAX_N, "n")
    arms = g.integer(arms, 2, 3, "arms")
    if r.protocol(mg) == 0:
        raise ValueError("Expected an active arm")
    draw = g.integer(draw, 1, DRAWS, "draw")
    sd = r.number(sd, 0, 2, "endpoint SD")
    amounts = [0, mg] if arms == 2 else [0, 10, 25]
    noise = background(seed, n, sd if weeks else 0.0, candidates)
    y = np.array([noise + r.response(p, d, weeks)["delta_a1c"] for d in amounts])
    parts, selected, wt, totals = allocate(
        q, y, scheme, seed, draw - 1, candidates=candidates
    )

    def group_values(j):
        ids = selected == j
        w = wt[ids]
        return {
            "n": int(ids.sum()),
            "mean_change_pp": float(totals[j, draw - 1]),
            **{
                k: float(w @ q[k][ids])
                for k in ("age", "female", "bmi", "a1c", "fpg", "egfr")
            },
        }

    def contrast(i, j):
        v = totals[i] - totals[j]
        mu = float((y[i] - y[j]).mean())
        var = sum(
            (len(h) / n) ** 2
            * variance(
                y[i, h], y[j, h], np.sum(selected[h] == i), np.sum(selected[h] == j)
            )
            for h in parts
        )
        return {
            "estimate": float(v[draw - 1]),
            "paired": mu,
            "allocation_sd": math.sqrt(var),
            "mean_draws": float(np.mean(v)),
            "p025_p50_p975": np.quantile(v, [0.025, 0.5, 0.975]).tolist(),
            "positive": int(np.sum(v > 0)),
        }

    return {
        "scheme": scheme,
        "stratum_sizes": [len(h) for h in parts],
        "draw": draw,
        "draws": DRAWS,
        "background_sd": sd if weeks else 0.0,
        "arms": {str(m): group_values(i) for i, m in enumerate(amounts)},
        "contrasts": {
            f"{amounts[i]}-{amounts[j]}": contrast(i, j)
            for j, i in combinations(range(arms), 2)
        },
    }
