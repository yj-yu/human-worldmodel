# SPDX-License-Identifier: MIT
"""A matched bilingual selection experiment on the previously fixed IST banks."""

from __future__ import annotations

import numpy as np

import note_selection as ns
import representation
import stability


def inputs(study, seed):
    import exposure

    _, sites, all_flags, reference = exposure.stroke_inputs(study, seed)
    matrix = np.stack([all_flags[key] for key in ns.FIELDS], axis=-1)
    codes = matrix @ ns.BITS
    p = ns.distribution(codes)
    if not np.array_equal(matrix.mean(axis=1), p @ ns.PROFILES):
        raise ArithmeticError("Lossy profile coding")
    observed = np.column_stack([reference[key] for key in ns.FIELDS])
    return p, sites, observed


def evaluate(p, obs, matrix, model):
    """Keep the statement distribution and the record score separate."""
    notes = {}
    rows = {}
    base = p @ ns.PROFILES
    pooled = {}

    def assess(key, q):
        f = q @ ns.PROFILES
        pooled[key] = dict(zip(ns.FIELDS, f.mean(axis=0), strict=True))
        obs_scores = representation.compare(f, base, obs)
        for target in ("mismatch", "score", "loss_change", "miss_change"):
            rows[key + "." + target] = obs_scores[target]
        rows[key + ".shift"] = abs(f - base).mean(axis=1)
        rows[key + ".profile_tv"] = abs(q - p).sum(axis=1) / 2
        rows[key + ".impaired"] = f[:, 0]
        rows[key + ".impaired_shift"] = f[:, 0] - base[:, 0]

    def contrast(name, q, r):
        v = q - r
        f = abs(v @ ns.PROFILES)
        delta = abs(v).sum(axis=1) / 2
        rows[name + ".tv"] = delta
        rows[name + ".fields"] = f.mean(axis=1)
        rows[name + ".alert"] = f[:, 0]
        rows[name + ".same_winners"] = ((q > 0) == (r > 0)).all(axis=1).astype(float)
        if (delta < f.max(axis=1) - 2e-12).any():
            raise ArithmeticError("Inconsistent variation distance")

    assess("bank", p)
    for tag, kernel in matrix.items():
        selected, raw = ns.select(p, kernel)
        notes[tag] = selected
        assess(tag, selected)
        rows[tag + ".tied"] = ((selected > 0).sum(axis=1) > 1).astype(float)
        rows[tag + ".gain"] = (raw * p).sum(axis=1)
        runner = np.sort(np.where(p > 0, raw, np.inf), axis=1)[:, 1]
        rows[tag + ".margin"] = np.where(np.isfinite(runner), runner, 0)
        if tag in ("en_full_forward", "ko_full_forward"):
            other = matrix[
                "en_full_forward" if tag.startswith("ko") else "ko_full_forward"
            ]
            alt, _ = ns.select(p, other)
            rows[tag + ".transfer_regret"] = (alt * raw).sum(axis=1)
    for order in ("forward", "reverse"):
        for style in ("full", "list"):
            tail = style + "_" + order
            contrast("language." + tail, notes["en_" + tail], notes["ko_" + tail])
        for lang in ("en", "ko"):
            contrast(
                "style." + lang + "_" + order,
                notes[lang + "_full_" + order],
                notes[lang + "_list_" + order],
            )
    for lang in ("en", "ko"):
        for style in ("full", "list"):
            tag = lang + "_" + style
            contrast("order." + tag, notes[tag + "_forward"], notes[tag + "_reverse"])
    if model == "ham" and np.any(rows["language.full_forward.tv"] != 0):
        raise ArithmeticError("Coding control changed language")
    return rows, pooled, notes


def scales(p, raw):
    """Use each form's own improvement over a uniform candidate draw."""
    gain = (raw * p).sum(axis=2, keepdims=True)
    return raw / np.where(gain > 0, gain, 1), gain


