"""Post hoc error audit for the linear glucose tails, with primal and dual checks.

Apply simultaneous changes to all eight glucose readings. The two
forecasts are linear at their frozen coefficients. Optimize the actual
difference of absolute errors, preserving repeated uses of a reading.
"""

from __future__ import annotations

import argparse
import itertools
import json
from pathlib import Path
from statistics import mean

import numpy as np

from . import exposure_return_score as s
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")


def jacobians(params):
    """Map 8 readings into the 3 errors, in mg/dL per mg/dL."""
    b = np.eye(5)
    damping = s.fit.solve(b, **params).T
    direct = np.array([b[4] + t * (b[0] - b[4]) / 2 for t in s.fit.HOURS])
    return [np.column_stack((x, -np.eye(3))) for x in (damping, direct)]


def maximize(a, b, ja, jb, radius):
    """Maximize (||a+Ja*d||_1 - ||b+Jb*d||_1)/n over the reading box.

    Write the first norm as the maximum of 2^n signed sums. For
    each, bound the second norm with n auxiliary variables. A
    feasible shift witnesses the lower bound. Any q in [-1,1]^n
    gives a dual upper bound. Verify equality for every signed sum.
    """
    from scipy.optimize import linprog

    a, b = np.asarray(a), np.asarray(b)
    if (
        not np.isfinite(radius)
        or radius < 0
        or ja.shape != jb.shape
        or ja.shape not in ((3, 8), (2, 5))
        or a.shape != b.shape
        or a.shape != (ja.shape[0],)
    ):
        raise ValueError("Expected a nonnegative radius and paired 3x8 or 2x5 maps")
    n, width = ja.shape
    mat = np.block([[jb, -np.eye(n)], [-jb, -np.eye(n)]])
    rhs = np.r_[-b, b]
    candidates = []
    for direction in itertools.product((-1.0, 1.0), repeat=n):
        v = np.asarray(direction)
        sol = linprog(
            np.r_[-v @ ja, np.ones(n)],
            mat,
            rhs,
            bounds=[(-radius, radius)] * width + [(None, None)] * n,
            method="highs",
        )
        if not sol.success:
            raise ArithmeticError(sol.message)
        d = np.clip(sol.x[:width], -radius, radius)
        m = sol.ineqlin.marginals
        q = np.clip(m[n:] - m[:n], -1.0, 1.0)
        primal = v @ (a + ja @ d) - np.sum(abs(b + jb @ d))
        dual = v @ a - q @ b + radius * np.sum(abs(v @ ja - q @ jb))
        if abs(primal - dual) > 1e-7:
            raise ArithmeticError("Signed branch lacks an optimality certificate")
        candidates.append((primal, d))
    value, witness = max(candidates, key=lambda z: z[0])
    actual = np.sum(abs(a + ja @ witness)) - np.sum(abs(b + jb @ witness))
    if abs(value - actual) > 1e-7:
        raise ArithmeticError("Check signed envelope")
    return float(value / n), witness


def stress(case, ja, jb, scale):
    a = case["errors"][s.KEY]
    b = case["errors"]["straight"]
    radius = case["margin"] * scale
    hi, d1 = maximize(a, b, ja, jb, radius)
    neg, d0 = maximize(b, a, jb, ja, radius)
    return {"gap": [-neg, hi], "witness": [d0, d1], "radius": radius}


def aggregate(rows):
    """Disjoint group sets within each objective admit all witnesses together."""
    studies = s.partition(rows)

    def interval(ids):
        return [mean(rows[k]["gap"][j] for k in ids) for j in (0, 1)]

    by = {k: interval(ids) for k, ids in studies.items()}
    pooled = [mean(v[j] for v in by.values()) for j in (0, 1)]
    return {"studies": by, "pooled": pooled}


def evaluate():
    bank = s.archive()
    base = s.evaluate()
    params = bank["development"]["joint"][s.KEY]["params"]
    ja, jb = jacobians(params)
    result = {"sha256": s.SHA, "primary": ja, "straight": jb}
    for groups in s.fit.Y.values():
        for k in groups:
            y = base["observed"][k]
            for method, j in zip((s.KEY, "straight"), (ja, jb), strict=True):
                if max(abs(j @ y - base["level"]["cases"][k]["errors"][method])) > 2e-7:
                    raise ArithmeticError("Archive and error maps disagree")
    for kind in s.GROUPS:
        cases = base[kind]["cases"]
        arms = [k for z in cases.values() for k in z["arms"]]
        if len(set(arms)) != len(arms):
            raise ValueError("Require disjoint arms within endpoint")

        def analyze(scales, cases=cases):
            rows = {
                k: stress(z, ja, jb, scales[z["study"]]) | {"study": z["study"]}
                for k, z in cases.items()
            }
            return {"cases": rows, **aggregate(rows)}

        common = {k: 1.0 for k in s.fit.Y}
        whole = analyze(common)
        result[kind] = {
            **whole,
            "half": analyze({k: 0.5 for k in common})["pooled"],
            "wide_dundee": analyze(common | {"dundee": 2.0})["pooled"],
            "pooled_without_dundee": [
                mean(v[i] for k, v in whole["studies"].items() if k != "dundee")
                for i in (0, 1)
            ],
        }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    path = parser.parse_args().out
    value = simplify(evaluate())
    path.write_text(json.dumps(value, allow_nan=False, indent=2) + "\n")
    for k in s.GROUPS:
        print(k, simplify({n: v for n, v in value[k].items() if n != "cases"}, 4))
