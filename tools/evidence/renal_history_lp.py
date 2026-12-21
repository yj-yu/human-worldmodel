"""Weighted absolute-error minimum under a shared monotone response.

Keep the primal response and a sparse dual for the principal bounds.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import bmat, coo_matrix, diags, eye


@dataclass(frozen=True)
class Program:
    a: object
    b: np.ndarray
    cost: np.ndarray
    upper: np.ndarray
    peak: np.ndarray
    distance: np.ndarray


def constraints(data, duration, gain=1.0, individual=False):
    if gain is not None and (gain < 1 or not np.isfinite(gain)):
        raise ValueError("Gain")
    peak, d = data.directed(duration, individual)
    n = len(peak)
    if gain is None:
        dist = np.where(d == 0, 0.0, np.inf)
    else:
        dist = d * gain
    i, j = np.nonzero(np.isfinite(dist) & ~np.eye(n, dtype=bool))
    r = np.arange(len(i))
    pairs = coo_matrix(
        (np.r_[np.ones(len(i)), -np.ones(len(i))], (np.r_[r, r], np.r_[i, j])),
        shape=(len(i), n),
    )
    ident = eye(n)
    # A rows for peak, over-estimation, under-estimation, then pairs in
    # row-major order. A prediction may use the most favorable scale per row.
    a = bmat(
        [
            [ident, None],
            [diags(data.c_low), -ident],
            [-diags(data.c_high), -ident],
            [pairs, None],
        ],
        format="csr",
    )
    b = np.r_[peak, data.rate_high, -data.rate_low, dist[i, j]]
    cost = np.r_[np.zeros(n), data.weight]
    upper = np.r_[peak, np.maximum(data.rate_high, peak * data.c_high)]
    return Program(a, b, cost, upper, peak, dist)


def slack(data, q):
    return np.maximum(
        0, np.maximum(data.c_low * q - data.rate_high, data.rate_low - data.c_high * q)
    )


def check(data, duration, certificate, gain=1.0, individual=False):
    """Certify a feasible reconstruction and a dual lower bound.

    A nonnegative multiplier lambda gives a lower bound on the minimum
    over the enclosing box even when rounded dual coordinates are inexact.
    """
    p = constraints(data, duration, gain, individual)
    dual = np.zeros(len(p.b))
    for k, v in certificate["dual"]:
        if (
            not isinstance(k, int)
            or not 0 <= k < len(dual)
            or dual[k]
            or not np.isfinite(v)
            or v <= 0
        ):
            raise ValueError("Sparse multiplier")
        dual[k] = v
    residual = p.cost + p.a.T @ dual
    lb = -p.b @ dual + np.minimum(residual, 0.0) @ p.upper
    q = np.array(certificate["q"], float)
    if q.shape != data.minute.shape or not np.all(np.isfinite(q)):
        raise ValueError("Shape")
    y = np.r_[q, slack(data, q)]
    if np.max(p.a @ y - p.b) > 1e-9 or y.min() < -1e-9:
        raise ArithmeticError("Infeasible response")
    if np.array_equal(data.lo, data.hi):
        extended = data.extension(q, duration, gain, individual)
        if not np.allclose(q, extended, atol=1e-9, rtol=0):
            raise ArithmeticError("Extension")
    ub = p.cost @ y
    if abs(lb - ub) > 1e-8:
        raise ArithmeticError("Dual gap")
    return float(lb), float(ub)


def solve(data, duration, gain=1.0, individual=False):
    p = constraints(data, duration, gain, individual)
    res = linprog(
        p.cost,
        A_ub=p.a,
        b_ub=p.b,
        method="highs",
        options={
            "primal_feasibility_tolerance": 1e-9,
            "dual_feasibility_tolerance": 1e-9,
        },
    )
    if not res.success:
        raise ArithmeticError(res.message)
    n = len(p.peak)
    dual = np.round(-res.ineqlin.marginals, 14)
    cert = {
        "q": np.round(res.x[:n], 13).tolist(),
        "dual": [[int(k), float(dual[k])] for k in np.flatnonzero(dual)],
    }
    lb, ub = check(data, duration, cert, gain, individual)
    if not lb - 1e-8 < res.fun < ub + 1e-8:
        raise ArithmeticError("Objective")
    return float(res.fun), cert


def witness(data, duration=60):
    """Largest same-minute pair forcing a joint error under unit gain."""
    _, d = data.directed(duration)
    keep = (data.minute[:, None] == data.minute[None, :]) & (
        data.panel[:, None] != data.panel[None, :]
    )
    a = data.rate_low / data.c_high
    b = data.rate_high / data.c_low
    gap = a[:, None] - b[None, :] - d
    minimum = np.maximum(0, gap) * np.minimum(data.c_high[:, None], data.c_low[None, :])
    if not keep.any() or minimum[keep].max() <= 0:
        return None
    i, j = np.unravel_index(np.argmax(np.where(keep, minimum, -1.0)), d.shape)
    ok = data.ages <= duration
    age = data.ages[ok][np.argmax(data.hi[i, ok] - data.lo[j, ok])]
    return {
        "from": int(data.panel[i]),
        "to": int(data.panel[j]),
        "minute": int(data.minute[i]),
        "lhs_min": float(a[i]),
        "rhs_max": float(b[j]),
        "distance": float(d[i, j]),
        "lag": int(age) if d[i, j] > 0 else None,
        "min_joint_error": float(minimum[i, j]),
    }
