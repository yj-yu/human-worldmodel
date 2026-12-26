"""Transport a glucose trajectory using only early target assays.

Each prefix has rows for people, 0 and 30 minutes, then glucose and insulin.
References never include the later glucose levels used for scoring. Verify
disjoint identities before removing identifiers and calling this module.
"""

from __future__ import annotations

from dataclasses import dataclass
from numbers import Integral

import numpy as np
from numpy.typing import ArrayLike

from .blood_curve import LogFit, Vector


def _measurements(a: ArrayLike) -> tuple[Vector, Vector]:
    prefix = np.asarray(a, dtype=np.float64)
    if (
        prefix.ndim != 3
        or prefix.shape[1:] != (2, 2)
        or not len(prefix)
        or not np.isfinite(prefix).all()
        or np.any(prefix <= 0)
    ):
        raise ValueError("Expected positive glucose and insulin at 0 and 30 min only")
    logs = np.log(prefix)
    return logs[:, :, 0], logs[:, 1, 1] - logs[:, 0, 1]


@dataclass(frozen=True)
class EarlyGlucose:
    """Direct log glucose forecasts at 60, 90 and 120 minutes after a 75 g load."""

    own: LogFit
    joint: LogFit
    ratio: LogFit
    median: Vector

    @classmethod
    def fit(cls, prefix: ArrayLike, future_glucose: ArrayLike) -> EarlyGlucose:
        glucose, ratio = _measurements(prefix)
        future = np.asarray(future_glucose, dtype=np.float64)
        if (
            future.shape != (len(glucose), 3)
            or not np.isfinite(future).all()
            or np.any(future <= 0)
        ):
            raise ValueError("Expected positive paired glucose at 60, 90 and 120 min")
        y = np.log(future)
        return cls(
            LogFit.fit(glucose, y),
            LogFit.fit(np.column_stack([glucose, ratio]), y),
            LogFit.fit(glucose, ratio[:, None]),
            np.median(y, axis=0),
        )

    @property
    def slope(self) -> Vector:
        """Coefficient in log glucose per unit of log insulin ratio."""
        scale = self.joint.scale[-1]
        return self.joint.weights[-1] / scale if scale else np.zeros_like(self.median)

    def offsets(self, prefix: ArrayLike) -> dict[str, Vector]:
        """Single-reference increments learned from early readings alone."""
        glucose, r = _measurements(prefix)
        return {
            "conditional": (r[:, None] - self.ratio.apply(glucose)) * self.slope,
            "ratio_only": (r[:, None] - self.ratio.bias) * self.slope,
        }

    def predict_log(
        self, prefix: ArrayLike, references: ArrayLike | None = None
    ) -> dict[str, Vector]:
        """Frozen rules and optional mean shifts from other people's prefixes."""
        glucose, r = _measurements(prefix)
        shape = (len(glucose), len(self.median))
        out = {
            "own": self.own.apply(glucose),
            "joint": self.joint.apply(np.column_stack([glucose, r])),
            "carry": np.broadcast_to(glucose[:, -1:], shape),
            "median": np.broadcast_to(self.median, shape),
        }
        if references is not None:
            for method, d in self.offsets(references).items():
                out[method] = out["joint"] - d.mean(axis=0)
        return out


@dataclass(frozen=True)
class ReferenceRisk:
    """Per-time moments for scoring forecasts with disjoint local reference pools.

    The first term in risk is independent of k. The second arises from choosing
    the k reference people. The reference vector can differ from the error
    vector. No person supplies a correction to their own prediction.
    """

    n: int
    bias: Vector
    centered: Vector
    pool_variance: Vector

    @classmethod
    def from_rows(cls, errors: ArrayLike, corrections: ArrayLike) -> ReferenceRisk:
        e = np.asarray(errors, dtype=np.float64)
        z = np.asarray(corrections, dtype=np.float64)
        if (
            e.shape != z.shape
            or e.ndim != 2
            or len(e) < 3
            or not e.shape[1]
            or not np.isfinite(e).all()
            or not np.isfinite(z).all()
        ):
            raise ValueError("Need paired finite rows for at least three people")
        # Center before downdating second moments for numerical stability.
        pool = len(z) - 1
        mean = z.mean(axis=0)
        dev = z - mean
        outside = mean - dev / pool
        var = ((dev * dev).sum(axis=0) - (1 + 1 / pool) * dev * dev) / pool
        adjusted = e - outside
        return cls(
            len(e),
            adjusted.mean(axis=0),
            adjusted.var(axis=0),
            np.maximum(0.0, var).mean(axis=0),
        )

    def sampling(self, k: int) -> Vector:
        if isinstance(k, bool) or not isinstance(k, Integral) or not 1 <= k < self.n:
            raise ValueError("Need k from 1 to the number of other people")
        return self.pool_variance * (self.n - 1 - k) / (k * (self.n - 2))

    def mse(self, k: int) -> Vector:
        return self.bias**2 + self.centered + self.sampling(k)
