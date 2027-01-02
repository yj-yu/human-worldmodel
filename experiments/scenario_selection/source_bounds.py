# SPDX-License-Identifier: MIT
"""Recompute full distribution bounds with different candidate sources."""

from __future__ import annotations

import numpy as np

import forecast_bounds as fb
import note_selection as ns
import source_study as ss


def vector_forecasts(pred, codes, source, seed):
    # Donor groups may coincide for the same age, sex and assignments.
    # Compute each distinct tuple once within this invocation. No row,
    # code or fingerprint of a case leaves the computation.
    memo = {}
    bounds = []
    worst = 0.0
    for i, (x, t) in enumerate(zip(pred, codes, strict=True)):
        if i % 500 == 0:
            print("Vector sensitivity", seed, source, i, flush=True)
        key = (x.tobytes(), t.tobytes()) if source == "donors" else None
        if key is None or key not in memo:
            flags = ns.PROFILES[t]
            fit, gap = fb.bounds(x, flags)
            simple = fb.scalar(x[:, :3].sum(axis=1), flags)
            if np.maximum(simple[0] - fit[0], fit[1] - simple[1]).max() > 1e-7:
                raise ArithmeticError("Invalid scalar containment")
            worst = max(worst, gap)
            if key is not None:
                memo[key] = fit
        else:
            fit = memo[key]
        bounds.append(fit)
    lo, hi = np.stack(bounds, axis=1)
    rows = {}
    for j, field in enumerate(ns.FIELDS):
        rows[field + ".lower"] = lo[:, j]
        rows[field + ".upper"] = hi[:, j]
        rows[field + ".width"] = hi[:, j] - lo[:, j]
        for t in (1e-9, 1e-7, 1e-5):
            key = field + (".both" if t == 1e-7 else ".both." + str(t))
            rows[key] = ((lo[:, j] <= t) & (hi[:, j] >= 1 - t)).astype(float)
    return rows, worst


def study_seed(study, seed, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    rows = {}
    residual = {}
    ref = None
    for source in ss.SOURCES:
        x, codes, _, _, sites = ss.assemble(study, seed, source)
        sites = sites[:limit]
        if ref is None:
            ref = sites
        if not np.array_equal(ref, sites):
            raise ValueError("Hospital mismatch")
        rows[source], residual[source] = vector_forecasts(
            x[:limit], codes[:limit], source, seed
        )
    return fit.simplify(
        {
            "seed": seed,
            "n": len(sites),
            "max_residual": residual,
            "estimates": ss.compare(rows, sites),
        },
        12,
    )


def run(study):
    import cohort_stroke_completion as cc

    return {str(seed): study_seed(study, seed) for seed in (cc.SEED, 4753802)}
