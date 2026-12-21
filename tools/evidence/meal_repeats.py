"""Learn how much of an earlier meal response to retain across repeats.

The input is an unordered panel of complete events. Label 1 is the
reference side in the primary task. Replicate number is never a date.
See MEAL_REPEATS_PROTOCOL.md for the pre-specified losses and controls.
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations

import numpy as np

if __package__:
    from .meal_repeats_data import L
else:
    from meal_repeats_data import L

PENALTY = 25.0
STABILIZER = 100.0
DEFAULTS = {"mean": (0.0, 0.0), "copy": (1.0, 1.0)}


def validate(x):
    if x.ndim != 4 or x.shape[2:] != (2, L) or min(x.shape[:2]) < 2:
        raise ValueError("Expected people, foods, two labels and eight samples")
    valid = np.isfinite(x).all(axis=-1)
    if not (valid | np.isnan(x).all(axis=-1)).all():
        raise ValueError("Require a complete episode or all missing")


def means(training):
    """Each person has unit weight for a food, even if only one test survived."""
    valid = np.isfinite(training[..., 0])
    present = valid.any(axis=2)
    n = present.sum(axis=0)
    if np.any(n == 0):
        raise ValueError("No support for a food after exclusion")
    subject = np.nansum(training, axis=2) / np.maximum(1, valid.sum(axis=2))[..., None]
    return subject.sum(axis=0) / n[:, None]


def contrasts(person, *, rice=False):
    eligible = np.flatnonzero(np.isfinite(person[..., 0]).all(axis=1))
    return [(i, j) for i, j in combinations(eligible, 2) if not rice or i == 0]


def difference(y):
    """Second food minus first. The first dimensions are pair, food."""
    return y[:, 1] - y[:, 0]


def gain(prior, source, keep):
    mu = prior[keep]
    if not mu.size:
        raise ValueError("Need a source meal")
    residual = source[keep] - mu
    return (mu * residual).sum() / ((mu**2).sum() + mu.size * STABILIZER)


@dataclass(frozen=True)
class Inputs:
    prior: np.ndarray  # pairs, two foods, time
    x: np.ndarray  # pairs, two foods, time, components

    def predict(self, params):
        return self.prior + self.x @ params


def features(prior, source, pairs, *, outside=False):
    """Only completed source episodes and a request for pairs are visible."""
    keep = np.isfinite(source[:, 0])
    ids = np.asarray(pairs, dtype=int)
    if ids.ndim != 2 or ids.shape[1] != 2 or not keep[ids].all():
        raise ValueError("Missing reference pair")
    if outside:
        # A gain for each pair using only other foods. The matched detail
        # can still be used in the two-component sensitivity analysis.
        g = []
        for pair in ids:
            take = keep.copy()
            take[pair] = False
            g.append(gain(prior, source, take))
        g = np.asarray(g)[:, None, None]
    else:
        g = gain(prior, source, keep)
    mu = prior[ids]
    scale = g * mu
    x = np.stack([scale, source[ids] - mu - scale], axis=-1)
    return Inputs(mu, x)


def examples(panel, *, outside=False, rice=False):
    """Leave one person out. Keep outcome access separate from prediction."""
    for i, person in enumerate(panel):
        pairs = contrasts(person, rice=rice)
        if not pairs or (outside and np.isfinite(person[:, 0, 0]).sum() < 3):
            continue
        prior = means(np.delete(panel, i, axis=0))
        x = features(prior, person[:, 0], pairs, outside=outside)
        yield i, x, person[np.asarray(pairs), 1]


def bounded(gram, rhs):
    """Exact minimum of a 2D strictly convex quadratic on [0,1]^2."""
    free = np.linalg.solve(gram, rhs)
    if (free >= 0).all() and (free <= 1).all():
        return free
    boundary = []
    for fixed in [0, 1]:
        other = 1 - fixed
        for v in [0.0, 1.0]:
            point = np.zeros(2)
            point[fixed] = v
            point[other] = np.clip(
                (rhs[other] - gram[other, fixed] * v) / gram[other, other], 0.0, 1.0
            )
            boundary.append(point)
    return min(boundary, key=lambda b: b @ gram @ b - 2 * b @ rhs)


def equations(panel):
    """Per-person normalized estimating equations for the contrast task."""
    for _, state, y in examples(panel):
        design = difference(state.x).reshape(-1, 2)
        z = difference(y - state.prior).ravel()
        yield design.T @ design / len(z), design.T @ z / len(z)


def fit(panel):
    # The outer test person's meals have already been removed. Each
    # inner participant also has their own prior, built without them.
    rows = list(equations(panel))
    if not rows:
        raise ValueError("No repeated pairs for training")
    gram, rhs = (np.mean(a, axis=0) for a in zip(*rows, strict=True))
    scale = np.clip(rhs[0] / (gram[0, 0] + PENALTY), 0.0, 1.0)
    shrink = np.clip(rhs.sum() / (gram.sum() + PENALTY), 0.0, 1.0)
    return {
        "scale": (scale, 0.0),
        "shrink": (shrink, shrink),
        "both": tuple(bounded(gram + PENALTY * np.eye(2), rhs)),
    }


def train(panel):
    validate(panel)
    return [fit(np.delete(panel, i, axis=0)) for i in range(len(panel))]


@dataclass(frozen=True)
class Run:
    inputs: Inputs
    params: dict
    truth: np.ndarray

    def predictions(self):
        return {name: self.inputs.predict(b) for name, b in self.params.items()}


def evaluate(panel, folds, *, outside=False, rice=False):
    validate(panel)
    if len(panel) != len(folds):
        raise ValueError("Fold count must match panel")
    return [
        Run(state, {**DEFAULTS, **folds[i]}, truth)
        for i, state, truth in examples(panel, rice=rice, outside=outside)
    ]
