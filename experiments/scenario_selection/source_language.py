# SPDX-License-Identifier: MIT
"""Test whether language effects depend on a specific completion model."""

from __future__ import annotations

import numpy as np

import note_selection as ns
import null_control
import source_study as ss
import stability
import wording_study


def contrasts(p, obs, kernels):
    rows = {}
    pairs = {key: [] for key in null_control.METHODS}
    losses = []
    for lang in ("en", "ko"):
        s = kernels[lang + "_full_forward"]
        for key in null_control.METHODS:
            matrix = s if key == "original" else s - s.mean(axis=1, keepdims=True)
            q, loss = ns.select(p, matrix)
            if key == "original":
                losses.append(loss)
            pairs[key].append(q)
            lab = lang + "." + key
            rows[lab + ".tie"] = ((q > 0).sum(axis=1) > 1).astype(float)
            rows[lab + ".zero"] = q[:, 0]
            rows[lab + ".error"] = abs(q @ ns.PROFILES - obs).mean(axis=1)
    for tag, (a, b) in pairs.items():
        rows[tag + ".both_zero"] = a[:, 0] * b[:, 0]
        rows[tag + ".tv"] = abs(a - b).sum(axis=1) / 2
        rows[tag + ".matched"] = (a * b).sum(axis=1)
        rows[tag + ".changed_fields"] = abs((a - b) @ ns.PROFILES).mean(axis=1)
    costs, _ = wording_study.scales(p, np.stack(losses))
    return rows, pairs, costs


def optimize(p, costs):
    j, k = np.triu_indices(ns.DIM, 1)
    x = ns.PROFILES
    h = np.column_stack((x, x[:, j] * x[:, k]))
    opt = np.empty((len(p), 3))
    worst = 0.0
    memo = {}
    for i, row in enumerate(p):
        if i % 1000 == 0:
            print("Shared cases", i, flush=True)
        key = row.tobytes()
        if key not in memo:
            active = np.flatnonzero(row)
            r = costs[:, i, active]
            common = (r @ stability.common_pair(r)).max()
            _, first, a = stability.constrained(r, row[active], x[active])
            _, second, b = stability.constrained(r, row[active], h[active])
            worst = max(worst, a, b, common - first, first - second, second - 1)
            if worst > 1e-7:
                raise ArithmeticError("Unexpected cost order")
            memo[key] = common, first, second
        opt[i] = memo[key]
    return {
        "common": opt[:, 0],
        "first": opt[:, 1],
        "second": opt[:, 2],
        "agree": (opt[:, 0] <= 0.1 + 1e-12).astype(float),
        "extra": opt[:, 2] - opt[:, 1],
    }, worst


def study_seed(study, folder, seed, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit
    from tools.evidence import cohort_stroke_metrics as m

    all_models = ("e5", "full", "mini")
    vectors = {k: ns.matrices(k, folder) for k in all_models}
    rows = {k: {} for k in all_models}
    shuffled = {k: {} for k in all_models}
    residual = 0.0
    ref = None
    for source in ss.SOURCES:
        _, codes, obs, _, sites = ss.assemble(study, seed, source)
        p = ns.distribution(codes[:limit])
        sites = sites[:limit]
        if ref is None:
            ref = sites
        if not np.array_equal(ref, sites):
            raise ValueError("Recipients changed")
        for model, (kernels, _) in vectors.items():
            print("Changing banks", seed, source, model, flush=True)
            measures, pairs, loss = contrasts(p, obs[:limit], kernels)
            shuffled[model][source] = null_control.permutation(
                pairs, sites, m.B, m.SEED
            )
            adjust, worst = optimize(p, loss)
            residual = max(worst, residual)
            rows[model][source] = {**measures, **adjust}
    stats = {k: ss.compare(values, sites) for k, values in rows.items()}
    return fit.simplify(
        {
            "seed": seed,
            "n": len(sites),
            "vectors": {k: v for k, (_, v) in vectors.items()},
            "max_residual": residual,
            "estimates": stats,
            "pairs": shuffled,
        },
        10,
    )


def run(study, folder):
    import cohort_stroke_completion as cc

    return {str(seed): study_seed(study, folder, seed) for seed in (cc.SEED, 4753802)}
