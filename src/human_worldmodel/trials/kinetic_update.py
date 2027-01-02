"""Update an ensemble of virtual PK trajectories with early lab values.

The posterior describes a discrete research simulation. These functions
make no clinical recommendations. No demographic label, trial outcomes or
future lab values are needed to condition a curve.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Conditional:
    """Mass assigned to each possible trajectory after the measurements."""

    probabilities: np.ndarray
    effective_n: float
    max_share: float

    def quantiles(self, curves, levels=(0.1, 0.5, 0.9)):
        """Weighted inverse CDF of latent values. Each column is marginal."""
        y = _traces(curves)
        q = np.asarray(levels)
        if (
            len(y) != len(self.probabilities)
            or q.ndim != 1
            or not len(q)
            or q.dtype.kind not in "ifu"
            or not np.all((q > 0) & (q < 1))
        ):
            raise ValueError("Incompatible family or probability levels")
        rows = []
        for col in y.T:
            order = np.argsort(col, kind="stable")
            cdf = np.cumsum(self.probabilities[order])
            idx = np.searchsorted(cdf, cdf[-1] * q, side="left")
            rows.append(col[order[np.minimum(idx, len(y) - 1)]])
        return np.array(rows).T


def _traces(values):
    v = np.asarray(values)
    if (
        v.ndim != 2
        or not v.size
        or v.dtype.kind not in "ifu"
        or not np.all(np.isfinite(v) & (v >= 0) & (v < 1e7))
    ):
        raise ValueError(
            "Expected a nonempty matrix of finite nonnegative concentrations"
        )
    return v.astype(float, copy=False)


def condition(simulated, observed, *, relative=0.207, additive=0.465):
    """Evaluate the 2013 combined plasma error model in ng/mL.

    One row per equally likely simulated trajectory. Columns must
    correspond exclusively to times already observed. Conditional on
    the true concentration C we approximate each reading as independent
    Gaussian with SD sqrt(additive² + (relative C)²), including the
    variance normalizer in the likelihood.
    """
    x = _traces(simulated)
    y = np.asarray(observed)
    if (
        y.shape != (x.shape[1],)
        or y.dtype.kind not in "ifu"
        or not np.all(np.isfinite(y) & (y >= 0) & (y < 1e7))
    ):
        raise ValueError("One finite concentration per input time required")
    for param in (relative, additive):
        if (
            isinstance(param, (bool, np.bool_))
            or not isinstance(param, (float, int, np.floating, np.integer))
            or not 1e-8 <= param <= 10000
        ):
            raise ValueError("Check the positive residual error terms")
    s = np.hypot(additive, x * relative)
    ll = -np.sum(0.5 * ((x - y) / s) ** 2 + np.log(s), axis=1)
    mass = np.exp(ll - np.max(ll))
    mass /= mass.sum()
    mass.flags.writeable = False
    return Conditional(mass, 1.0 / float(mass @ mass), float(mass.max()))
