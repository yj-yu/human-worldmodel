# SPDX-License-Identifier: MIT
"""Link per-form regret to the actual numerical risk of each candidate."""

from __future__ import annotations

import numpy as np


def first_feasible(risk, loss, budget):
    """Smallest maximum risk deviation that permits a shared case.

    Columns of loss correspond to candidates, rows to the two forms. The
    randomized rule must meet the budget for each form in expectation.
    Every realized display must lie inside the reported distance band.
    Return infinity if impossible on the unrestricted bank.
    """
    p = np.asarray(risk, float)
    a = np.asarray(loss, float)
    if (
        p.ndim != 2
        or not p.size
        or not ((p >= 0) & (p <= 1)).all()
        or a.shape != (2, *p.shape)
        or not np.isfinite(a).all()
        or a.min() < 0
        or not np.isfinite(budget)
        or budget < 0
    ):
        raise ValueError("Expected risk banks, two regret arrays and a finite budget")
    d = abs(p - p.mean(axis=1, keepdims=True))
    det = np.where(a.max(axis=0) <= budget, d, np.inf).min(axis=1)
    # Minimax dual. Each candidate excludes an interval of possible
    # separating slopes. A prefix fails iff some lambda in [0,1] makes
    # lambda a_1i+(1-lambda) a_2i strictly exceed the budget for all i.
    order = np.argsort(d, kind="stable")
    x, y = [np.take_along_axis(v, order, axis=1) for v in a]
    best = np.take_along_axis(d, order, axis=1)
    slopes = x - y
    t = np.divide(budget - y, slopes, out=np.zeros_like(x), where=slopes != 0)
    direct = (x <= budget) & (y <= budget)
    lower = np.maximum.accumulate(np.where(slopes > 0, t, -np.inf), axis=1)
    upper = np.minimum.accumulate(np.where(slopes < 0, t, np.inf), axis=1)
    ok = direct | (np.maximum(lower, 0) >= np.minimum(upper, 1))
    mix = np.where(ok, best, np.inf).min(axis=1)
    if np.any(mix > det):
        raise ArithmeticError("Can always use a deterministic draw")
    return mix, det


TOLERANCES = (0, 0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 50, 100)


def setup(study, seed):
    import exposure
    import note_selection as ns

    p, site, fields, _ = exposure.stroke_inputs(study, seed)
    c = np.stack([fields[k] for k in ns.FIELDS], axis=-1) @ ns.BITS
    return p, site, c, ns.distribution(c)


def losses(profile_mass, codes, matrices):
    import note_selection as ns
    import wording_study as ws

    raw = np.stack(
        [
            ns.select(profile_mass, matrices[lang + "_full_forward"])[1]
            for lang in ("en", "ko")
        ]
    )
    score, _ = ws.scales(profile_mass, raw)
    return np.stack([np.take_along_axis(v, codes, axis=1) for v in score])


def tolerance_study(study, folder):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import note_selection as ns

    models = ("e5", "full", "mini", "ham", "char")
    output = {"regret_budget": 0.1, "tolerance_pp": TOLERANCES}
    prepared = {k: ns.matrices(k, folder) for k in models}
    output["vectors"] = {k: r[1] for k, r in prepared.items()}
    for seed in (cc.SEED, 4753802):
        p, site, codes, mass = setup(study, seed)
        nearest = abs(p - p.mean(axis=1, keepdims=True)).min(axis=1)
        rows = {}
        radii = {"any": nearest}
        for m in models:
            a = losses(mass, codes, prepared[m][0])
            radii[m + ".random"], radii[m + ".fixed"] = first_feasible(p, a, 0.1)
        for key, r in radii.items():
            if np.min(r - nearest) < -1e-12:
                raise ArithmeticError("Inconsistent costs")
            for pp in TOLERANCES:
                rows[f"{key}.{pp}"] = (r <= pp / 100).astype(float)
        for m in models:
            for pp in TOLERANCES:
                rows[f"{m}.difference.{pp}"] = (
                    rows[f"{m}.random.{pp}"] - rows[f"{m}.fixed.{pp}"]
                )
        output[str(seed)] = cc.intervals(rows, site)
    return fit.simplify(output, 10)
