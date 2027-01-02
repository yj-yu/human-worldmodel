# SPDX-License-Identifier: MIT
"""Exact-forecast displays with a specified law of equally counted positions.

The numerical weights explain the forecast. They do not define which
positions are counted for the finding and sentence constraints here.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linprog

OPTIONS = {"primal_feasibility_tolerance": 1e-9, "dual_feasibility_tolerance": 1e-9}


@dataclass(frozen=True)
class Plan:
    left: np.ndarray
    right: np.ndarray
    left_weight: np.ndarray
    probability: np.ndarray
    n: int

    def positions(self):
        """Unweighted slot probabilities on original candidate indices."""
        return (
            np.bincount(self.left, self.probability, minlength=self.n)
            + np.bincount(self.right, self.probability, minlength=self.n)
        ) / 2

    def influence(self):
        """Index probabilities when each slot receives its printed weight."""
        return np.bincount(
            self.left, self.probability * self.left_weight, minlength=self.n
        ) + np.bincount(
            self.right, self.probability * (1 - self.left_weight), minlength=self.n
        )


@dataclass(frozen=True)
class Answer:
    plan: Plan | None
    cost: float | None
    error: float
    separation: float | None = None


def minimum_weight(near, far):
    return np.minimum(near, far) / (near + far)


class Bank:
    """Admissible pairs for one mean. Sort both sides by distance once."""

    def __init__(self, p):
        p = np.asarray(p, float)
        if p.ndim != 1 or not len(p) or not ((p >= 0) & (p <= 1)).all():
            raise ValueError("Supply a vector of probabilities")
        self.p = p
        self.mean = p.mean()
        d = p - self.mean
        if p.min() == p.max():
            self.mean = p[0]
            d = p - self.mean
        low = np.flatnonzero(d < 0)
        high = np.flatnonzero(d > 0)
        center = np.flatnonzero(d == 0)
        self.k = len(low)
        self.end = len(low) + len(high)
        self.n = len(p)
        self.order = np.r_[
            low[np.argsort(-d[low], kind="stable")],
            high[np.argsort(d[high], kind="stable")],
            center,
        ]
        self.distance = abs(d[self.order])
        # For each side use cumulative slot masses. Any central case
        # is a singleton, parametrized by its own slot mass.
        self.following = np.r_[np.arange(1, self.k), np.arange(self.k + 1, self.end)]
        self.neutral = np.arange(self.end, len(p))

    def cumulative_coeff(self, a):
        """Rewrite a @ q in variables that are cumulative on each side."""
        b = a[:, self.order].astype(float)
        b[:, self.following - 1] -= b[:, self.following]
        return b

    def constraints(self, floor):
        if not np.isfinite(floor) or not 0 <= floor <= 0.5:
            raise ValueError(
                "Each numerical weight must have a lower bound in [0, 1/2]"
            )
        k, e, n = self.k, self.end, self.n
        pieces = []
        if len(self.following):
            rows = np.zeros((len(self.following), n))
            r = np.arange(len(rows))
            rows[r, self.following - 1] = 1
            rows[r, self.following] = -1
            pieces.append(rows)
        if floor > 0:
            # Each side's prefix at t can use only mass on the other
            # side with distance at most (1-floor)t/floor. It suffices
            # to require this after the last occurrence of each distance.
            for x, y, a, b in ((0, k, k, e), (k, e, 0, k)):
                if x == y:
                    continue
                d = self.distance
                final = x + np.flatnonzero(np.r_[d[x + 1 : y] != d[x : y - 1], True])
                other = np.searchsorted(
                    d[a:b] * floor, (1 - floor) * d[final], side="right"
                )
                active = other < b - a
                ix, at = final[active], other[active]
                if not len(ix):
                    continue
                r = np.arange(len(ix))
                rows = np.zeros((len(ix), n))
                rows[r, ix] = 1
                ok = at > 0
                rows[r[ok], a + at[ok] - 1] = -1
                pieces.append(rows)
        return np.vstack(pieces) if pieces else np.zeros((0, n))

    def eligible(self, floor):
        """For an independent bound on the original pair problem."""
        low = self.distance[: self.k]
        high = self.distance[self.k : self.end]
        if floor:
            a, b = low[:, None], high
            ok = np.minimum(a, b) * (1 - floor) >= np.maximum(a, b) * floor
            i, j = np.nonzero(ok)
            left, right = self.order[i], self.order[self.k + j]
        else:
            left = np.repeat(self.order[: self.k], len(high))
            right = np.tile(self.order[self.k : self.end], len(low))
        center = self.order[self.neutral]
        return np.r_[left, center], np.r_[right, center]

    def construct(self, x, floor):
        """Couple the two quantile functions, splitting atoms as needed."""
        k, e = self.k, self.end
        x = np.maximum(x, 0.0)
        edges = np.union1d(np.r_[0, x[:k]], x[k:e])
        widths = np.diff(edges)
        mid = edges[:-1] + widths / 2
        left = np.searchsorted(np.maximum.accumulate(x[:k]), mid)
        right = k + np.searchsorted(np.maximum.accumulate(x[k:e]), mid)
        valid = (widths > 1e-12) & (left < k) & (right < e)
        i, j = left[valid], right[valid]
        a, b = self.distance[i], self.distance[j]
        allowed = minimum_weight(a, b) >= floor - 1e-13
        weights = b / (a + b)
        center = self.neutral[x[self.neutral] > 1e-12]
        prob = np.r_[2 * widths[valid][allowed], x[center]]
        if not len(prob) or abs(prob.sum() - 1) > 1e-7:
            raise ArithmeticError("Slot masses could not be paired")
        plan = Plan(
            self.order[np.r_[i[allowed], center]],
            self.order[np.r_[j[allowed], center]],
            np.r_[weights[allowed], np.full(len(center), 0.5)],
            prob / prob.sum(),
            self.n,
        )
        w = plan.left_weight
        if (
            abs(w * self.p[plan.left] + (1 - w) * self.p[plan.right] - self.mean).max()
            > 5e-14
            or np.minimum(w, 1 - w).min() < floor - 1e-12
        ):
            raise ArithmeticError("Invalid numerical weights")
        return plan

    def optimize(self, loss, features=None, *, floor=0):
        """Minimize worst expected per-position regret, with moment checks.

        Features are rows (one per candidate). Require their expected
        position means to equal the original means. Numerical weights
        are otherwise unrestricted apart from being positive, respecting
        floor and matching the bank mean in every display.
        """
        r = np.asarray(loss, float)
        n = self.n
        h = np.empty((n, 0)) if features is None else np.asarray(features, float)
        if (
            r.ndim != 2
            or r.shape[1] != n
            or not len(r)
            or r.min() < 0
            or not np.isfinite(r).all()
            or h.ndim != 2
            or h.shape[0] != n
            or not np.isfinite(h).all()
        ):
            raise ValueError(
                "Expected one loss column and one feature row per candidate"
            )
        ub = self.constraints(floor) if floor else np.empty((0, n))
        i, j = self.eligible(floor)
        if not len(i):
            return Answer(None, None, 0.0)
        target = h.mean(axis=0)
        A = np.vstack((np.ones(n), np.sign(self.p - self.mean), h.T))
        if floor:
            A = self.cumulative_coeff(A)
        B = np.r_[1.0, 0.0, target]
        u = np.vstack((self.cumulative_coeff(r) if floor else r, ub))
        extra = np.r_[-np.ones(len(r)), np.zeros(len(ub))]
        obj = np.r_[np.zeros(n), 1.0]
        result = linprog(
            obj,
            A_ub=np.column_stack([u, extra]),
            b_ub=np.zeros(len(u)),
            A_eq=np.column_stack([A, np.zeros(len(A))]),
            b_eq=B,
            method="highs-ds",
            options=OPTIONS,
        )
        if result.status == 2 and h.shape[1]:
            # Certify by a separating hyperplane, evaluated independently
            # on every admissible pair in the original problem.
            m = h.shape[1]
            slack = np.vstack((A[2:], -A[2:], ub))
            col = np.r_[-np.ones(2 * m), np.zeros(len(ub))]
            relaxed = linprog(
                obj,
                A_ub=np.column_stack([slack, col]),
                b_ub=np.r_[target, -target, np.zeros(len(ub))],
                A_eq=np.column_stack([A[:2], np.zeros(2)]),
                b_eq=B[:2],
                method="highs-ds",
                options=OPTIONS,
            )
            if not relaxed.success:
                raise ArithmeticError(relaxed.message)
            multipliers = -relaxed.ineqlin.marginals
            normal = multipliers[:m] - multipliers[m : 2 * m]
            normal /= max(1.0, abs(normal).sum())
            value = (h - target) @ normal
            distance = float((value[i] + value[j]).min() / 2)
            error = abs(distance - relaxed.fun)
            if distance < 1e-8 or error > 1e-7:
                raise ArithmeticError("Unverified infeasibility")
            return Answer(None, None, error, distance)
        if not result.success:
            raise ArithmeticError(result.message)
        x = result.x[:-1]
        if not floor:
            x = x[self.order]
            x[: self.k] = x[: self.k].cumsum()
            x[self.k : self.end] = x[self.k : self.end].cumsum()
        plan = self.construct(x, floor)
        q = plan.positions()
        cost = float((r @ q).max())
        weights = np.maximum(-result.ineqlin.marginals[: len(r)], 0.0)
        weights = (
            weights / weights.sum() if weights.sum() else np.full(len(r), 1 / len(r))
        )
        # Any mixture of language regrets lower bounds their maximum.
        # Subtract a linear combination of centered findings with zero
        # expectation, then take the cheapest eligible pair.
        exact = weights @ r - (h - target) @ result.eqlin.marginals[2:]
        lower = float((exact[i] + exact[j]).min() / 2)
        error = max(
            abs(cost - lower),
            abs(cost - result.fun),
            float(np.max(abs(q @ h - target), initial=0.0)),
        )
        if not np.isfinite(error) or error > 1e-7:
            raise ArithmeticError(f"Primal or dual mismatch {error}")
        return Answer(plan, cost, error)
