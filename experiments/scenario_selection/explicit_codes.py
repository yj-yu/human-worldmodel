# SPDX-License-Identifier: MIT
"""Can opposite displays use only explicit observations?

The matched comparison also fixes the other seven *displayed* fields.
It does not hold all covariates fixed and is not a causal intervention.
"""

from __future__ import annotations

import numpy as np

import forecast_bounds as fb
import note_selection as ns
import reversal
import source_study as ss

FLOORS = (("strict", 0.0), ("quarter", 0.25), ("close", 0.45))
CONDITIONS = ("explicit", "complete", "matched")


def profiles_in_pairs(d, codes, complete):
    """Largest smaller weight, separately by each complete profile.

    Within each profile, two adjacent eligible distances with opposite
    signs attain the optimum. A missing pair has value zero.
    """
    n = len(d)
    use = complete & (d != 0)
    row, j = np.nonzero(use)
    tag = codes[row, j] + ns.N * row
    offset = d[row, j]
    order = np.lexsort((abs(offset), tag))
    tag, offset = tag[order], offset[order]
    both = (tag[1:] == tag[:-1]) & ((offset[1:] > 0) != (offset[:-1] > 0))
    a = abs(offset[1:][both])
    b = abs(offset[:-1][both])
    out = np.zeros(n * ns.N)
    np.maximum.at(out, tag[1:][both], np.minimum(a, b) / (a + b))
    return out.reshape(n, ns.N)


def rates(p, codes, assessed):
    """Return per-bank pair availability under three nested restrictions."""
    d = p - p.mean(axis=1, keepdims=True)
    order = np.argsort(abs(d), axis=1, kind="stable")
    offset = np.take_along_axis(d, order, axis=1)
    complete = assessed.all(axis=2)
    out = np.empty((len(d), len(CONDITIONS), ns.DIM))
    top = profiles_in_pairs(d, codes, complete)
    for j, bit in enumerate(ns.BITS):
        for g, eligible in enumerate((assessed[:, :, j], complete)):
            # Code 2 is censored for the display, never treated as negative.
            state = np.where(eligible, (codes & bit) > 0, 2)
            ordered = np.take_along_axis(state, order, axis=1)
            out[:, g, j] = reversal.sorted_limits(offset, ordered).min(axis=1)
        no = np.flatnonzero((np.arange(ns.N) & bit) == 0)
        out[:, 2, j] = np.minimum(top[:, no], top[:, no + bit]).max(axis=1)
    if out.min() < 0 or out.max() > 0.5 or (np.diff(out, axis=1) > 1e-12).any():
        raise ArithmeticError("Invalid strict-pair limits")
    return out


def enumerate_pairs(p, codes, assessed):
    """Independently enumerate every strict pair on the original bank.

    For a single flag, combine bit masks over eligible pairs. To fix the
    other seven, first retain only pairs with identical, fully assessed
    codes. Two such codes must differ in precisely the target bit.
    """
    ok = assessed.astype(np.int64) @ ns.BITS
    out = np.zeros((len(p), len(FLOORS), len(CONDITIONS), ns.DIM), bool)
    d = p - p.mean(axis=1, keepdims=True)
    for row, dev in enumerate(d):
        neg = np.flatnonzero(dev < 0)
        pos = np.flatnonzero(dev > 0)
        left = np.repeat(neg, len(pos))
        right = np.tile(pos, len(neg))
        a, b = -dev[left], dev[right]
        good = ok[row, left] & ok[row, right]
        u, v = codes[row, left], codes[row, right]
        yes = good & u & v
        no = good & ~(u | v)
        full = good == ns.N - 1
        for t, (_, floor) in enumerate(FLOORS):
            # Use the same floating point convention at a floor boundary.
            valid = np.minimum(a, b) / (a + b) >= floor
            for g, mask in enumerate((valid, valid & full)):
                present = np.bitwise_or.reduce(yes, where=mask, initial=0)
                absent = np.bitwise_or.reduce(no, where=mask, initial=0)
                out[row, t, g] = ((present & absent) & ns.BITS) > 0
            exist = np.zeros(ns.N, bool)
            exist[u[valid & full & (u == v)]] = True
            out[row, t, 2] = exist[np.flatnonzero(exist)[:, None] ^ ns.BITS].any(axis=0)
    return out


def check(p, codes, assessed):
    limits = rates(p, codes, assessed)
    direct = enumerate_pairs(p, codes, assessed)
    for t, (_, floor) in enumerate(FLOORS):
        got = (limits >= floor) if floor > 0 else limits > 0
        if not np.array_equal(got, direct[:, t]):
            raise ArithmeticError("Opposite-pair check failed")
    return direct


def all_outcomes(x, codes, assessed):
    """Allow any weights. Can a mixture on each side explain all five?"""
    g = fb.design(x)
    j = ns.FIELDS.index("language")
    bit = (codes & ns.BITS[j]) != 0
    worst = 0.0
    off = 0.0
    for state in (False, True):
        excluded = (~assessed[:, j]) | (bit != state)
        value, q, err = fb.minimum(excluded.astype(float), g)
        off = max(off, value)
        worst = max(worst, err, abs(q @ x - x.mean(axis=0)).max())
    if worst > 1e-7:
        raise ArithmeticError("Forecast mismatch")
    return off, worst


def analyze(pred, codes, assessed, seed, source, *, vectors=True):
    results = []
    for start in range(0, len(codes), 128):
        sl = slice(start, start + 128)
        if start % 1024 == 0:
            print("Checking explicit cases", seed, source, start, flush=True)
        results.append(check(pred[sl, :, :3].sum(axis=2), codes[sl], assessed[sl]))
    choices = np.vstack(results)
    rows = {}
    for j, field in enumerate(ns.FIELDS):
        rows[field + ".assessed"] = assessed[:, :, j].mean(axis=1)
        for t, (label, _) in enumerate(FLOORS):
            for u, condition in enumerate(CONDITIONS):
                rows[field + "." + condition + "." + label] = choices[
                    :, t, u, j
                ].astype(float)
    rows["complete"] = assessed.all(axis=2).mean(axis=1)
    worst = 0.0
    if vectors:
        offsets = []
        cache = {}
        for x, c, h in zip(pred, codes, assessed, strict=True):
            key = (
                (x.tobytes(), c.tobytes(), h.tobytes()) if source == "donors" else None
            )
            if key is None or key not in cache:
                off, gap = all_outcomes(x, c, h)
                worst = max(worst, gap)
                if key is not None:
                    cache[key] = off
            else:
                off = cache[key]
            offsets.append(off)
        for t in (1e-9, 1e-7, 1e-5):
            rows["language.vector." + str(t)] = (np.asarray(offsets) <= t).astype(float)
    return rows, worst


def study_seed(study, seed, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    rows = {}
    worst = {}
    ref = None
    for source in ss.SOURCES:
        p, c, _, _, sites, h = ss.assemble(study, seed, source, with_assessment=True)
        sites = sites[:limit]
        if ref is None:
            ref = sites
        if not np.array_equal(ref, sites):
            raise ValueError("Misaligned sites")
        rows[source], worst[source] = analyze(
            p[:limit], c[:limit], h[:limit], seed, source
        )
    return fit.simplify(
        {
            "n": len(sites),
            "seed": seed,
            "max_residual": worst,
            "estimates": ss.compare(rows, sites),
        },
        10,
    )


def run(study):
    import cohort_stroke_completion as cc

    return {str(seed): study_seed(study, seed) for seed in (cc.SEED, 4753802)}
