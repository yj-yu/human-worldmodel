# SPDX-License-Identifier: MIT
"""What can move under bounded changes of weights?

The optimized quantity is the simultaneous increase in the mean of each
score when all masses can change by up to 100% and the specified moments
are fixed. Multiply by rho for any smaller symmetric weight allowance.
"""

from __future__ import annotations

import numpy as np
from scipy.optimize import linprog

from forecast_bounds import OPTIONS, design


def _direction(a, g, shift, method):
    """Compute a direction in coordinates x=b+shift."""
    n, d = g.shape
    box = (shift - 1.0, shift + 1.0)
    target = shift * g.sum(axis=0)
    if len(a) == 1:
        result = linprog(
            -a[0], A_eq=g.T, b_eq=target, bounds=box, method=method, options=OPTIONS
        )
        if not result.success:
            raise ArithmeticError(result.message)
        mix = np.ones(1)
        b = result.x - shift
        objective = -result.fun - shift * a.sum()
    else:
        # Floor for the unnormalized improvement of every score.
        result = linprog(
            np.r_[np.zeros(n), -1.0],
            A_ub=np.column_stack((-a, np.ones(len(a)))),
            b_ub=-shift * a.sum(axis=1),
            A_eq=np.column_stack((g.T, np.zeros(d))),
            b_eq=target,
            bounds=[box] * n + [(None, None)],
            method=method,
            options=OPTIONS,
        )
        if not result.success:
            raise ArithmeticError(result.message)
        mix = np.maximum(-result.ineqlin.marginals, 0.0)
        if mix.sum() == 0:
            raise ArithmeticError("No supporting utility")
        mix /= mix.sum()
        b = result.x[:n] - shift
        objective = -result.fun
    b = np.clip(b, -1.0, 1.0)
    value = float((a @ b).min() / n)
    upper = abs(mix @ a + g @ result.eqlin.marginals).mean()
    err = max(
        abs(value - upper), abs(value - objective / n), abs(g.T @ b).max() / n, -value
    )
    if not np.isfinite(err) or err > 1e-7:
        raise ArithmeticError("Invalid absolute-loss bound")
    return value, b, err


def extreme(gain, g, *, log=None):
    """Find a direction and verify it by least absolute deviations.

    Rows of gain are utilities to increase. Columns of g include a constant.
    Uses unnormalized directions in [-1,1], divided by K when computing
    changes of means. A mixed score's absolute residual supplies an upper
    bound for any candidate direction, even with redundant moment columns.
    """
    a = np.asarray(gain, float)
    n, d = g.shape
    if (
        a.ndim != 2
        or a.shape[1] != n
        or not n
        or not len(a)
        or not np.isfinite(a).all()
        or d < 1
        or not np.all(g[:, 0] == 1)
    ):
        raise ValueError("Invalid gains or missing constant column")
    # b=0 is always feasible. An inconclusive simplex status cannot
    # establish infeasibility. Use an equivalent shifted formulation or
    # an interior point solve. Every result must pass the same checks.
    issues = []
    for shift, method in (
        (0, "highs-ds"),
        (1, "highs-ds"),
        (0, "highs-ipm"),
        (1, "highs-ipm"),
    ):
        try:
            result = _direction(a, g, shift, method)
        except ArithmeticError as err:
            issues.append(str(err))
        else:
            if log is not None:
                label = method + "." + str(shift)
                log[label] = log.get(label, 0) + 1
            return result
    raise ArithmeticError(issues)


def radius(gain, fields=None):
    """Return unit radius, maximizing perturbation, and largest residual."""
    a = np.asarray(gain, float)
    if a.ndim != 2 or not a.size:
        raise ValueError("Supply one row per utility")
    n = a.shape[1]
    g = np.ones((n, 1)) if fields is None else design(fields)
    if len(g) != n:
        raise ValueError("Moment and utility lengths differ")
    value, b, err = extreme(a, g)
    if fields is not None:
        err = max(err, float(abs(b @ np.asarray(fields, float)).max() / n))
        if err > 1e-7:
            raise ArithmeticError("Moment error")
    return value, b, err


