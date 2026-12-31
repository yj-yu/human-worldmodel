"""Small models and grouped tests for meal-time heart rate changes."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .meal_flow_model import fit, predict
from .meal_heart_data import ENERGY, HORIZONS, WIDTH

ALPHA = 0.1
GAMMA = 0.03
DECAY = 0.01
SEEDS = range(31, 36)
HIDDEN = 8


def group_ids(person):
    _, k, c = np.unique(person, return_inverse=True, return_counts=True)
    return k, c


def weights(person):
    k, c = group_ids(person)
    return 1 / (len(c) * c[k])


def by_person(person, a):
    k, c = group_ids(person)
    out = np.zeros((len(c), *a.shape[1:]))
    np.add.at(out, k, a)
    return out / c.reshape((len(c),) + (1,) * (a.ndim - 1))


def standard(x, w):
    mean = w @ x
    sd = np.sqrt(w @ (x - mean) ** 2)
    sd[sd < 1e-10] = 1.0
    return mean, sd


def lab(*, blind=False, duration=10):
    beta = fit(blind=blind)
    times = np.array(HORIZONS)[:, None] - np.arange(WIDTH) - 0.5
    return np.array(
        [predict(beta, kcal, times, duration)[..., 0].mean(axis=1) for kcal in ENERGY]
    )


@dataclass(frozen=True)
class Ridge:
    center: np.ndarray
    scale: np.ndarray
    mean: np.ndarray
    slopes: np.ndarray

    def predict(self, x):
        columns = len(self.center)
        if x.shape[-1] < columns:
            raise ValueError("Missing features")
        return ((x[..., :columns] - self.center) / self.scale) @ self.slopes + self.mean


def ridge(train, *, context=False):
    x = train.x[:, :3] if context else train.x
    y = train.y
    w = weights(train.person)
    mean, sd = standard(x, w)
    z = (x - mean) / sd
    base = w @ y
    lhs = z.T @ (w[:, None] * z) + ALPHA * np.eye(z.shape[1])
    b = np.linalg.solve(lhs, z.T @ (w[:, None] * (y - base)))
    return Ridge(mean, sd, base, b)


def rbf(train, test):
    from scipy.spatial.distance import cdist

    w = weights(train.person)
    mean, sd = standard(train.x, w)
    start = w @ train.y
    x = (train.x - mean) / sd

    def kernel(z):
        return np.exp(-cdist((z - mean) / sd, x, "sqeuclidean") / (2 * x.shape[1]))

    # Solve (K + lambda W^-1) a = centered changes.
    a = np.linalg.solve(kernel(train.x) + np.diag(GAMMA / w), train.y - start)
    return start + kernel(test) @ a


def split_neural(p, d, h):
    a = d * HIDDEN
    b = a + HIDDEN
    c = b + HIDDEN * h
    return p[:a].reshape(d, HIDDEN), p[a:b], p[b:c].reshape(HIDDEN, h), p[c:]


def objective(p, x, y, w):
    """Person-weighted mean loss and full gradient, biases unpenalized."""
    a, b, c, d = split_neural(p, x.shape[1], y.shape[1])
    t = np.tanh(x @ a + b)
    err = t @ c + d - y
    delta = 2 * w[:, None] * err / y.shape[1]
    loss = np.sum(delta * err) / 2 + DECAY * ((a * a).sum() + (c * c).sum())
    hidden = (delta @ c.T) * (1 - t * t)
    grad = np.r_[
        (x.T @ hidden + 2 * DECAY * a).ravel(),
        hidden.sum(axis=0),
        (t.T @ delta + 2 * DECAY * c).ravel(),
        delta.sum(axis=0),
    ]
    return loss, grad


def neural(train, test, *, context=False, iterations=300, capture=None):
    """Optionally export the five pooled models for independent, offline inference."""
    from scipy.optimize import minimize

    w = weights(train.person)
    features = train.x[:, :3] if context else train.x
    center, scale = standard(features, w)
    base, sigma = standard(train.y, w)
    x, y = (features - center) / scale, (train.y - base) / sigma
    n, h = x.shape[1], y.shape[1]
    z = (test[:, :n] - center) / scale
    estimates = []
    stats = []
    if capture is not None:
        capture.update(center=center, scale=scale, mean=base, sigma=sigma, networks=[])
    for seed in SEEDS:
        rng = np.random.default_rng(seed)
        init = np.r_[
            rng.normal(0, np.sqrt(2 / (n + HIDDEN)), n * HIDDEN),
            np.zeros(HIDDEN),
            rng.normal(0, np.sqrt(2 / (h + HIDDEN)), HIDDEN * h),
            np.zeros(h),
        ]
        solution = minimize(
            objective,
            init,
            args=(x, y, w),
            method="L-BFGS-B",
            jac=True,
            options={"maxiter": iterations, "ftol": 1e-12, "gtol": 1e-7},
        )
        a, b, c, d = split_neural(solution.x, n, h)
        estimate = base + sigma * (np.tanh(z @ a + b) @ c + d)
        if not np.isfinite(estimate).all():
            raise ValueError("Nonfinite ensemble member")
        estimates.append(estimate)
        if capture is not None:
            capture["networks"].append([a, b, c, d])
        stats.append((int(solution.success), solution.nit))
    return np.mean(estimates, axis=0), stats


def folds(d):
    for person in np.unique(d.person):
        test = d.person == person
        yield d.subset(~test), test


def memory(train):
    """Fit the shared gain on out-of-person residuals, within an outer fold."""
    i, j = train.pairs()
    if not len(i):
        return 0.0
    residual = np.empty_like(train.y)
    for inner, held in folds(train):
        residual[held] = train.y[held] - ridge(inner).predict(train.x[held])
    w = weights(train.person[j])
    den = float(w @ np.sum(residual[i] ** 2, axis=1))
    num = float(w @ np.sum(residual[i] * residual[j], axis=1))
    return float(np.clip(num / den, 0, 1)) if den > 0 else 0.0


def cross(d, *, full=True):
    """Predictions of change from this morning's baseline, even for copies."""
    first, later = d.pairs()
    out = {k: np.empty_like(d.y) for k in ("mean", "context", "ridge")}
    out.update(
        carry=np.zeros_like(d.y), dose=lab()[d.recipe], clock=lab(blind=True)[d.recipe]
    )
    if full:
        for key in ("kernel", "neural", "neuralContext"):
            out[key] = np.empty_like(d.y)
    stats = {"neural": [], "neuralContext": []}
    correction = np.zeros_like(d.y[later])
    gains = []
    for train, held in folds(d):
        x = d.x[held]
        model = ridge(train)
        out["mean"][held] = model.mean
        out["context"][held] = ridge(train, context=True).predict(x)
        out["ridge"][held] = model.predict(x)
        where = held[later]
        if where.any():
            gain = memory(train)
            gains.append(gain)
            i = first[where]
            correction[where] = gain * (d.y[i] - model.predict(d.x[i]))
        if full:
            out["kernel"][held] = rbf(train, x)
            for mode in stats:
                out[mode][held], extra = neural(
                    train, x, context=mode == "neuralContext"
                )
                stats[mode] += extra
    pair = {k: v[later] for k, v in out.items()}
    pair["priorChange"] = d.y[first]
    pair["priorLevel"] = d.targets[first] - d.baseline[later, None]
    pair["memory"] = pair["ridge"] + correction
    return out, pair, np.array(gains), stats
