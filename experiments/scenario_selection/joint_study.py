# SPDX-License-Identifier: MIT
"""Shared bilingual displays subject to an exact numerical forecast."""

from __future__ import annotations

import numpy as np

import case_tolerance
import note_selection as ns
import shared_pairs
import stability

FLOORS = (("strict", 0.0), ("quarter", 0.25))


def solve(p, codes, loss):
    """Bounds on a shared case vs a shared pair on the same bank."""
    j, k = np.triu_indices(ns.DIM, 1)
    fields = ns.PROFILES[codes]
    moments = np.column_stack([fields, fields[:, j] * fields[:, k]])
    _, id_, counts = np.unique(codes, return_index=True, return_counts=True)
    masses = counts / len(codes)
    r = loss[:, id_]
    bank = shared_pairs.Bank(p)
    report = {}
    residual = 0.0
    for group, h in (("free", None), ("first", fields), ("second", moments)):
        if h is None:
            common = (r @ stability.common_pair(r)).max()
        else:
            _, common, gap = stability.constrained(r, masses, h[id_])
            residual = max(gap, residual)
        report[group + ".common"] = common
        prev = common
        for tag, floor in FLOORS:
            answer = bank.optimize(loss, h, floor=floor)
            residual = max(answer.error, residual)
            key = group + "." + tag
            report[key + ".feasible"] = float(answer.plan is not None)
            cost = answer.cost if answer.plan is not None else np.nan
            if np.isfinite(cost) and (not np.isfinite(prev) or cost < prev - 1e-7):
                raise ArithmeticError("Costs must nest")
            report[key + ".cost"] = cost
            report[key + ".base"] = common if np.isfinite(cost) else np.nan
            report[key + ".added"] = cost - common
            report[key + ".worse_than_uniform"] = (
                float(cost > 1 + 1e-7) if np.isfinite(cost) else np.nan
            )
            if tag == "quarter":
                report[key + ".vs_strict"] = cost - prev
            prev = cost
    for tag, _ in FLOORS:
        prev = 0.0
        for group in ("free", "first", "second"):
            cost = report[group + "." + tag + ".cost"]
            if np.isfinite(cost) and (not np.isfinite(prev) or cost < prev - 1e-7):
                raise ArithmeticError("Nested constraints not satisfied")
            prev = cost
    return report, residual


def intervals(rows, sites):
    """Conditional averages with a new denominator in each site draw."""
    from tools.evidence import cohort_stroke_metrics as metrics

    v = np.column_stack(list(rows.values())).astype(float)
    if np.isinf(v).any() or len(sites) != len(v):
        raise ValueError("Unexpected result")
    _, ix = np.unique(sites, return_inverse=True)
    groups = ix.max() + 1
    rng = np.random.default_rng(metrics.SEED)
    draws = rng.integers(groups, size=(metrics.B, groups))
    counts = np.array([np.bincount(row, minlength=groups) for row in draws])

    def total(x):
        t = np.zeros((groups, v.shape[1]))
        np.add.at(t, ix, x)
        return counts @ t

    numerator = total(np.nan_to_num(v))
    denominator = total(np.isfinite(v))
    output = {}
    for j, key in enumerate(rows):
        ok = denominator[:, j] > 0
        x = v[:, j]
        record = {"n": int(np.isfinite(x).sum()), "replicates": int(ok.sum())}
        if ok.any():
            lo, hi = np.quantile(numerator[ok, j] / denominator[ok, j], [0.025, 0.975])
            record.update(mean=float(np.nanmean(x)), low=float(lo), high=float(hi))
        output[key] = record
    return output


def experiment(study, folder, model, seed, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    m, sig = ns.matrices(model, folder)
    p, site, codes, mass = case_tolerance.setup(study, seed)
    regret = case_tolerance.losses(mass, codes, m)
    worst = 0.0
    rows = []
    for i in range(len(p[:limit])):
        if i % 500 == 0:
            print("Solving shared pairs", model, seed, i, flush=True)
        try:
            row, gap = solve(p[i], codes[i], regret[:, i])
        except ArithmeticError as err:
            raise ArithmeticError(f"Could not verify bank {i}") from err
        worst = max(worst, gap)
        rows.append(row)
    stats = intervals({k: [r[k] for r in rows] for k in rows[0]}, site[:limit])
    return fit.simplify(
        {
            "model": model,
            "digest": sig,
            "seed": seed,
            "banks": len(rows),
            "max_residual": worst,
            "estimates": stats,
        },
        10,
    )


def run(study, folder, model):
    import cohort_stroke_completion as cc

    return {
        str(seed): experiment(study, folder, model, seed) for seed in (cc.SEED, 4753802)
    }
