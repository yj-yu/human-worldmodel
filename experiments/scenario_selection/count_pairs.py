# SPDX-License-Identifier: MIT
"""Probabilities for a fixed number of independent draws.

The event is the presence of compatible pairs in both profiles for at
least one comparison. All groups are disjoint subsets of the sample
space. Every eligibility decision uses the same fixed target.
"""

from __future__ import annotations

from math import ceil, exp, lgamma, log, pi, sqrt

import numpy as np


def nodes(k, other, *, spacing=16.0, cutoff=1e-17):
    """Return the positive half of a roots-of-unity filter and an error bound.

    The bound covers aliasing and discarded frequencies in exact
    arithmetic. Floating-point errors are checked separately.
    """
    if (
        not isinstance(k, (int, np.integer))
        or k < 1
        or not 0 <= other <= 1
        or not 0 <= cutoff < 1
        or not np.isfinite(spacing)
        or spacing < 1
    ):
        raise ValueError("Invalid count filter")
    k = int(k)
    step = 2 * ceil((spacing * sqrt(k) + 16) / 2)

    def tail(x):
        if x < 0:
            return 0.0
        if x == 0:
            return exp(-k)
        return exp(-k + x * (1 + log(k / x)))

    peak = exp(-k + k * log(k) - lgamma(k + 1))
    alias = (tail(k - step) + tail(k + step)) / peak
    t = np.arange(step // 2 + 1)
    angle = 2 * pi * t / step
    z = np.exp(1j * angle)
    # Suppression from states that cannot affect the event. The rest
    # of the joint generating function has modulus at most 1.
    envelope = np.exp(k * other * (z.real - 1))
    keep = envelope >= cutoff
    sym = np.where((t == 0) | (t == step // 2), 1.0, 2.0)
    omitted = sym[~keep] @ envelope[~keep] / (step * peak)
    multiplier = np.exp(-1j * angle[keep] * k) * sym[keep] / (step * peak)
    return z[keep], multiplier, alias + omitted


def _edge_pgf(values, mass, ok, k, z):
    """Joint transform of finding an eligible edge and all counts in one profile."""
    n, m = values.shape
    shape = (n, len(z))
    hit = np.zeros(shape, complex)
    empty = np.ones((n, 1))
    last = np.zeros((n, m, len(z)), complex)
    for j in range(m):
        rate = k * mass[:, j, None]
        all_counts = np.exp(rate * (z - 1))
        zero = np.exp(-rate)
        positive = all_counts - zero
        # Small rates lose relative accuracy in the difference above.
        small = np.flatnonzero(rate[:, 0] < 0.25)
        positive[small] = zero[small] * np.expm1(rate[small] * z)
        prev = last[:, :j]
        compatible = ok[:, j, :j]
        new = np.einsum("ij,ijk->ik", compatible, prev)
        pending = empty + np.einsum("ij,ijk->ik", ~compatible, prev)
        hit = hit * all_counts + new * positive
        last[:, j] = pending * positive
        prev *= zero[:, :, None]
        empty *= zero
    return hit


def probability(d, p, k, floor, *, spacing=16.0, cutoff=1e-17):
    """One row of tables per recipient, with shape (n,groups,2,width).

    Disjoint atoms can be padded with zero probability. All unused
    probability is integrated as a final independent Poisson count.
    Returns the fixed-count and random-count probabilities and a bound.
    """
    d = np.asarray(d, float)
    p = np.asarray(p, float)
    if (
        d.shape != p.shape
        or d.ndim != 4
        or d.shape[2] != 2
        or not d.size
        or not np.isfinite(d).all()
        or not (p >= 0).all()
        or (p.sum(axis=(1, 2, 3)) > 1 + 1e-12).any()
        or not 0 <= floor <= 0.5
    ):
        raise ValueError("Expected disjoint groups of two profiles")
    n, _, _, width = d.shape
    # A comparison requires both sides of the target in both profiles.
    both = ((d.min(axis=3) < 0) & (d.max(axis=3) > 0)).all(axis=2)
    ids = np.nonzero(both)[0]
    x = d[both].reshape(-1, width)
    a = p[both].reshape(-1, width)
    order = np.argsort(abs(x), axis=1, kind="stable")
    x = np.take_along_axis(x, order, axis=1)
    a = np.take_along_axis(a, order, axis=1)
    left = x[:, :, None]
    right = x[:, None, :]
    ok = ((left < 0) & (right > 0)) | ((left > 0) & (right < 0))
    ok &= np.minimum(abs(left), abs(right)) >= floor * (abs(left) + abs(right))
    available = ok.any(axis=(1, 2)).reshape(-1, 2).all(axis=1)
    if not available.any():
        nodes(k, 1.0, spacing=spacing, cutoff=cutoff)
        return np.zeros(n), np.zeros(n), 0.0
    ids = ids[available]
    rows = np.repeat(available, 2)
    x, a, ok = x[rows], a[rows], ok[rows]
    # A state without an edge cannot affect the event.
    a = np.where(ok.any(axis=2), a, 0)
    sizes = a.sum(axis=1).reshape(-1, 2).sum(axis=1)
    rest = np.maximum(0.0, 1 - np.bincount(ids, sizes, minlength=n))
    z, weight, bound = nodes(k, float(rest.min()), spacing=spacing, cutoff=cutoff)
    parts = _edge_pgf(x, a, ok, k, z)
    event = parts[0::2] * parts[1::2]
    # Union over disjoint groups, tracking the first successful group.
    total = np.exp(k * sizes[:, None] * (z - 1))
    first = np.zeros((n, len(z)), complex)
    pending = np.ones_like(first)
    for r, i in enumerate(ids):
        first[i] = first[i] * total[r] + pending[i] * event[r]
        pending[i] *= total[r] - event[r]
    joint = first * np.exp(k * rest[:, None] * (z - 1))
    answer = (joint @ weight).real
    random = joint[:, 0].real
    if (
        not np.isfinite(answer).all()
        or answer.min() < -1e-10
        or answer.max() > 1 + 1e-10
        or bound > 1e-11
    ):
        raise ArithmeticError("Unstable count filter")
    return np.clip(answer, 0, 1), np.clip(random, 0, 1), bound
