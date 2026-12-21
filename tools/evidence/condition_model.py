"""Learn and condition the errors of a frozen two-channel forecast trajectory.

This module has no trajectory generator and never reads scored outcomes.
Fit receives calibration people only. Update accepts a prefix of arrived
observations. See CONDITION_PROTOCOL.md for the two diary policies.
"""

from __future__ import annotations

from dataclasses import dataclass
from statistics import NormalDist

import numpy as np

if __package__:
    from .rollout_data import SCALE, STEPS
else:
    from rollout_data import SCALE, STEPS

DIAGONAL = 0.10
RIDGE = 1e-6
Z = NormalDist().inv_cdf(0.95)
CHANNELS = len(SCALE)
WIDTH = STEPS * CHANNELS
LEADS = np.array([12, 24]) - 1
REVEAL = ("prior", "first15", "last", "glucose", "pulse", "both")


@dataclass(frozen=True)
class Curve:
    mean: np.ndarray
    cov: np.ndarray

    def gain(self, at):
        block = self.cov[np.ix_(at, at)]
        return np.linalg.solve(block, self.cov[at]).T

    def update(self, at, new):
        """In standardized coordinates. Never condition twice on the same value."""
        at = np.asarray(at, dtype=int)
        new = np.asarray(new, dtype=float)
        if at.ndim != 1 or new.shape != at.shape or not np.isfinite(new).all():
            raise ValueError("Invalid observed errors")
        if len(at) == 0:
            return self
        if len(set(at)) != len(at) or min(at) < 0 or max(at) >= WIDTH:
            raise ValueError("Invalid observation index")
        if np.any(self.cov[at, at] <= 0):
            raise ValueError("Observation already incorporated")
        gain = self.gain(at)
        mu = self.mean + gain @ (new - self.mean[at])
        c = self.cov - gain @ self.cov[at]
        c = (c + c.T) / 2
        c[:, at], c[at, :] = 0, 0
        mu[at] = new
        return Curve(mu, c)


def fit(people, actual, forecast):
    """Weighted moments with missingness handled before the outer product."""
    people = np.asarray(people)
    if actual.shape != (len(people), STEPS, CHANNELS) or actual.shape != forecast.shape:
        raise ValueError("Expected matched two-hour curves")
    if np.isinf(actual).any() or not np.isfinite(forecast).all():
        raise ValueError("Invalid residual input")
    _, inverse, counts = np.unique(people, return_counts=True, return_inverse=True)
    if len(counts) < 2:
        raise ValueError("Expected multiple calibration people")
    weight = 1 / (len(counts) * counts[inverse])
    r = ((actual.astype(float) - forecast) / SCALE).reshape(-1, WIDTH)
    valid = np.isfinite(r)
    observed = weight @ valid
    if not (observed > 0).all():
        raise ValueError("Missing calibration coordinate")
    mean = (weight @ np.where(valid, r, 0)) / observed
    x = np.where(valid, r - mean, 0) / np.sqrt(observed)
    sample = x.T @ (x * weight[:, None])
    sample = (sample + sample.T) / 2
    c = (1 - DIAGONAL) * sample + np.diag(DIAGONAL * np.diag(sample) + RIDGE)
    np.linalg.cholesky(c)
    return Curve(mean, c), observed


def reveal(early, key):
    """Return only the designated observations in the first half hour."""
    if key not in REVEAL or early.ndim != 3 or early.shape[1:] != (6, CHANNELS):
        raise ValueError("Expected a named 30-minute reveal")
    a = early.astype(float)
    if key == "prior":
        a[:] = np.nan
    elif key == "first15":
        a[:, 3:] = np.nan
    elif key == "last":
        a[:, :-1] = np.nan
    elif key == "glucose":
        a[:, :, 1] = np.nan
    elif key == "pulse":
        a[:, :, 0] = np.nan
    return a


def endpoints(curve, first, early):
    """Group identical availability masks. Do not allocate covariance per case."""
    n = len(first)
    if first.shape != (n, STEPS, CHANNELS) or early.shape != (n, 6, CHANNELS):
        raise ValueError("Invalid forecast or early observation shape")
    if np.isinf(early).any() or not np.isfinite(first).all():
        raise ValueError("Invalid forecast or early observation")
    idx = (CHANNELS * LEADS[:, None] + np.arange(CHANNELS)).ravel()
    error = ((early.astype(float) - first[:, :6]) / SCALE).reshape(n, -1)
    masks, group = np.unique(np.isfinite(error), axis=0, return_inverse=True)
    mu = np.empty((n, len(idx)))
    var = np.empty_like(mu)
    marg = curve.cov.diagonal()[idx]
    for j, mask in enumerate(masks):
        obs = np.flatnonzero(mask)
        rows = group == j
        if not len(obs):
            mu[rows], var[rows] = curve.mean[idx], marg
            continue
        gain = curve.gain(obs)[idx]
        mu[rows] = curve.mean[idx] + (error[rows][:, obs] - curve.mean[obs]) @ gain.T
        var[rows] = marg - (gain * curve.cov[np.ix_(idx, obs)]).sum(-1)
    if np.any(var <= 0) or np.any(var > marg + 1e-10):
        raise ArithmeticError("Invalid conditional variance")
    targets = first[:, LEADS]
    return targets + mu.reshape(targets.shape) * SCALE, np.sqrt(
        var.reshape(targets.shape)
    ) * SCALE


def estimate(curve, first, early, rerun):
    paths, spreads = {}, {}
    for key in REVEAL:
        paths[key], spreads[key] = endpoints(curve, first, reveal(early, key))
    paths["first"] = first[:, LEADS]
    paths["rerun"] = rerun[:, LEADS - 6]
    paths["hold"] = np.repeat(early[:, 5:6], 2, axis=1).astype(float)
    paths["shift"] = paths["first"] + early[:, 5:6] - first[:, 5:6]
    return paths, spreads
