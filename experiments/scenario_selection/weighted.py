# SPDX-License-Identifier: MIT
"""A finite, uniform case bank and its least distorted exact pairs.

Given probabilities p_i, report a pair whose weighted risk is the bank
mean each time. Each case has its original weight in expectation. The
sorted coupling minimizes the fraction of equally counted slots beyond
*every* threshold on distance to the mean. This is the finite, centered
mass matching construction of Pinelis (2009), specialized to a display.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Plan:
    """One row per possible unordered pair, including duplicate singletons."""

    probability: np.ndarray
    left: np.ndarray
    right: np.ndarray
    weight: np.ndarray
    mean: float

    def exposures(self, *, count_slots=False):
        """Expected fraction of influence, or of positions given equal attention."""
        a = self.probability * (0.5 if count_slots else self.weight)
        b = self.probability - a
        size = 1 + max(self.left.max(), self.right.max())
        return np.bincount(self.left, a, minlength=size) + np.bincount(
            self.right, b, minlength=size
        )

    def sample(self, rng):
        """Return case indices and weight on the first slot. Position is randomized."""
        k = rng.choice(len(self.probability), p=self.probability)
        i, j, w = int(self.left[k]), int(self.right[k]), float(self.weight[k])
        return (i, j, w) if rng.integers(2) else (j, i, 1 - w)


def selected_plan(probabilities):
    """Match atoms of equal centered mass, in increasing distance order.

    Binary64 inputs are rational. Use a common power-of-two denominator to
    center them as integers. This prevents almost-neutral cases and a small
    final unmatched remainder from changing sides due to summation order.
    Construct at most K pairs after sorting. No optimization package needed.
    """
    p = np.asarray(probabilities, dtype=float)
    if (
        p.ndim != 1
        or not p.size
        or not np.isfinite(p).all()
        or p.min() < 0
        or p.max() > 1
    ):
        raise ValueError("Expected a nonempty one-dimensional bank of probabilities")
    n = len(p)
    ratios = [float(v).as_integer_ratio() for v in p]
    scale = max(den for _, den in ratios)
    z = [num * (scale // den) for num, den in ratios]
    total = sum(z)
    centered = [n * t - total for t in z]
    low = sorted((-v, i) for i, v in enumerate(centered) if v < 0)
    high = sorted((v, j) for j, v in enumerate(centered) if v > 0)
    rows = [(i, i, 0.5, 1 / n) for i, v in enumerate(centered) if not v]
    r = s = 0
    take_a = take_b = 0
    while r < len(low) and s < len(high):
        a, i = low[r]
        b, j = high[s]
        flow = min(a - take_a, b - take_b)
        # Probability times weight is flow/(n*a) for i and flow/(n*b) for j.
        mass = flow * (a + b) / (n * a * b)
        rows.append((i, j, b / (a + b), mass))
        take_a += flow
        take_b += flow
        if take_a == a:
            r += 1
            take_a = 0
        if take_b == b:
            s += 1
            take_b = 0
    if r != len(low) or s != len(high) or take_a or take_b:
        raise ArithmeticError("Unbalanced centered mass")
    i, j, w, law = zip(*rows, strict=True)
    return Plan(
        np.array(law), np.array(i), np.array(j), np.array(w), total / (scale * n)
    )
