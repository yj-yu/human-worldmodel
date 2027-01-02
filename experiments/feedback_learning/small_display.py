# SPDX-License-Identifier: MIT
"""Small displays with uniform exposure in every position. No outcomes needed."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linear_sum_assignment

import paired_display

MAX_SIZE = 8
CURVES = ("independent", "without_replacement", "coupled", "lower_bound")


@dataclass(frozen=True)
class Screen:
    """Take a single uniform row. Column j then selects position j in the bank."""

    indices: np.ndarray
    counts: np.ndarray


def screens(bits, sizes=MAX_SIZE):
    """Join balanced halves by assignment. Optimal for two, feasible above two."""
    x = paired_display.prepare(bits)
    n, d = x.shape
    if not isinstance(sizes, int) or not 1 <= sizes <= min(n, MAX_SIZE):
        raise ValueError("Number of positions outside the study range")
    row = np.arange(n)
    table = {1: Screen(row[:, None], x)}
    for m in range(2, sizes + 1):
        left = table[m // 2]
        right = table[m - m // 2]
        if m == 2:
            order = paired_display.partner(x)
        else:
            # Each half's squared norm sum is fixed. Only cross products vary.
            rows, order = linear_sum_assignment(left.counts @ right.counts.T)
            if not np.array_equal(rows, row):
                raise ArithmeticError("Incomplete assignment")
        if not np.array_equal(np.sort(order), row):
            raise ArithmeticError("Nonuniform display position")
        cnt = left.counts + right.counts[order]
        ids = np.column_stack((left.indices, right.indices[order]))
        if cnt.shape != (n, d) or ids.shape != (n, m):
            raise ArithmeticError("Bad screen size")
        table[m] = Screen(ids, cnt)
    return table


def variances(bits, sizes=MAX_SIZE):
    """Expected excess Brier loss over full frequencies, averaged over fields."""
    table = screens(bits, sizes)
    n = len(bits)
    p = table[1].counts.mean(0)
    m = np.arange(1, sizes + 1)[:, None]
    independent = (p * (1 - p) / m).mean(1)
    distinct = independent * (n - m[:, 0]) / (n - 1)
    rem = ((m * table[1].counts.sum(0)) % n) / n
    bound = (rem * (1 - rem) / (m * m)).mean(1)
    coupled = np.asarray([np.mean((s.counts / k - p) ** 2) for k, s in table.items()])
    if np.any(coupled < bound - 1e-12) or np.any(coupled > independent + 1e-12):
        raise ArithmeticError("Display loss outside provable bounds")
    return np.stack((independent, distinct, coupled, bound))