def higher_order(p, matrices):
    """Separate the costs of fixing the profile and matching its distribution.

    The two individual problems allow independent choices. The larger value
    is a lower bound when one choice must serve both forms. The last program
    also matches every pairwise co-occurrence, which fixes the whole 2 by 2
    table for every pair since the marginals are already enforced.
    """
    raw = np.stack(
        [ns.select(p, matrices[k + "_full_forward"])[1] for k in ("en", "ko")]
    )
    a, _ = scales(p, raw)
    j, k = np.triu_indices(ns.DIM, 1)
    pairs = np.column_stack([ns.PROFILES, ns.PROFILES[:, j] * ns.PROFILES[:, k]])
    names = ("en", "ko", "pairs")
    costs = np.empty((len(names), len(p)))
    resid = 0.0
    for i, r in enumerate(p):
        active = np.flatnonzero(r)
        v = a[:, i, active]
        h = ns.PROFILES[active]
        for t, (loss, fields) in enumerate(
            ((v[:1], h), (v[1:], h), (v, pairs[active]))
        ):
            _, costs[t, i], error = stability.constrained(loss, r[active], fields)
            resid = max(resid, error)
    values = dict(zip(names, costs, strict=True))
    values["separate"] = costs[:2].max(axis=0)
    values["near_one"] = (costs[2] >= 1 - 1e-7).astype(float)
    values["codes"] = (p > 0).sum(axis=1).astype(float)
    if costs.max() > 1 + 1e-7:
        raise ArithmeticError("Uniform law must be feasible")
    return values, resid


def calibrated_grid(rows, raw, scaled, p):
    # Distinguish averaging each realized minimax cost from optimizing
    # every bank at the same absolute tolerance, in similarity units.
    def deterministic(values):
        return np.where(p > 0, values.max(axis=0), np.inf).min(axis=1)

    for eps in (0, 1, 10, 25, 50, 100, 250, 500, 1000, 10000):
        rows[f"outside_micro.{eps}"] = (deterministic(raw) > eps * 1e-6).astype(float)
    for percent in (0, 1, 2, 5, 10, 25, 50, 75, 100):
        rows[f"outside_pct.{percent}"] = (deterministic(scaled) > percent / 100).astype(
            float
        )


def balanced(matrices):
    """A synthetic bank with all codes equally frequent, no clinical inputs."""
    p = np.full((1, ns.N), 1 / ns.N)
    winners = {}
    for name, s in matrices.items():
        q, _ = ns.select(p, s)
        chosen = np.flatnonzero(q[0])
        winners[name] = {
            "n": len(chosen),
            "selected": chosen.tolist() if len(chosen) < ns.N else "all",
            "field_shift": np.mean(abs((q - p) @ ns.PROFILES)),
        }
    costs, _ = compromise(p, np.zeros((1, ns.DIM)), matrices)
    extra, _ = higher_order(p, matrices)
    return {
        "winners": winners,
        "costs": {
            key: float(values[0])
            for key, values in costs.items()
            if key.endswith(".cost")
        },
        "pairs_cost": float(extra["pairs"][0]),
    }


def compromise(p, obs, matrices, *, bounds=True):
    """Measure cost relative to each view's available gain, then average."""

    def max_loss(policy, loss):
        return np.maximum(
            (policy * loss[0]).sum(axis=1), (policy * loss[1]).sum(axis=1)
        )

    en, ko = (ns.select(p, matrices[k + "_full_forward"]) for k in ("en", "ko"))
    raw = np.stack([en[1], ko[1]])
    a, gain = scales(p, raw)
    groups = {
        "deterministic": np.zeros_like(p),
        "mixture": np.zeros_like(p),
        "average": np.zeros_like(p),
    }
    quality = {"largest_residual": 0.0}
    if bounds:
        groups["preserve"] = np.zeros_like(p)
    for i, r in enumerate(p):
        active = np.flatnonzero(r)
        v = a[:, i, active]
        single = v.max(axis=0).argmin()
        groups["deterministic"][i, active[single]] = 1
        groups["mixture"][i, active] = stability.common_pair(v)
        groups["average"][i, active[v.mean(axis=0).argmin()]] = 1
        if bounds:
            q, _, error = stability.constrained(v, r[active], ns.PROFILES[active])
            quality["largest_residual"] = max(quality["largest_residual"], error)
            groups["preserve"][i, active] = q
    rows = {}
    calibrated_grid(rows, raw, a, p)
    for k, q in groups.items():
        rows[k + ".cost"] = max_loss(q, a)
        rows[k + ".raw_loss"] = max_loss(q, raw)
        freq = q @ ns.PROFILES
        rows[k + ".shift"] = abs(freq - p @ ns.PROFILES).mean(axis=1)
        rows[k + ".score"] = ((freq - obs) ** 2).mean(axis=1)
    rows["flat"] = ((gain[:, :, 0] == 0).any(axis=0)).astype(float)
    c = rows["mixture.cost"]
    for k in ("average", "deterministic"):
        if np.any(c > rows[k + ".cost"] + 1e-8):
            raise ArithmeticError("Incorrect two-view lower bound")
    if c.max() > 1 + 1e-8:
        raise ArithmeticError("Worse than the uniform rule")
    rows["common_maximizer"] = (c == 0).astype(float)
    rows["support_two"] = ((groups["mixture"] > 0).sum(axis=1) == 2).astype(float)
    if bounds:
        b = rows["preserve.cost"]
        if (
            np.min(b - c) < -1e-7
            or b.max() > 1 + 1e-7
            or rows["preserve.shift"].max() > 1e-7
        ):
            raise ArithmeticError("Preservation program failed")
        rows["increment"] = b - c
    for budget in [0, 1, 2, 5, 10, 25, 50, 75, 100]:
        rows[f"disagreement.{budget}"] = stability.minimum_disagreement(c, budget / 100)
    quality["cost_percentiles"] = {
        name: np.percentile(rows[name + ".cost"], [10, 25, 50, 75, 90])
        for name in groups
    }
    return rows, quality


