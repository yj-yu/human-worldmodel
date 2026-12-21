"""Time offsets in a common history response, measured against published IV curves.

Each evaluation retains one constant shift per graph. A simplex problem
relaxes directed distances by their common barycentric upper bounds.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from itertools import permutations

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import bmat, csr_matrix

if __package__:
    from . import renal_history_lp as lp
else:
    import renal_history_lp as lp


def shifted(obs, offsets):
    """Use both window endpoints and every translated plasma knot."""
    shifts = np.array(offsets, dtype=float)
    if (
        shifts.shape != (5,)
        or not np.isfinite(shifts).all()
        or min(shifts) < 0
        or max(shifts) > 5
    ):
        raise ValueError("Five nonnegative offsets up to five minutes")
    if not np.array_equal(obs.ages, np.arange(61)):
        raise ValueError("Need continuous nominal interpolation at integer lags")
    x = np.subtract.outer(obs.ages, np.unique(shifts)).reshape(-1)
    ages = np.unique(np.r_[0.0, x[x > 0], 60.0])
    a = ages[None, :] + shifts[obs.panel - 1, None]
    j = np.minimum(59, np.floor(a).astype(int))
    u = np.minimum(1.0, a - j)
    i = np.arange(len(obs.panel))[:, None]

    def at(v):
        return v[i, j] + u * (v[i, j + 1] - v[i, j])

    return replace(obs, ages=ages, lo=at(obs.lo), hi=at(obs.hi))


def ordered_vertices(order, scale):
    """Five corners after fixing the smallest shift to zero."""
    if sorted(order) != list(range(5)):
        raise ValueError("Panel order")
    pose = np.zeros((5, 5))
    for i, index in enumerate(reversed(order[1:]), 1):
        pose[i] = pose[i - 1]
        pose[i, index] = scale
    return pose


def simplices(h):
    """Subminute offsets with one clock at zero, sorted within each region."""
    if h not in (0.25, 0.5, 1):
        raise ValueError("Unspecified alignment range")
    for order in permutations(range(5)):
        yield ordered_vertices(order, h)


@dataclass(frozen=True)
class Relaxation:
    lower: float
    weights: np.ndarray
    q: np.ndarray
    multipliers: np.ndarray


class Solver:
    def __init__(self, obs):
        self.obs = obs
        self.n = len(obs.panel)
        self.system = lp.constraints(obs, 60)
        self.mask = ~np.eye(self.n, dtype=bool)
        self.numerical = 0.0
        self.calls = 0
        self.cache = {}
        self.fitted = {}

    def combine(self, peak, distance):
        rhs = self.system.b.copy()
        rhs[: self.n] = peak
        rhs[3 * self.n :] = distance[self.mask]
        return rhs

    def vector(self, offset):
        key = tuple(offset)
        if key not in self.cache:
            self.cache[key] = self.combine(*shifted(self.obs, key).directed(60))
        return self.cache[key]

    def solve(self, right):
        """One vector is an ordinary LP. Several allow a convex mixture.

        Extra variables are weights for columns 1...k. The first gets the
        remainder. Check a lower bound valid over the entire simplex by
        maximizing the dual pairing against all right-hand sides.
        """
        self.calls += 1
        system = self.system
        n = len(system.cost)
        first = right[0]
        k = len(right) - 1
        A = system.a
        b = first
        cost = system.cost
        if k:
            delta = first[:, None] - np.column_stack(right[1:])
            A = bmat(
                [[A, csr_matrix(delta)], [None, csr_matrix(np.ones((1, k)))]],
                format="csr",
            )
            b = np.r_[b, 1.0]
            cost = np.r_[cost, np.zeros(k)]
        result = linprog(
            cost,
            A_ub=A,
            b_ub=b,
            method="highs",
            options={
                "primal_feasibility_tolerance": 1e-9,
                "dual_feasibility_tolerance": 1e-9,
            },
        )
        if not result.success:
            raise ArithmeticError(result.message)
        mul = np.maximum(0.0, -result.ineqlin.marginals[: len(first)])
        weights = np.r_[1.0 - result.x[n:].sum(), result.x[n:]]
        if weights.min() < -1e-8:
            raise ArithmeticError("Barycentric weights")
        weights = np.maximum(0.0, weights)
        weights /= weights.sum()
        residual = system.cost + system.a.T @ mul
        # With nonnegative offsets each peak is no higher than its
        # unshifted value. The same bounded box contains an optimum.
        lower = float(
            np.minimum(0, residual) @ system.upper - max(mul @ r for r in right)
        )
        error = max(abs(result.fun - lower), np.max(A @ result.x - b), -result.x.min())
        self.numerical = max(self.numerical, float(error))
        if error > 1e-7:
            raise ArithmeticError("Error in continuous clock bounds")
        return Relaxation(lower, weights, result.x[: self.n], mul)

    def at(self, offset):
        """Return a realizable nominal fit, verifying the original constraints."""
        if not np.array_equal(self.obs.lo, self.obs.hi):
            raise ValueError("A relaxed envelope does not imply a realizable fit")
        off = tuple(np.round(np.clip(offset, 0.0, 5.0), 10))
        if off in self.fitted:
            return self.fitted[off]
        outcome = self.solve([self.vector(off)])
        s = shifted(self.obs, off)
        q = outcome.q
        peak, d = s.directed(60)
        z = lp.slack(s, q)
        rate = float(z @ s.weight)
        if (
            min(q) < -1e-8
            or max(q - peak) > 1e-8
            or np.max(q[:, None] - q[None, :] - d) > 1e-8
        ):
            raise ArithmeticError("Pointwise shift")
        if not np.allclose(q, s.extension(q, 60), atol=1e-8, rtol=0):
            raise ArithmeticError("Constructive extension")
        if abs(rate - outcome.lower) > 1e-7:
            raise ArithmeticError("Rate reconstruction")
        self.fitted[off] = (rate, off, q)
        return self.fitted[off]

    def simplex(self, vertices):
        return self.solve([self.vector(point) for point in vertices])
