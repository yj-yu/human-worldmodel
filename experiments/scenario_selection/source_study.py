# SPDX-License-Identifier: MIT
"""Change the source of the bank, keeping recipients and predictors fixed."""

from __future__ import annotations

import numpy as np

import note_selection as ns
import reversal

SOURCES = ("age_sex", "history", "donors")


def matching(development, recipients, size, seed):
    """Prioritize same-sex donors by age distance. Shuffle ties only."""
    d = np.asarray(development)
    x = np.asarray(recipients)
    if d.ndim != 2 or x.ndim != 2 or min(x.shape[1], d.shape[1]) < 2 or size <= 0:
        raise ValueError("Supply age and sex in the first two columns")
    if not (np.isfinite(d[:, :2]).all() and np.isfinite(x[:, :2]).all()):
        raise ValueError("Missing age or sex")
    priority = np.random.default_rng(seed).permutation(len(d))
    labels, inverse = np.unique(x[:, :2], axis=0, return_inverse=True)
    selected = []
    for age, sex in labels:
        eligible = priority[d[priority, 1] == sex]
        if len(eligible) < size:
            raise ValueError("Insufficient donors of matching sex")
        distances = abs(d[eligible, 0].astype(float) - age)
        take = eligible[np.argsort(distances, kind="stable")[:size]]
        if len(np.unique(take)) != size or (d[take, 1] != sex).any():
            raise ArithmeticError("Donor mismatch")
        selected.append(take)
    return np.stack(selected)[inverse]


def assemble(study, seed, source, *, with_assessment=False):
    """Only this generator uses predictors from the linked records."""
    from human_worldmodel.trials import stroke
    from tools.evidence import cohort_stroke_source as src

    import cohort_stroke_completion as cc
    import ist_pairs as ist
    import stroke_completion as comp

    if source not in SOURCES:
        raise ValueError("Unknown bank")
    x, arms, sites, y, _, par = ist.prepared(study)
    b = cc.DRAWS
    rng = np.random.default_rng(seed)
    if source == "donors":
        dev, _, groups, held, _ = src.load(study)
        if np.intersect1d(groups[~held], sites).size:
            raise ValueError("Overlapping development and held sites")
        dev = dev[~held]
        order = matching(dev, x[:, :2], b, seed)
    assessed = []
    prognoses = []
    profiles = []
    for start in range(0, len(x), cc.BATCH):
        sl = slice(start, start + cc.BATCH)
        n = len(x[sl])
        if source == "donors":
            cases = dev[order[sl]].reshape(n * b, -1).copy()
            cases[:, :2] = np.repeat(x[sl, :2], b, axis=0)
        else:
            seen = np.repeat(comp.prefix(x[sl], source), b, axis=0)
            u = rng.random((n * b, len(comp.ORDER)))
            cases = comp.complete(par["enrollment"], seen, u)
            if not np.array_equal(seen, comp.prefix(cases, source)):
                raise ValueError("Changed observed prefix")
        pred = stroke.forward(par["outcomes"], cases, *np.repeat(arms[sl], b, axis=0).T)
        if (
            pred.shape != (n * b, 5)
            or (pred < 0).any()
            or not np.allclose(pred.sum(axis=1), 1, atol=1e-12, rtol=0)
        ):
            raise ArithmeticError("Invalid probabilities")
        flags = ist.flags(cases)
        bits = np.column_stack([flags[name] for name in ns.FIELDS])
        if with_assessment:
            assessed.append(assessment(cases).reshape(n, b, ns.DIM))
        prognoses.append(pred.reshape(n, b, 5))
        profiles.append((bits @ ns.BITS).reshape(n, b))
    held = ist.flags(x)
    obs = np.column_stack([held[name] for name in ns.FIELDS]).astype(float)
    results = np.vstack(prognoses), np.vstack(profiles), obs, y, sites
    return (*results, np.vstack(assessed)) if with_assessment else results


def assessment(x):
    """Mask positive/negative observations according to the source dictionary."""
    if ns.FIELDS != (
        "impaired",
        "visible",
        "face",
        "arm",
        "leg",
        "language",
        "visual",
        "spatial",
    ):
        raise ValueError("Unexpected code order")
    return np.column_stack(
        (
            np.isin(x[:, 8], (0, 1, 2)),
            np.isin(x[:, 9], (1, 2)),
            np.isin(x[:, 10:16], (0, 1)),
        )
    )


def compare(rows, sites):
    """Compute bank-by-bank paired differences before bootstrapping."""
    import cohort_stroke_completion as cc

    values = {}
    for key, scores in rows.items():
        values[key] = cc.intervals(scores, sites)
        if key == SOURCES[0]:
            continue
        ref = rows[SOURCES[0]]
        if set(ref) != set(scores):
            raise ValueError("Missing comparison")
        values[key + "_minus_age_sex"] = cc.intervals(
            {k: v - ref[k] for k, v in scores.items()}, sites
        )
    return values


def clinical(pred, codes, obs, y):
    p = pred[:, :, :3].sum(axis=2)
    mean = p.mean(axis=1)
    d = abs(p - mean[:, None])
    nearest = d == d.min(axis=1, keepdims=True)
    weight = nearest / nearest.sum(axis=1, keepdims=True)
    flags = ns.PROFILES[codes]
    n = len(codes)
    q = ns.distribution(codes)
    actual = obs.astype(int) @ ns.BITS
    ordered = np.argsort(d, axis=1, kind="stable")
    offset = np.take_along_axis(p - mean[:, None], ordered, axis=1)
    rows = {
        "distinct": (q > 0).sum(axis=1),
        "observed_in_bank": (q[np.arange(n), actual] > 0).astype(float),
        "zero": q[:, 0],
        "available": (q[:, 0] > 0).astype(float),
        "brier_fields": ((q @ ns.PROFILES - obs) ** 2).mean(axis=1),
        "brier": (y - mean) ** 2,
        "brier_shift": (weight * (p - y[:, None]) ** 2).sum(axis=1) - (y - mean) ** 2,
    }
    for j, name in enumerate(ns.FIELDS):
        bit = flags[:, :, j]
        both = reversal.sorted_limits(
            offset, np.take_along_axis(bit, ordered, axis=1)
        ).min(axis=1)
        rows[name + ".strict"] = (both > 0).astype(float)
        rows[name + ".close"] = (both >= 0.45).astype(float)
        rows[name + ".bank"] = bit.mean(axis=1)
        rows[name + ".shift"] = (bit * weight).sum(axis=1) - rows[name + ".bank"]
    return rows


def study_seed(study, seed):
    from tools.evidence import cohort_stroke_fit as fit

    rows = {}
    ref = None
    for source in SOURCES:
        print("Rebuilding", seed, source, flush=True)
        pred, codes, obs, y, sites = assemble(study, seed, source)
        if ref is None:
            ref = (obs, y, sites)
        if not all(
            np.array_equal(a, b) for a, b in zip(ref, (obs, y, sites), strict=True)
        ):
            raise ValueError("Misaligned recipients")
        rows[source] = clinical(pred, codes, obs, y)
    return fit.simplify(
        {"seed": seed, "n": len(sites), "estimates": compare(rows, sites)}, 10
    )


def run(study):
    import cohort_stroke_completion as cc

    return {str(seed): study_seed(study, seed) for seed in (cc.SEED, 4753802)}
