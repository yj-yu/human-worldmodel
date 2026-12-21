"""A minimal pace-conditioned state. No participant or visit identifiers.

Use nominal walking minutes to predict a relative response following a
change in a schedule. All components are linear so that paths with the
same prehistory can subtract their states at the fork and start at zero.
"""

from __future__ import annotations

import numpy as np

SPEEDS = (0.0, 3.2, 6.0)
DECAY_MINUTES = (10, 90)
SAMPLING = {
    "closing": np.arange(-4, 1),
    "point": np.array([0]),
    "following": np.arange(1, 6),
}
TIMES = np.array([60, 120, 180])
TRAIN = {"light": (1,), "both": (1, 2), "moderate": (2,), "duration": (1, 2)}


def evolve(speed):
    """Return states at integer boundaries, including the initial zero."""
    v = np.asarray(speed, dtype=float)
    if v.ndim != 1 or not np.isfinite(v).all() or (v < 0).any():
        raise ValueError("Expected a nonnegative finite one-minute speed sequence")
    q = np.exp(-1 / np.asarray(DECAY_MINUTES, dtype=float))
    gain = (1 - q) / (1 - q**5) / SPEEDS[1]
    state = np.zeros((len(v) + 1, len(q)))
    for i, u in enumerate(v):
        state[i + 1] = q * state[i] + gain * u
    return state


def exposure(pace, starts=(50, 100, 150), duration=5):
    speed = np.zeros(int(TIMES[-1]) + 5)
    for t in starts:
        speed[t : t + duration] = pace
    return speed


def basis(timing, blind=False):
    offsets = SAMPLING[timing]
    return np.stack(
        [
            evolve(exposure(min(v, SPEEDS[1]) if blind else v))[
                TIMES[:, None] + offsets
            ].mean(axis=1)
            for v in SPEEDS
        ]
    )


def response(values, change):
    """Map a complete N by 3 visits by 4 readings cube to 3 follow-ups."""
    a = np.asarray(values, dtype=float)
    if a.ndim != 3 or a.shape[1:] != (3, 4) or not np.isfinite(a).all() or len(a) < 3:
        raise ValueError("Expected matched visits, including baselines")
    return a[:, :, 1:] - a[:, :, :1] if change else a[:, :, 1:].copy()


def fit(features, targets, arms, counts):
    """Closed form with per-person multiplicities. Zero excludes a person.

    Every person encounters the same schedules. The normal equations
    therefore need one summed outer product per design and one cross-
    product per person. The last axis of counts indexes training people.
    """
    weights = np.asarray(counts, dtype=float)
    if (
        weights.shape[-1:] != (len(targets),)
        or not np.isfinite(weights).all()
        or (weights < 0).any()
    ):
        raise ValueError("Invalid sampling weights")
    x = (features[list(arms)] - features[:1]).reshape(-1, features.shape[-1])
    y = (targets[:, list(arms)] - targets[:, :1]).reshape(len(targets), len(x))
    good = weights.reshape(-1, len(targets))
    size = good.sum(axis=-1)
    a = x.T @ x * size[:, None, None] + np.eye(x.shape[-1])
    b = good @ (y @ x)
    # A bootstrap training set can be empty when all draws are identical.
    # The ridge minimizer then equals zero.
    beta = np.linalg.solve(a, b[..., None])[..., 0]
    return beta.reshape((*weights.shape[:-1], x.shape[-1]))


def omit_one(counts):
    """All copies of each tested person get zero weight in their own fold."""
    w = np.asarray(counts, dtype=float)
    n = w.shape[-1]
    return w[..., None, :] * (1 - np.eye(n))


def rest_and_mean(targets):
    """Held-person mean per visit. Rest is used for absolute levels only."""
    n = len(targets)
    return np.einsum("ij,jkt->ikt", omit_one(np.ones(n)), targets) / (n - 1)


def predict(features, beta):
    return np.einsum("...p,ktp->...kt", beta, features)


def forecast(values, change, timing):
    targets = response(values, change)
    n = len(values)
    counts = np.ones(n)
    mean = rest_and_mean(targets)
    rest = mean[:, :1]
    ref = values[:, :, :1] if change else 0
    fitted = {"zero": np.zeros_like(targets), "mean": mean - rest}
    coefficients = {}
    for name, arms in TRAIN.items():
        design = basis(timing, blind=name == "duration")
        weights = fit(design, targets, arms, omit_one(counts))
        fitted[name] = predict(design, weights)
        coefficients[name] = fit(design, targets, arms, counts)
    levels = {name: ref + rest + delta for name, delta in fitted.items()}
    return targets, fitted, levels, coefficients
