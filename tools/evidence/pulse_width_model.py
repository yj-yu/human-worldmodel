"""Fit a conditional Gaussian scale, holding the trajectory center fixed.

Use only the disjoint calibration participants for scale fitting. The extra
reading experiment is a separate use of the existing Gaussian curve.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import condition_model as m
else:
    import condition_model as m

RIDGE = 0.10
Z = 1.644853627
BOUND = 4.0
HORIZONS = (12, 24)
CHANNELS = ("glucose", "pulse")
SCALARS = ("change", "absolute_change", "max_step", "first_error")


def summary(prefix, first):
    """Prefix includes the pre-meal pair, then six five-minute pairs."""
    prefix = np.asarray(prefix, float)
    first = np.asarray(first, float)
    if (
        prefix.ndim != 3
        or prefix.shape[1:] != (7, 2)
        or first.shape != (len(prefix), 2)
    ):
        raise ValueError("Expected a pair at origin and six arrival bins")
    if (
        np.isinf(prefix).any()
        or not np.isfinite(prefix[:, [0, -1]]).all()
        or not np.isfinite(first).all()
    ):
        raise ValueError("Invalid arrival data")
    change = prefix[:, -1] - prefix[:, 0]
    diff = np.abs(np.diff(prefix, axis=1))
    steps = np.where(np.isnan(diff), 0, diff).max(1)
    raw = np.stack([change, np.abs(change), steps, prefix[:, -1] - first], axis=1)
    return (
        np.clip(raw / m.SCALE, -BOUND, BOUND).transpose(0, 2, 1).reshape(len(prefix), 8)
    )


def movement(logs, policy):
    if policy not in ("index", "recorded"):
        raise ValueError("Invalid diary")
    if policy == "index":
        return np.zeros((len(logs), 2))
    future = logs[:, 30:, 6:11].astype(float)
    f = np.minimum(1, future.sum(-1)) * logs[:, 30:, 14]
    if f.shape != (len(logs), 18) or not (np.isfinite(f) & (f >= 0) & (f <= 1)).all():
        raise ValueError("Invalid movement plan")
    return np.stack([f[:, : k - 6].mean(-1) for k in HORIZONS], axis=1)


def matrix(history, plan):
    """Columns 0-3 glucose, 4-7 pulse, 8 planned activity by target."""
    x = np.broadcast_to(history[:, None, :], (len(history), 2, 8))
    return np.concatenate([x, plan[:, :, None]], axis=2)


def columns(policy):
    result = {
        "constant": [],
        "pulse": list(range(4, 8)),
        "glucose": list(range(4)),
        "both": list(range(8)),
    }
    if policy == "recorded":
        result["plan"] = list(range(9))
    elif policy != "index":
        raise ValueError("Invalid diary")
    result.update(
        {
            "omit_" + name: [j for j in range(4, 8) if j != 4 + i]
            for i, name in enumerate(SCALARS)
        }
    )
    return result


def weights(ids):
    _, inv, n = np.unique(ids, return_inverse=True, return_counts=True)
    if len(n) < 2:
        raise ValueError("At least two training participants required")
    return 1 / (len(n) * n[inv])


def solve(x, relative, weight):
    """Profile out the intercept analytically. The Hessian of the remaining
    objective is twice a weighted covariance plus the ridge penalty.
    """
    if x.ndim != 2 or weight.shape != relative.shape or relative.shape != (len(x),):
        raise ValueError("Unmatched scale inputs")
    if not np.isclose(weight.sum(), 1, atol=1e-12, rtol=0) or not (weight > 0).all():
        raise ValueError("Invalid scale weights")
    if (
        not np.isfinite(x).all()
        or not np.isfinite(relative).all()
        or not (relative >= 0).all()
        or not relative.any()
    ):
        raise ValueError("Invalid scaled errors")
    beta = np.zeros(x.shape[1])
    y = weight * relative**2
    avg = weight @ x

    def evaluate(b):
        logs = -2 * (x @ b)
        shift = logs.max()
        m = y * np.exp(logs - shift)
        z = m.sum()
        if not np.isfinite(z) or z <= 0:
            raise ArithmeticError("Degenerate scale")
        intercept = (np.log(z) + shift) / 2
        return intercept + avg @ b + RIDGE * (b @ b), intercept, m / z

    for _ in range(80):
        loss, offset, p = evaluate(beta)
        center = p @ x
        gradient = avg - center + 2 * RIDGE * beta
        if np.max(np.abs(gradient), initial=0) < 1e-10:
            return np.r_[offset, beta]
        u = x - center
        hessian = 2 * (u.T @ (u * p[:, None]) + RIDGE * np.eye(len(beta)))
        direction = np.linalg.solve(hessian, gradient)
        rate = 1.0
        while (
            evaluate(beta - rate * direction)[0]
            > loss - 1e-4 * rate * (gradient @ direction) + 2e-15
        ):
            rate *= 0.5
            if rate < 1e-10:
                raise ArithmeticError("Scale search failed")
        beta -= rate * direction
    raise ArithmeticError("Scale fit did not converge")


@dataclass(frozen=True)
class Training:
    people: np.ndarray
    features: np.ndarray
    relative: np.ndarray

    def fit(self, cols):
        w = weights(self.people)
        return np.array(
            [
                [solve(x[:, cols], y[:, j], w) for j in range(2)]
                for x, y in zip(
                    self.features.transpose(1, 0, 2),
                    self.relative.transpose(1, 0, 2),
                    strict=True,
                )
            ]
        )

    def models(self, policy):
        return {key: self.fit(cols) for key, cols in columns(policy).items()}


def width(params, x, cols, half):
    log = params[None, :, :, 0] + np.einsum(
        "ihk,hjk->ihj", x[:, :, cols], params[:, :, 1:]
    )
    value = half * np.exp(log)
    if value.shape != half.shape or not (np.isfinite(value) & (value > 0)).all():
        raise ArithmeticError("Invalid predicted width")
    return value
