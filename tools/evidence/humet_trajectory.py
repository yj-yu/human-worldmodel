"""Fit measured-state and free-running losses on the same affine transition.

A training episode is anchored once. All later states in the new objective
are predictions. Only uncentered sums across a training set enter the loss.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import humet_model as m
else:
    import humet_model as m

STEPS = 4
COLUMNS = len(m.SCALE)
STATE = slice(1, 1 + COLUMNS)
DECAY = np.r_[1.0, np.zeros(COLUMNS), m.DECAY, np.repeat(m.HALF, COLUMNS)]
GAINS = DECAY[None, :] ** np.arange(STEPS)[:, None]
LIMIT = 400
TOL = 1e-5


@dataclass(frozen=True)
class Episodes:
    hourly: m.Sums
    xx: np.ndarray
    xy: np.ndarray
    yy: np.ndarray

    def weighted(self, counts):
        """Reduce the participant axis exactly once, after splitting."""
        counts = np.asarray(counts, dtype=float)
        if counts.ndim != 1 or not np.isfinite(counts).all():
            raise ValueError("Non-finite training weights or too many axes")
        return Episodes(
            self.hourly.weighted(counts),
            *(np.tensordot(counts, a, axes=1) for a in (self.xx, self.xy, self.yy)),
        )

    def problem(self, memory=True, penalty=1.0):
        if not np.isfinite(penalty) or penalty <= 0 or self.yy.shape != (STEPS,):
            raise ValueError("Need aggregated episodes and a positive penalty")
        k = m.DIM if memory else m.DIM - COLUMNS
        regularizer = np.full(k, float(penalty))
        regularizer[0] = 0.0
        gram = self.hourly.xx[:k, :k] + np.diag(regularizer)
        hourly = np.linalg.solve(gram, self.hourly.xy[:k])
        return Problem(
            hourly, regularizer, gram, self.xx[:, :k, :k], self.xy[:, :k], self.yy.sum()
        )


def collect(a, exclude=()):
    """Each episode contributes its onset design once per valid horizon."""
    xx = np.zeros((len(a), STEPS, m.DIM, m.DIM))
    xy = np.zeros((len(a), STEPS, m.DIM, COLUMNS))
    yy = np.zeros((len(a), STEPS))
    if not set(exclude).issubset(m.data.EPISODES):
        raise ValueError("Unknown exclusion")
    for name in m.data.EPISODES:
        if name in exclude:
            continue
        block, target = m.training(a, name)
        initial = block[:, 0, :, None]
        steps = target.shape[1]
        xx[:, :steps] += (initial @ initial.swapaxes(1, 2))[:, None]
        xy[:, :steps] += initial[:, None] * target[:, :, None]
        yy[:, :steps] += np.sum(target**2, axis=-1)
    if not np.isfinite(yy).all() or np.any(xx[:, 0, 0, 0] <= 0):
        raise ValueError("Missing episodes")
    return Episodes(m.statistics(a, exclude), xx, xy, yy)


def complete(weights):
    """Return the original 17-row model layout even for a memory-free fit."""
    return np.pad(weights, ((0, m.DIM - len(weights)), (0, 0)))


@dataclass(frozen=True)
class Problem:
    hourly: np.ndarray
    penalty: np.ndarray
    gram: np.ndarray
    xx: np.ndarray
    xy: np.ndarray
    yy: float

    def value_grad(self, weights):
        """Half the penalized trajectory SSE and its analytic gradient."""
        actions = GAINS[:, : len(weights), None]
        states = actions * weights
        for h in range(1, STEPS):
            states[h] += states[h - 1] @ weights[STATE]
        response = self.xx @ states
        residual = response - self.xy
        loss = self.yy + np.sum(states * (response - 2 * self.xy))
        gradient = weights * self.penalty[:, None]
        loss += np.sum(weights * gradient)
        for h in range(STEPS - 1, 0, -1):
            gradient[STATE] += states[h - 1].T @ residual[h]
            residual[h - 1] += residual[h] @ weights[STATE].T
        gradient += (residual * actions).sum(0)
        return loss * 0.5, gradient


@dataclass(frozen=True)
class Fit:
    weights: np.ndarray
    iterations: int
    start: float
    end: float
    slope: float

    @property
    def converged(self):
        return self.slope <= TOL


def fit(problem, limit=LIMIT):
    """BFGS with an Armijo search, initialized at the one-hour fit.

    The initial inverse is the inverse curvature of the hourly regression.
    The intercept in the first row isn't penalized in either objective.
    """
    w = problem.hourly.copy()
    initial = np.kron(np.linalg.inv(problem.gram), np.eye(COLUMNS))
    inverse = initial
    start, grad = problem.value_grad(w)
    g = grad.flatten()
    loss = start
    for step in range(limit + 1):
        norm = np.max(np.abs(g))
        if norm <= TOL or step == limit:
            break
        direction = -inverse @ g
        if g @ direction >= 0:
            inverse = initial
            direction = -inverse @ g
        slope = g @ direction
        for _ in range(42):
            candidate = w + direction.reshape(w.shape)
            candidate_loss, candidate_grad = problem.value_grad(candidate)
            if np.isfinite(candidate_loss) and candidate_loss <= loss + 1e-4 * slope:
                break
            direction *= 0.5
            slope *= 0.5
        else:
            break
        new_g = candidate_grad.flatten()
        diff = new_g - g
        dot = direction @ diff
        if dot > 1e-12:
            v = inverse @ diff
            inverse = (
                inverse
                + (1 + diff @ v / dot) / dot * np.outer(direction, direction)
                - (np.outer(v, direction) + np.outer(direction, v)) / dot
            )
        loss, w, g = candidate_loss, candidate, new_g
    if not np.isfinite(loss) or loss > start or not np.isfinite(w).all():
        raise ArithmeticError("Invalid trajectory fit")
    return Fit(complete(w), step, float(2 * start), float(2 * loss), float(norm))
