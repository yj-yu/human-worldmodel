"""One-example lower bounds for matching several *separate* finding rates.

An outcome-free linear program is solved per row. The returned dual bound
applies to every randomized rule meeting the specified moment constraints.
"""

from __future__ import annotations

import numpy as np


def moment_bounds(probabilities, features):
    """Return primal and dual objectives and maximum constraint errors.

    probabilities[k] is the underlying probability for a candidate.
    features[k, j] is one bounded feature per candidate, e.g. an indicator.
    Each requested mean must equal the uniform-bank mean for this row.
    """
    from scipy.optimize import linprog

    p = np.asarray(probabilities, float)
    h = np.asarray(features, float)
    if (
        p.ndim != 1
        or not p.size
        or not np.all((p >= 0) & (p <= 1))
        or h.ndim != 2
        or len(h) != len(p)
        or not np.isfinite(h).all()
    ):
        raise ValueError("Supply K probabilities and a finite K by d feature array")
    a = np.column_stack((np.ones(len(p)), h)).T
    b = a.mean(axis=1)
    costs = (p - p.mean()) ** 2
    fit = linprog(
        costs,
        A_eq=a,
        b_eq=b,
        bounds=(0, None),
        method="highs-ds",
        options={
            "dual_feasibility_tolerance": 1e-10,
            "primal_feasibility_tolerance": 1e-10,
        },
    )
    if not fit.success:
        raise ArithmeticError(fit.message)
    w = fit.x
    res = max(0.0, float(-w.min()), float(abs(a @ w - b).max()))
    # Any coefficient vector gives a lower bound. Subtract the largest
    # constraint violation from the intercept, then round down for arithmetic.
    lam = fit.eqlin.marginals
    margin = max(0.0, float((lam @ a - costs).max()))
    guard = (
        64 * np.finfo(float).eps * (1 + np.abs(lam) @ np.max(abs(a), axis=1)) * len(lam)
    )
    lower = max(0.0, float(lam @ b - margin - guard))
    upper = float(w @ costs)
    if res > 1e-8 or not -1e-10 <= upper - lower <= 1e-8:
        raise ArithmeticError("Inspect primal or dual accuracy")
    return {"lower": lower, "objective": upper, "residual": res}
