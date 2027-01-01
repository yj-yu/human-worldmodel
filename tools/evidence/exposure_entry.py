"""Condition conserved oral trajectories on a small set of study means.

Analytically average uncertainty in the fraction reaching portal blood.
No individual observations, patient covariates, or treatment decisions.
See EXPOSURE_LATE.md for derivation and sampling comparison.
"""

from __future__ import annotations

from dataclasses import dataclass
from math import erfc, pi, sqrt

import numpy as np

SIGMA = {1: 0.18, 2: 0.115, 4: 0.09, 6: 0.09}
PANELS = ((1, 2, 4), (1, 2, 6), (1, 4, 6), (2, 4, 6), (1, 2, 4, 6), (6,))


def log_phi(z):
    """Log CDF of a standard normal variate, including the far left tail."""
    z = np.asarray(z, float)
    if not np.isfinite(z).all():
        raise ValueError("Expected finite argument")
    out = np.empty_like(z)
    tail = z < -24.0
    x = z[tail]
    if x.size:
        q = 1 / (x * x)
        # Mills series. At x=-24, the leading omitted term is < 4e-12.
        corr = 1 - q * (1 - q * (3 - q * (15 - q * (105 - q * 945))))
        out[tail] = -0.5 * x * x - np.log(-x * sqrt(2 * pi)) + np.log(corr)
    u = -z[~tail] / sqrt(2.0)
    out[~tail] = np.log(0.5 * np.fromiter(map(erfc, u), dtype=float, count=len(u)))
    return out


@dataclass(frozen=True)
class Adjustment:
    prob: np.ndarray
    mean: np.ndarray
    location: np.ndarray
    width: float
    limit: np.ndarray

    def quantile(self, support, p):
        """Quantile of a positive finite mixture of upper-truncated lognormals."""
        if (
            not 0 < p < 1
            or support.shape != self.prob.shape
            or np.min(support) <= 0
            or not np.isfinite(support).all()
        ):
            raise ValueError("Invalid quantile input")
        if self.width == 0:
            ix = np.argsort(support)
            pos = np.searchsorted(np.cumsum(self.prob[ix]), p)
            return support[ix[min(pos, len(ix) - 1)]]
        ok = self.prob > 1e-16
        y = np.log(support[ok]) + self.location[ok]
        z = self.limit[ok]
        prior = log_phi(z)
        w = self.prob[ok] / self.prob[ok].sum()
        lo = float((y + self.width * (np.minimum(z, 0) - 12)).min())
        hi = float((y + self.width * np.minimum(z, 12)).max())
        for _ in range(42):
            mid = 0.5 * (lo + hi)
            level = log_phi(np.minimum(z, (mid - y) / self.width))
            if w @ np.exp(level - prior) < p:
                lo = mid
            else:
                hi = mid
        return float(np.exp(0.5 * (lo + hi)))


def update(net, mg, panel, observed, spread=0.08, six=0.04, *, collection=None):
    """Normalized posterior probabilities and conditional portal multipliers.

    A single multiplier per path applies to all events, tissues and lost
    mass after portal entry. The gut trajectory is independent of this
    routing probability. The upper bound is specific to each path.
    An optional early urinary recovery contributes one log-likelihood
    term for the final collection interval, measured from its own start.
    """
    if (
        type(mg) not in (int, float)
        or not 1 <= mg <= 50
        or panel not in PANELS
        or len(observed) != len(panel)
        or any(
            type(x) not in (int, float) or not 0.001 <= x <= 5000.0 for x in observed
        )
    ):
        raise ValueError("Provide historical study panel and positive group means")
    if not ((spread == 0 or 0.001 <= spread <= 0.5) and 0.01 <= six <= 0.3):
        raise ValueError("Invalid likelihood setting")
    ix = np.searchsorted(net.clock, panel)
    if np.max(ix) >= len(net.clock) or not np.array_equal(net.clock[ix], panel):
        raise ValueError("Unavailable early clock")
    q = mg * net.plasma[:, ix]
    if not (np.all(q > 0) and np.all(net.absorbed > 0) and np.all(net.absorbed <= 1)):
        raise ValueError("Check positive paths and portal bounds")
    r = np.log(np.asarray(observed) / q)
    precision = np.array([(six if t == 6 else SIGMA[t]) ** -2 for t in panel])
    if collection is not None:
        hour, percent, width = collection
        if (
            hour not in (2, 4, 8, 12)
            or net.clock[0] != 0
            or hour not in net.clock
            or type(percent) not in (float, int)
            or not 0.001 <= percent <= 100
            or not 0.01 <= width <= 1
        ):
            raise ValueError("Early cumulative urinary parent, percent of one event")
        j = np.searchsorted(net.clock, hour)
        delta = 100 * (net.parent[:, j] - net.parent[:, 0])
        if not (delta > 0).all():
            raise ValueError("This comparison requires positive urinary recovery")
        r = np.column_stack([r, np.log(percent / delta)])
        precision = np.r_[precision, width**-2]
    return condition(net, r, precision, spread)


