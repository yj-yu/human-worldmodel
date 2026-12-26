"""Fit 120 min OGTT responses with only the named 30 min predictors.

One row per person. Training and evaluation use the same complete-person
panels as blood_response. At inference absent markers have no input slots.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike

from .blood_response import PENALTY, Vector, changes


@dataclass(frozen=True)
class PartialResponse:
    """Reduced ridge fit. Input bits follow the order in blood_response.MARKERS."""

    n: int
    inputs: tuple[int, ...]
    center: Vector
    scale: Vector
    common: Vector
    weights: Vector

    @classmethod
    def fit(cls, panel: ArrayLike, mask: int) -> PartialResponse:
        """Refit using only the selected columns, keeping every output."""
        x, y = changes(panel)
        n, p = x.shape
        if n < 2 or type(mask) is not int or not 0 <= mask < 1 << p:
            raise ValueError("Need two people and a valid observation mask")
        inputs = tuple(i for i in range(p) if (mask >> i) & 1)
        used = x[:, inputs]
        center, scale = used.mean(axis=0), used.std(axis=0)
        scale[scale <= 1e-12] = 0
        z = np.divide(used - center, scale, out=np.zeros_like(used), where=scale > 0)
        common = y.mean(axis=0)
        gram = z.T @ z / n + PENALTY * np.eye(len(inputs))
        rhs = z.T @ (y - common) / n
        weights = np.linalg.solve(gram, rhs) if inputs else np.zeros((0, p))
        return cls(n, inputs, center, scale, common, weights)

    def predict_log(self, x: ArrayLike) -> Vector:
        """Supply just the observed log ratios in input order."""
        a = np.asarray(x, dtype=np.float64)
        if a.shape[-1:] != self.center.shape or not np.isfinite(a).all():
            raise ValueError("Expected a finite log ratio per observed input")
        z = np.divide(
            a - self.center, self.scale, out=np.zeros_like(a), where=self.scale > 0
        )
        return self.common + z @ self.weights

    def predict(self, ratios: ArrayLike) -> Vector:
        """Map observed 30 min multiples of fasting to all 120 min multiples."""
        a = np.asarray(ratios, dtype=np.float64)
        if not np.isfinite(a).all() or np.any(a <= 0):
            raise ValueError("Observed ratios must be finite and strictly positive")
        return np.exp(self.predict_log(np.log(a)))
