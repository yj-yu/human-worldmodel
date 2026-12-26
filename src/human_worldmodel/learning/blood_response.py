"""A population response and a context correction for a fixed 75 g OGTT.

Rows are people, never draws. The feature is a log change from fasting to
30 minutes within the same analyte. There is no conversion to secretion,
interstitial glucose, gene expression or a response to an arbitrary meal.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

MARKERS = ("glucose", "insulin", "c_peptide", "glucagon")
METHODS = ("common", "carry", "own", "context")
PENALTY = 0.10

Vector = NDArray[np.float64]


def _positive(values: ArrayLike) -> Vector:
    a = np.asarray(values, dtype=np.float64)
    if not np.isfinite(a).all() or np.any(a <= 0):
        raise ValueError("Assays must be finite and strictly positive")
    return a


def changes(panel: ArrayLike) -> tuple[Vector, Vector]:
    """Compute 30 and 120 min changes. Only training and scoring see minute 120."""
    a = _positive(panel)
    if a.ndim != 3 or a.shape[1] != 3 or a.shape[2] not in (2, 4):
        raise ValueError("Expected people × (0, 30, 120 min) × (2 or 4 markers)")
    base, now, end = np.moveaxis(np.log(a), 1, 0)
    return now - base, end - base


@dataclass(frozen=True)
class Response:
    """Aggregate linear fit in log units, with either a 0 or 30 min anchor.

    Coefficient axes are early marker, late marker. The diagonal of a joint
    regression is *not* a same-marker-only fit, so solve the latter separately.
    """

    n: int
    anchor: int
    center: Vector
    scale: Vector
    common: Vector
    own: Vector
    weights: Vector

    @classmethod
    def fit(cls, panel: ArrayLike, *, anchor: int = 0) -> Response:
        """Fit one joint model and its controls on the identical training people."""
        x, y = changes(panel)
        n, p = x.shape
        if n < 2 or anchor not in (0, 30):
            raise ValueError("Need at least two people and an anchor at 0 or 30 min")
        if anchor == 30:
            y = y - x
        center = x.mean(axis=0)
        scale = x.std(axis=0)
        # A repeated constant ratio can differ by a few ulps after taking logs.
        scale[scale <= 1e-12] = 0
        common = y.mean(axis=0)
        z = np.divide(x - center, scale, out=np.zeros_like(x), where=scale > 0)
        gram = z.T @ z / n + PENALTY * np.eye(p)
        cov = z.T @ (y - common) / n
        weights = np.linalg.solve(gram, cov)
        own = cov.diagonal() / gram.diagonal()
        return cls(n, anchor, center, scale, common, own, weights)

    def _standardized(self, x: ArrayLike) -> Vector:
        early = np.asarray(x, dtype=np.float64)
        if early.shape[-1:] != self.center.shape or not np.isfinite(early).all():
            raise ValueError("Expected one finite log change per fitted marker")
        return np.divide(
            early - self.center,
            self.scale,
            out=np.zeros_like(early),
            where=self.scale > 0,
        )

    def corrections(self, x: ArrayLike) -> Vector:
        """Break the context correction down by input and output in log units."""
        return self._standardized(x)[..., :, None] * self.weights

    def predict_log(self, x: ArrayLike) -> dict[str, Vector]:
        """Forecast ln(C120/C0) from ln(C30/C0), regardless of the fit anchor."""
        early = np.asarray(x, dtype=np.float64)
        z = self._standardized(early)
        ref = np.broadcast_to(self.common, early.shape)
        if self.anchor == 30:
            ref = ref + early
        return {
            "common": ref,
            "carry": early,
            "own": ref + z * self.own,
            "context": ref + z @ self.weights,
        }

    def predict(self, observations: ArrayLike) -> dict[str, Vector]:
        """Return predicted 120 min multiples of fasting. Supply exactly two draws."""
        a = _positive(observations)
        if a.shape[-2:] != (2, len(self.center)):
            raise ValueError("Expected fasting and 30 min draws only")
        x = np.log(a[..., 1, :]) - np.log(a[..., 0, :])
        return {k: np.exp(v) for k, v in self.predict_log(x).items()}
