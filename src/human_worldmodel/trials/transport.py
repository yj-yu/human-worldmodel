"""Map a synthetic patient's ranks to reported clinical study margins.

Use a discrete maximum entropy prior on each specified support. This
constructs one possible population. Neither marginal moments nor the
survey dependence establish the unreported joint distribution.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from . import generator as g
from . import margins


@dataclass(frozen=True, repr=False)
class Law:
    grid: NDArray[np.float64]
    cdf: NDArray[np.float64]

    def inverse(self, u):
        v = np.asarray(u)
        if (
            v.dtype.kind not in "ifu"
            or v.size == 0
            or v.ndim != 1
            or not np.all((v >= 0) & (v < 1))
        ):
            raise ValueError("Quantiles must be a vector in [0, 1)")
        return self.grid[np.searchsorted(self.cdf, v, side="right")]

    def transport(self, values):
        x = np.asarray(values)
        if (
            x.dtype.kind not in "ifu"
            or x.ndim != 1
            or x.size == 0
            or not np.isfinite(x).all()
        ):
            raise ValueError("One finite rank score per candidate required")
        indices = np.argsort(x, kind="stable")
        out = np.empty(x.shape, dtype=float)
        out[indices] = self.inverse((np.arange(len(x)) + 0.5) / len(x))
        return out


def fit(grid, *, mean=None, sd=None, n=None, below=()):
    """Use E[X], optional sample SD and P(X<cut) constraints."""
    y = np.asarray(grid)
    if (
        y.ndim != 1
        or y.dtype.kind not in "ifu"
        or not np.isfinite(y).all()
        or len(y) < 2
        or np.any(y[1:] <= y[:-1])
    ):
        raise ValueError("Expected finite, strictly increasing support")
    x = np.array(y, dtype=float, copy=True)
    cols = []
    if mean is not None:
        mu = margins._vector([mean], 1)[0]
        cols.append(x - mu)
    if sd is not None:
        spread = margins._vector([sd], 1)[0]
        count = g.integer(n, 2, 2**31 - 1, "observations")
        if mean is None or spread <= 0:
            raise ValueError("A sample SD requires a mean and positive spread")
        cols.append((x - mu) ** 2 - spread**2 * (count - 1) / count)
    for cut, p in below:
        c = margins._vector([cut], 1)[0]
        share = margins._vector([p], 1)[0]
        cols.append((x < c) - share)
    w = (
        margins.fit(np.column_stack(cols)).weights
        if cols
        else np.full(len(x), 1 / len(x))
    )
    cdf = np.cumsum(w)
    cdf /= cdf[-1]
    x.setflags(write=False)
    cdf.setflags(write=False)
    return Law(x, cdf)


def cohort(n, *, seed, ages, female_share, laws, independent=False):
    """Draw ages and sex independently before imposing the published moments.

    Trait ranks are conditional on age and sex through the pooled survey fit.
    Survey group coefficients are zero in this fit. No crosswalk between a
    country's population and US survey categories is assumed. Missing
    margins use the original pooled survey scales.
    """
    if not isinstance(independent, bool):
        raise TypeError("Use a boolean dependence switch")
    share = margins._vector([female_share], 1)[0]
    if share < 0 or share > 1 or not set(laws) <= set(g.TRAITS):
        raise ValueError("Expected a sex fraction and known traits")
    if np.any((ages.grid < g.AGE_MIN) | (ages.grid > g.AGE_MAX) | (ages.grid % 1 != 0)):
        raise ValueError("Unsupported age grid")
    u = g.uniforms(seed, n)
    f = u[:, 1] >= 1 - share
    a = ages.inverse(u[:, 2]).astype(int)
    z = g.normals(u)
    model = g._model()
    if np.any(np.asarray(model["pooled"]["mean"])[:, 4:] != 0):
        raise ValueError("The pooled coefficients must be group independent")
    # We need scores *before* inversion. Keep the archived visit generator
    # intact. Its pooled fit has zero group terms, checked above.
    latent = z[:, : len(g.TRAITS)]
    if not independent:
        pooled = model["pooled"]
        latent = (
            g.design(a, f, np.zeros(n, dtype=int)) @ np.asarray(pooled["mean"]).T
            + latent @ np.asarray(pooled["scale"]).T
        )
    data = {"age": a, "female": f, "effects": z[:, 6:]}
    for i, key in enumerate(g.TRAITS):
        if key in laws:
            law = laws[key]
            lo, hi = g.BOUNDS[i]
            if law.grid[0] < lo or law.grid[-1] > hi:
                raise ValueError("Unsupported survey trait grid")
            data[key] = law.transport(latent[:, i])
        else:
            data[key] = np.interp(latent[:, i], model["grid"], model["curves"][i])
    data["duration"] = np.floor(0.5 + data["duration"] * (a - 20)).astype(int)
    data["weight"] = data["bmi"] * (data["height"] / 100) ** 2
    return data


def quartiles(grid, cuts, *, uniform=False):
    """Allocate one quarter of mass to each interval of a summary table.

    Use a normal reference with the reported median and a robust scale,
    or uniform mass on grid points. The edges of each bin are inclusive
    on the left. This defines an explicit convention for rounded data.
    """
    raw = np.asarray(grid)
    if (
        raw.ndim != 1
        or raw.dtype.kind not in "iuf"
        or len(raw) < 4
        or not np.isfinite(raw).all()
        or np.any(raw[1:] <= raw[:-1])
    ):
        raise ValueError("Expected a strictly increasing finite grid")
    x = np.array(raw, dtype=float, copy=True)
    q = margins._vector(cuts, 3)
    if np.any(q[1:] <= q[:-1]) or type(uniform) is not bool:
        raise ValueError("Expected ordered, distinct cutoffs and a Boolean prior flag")
    scale = (q[2] - q[0]) / 1.3489795003921634
    score = np.zeros_like(x) if uniform else -0.5 * ((x - q[1]) / scale) ** 2
    label = np.searchsorted(q, x, side="right")
    w = np.zeros_like(x)
    for j in range(4):
        mask = label == j
        if not mask.any():
            raise ValueError("Each quartile interval needs support")
        s = score[mask]
        rel = np.exp(s - s.max())
        w[mask] = 0.25 * rel / rel.sum()
    cdf = np.cumsum(w)
    cdf /= cdf[-1]
    x.setflags(write=False)
    cdf.setflags(write=False)
    return Law(x, cdf)
