# SPDX-License-Identifier: MIT
"""Can two opposite displays both explain the same forecast?"""

from __future__ import annotations

import numpy as np


def balance_limits(risk, positive):
    """Best possible smaller weight for pairs with and without one finding.

    Require distinct strict sides of the bank mean. Return zero if no
    eligible pair exists. Minimize the larger/smaller distance ratio by
    sorting distances. It suffices to check adjacent eligible cases with
    different signs. An intervening eligible case shares a sign with
    one endpoint, so at least one shorter subinterval is also a straddle.
    """
    p = np.asarray(risk, float)
    h = np.asarray(positive)
    if (
        p.ndim != 2
        or not p.size
        or p.shape != h.shape
        or not np.isin(h, (0, 1)).all()
        or not ((p >= 0) & (p <= 1)).all()
    ):
        raise ValueError(
            "Expected matching arrays of probabilities and binary findings"
        )
    d = p - p.mean(axis=1, keepdims=True)
    order = np.argsort(abs(d), kind="stable")
    return sorted_limits(
        np.take_along_axis(d, order, axis=1), np.take_along_axis(h, order, axis=1)
    )


def sorted_limits(d, h):
    idx = np.arange(d.shape[1])
    sides = []
    for value in (1, 0):
        valid = (h == value) & (d != 0)
        last = np.maximum.accumulate(np.where(valid, idx, -1), axis=1)
        left = np.roll(last, 1, axis=1)
        left[:, 0] = -1
        prev = np.take_along_axis(d, left, axis=1)
        crosses = valid & (left >= 0) & ((prev > 0) != (d > 0))
        weight = np.divide(
            abs(prev), abs(prev) + abs(d), out=np.zeros_like(d), where=crosses
        )
        sides.append(weight.max(axis=1))
    return np.column_stack(sides)


def audit(risk, fields, site=None):
    import cohort_stroke_completion as cc
    import score

    p = np.asarray(risk, float)
    d = p - p.mean(axis=1, keepdims=True)
    order = np.argsort(abs(d), kind="stable")
    sorted_d = np.take_along_axis(d, order, axis=1)
    if not ((p >= 0) & (p <= 1)).all():
        raise ValueError("Invalid risk")
    metrics = {}
    counts = {}
    for name, bit in fields.items():
        if bit.shape != p.shape or not np.isin(bit, (0, 1)).all():
            raise ValueError("Invalid findings")
        limits = sorted_limits(sorted_d, np.take_along_axis(bit, order, axis=1))
        metrics[name + ".balance"] = limits.min(axis=1)
        for tag, t in (("strict", 0), ("quarter", 0.25), ("close", 0.45)):
            feasible = limits >= t if t > 0 else limits > 0
            both = feasible.all(axis=1)
            stage = name + "." + tag
            counts[stage] = int(both.sum())
            metrics[stage] = both.astype(float)
            for j, polarity in enumerate(("present", "absent")):
                metrics[stage + "." + polarity] = feasible[:, j].astype(float)
    intervals = score.boot(metrics) if site is None else cc.intervals(metrics, site)
    return {"n": len(p), "counts": counts, "estimates": intervals}


def run(study, csv):
    from tools.evidence import cohort_stroke_fit as fit

    import cohort_stroke_completion as cc
    import exposure
    import support

    lock, x, _, banks = support.prepare(csv)
    if support.pretty(lock) != support.FILE.read_text():
        raise ValueError("Forecast lock mismatch")
    risk, mask, index = banks["age_sex"]
    if not mask.all() or x["test"][index].any():
        raise ValueError("Unexpected bank")
    group = x["dzgroup"][index]
    fields = {str(label): group == label for label in np.unique(group)}
    data = {"support": {key: audit(row, fields) for key, row in risk.items()}}
    for key, seed in (("stroke", cc.SEED), ("stroke_secondary", 4753802)):
        p, sites, flags, _ = exposure.stroke_inputs(study, seed)
        data[key] = audit(p, flags, sites)
    return fit.simplify(data, 10)
