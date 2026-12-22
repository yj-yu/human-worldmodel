"""Condition future glucose on exact, missing and interval-censored past bins.

Only exact values are supplied. Each remaining elapsed bin can convey an
upper bound, or nothing for the explicitly naive comparison. The conditional
probability is a ratio. Weighting paths by the product of truncation
probabilities prevents over-representing prefixes unlikely to survive.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.special import log_ndtr, ndtri, ndtri_exp
from scipy.stats import qmc

if __package__:
    from . import prefix_hazard as h
else:
    import prefix_hazard as h

AT = h.AT
STEPS = h.prior.N
EXPOSE = {
    "survival": (),
    "endpoint": (2,),
    "early": (0, 2),
    "recent": (1, 2),
    "full": (0, 1, 2),
    "naive": (2,),
}
DESIGNS = ((14, 38121), (15, 38122))


@dataclass(frozen=True)
class Net:
    log_uniform: np.ndarray
    future: np.ndarray

    @classmethod
    def sample(cls, power, seed):
        u = qmc.Sobol(d=STEPS, scramble=True, seed=seed).random_base2(power)
        # Guard endpoints of the unit interval without changing interior nodes.
        if not ((0 < u) & (u < 1)).all():
            raise ValueError("Non-interior Sobol point")
        return cls(np.log(u[:, :AT]), ndtri(u[:, AT:]))


@dataclass(frozen=True)
class Conditional:
    known: tuple[int, ...]
    bounded: tuple[int, ...]
    retain: tuple[int, ...]
    gain: np.ndarray
    factor: np.ndarray

    @classmethod
    def build(cls, k, known, *, truncate=True):
        known = tuple(known)
        if known != tuple(sorted(set(known))) or not set(known) <= set(range(AT)):
            raise ValueError("Only distinct earlier times in order")
        if (
            k.shape != (STEPS, STEPS)
            or not np.array_equal(k, k.T)
            or not np.isfinite(k).all()
        ):
            raise ValueError("Expected checked second moments")
        np.linalg.cholesky(k)
        bounded = tuple(i for i in range(AT) if truncate and i not in known)
        keep = (*bounded, *range(AT, STEPS))
        cov = k[np.ix_(keep, keep)]
        if known:
            cross = k[np.ix_(known, keep)]
            beta = np.linalg.solve(k[np.ix_(known, known)], cross).T
            cov = cov - beta @ cross
        else:
            beta = np.empty((len(keep), 0))
        return cls(known, bounded, keep, beta, np.linalg.cholesky((cov + cov.T) / 2))

    def predict(self, means, values, net):
        """Return a CDF for each start and minimum effective sample fraction."""
        if (
            means.shape != (len(values), STEPS)
            or values.shape != (len(means), len(self.known))
            or not np.isfinite(means).all()
            or not np.isfinite(values).all()
            or (values >= h.RISE).any()
            or not len(values)
        ):
            raise ValueError("Supply only revealed values below threshold")
        center = means[:, self.retain] + (values - means[:, self.known]) @ self.gain.T
        count = len(net.future)
        n = len(self.bounded)
        future = net.future @ self.factor[n:, n:].T
        if not n:
            return h.prior.core.cumulative(center, future, h.RISE), 1.0
        result = np.empty((len(means), h.N))
        minimum = 1.0
        # Reuse the same Sobol coordinate for a given time in every model.
        z = np.empty((count, n))
        for i, mu in enumerate(center):
            log_w = np.zeros(count)
            for j, col in enumerate(self.bounded):
                previous = z[:, :j] @ self.factor[j, :j] if j else 0.0
                cut = (h.RISE - mu[j] - previous) / self.factor[j, j]
                log_bound = log_ndtr(cut)
                log_w += log_bound
                z[:, j] = ndtri_exp(net.log_uniform[:, col] + log_bound)
            weights = np.exp(log_w - log_w.max())
            weights /= weights.sum()
            minimum = min(minimum, float(1 / (count * (weights @ weights))))
            paths = z @ self.factor[n:, :n].T
            paths += future
            paths += mu[n:]
            result[i] = weights @ np.logical_or.accumulate(paths >= h.RISE, axis=1)
        if not (np.isfinite(result).all() and 0 < minimum <= 1):
            raise ValueError("Check conditional quadrature")
        return result, minimum


def evaluate(means, k, prefix, net):
    if (
        prefix.shape != (len(means), AT)
        or (prefix >= h.RISE).any()
        or not np.isfinite(prefix).all()
    ):
        raise ValueError("Expected an observed first quarter-hour without visits")
    cdf = {}
    effective = {}
    for name, indices in EXPOSE.items():
        conditioned = Conditional.build(k, indices, truncate=name != "naive")
        cdf[name], effective[name] = conditioned.predict(means, prefix[:, indices], net)
    return cdf, effective
