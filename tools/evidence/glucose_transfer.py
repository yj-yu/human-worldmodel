"""Restricted feedback from glucose observations to transport hypotheses.

The concentration prediction depends on the transit row and the response
column. Fixing a row marginal freezes the mass trajectory in expectation.
No observations are part of the parameter bank.
"""

from __future__ import annotations

import numpy as np
from scipy import special

if __package__:
    from . import glucose_update as update
else:
    import glucose_update as update

G = update.transit
NOISE = update.NOISE
TIMES = update.TIMES
MODES = ("none", "both", "response", "transit")
# Each entry gives reference, positive target and negative target.
ACTIONS = {"cycling": (1, 2, 0), "breakfast": (0, 2, 1), "both": (2, 1, 0)}
MEASURE = (30, 60)
BASE = {"diagonal": "diagonal_none"}
for prefix in ("product", "mixed"):
    for action in MODES[1:]:
        BASE[f"{prefix}_{action}"] = f"{prefix}_none"


def crossed(points):
    """Make an n × n grid. The diagonal must recover the trained parameters."""
    points = np.asarray(points)
    if points.ndim != 2 or points.shape[1] != 14 or not len(points):
        raise ValueError("Expected a nonempty joint prior")
    if not np.isfinite(points).all():
        raise ValueError("Nonfinite parameters")
    result = np.repeat(points[:, None, :], len(points), axis=1)
    result[:, :, 6:12] = points[None, :, 6:12]
    result[:, :, 13] = points[None, :, 13]
    return result


def bank(points, histories=update.HISTORY):
    grid = crossed(points)
    values = np.stack([G.evaluate(theta, histories) for theta in grid.reshape(-1, 14)])
    # history × transit × response × channel × minute
    values = np.moveaxis(values, 1, 0).reshape(len(histories), *grid.shape[:2], 2, 121)
    if not np.isfinite(values).all() or not (values[:, :, :, 0] >= 0).all():
        raise ValueError("Invalid outputs")
    if not np.all(values[:, :, :, 0] == values[:, :, :1, 0]):
        raise ValueError("Mass changed within a transit row")
    return values


def evidence(reference, times, readings):
    """Log likelihoods for one or a batch of reference visits."""
    times = np.asarray(times)
    readings = np.asarray(readings)
    if (
        times.ndim != 1
        or not len(times)
        or not np.isin(times, np.arange(1, 121)).all()
        or not (np.diff(times) > 0).all()
        or readings.ndim not in (1, 2)
        or readings.shape[-1] != len(times)
        or not np.isfinite(readings).all()
        or (np.abs(readings) > 1000).any()
    ):
        raise ValueError("Invalid reference observations")
    g = reference[..., 1, :][..., times.astype(int)]
    err = (g - readings[..., None, None, :]) / NOISE
    if not np.isfinite(err).all():
        raise ValueError("Nonfinite evidence")
    return -0.5 * np.square(err).sum(axis=-1)


def apply(log_likelihood, rule, mix=0.0):
    """Normalize in rows for response only, columns for transit only."""
    ll = np.asarray(log_likelihood)
    if ll.ndim not in (2, 3) or not ll.shape[-1] or ll.shape[-1] != ll.shape[-2]:
        raise ValueError("Expected square grid")
    if not np.isfinite(ll).all() or rule not in MODES or not 0 <= mix <= 1:
        raise ValueError("Invalid likelihood or rule")
    n = ll.shape[-1]
    if mix == 1:
        diagonal = np.diagonal(ll, axis1=-2, axis2=-1)
        weights = (
            special.softmax(diagonal, axis=-1)
            if rule == "both"
            else np.full_like(diagonal, 1 / n, dtype=float)
        )
        return np.eye(n) * weights[..., None]
    prior = (1 - mix) / n**2 + mix * np.eye(n) / n
    if rule == "none":
        return np.broadcast_to(prior, ll.shape)
    axis = {"both": (-2, -1), "response": -1, "transit": -2}[rule]
    weights = special.softmax(ll + np.log(prior), axis=axis)
    if rule != "both":
        weights = weights / n
    return weights


def choices(ll):
    out = {"diagonal_none": apply(ll, "none", 1), "diagonal": apply(ll, "both", 1)}
    for name, mix in (("product", 0.0), ("mixed", 0.5)):
        for rule in MODES:
            out[name + "_" + rule] = apply(ll, rule, mix)
    return out


def average(weights, targets):
    """Use the same posterior for every target history."""
    return np.einsum("...ij,hijct->...hct", weights, targets, optimize=True)


def gain(weights, curves, rule, t=30):
    """Derivative wrt one reading for fixed hypotheses and history."""
    g = curves[:, :, 1, t]
    if rule == "both":
        shift = np.sum(weights * g)
    elif rule == "response":
        shift = np.sum(weights * g, axis=1, keepdims=True) / np.sum(
            weights, axis=1, keepdims=True
        )
    elif rule == "transit":
        shift = np.sum(weights * g, axis=0, keepdims=True) / np.sum(
            weights, axis=0, keepdims=True
        )
    else:
        raise ValueError("Gain requires an update rule")
    dw = weights * (g - shift) / NOISE**2
    return np.einsum("ij,ijct->ct", dw, curves)


def transfer(training, reference, targets, readings):
    """Transfer a declared reference across visits, with all test visits absent."""
    index = np.searchsorted(TIMES, MEASURE)
    features = training[:, reference, 1, :][:, index]
    means = training.mean(axis=0)[list(targets)]
    x = features - features.mean(axis=0)
    y = (training[:, list(targets)] - means).reshape(len(training), -1)
    diff = np.asarray(readings) - features.mean(axis=0)
    if diff.ndim not in (1, 2) or diff.shape[-1] != 2 or not np.isfinite(diff).all():
        raise ValueError("Expected two reference changes")
    matrix = x.T @ x + (len(training) - 1) * NOISE**2 * np.eye(2)
    coef = np.linalg.solve(matrix, x.T @ y)
    result = means + (diff @ coef).reshape(*diff.shape[:-1], *means.shape)
    common = np.broadcast_to(means, result.shape).copy()
    common[..., 1, :] += diff.mean(axis=-1)[..., None, None]
    return {
        "mean": np.broadcast_to(means, result.shape),
        "linear": result,
        "common": common,
    }
