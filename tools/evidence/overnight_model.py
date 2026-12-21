"""Small paired regressions with explicit forecast and update clocks."""

from __future__ import annotations

import numpy as np

SEED = 54731
DRAWS = 10000
REFERENCES = ("zero", "mean", "dose")
BRIDGE = (*REFERENCES, "forecast", "morning", "fasting", "fasting_hydration")


def vector(v, n=None):
    a = np.asarray(v, float)
    if (
        a.ndim != 1
        or not len(a)
        or (n is not None and len(a) != n)
        or not np.isfinite(a).all()
    ):
        raise ValueError("Expected a finite vector")
    return a


def slope(x, y):
    """Through the origin. Output can be a single response or a state vector."""
    ss = x @ x
    if ss <= 0:
        raise ValueError("No exposure variation from zero")
    return x @ y / ss


def fit(x, y, h=None):
    x = vector(x)
    y = vector(y, len(x))
    if len(x) < 2:
        raise ValueError("Too few training pairs")
    params = {"zero": 0.0, "mean": y.mean(), "dose": slope(x, y)}
    if h is not None:
        a = np.column_stack((x, vector(h, len(x))))
        params["heat"] = np.linalg.solve(a.T @ a + np.diag([0.0, 1.0]), a.T @ y)
        u = x - x.mean()
        b = u @ (y - y.mean()) / (u @ u) if np.ptp(x) > 0 else 0.0
        params["intercept"] = np.array([y.mean() - b * x.mean(), b])
    return params


def apply(params, x, h=None):
    x = vector(x)
    out = {
        "zero": np.zeros_like(x),
        "mean": np.full_like(x, params["mean"]),
        "dose": x * params["dose"],
    }
    if "heat" in params:
        out["heat"] = x * params["heat"][0] + vector(h, len(x)) * params["heat"][1]
        out["intercept"] = params["intercept"][0] + x * params["intercept"][1]
    return out


def fit_bridge(x, y, z, g0):
    """Use observed z only for fitting the readouts in training people."""
    x = vector(x)
    y = vector(y, len(x))
    g0 = vector(g0, len(x))
    if z.shape != (len(x), 3) or not np.isfinite(z).all():
        raise ValueError("Incomplete hydration state")
    readout = np.linalg.solve(z.T @ z + np.eye(3), z.T @ np.stack((y, y - g0), axis=1))
    return {
        **fit(x, y),
        "state": slope(x, z),
        "raw": readout[:, 0],
        "increment": readout[:, 1],
    }


def forecast(params, x):
    """Sealed day 4 forecast. No test-day observations are arguments."""
    x = vector(x)
    z = x[:, None] * params["state"]
    return {**apply(params, x), "forecast": z @ params["raw"]}


def update(params, z, g0):
    """At day 5 time 0. No post-load labels enter this function."""
    g0 = vector(g0)
    if z.shape != (len(g0), 3) or not np.isfinite(z).all():
        raise ValueError("Missing morning state")
    return {
        "morning": z @ params["raw"],
        "fasting": g0.copy(),
        "fasting_hydration": g0 + z @ params["increment"],
    }


def validate(x, y, *, h=None, z=None, g0=None):
    """Cross-fit all stages on the same person-level support for this time."""
    x = vector(x)
    y = vector(y, len(x))
    if len(x) < 3:
        raise ValueError("Too few complete pairs")
    if (z is not None) != (g0 is not None) or (h is not None and z is not None):
        raise ValueError("Ambiguous model")
    out = {}
    for i in range(len(x)):
        keep = np.arange(len(x)) != i
        test = ~keep
        if z is None:
            params = fit(x[keep], y[keep], h[keep] if h is not None else None)
            row = apply(params, x[test], h[test] if h is not None else None)
        else:
            params = fit_bridge(x[keep], y[keep], z[keep], g0[keep])
            row = {**forecast(params, x[test]), **update(params, z[test], g0[test])}
        for key, v in row.items():
            out.setdefault(key, []).append(v.item())
    return {k: np.array(v) for k, v in out.items()}


def maeshift(y, paths, which="dose", reference="mean"):
    return np.abs(paths[which] - y) - np.abs(paths[reference] - y)


def draw(n, samples=DRAWS, seed=SEED):
    if n < 3 or samples < 1:
        raise ValueError("Need at least three people")
    rng = np.random.default_rng(seed)
    ids = rng.integers(n, size=(samples, n))
    return np.array([np.bincount(r, minlength=n) for r in ids])


def resample(x, y, weights):
    """All copies of the test person's two visits leave each bootstrap fit."""
    x = vector(x)
    y = vector(y, len(x))
    w = np.asarray(weights, float)
    if (
        w.ndim != 2
        or w.shape[1] != len(x)
        or np.any(w < 0)
        or not np.isfinite(w).all()
        or not np.all(w.sum(1) == len(x))
        or not np.all(w == np.rint(w))
    ):
        raise ValueError("Expected participant multiplicities")
    if np.any(x == 0):
        raise ValueError("Paired doses required")
    w = w[np.count_nonzero(w, axis=1) >= 2]
    if not len(w):
        raise ValueError("No draws with two different people")
    # The diagonal of an all-ones matrix is zeroed to remove the scored
    # person from the training sufficient statistics, even if repeated.
    complement = 1 - np.eye(len(x))

    def omit(values):
        return (w * values) @ complement

    means = omit(y) / omit(np.ones_like(y))
    doses = x * omit(x * y) / omit(x * x)
    refit = np.abs(doses - y) - np.abs(means - y)
    fixed = maeshift(y, validate(x, y))
    return (w * refit).sum(1) / len(x), w @ fixed / len(x)


def primary(x, y):
    x = vector(x)
    y = vector(y, len(x))
    if len(x) < 4:
        raise ValueError("Need at least four people")
    weights = draw(len(x))
    refit, fixed = resample(x, y, weights)
    paths = validate(x, y)
    difference = maeshift(y, paths)
    shifts = []
    for i in range(len(x)):
        k = np.arange(len(x)) != i
        shifts.append(maeshift(y[k], validate(x[k], y[k])).mean())
    return {
        "people": len(x),
        "mae_shift": difference.mean(),
        "improved_tied_worse": [
            np.count_nonzero(difference < 0),
            np.count_nonzero(difference == 0),
            np.count_nonzero(difference > 0),
        ],
        "omission_range": [min(shifts), max(shifts)],
        "refitted_interval": np.quantile(refit, [0.025, 0.975]),
        "fixed_interval": np.quantile(fixed, [0.025, 0.975]),
        "excluded_draws": len(weights) - len(refit),
        "correlation": np.corrcoef(x, y)[0, 1]
        if np.ptp(x) > 0 and np.ptp(y) > 0
        else None,
        "centered_slope_per_ml_kg": fit(x, y, np.zeros_like(x))["intercept"][1] / 40,
        "through_zero_per_ml_kg": slope(x, y) / 40,
    }
