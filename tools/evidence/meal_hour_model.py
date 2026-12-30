"""Fit a 120-minute CGM change from two or three earlier readings.

All learning is done on held-in people. The two issue functions receive
a prefix only. Neither the target nor the other issue can affect a prediction.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

PLAN = "5610168471e104b6be4fd489bebd66343daa0ab5"
MINUTES = (15, 30, 60)
TARGET = 120
SCALE = 20.0
PENALTY = 0.1
DECAY = 45
SEED = 39712
ROOT = Path(__file__).resolve().parent
FIT = ROOT / "meal_hour_fit.json"
DEV = ROOT / "meal_hour_internal.json"
EXT = ROOT / "meal_hour_transfer.json"
MODELS = ("residual", "signals")
RULES = (
    "zero",
    "body",
    *(f"{k}_{c}" for c in (30, 60) for k in ("last", "decay", *MODELS)),
)
SPEC = {
    "plan": PLAN,
    "observations": list(MINUTES),
    "target": TARGET,
    "scale": SCALE,
    "huber": 1,
    "penalty": PENALTY,
    "decay": DECAY,
    "quantile": 0.9,
    "seed": SEED,
}


def weights(groups):
    """Every participant has the same total mass."""
    ids = np.asarray(groups)
    if ids.ndim != 1 or not len(ids):
        raise ValueError("Need participant labels")
    unique, idx, count = np.unique(ids, return_inverse=True, return_counts=True)
    return 1.0 / (len(unique) * count[idx])


def quantile(values, w):
    """Weighted empirical left quantile, without interpolating between errors."""
    x = np.asarray(values, dtype=float)
    w = np.asarray(w, dtype=float)
    if (
        x.ndim != 1
        or w.shape != x.shape
        or not len(x)
        or not (np.isfinite(x) & np.isfinite(w) & (w > 0)).all()
    ):
        raise ValueError("Invalid empirical sample")
    order = np.argsort(x, kind="stable")
    cumulative = np.cumsum(w[order])
    # Roundoff at exact boundaries must not select the next observation.
    reach = cumulative / cumulative[-1]
    k = np.searchsorted(reach, 0.9 - 1e-13)
    return float(x[order[k]])


def huber(x, y, w):
    """IRLS on a convex Huber objective with an unpenalized intercept."""
    x, y, w = [np.asarray(v, dtype=float) for v in (x, y, w)]
    if x.ndim != 2 or not x.size or y.shape != (len(x),) or w.shape != y.shape:
        raise ValueError("Invalid regression shapes")
    if not (
        np.isfinite(x).all()
        and np.isfinite(y).all()
        and np.isfinite(w).all()
        and (w > 0).all()
    ):
        raise ValueError("Invalid regression values")
    if not np.allclose(x[:, 0], 1) or not np.isclose(w.sum(), 1):
        raise ValueError("Need an intercept and unit total mass")
    prior = np.eye(x.shape[1]) * PENALTY
    prior[0, 0] = 0
    theta = np.zeros(x.shape[1])
    for _ in range(300):
        err = y - x @ theta
        wt = w / np.maximum(np.abs(err), 1)
        xt = x.T * wt
        step = np.linalg.solve(xt @ x + prior, xt @ y)
        if np.max(np.abs(theta - step)) <= 1e-10:
            return step
        theta = step
    raise ArithmeticError("Huber solve did not converge")


def inputs(early, body):
    """Expect observations only through issue and a 15/30/60/120 simulation."""
    early, body = np.asarray(early, dtype=float), np.asarray(body, dtype=float)
    if (
        early.ndim != 2
        or not len(early)
        or early.shape[1] not in (2, 3)
        or body.shape != (len(early), 4)
    ):
        raise ValueError(
            "Expected two or three received changes and four simulated values"
        )
    if not np.isfinite(early).all() or not np.isfinite(body).all():
        raise ValueError("Missing reading or simulation")
    return early, body, MINUTES[early.shape[1] - 1]


def layout(early, body, cutoff, kind):
    curve = body if kind == "residual" else np.zeros_like(body)
    error = early - curve[:, : early.shape[1]]
    a = curve[:, -1] + np.exp((cutoff - TARGET) / DECAY) * error[:, -1]
    design = np.column_stack((np.ones(len(early)), error / SCALE, curve[:, -1] / SCALE))
    return design, a


def fit_issue(early, body, truth, groups):
    y, b, cutoff = inputs(early, body)
    goal = np.asarray(truth, dtype=float)
    wt = weights(groups)
    if goal.shape != (len(y),) or wt.shape != goal.shape or not np.isfinite(goal).all():
        raise ValueError("Training labels do not match")
    fit = {}
    for kind in MODELS:
        x, a = layout(y, b, cutoff, kind)
        fit[kind] = huber(x, (goal - a) / SCALE, wt)
    return fit


def issue(fit, early, body):
    """The same fixed weights can score any number of new cases."""
    y, b, c = inputs(early, body)
    out = {f"last_{c}": y[:, -1].copy()}
    for kind in MODELS:
        x, a = layout(y, b, c, kind)
        theta = np.asarray(fit[kind], dtype=float)
        if theta.shape != (x.shape[1],) or not np.isfinite(theta).all():
            raise ValueError("Parameters do not match the observation cutoff")
        if kind == "residual":
            out[f"decay_{c}"] = a
        out[f"{kind}_{c}"] = a + SCALE * (x @ theta)
    return out


def both(fits, early, body):
    """Replay the two issues. Only a synthetic path crosses the cutoffs."""
    y, b, c = inputs(early, body)
    if c != 60:
        raise ValueError("Need both issue windows for this paired replay")
    return {
        "zero": np.zeros(len(y)),
        "body": b[:, -1].copy(),
        **issue(fits["30"], y[:, :2], b),
        **issue(fits["60"], y, b),
    }
