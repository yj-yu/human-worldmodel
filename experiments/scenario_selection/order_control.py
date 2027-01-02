# SPDX-License-Identifier: MIT
"""Separate agreement due to sharing cases from variation between recipients."""

from __future__ import annotations

import numpy as np

import note_selection as ns
import null_control
import position_study as pos


def cross(pairs, stats):
    """First axis of pairs indexes independent banks. Second indexes forms.

    All entries use expectations over independent draws, including for ties.
    The shuffled contrast here deliberately uses opposite banks.
    """
    (a, b), (c, d) = pairs
    ab, cd = stats(a, b), stats(c, d)
    ad, cb = stats(a, d), stats(c, b)
    same = (ab[:, 0] + cd[:, 0]) / 2
    separate = (ad + cb) / 2
    matched, null, gap = separate.T
    within = same - matched
    twist = ((a - c) * (b - d)).sum() / len(a) / 2
    if (
        abs(within[0] - twist) > 1e-10
        or abs((same - null) - (within + gap)).max() > 1e-10
    ):
        raise ArithmeticError("Invalid decomposition")
    return [ab, cd], np.column_stack(
        (same, matched, null, within, gap, stats(a, c)[:, 2], stats(b, d)[:, 2])
    )


def parts(series):
    keys = ("same", "cross", "shuffled", "bank", "recipient", "en_self", "ko_self")
    if series.shape[1] != len(keys):
        raise ValueError("Unexpected columns")
    lower, upper = np.quantile(series[1:], [0.025, 0.975], axis=0)
    return {
        k: {"mean": x, "low": a, "high": b}
        for k, x, a, b in zip(keys, series[0], lower, upper, strict=True)
    }


def comparison(laws, obs, stats):
    agreement, series = cross(laws, stats)
    outcomes = []
    for a, b in laws:
        z = {"both_zero": a[:, 0] * b[:, 0]}
        for lang, q in zip(pos.LANG, (a, b), strict=True):
            z[lang + ".error"] = abs(q @ ns.PROFILES - obs).mean(axis=1)
            z[lang + ".zero"] = q[:, 0]
            z[lang + ".tie"] = ((q > 0).sum(axis=1) > 1).astype(float)
            z[lang + ".peak"] = q.mean(axis=0).max()
        outcomes.append(z)
    return agreement, series, outcomes


def one(p, m):
    return [[ns.select(x, v)[0] for v in m] for x in p]


def average(sequences):
    return {k: np.mean([d[k] for d in sequences], axis=0) for k in sequences[0]}


def analyze(inputs, vectors, orders, repeats, seed):
    (p0, sites, obs), (p1, s, t) = inputs
    if not (
        np.array_equal(sites, s) and np.array_equal(t, obs) and p0.shape == p1.shape
    ):
        raise ValueError("Mismatched recipients")
    p = (p0, p1)
    stats = null_control.permutation_draws(sites, repeats, seed)
    original = [vectors[lang + "_full_forward"] for lang in pos.LANG]
    split = {}
    for tag, laws in (
        ("uniform", [(x, x) for x in p]),
        ("forward", one(p, original)),
        ("centered", one(p, [m - m.mean(axis=1, keepdims=True) for m in original])),
    ):
        split[tag] = parts(cross(laws, stats)[1])
    within = [{}, {}]
    raw = [{}, {}]
    peaks = [{}, {}]
    for style in pos.STYLES:
        kernels = [
            [orders[f"{lang}_{style}_{j}"] for lang in pos.LANG] for j in pos.ORDERS
        ]
        singles = [comparison(one(p, m), obs, stats) for m in kernels]
        pooled, combined, features = comparison(
            one(p, np.mean(kernels, axis=0)), obs, stats
        )
        random = np.mean([r[1] for r in singles], axis=0)
        split[style + ".single"] = parts(random)
        split[style + ".average"] = parts(combined)
        split[style + ".change"] = parts(combined - random)
        for i in range(2):
            first = np.mean([r[0][i] for r in singles], axis=0)
            last = pooled[i]
            within[i][style] = null_control.summarize(
                {"single": first, "average": last, "change": last - first}
            )
            base = average([r[2][i] for r in singles])
            for k, x in base.items():
                y = features[i][k]
                for label, v in (("single", x), ("average", y), ("change", y - x)):
                    name = style + "." + label + "." + k
                    if k.endswith(".peak"):
                        peaks[i][name] = v
                    else:
                        raw[i][name] = v
    return split, within, raw, peaks


def run(study, folder, model):
    from tools.evidence import cohort_stroke_fit as fit
    from tools.evidence import cohort_stroke_metrics as metrics

    import cohort_stroke_completion as cc
    import wording_study

    table, fingerprint = ns.matrices(model, folder)
    orders, digest = pos.read_vectors(folder, model)
    seeds = (cc.SEED, 4753802)
    inputs = [wording_study.inputs(study, s) for s in seeds]
    print("Separating agreement", model, flush=True)
    split, pairs, rows, peaks = analyze(inputs, table, orders, metrics.B, metrics.SEED)
    d = {"model": model, "vectors": fingerprint, "positions": digest, "split": split}
    for i, key in enumerate(seeds):
        _, sites, _ = inputs[i]
        d[str(key)] = {
            "n": len(sites),
            "pairs": pairs[i],
            "peaks": peaks[i],
            "estimates": cc.intervals(rows[i], sites),
        }
    return fit.simplify(d, 10)
