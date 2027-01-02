# SPDX-License-Identifier: MIT
"""A dose-conserving extension of the experimental response model.

Construct a schedule from a *forecast* and then replay it from the drink.
The forward integrator does not accept a target concentration or a rate.
The holding pool and two linear gains are effective numerical states.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linprog
from scipy.special import expit

import flow_fit as ff

N = len(ff.model.DRINK)
TIME = np.arange(N + 1)
EXTENT = TIME / N
TOTAL = 76 * 1.88 / 1000
MAX_FRACTION = expit(np.log(4.0) + 4.0)
DELIVERY = MAX_FRACTION * ff.model.BASIS[0]
CUMULATIVE = np.cumsum(DELIVERY)


@dataclass(frozen=True)
class Schedule:
    capacity: float
    removal: np.ndarray
    feedback: np.ndarray
    releases: np.ndarray

    def run(self):
        if (
            not 0.5 * TOTAL - 1e-9 <= self.capacity <= 2 * TOTAL + 1e-9
            or any(
                x.shape != (N + 1,) or np.any(~np.isfinite(x))
                for x in (self.releases, self.feedback, self.removal)
            )
            or (self.releases < 0).any()
            or (self.releases > 1).any()
            or min(self.removal.min(), self.feedback.min()) <= 0
        ):
            raise ValueError("Infeasible response controls")
        # Independent replay. Intake enters the first stage after transfers.
        g = np.zeros(N + 2)
        z = np.zeros_like(g)
        r = np.zeros(N + 1)
        holding = np.zeros(N + 2)
        unassigned = np.zeros_like(holding)
        pools = np.zeros((N + 2, 4))
        intake = np.r_[ff.model.DRINK, 0.0]
        for t in range(N + 1):
            moved = (4 / 25) * pools[t]
            pools[t + 1] = pools[t] - moved
            pools[t + 1, 0] += intake[t]
            pools[t + 1, 1:] += moved[:-1]
            available = holding[t] + MAX_FRACTION * moved[-1]
            r[t] = available * self.releases[t]
            holding[t + 1] = available - r[t]
            unassigned[t + 1] = unassigned[t] + (1 - MAX_FRACTION) * moved[-1]
            g[t + 1] = (
                (1 - self.removal[t]) * g[t]
                - self.feedback[t] * z[t]
                + r[t] / self.capacity
            )
            z[t + 1] = 0.96 * z[t] + 0.04 * g[t]
        balance = (
            np.cumsum(intake - r) - pools[1:].sum(1) - unassigned[1:] - holding[1:]
        )
        error = np.max(abs(balance))
        if (
            min(r.min(), holding.min(), pools.min(), unassigned.min()) < 0
            or not np.isfinite(g).all()
            or error > 1e-7
        ):
            raise ArithmeticError("Forward dose or state failure")
        return r, g, error


def release_schedule(r):
    """A rate vector is attainable precisely when every prefix has enough dose."""
    if np.shape(r) != (N + 1,) or not np.isfinite(r).all():
        raise ValueError("Invalid scheduled rate vector")
    holding = 0.0
    control = np.zeros(N + 1)
    for t, input_rate in enumerate(DELIVERY):
        available = holding + input_rate
        if r[t] < -1e-7 or r[t] > available + 1e-7:
            raise ValueError("Premature or negative dose release")
        if available > 0:
            control[t] = min(1.0, max(0.0, r[t] / available))
        holding = available - available * control[t]
    return control


def absolute_program(matrix, right, objective):
    """Solve a small LP with nonnegative variables. Check a dual certificate."""
    ans = linprog(
        objective,
        A_ub=matrix,
        b_ub=right,
        bounds=(0, None),
        method="highs-ds",
        options={
            "primal_feasibility_tolerance": 1e-9,
            "dual_feasibility_tolerance": 1e-9,
        },
    )
    if not ans.success:
        raise ArithmeticError("Response projection failed")
    x, dual = ans.x, ans.ineqlin.marginals
    checks = np.array(
        [
            max(0.0, np.max(matrix @ x - right), np.max(-x)),
            max(0.0, np.max(dual), np.max(matrix.T @ dual - objective)),
            abs(objective @ x - right @ dual),
        ]
    )
    if np.max(checks) > 1e-7 or not np.isfinite(checks).all():
        raise ArithmeticError("Infeasible projection certificate")
    return x, checks


def refine_variation(mat, rhs, sol, count, limit=1e-8):
    """Tie break within the optimum tolerance using variation in the gains.

    Variable order is capacity, two sets of gain knots, rate deviations.
    For each adjacent pair bound the magnitude of the difference by a
    new nonnegative variable. Preserve the first-stage objective.
    """
    p = 1 + 2 * count
    first = np.r_[np.zeros(p), np.ones(len(sol) - p)]
    delta = np.diff(np.eye(count), axis=0)
    diff = np.pad(np.kron(np.eye(2), delta), ((0, 0), (1, len(sol) - p)))
    q = len(diff)
    mat2 = np.block(
        [
            [mat, np.zeros((len(mat), q))],
            [first[None], np.zeros((1, q))],
            [diff, -np.eye(q)],
            [-diff, -np.eye(q)],
        ]
    )
    rhs2 = np.r_[rhs, first @ sol + limit, np.zeros(2 * q)]
    x, checks = absolute_program(mat2, rhs2, np.r_[np.zeros(len(sol)), np.ones(q)])
    trimmed = x[: len(sol)]
    if (
        first @ (trimmed - sol) > limit + 1e-8
        or abs(abs(diff @ trimmed).sum() - x[len(sol) :].sum()) > 1e-7
    ):
        raise ArithmeticError("Variation or first-stage optimum changed")
    return trimmed, checks


@dataclass(frozen=True)
class Envelope:
    """Linear rate response at all 121 samples (including the closing interval).

    Variables are effective capacity and the capacity times each endpoint
    gain, in fixed reference units. At constant gains only one endpoint is
    needed. A positive convex weight on coefficients preserves every bound.
    """

    response: np.ndarray
    glucose: np.ndarray
    matrix: np.ndarray
    rhs: np.ndarray
    limits: np.ndarray
    reference: np.ndarray
    mix: np.ndarray

    def parameters(self, x):
        a = TOTAL * x[0]
        b, d = x[1:].reshape(2, -1)
        k = 0.03 * (self.mix @ b) / x[0]
        h = 0.018 * (self.mix @ d) / x[0]
        for gain, (low, high) in zip((k, h), self.limits, strict=True):
            if np.min(gain) < low - 1e-8 or np.max(gain) > high + 1e-8:
                raise ArithmeticError("Gain outside response limits")
        return Schedule(a, k, h, release_schedule(self.response @ x))

    def project(self, estimate):
        r, stats = self.reconstruct(estimate)
        return r[ff.TIMES], stats

    def reconstruct(self, estimate):
        """Input is the estimated rate vector on the twelve study times."""
        if estimate.shape != ff.TIMES.shape or not np.isfinite(estimate).all():
            raise ValueError("Expected twelve estimated rates")
        n = len(estimate)
        p = len(self.reference)
        sampled = self.response[ff.TIMES]
        mat = np.block(
            [
                [self.matrix, np.zeros((len(self.matrix), n))],
                [sampled, -np.eye(n)],
                [-sampled, -np.eye(n)],
            ]
        )
        rhs = np.r_[self.rhs, estimate, -estimate]
        sol, stats = absolute_program(mat, rhs, np.r_[np.zeros(p), np.ones(n)])
        if self.mix.shape[1] > 2:
            sol, second = refine_variation(mat, rhs, sol, self.mix.shape[1])
            stats = np.maximum(stats, second)
        schedule = self.parameters(sol[:p])
        r, g, conservation = schedule.run()
        concentration = np.max(abs(g - self.glucose))
        rate = np.max(abs(r - self.response @ sol[:p]))
        objective = abs(abs(r[ff.TIMES] - estimate).mean() - sol[p:].mean())
        check = np.r_[conservation, concentration, rate, objective, stats]
        if concentration > 1e-6 or max(rate, objective) > 1e-7:
            raise ArithmeticError("Forward and inverse responses disagree")
        return r, check


def envelope(f, history, *, changing=True, sampled=False):
    """The training fit and history are the sole inputs to this feasible set."""
    g = f.nominal["glucose"][history]
    rate = f.nominal["rate"][history]
    coefs = f.theta[:-2].reshape(4, 3)[2:]
    inputs = ff.DESIGN[history]
    initial = np.array([0.03, 0.018])
    k, h = initial * np.exp(coefs @ inputs)
    fixed = coefs[:, 1:] @ inputs[1:]
    limits = initial[:, None] * np.exp(fixed[:, None] + np.array([-1.0, 1.0]))
    a = TOTAL * np.exp(f.theta[-1])
    z = np.zeros_like(g)
    for t in range(N):
        z[t + 1] = 0.96 * z[t] + 0.04 * g[t]
    after = np.r_[g, (1 - k) * g[-1] - h * z[-1] + rate[-1] / a]
    mix = np.column_stack((1 - EXTENT, EXTENT)) if changing else np.ones((N + 1, 1))
    if sampled:
        if not changing:
            raise ValueError("A static gain has no interior knots")
        knots = np.r_[0, ff.TIMES]
        mix = np.array([np.interp(TIME, knots, q) for q in np.eye(len(knots))]).T
    p = mix.shape[1]
    response = TOTAL * np.column_stack(
        (np.diff(after), 0.03 * g[:, None] * mix, 0.018 * z[:, None] * mix)
    )
    reference = (a / TOTAL) * np.r_[1.0, np.repeat([k / 0.03, h / 0.018], p)]
    # x0 in [1/2,2]. Bounds on endpoint gains multiply the unknown capacity.
    eye = np.eye(1 + 2 * p)
    cfg = np.repeat(limits / initial[:, None], p, axis=0)
    matrix = np.vstack(
        [
            eye[0],
            -eye[0],
            eye[1:] - cfg[:, 1:] * eye[0],
            -eye[1:] + cfg[:, :1] * eye[0],
            -response,
            np.cumsum(response, axis=0),
        ]
    )
    rhs = np.r_[2.0, -0.5, np.zeros(4 * p), np.zeros(N + 1), CUMULATIVE]
    if np.max(abs(response @ reference - rate)) > 1e-10:
        raise ArithmeticError("Incorrect population embedding")
    for factor in (f.bounds.low, 1.0, f.bounds.high):
        if np.max(matrix @ (factor * reference) - rhs) > 1e-8:
            raise ArithmeticError("Original feasible scale excluded")
    return Envelope(response, after, matrix, rhs, limits, reference, mix)
