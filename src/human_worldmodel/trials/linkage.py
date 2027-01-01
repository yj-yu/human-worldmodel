"""How much does pairing a lab with its own participant matter?

The frozen second-stage predictor for i must be affine in one observed
input. A uniform, independent permutation per block reassigns the input j,
including fixed points. All costs keep patient i's intercept and slope.
These are moments over a labeling experiment on a finite cohort, not
clinical prediction intervals or randomization inference about treatment.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True, repr=False)
class Affine:
    intercept: np.ndarray
    slope: np.ndarray
    measurement: np.ndarray


def _vector(a, n, allow_nan=False):
    v = np.asarray(a)
    if (
        v.dtype.kind not in "iuf"
        or v.shape != (n,)
        or np.isinf(v).any()
        or (not allow_nan and np.isnan(v).any())
    ):
        raise ValueError("Require aligned finite real vectors")
    return v.astype(float)


def _prepare(model, outcomes, strata):
    z = np.asarray(strata)
    if z.ndim != 1 or not len(z) or z.dtype.kind not in "biu":
        raise ValueError("Expected integer block labels")
    n = len(z)
    a, b, x = (_vector(v, n) for v in (model.intercept, model.slope, model.measurement))
    y = _vector(outcomes, n, True)
    if not np.isfinite(y).any():
        raise ValueError("Missing every endpoint")
    labels, counts = np.unique(z, return_counts=True)
    if counts.max() > 2000:
        raise ValueError("Split large comparison blocks")
    return a, b, x, y, z, labels


def variance(cost):
    """Variance of a sum over a uniform random assignment, including ties."""
    m = np.asarray(cost)
    if (
        m.ndim != 2
        or not len(m)
        or m.shape[1] != len(m)
        or m.dtype.kind not in "iuf"
        or not np.isfinite(m).all()
    ):
        raise ValueError("Expected a finite square cost matrix")
    if len(m) == 1:
        return 0.0
    centered = (
        m - m.mean(axis=1, keepdims=True) - m.mean(axis=0, keepdims=True) + m.mean()
    )
    return float(np.sum(centered**2) / (len(m) - 1))


def summarize(model, outcomes, strata):
    """Exact expectations and sharp bounds with arbitrary missing outcomes.

    For a missing outcome, unlinked loss minus correct loss is
        mean_j |q_j - y| - |p - y|.
    The largest attainable value occurs at y=p. A minimum is attained
    beyond one of the ends of the combined support of the forecasts.
    This is -|mean(q)-p|, sometimes tighter than -mean(|q-p|).
    """
    a, b, x, y, z, labels = _prepare(model, outcomes, strata)
    n = len(y)
    ok = np.isfinite(y)
    linked = a + b * x
    expected = np.zeros(n)
    mean = np.zeros(n)
    lower = np.zeros(n)
    upper = np.zeros(n)
    discordance = np.zeros(n)
    diagonal = np.zeros(n)
    var = 0.0
    for code in labels:
        m = z == code
        p = a[m, None] + b[m, None] * x[None, m]
        target = y[m, None]
        if not np.isfinite(p).all():
            raise ValueError("Prediction overflow")
        mean[m] = p.mean(axis=1)
        discordance[m] = (x[m, None] != x[None, m]).mean(axis=1)
        diagonal[m] = 1 / len(p)
        cost = np.where(ok[m, None], np.abs(p - target), 0.0)
        var += variance(cost)
        expected[m] = cost.mean(axis=1)
        lower[m] = -np.abs(mean[m] - linked[m])
        upper[m] = np.abs(p - linked[m, None]).mean(axis=1)
    right = np.abs(linked[ok] - y[ok])
    centroid = np.abs(mean[ok] - y[ok])
    unlinked = expected[ok]
    total = float((unlinked - right).sum())

    def interval(v):
        return float((total + v[~ok].sum()) / n)

    return {
        "pool": n,
        "scored": int(ok.sum()),
        "blocks": len(labels),
        "moved_fraction": float(1.0 - diagonal[ok].mean()),
        "different_reading_fraction": float(discordance[ok].mean()),
        "linked_mae": float(right.mean()),
        "shuffled_mae": float(unlinked.mean()),
        "centroid_mae": float(centroid.mean()),
        "shuffled_minus_linked": float((unlinked - right).mean()),
        "centroid_minus_linked": float((centroid - right).mean()),
        "jensen": float((unlinked - centroid).mean()),
        "shuffle_sd": float(np.sqrt(var) / len(right)),
        "low": interval(lower),
        "high": interval(upper),
    }
