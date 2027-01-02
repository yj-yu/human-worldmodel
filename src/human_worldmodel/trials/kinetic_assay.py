"""Posterior predictive plasma measurements for the retrospective experiment.

Independent normal error conditional on the modelled concentration, with
the same additive and proportional SDs as the study update. Reported
readings are floored at zero. No clinical advice or dose calculation.
"""

from __future__ import annotations

import numpy as np

from .kinetic_update import Conditional


def measurement_interval(distribution: Conditional, latent):
    """Marginal 10th, 50th, 90th percentiles of a future *reading*.

    Integrate the observation model over all positively weighted draws
    before inverting the mixture CDF. Adding a fixed margin to latent
    percentiles or averaging component percentiles is not equivalent.
    """
    from scipy.optimize import brentq
    from scipy.special import ndtr

    y = np.asarray(latent)
    w = np.asarray(distribution.probabilities)
    if (
        y.ndim != 2
        or y.dtype.kind not in "fiu"
        or not y.size
        or not np.all(np.isfinite(y) & (y >= 0) & (y < 1e7))
        or w.shape != (len(y),)
        or w.dtype.kind not in "fiu"
        or not np.all(np.isfinite(w) & (w >= 0))
        or abs(float(w.sum()) - 1) > 1e-10
    ):
        raise ValueError("Expected finite trajectories and normalized probabilities")
    mask = w > 0
    w = w[mask].astype(float)
    w /= w.sum()

    def quantiles(x):
        sd = np.hypot(0.465, 0.207 * x)
        upper = float(np.max(x + 10 * sd))

        def cdf(v):
            return float(w @ ndtr((v - x) / sd))

        low = cdf(0)
        return [
            0.0
            if p <= low
            else brentq(lambda v, target=p: cdf(v) - target, 0, upper, xtol=1e-11)
            for p in (0.1, 0.5, 0.9)
        ]

    return np.asarray([quantiles(col) for col in y[mask].astype(float).T]).T
