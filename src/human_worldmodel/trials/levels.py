"""Research-only conditional plasma forecasts for synthetic first events.

The log likelihood is an approximation. No clinical use, interaction
inference, drug choice, dose calculation or storage of assay values.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import generator as g
from . import response as r

TIMES = (2, 6, 8, 10, 12, 24)
SOURCES = {"prior": (), "early": (0,), "latest": (1,), "both": (0, 1)}
VARIANCE = 0.0281
ALTERNATIVE = 0.128
OFFSET = 1 << 21
N = 32768


def innovations(n=N, seed=1245):
    """Fixed-effect traits are held constant. Only three PK effects vary."""
    n = g.integer(n, 1, 65536, "n")
    z = g.normals(g.uniforms(seed, n, offset=OFFSET))[:, 6:].copy()
    z[:, 3:] = 0
    return z


def profile_bank(profile, *, n=N, seed=1245, smoking="never"):
    """Generate single 10 mg event PK paths on exactly one synthetic profile."""
    z = innovations(n, seed)
    base = r.profile(
        duration=0, **{key: profile[key] for key in ("age", "female", "bmi", "egfr")}
    )
    q = {k: np.repeat(v, n) for k, v in base.items() if k != "effects"}
    p = r.parameters({**q, "effects": z}, smoking=smoking)
    return {k: p[k] for k in ("cl", "ka", "vp", "vc")}


def paths(parameters):
    return r.plasma(parameters, 10, TIMES, steady=False)["plasma"]


def _array(x):
    a = np.asarray(x)
    if a.dtype.kind not in "fiu" or not np.all(np.isfinite(a) & (a > 0)):
        raise ValueError("Expected finite positive concentrations")
    return a.astype(float, copy=False)


def normal(z):
    """Standard normal CDF. A&S 26.2.17, absolute error below 8e-8."""
    x = np.abs(z)
    w = 1 / (1 + 0.2316419 * x)
    f = w * (
        0.319381530
        + w * (-0.356563782 + w * (1.781477937 + w * (-1.821255978 + w * 1.330274429)))
    )
    tail = f * np.exp(-0.5 * x * x) / np.sqrt(2 * np.pi)
    return np.where(z < 0, tail, 1 - tail)


@dataclass(frozen=True, repr=False)
class Forecast:
    """Keep one normalized set of weights per conditioning experiment."""

    logs: np.ndarray
    weights: np.ndarray
    sigma: float

    @property
    def effective(self):
        return float(1 / np.dot(self.weights, self.weights))

    @property
    def log_mean(self):
        return self.weights @ self.logs

    @property
    def point(self):
        return np.exp(self.log_mean)

    def reading_interval(self):
        """Equal-tail P10 and P90 of a future *observation* at each horizon."""
        s = self.sigma
        bounds = []
        low, high = self.logs.min(axis=0) - 2 * s, self.logs.max(axis=0) + 2 * s
        for prob in (0.1, 0.9):
            a, b = low, high
            for _ in range(27):
                z = (a + b) * 0.5
                cdf = self.weights @ normal((z - self.logs) / s)
                a, b = np.where(cdf < prob, z, a), np.where(cdf < prob, b, z)
            bounds.append(np.exp((a + b) * 0.5))
        return np.stack(bounds)


def condition(bank, values=(), *, source="prior", variance=VARIANCE):
    """Only pass the samples allowed by source. Targets are never inputs.

    Bank contains positive simulated concentrations over TIMES. Results
    predict 8, 10, 12, and 24 hours. Each input weights whole paths.
    """
    grid = _array(bank)
    if grid.ndim != 2 or grid.shape[1] != len(TIMES) or not 1 <= len(grid) <= 65536:
        raise ValueError("Expected a matrix of six simulated levels")
    if source not in SOURCES:
        raise ValueError("Unknown observation times")
    variance = r.number(variance, 1e-4, 1, "log variance")
    idx = SOURCES[source]
    read = _array(values)
    if read.shape != (len(idx),):
        raise ValueError("Only the selected early levels may be passed")
    logs = np.log(grid)
    delta = logs[:, idx] - np.log(read)
    ll = -0.5 * np.sum(np.square(delta), axis=1) / variance
    w = np.exp(ll - ll.max())
    return Forecast(logs[:, 2:], w / w.sum(), float(np.sqrt(variance)))
