"""Small survey-weighted quantile models. Only full training cycles fit weights."""

from __future__ import annotations

import numpy as np

OFFSETS = np.array([100.0, 50.0, 27.0, 5.5])
SCALES = np.array([15.0, 15.0, 6.0, 0.6])
LEVELS = np.array([0.1, 0.5, 0.9])
WIDTH = 12
L2 = 1e-4
SMOOTH = 0.025
SEEDS = (17, 41, 83)
FEATURES = {"fasting": 1, "body": 3, "a1c": 4}


def weights(w):
    w = np.asarray(w, dtype=float)
    if w.ndim != 1 or not np.isfinite(w).all() or not np.all(w > 0) or not w.size:
        raise ValueError("Expected positive finite weights")
    return w / w.sum()


def quantile(values, w, q):
    values = np.asarray(values, float)
    u = weights(w)
    if not (values.shape == u.shape and np.isfinite(values).all() and 0 < q < 1):
        raise ValueError("Invalid quantile")
    idx = np.argsort(values, kind="stable")
    j = np.searchsorted(np.cumsum(u[idx]), q)
    return float(values[idx[min(j, len(idx) - 1)]])


def design(x, n):
    x = np.asarray(x, float)
    if (
        x.ndim != 2
        or n not in FEATURES.values()
        or x.shape[1] < n
        or not np.isfinite(x[:, :n]).all()
    ):
        raise ValueError("Insufficient or missing fasting inputs")
    scaled = np.clip((x[:, :n] - OFFSETS[:n]) / SCALES[:n], -5, 5)
    return np.column_stack([np.ones(len(x)), scaled])


def split(params, d):
    """Layout is intercept and skip, then hidden layer and readout."""
    lead = d * 3
    skip = params[:lead].reshape(d, 3)
    if len(params) == lead:
        return skip, None, None
    return (
        skip,
        params[lead : lead + WIDTH * d].reshape(d, WIDTH),
        params[lead + WIDTH * d :].reshape(WIDTH, 3),
    )


def evaluate(params, a):
    skip, u, v = split(params, a.shape[1])
    y = a @ skip
    if u is not None:
        y += np.tanh(a @ u) @ v
    return y


def objective(params, a, target, w):
    b, u, v = split(params, a.shape[1])
    raw = a @ b
    if u is not None:
        h = np.tanh(a @ u)
        raw += h @ v
    r = raw - target[:, None]
    root = np.sqrt(r * r + SMOOTH**2)
    loss = w @ (0.5 * root + (0.5 - LEVELS) * r).sum(axis=1)
    g = w[:, None] * (0.5 * r / root + 0.5 - LEVELS)
    db = a.T @ g
    loss += 0.5 * L2 * np.sum(b[1:] ** 2)
    db[1:] += L2 * b[1:]
    if u is None:
        return loss, db.ravel()
    du = a.T @ ((g @ v.T) * (1 - h * h))
    dv = h.T @ g
    loss += 0.5 * L2 * (np.sum(u[1:] ** 2) + np.sum(v**2))
    du[1:] += L2 * u[1:]
    dv += L2 * v
    return loss, np.concatenate((db.ravel(), du.ravel(), dv.ravel()))


def linear(a, target, w):
    from scipy.optimize import minimize

    start = np.zeros((a.shape[1], 3))
    start[0] = [quantile(target, w, t) for t in LEVELS]
    result = minimize(
        objective,
        start.ravel(),
        (a, target, w),
        method="L-BFGS-B",
        jac=True,
        options={"ftol": 1e-14, "gtol": 1e-9, "maxiter": 2000, "maxls": 60},
    )
    if not result.success or np.max(np.abs(result.jac)) > 1e-5:
        raise ValueError("Linear optimization did not converge")
    return result.x


def neural(a, target, w, start, seed):
    rng = np.random.Generator(np.random.PCG64(seed))
    u = rng.normal(0, 0.35, (a.shape[1], WIDTH))
    u[0] = 0
    v = rng.normal(0, 0.04, (WIDTH, 3))
    p = np.concatenate((start, u.ravel(), v.ravel()))
    m = np.zeros_like(p)
    s = np.zeros_like(p)
    for t in range(1, 1501):
        _, g = objective(p, a, target, w)
        m = 0.9 * m + 0.1 * g
        s = 0.999 * s + 0.001 * g * g
        step = 0.01 if t <= 1000 else 0.002
        p -= step * (m / (1 - 0.9**t)) / (np.sqrt(s / (1 - 0.999**t)) + 1e-8)
    if not np.isfinite(p).all():
        raise ValueError("Non-finite neural fit")
    return p


def fit(x, y, w, features):
    a = design(x, FEATURES[features])
    target = (y - 120) / 40
    if not np.isfinite(target).all() or target.shape != (len(a),) or len(w) != len(a):
        raise ValueError("Missing or misaligned targets")
    w = weights(w)
    start = linear(a, target, w)
    models = [neural(a, target, w, start, seed).tolist() for seed in SEEDS]
    return {
        features + "_linear": {"n": FEATURES[features], "members": [start.tolist()]},
        features + "_net": {"n": FEATURES[features], "members": models},
    }


def predict(fit, x):
    a = design(x, fit["n"])
    raw = 120 + 40 * np.mean(
        [evaluate(np.asarray(p), a) for p in fit["members"]], axis=0
    )
    if not np.isfinite(raw).all():
        raise ValueError("Non-finite prediction")
    crossed = (np.diff(raw, axis=1) < 0).any(axis=1)
    return np.maximum(0, np.sort(raw, axis=1)), crossed


def multiplier(q, y, w):
    left, mid, right = q.T
    span = np.where(y < mid, mid - left, right - mid)
    return quantile(np.abs(y - mid) / np.maximum(5, span), w, 0.8)


def interval(q, factor):
    if not np.isfinite(factor) or factor < 0:
        raise ValueError("Invalid calibration")
    left, mid, right = q.T
    lo = mid - factor * np.maximum(5, mid - left)
    hi = mid + factor * np.maximum(5, right - mid)
    return np.column_stack([np.maximum(0, lo), mid, hi])
