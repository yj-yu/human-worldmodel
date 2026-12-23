"""Causal pulse-response features for a known or simulated hypnogram."""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import night_kernel as generator
    from . import night_pulse_data as data
else:
    import night_kernel as generator
    import night_pulse_data as data

MODELS = ("clock", "sleep", "stage")
LAGS = (2.0, 10.0)
PENALTY = 0.01
OUT = data.HERE / "night_pulse_fit.json"
DRAWS = 2048
SEED = 738061


def features(level, occupation, mode):
    """Rows describe the interval ending at t. An unresolved gap carries
    the last label forward. This convention affects only the lagged state.
    """
    n = len(occupation)
    if mode not in MODELS or occupation.shape != (n, 4):
        raise ValueError("Invalid stage features")
    t = (np.arange(n) + 1) * 0.5
    fast = -np.expm1(-t / 3)
    slow = -np.expm1(-t / 40)
    base = (float(level) - 65.0) / 10
    x = np.column_stack((fast, slow, t / 360, fast * base))
    if mode == "clock":
        return x
    arr = occupation if mode == "stage" else occupation.sum(axis=1, keepdims=True)
    # Smooth the start from zero at bedtime. This gate reaches 1 when
    # the five-minute reference period ends. No training target precedes it.
    gate = np.minimum(1, t / 5)[:, None]
    columns = [x, gate * arr]
    for tau in LAGS:
        s = np.zeros_like(arr)
        gain = -np.expm1(-0.5 / tau)
        for i, row in enumerate(arr):
            prev = s[i - 1] if i else 0.0
            s[i] = prev + gain * (row - prev)
        columns.append(gate * s)
    return np.column_stack(columns)


def observed(labels):
    # Extend only into missing labels, with wake as the initial state.
    history = np.maximum.accumulate(
        np.where(labels >= 0, np.arange(len(labels)) + 1, 0)
    )
    return np.eye(5)[np.r_[0, labels][history], 1:]


def bank():
    # Expectations of these features equal features of expected occupancies.
    # Use one fixed draw table from the independent Sleep-EDF model.
    fit = json.loads(generator.OUT.read_text())
    rng = np.random.Generator(np.random.PCG64(SEED))
    u = rng.random((data.EPOCHS, DRAWS))
    return generator.Predictor(fit).draws("memory", u)


def population(paths):
    return np.stack([(paths == k).mean(axis=1) for k in range(1, 5)], axis=1)


def design(night, mode):
    x = features(night.level, observed(night.stages), mode)[night.mask]
    y = night.bpm[night.mask] - night.level
    return x.T @ x / len(y), x.T @ y / len(y)


def estimate(groups, penalty=PENALTY):
    xx, xy = zip(*groups, strict=True)
    mat = np.mean(xx, axis=0)
    return np.linalg.solve(mat + penalty * np.eye(len(mat)), np.mean(xy, axis=0))


def train(group, mode, penalty=PENALTY):
    return estimate([design(n, mode) for n in group if n.eligible], penalty)


def predict(level, occupation, mode, w):
    return level + features(level, occupation, mode) @ w


def gaps(n):
    """All-sleep and stage mean pulse minus wake *within* one night."""
    labels = n.stages[n.mask]
    hr = n.bpm[n.mask]
    wake = hr[labels == 0]
    if not len(wake):
        return np.full(5, np.nan)

    def difference(selection):
        return hr[selection].mean() - wake.mean() if np.any(selection) else np.nan

    return np.array(
        [difference(labels > 0), *(difference(labels == k) for k in range(1, 5))]
    )


def contrasts(group):
    shifts = np.stack([gaps(n) for n in group if n.eligible])
    return {
        "people": np.isfinite(shifts).sum(axis=0).tolist(),
        "bpm": np.nanmean(shifts, axis=0).round(9).tolist(),
    }


def response(labels, coefficients, binary=False):
    """Existing HWM pulse approach applied to sleep offsets every 30 s."""
    out = np.zeros(len(labels))
    targets = np.asarray(
        [0.0] + ([coefficients[0]] * 4 if binary else list(coefficients[1:]))
    )
    last = 0
    for i, k in enumerate(labels):
        if k >= 0:
            last = k
        prev = out[i - 1] if i else 0.0
        target = targets[last]
        tau = 0.65 if target > prev else 2.1
        out[i] = target + (prev - target) * np.exp(-0.5 / tau)
    return out
