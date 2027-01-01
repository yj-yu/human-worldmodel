"""Proper scores and quantiles for one- or two-normal HbA1c forecasts.

Locations and SDs are in HbA1c percentage points. These are statistical
assumptions for comparing virtual populations, not clinical intervals.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike

from . import levels


def _arrays(*values):
    arrays = [np.asarray(v) for v in values]
    if any(
        a.dtype.kind not in "ifu"
        or a.ndim > 1
        or a.size == 0
        or not np.isfinite(a).all()
        for a in arrays
    ):
        raise ValueError("Expected finite scalars or vectors")
    return np.broadcast_arrays(*(a.astype(float, copy=False) for a in arrays))


def _cdf(z):
    return np.where(z == 0, 0.5, levels.normal(z))


def _expected_absolute(mu, sd):
    """Mean absolute normal deviation. Used in the CRPS energy identity."""
    z = mu / sd
    return mu * (2 * _cdf(z) - 1) + math.sqrt(2 / math.pi) * sd * np.exp(-0.5 * z * z)


def _moments(a, s, b, t):
    ab = _expected_absolute(a - b, np.hypot(s, t))
    aa = 2 * s / math.sqrt(math.pi)
    bb = 2 * t / math.sqrt(math.pi)
    return aa, ab, bb


def _inputs(first, left_sd, other, right_sd, right):
    a, s, b, t, w = _arrays(first, left_sd, other, right_sd, right)
    if np.any(s <= 0) or np.any(t <= 0) or np.any((w < 0) | (w > 1)):
        raise ValueError("Positive scales and a convex mixture required")
    return a, s, b, t, w


@dataclass(frozen=True, repr=False)
class Forecast:
    """Two normals, the second weighted by 'share'. No sample simulation."""

    first: ArrayLike
    left_sd: ArrayLike
    second: ArrayLike
    right_sd: ArrayLike
    share: ArrayLike

    def _read(self):
        return _inputs(self.first, self.left_sd, self.second, self.right_sd, self.share)

    def mean(self):
        a, _, b, _, w = self._read()
        return (1 - w) * a + w * b

    def cdf(self, value):
        a, s, b, t, w = self._read()
        (v,) = _arrays(value)
        return (1 - w) * _cdf((v - a) / s) + w * _cdf((v - b) / t)

    def crps(self, observed):
        """Continuous ranked probability score. Smaller is better."""
        a, s, b, t, w = self._read()
        (y,) = _arrays(observed)
        u = 1 - w
        aa, ab, bb = _moments(a, s, b, t)
        loss = u * _expected_absolute(a - y, s) + w * _expected_absolute(b - y, t)
        return loss - 0.5 * (aa * u * u + 2 * ab * u * w + bb * w * w)

    def quantile(self, probability):
        a, s, b, t, w = self._read()
        (u,) = _arrays(probability)
        if not np.all((u >= 1e-5) & (u <= 1 - 1e-5)):
            raise ValueError("Quantile outside numerical support")
        left = np.minimum(a - 8 * s, b - 8 * t)
        right = np.maximum(a + 8 * s, b + 8 * t)
        for _ in range(44):
            v = 0.5 * (left + right)
            small = (1 - w) * _cdf((v - a) / s) + w * _cdf((v - b) / t) < u
            left, right = np.where(small, v, left), np.where(small, right, v)
        return (left + right) / 2


def gaussian(mean, sd):
    return Forecast(mean, sd, mean, sd, 0.0)


def min_crps_share(first, left_sd, second, right_sd, observed):
    """Fit one mixing weight to paired, held-out locations.

    The quadratic curvature is twice the integrated squared CDF distance.
    Use the first component on a numerical tie. No density estimation.
    """
    a, s, b, t, _ = _inputs(first, left_sd, second, right_sd, 0.0)
    (y,) = _arrays(observed)
    aa, ab, bb = _moments(a, s, b, t)
    linear = _expected_absolute(b - y, t) - _expected_absolute(a - y, s) + aa - ab
    curvature = (2 * ab - aa - bb).mean()
    if curvature < 1e-9:
        return 0.0
    return float(np.clip(-linear.mean() / curvature, 0, 1))
