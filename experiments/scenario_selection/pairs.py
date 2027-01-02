"""Finite probability banks, all candidates equiprobable within a row.

No medical records or trained parameters are required for the algebra tests.
The display pair is a random two-point representation of the bank mean.
"""

from __future__ import annotations

import numpy as np


def two_points(p, generator):
    """Sample with an anchor drawn uniformly. Return indices and weight on anchor."""
    p = np.asarray(p, float)
    if p.ndim != 2 or not len(p) or not p.shape[1] or not np.isfinite(p).all():
        raise ValueError("Need finite complete rows")
    m = p.mean(axis=1)
    d = p - m[:, None]
    n, b = p.shape
    i = generator.integers(b, size=n)
    row = np.arange(n)
    u = d[row, i]
    toward = np.maximum(0, -np.sign(u[:, None]) * d)
    mass = toward.cumsum(axis=1)
    total = mass[:, -1]
    # Choose an opposite candidate in exact arithmetic. A constant row
    # can leave a floating-point residual on just one side.
    t = generator.random(n) * total
    j = np.where(total > 0, (mass <= t[:, None]).sum(axis=1), i)
    j = np.minimum(j, b - 1)
    other = np.abs(d[row, j])
    w = np.divide(other, other + np.abs(u), out=np.ones(n), where=j != i)
    return i, j, w


def check_marginals(p):
    """Enumerate all partners. Check weight conservation for every atom."""
    p = np.asarray(p, float)
    if p.ndim != 1 or not p.size or not np.isfinite(p).all():
        raise ValueError("Invalid bank")
    n = len(p)
    d = p - np.mean(p)
    mass = np.zeros(n)
    err = 0.0
    for i, v in enumerate(d):
        x = np.maximum(-np.sign(v) * d, 0)
        if x.sum() == 0:
            mass[i] += 1 / n
            err = max(err, abs(v))
            continue
        ix = np.flatnonzero(x)
        a = x[ix] / x.sum() / n
        w = x[ix] / (x[ix] + abs(v))
        mass[i] += a @ w
        mass[ix] += a * (1 - w)
        err = max(err, np.max(np.abs(v * w + (1 - w) * d[ix])))
    return float(np.abs(mass - 1 / n).max()), float(err)


def exact(p, mask=None):
    """Exact conditional moments for all comparison rules with uniform banks."""
    p = np.asarray(p, float)
    if mask is None:
        mask = np.ones(p.shape, bool)
    mask = np.asarray(mask, bool)
    if (
        p.ndim != 2
        or p.shape != mask.shape
        or not len(p)
        or not mask.any(axis=1).all()
        or not np.isfinite(p[mask]).all()
    ):
        raise ValueError("Invalid bank layout")
    k = mask.sum(axis=1)
    u = mask / k[:, None]
    p = np.where(mask, p, 0.0)
    m = p.sum(axis=1) / k
    v = ((p - m[:, None]) ** 2 * u).sum(axis=1)
    d = np.abs(p - m[:, None])
    nearest = np.where(mask, d, np.inf).min(axis=1)
    w = mask & (d == nearest[:, None])
    w = w / w.sum(axis=1, keepdims=True)
    c = (p * w).sum(axis=1)
    cv = ((p - c[:, None]) ** 2 * w).sum(axis=1)
    ranked = np.sort(np.where(mask, p, np.inf), axis=1)
    pos = np.arange(p.shape[1])[None, :]
    mirrored = np.take_along_axis(ranked, np.maximum(k[:, None] - 1 - pos, 0), axis=1)
    pair = np.where(pos < k[:, None], (ranked + mirrored) * 0.5, m[:, None])
    vm = ((pair - m[:, None]) ** 2).sum(axis=1) / k
    # Exact partner marginal conditional on uniform anchor selection.
    deviation = p - m[:, None]
    pos = np.where(mask, np.maximum(deviation, 0), 0)
    neg = np.where(mask, np.maximum(-deviation, 0), 0)
    same = np.where(mask & (deviation == 0), u, 0.0)

    def normalize(a):
        s = a.sum(axis=1, keepdims=True)
        return np.divide(a, s, out=np.zeros_like(a), where=s > 0)

    partner = (
        same
        + normalize(pos) * (neg > 0).sum(axis=1)[:, None] / k[:, None]
        + normalize(neg) * (pos > 0).sum(axis=1)[:, None] / k[:, None]
    )
    flat = (pos.sum(axis=1) == 0) | (neg.sum(axis=1) == 0)
    partner[flat] = u[flat]
    appear = (u + partner) / 2
    if not np.allclose(appear.sum(axis=1), 1, rtol=0, atol=1e-12):
        raise ArithmeticError("Mass not conserved")
    # Under an unordered pair i,j with positive distances a,b, the
    # probability is (a+b)/(k*D). Summing (a+b)(a-b)^2 by separability
    # yields the squared deviation if the displayed weights are ignored.
    a = pos.sum(axis=1)
    b = neg.sum(axis=1)
    plus = (pos > 0).sum(axis=1)
    minus = (neg > 0).sum(axis=1)
    a2 = (pos**2).sum(axis=1)
    b2 = (neg**2).sum(axis=1)
    e2 = minus * (pos**3).sum(axis=1) + plus * (neg**3).sum(axis=1) - b * a2 - a * b2
    e2 = np.divide(e2, 4 * k * a, out=np.zeros_like(a), where=~flat)
    ignored = (p * appear).sum(axis=1)
    vi = np.maximum(0, e2 - (ignored - m) ** 2)
    return {
        "mean": m,
        "variance": v,
        "mirror_var": vm,
        "nearest": c,
        "nearest_var": cv,
        "uniform": u,
        "nearest_weight": w,
        "appearance_weight": appear,
        "ignored": ignored,
        "ignored_var": vi,
    }


def losses(stats, y):
    m = stats["mean"]
    v = stats["variance"]
    base = (m - y) ** 2
    return {
        "single": base + v,
        "integrated": base,
        "iid_pair": base + v / 2,
        "mirror_pair": base + stats["mirror_var"],
        "nearest": (stats["nearest"] - y) ** 2 + stats["nearest_var"],
        "anchor_pair": base,
        "ignore_weights": (stats["ignored"] - y) ** 2 + stats["ignored_var"],
    }


def selection(score, f=0.25):
    """Select a fraction in expectation with equal boundary probabilities."""
    score = np.asarray(score, float)
    if (
        not 0 < f < 1
        or score.ndim != 1
        or not len(score)
        or not np.isfinite(score).all()
    ):
        raise ValueError("Expected a score per candidate and an interior fraction")
    n = len(score)
    cut = np.sort(score)[::-1][int(np.ceil(f * n)) - 1]
    hi = score > cut
    mid = score == cut
    w = hi + (n * f - hi.sum()) / mid.sum() * mid
    if not (abs(w.mean() - f) < 1e-12 and np.all((w >= 0) & (w <= 1))):
        raise ValueError("Budget changed")
    return w
