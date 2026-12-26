"""Forecast a three-assay trajectory from an observed oral-test prefix.

Time is the second axis and assay is the last. An input to a fitted model
ends at its stated cutoff. A fit contains aggregate coefficients only.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .blood_response import PENALTY

MARKERS = ("glucose", "insulin", "total_glp1")
UNITS = ("mg/dL", "µU/mL", "pM")
RAW_TIMES = (-10, -5, 0, 30, 60, 90, 120)
TIMES = RAW_TIMES[2:]
ORIGINS = TIMES[1:-1]
FITS = ("own", "joint", "latest", "fasting", "change")
METHODS = (*FITS, "carry", "median")

Vector = NDArray[np.float64]


def _panel(a: ArrayLike, times: int) -> Vector:
    x = np.asarray(a, dtype=np.float64)
    if x.ndim != 3 or x.shape[1:] != (times, len(MARKERS)) or not len(x):
        raise ValueError(f"Expected people × {times} times × 3 markers")
    if not np.isfinite(x).all() or np.any(x <= 0):
        raise ValueError("Assays must be finite and strictly positive")
    return x


def with_baseline(panel: ArrayLike, *, baseline: str = "mean") -> Vector:
    """Form a five-panel series from seven draws. Average before taking logs."""
    a = _panel(panel, 7)
    if baseline not in ("mean", "zero"):
        raise ValueError("Expected mean of three draws or zero-minute draw")
    b = a[:, 2:].copy()
    if baseline == "mean":
        b[:, 0] = a[:, :3].mean(axis=1)
    return b


@dataclass(frozen=True)
class LogFit:
    """A training-fold response surface with input and output time flattened."""

    center: Vector
    scale: Vector
    bias: Vector
    weights: Vector

    @classmethod
    def fit(cls, x: Vector, y: Vector, *, separate: bool = False) -> LogFit:
        """Fit log endpoints. Separate fits only use a marker's own input columns."""
        n, p = x.shape
        if n < 2 or y.ndim != 2 or len(y) != n or not p or not y.shape[1]:
            raise ValueError("Two or more paired training rows required")
        if separate and (p % 3 or y.shape[1] % 3):
            raise ValueError("Separate fits require complete three-marker panels")
        center = x.mean(axis=0)
        scale = x.std(axis=0)
        scale[scale <= 1e-12] = 0
        z = np.divide(
            x - center, scale, out=np.zeros_like(x, dtype=float), where=scale > 0
        )
        bias = y.mean(axis=0)
        gram = z.T @ z / n + PENALTY * np.eye(p)
        rhs = z.T @ (y - bias) / n
        if separate:
            weights = np.zeros_like(rhs)
            for k in range(3):
                s = slice(k, None, 3)
                weights[s, s] = np.linalg.solve(gram[s, s], rhs[s, s])
        else:
            weights = np.linalg.solve(gram, rhs)
        return cls(center, scale, bias, weights)

    def apply(self, x: Vector) -> Vector:
        if x.ndim != 2 or x.shape[1] != len(self.center) or not np.isfinite(x).all():
            raise ValueError("Incompatible log predictors")
        z = np.divide(
            x - self.center,
            self.scale,
            out=np.zeros_like(x, dtype=float),
            where=self.scale > 0,
        )
        return self.bias + z @ self.weights


def _features(logs: Vector) -> dict[str, Vector]:
    n = len(logs)
    all_levels = logs.reshape(n, -1)
    return {
        "own": all_levels,
        "joint": all_levels,
        "latest": logs[:, -1],
        "fasting": logs[:, 0],
        "change": (logs[:, 1:] - logs[:, :1]).reshape(n, -1),
    }


@dataclass(frozen=True)
class BloodCurve:
    """Direct forecasts after a fixed 75 g load, from an already formed baseline.

    Marker order is glucose, insulin and total GLP-1. Use the same baseline
    convention in fit and predict. No future panel or estimated dose enters
    the predictions, and the intermediate forecasts are never fed back.
    """

    n: int
    origin: int
    fits: dict[str, LogFit]
    median: Vector

    @property
    def observations(self) -> int:
        return TIMES.index(self.origin) + 1

    @classmethod
    def fit(cls, levels: ArrayLike, origin: int = 30) -> BloodCurve:
        if origin not in ORIGINS:
            raise ValueError("Origin must be 30, 60 or 90 min")
        logs = np.log(_panel(levels, len(TIMES)))
        n = len(logs)
        end = TIMES.index(origin) + 1
        inputs = _features(logs[:, :end])
        future = logs[:, end:]
        fits = {}
        for method, x in inputs.items():
            y = future - logs[:, :1] if method == "change" else future
            fits[method] = LogFit.fit(x, y.reshape(n, -1), separate=method == "own")
        return cls(n, origin, fits, np.median(future, axis=0))

    def predict_log(self, prefix: ArrayLike) -> dict[str, Vector]:
        """Receive exactly the observed panels, return later log concentrations."""
        logs = np.log(_panel(prefix, self.observations))
        n = len(logs)
        inputs = _features(logs)
        shape = (n, len(TIMES) - self.observations, len(MARKERS))
        out = {k: fit.apply(inputs[k]).reshape(shape) for k, fit in self.fits.items()}
        out["change"] += logs[:, :1]
        out["carry"] = np.broadcast_to(logs[:, -1:], shape)
        out["median"] = np.broadcast_to(self.median, shape)
        return out

    def predict(self, prefix: ArrayLike) -> dict[str, Vector]:
        """As predict_log, returning positive levels on the original assay scales."""
        try:
            with np.errstate(over="raise", under="raise"):
                return {k: np.exp(v) for k, v in self.predict_log(prefix).items()}
        except FloatingPointError as error:
            raise ValueError(
                "Prediction cannot be represented on the assay scale"
            ) from error
