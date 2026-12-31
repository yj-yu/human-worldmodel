"""One-minute causal exercise-response filters, fit to Dublin group contrasts."""

from __future__ import annotations

import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_ride_curves as c
else:
    import meal_ride_curves as c

PLAN = "79e39cab1bc59836f2d4a331601a8f8a0d53a3bd"
WORLD = "1165aebc610785ffc01e7b5b20e137bfe997e744"
SHA = "aa1cf8c54933d701697f17ddf79da68bec59170a729b5070ba594ff10ebcec05"
PENALTY = 0.10
SEED = 20261231
REPS = 1000
COST = 1.10 * 21.1 - 3.5
FEATURES = ("fast", "cascade_2", "cascade_4", "cascade_6", "cascade_8")
SIGNALS = ("capillary", "sensor")
HERE = Path(__file__).resolve().parent
FIT = HERE / "meal_ride_fit.json"
PREDICTIONS = HERE / "meal_ride_predictions.json"
TRANSFER = HERE / "meal_ride_transfer.json"


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def rounded(value, precision=8):
    if isinstance(value, dict):
        return {k: rounded(v, precision) for k, v in value.items()}
    if isinstance(value, np.ndarray):
        return rounded(value.tolist(), precision)
    if isinstance(value, (list, tuple)):
        return [rounded(v, precision) for v in value]
    if isinstance(value, (np.floating, float)):
        if not np.isfinite(value):
            raise ValueError("Non-finite value")
        return round(float(value), precision)
    if isinstance(value, np.integer):
        return int(value)
    return value


def serialize(value):
    return (
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False)
        + "\n"
    )


def low_pass(y, tau):
    """Hold the left limit through each minute, with a zero initial difference."""
    if tau <= 0 or not np.isfinite(tau):
        raise ValueError("Invalid filter time")
    u = np.asarray(y, dtype=float)
    if u.ndim < 1 or len(u) < 2 or not np.isfinite(u).all():
        raise ValueError("Expected a finite time series")
    out = np.zeros_like(u)
    a = -np.expm1(-1.0 / tau)
    for t in range(1, len(u)):
        out[t] = out[t - 1] + a * (u[t - 1] - out[t - 1])
    return out


def design(rest, increment, constant=False):
    """Independent of treatment outcomes. Rows are states at minute boundaries."""
    r = np.asarray(rest, float)
    w = np.asarray(increment, float)
    if (
        r.ndim != 1
        or r.shape != w.shape
        or not np.isfinite(r).all()
        or np.any(r <= 0)
        or np.any(w < 0)
    ):
        raise ValueError(
            "Check the nonnegative incremental cost and seated glucose clock"
        )
    u = np.clip(w / COST, 0, 1.5)
    if not constant:
        u *= np.clip(r / 120, 0.5, 1.5)
    columns = [low_pass(u, 4)]
    for _ in range(4):
        u = low_pass(low_pass(u, 8), 8)
        columns.append(u)
    return np.column_stack(columns)


def fit(x, y):
    """Columns of y are sensitivity runs. Do not rescale using any test site."""
    if (
        x.ndim != 2
        or x.shape[1] != 5
        or y.ndim not in (1, 2)
        or len(x) != len(y)
        or len(x) < 5
        or not np.isfinite(x).all()
        or not np.isfinite(y).all()
    ):
        raise ValueError("Expected aligned Dublin observations")
    # Augmented least squares avoids explicit inversion of the correlation matrix.
    z = np.vstack((x, np.sqrt(PENALTY) * np.eye(5)))
    b = np.concatenate((y, np.zeros((5, *y.shape[1:]))))
    return np.linalg.lstsq(z, b, rcond=None)[0]


def readings(key, variant="primary", rng=None):
    p = c.PANELS[key]
    if variant in {"1", "2"}:
        v = c.PANELS[key + variant].delta
    elif variant == "appendix":
        v = 0.5 * (c.PANELS[key + "1"].delta + c.PANELS[key + "2"].delta)
    elif variant == "centered":
        v = p.delta - p.delta[p.time == 30].item()
    elif variant == "pixels":
        # Each measurement is moved independently before exercise minus rest.
        a, b = rng.uniform(-2, 2, (2, len(p.time) - 1, REPS))
        v = p.delta[:, None] + np.vstack((np.zeros(REPS), b - a)) * c.MG / p.scale
    elif variant == "primary":
        v = p.delta
    else:
        raise ValueError("Unknown reading")
    mask = p.time > 30
    return p.time[mask], v[mask]


def train(x, variant="primary"):
    rng = np.random.default_rng(SEED) if variant == "pixels" else None
    weights = {}
    if x.shape != (121, 5) or np.any(x[:31]):
        raise ValueError("Expected the post-meal, pre-exercise Dublin clock")
    for signal, key in zip(SIGNALS, "CG", strict=True):
        ts, y = readings(key, variant, rng)
        weights[signal] = fit(x[ts], y)
    return weights


def predictions(x, weights, body=None, lag=10):
    """Paired effects in mg/dL, with one capillary and one CGM readout."""
    cap = x @ weights["capillary"]
    sensor = x @ weights["sensor"]
    out = {"capillary": cap, "sensor": sensor, "filtered_capillary": low_pass(cap, lag)}
    if body is not None:
        out.update(studio=body, filtered_studio=low_pass(body, lag))
    return out


def assess(actual, pred):
    err = np.asarray(pred) - np.asarray(actual)
    if err.shape != np.shape(actual) or err.size == 0 or not np.isfinite(err).all():
        raise ValueError("Incomplete pairing")
    return {"mae": np.mean(np.abs(err)), "bias": np.mean(err)}