def solve(p, h, regrets, *, log=None):
    """For one bank compare nested sets of moment restrictions."""
    import note_selection as ns

    n = len(p)
    scalar = p[:, :3].sum(axis=1, keepdims=True)
    j, k = np.triu_indices(h.shape[1], 1)
    joint = np.column_stack((h, h[:, j] * h[:, k]))
    data = {
        "none": np.ones((n, 1)),
        "scalar": scalar,
        "vector": p,
        "first": h,
        "second": joint,
    }
    g = {key: design(v) for key, v in data.items()}
    row = {}
    worst = 0.0

    def solve_for(a, key):
        nonlocal worst
        value, direction, err = extreme(a, g[key], log=log)
        worst = max(worst, err, abs(direction @ data[key]).max() / n)
        if worst > 1e-7:
            raise ArithmeticError("Moment drift")
        return value

    for label, v in zip(ns.FIELDS, h.T, strict=True):
        # At rho=1/2 the full width is exactly the unit radius.
        row[label + ".none"] = smaller = min(v.mean(), 1 - v.mean())
        for key in ("scalar", "vector"):
            width = solve_for(v[None, :], key)
            if width > smaller + 1e-7:
                raise ArithmeticError("Unexpected wider interval")
            row[label + "." + key] = smaller = width
        row[label + ".difference"] = row[label + ".scalar"] - row[label + ".vector"]
    for model, r in regrets.items():
        means = r.mean(axis=1)
        active = means > 0
        if not np.allclose(means[active], 1.0, rtol=0, atol=1e-8):
            raise ValueError("Use normalized regret with uniform baseline one")
        row[model + ".active"] = float(active.sum())
        keys = ("none", "vector", "first", "second")
        for key in keys:
            value = solve_for(-r[active], key) if active.any() else 0.0
            row[model + "." + key] = value
        base = row[model + ".none"]
        if (
            base > 1 + 1e-7
            or any(row[model + "." + k] > base + 1e-7 for k in keys)
            or row[model + ".second"] > row[model + ".first"] + 1e-7
        ):
            raise ArithmeticError("Invalid nested radii")
        row[model + ".drop"] = row[model + ".first"] - row[model + ".second"]
    return row, worst


def experiment(study, folder, seed, limit=None):
    from itertools import islice

    from tools.evidence import cohort_stroke_fit as fit

    import case_tolerance as ct
    import cohort_stroke_completion as cc
    import note_selection as ns
    from forecast_bounds import configurations

    p, h, sites = map(np.stack, zip(*islice(configurations(study, seed), limit)))
    codes = h.astype(int) @ ns.BITS
    mass = ns.distribution(codes)
    vectors = {}
    losses = {}
    for model in ("e5", "full", "mini"):
        forms, vectors[model] = ns.matrices(model, folder)
        losses[model] = ct.losses(mass, codes, forms)
    worst = 0.0
    rows = []
    log = {}
    for i, (forecasts, flags) in enumerate(zip(p, h, strict=True)):
        if i % 250 == 0:
            print("Checking bounded weights", seed, i, log, flush=True)
        row, err = solve(
            forecasts, flags, {m: x[:, i] for m, x in losses.items()}, log=log
        )
        rows.append(row)
        worst = max(err, worst)
    stats = cc.intervals({k: np.array([r[k] for r in rows]) for k in rows[0]}, sites)
    return fit.simplify(
        {
            "seed": seed,
            "n": len(rows),
            "vectors": vectors,
            "estimates": stats,
            "checked_by": log,
            "max_residual": worst,
        },
        12,
    )


def run(study, folder):
    import cohort_stroke_completion as cc

    return {str(seed): experiment(study, folder, seed) for seed in (cc.SEED, 4753802)}
