"""Learn an enrollment distribution using only historical baseline fields.

A smoothed age and recorded-sex distribution is followed by a sequence
of regularised conditional categorical draws. Each person/field gets a
stable random slot. No donor, original profile or identifier is retained.
"""

from __future__ import annotations

import numpy as np

from . import generator as g
from . import stroke as s

AGES = np.arange(18, 106)
STEPS = (4, 3, 7, 5, 6, 2, 8, 10, 11, 12, 13, 14, 15, 16, 17, 9)
BINS = {
    2: ([120, 140, 160, 180, 200, 220], [110, 130, 150, 170, 190, 210, 230]),
    3: ([3, 6, 12, 24, 36], [1.5, 4.5, 9, 18, 30, 42]),
}
SEED = 84725021


def roots(age, female):
    a = (age - 70) / 10
    f = female - 0.5
    return np.column_stack([np.ones(len(age)), a, a * a / 2, f, a * f])


def simplify(v, j):
    if j not in BINS:
        return v
    edges, levels = BINS[j]
    return np.where(
        v < 0, -1, np.asarray(levels)[np.searchsorted(edges, v, side="right")]
    )


def expand(current, v, j):
    if j in BINS:
        center, unit = (160, 30) if j == 2 else (24, 12)
        t = np.where(v < 0, 0, (v - center) / unit)
        more = [t, t * t / 2, v < 0]
    elif j < 8:
        more = [v == 1, v < 0]
    elif j < 10:
        more = [v == 1, v == 2, v < 0]
    else:
        more = [v == 1, v == 2]
    return np.column_stack([current, *more])


def distribution(x):
    """A joint probability for every allowed age and recorded sex.
    Smooth with a normalized 2.5 year kernel, including at the edges."""
    use = x[:, 0] >= 0
    if not use.any():
        raise ValueError("Need observed ages")
    raw = x[use, 0]
    w = np.exp(-0.5 * ((AGES[None, :] - raw[:, None]) / 2.5) ** 2)
    w /= w.sum(axis=1, keepdims=True)
    return np.array([w[x[use, 1] == k].sum(axis=0) for k in [0, 1]]) / use.sum()


def learn(x):
    x = s.check(x)
    p = distribution(x)
    if min(p.sum(axis=1)) <= 0:
        raise ValueError("Need both recorded groups")
    z = roots(np.where(x[:, 0] < 0, 70, x[:, 0]), x[:, 1])
    stages = []
    for j in STEPS:
        v = simplify(x[:, j], j)
        codes = np.unique(v)
        models = []
        for value in codes[:-1]:
            use = v >= value
            positive = v[use] == value
            n = len(positive)
            k = int(positive.sum())
            if min(k, n - k) < 30:
                b = np.zeros(z.shape[1])
                b[0] = np.log((k + 0.5) / (n - k + 0.5))
            else:
                b = s.fit(z[use], positive)
            models.append(b)
        stages.append({"j": j, "levels": codes, "coefficients": models})
        z = expand(z, v, j)
    return {"p": p, "stages": stages, "version": s.VERSION}


def age_mix(model, lo, hi, female=None):
    lo = g.integer(lo, 18, 105, "minimum age")
    hi = g.integer(hi, lo, 105, "maximum age")
    if female is not None and not 0 <= female <= 1:
        raise ValueError("Proportion outside [0,1]")
    w = np.array(model["p"], dtype=float, copy=True)
    if w.shape != (2, len(AGES)) or not np.isfinite(w).all() or np.min(w) < 0:
        raise ValueError("Invalid distribution")
    w[:, (AGES < lo) | (AGES > hi)] = 0
    n = w.sum(axis=1)
    if np.min(n) <= 0:
        raise ValueError("Empty age band")
    return w / n[:, None], float(n[1] / n.sum()) if female is None else float(female)


def generate(model, n=500, seed=SEED, *, lo=18, hi=105, female=None):
    if model.get("version") != s.VERSION:
        raise ValueError("Unsupported model")
    p, mix = age_mix(model, lo, hi, female)
    u = g.uniforms(seed, n)
    out = np.zeros((n, len(s.COLUMNS)))
    out[:, 1] = u[:, 1] < mix
    for k in (0, 1):
        use = out[:, 1] == k
        cdf = p[k].cumsum()
        cdf[-1] = 1
        out[use, 0] = AGES[np.searchsorted(cdf, u[use, 0], side="right")]
    z = roots(out[:, 0], out[:, 1])
    for j, stage in zip(STEPS, model["stages"], strict=True):
        if j != stage["j"]:
            raise ValueError("Wrong conditional order")
        levels = stage["levels"]
        v = out[:, j]
        v[:] = levels[-1]
        # Sequential logits turn a single uniform into a categorical
        # draw. Use the cumulative mass rather than dividing by tails.
        tail = np.ones(n)
        for value, beta in zip(levels[:-1], stage["coefficients"], strict=True):
            before = tail.copy()
            tail *= 1 - s.logistic(z @ beta)
            v[(u[:, j] >= 1 - before) & (u[:, j] < 1 - tail)] = value
        z = expand(z, v, j)
    return s.check(out)


def randomized(seed, n):
    """Nominal two-factor allocation for synthetic people.

    This approximates arm fractions. It does not reproduce the study's
    central minimisation over its accumulating history.
    """
    u = g.uniforms(seed, n)
    return np.column_stack(
        [u[:, 18] < 0.5, np.where(u[:, 19] < 0.5, 0, np.where(u[:, 19] < 0.75, 1, 2))]
    ).astype(int)


def states(model, profiles, *, alive14=False):
    """Standardise each synthetic forecast over six assignment cells."""
    values = 0.0
    for a in (0, 1):
        for h, weight in enumerate([0.5, 0.25, 0.25]):
            values += 0.5 * weight * s.forward(model, profiles, a, h, alive14=alive14)
    return values


def sample_states(distribution, seed):
    """One coherent state per person for repeated synthetic experiments."""
    p = np.asarray(distribution, dtype=float)
    if (
        p.ndim != 2
        or p.shape[1] != 5
        or not np.isfinite(p).all()
        or (p < 0).any()
        or not np.allclose(p.sum(axis=1), 1, rtol=0, atol=1e-10)
    ):
        raise ValueError("Five valid probabilities required")
    u = g.uniforms(seed, len(p))
    return (u[:, 20, None] >= p.cumsum(axis=1)[:, :-1]).sum(axis=1)
