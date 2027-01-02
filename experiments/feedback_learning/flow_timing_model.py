# SPDX-License-Identifier: MIT
"""Learn a feasible oral transit history from two forecast curves.

A trajectory is a sequence of rates and changes in concentration, together
with a ledger of the test drink. All amounts and times are in grams and minutes.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.special import expit

import flow_fit as ff
from held_profiles import projection

NATIVE = ((4, 25), (4, 72), (4, 130))
EXTENDED = NATIVE + tuple((16, t) for t in (20, 40, 60, 90, 120, 160, 240))
FRACTIONS = expit(np.log(4.0) + np.array([-4.0, 4.0]))
UNITS = np.array([0.20, 25.0])
TIMES = ff.TIMES


def transit(stages, mean):
    """Run a pure route, moving each pool's old contents one step at most."""
    fraction = stages / mean
    if stages < 1 or not 0 < fraction <= 1:
        raise ValueError("Invalid transit time or number of pools")
    pool = np.zeros(stages)
    dose = ff.model.DRINK
    out = np.zeros(len(dose) + 1)
    inside = np.zeros_like(out)
    for t, x in enumerate(dose):
        transfer = fraction * pool
        pool -= transfer
        pool[1:] += transfer[:-1]
        pool[0] += x
        out[t] = transfer[-1]
        inside[t + 1] = pool.sum()
    out[-1] = fraction * pool[-1]
    return out, inside


def concentration(rate, k, h, v):
    """Forward response to a rate, starting at zero change and zero feedback."""
    g = np.zeros_like(rate, dtype=float)
    z = np.zeros_like(g[..., 0])
    for t in range(g.shape[-1] - 1):
        now = g[..., t]
        g[..., t + 1] = (1 - k) * now - h * z + (1000 / (76 * v)) * rate[..., t]
        z = 0.96 * z + 0.04 * now
    return g


def mass_error(rate, inside, unused):
    """Compare cumulative transport up to t with consumption strictly before t."""
    intake = np.r_[0.0, np.cumsum(ff.model.DRINK)]
    if any(
        not np.all(np.isfinite(v)) or np.min(v) < -1e-11 for v in (rate, inside, unused)
    ):
        raise ArithmeticError("Negative or nonfinite glucose")
    appeared = np.zeros_like(rate)
    appeared[..., 1:] = np.cumsum(rate[..., :-1], axis=-1)
    return float(np.max(abs(appeared + inside + unused - intake)))


def features(curves, joint):
    if curves.shape[-2:] != (2, len(TIMES)) or not np.isfinite(curves).all():
        raise ValueError("Expected complete sampled outputs")
    return (
        (curves / UNITS[:, None]).reshape(*curves.shape[:-2], -1)
        if joint
        else curves[..., 0, :] / UNITS[0]
    )


@dataclass(frozen=True)
class Hull:
    """Vertex time series at 121 instants. One weight per vertex for the entire visit."""

    rate: np.ndarray
    plasma: np.ndarray
    inside: np.ndarray
    unused: np.ndarray
    volume: np.ndarray
    k: float
    h: float

    def materialize(self, weights):
        if np.min(weights) < 0 or abs(np.sum(weights) - 1) > 1e-9:
            raise ArithmeticError("Invalid mixture")
        r = weights @ self.rate
        g = weights @ self.plasma
        mixture_volume = weights @ self.volume
        # Volume is common or scales in proportion to r, so both classes
        # admit this exact reconstruction from a single forward recurrence.
        check = concentration(r, self.k, self.h, mixture_volume)
        discrepancy = max(abs(g - check))
        balance = mass_error(r, weights @ self.inside, weights @ self.unused)
        if balance > 1e-9 or discrepancy > 1e-8:
            raise ArithmeticError("Mixture violates the forward equations")
        return np.stack((r, g)), np.array([balance, discrepancy])

    def sampled(self):
        return np.stack((self.rate[:, TIMES], self.plasma[:, TIMES]), axis=1)

    def fit(self, estimate, joint):
        if estimate.shape != (2, len(TIMES)):
            raise ValueError("Expected one trajectory")
        points = features(self.sampled(), joint)
        target = features(estimate, joint)
        # A common factor preserves the minimizer and controls roundoff
        # for the solver's absolute stopping criterion on a long trajectory.
        # Recheck the inequality below in the original units.
        weights = projection(points / 32, target / 32)
        curves, errors = self.materialize(weights)
        delta = features(curves[:, TIMES], joint) - target
        violation = max(0.0, -float(np.min((points - weights @ points) @ delta)))
        if violation > 1e-8:
            raise ArithmeticError("Failed supporting hyperplane inequality")
        return curves, np.r_[errors, violation]


def settings(f, i):
    _, _, log_k, log_h = f.theta[:-2].reshape(4, 3) @ ff.DESIGN[i]
    return 0.03 * np.exp(log_k), 0.018 * np.exp(log_h), 1.88 * np.exp(f.theta[-1])


def fixed(f, i):
    k, h, v = settings(f, i)
    rows = [f.checked[name] for name in ("low", "high")]

    def col(key):
        return np.stack([r[key][i] for r in rows])

    return Hull(
        col("rate"),
        col("glucose"),
        col("in_transit"),
        col("remainder"),
        v * np.array([f.box.low, f.box.high]),
        k,
        h,
    )


def routes(f, i, paths):
    k, h, v = settings(f, i)
    out, inside = zip(*(transit(n, m) for n, m in paths), strict=True)
    out = np.repeat(out, 2, axis=0)
    inner = np.repeat(inside, 2, axis=0)
    fractions = np.tile(FRACTIONS, len(paths))[:, None]
    rate = fractions * out
    g = concentration(rate, k, h, v)
    unused = np.zeros_like(rate)
    unused[:, 1:] = (1 - fractions) * np.cumsum(out[:, :-1], axis=1)
    return Hull(rate, g, inner, unused, np.full(len(rate), v), k, h)


def models(f, i):
    return {
        "fixed": fixed(f, i),
        "native": routes(f, i, NATIVE),
        "expanded": routes(f, i, EXTENDED),
    }


def direct(train, observed):
    """Training data and the sole selected scalar from each masked visit."""
    if train.shape != (11, 3, 2, 12) or observed.shape != (3,):
        raise ValueError("Need eleven training people and one reading per held visit")
    rates = train[:, :, 0, 5]
    x = rates - rates.mean(0)
    y = train - train.mean(0)
    denominator = (x * x).sum()
    if not denominator > 0:
        raise ValueError("No within-history variation")
    slopes = (x[:, :, None, None] * y).sum((0, 1)) / denominator
    result = train.mean(0) + (observed - rates.mean(0))[:, None, None] * slopes
    result[:, 0] = result[:, 0].clip(min=0)
    result[:, 0, 5] = observed
    return result
