"""Split conformal ranges for a fixed sequence of blood test forecasts.

An exchangeable unit is an entire participant, including all updates.
The split must be made by the caller, with no shared participant between
training, calibration and evaluation. Input levels use one fasting panel.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike

from .blood_curve import (
    MARKERS,
    METHODS,
    ORIGINS,
    TIMES,
    BloodCurve,
    Vector,
    _panel,
)

SCOPES = ("point", "visit", "series")
SLOTS = tuple(
    (origin, target, marker)
    for origin in ORIGINS
    for target in TIMES
    if target > origin
    for marker in MARKERS
)


def block(origin: int) -> slice:
    """Columns for a single update in the concatenated prediction schedule."""
    positions = [i for i, (at, _, _) in enumerate(SLOTS) if at == origin]
    if not positions:
        raise ValueError("Expected a forecast at 30, 60 or 90 minutes")
    return slice(positions[0], positions[-1] + 1)


BLOCKS = tuple(map(block, ORIGINS))


def rank(n: int) -> int:
    """One-based 80% split conformal quantile. Never cap an infeasible rank."""
    if type(n) is not int or n < 4:
        raise ValueError("At least four calibration participants needed for 80%")
    return (4 * (n + 1) + 4) // 5


def residuals(models: tuple[BloodCurve, ...], levels: ArrayLike) -> Vector:
    """Absolute log errors, axes participant × model × forecast slot.

    Score a full evaluation panel by issuing each forecast from its prefix
    only. This helper takes complete *outcomes*, unlike predict_log below.
    """
    rows = _panel(levels, len(TIMES))
    if tuple(m.origin for m in models) != ORIGINS:
        raise ValueError("Incomplete or unordered forecast schedule")
    parts = []
    for fitted in models:
        end = fitted.observations
        guesses = fitted.predict_log(rows[:, :end])
        observed = np.log(rows[:, end:])
        errors = np.stack([guesses[k] - observed for k in METHODS], axis=1)
        parts.append(np.abs(errors).reshape(len(rows), len(METHODS), -1))
    return np.concatenate(parts, axis=-1)


def radii(scale: ArrayLike, scores: ArrayLike) -> Vector:
    """Calibrate log half-widths by method, coverage scope and slot."""
    s = np.asarray(scale, dtype=float)
    e = np.asarray(scores, dtype=float)
    if (
        s.shape != (len(METHODS), len(SLOTS))
        or e.ndim != 3
        or e.shape[1:] != s.shape
        or not np.isfinite(s).all()
        or not np.isfinite(e).all()
        or np.any(e < 0)
        or np.any(s <= 0)
    ):
        raise ValueError("Expected positive scales and nonnegative finite errors")
    k = rank(len(e)) - 1
    u = e / s
    # Maximise over forecast slots *within each person*, before ranking.
    by_visit = np.empty_like(u)
    for window in BLOCKS:
        by_visit[..., window] = u[..., window].max(axis=-1, keepdims=True)
    by_series = u.max(axis=-1, keepdims=True)
    return np.stack(
        [s * np.partition(x, k, axis=0)[k] for x in (u, by_visit, by_series)],
        axis=1,
    )


@dataclass(frozen=True)
class BloodBands:
    models: tuple[BloodCurve, ...]
    n_calibration: int
    scale: Vector
    radius: Vector

    @classmethod
    def fit(cls, training: ArrayLike, calibration: ArrayLike) -> BloodBands:
        """Fit on training people only. Calibrate on separate complete people."""
        models = tuple(BloodCurve.fit(training, origin) for origin in ORIGINS)
        train = residuals(models, training)
        scale = np.maximum(np.sqrt(np.mean(train**2, axis=0)), 1e-6)
        errors = residuals(models, calibration)
        return cls(models, len(errors), scale, radii(scale, errors))

    def predict_log(
        self,
        prefix: ArrayLike,
        origin: int,
        *,
        method: str = "joint",
        scope: str = "series",
    ) -> tuple[Vector, Vector, Vector]:
        """Log prediction, lower and upper limits for *future* draws only."""
        cols = block(origin)
        if method not in METHODS or scope not in SCOPES:
            raise ValueError("Unknown method or coverage scope")
        fitted = self.models[ORIGINS.index(origin)]
        point = fitted.predict_log(prefix)[method]
        half = self.radius[METHODS.index(method), SCOPES.index(scope), cols].reshape(
            point.shape[1:]
        )
        return point, point - half, point + half
