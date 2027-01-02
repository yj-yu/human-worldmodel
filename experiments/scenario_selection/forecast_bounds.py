# SPDX-License-Identifier: MIT
"""Sharp feature-frequency bounds given a whole outcome distribution."""

from __future__ import annotations

import numpy as np
from scipy.optimize import linprog

OPTIONS = {
    "primal_feasibility_tolerance": 1e-9,
    "dual_feasibility_tolerance": 1e-9,
    "presolve": False,
}


def design(forecast):
    x = np.asarray(forecast, float)
    if x.ndim != 2 or not x.size or not np.isfinite(x).all():
        raise ValueError("Expected a finite array of candidate predictions")
    # Subtract the first row before centering to handle exact constants.
    delta = x - x[:1]
    u, s, _ = np.linalg.svd(delta - delta.mean(axis=0), full_matrices=False)
    span = u[:, s > s.max() * np.finfo(float).eps * max(x.shape)]
    return np.column_stack((np.ones(len(x)), span * np.sqrt(len(x))))


def minimum(h, g):
    """Sharp minimum with a lower affine envelope as certificate."""
    target = g.mean(axis=0)
    ans = linprog(h, A_eq=g.T, b_eq=target, method="highs-ds", options=OPTIONS)
    if not ans.success:
        raise ArithmeticError(ans.message)
    q = np.maximum(ans.x, 0.0)
    q /= q.sum()
    lam = ans.eqlin.marginals.copy()
    lam[0] -= max(0.0, (g @ lam - h).max())
    value = q @ h
    gap = max(
        abs(value - target @ lam), abs(value - ans.fun), abs(q @ g - target).max()
    )
    if not np.isfinite(gap) or gap > 1e-7 or (q > 1e-10).sum() > g.shape[1]:
        raise ArithmeticError("Unverified feature bound")
    return value, q, gap


def bounds(forecast, features):
    """Bounds are separate per column. No restriction to a common optimum."""
    x, h = np.asarray(forecast, float), np.asarray(features, float)
    g = design(x)
    if h.ndim != 2 or not h.size or len(x) != len(h) or not np.isfinite(h).all():
        raise ValueError("Expected one feature row per candidate")
    target = x.mean(axis=0)
    lo, hi = np.empty((2, h.shape[1]))
    error = 0.0
    for j, v in enumerate(h.T):
        for sign, out in ((1, lo), (-1, hi)):
            value, q, gap = minimum(sign * v, g)
            out[j] = value * sign
            error = max(error, gap, abs(q @ x - target).max())
    if (
        error > 1e-7
        or (lo > h.mean(axis=0) + 1e-7).any()
        or (hi < h.mean(axis=0) - 1e-7).any()
    ):
        raise ArithmeticError("Mean forecast or inclusion check failed")
    return np.stack([lo, hi]), error


def scalar(p, h):
    """Extremes over singletons at the mean and all strictly bracketing pairs."""
    mu = p.mean()
    if p.min() == p.max():
        return np.stack([h.min(axis=0), h.max(axis=0)])
    low = np.flatnonzero(p < mu)
    high = np.flatnonzero(p > mu)

    # For binary features the best possible weight on value v in a mixed
    # pair uses the closest v and farthest (1-v) on the opposite side.
    def maximum(bit):
        v = bit.astype(bool)
        mixed = []
        for left, right in ((low, high), (high, low)):
            a = np.where(v[left], abs(p[left, None] - mu), np.inf).min(
                axis=0, initial=np.inf
            )
            b = np.where(~v[right], abs(p[right, None] - mu), 0.0).max(
                axis=0, initial=0.0
            )
            mixed.append(b / (a + b))
        certain = v[p == mu].any(axis=0) | (v[low].any(axis=0) & v[high].any(axis=0))
        return np.where(certain, 1.0, np.maximum(*mixed))

    return np.stack([1 - maximum(1 - h), maximum(h)])


def configurations(study, seed):
    """Repeat the sealed simulation, retaining all five forecast entries."""
    from human_worldmodel.trials import stroke

    import cohort_stroke_completion as cc
    import ist_pairs as ist
    import note_selection as ns
    import stroke_completion as comp

    x, arms, sites, _, _, params = ist.prepared(study)
    gen = np.random.default_rng(seed)
    b = cc.DRAWS
    for start in range(0, len(x), cc.BATCH):
        sl = slice(start, start + cc.BATCH)
        n = len(x[sl])
        u = gen.random((n * b, len(comp.ORDER)))
        seen = np.repeat(comp.prefix(x[sl], "age_sex"), b, axis=0)
        profiles = comp.complete(params["enrollment"], seen, u)
        states = stroke.forward(
            params["outcomes"], profiles, *np.repeat(arms[sl], b, axis=0).T
        )
        flags = ist.flags(profiles)
        h = np.column_stack([flags[k] for k in ns.FIELDS]).astype(float)
        yield from zip(
            states.reshape(n, b, -1), h.reshape(n, b, -1), sites[sl], strict=True
        )


def experiment(study, seed, limit=None):
    from itertools import islice

    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import note_selection as ns

    full, one, means, clusters = [], [], [], []
    residual = 0.0
    for i, (p, h, site) in enumerate(islice(configurations(study, seed), limit)):
        if i % 500 == 0:
            print("Computing vector bounds", seed, i, flush=True)
        if p.shape[1] != 5 or abs(p.sum(axis=1) - 1).max() > 1e-12:
            raise ArithmeticError("Expected a five-way distribution")
        vector, gap = bounds(p, h)
        simple = scalar(p[:, :3].sum(axis=1), h)
        if (simple[0] - vector[0]).max() > 1e-7 or (vector[1] - simple[1]).max() > 1e-7:
            raise ArithmeticError("Vector should constrain the scalar forecast")
        full.append(vector)
        one.append(simple)
        means.append(h.mean(axis=0))
        clusters.append(site)
        residual = max(residual, gap)
    row = {}
    counts = {}
    actual = np.stack(means)
    for kind, limits in (("scalar", one), ("vector", full)):
        lo, hi = np.stack(limits, axis=1)
        for j, flag in enumerate(ns.FIELDS):
            key = kind + "." + flag
            row[flag + ".bank"] = actual[:, j]
            row[key + ".lower"] = lo[:, j]
            row[key + ".upper"] = hi[:, j]
            row[key + ".width"] = hi[:, j] - lo[:, j]
            for t in (1e-9, 1e-7, 1e-5):
                ok = (lo[:, j] <= t) & (hi[:, j] >= 1 - t)
                counts[key + "." + str(t)] = int(ok.sum())
                if t == 1e-7:
                    row[key + ".both"] = ok.astype(float)
    for flag in ns.FIELDS:
        row[flag + ".reduction"] = (
            row["scalar." + flag + ".width"] - row["vector." + flag + ".width"]
        )
    return fit.simplify(
        {
            "seed": seed,
            "n": len(means),
            "max_residual": residual,
            "counts": counts,
            "estimates": cc.intervals(row, np.array(clusters)),
        },
        12,
    )


def run(study):
    import cohort_stroke_completion as cc

    return {str(seed): experiment(study, seed) for seed in (cc.SEED, 4753802)}
