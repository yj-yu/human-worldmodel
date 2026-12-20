"""Causal sensor readout for an isolated meal, in change from baseline (mg/dL).

Each state contains a mean over response coefficients and a covariance.
Only a new observation revises this state. Physical curves are exogenous
inputs. The learning code does not back-propagate into organ fluxes.
See SENSOR_PROTOCOL.md. NumPy is needed for this optional experiment.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import exp

import numpy as np

PEAKS = (12, 25, 45, 70, 105, 150)
END = 120
HORIZONS = (60, 120)
NOISE = 25.0
DIM = 1 + len(PEAKS)
MINUTES = np.arange(END + 1)
MODES = ("timing", "action")


def basis(at):
    """Constant offset plus six responses to meal onset. Time is in minutes."""
    t = np.asarray(at, dtype=float)
    if not np.isfinite(t).all() or np.any(t < 0) or np.any(t > END):
        raise ValueError("invalid meal time")
    z = t[..., None] / np.asarray(PEAKS)
    return np.concatenate([np.ones_like(z[..., :1]), z**4 * np.exp(4 - 4 * z)], axis=-1)


def checked(a, shape):
    x = np.asarray(a, dtype=float)
    if x.shape != shape or not np.isfinite(x).all():
        raise ValueError(f"expected finite {shape} array")
    return x


def drive(curve, reference):
    """Nutrient input and its change relative to the causal low-pass trace."""
    u = checked(curve, (END + 1,)) - checked(reference, (END + 1,))
    slow = np.zeros_like(u)
    rho = exp(-1 / 15)
    for i in range(1, len(u)):
        slow[i] = rho * slow[i - 1] + (1 - rho) * u[i]
    return np.column_stack((u, u - slow)) / 40


def interpolate(features, at):
    return np.stack([np.interp(at, MINUTES, f) for f in features.T], axis=-1)


def observations(rows, cutoff):
    """Validate a prefix. Later rows, even malformed ones, must not be passed."""
    a = np.asarray(rows, dtype=float)
    if a.ndim != 2 or a.shape[1] != 2 or not np.isfinite(a).all():
        raise ValueError("expected time and observed change")
    t = a[:, 0]
    if np.any(t <= 0) or np.any(t > cutoff) or np.any(np.diff(t) <= 0):
        raise ValueError("observation times must increase and stay inside the prefix")
    return a


def weights(ids):
    """Normalize to 1, sharing weight equally across people, then episodes."""
    if len(ids) == 0:
        raise ValueError("need people")
    people, index, counts = np.unique(ids, return_inverse=True, return_counts=True)
    return 1.0 / (len(people) * counts[index])


@dataclass(frozen=True)
class Fit:
    mean: np.ndarray
    nutrient: np.ndarray
    reference: np.ndarray
    covariance: np.ndarray

    @classmethod
    def read(cls, values):
        cov = checked(values["covariance"], (DIM, DIM))
        if not np.allclose(cov, cov.T) or np.linalg.eigvalsh(cov).min() <= 0:
            raise ValueError("invalid initial covariance")
        return cls(
            checked(values["mean"], (DIM,)),
            checked(values["nutrient"], (2,)),
            checked(values["reference"], (END + 1,)),
            cov,
        )

    def export(self):
        return {key: value.round(10).tolist() for key, value in vars(self).items()}


def ridge(x, y, w, penalty):
    xw = x.T * w
    return np.linalg.solve(xw @ x + penalty * np.eye(x.shape[1]), xw @ y)


def fit(ids, signals, curves):
    """One fit on complete training episodes, without access to held-out IDs."""
    w = weights(ids)
    a = checked(curves, (len(w), END + 1))
    if len(signals) != len(w) or any(len(signal) == 0 for signal in signals):
        raise ValueError("each meal must have a recorded signal")
    rows = [observations(r, END) for r in signals]
    reference = w @ a
    lengths = np.array(list(map(len, rows)))
    pw = np.repeat(w / lengths, lengths)
    at, y = np.vstack(rows).T
    b = basis(at)
    mean = ridge(b, y, pw, 0.0025)
    residual = y - b @ mean
    x = np.vstack(
        [
            interpolate(drive(curve, reference), r[:, 0])
            for curve, r in zip(a, rows, strict=True)
        ]
    )
    nutrient = ridge(x, residual, pw, 0.0025)
    # Both forecasters use these same second moments. A new person's
    # coefficient vector is never computed using the rest of their trial.
    offsets = np.cumsum(lengths)
    latent = np.vstack(
        [
            ridge(b[lo:hi], residual[lo:hi], 1.0 / (hi - lo), 0.01)
            for lo, hi in zip(np.r_[0, offsets[:-1]], offsets, strict=True)
        ]
    )
    centered = latent - w @ latent
    v = (centered.T * w) @ centered
    cov = 0.9 * v + 0.1 * np.diag(v.diagonal()) + 4 * np.eye(DIM)
    return Fit(mean, nutrient, reference, (cov + cov.T) / 2)


class Sensor:
    """Paired filters with identical gains, different nutrient inputs.

    Neither outcome arrays nor the cutoff of a future trial are accepted
    by this class. Predictions are valid only from the current state.
    """

    def __init__(self, model, curve):
        self._mean = np.zeros((2, DIM))
        self._cov = model.covariance.copy()
        self._center = model.mean
        self._action = drive(curve, model.reference) @ model.nutrient
        self.minute = 0.0

    def _estimate(self, at, b):
        current = (self._center + self._mean) @ b.T
        current[1] += np.interp(at, MINUTES, self._action)
        return current

    def forecast(self, at=HORIZONS):
        t = np.atleast_1d(np.asarray(at, dtype=float))
        if t.ndim != 1 or np.any(t < self.minute):
            raise ValueError("cannot forecast the past")
        b = basis(t)
        variance = NOISE + np.sum(b * (b @ self._cov), axis=1)
        return self._estimate(t, b), np.sqrt(variance)

    def observe(self, minute, change):
        if not (self.minute < minute <= END and np.isfinite(change)):
            raise ValueError("invalid or out-of-order observation")
        b = basis(minute)
        residual = change - self._estimate(minute, b)
        direction = self._cov @ b
        gain = direction / (NOISE + b @ direction)
        self._mean += np.outer(residual, gain)
        self._cov -= np.outer(gain, direction)
        self.minute = float(minute)


def predict(model, curves, prefix, cutoff=30):
    """Predict using only observations that have already arrived.

    Returns model -> [60,120] and the predictive scale. The experiment
    requires a recent sample for the 30-minute comparison. A forecast
    without observations is also well-defined.
    """
    if not 0 <= cutoff <= 30:
        raise ValueError("invalid forecast cutoff")
    r = observations(prefix, cutoff)
    fixed, kinetic = checked(curves, (2, END + 1))
    tracker = Sensor(model, fixed)
    prior, _ = tracker.forecast()
    out = {k + "_open": x for k, x in zip(MODES, prior, strict=True)}
    out.update(
        zero=np.zeros(2), fixed=fixed[list(HORIZONS)], kinetic=kinetic[list(HORIZONS)]
    )
    for t, y in r:
        tracker.observe(t, y)
    estimated, scale = tracker.forecast()
    out.update(zip(MODES, estimated, strict=True))
    if len(r):
        time, last = r[-1]
        ahead = np.asarray(HORIZONS) - time
        recent = r[r[:, 0] > 15]
        slope = 0.0
        if len(recent) >= 2:
            times = recent[:, 0] - recent[:, 0].mean()
            slope = times @ recent[:, 1] / (times @ times)
        out["last"] = np.full(2, last)
        out["trend"] = last + slope * ahead
        out["damped"] = last + slope * 15 * (1 - np.exp(-ahead / 15))
        for kind, c in (("fixed", fixed), ("kinetic", kinetic)):
            offset = last - np.interp(time, MINUTES, c)
            out[kind + "_update"] = out[kind] + offset * np.exp(-ahead / 45)
    return out, scale
