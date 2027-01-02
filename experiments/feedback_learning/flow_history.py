# SPDX-License-Identifier: MIT
"""Simple historical controls. A person is the unit of fitting and validation."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from flow_memory_model import BOTH


def configs(number):
    if number not in (1, 2):
        raise ValueError("One or two source curves")
    for h, pair in enumerate(BOTH):
        for source in (pair,) if number == 2 else [(pair[0],), (pair[1],)]:
            yield h, source


def shrinkage(changes):
    """Estimate the part of the mean shift reproduced across people.

    Mean squared norm minus the estimated sampling variance equals
    the mean of the cross-person inner products, exactly in finite samples.
    """
    if len(changes) < 2 or not np.isfinite(changes).all():
        raise ValueError("Need at least two complete training people")
    signal = np.sum(np.square(changes.mean(0)))
    noise = changes.var(axis=0, ddof=1).sum() / len(changes)
    return max(0.0, 1 - noise / signal) if signal > 0 else 0.0


def slope(x, y):
    num = (x * y).sum((0, 1))
    den = (x * x).sum((0, 1))
    return np.divide(num, den, out=np.zeros_like(num), where=den > 1e-24)


@dataclass(frozen=True)
class History:
    means: np.ndarray
    number: int
    weight: float
    scalar: np.ndarray
    local: np.ndarray

    def predict(self, h, source, visits):
        """Only source curves can enter a cross-visit prediction."""
        if (
            (h, source) not in set(configs(self.number))
            or visits.shape != (len(source), self.means.shape[-1])
            or not np.isfinite(visits).all()
            or (visits < 0).any()
        ):
            raise ValueError("Wrong or incomplete source visits")
        x = visits.mean(0)
        expected = self.means[list(source)].mean(0)
        target = self.means[h]
        delta = target - expected
        return {
            "arm_mean": target,
            "raw": x,
            "adjusted": np.maximum(0, x + delta),
            "shrunk": np.maximum(0, x + self.weight * delta),
            "scalar": np.maximum(0, target + self.scalar * (x - expected).mean()),
            "pointwise": np.maximum(0, target + self.local * (x - expected)),
        }


def estimate(train, number):
    if (
        train.ndim != 3
        or train.shape[1:] != (3, 12)
        or not np.isfinite(train).all()
        or (train < 0).any()
    ):
        raise ValueError("Expected complete training rate curves")
    x = np.stack([train[:, list(src)].mean(1) for h, src in configs(number)], axis=1)
    y = np.stack([train[:, h] for h, src in configs(number)], axis=1)
    weight = shrinkage(y - x)
    x = x - x.mean(0)
    y = y - y.mean(0)
    return History(
        train.mean(0), number, weight, slope(x.mean(-1, keepdims=True), y), slope(x, y)
    )
