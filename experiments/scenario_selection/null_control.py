# SPDX-License-Identifier: MIT
"""Does agreement after template centering distinguish one bank from another?"""

from __future__ import annotations

import numpy as np

import note_selection as ns

METHODS = ("original", "centered")


def permutation_draws(groups, repeats, seed):
    """Use independent tie draws; resample both profile distributions jointly."""
    _, ix, sizes = np.unique(groups, return_inverse=True, return_counts=True)
    n = len(sizes)
    rng = np.random.default_rng(seed)
    draws = rng.integers(n, size=(repeats, n))
    counts = np.array([np.bincount(row, minlength=n) for row in draws])
    weights = np.vstack((np.ones((1, n)), counts))
    weights /= (weights @ sizes)[:, None]

    def stats(a, b):
        if (
            a.shape != b.shape
            or a.ndim != 2
            or len(a) != len(groups)
            or any(
                x.min() < 0 or not np.allclose(x.sum(axis=1), 1.0, atol=1e-12, rtol=0)
                for x in (a, b)
            )
        ):
            raise ValueError("Expected probability rows")
        # Columns that never win in at least one form contribute zero.
        common = (a.sum(axis=0) > 0) & (b.sum(axis=0) > 0)
        x = a[:, common]
        y = b[:, common]
        data = np.column_stack([(x * y).sum(axis=1), x, y])
        total = np.zeros((n, data.shape[1]))
        np.add.at(total, ix, data)
        avg = weights @ total
        matched = avg[:, 0]
        d = x.shape[1]
        independent = (avg[:, 1 : d + 1] * avg[:, d + 1 : 2 * d + 1]).sum(axis=1)
        return np.stack([matched, independent, matched - independent], axis=1)

    return stats


def summarize(est):
    results = {}
    for k, v in est.items():
        lo, hi = np.quantile(v[1:], [0.025, 0.975], axis=0)
        results[k] = {
            label: {"mean": float(a), "low": float(b), "high": float(c)}
            for label, a, b, c in zip(
                ("matched", "shuffled", "gap"), v[0], lo, hi, strict=True
            )
        }
    return results


def permutation(pairs, groups, repeats, seed):
    stats = permutation_draws(groups, repeats, seed)
    est = {k: stats(*pairs[k]) for k in METHODS}
    est["change"] = est["centered"] - est["original"]
    return summarize(est)


def control(p, obs, m, sites):
    from tools.evidence import cohort_stroke_metrics as metrics

    import cohort_stroke_completion as cc

    rows = {}
    pool = {}
    contrasts = {}
    for suffix in ("full_forward", "full_reverse", "list_forward", "list_reverse"):
        pair = {tag: [] for tag in METHODS}
        for lang in ("en", "ko"):
            name = lang + "_" + suffix
            for tag in METHODS:
                key = name + "." + tag
                s = m[name]
                u = s if tag == "original" else s - s.mean(axis=1, keepdims=True)
                q, _ = ns.select(p, u)
                pair[tag].append(q)
                h = q @ ns.PROFILES
                hist = q.mean(axis=0)
                pool[key] = {
                    "mode": int(hist.argmax()),
                    "mass": hist.max(),
                    "n_profiles": int((hist > 0).sum()),
                    "mean_bits": h.mean(),
                    "ties": int(((q > 0).sum(axis=1) > 1).sum()),
                }
                rows[key + ".mismatch"] = np.mean(abs(h - obs), axis=1)
                rows[key + ".positive"] = np.mean(h, axis=1)
                rows[key + ".zero"] = q[:, 0]
            for measure in ("mismatch", "positive", "zero"):
                rows[name + ".change." + measure] = (
                    rows[name + ".centered." + measure]
                    - rows[name + ".original." + measure]
                )
        for tag, (a, b) in pair.items():
            rows[suffix + "." + tag + ".both_zero"] = a[:, 0] * b[:, 0]
        contrasts[suffix] = permutation(pair, sites, metrics.B, metrics.SEED)
    return {
        "estimates": cc.intervals(rows, sites),
        "profiles": pool,
        "pairs": contrasts,
    }


def run(study, folder):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import wording_study

    tables = {m: ns.matrices(m, folder) for m in ("e5", "full", "mini")}
    out = {"vectors": {name: digest for name, (_, digest) in tables.items()}}
    for seed in (cc.SEED, 4753802):
        p, sites, obs = wording_study.inputs(study, seed)
        out[str(seed)] = {
            "bank": cc.intervals(
                {
                    "available": (p[:, 0] > 0).astype(float),
                    "miss": (p[:, 0] == 0).astype(float),
                    "zero": p[:, 0],
                    "zero_record": (obs.sum(axis=1) == 0).astype(float),
                    "positive": np.mean(p @ ns.PROFILES, axis=1),
                    "record": obs.mean(axis=1),
                },
                sites,
            )
        }
        for model, (kernels, _) in tables.items():
            print("Checking permutation", seed, model, flush=True)
            out[str(seed)][model] = control(p, obs, kernels, sites)
    return fit.simplify(out, 10)
