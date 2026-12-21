"""Bounds over all nonnegative shifts up to a given alignment budget."""

from __future__ import annotations

import heapq
from itertools import count, permutations, product

import numpy as np

if __package__:
    from . import renal_clock_lp as cl
else:
    import renal_clock_lp as cl


def bisect(vertices):
    """Split a longest edge into equal halves, with a stable tie rule."""
    squared = np.sum(np.square(vertices[:, None] - vertices[None, :]), axis=-1)
    i, j = np.unravel_index(squared.argmax(), squared.shape)
    midpoint = (vertices[i] + vertices[j]) / 2
    a, b = vertices.copy(), vertices.copy()
    a[i] = midpoint
    b[j] = midpoint
    return a, b


def ceiling(obs, h):
    """Peak and directed upper bounds allowing shifts ordered either way.

    Dropping a common offset never shrinks the differences. It adds
    information at the present end and drops only constant prehistory.
    In each unit interval relative shifts maximize a convex function
    at an endpoint. Within a panel only zero relative shift is possible.
    """
    if h not in (0.25, 0.5, 1, 2, 5):
        raise ValueError("Unspecified range")
    peaks, d = obs.directed(60)
    farther = d.copy()
    nearer = d.copy()
    for x in np.r_[np.arange(1, h), h]:
        age = np.unique(np.r_[obs.ages, np.maximum(0, obs.ages - x)])
        hi = np.stack([np.interp(age + x, obs.ages, r) for r in obs.hi])
        lo = np.stack([np.interp(age + x, obs.ages, r) for r in obs.lo])
        hi0 = np.stack([np.interp(age, obs.ages, r) for r in obs.hi])
        lo0 = np.stack([np.interp(age, obs.ages, r) for r in obs.lo])
        farther = np.maximum(farther, (hi[:, None, :] - lo0[None, :, :]).max(axis=2))
        nearer = np.maximum(nearer, (hi0[:, None, :] - lo[None, :, :]).max(axis=2))
    return peaks, d, farther, nearer


def ordering(s, h, free=False):
    """Relax jointly by each panel ordering, or give each pair its own."""
    peaks, d, farther, nearer = ceiling(s.obs, h)
    panel = s.obs.panel - 1
    best = np.inf
    pairs = set()
    for order in [range(5)] if free else permutations(range(5)):
        rank = np.array(order)[panel]
        if free:
            dist = np.where(
                rank[:, None] == rank[None, :], d, np.maximum(farther, nearer)
            )
        else:
            dist = np.where(
                rank[:, None] > rank[None, :],
                farther,
                np.where(rank[:, None] < rank[None, :], nearer, d),
            )
        fit = s.solve([s.combine(peaks, dist)])
        best = min(best, fit.lower)
        # Save only pairs. The exact checker constructs its own weights,
        # verifies no error is overspent and covers every possible order.
        used = fit.multipliers[3 * s.n :] > 1e-10
        i, j = np.nonzero(s.mask)
        pairs.add(tuple(zip(i[used].tolist(), j[used].tolist(), strict=True)))
    return float(best), sorted(pairs)


def continuous(s, h, tolerance=1e-6, max_refine=30000):
    """Global branch-and-bound. Every active simplex has a checked lower bound."""
    feasible = np.inf
    best = None

    def try_at(candidate):
        nonlocal feasible, best
        rate, offset, _ = s.at(candidate)
        if rate < feasible:
            feasible = rate
            best = offset

    for shift in product([0, h], repeat=5):
        if min(shift) == 0:
            try_at(shift)

    heap = []
    sequence = count()

    def add(vertices, parent=-np.inf):
        r = s.simplex(vertices)
        if r.lower <= feasible + tolerance:
            try_at(r.weights @ vertices)
        heapq.heappush(heap, (max(parent, r.lower), next(sequence), vertices))

    for vertices in cl.simplices(h):
        add(vertices)
    initial = len(heap)
    steps = 0
    while feasible - heap[0][0] > tolerance and steps < max_refine:
        lower, _index, vertices = heapq.heappop(heap)
        for child in bisect(vertices):
            add(child, lower)
        steps += 1
    return heap[0][0], feasible, best, initial, steps
