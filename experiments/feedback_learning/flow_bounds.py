# SPDX-License-Identifier: MIT
"""Which changes in oral glucose appearance can a concentration curve exclude?"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.special import expit, ndtr


@dataclass(frozen=True)
class Bounds:
    """Allowed common scaling of systemic fraction and effective volume."""

    low: float
    high: float

    def __post_init__(self):
        if not 0 < self.low <= 1 <= self.high < np.inf:
            raise ValueError("Original scale must be admissible")

    @property
    def width(self):
        return self.high - self.low

    def clip(self, x):
        return np.clip(x, self.low, self.high)


def limits(theta):
    """Original box for joint training. Keep all timing parameters fixed."""
    f = expit(np.log(4.0) + theta[-2])
    v = 1.88 * np.exp(theta[-1])
    lo = max(expit(np.log(4.0) - 4.0) / f, 0.94 / v)
    hi = min(expit(np.log(4.0) + 4.0) / f, 3.76 / v)
    if lo > 1 + 1e-12 or hi < 1 - 1e-12:
        raise ValueError("Fitted parameters outside permitted interval")
    return Bounds(float(min(1, lo)), float(max(1, hi)))


def admissible(theta, scale):
    """Independent parameterization of a point on the equivalent curve."""
    result = theta.copy()
    a = expit(np.log(4.0) + theta[-2]) * scale
    result[-2] = np.log(a / (1 - a)) - np.log(4.0)
    result[-1] += np.log(scale)
    if abs(result[-2]) > 4 + 1e-9 or abs(result[-1]) > np.log(2) + 1e-9:
        raise ValueError("Rescaling requires extrapolation")
    return result


def check_values(rate, observed):
    r, y = np.broadcast_arrays(np.asarray(rate, float), np.asarray(observed, float))
    if (
        r.ndim < 1
        or not r.size
        or not np.all(np.isfinite(r) & np.isfinite(y) & (r > 0))
    ):
        raise ValueError("Expected a nonempty array of positive model rates")
    return r, y


def best_absolute(rate, observed, box):
    """Exact conditional MAE minimum over one scale, along the final axis."""
    r, y = check_values(rate, observed)
    ratio = y / r
    order = np.argsort(ratio, axis=-1, kind="stable")
    mass = np.cumsum(np.take_along_axis(r, order, axis=-1), axis=-1)
    j = (mass < mass[..., -1:] / 2).sum(-1, keepdims=True)
    median = np.take_along_axis(ratio, np.take_along_axis(order, j, axis=-1), axis=-1)
    return box.clip(median[..., 0])


def tolerance(rate, observed, box):
    """Minimum absolute allowance needed for intersecting all scale intervals."""
    r, y = check_values(rate, observed)
    cross = np.abs(y[..., None, :] * r[..., None] - r[..., None, :] * y[..., None])
    pairs = cross / (r[..., None, :] + r[..., None])
    return np.maximum(
        np.max(pairs, axis=(-2, -1)),
        np.maximum(np.max(box.low * r - y, axis=-1), np.max(y - box.high * r, axis=-1)),
    )


def worst_width(rate, allowance, box):
    """Largest remaining scale interval after one compatible noisy query."""
    if (
        not np.isfinite(allowance)
        or allowance < 0
        or not np.all(np.isfinite(rate) & (rate > 0))
    ):
        raise ValueError("Invalid width problem")
    return np.minimum(box.width, 2 * allowance / rate)


def expected_abs(raw, query, sd, base, step, rate, observed, box):
    """Exact E|y-r*c| after clipping the noisy ratio, then shrinking it.

    The only random variable is the additional readout error. Its variance
    is never estimated from held observations. Broadcast over visits and times.
    """
    r, y = check_values(rate, observed)
    z = np.asarray(raw) / np.asarray(query)
    if not (
        0 <= step <= 1
        and sd >= 0
        and np.isfinite(sd)
        and np.all(np.isfinite(z))
        and np.all(np.asarray(query) > 0)
    ):
        raise ValueError("Invalid stress condition")
    if sd == 0 or step == 0:
        return abs(y - r * (base + step * (box.clip(z) - base)))
    width = sd / np.asarray(query)

    def positive(at):
        delta = z - at
        arg = delta / width
        return delta * ndtr(arg) + width * np.exp(-0.5 * arg * arg) / np.sqrt(2 * np.pi)

    high = positive(box.high)
    mean = box.low + positive(box.low) - high
    target = (y / r - (1 - step) * base) / step
    plus = positive(box.clip(target)) - high + np.maximum(0, box.low - target)
    return r * step * (target - mean + 2 * plus)


def ledger(theta, design, inputs):
    """Direct four-pool minute updates without the fitter's filters or basis."""
    theta = np.asarray(theta, float)
    if theta.shape != (14,) or np.asarray(design).shape[1] != 3:
        raise ValueError("Expected a three-column history design")
    fast, slow, loss, delay = (design @ theta[:-2].reshape(4, 3).T).T
    weights = np.stack([np.exp(fast), np.ones_like(fast), np.exp(slow)], axis=1)
    weights /= weights.sum(1, keepdims=True)
    f = 1 / (1 + np.exp(-theta[-2]) / 4)
    v = 1.88 * np.exp(theta[-1])
    k = 0.03 * np.exp(loss)
    h = 0.018 * np.exp(delay)
    dt = np.array([4 / 25, 4 / 72, 4 / 130])[None, :, None]
    shape = (len(design), len(inputs) + 1)
    g, r, inside, appeared, rest = (np.zeros(shape) for _ in range(5))
    z = np.zeros(len(design))
    pools = np.zeros((len(design), 3, 4))
    for t, drink in enumerate(inputs):
        flow = pools * dt
        exit_mass = flow[:, :, -1].sum(1)
        pools = pools - flow
        pools[:, :, 1:] += flow[:, :, :-1]
        pools[:, :, 0] += weights * drink
        inside[:, t + 1] = pools.sum((1, 2))
        r[:, t] = f * exit_mass
        appeared[:, t + 1] = appeared[:, t] + r[:, t]
        rest[:, t + 1] = rest[:, t] + (1 - f) * exit_mass
        g[:, t + 1] = (1 - k) * g[:, t] - h * z + 1000 * r[:, t] / (76 * v)
        z = 0.96 * z + 0.04 * g[:, t]
    r[:, -1] = f * (pools * dt)[:, :, -1].sum(1)
    total = inside + appeared + rest
    expected = np.r_[0, np.cumsum(inputs)]
    residual = np.max(abs(total - expected))
    if residual > 1e-9 or min(inside.min(), appeared.min(), rest.min()) < -1e-12:
        raise ArithmeticError("Mass accounting failed")
    return {
        "glucose": g,
        "rate": r,
        "appeared": appeared,
        "in_transit": inside,
        "remainder": rest,
        "max_error": residual,
    }
