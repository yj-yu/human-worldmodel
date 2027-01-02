# SPDX-License-Identifier: MIT
"""How much frequency slack do the infeasible shared pairs need?"""

from __future__ import annotations

import numpy as np
from scipy.optimize import linprog

import case_tolerance
import note_selection as ns
import shared_pairs as sp


def direct(bank, fields, floor):
    """Verify a minimum maximum absolute discrepancy using every valid pair."""
    i, j = bank.eligible(floor)
    if not len(i):
        raise ValueError("No pairs")
    deltas = ((fields[i] + fields[j]) / 2 - fields.mean(axis=0)).T
    r = len(i)
    d = np.vstack((deltas, -deltas))
    res = linprog(
        np.r_[np.zeros(r), 1.0],
        A_ub=np.column_stack((d, -np.ones(len(d)))),
        b_ub=np.zeros(len(d)),
        A_eq=np.r_[np.ones(r), 0.0][None, :],
        b_eq=[1.0],
        method="highs-ipm",
        options=sp.OPTIONS,
    )
    if not res.success or abs(res.x[:-1].sum() - 1) > 1e-7:
        raise ArithmeticError("Direct relaxation failed")
    gap = float(abs(deltas @ res.x[:-1]).max())
    if abs(gap - res.fun) > 1e-7:
        raise ArithmeticError("Direct objective mismatch")
    return gap


def solve(p, codes):
    bank = sp.Bank(p)
    h = ns.PROFILES[codes]
    i, j = np.triu_indices(ns.DIM, 1)
    fields = np.column_stack([h, h[:, i] * h[:, j]])
    loss = np.zeros((1, len(p)))
    answer = bank.optimize(loss, fields, floor=0.25)
    if answer.plan is not None:
        return 0.0, answer.error
    if answer.separation is None:
        raise ArithmeticError("No eligible pairs")
    delta = direct(bank, fields, 0.25)
    err = max(abs(delta - answer.separation), answer.error)
    if err > 1e-7:
        raise ArithmeticError("Direct verification disagrees")
    return delta, err


def study_seed(study, seed, *, limit=None):
    from tools.evidence import cohort_stroke_fit as fit

    p, _, codes, _ = case_tolerance.setup(study, seed)
    rows = []
    for j, (x, t) in enumerate(zip(p[:limit], codes[:limit], strict=True)):
        if j % 1000 == 0:
            print("Checking relaxation", seed, j, flush=True)
        rows.append(solve(x, t))
    slack, residual = np.asarray(rows).T
    positive = slack[slack > 1e-7]
    out = {
        "seed": seed,
        "banks": len(slack),
        "infeasible": len(positive),
        "max_residual": residual.max(),
        "coverage": {
            str(t): int((slack <= t + 1e-7).sum())
            for t in (0, 0.0001, 0.001, 0.005, 0.01)
        },
    }
    if positive.size:
        out["relaxation"] = {
            k: v
            for k, v in zip(
                ("min", "median", "max"),
                np.quantile(positive, [0, 0.5, 1]),
                strict=True,
            )
        }
    return fit.simplify(out, 12)


def run(study):
    import cohort_stroke_completion as cc

    return {str(seed): study_seed(study, seed) for seed in (cc.SEED, 4753802)}
