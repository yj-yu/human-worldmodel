# SPDX-License-Identifier: MIT
"""Combine a fixed set of forecasts. Estimate all weights on feedback stays only."""

from dataclasses import dataclass

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import eye, hstack, vstack

from models import BASES, project

ARMS = {
    "learned": BASES,
    "matched": (*BASES, "midpoint", "midpoint_boost"),
    "hybrid": (*BASES, "rule", "rule_boost"),
}


def simplex(predictions, y):
    """Minimize sum |P w - y| with w on a simplex. Check primal and dual."""
    n, k = predictions.shape
    if (
        not n
        or not k
        or y.shape != (n,)
        or not np.isfinite(predictions).all()
        or not np.isfinite(y).all()
    ):
        raise ValueError("Invalid regression inputs")
    # Center at the observation to keep both bounds at zero.
    matrix = predictions - y[:, None]
    eye_n = eye(n, format="csr")
    constraints = vstack([hstack([matrix, -eye_n]), hstack([-matrix, -eye_n])])
    equality = np.r_[np.ones(k), np.zeros(n)][None, :]
    result = linprog(
        np.r_[np.zeros(k), np.ones(n)],
        A_ub=constraints,
        b_ub=np.zeros(2 * n),
        A_eq=equality,
        b_eq=[1.0],
        bounds=(0, None),
        method="highs-ds",
        options={
            "dual_feasibility_tolerance": 1e-8,
            "primal_feasibility_tolerance": 1e-8,
        },
    )
    if not result.success:
        raise ArithmeticError(result.message)
    w = result.x[:k]
    if w.min() < -1e-7 or abs(w.sum() - 1) > 1e-7:
        raise ArithmeticError("Invalid weights")
    w = np.maximum(0.0, w)
    w /= w.sum()
    primal = np.abs(matrix @ w).sum()
    dual = result.eqlin.marginals[0]
    best = np.abs(matrix).sum(0).min()
    tol = 1e-7 * max(1.0, primal, n)
    if (
        abs(primal - result.fun) > tol
        or abs(primal - dual) > tol
        or primal > best + tol
    ):
        raise ArithmeticError("Uncertified solution")
    return w


@dataclass(frozen=True)
class Mixture:
    names: tuple
    weights: np.ndarray

    @classmethod
    def fit(cls, names, predictions, y, s):
        keep = np.isfinite(predictions["last"]) & np.isfinite(y)
        weights = []
        for j, m in enumerate(keep.T):
            x = np.column_stack([predictions[name][m, j] for name in names])
            weights.append(simplex(x / s[j], y[m, j] / s[j]))
        return cls(names, np.array(weights))

    def predict(self, predictions):
        p = np.stack([predictions[name] for name in self.names], axis=2)
        return project((p * self.weights[None, :, :]).sum(2), predictions["last"])


def fit(predictions, y, s):
    return {key: Mixture.fit(names, predictions, y, s) for key, names in ARMS.items()}


def apply(mixtures, predictions):
    return {
        **predictions,
        **{key: model.predict(predictions) for key, model in mixtures.items()},
    }
