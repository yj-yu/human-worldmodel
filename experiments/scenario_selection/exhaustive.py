# SPDX-License-Identifier: MIT
"""Audit the introductory example by enumerating all distinct straddling pairs."""

import numpy as np


def independent(risk, fields):
    # Form each pair ab initio in each bank. No distance-order shortcut.
    p = np.asarray(risk, float)
    mask = np.stack(list(fields.values()), axis=2).astype(bool)
    n, b = p.shape
    summaries = np.zeros((n, mask.shape[-1], 2))
    checked = 0
    err = 0.0
    for t, row in enumerate(p):
        mu = row.mean()
        low, high = np.flatnonzero(row < mu), np.flatnonzero(row > mu)
        checked += len(low) * len(high)
        if not len(low) * len(high):
            continue
        a, b = row[low, None], row[high]
        prob = (b - mu) / (b - a)
        recon = prob * a + (1 - prob) * b
        err = max(err, float(abs(recon - mu).max()))
        share = np.minimum(prob, 1 - prob)
        for j, values in enumerate(mask[t].T):
            pos = values[low, None] & values[high]
            neg = ~values[low, None] & ~values[high]
            summaries[t, j, 0] = np.max(share, where=pos, initial=0)
            summaries[t, j, 1] = np.max(share, where=neg, initial=0)
    return summaries, checked, err


def audit_pair(risk, fields, saved):
    import reversal

    brute, count, err = independent(risk, fields)
    if err > 1e-13:
        raise ArithmeticError("Incorrect forecast")
    residual = 0.0
    for j, (name, h) in enumerate(fields.items()):
        optimized = reversal.balance_limits(risk, h)
        residual = max(residual, float(abs(brute[:, j] - optimized).max()))
        for tag, cut in (("strict", 0), ("quarter", 0.25), ("close", 0.45)):
            b = brute[:, j].min(axis=1)
            ok = b >= cut if cut else b > 0
            if ok.sum() != saved["counts"][name + "." + tag]:
                raise ArithmeticError(name + " count mismatch")
            print(name, tag, int(ok.sum()), end=" | ")
            if cut and not np.array_equal(ok, optimized.min(axis=1) >= cut):
                raise ArithmeticError("Rows do not match")
        print()
    if residual > 1e-12:
        raise ArithmeticError("Disagreement")
    print(
        "Enumerated",
        count,
        "max risk mismatch",
        err,
        "weight difference",
        residual,
        flush=True,
    )


def check(study, csv, saved):
    import cohort_stroke_completion as cc
    import exposure
    import support

    for key, seed in (("stroke", cc.SEED), ("stroke_secondary", 4753802)):
        p, _, flags, _ = exposure.stroke_inputs(study, seed)
        cols = ["impaired", "arm+leg", "language", "visible"]
        audit_pair(p, {k: flags[k] for k in cols}, saved[key])
    lock, x, _, banks = support.prepare(csv)
    if support.pretty(lock) != support.FILE.read_text():
        raise ValueError("Forecast mismatch")
    risk, _, index = banks["age_sex"]
    group = x["dzgroup"][index]
    for key, p in risk.items():
        print(key)
        audit_pair(
            p,
            {k: group == k for k in ("CHF", "ARF/MOSF w/Sepsis")},
            saved["support"][key],
        )
