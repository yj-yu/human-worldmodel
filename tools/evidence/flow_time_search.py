"""Optional numerical search for bivariate duration envelopes.

Recreates the search, without writing the certificates or prescribing a
particular optimizer's final basis. The exact check is in flow_time.py.
"""

from fractions import Fraction as F

import numpy as np
from scipy.optimize import linprog, minimize_scalar

if __package__:
    from . import flow_time as model
else:
    import flow_time as model

MV, MQ, SV, SQ = map(float, (model.MV, model.MQ, model.SV, model.SQ))


def contacts(dual, sign, limits):
    """Try quadratic minima in X, then refine sampled minima in Y."""
    x0, x1, y0, y1 = limits
    intercept, b, c, d, e, f = dual

    def vertex(y):
        x = (sign * SV / (MQ + SQ * y) - b - e * y) / (2 * d)
        return np.clip(x, x0, x1)

    def gap(y, fixed):
        x = vertex(y) if fixed is None else fixed
        return sign * (MV + SV * x) / (MQ + SQ * y) - (
            intercept + b * x + c * y + d * x * x + e * x * y + f * y * y
        )

    mesh = np.linspace(y0, y1, 5001)
    # When d >= 0 the difference is concave in X; its minimum is at an endpoint.
    for fixed in (x0, x1, None) if d < 0 else (x0, x1):
        v = gap(mesh, fixed)
        candidates = mesh[np.r_[True, (v[1:-1] < v[:-2]) & (v[1:-1] < v[2:]), True]]
        for y in candidates:
            if y0 < y < y1:
                bounds = (max(y0, y - 0.002), min(y1, y + 0.002))
                r = minimize_scalar(
                    gap,
                    args=(fixed,),
                    bounds=bounds,
                    method="bounded",
                    options={"xatol": 1e-15},
                )
                y = r.x
            x = vertex(y) if fixed is None else fixed
            if gap(y, x) < -3e-9:
                yield x, y


def search(wide, sign):
    """LP on a grid, adding columns at possible violations. Check off-grid."""
    lo, hi, q0, q1 = map(float, model.box(wide))
    limits = ((lo - MV) / SV, (hi - MV) / SV, (q0 - MQ) / SQ, (q1 - MQ) / SQ)
    x, y = np.meshgrid(np.linspace(*limits[:2], 91), np.linspace(*limits[2:], 137))
    x, y = x.ravel(), y.ravel()
    target = np.array(model.target(), float)
    for _ in range(40):
        objective = sign * (MV + SV * x) / (MQ + SQ * y)
        matrix = np.array([np.ones_like(x), x, y, x * x, x * y, y * y])
        opt = linprog(
            objective,
            A_eq=matrix,
            b_eq=target,
            bounds=(0, None),
            method="highs-ds",
            options={
                "primal_feasibility_tolerance": 1e-9,
                "dual_feasibility_tolerance": 1e-9,
            },
        )
        if not opt.success:
            raise ValueError(opt.message)
        extra = list(contacts(opt.eqlin.marginals, sign, limits))
        if not extra:
            break
        dx, dy = zip(*extra)
        x = np.r_[x, dx]
        y = np.r_[y, dy]
    else:
        raise ValueError("Column limit")
    dual = sign * opt.eqlin.marginals
    dual[0] -= sign * 1e-7
    # No success claim follows from a sampled minimum. Pass rounded decimal
    # coefficients into an independent all-points rational verifier.
    candidate = tuple(F(f"{s:.11f}") for s in dual)
    proof = model.certify(candidate, sign, wide)
    bound = model.dot(candidate, model.target())
    print(
        "rounding" if wide else "printed",
        "lower" if sign > 0 else "upper",
        float(bound),
        proof,
    )
    print("P", *[f"{s:.11f}" for s in dual])
    if not wide:
        for i in np.flatnonzero(opt.x > 1e-10):
            print(
                f"  V={MV + SV * x[i]:.11f} Q={MQ + SQ * y[i]:.11f} mass={opt.x[i]:.11f}"
            )
    return bound


if __name__ == "__main__":
    for widened in (False, True):
        for direction in (1, -1):
            search(widened, direction)
