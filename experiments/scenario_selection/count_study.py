# SPDX-License-Identifier: MIT
"""Pair reversals in K independent draws at the integrated model forecast."""

from __future__ import annotations

import numpy as np

import count_pairs as cp
import integrated
import poisson_pairs as pp


def one_block(paths, x, arms, *, recheck=False):
    mass = paths.probabilities(x)
    pred = paths.forecast(x, arms)
    mean = np.einsum("ni,nij->nj", mass, pred)[:, :3].sum(axis=1)
    take = paths.keep
    delta = pred[:, take, :3].sum(axis=2) - mean[:, None]
    weights = mass[:, take]
    support, poisson = pp.matched(delta, weights, paths.groups)
    d = np.column_stack((delta, np.zeros(len(x))))[:, paths.groups].transpose(
        0, 2, 1, 3
    )
    p = np.column_stack((weights, np.zeros(len(x))))[:, paths.groups].transpose(
        0, 2, 1, 3
    )
    fixed = np.empty_like(poisson)
    bound = err = alternative = 0.0
    for j, floor in enumerate(pp.FLOORS):
        for i, k in enumerate(pp.RATES):
            values, recovered, b = cp.probability(d, p, k, floor)
            fixed[:, j, i] = values
            bound = max(bound, b)
            err = max(err, abs(recovered - poisson[:, j, i]).max())
            if recheck:
                other, _, _ = cp.probability(d, p, k, floor, spacing=21.0, cutoff=0.0)
                alternative = max(alternative, abs(other - values).max())
    if (
        max(err, alternative) > 1e-9
        or (fixed > support[:, :, None] + 1e-10).any()
        or (np.diff(fixed, axis=1) > 1e-10).any()
        or (np.diff(fixed, axis=2) < -1e-10).any()
    ):
        raise ArithmeticError("Invalid probability of opposite pairs")
    return fixed, poisson, (bound, err, alternative)


def run(study, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import ist_pairs as ist

    x, arms, sites, _, _, par = ist.prepared(study)
    paths = integrated.Paths(par)
    x = x[:limit]
    sites = sites[:limit]
    batch = 12
    values = []
    rechecked = 0
    for j in range(0, len(x), batch):
        if j % (batch * 10) == 0:
            print("Counting fresh draws", j, len(x), flush=True)
        sl = slice(j, min(len(x), j + batch))
        check = j % (batch * 100) == 0
        if check:
            rechecked += len(x[sl])
        values.append(one_block(paths, x[sl, :8], arms[sl], recheck=check))
    fixed, poisson, bounds = zip(*values, strict=True)
    a, b = np.vstack(fixed), np.vstack(poisson)
    rows = {}
    by_size = {}
    for j, floor in enumerate(("strict", "quarter", "close")):
        for i, k in enumerate(pp.RATES):
            tag = floor + "." + str(k)
            pr = a[:, j, i]
            rows[tag] = pr
            rows[tag + ".poisson"] = b[:, j, i]
            rows[tag + ".change"] = pr - b[:, j, i]
            with np.errstate(divide="ignore"):
                none = np.exp(np.log1p(-pr).sum())
            by_size[tag] = {
                "expected": pr.sum(),
                "none": none,
                "variance": np.sum(pr * (1 - pr)),
                "quantiles": np.quantile(pr, [0.5, 0.9, 0.99]),
            }
    limits = np.max(bounds, axis=0)
    return fit.simplify(
        {
            "n": len(x),
            "rechecked": rechecked,
            "max_filter_bound": limits[0],
            "max_poisson_error": limits[1],
            "max_recheck_error": limits[2],
            "distribution": by_size,
            "estimates": cc.intervals(rows, sites),
        },
        15,
    )
