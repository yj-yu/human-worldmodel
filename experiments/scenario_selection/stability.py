# SPDX-License-Identifier: MIT
"""Selection rules on a finite set of statements. No clinical inputs required."""

from __future__ import annotations

import numpy as np


def checked(loss):
    a = np.asarray(loss, float)
    if (
        a.ndim != 2
        or a.shape[0] < 1
        or a.shape[1] < 1
        or not np.isfinite(a).all()
        or a.min() < 0
    ):
        raise ValueError("Expected a nonnegative loss matrix, one row per view")
    return a


def common_pair(loss):
    """Minimize the larger of two expected losses with at most two cases.

    It is enough to check all vertices and the intersections of segments
    with the diagonal in the two-dimensional loss plane. On a tie prefer
    the single case, then the first crossing in lexicographic order.
    """
    a = checked(loss)
    if a.shape[0] != 2:
        raise ValueError("Exactly two utility rows required")
    x, y = a
    d = x - y
    lo = np.flatnonzero(d < 0)
    hi = np.flatnonzero(d > 0)
    q = np.zeros(len(x))
    worst = a.max(axis=0)
    k = worst.argmin()
    q[k] = 1
    if lo.size and hi.size:
        right = d[lo, None] / (d[lo, None] - d[hi])
        z = x[lo, None] * (1 - right) + x[hi] * right
        i, j = np.unravel_index(z.argmin(), z.shape)
        if z[i, j] < worst[k]:
            q[k] = 0
            q[lo[i]] = 1 - right[i, j]
            q[hi[j]] = right[i, j]
    return q


def minimum_disagreement(cost, budget):
    """Sharp minimum chance that at least two views differ.

    Cost is the minimax expected regret of one shared case. The same
    nonnegative expected regret budget must hold in every view.
    """
    c, b = np.broadcast_arrays(np.asarray(cost, float), np.asarray(budget, float))
    if not (np.isfinite(c).all() and np.isfinite(b).all()) or min(c.min(), b.min()) < 0:
        raise ValueError("Expected finite nonnegative costs and budgets")
    ratio = np.divide(b, c, out=np.ones_like(c), where=(c > 0))
    return np.maximum(0, 1 - ratio)


def constrained(loss, mass, fields):
    """Minimax common law preserving any specified feature means.

    Rows of fields are cases. Solve on the supported cases only. The
    returned value has a dual lower bound even with a redundant equality.
    """
    from scipy.optimize import linprog

    a = checked(loss)
    m, n = a.shape
    h = np.asarray(fields, float)
    p = np.asarray(mass, float)
    if (
        p.shape != (n,)
        or (p <= 0).any()
        or not np.isclose(p.sum(), 1, atol=1e-12, rtol=0)
        or h.ndim != 2
        or h.shape[0] != n
        or not np.isfinite(h).all()
    ):
        raise ValueError("Supply positive masses and a feature row per supported case")
    g = np.column_stack([np.ones(n), h]).T
    b = g @ p
    u = np.column_stack([a, -np.ones(m)])
    eq = np.column_stack([g, np.zeros(len(b))])
    c = np.r_[np.zeros(n), 1.0]
    ans = linprog(
        c,
        A_ub=u,
        b_ub=np.zeros(m),
        A_eq=eq,
        b_eq=b,
        method="highs-ds",
        options={
            "primal_feasibility_tolerance": 1e-9,
            "dual_feasibility_tolerance": 1e-9,
        },
    )
    if not ans.success:
        raise ArithmeticError(ans.message)
    # Any convex combination of the objectives is a lower bound on
    # their maximum. Normalize dual multipliers, then reduce the free
    # constant in the lower affine envelope enough to cover roundoff.
    weights = np.maximum(-ans.ineqlin.marginals, 0)
    weights = weights / weights.sum() if weights.sum() else np.full(m, 1 / m)
    lam = ans.eqlin.marginals.copy()
    lam[0] -= max(0, float((lam @ g - weights @ a).max()))
    lower = max(0, float(lam @ b))
    q = np.maximum(0, ans.x[:n])
    q /= q.sum()
    cost = float((a @ q).max())
    resid = max(abs(cost - lower), float(abs(g @ q - b).max()))
    if not np.isfinite(resid) or resid > 1e-7:
        raise ArithmeticError("Inaccurate primal or dual solution")
    return q, cost, resid
