# SPDX-License-Identifier: MIT
"""Reproduce sharp profile distribution costs in three candidate sources."""

from __future__ import annotations

import numpy as np

import note_selection as ns
import profile_law as law
import shared_pairs as sp
import source_study as ss

RESOLUTIONS = ("bits", "status", "index")
FLOORS = {"positive": 0.0, "quarter": 0.25, "close": 0.45}


def compare(bank, codes, assessment):
    # Distinguish assessed negatives from unavailable observations.
    detailed = codes + ns.N * (assessment.astype(int) @ ns.BITS)
    labels = (
        np.unique(codes, return_inverse=True)[1],
        np.unique(detailed, return_inverse=True)[1],
        np.arange(bank.n),
    )
    out = {}
    worst = 0.0
    # Add constraints in increasing order, both on the pair and on
    # the set of joint frequencies to be compared.
    previous = np.zeros(len(labels))
    for name, floor in FLOORS.items():
        edges = bank.eligible(floor)
        if not len(edges[0]):
            out[name] = None
            previous.fill(2.0)
            continue
        row = {}
        lower = 0.0
        for j, (res, key) in enumerate(zip(RESOLUTIONS, labels, strict=True)):
            result = law._project(bank, edges, key, floor)
            worst = max(worst, result.residual)
            tv = result.tv
            if tv < max(lower, previous[j]):
                raise ArithmeticError("Incompatible nesting")
            previous[j] = lower = tv
            row.update(
                {
                    res + ".tv": tv,
                    res + ".exact": float(tv == 0),
                    res + ".isolated": result.isolated,
                    res + ".unmatched": result.unmatched,
                }
            )
        out[name] = row
    return out, worst


def evaluate(p, codes, h, sites, seed, source):
    import cohort_stroke_completion as cc

    data = {k: [] for k in FLOORS}
    cache = {}
    worst = 0.0
    for i, (x, t, s) in enumerate(zip(p, codes, h, strict=True)):
        if i % 500 == 0:
            print("Testing entire law", seed, source, i, flush=True)
        key = (x.tobytes(), t.tobytes(), s.tobytes()) if source == "donors" else None
        if key is None or key not in cache:
            values, err = compare(sp.Bank(x), t, s)
            worst = max(worst, err)
            if key is not None:
                cache[key] = values
        else:
            values = cache[key]
        for k, bucket in data.items():
            if values[k] is not None:
                bucket.append((i, values[k]))
    reports = {}
    for name, records in data.items():
        z = {"n": len(records), "empty": len(sites) - len(records)}
        if records:
            ix = np.array([i for i, _ in records])
            y = {k: np.array([v[k] for _, v in records]) for k in records[0][1]}
            z["exact"] = {res: int(y[res + ".exact"].sum()) for res in RESOLUTIONS}
            z["maximum"] = {res: y[res + ".tv"].max() for res in RESOLUTIONS}
            z["estimates"] = cc.intervals(y, sites[ix])
        reports[name] = z
    return {"n": len(sites), "max_residual": worst, "floors": reports}


def study_seed(study, seed, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    out = {}
    for source in ss.SOURCES:
        pred, c, _, _, sites, h = ss.assemble(study, seed, source, with_assessment=True)
        p = pred[:, :, :3].sum(axis=2)
        out[source] = evaluate(
            p[:limit], c[:limit], h[:limit], sites[:limit], seed, source
        )
    return fit.simplify({"seed": seed, "sources": out}, 12)


def run(study):
    import cohort_stroke_completion as cc

    return {str(s): study_seed(study, s) for s in (cc.SEED, 4753802)}