def run(study, folder, model, *, bounds=True):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc

    matrices, digest = ns.matrices(model, folder)
    report = {
        "model": model,
        "notes": ns.NOTES,
        "vectors": digest,
        "order": list(ns.FIELDS),
    }
    report["balanced"] = balanced(matrices)
    first = None
    for seed in (cc.SEED, 4753802):
        print("Reconstructing candidate profiles", model, seed, flush=True)
        p, sites, obs = inputs(study, seed)
        metrics, pooled, selections = evaluate(p, obs, matrices, model)
        if model == "full":
            base, digest = ns.matrices("e5", folder)
            report["quantized_vectors"] = digest
            for lang in ("en", "ko"):
                tag = lang + "_full_forward"
                old, _ = ns.select(p, base[tag])
                diff = old - selections[tag]
                metrics["precision." + lang + ".tv"] = abs(diff).sum(axis=1) / 2
                metrics["precision." + lang + ".fields"] = abs(diff @ ns.PROFILES).mean(
                    axis=1
                )
        pairs = {lang: selections[lang + "_full_forward"] for lang in ("en", "ko")}
        del selections
        if first is None:
            first = pairs, sites, obs
        else:
            if not np.array_equal(first[1], sites) or not np.array_equal(first[2], obs):
                raise ArithmeticError("Changed record sequence")
            for lang, q in pairs.items():
                a = first[0][lang] - q
                metrics["resample." + lang + ".tv"] = abs(a).sum(axis=1) / 2
                metrics["resample." + lang + ".fields"] = abs(a @ ns.PROFILES).mean(
                    axis=1
                )
        print("Solving common-choice problems", model, seed, flush=True)
        outcomes, quality = compromise(p, obs, matrices, bounds=bounds)
        metrics.update({"common." + key: row for key, row in outcomes.items()})
        for lang in ("en", "ko"):
            base = metrics["language.full_forward.tv"]
            metrics["contrast.order." + lang] = (
                base - metrics["order." + lang + "_full.tv"]
            )
            if seed != cc.SEED:
                metrics["contrast.banks." + lang] = (
                    base - metrics["resample." + lang + ".tv"]
                )
        if bounds:
            print("Testing individual and joint constraints", model, seed, flush=True)
            extra, resid = higher_order(p, matrices)
            quality["largest_residual"] = max(resid, quality["largest_residual"])
            extra["agreement_cost"] = outcomes["preserve.cost"] - extra["separate"]
            extra["interaction_cost"] = extra["pairs"] - outcomes["preserve.cost"]
            if (
                min(extra["agreement_cost"].min(), extra["interaction_cost"].min())
                < -1e-7
            ):
                raise ArithmeticError("The nested problems disagree")
            metrics.update({"extended." + key: row for key, row in extra.items()})
        report[str(seed)] = {
            "n": len(p),
            "sites": len(np.unique(sites)),
            "pooled": pooled,
            "statistics": cc.intervals(metrics, sites),
            "checks": quality,
        }
    return fit.simplify(report, 10)
