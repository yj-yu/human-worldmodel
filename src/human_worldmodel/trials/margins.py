"""Entropy balancing and sensitivity to unknown patient associations.

One row per candidate, one column per *centered* population constraint.
Given a balanced population w, extreme() solves a finite convex problem.
It maximizes an expected score subject to the same equalities and D(q||w)
at most the given radius. The returned dual bound checks the solution.
These are sensitivity ranges conditional on a support and a prior.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray


def _vector(x, n):
    a = np.asarray(x)
    if a.shape != (n,) or a.dtype.kind not in "fiu" or not np.isfinite(a).all():
        raise ValueError("Expected one finite number per candidate")
    return a.astype(float, copy=False)


def _softmax(v):
    offset = v.max()
    a = np.exp(v - offset)
    total = a.sum()
    return a / total, float(offset + np.log(total))


def _solve(x, log_base, initial=None):
    """Minimize the dual log partition with backtracking Newton steps."""
    beta = np.zeros(x.shape[1]) if initial is None else initial.copy()
    for _ in range(65):
        w, value = _softmax(log_base + x @ beta)
        d = w @ x
        if np.linalg.norm(d) < 3e-11:
            if np.any(w <= 0):
                raise ValueError("Vanishing weights at a support boundary")
            return w, value, beta
        cov = (x.T * w) @ x - np.outer(d, d)
        try:
            step = np.linalg.solve(cov, d)
        except np.linalg.LinAlgError as error:
            raise ValueError("Insufficient support for constraints") from error
        slope = d @ step
        if not np.isfinite(slope) or slope <= 0:
            break
        for j in range(32):
            size = 0.5**j
            trial = beta - size * step
            prob, test = _softmax(log_base + x @ trial)
            if test <= value - 1e-4 * size * slope or (
                test <= value + 1e-13 and np.linalg.norm(prob @ x) < np.linalg.norm(d)
            ):
                beta = trial
                break
        else:
            break
    raise ValueError("Target may be outside the interior of candidate support")


@dataclass(frozen=True, repr=False)
class Extreme:
    weights: NDArray[np.float64]
    mean: float
    divergence: float
    dual: float


@dataclass(frozen=True, repr=False)
class Balance:
    basis: NDArray[np.float64]
    weights: NDArray[np.float64]

    def extreme(self, score, radius):
        """Upper envelope. Supply a negated score to obtain the lower one.

        The equality constraints absorb any affine component of the score.
        Work in units of the remaining spread for numerical stability.
        """
        if (
            isinstance(radius, (bool, np.bool_))
            or not isinstance(radius, (int, float, np.floating, np.integer))
            or not math.isfinite(radius)
            or radius < 0
        ):
            raise ValueError("Expected a nonnegative finite KL radius")
        x, w = self.basis, self.weights
        y = _vector(score, len(w))
        center = float(w @ y)
        r = y - center
        gram = (x.T * w) @ x
        z = r - x @ np.linalg.solve(gram, x.T @ (w * r))
        scale = math.sqrt(w @ (z * z))
        if radius == 0 or np.max(np.abs(z)) < 1e-11:
            return Extreme(w.copy(), center, 0.0, center)
        if scale < 1e-12:
            raise ValueError("Insufficient numerical support in objective")
        z = z / scale
        logs = np.log(w)
        low, high = 0.0, math.inf
        beta = None
        a = math.sqrt(2 * radius)
        for _ in range(40):
            q, log_z, beta = _solve(x, logs + a * z, beta)
            mu = q @ z
            kl = float(q @ (np.log(q) - logs))
            if abs(kl - radius) < max(5e-12, radius * 1e-9):
                dual = float(center + scale * (log_z + radius) / a)
                value = float(q @ y)
                if abs(dual - value) > 2e-8 * max(1.0, abs(value)):
                    raise ValueError("Unclosed dual gap")
                return Extreme(q, value, kl, dual)
            if kl < radius:
                low = a
            else:
                high = a
            # d KL/da is a times the variance left after projecting z
            # on the moment constraints under the current tilted law.
            c = x.T @ (q * (z - mu))
            residual = z - mu - x @ np.linalg.solve((x.T * q) @ x, c)
            slope = a * (q @ (residual * residual))
            step = a + (radius - kl) / slope if slope > 1e-13 else math.inf
            if not low < step < high or step > 2 * a:
                step = (low + high) / 2 if np.isfinite(high) else 2 * a
            a = step
        raise ValueError("No interior optimizer for this KL radius")


def fit(centered, *, prior=None):
    """Minimum KL reweighting to satisfy all independent constraints.

    Pass the differences between the feature columns and target means.
    A prior must be strictly positive on the chosen finite support.
    """
    a = np.asarray(centered)
    if (
        a.ndim != 2
        or a.shape[0] <= a.shape[1]
        or a.shape[1] < 1
        or a.dtype.kind not in "fiu"
        or not np.isfinite(a).all()
    ):
        raise ValueError("Expected finite moment matrix with more rows than columns")
    if np.any(a.min(axis=0) >= 0) or np.any(a.max(axis=0) <= 0):
        raise ValueError("Targets outside strict support")
    n = len(a)
    base = np.ones(n) if prior is None else _vector(prior, n)
    if np.any(base <= 0):
        raise ValueError("Positive prior required")
    log_base = np.log(base)
    log_base -= _softmax(log_base)[1]
    v = a / a.std(axis=0)
    if np.linalg.cond(np.atleast_2d(np.cov(v, rowvar=False))) > 1e12:
        raise ValueError("Collinear constraints")
    basis = np.ascontiguousarray(np.linalg.qr(v, mode="reduced")[0]) * math.sqrt(n)
    w, _, _ = _solve(basis, log_base)
    if np.max(np.abs(w @ v)) > 1e-8:
        raise ValueError("Unstable balance")
    basis.setflags(write=False)
    w.setflags(write=False)
    return Balance(basis, w)
