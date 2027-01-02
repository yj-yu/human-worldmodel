# SPDX-License-Identifier: MIT
"""Strict bracketing pairs among Poisson draws from a finite law."""

from __future__ import annotations

import numpy as np

FLOORS = np.array([0.0, 0.25, 0.45])
RATES = np.array([64, 256, 1024, 4096])


def edge_probability(deviations, probabilities, rates=RATES, floors=FLOORS):
    """For each row, probability of at least one valid opposite-side pair.

    Subdistributions are allowed. The number of visits to each point
    is independent Poisson with mean rate times its probability.
    Returns shape (rows, floors, rates). Points exactly on target are
    ignored. Complete ties in absolute distance can be processed in
    any stable order.
    """
    d = np.asarray(deviations, float)
    p = np.asarray(probabilities, float)
    rates = np.asarray(rates, float)
    floors = np.asarray(floors, float)
    if (
        d.shape != p.shape
        or d.ndim != 2
        or not d.shape[1]
        or not np.isfinite(d).all()
        or not (p >= 0).all()
        or (p.sum(axis=1) > 1 + 1e-12).any()
    ):
        raise ValueError("Expected one finite subdistribution per row")
    if (
        rates.ndim != 1
        or floors.ndim != 1
        or not (rates >= 0).all()
        or not np.isfinite(rates).all()
        or not ((floors >= 0) & (floors <= 0.5)).all()
    ):
        raise ValueError("Invalid intensity or weight bound")
    order = np.argsort(abs(d), axis=1, kind="stable")
    d = np.take_along_axis(d, order, axis=1)
    p = np.take_along_axis(p, order, axis=1)
    hit = -np.expm1(-np.where(d == 0, 0, p)[:, :, None] * rates)
    size, length = p.shape
    result = np.zeros((size, len(floors), len(rates)))
    last = np.zeros((*result.shape, length))
    none = np.ones_like(result)
    # Until the first success, the most recent occupied distance
    # suffices. If an earlier opposite sign could match the new one,
    # then either the last sign also matches or the earlier point and
    # the last point already matched.
    for j in range(length):
        active = hit[:, None, j, :]
        a, b = abs(d[:, :j]), abs(d[:, j : j + 1])
        opposite = (d[:, :j] > 0) != (d[:, j : j + 1] > 0)
        ok = opposite[:, None, :] & (
            a[:, None, :] >= floors[None, :, None] * (a + b)[:, None, :]
        )
        prev = last[:, :, :, :j]
        success = np.einsum("nfrk,nfk->nfr", prev, ok)
        result += active * success
        last[:, :, :, j] = active * (none + np.einsum("nfrk,nfk->nfr", prev, ~ok))
        prev *= 1 - active[:, :, :, None]
        none *= 1 - active
    if not np.allclose(result + none + last.sum(axis=-1), 1, atol=2e-12, rtol=0):
        raise ArithmeticError("Invalid probability recursion")
    return np.clip(result, 0, 1)


def matched(d, p, groups):
    """Two independent profile events per edge of the binary cube.

    For a single bit the 128 possible edges partition all complete
    profiles. Their count processes are therefore independent.
    """
    rows, profiles, width = groups.shape
    if rows != 2 or profiles != 128 or width != 18:
        raise ValueError("Expected a pair of compatible profile lists")
    # Padding entries refer to a trailing sentinel column.
    d = np.column_stack((d, np.zeros(len(d))))[:, groups]
    p = np.column_stack((p, np.zeros(len(p))))[:, groups]
    eligible = ((d.min(axis=3) < 0) & (d.max(axis=3) > 0)).all(axis=1)
    possible = np.zeros((len(d), profiles, len(FLOORS)), bool)
    pr = np.zeros((*possible.shape, len(RATES)))
    i, j = np.nonzero(eligible)
    if len(i):
        for side in range(2):
            dev = d[i, side, j]
            prob = p[i, side, j]
            ok = edge_probability(dev, prob)
            # Compare to a direct support test over *all* pairs.
            left = dev[:, :, None]
            right = dev[:, None, :]
            a = np.minimum(abs(left), abs(right))
            b = abs(left) + abs(right)
            weight = np.where(
                (left < 0) & (right > 0), a / np.where(b > 0, b, 1), 0
            ).max(axis=(1, 2))
            found = (weight[:, None] >= FLOORS) & (weight[:, None] > 0)
            if side == 0:
                possible[i, j] = found
                pr[i, j] = ok
            else:
                possible[i, j] &= found
                pr[i, j] *= ok
    with np.errstate(divide="ignore"):
        success = -np.expm1(np.log1p(-pr).sum(axis=1))
    available = possible.any(axis=1)
    if (
        (success > available[:, :, None] + 1e-12).any()
        or (np.diff(success, axis=1) > 1e-11).any()
        or (np.diff(success, axis=2) < -1e-11).any()
    ):
        raise ArithmeticError("Inconsistent event probabilities")
    return available, success
