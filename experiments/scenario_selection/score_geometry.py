# SPDX-License-Identifier: MIT
"""Separate template centrality, bank frequencies and embedding dispersion."""

from __future__ import annotations

import numpy as np

import note_selection as ns


def decompose(s):
    """Share of score variance on the equally weighted binary grid."""
    f = np.asarray(s, float)
    if f.ndim != 2 or f.shape[1] != ns.N or not np.isfinite(f).all():
        raise ValueError("One score per profile is required")
    # Orthonormal products of signed bits. Group by interaction order.
    x = 2 * ns.PROFILES - 1
    j, k = np.triu_indices(ns.DIM, 1)
    y = x[:, j] * x[:, k]
    centered = f - f.mean(axis=1, keepdims=True)
    total = np.mean(centered**2, axis=1)
    first = np.sum((centered @ x / ns.N) ** 2, axis=1)
    pairs = np.sum((centered @ y / ns.N) ** 2, axis=1)
    pieces = np.column_stack([first, pairs, total - first - pairs])
    if pieces.min() < -1e-13:
        raise ArithmeticError("Invalid variance decomposition")
    return np.divide(
        pieces, total[:, None], out=np.zeros_like(pieces), where=total[:, None] > 1e-24
    )


def contraction(p, scores, retained):
    """Lower bound on relative loss of within-bank mean cosine distance.

    The law must improve expected score over uniform by at least retained
    times the largest possible improvement. Scores use the original
    frequency distribution. A zero gain imposes no restriction.
    """
    if not 0 <= retained <= 1:
        raise ValueError("Expected a fraction")
    u = np.asarray(p, float)
    mean = (u * scores).sum(axis=1)
    peak = np.where(u > 0, scores, -np.inf).max(axis=1)
    d = retained * np.maximum(peak - mean, 0.0)
    use = (mean > 1e-14) & (mean < 1 - 1e-14) & (d > 1e-12)
    lower = np.zeros(len(u))
    lower[use] = (2 * d[use] + d[use] ** 2 / mean[use]) / (1 - mean[use])
    if np.any(lower > 1 + 1e-7) or not np.isfinite(lower).all():
        raise ArithmeticError("Unusable dispersion bound")
    return lower


def compare(p, matrices):
    """Use the complete reference set even when ranking only supported profiles."""
    q = {}
    rows = {}
    for name, s in matrices.items():
        raw, loss = ns.select(p, s)
        fixed = s.mean(axis=1, keepdims=True)
        changed, _ = ns.select(p, s - fixed)
        # The second utility is the same up to a query-specific constant
        # as the dot product after centering on the entire template grid.
        assert np.max(abs((s - fixed).mean(axis=1))) < 1e-12
        scores = p @ s.T
        rows[name + ".bound"] = contraction(p, scores, 0.9)
        rows[name + ".dispersion"] = 1 - (scores * p).sum(axis=1)
        rows[name + ".switch"] = abs(raw - changed).sum(axis=1) / 2
        rows[name + ".cosine_loss"] = (changed * loss).sum(axis=1)
        base = (p * loss).sum(axis=1)
        rows[name + ".regret"] = rows[name + ".cosine_loss"] / np.where(
            base > 0, base, 1
        )
        for tag, choice, f in (
            ("original", raw, scores),
            ("centered", changed, scores - fixed.T),
        ):
            key = name + "." + tag
            q[key] = choice
            rows[key + ".shift"] = abs((choice - p) @ ns.PROFILES).mean(axis=1)
            rows[key + ".ties"] = ((choice > 0).sum(axis=1) > 1).astype(float)
            components = decompose(f)
            for j, label in enumerate(("single", "pair", "higher")):
                rows[key + "." + label] = components[:, j]
    for tag in ("original", "centered"):

        def contrast(a, b, title, tag=tag):
            v = q[a + "." + tag] - q[b + "." + tag]
            rows[title + "." + tag] = abs(v).sum(axis=1) / 2
            rows[title + "." + tag + ".fields"] = abs(v @ ns.PROFILES).mean(axis=1)

        for form in ("full", "list"):
            for order in ("forward", "reverse"):
                end = form + "_" + order
                contrast("en_" + end, "ko_" + end, "language." + end)
            for lang in ("en", "ko"):
                beg = lang + "_" + form
                contrast(beg + "_forward", beg + "_reverse", "order." + beg)
    return rows


def run(study, folder):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import wording_study

    tables = {m: ns.matrices(m, folder) for m in ("e5", "full", "mini")}
    out = {"vectors": {name: digest for name, (_, digest) in tables.items()}}
    for seed in (cc.SEED, 4753802):
        p, sites, _ = wording_study.inputs(study, seed)
        estimates = {}
        for model, (kernels, _) in tables.items():
            print("Scoring templates", seed, model, flush=True)
            rows = compare(p, kernels)
            estimates[model] = cc.intervals(rows, sites)
            del rows
        out[str(seed)] = estimates
    return fit.simplify(out, 10)
