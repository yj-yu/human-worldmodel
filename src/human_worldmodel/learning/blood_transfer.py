"""Recenter a fixed glucose challenge forecast on separate reference people.

Only complete references contribute to the intercept. The scored person's
two-hour measurement is never supplied to the prediction function.
"""

from __future__ import annotations

from dataclasses import dataclass
from numbers import Integral, Real

import numpy as np
from numpy.typing import ArrayLike

from .blood_response import Response, Vector, changes


def _fraction(value: float) -> float:
    if not isinstance(value, Real) or not 0 <= value <= 1:
        raise ValueError("Correction fraction must be between zero and one")
    return float(value)


def recalibrate(
    source: Response,
    references: ArrayLike,
    observations: ArrayLike,
    fraction: float = 1.0,
) -> dict[str, Vector]:
    """Return log forecasts from fasting and 30 min draws, with a local offset.

    Supply disjoint people in source, references and observations. Reference
    rows include the two-hour draw. The caller is responsible for participant
    identity checks before de-identifying the arrays.
    """
    x, y = changes(references)
    if not len(y):
        raise ValueError("Supply at least one completed reference test")
    a = _fraction(fraction)
    prefix = np.asarray(observations, dtype=np.float64)
    if (
        prefix.shape[-2:] != (2, len(source.center))
        or not np.isfinite(prefix).all()
        or np.any(prefix <= 0)
    ):
        raise ValueError("Supply positive finite measurements at 0 and 30 minutes only")
    early = np.log(prefix[..., 1, :]) - np.log(prefix[..., 0, :])
    baseline = source.predict_log(early)
    return {
        key: baseline[key] + a * (y - predicted).mean(axis=0)
        for key, predicted in source.predict_log(x).items()
    }


@dataclass(frozen=True)
class ErrorMoments:
    """Target-panel summaries for evaluating a fixed rule, never for prediction."""

    n: int
    bias: Vector
    variance: Vector

    @classmethod
    def from_errors(cls, errors: ArrayLike) -> ErrorMoments:
        """Rows are different participants. Columns are predicted minus observed."""
        d = np.asarray(errors, dtype=np.float64)
        if d.ndim != 2 or min(d.shape) < 1 or len(d) < 2 or not np.isfinite(d).all():
            raise ValueError("Need at least two finite participant error vectors")
        return cls(len(d), d.mean(axis=0), d.var(axis=0, ddof=1))

    def expected_loss(self, k: int, fraction: float = 1.0) -> Vector:
        """Exact per-marker MSE over disjoint choices of one person and k others.

        Each draw d_i has variance (1 - 1/n) times the sample variance.
        Two distinct draws have covariance -variance/n. Expanding the square
        of d_i - a * mean(d_references) gives the expression below.
        """
        if isinstance(k, bool) or not isinstance(k, Integral) or not 1 <= k < self.n:
            raise ValueError("Reference count must be an integer from 1 to n-1")
        a = _fraction(fraction)
        retained = (1.0 - a) ** 2
        return (
            retained * self.bias**2
            + (1.0 + a * a / k - retained / self.n) * self.variance
        )