def condition(net, r, precision, spread, *, logcdf=log_phi):
    """Integrate a common log entry multiplier given log residuals.

    Column order matches the positive precision vector. Each row must
    describe a complete trajectory with a physical prior entry fraction.
    """
    if (
        precision.ndim != 1
        or not len(precision)
        or net.weights.ndim != 1
        or net.absorbed.shape != net.weights.shape
        or r.shape != (len(net.weights), len(precision))
        or not np.isfinite(r).all()
        or not np.isfinite(precision).all()
        or np.any(precision <= 0)
        or np.any(net.weights < 0)
        or not np.isclose(net.weights.sum(), 1.0)
        or not np.all((net.absorbed > 0) & (net.absorbed <= 1))
        or not (spread == 0 or 0.001 <= spread <= 0.5)
    ):
        raise ValueError("Invalid entry likelihood")
    score = -0.5 * ((r * r) @ precision)
    if spread:
        variance = 1.0 / (1.0 / spread**2 + precision.sum())
        sd = sqrt(variance)
        mu = (r @ precision) * variance
        cap = -np.log(net.absorbed)
        u = (cap - mu) / sd
        norm = logcdf(u)
        score += 0.5 * mu * mu / variance + norm - logcdf(cap / spread)
        g = np.exp(mu + 0.5 * variance + logcdf(u - sd) - norm)
    else:
        mu = u = np.zeros_like(score)
        sd = 0.0
        g = np.ones_like(score)
    z = net.weights * np.exp(score - score.max())
    if not z.sum() > 0 or not np.all((g > 0) & (net.absorbed * g <= 1 + 1e-9)):
        raise ArithmeticError("Invalid portal multiplier")
    return Adjustment(z / z.sum(), np.minimum(g, 1 / net.absorbed), mu, sd, u)


def forecast(net, mg, panel, observed, *, spread=0.08, six=0.04, intervals=()):
    adj = update(net, mg, panel, observed, spread, six)
    pr = adj.prob
    scaled = pr * adj.mean
    # Keep all upstream material, including unreleased drug,
    # intact. Reallocate only the amount that has left the oral pathway.
    events = net.events
    left = events - net.upstream
    remaining = mg * (pr @ net.upstream)
    portal = mg * ((scaled * net.absorbed) @ left)
    excluded = mg * ((pr * (1 - net.absorbed * adj.mean)) @ left)
    urinary = mg * (scaled @ net.parent)
    if (
        np.any(urinary > portal + 1.0e-7)
        or np.min(excluded) < -1.0e-7
        or not np.allclose(
            remaining + portal + excluded, mg * events, atol=1.0e-7, rtol=1.0e-9
        )
    ):
        raise ArithmeticError("Mass check")
    bands = []
    for h in intervals:
        i = np.searchsorted(net.clock, h)
        if i == len(net.clock) or net.clock[i] != h:
            raise ValueError("Unknown sampling time")
        bands.append([adj.quantile(net.plasma[:, i] * mg, p) for p in (0.05, 0.95)])
    return {
        "plasma": mg * (scaled @ net.plasma),
        "oral": remaining,
        "entered": portal,
        "excluded": excluded,
        "urinary": urinary,
        "area": float(mg * (scaled @ net.area)),
        "fraction": float(scaled @ net.absorbed),
        "effective": float(1 / (pr @ pr)),
        "bound": float((adj.mean * net.absorbed).max()),
        "intervals": np.array(bands),
    }
