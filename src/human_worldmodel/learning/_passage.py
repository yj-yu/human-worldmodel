"""Chronological Gaussian innovations shared by estimation and local forecasts.

K is a second moment of *forecast errors at one issue*, in (mg/dL)^2.
No physiological or individual meaning is assigned to the latent coordinates.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

STEPS = 12
PRIMES = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37)


@lru_cache(maxsize=1)
def normals():
    """4,096 deterministic quadrature paths, paired with their negatives."""
    u = np.empty((2048, STEPS))
    for column, p in enumerate(PRIMES):
        indices = np.arange(1, len(u) + 1)
        fraction = np.zeros(len(u))
        weight = 1 / p
        while indices.any():
            fraction += (indices % p) * weight
            indices //= p
            weight /= p
        u[:, column] = (fraction + np.sqrt(p) % 1.0) % 1.0
    r = np.sqrt(-2 * np.log(u[:, ::2]))
    phase = 2 * np.pi * u[:, 1::2]
    z = np.empty_like(u)
    z[:, ::2] = r * np.cos(phase)
    z[:, 1::2] = r * np.sin(phase)
    draws = np.vstack([z, -z])
    draws.setflags(write=False)
    return draws


def factor(second, memory="full"):
    """Return L in e=Lz. Rows never depend on a later coordinate of z."""
    k = np.asarray(second, float)
    if (
        k.shape != (STEPS, STEPS)
        or not np.isfinite(k).all()
        or not np.array_equal(k, k.T)
    ):
        raise ValueError("Expected a symmetric finite 12 by 12 matrix")
    full = np.linalg.cholesky(k)
    if memory == "full":
        return full
    if memory == "independent":
        return np.diag(np.sqrt(np.diag(k)))
    if memory != "adjacent":
        raise ValueError("Unknown memory")
    # The regression on the previous error is chosen to preserve the
    # marginal variance at each time and every adjacent covariance.
    short = np.zeros_like(k)
    short[0, 0] = full[0, 0]
    for j in range(1, STEPS):
        slope = k[j, j - 1] / k[j - 1, j - 1]
        short[j] = slope * short[j - 1]
        short[j, j] = np.sqrt(k[j, j] - slope * k[j, j - 1])
    return short


def condition(mean, lower, values):
    """Exact prefix observations. Batch axes precede time."""
    i = values.shape[-1]
    if values.shape[:-1] != mean.shape[:-1] or not 0 <= i <= mean.shape[-1]:
        raise ValueError("Expected prefixes of equal length")
    if not i:
        return mean, lower
    known = values - mean[..., :i]
    z = np.linalg.solve(lower[:i, :i], known.reshape(-1, i).T)
    after = mean[..., i:] + (lower[i:, :i] @ z).T.reshape(mean[..., i:].shape)
    return after, lower[i:, i:]


def offsets(lower, draws=None):
    """Common paths for the *remaining* innovations at one issue."""
    z = normals() if draws is None else draws
    return z[:, : len(lower)] @ lower.T


def cumulative(mean, errors, rise):
    """Each row is a mean change from baseline. The errors are shared."""
    p = np.empty_like(mean, dtype=float)
    for i, path in enumerate(mean):
        entered = path + errors >= rise
        p[i] = np.logical_or.accumulate(entered, axis=-1).mean(axis=0)
    return p


def given(mean, lower, known, values):
    """Condition on chosen coordinates. Return all other times, in order.

    The unreported coordinates retain *joint* uncertainty, even those
    earlier than a known observation. Move the observed rows to the front,
    then restore a lower-triangular factor with an orthogonal rotation.
    This avoids forming or inverting a covariance after reordering.
    """
    known = tuple(known)
    n = mean.shape[-1]
    if (
        len(known) != values.shape[-1]
        or any(type(i) is not int or not 0 <= i < n for i in known)
        or known != tuple(sorted(set(known)))
    ):
        raise ValueError("Expected a strictly increasing list of measured indices")
    if known == tuple(range(len(known))):
        return condition(mean, lower, values)
    order = known + tuple(i for i in range(n) if i not in known)
    r = np.linalg.qr(lower[list(order)].T, mode="r")
    diag = np.diag(r)
    if not np.isfinite(r).all() or (diag == 0).any():
        raise ValueError("Invalid factor after reordering")
    return condition(mean[..., order], r.T * np.sign(diag), values)
