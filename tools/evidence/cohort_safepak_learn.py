"""Internal prediction checks on aggregate reports from a single study.

All regressions are evaluated out of sample by leaving one participant
out. A participant's endpoint is never a predictor. All transforms
and the fixed penalty were specified before individual scoring.
"""

from __future__ import annotations

import numpy as np

from .cohort_safepak import rounded

PENALTY = 12.0
FEATURES = (
    "a1c",
    "age",
    "bmi",
    "egfr",
    "fpg",
    "duration",
    "female",
    "biguanide",
    "su",
    "dpp4",
    "insulin",
)
UNITS = (1, 10, 5, 25, 40, 5, 1, 1, 1, 1, 1)


def predictors(q):
    return np.column_stack(
        [q[k] / unit for k, unit in zip(FEATURES, UNITS, strict=True)]
    )


def design(features):
    z = np.asarray(features, dtype=float)
    if z.ndim != 2 or not np.isfinite(z).all():
        raise ValueError("Expected a finite design")
    return np.column_stack((np.ones(len(z)), z))


def ridge(features, y, offset=0.0):
    """Coefficient vector and exact leave-one-out forecasts.

    The fixed offset is a forecast computed from baseline data alone.
    X has no intercept on input. Full-data coefficients are for diagnostics.
    """
    x = design(features)
    y = np.asarray(y, dtype=float)
    z = np.asarray(offset, dtype=float)
    if (
        len(x) < 3
        or y.shape != (len(x),)
        or z.shape not in ((), y.shape)
        or not np.isfinite(y).all()
        or not np.isfinite(z).all()
    ):
        raise ValueError("Invalid outcome or offset")
    penalty = np.eye(x.shape[1]) * PENALTY
    penalty[0, 0] = 0
    smoother = np.linalg.solve(x.T @ x + penalty, x.T)
    beta = smoother @ (y - z)
    fit = x @ beta + z
    leverage = np.einsum("ij,ji->i", x, smoother)
    if np.any(leverage >= 1):
        raise ValueError("Degenerate fit")
    # Deletion identity for a linear smoother with fixed penalty.
    return beta, fit - (y - fit) * leverage / (1 - leverage)


def loo(features, y, offset=0.0):
    return ridge(features, y, offset)[1]


def other_mean(y, a):
    """Mean of *other* outcomes in the assigned arm."""
    out = np.zeros(len(a))
    for flag in (a, ~a):
        n = flag.sum()
        if n < 2:
            raise ValueError("Two or more participants per arm required")
        out[flag] = (y[flag].sum() - y[flag]) / (n - 1)
    return out


def squared_loss(m, y, a, tau):
    return (y - m - (a.astype(float) - 0.5) * tau) ** 2


def trained(x, y, tau, mean, *, earlier=None):
    """One endpoint, observed rows only. Y is in HbA1c percentage points."""
    a = x["active"]
    z = predictors(x)
    full = np.column_stack((z, a))
    offset = a * tau
    guesses = {
        "other_mean": other_mean(y, a),
        "simple": loo(np.column_stack((x["a1c"], a)), y),
        "full": loo(full, y),
        "offset": loo(full, y, offset),
    }
    if earlier is not None:
        guesses["visit"] = loo(np.column_stack((full, earlier)), y)
    m = loo(z, y)
    loss = {
        k: rounded(squared_loss(m, y, a, t).mean())
        for k, t in (("zero", 0.0), ("common", mean), ("individual", tau))
    }
    return guesses, loss
