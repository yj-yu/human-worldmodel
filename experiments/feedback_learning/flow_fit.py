# SPDX-License-Identifier: MIT
"""Nested selection of one flow readout with all three visits kept together."""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

import aggregate
import flow_bounds as fb

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools.evidence import glucose_transit_model as model

DESIGN = model.settings()[:3]
TIMES = model.TIMES
EARLY = slice(0, 6)
LATE = slice(6, 12)
TIMING = ("maximum", *(str(t) for t in TIMES[EARLY]))
MOVES = (0, 0.25, 0.50, 0.75, 1.0)
SD = (0, 0.05, 0.10, 0.20)
TOLERANCE = (0.02, 0.05, 0.10, 0.20)


@dataclass(frozen=True)
class Rule:
    move: float
    clock: str

    def index(self, r):
        if self.clock == "maximum":
            return r[:, EARLY].argmax(1)
        return np.full(len(r), TIMING.index(self.clock) - 1, dtype=int)

    def proposal(self, fold, measure):
        """Pass just the three chosen readouts into the correction."""
        query = fold.rate[np.arange(len(fold.rate)), self.index(fold.rate)]
        if np.asarray(measure).shape != query.shape:
            raise ValueError("Use one measurement per history")
        if not self.move:
            return np.full(len(query), fold.shared)
        return fold.shared + self.move * (fold.box.clip(measure / query) - fold.shared)

    def loss(self, fold, observed, sd):
        ids = self.index(fold.rate)
        rows = np.arange(len(ids))
        query = fold.rate[rows, ids, None]
        measurement = observed[rows, ids, None] if self.move else np.zeros_like(query)
        loss = fb.expected_abs(
            measurement,
            query,
            sd,
            fold.shared,
            self.move,
            fold.rate[:, LATE],
            observed[:, LATE],
            fold.box,
        )
        return loss.mean()


@dataclass(frozen=True)
class Fold:
    theta: np.ndarray
    box: fb.Bounds
    shared: float
    rate: np.ndarray
    plasma: np.ndarray
    checked: dict
    comparisons: dict


def verify(theta, box):
    """Cross the original fitter with a second recurrence and full mass ledger."""
    expected = model.evaluate(theta, DESIGN)
    output = {}
    max_g = max_r = max_balance = 0.0
    for name, scale in (("low", box.low), ("original", 1.0), ("high", box.high)):
        coefs = fb.admissible(theta, scale)
        values = model.evaluate(coefs, DESIGN)
        history = fb.ledger(coefs, DESIGN, model.DRINK)
        max_g = max(
            max_g,
            np.max(abs(values[:, 1] - expected[:, 1])),
            np.max(abs(history["glucose"] - expected[:, 1])),
        )
        max_r = max(
            max_r,
            np.max(abs(values[:, 0] - scale * expected[:, 0])),
            np.max(abs(history["rate"] - scale * expected[:, 0])),
        )
        max_balance = max(max_balance, history["max_error"])
        output[name] = history
    if max_g > 1e-8 or max_r > 1e-10 or max_balance > 1e-9:
        raise ArithmeticError("Concentration equivalence or conservation failed")
    return {
        "low": output["low"],
        "high": output["high"],
        "original": output["original"],
        "discrepancy": [max_g, max_r, max_balance],
    }


def fitted(observations, *, extended=False):
    """Only training rows supplied. One scale for all three histories."""
    means = model.training(observations)
    fit = model.fit(means, "glucose")
    theta = fit.theta
    box = fb.limits(theta)
    pred = fit.predict(DESIGN)[:, :, TIMES]
    rate = pred[:, 0]
    repeated = np.broadcast_to(rate[:, LATE], observations[:, :, 0, LATE].shape)
    c = fb.best_absolute(repeated.ravel(), observations[:, :, 0, LATE].ravel(), box)
    detail = {"glucose": pred, "arm_mean": means}
    check = {}
    if extended:
        for key in ("first", "joint"):
            detail[key] = model.fit(means, key).predict(DESIGN)[:, :, TIMES]
        check = verify(theta, box)
    return Fold(theta, box, float(c), rate, pred[:, 1], check, detail)


def choose(inner, *, max_only=False):
    """Default is abstention. The order of iteration resolves ties."""
    best = Rule(0, "maximum")
    best_score = 0.0
    for move in MOVES[1:]:
        for key in TIMING[:1] if max_only else TIMING:
            rule = Rule(move, key)
            changes = np.array(
                [
                    np.mean(abs(f.shared * f.rate[:, LATE] - obs[:, LATE]))
                    - rule.loss(f, obs, 0.0)
                    for f, obs in inner
                ]
            )
            score = changes.mean() - changes.std(ddof=1) / np.sqrt(len(inner))
            if score > best_score + 1e-12:
                best, best_score = rule, score
    return best


def nested(obs):
    """Outer evaluation readings never enter a choice for that person."""

    def train(*excluded):
        return np.delete(obs, sorted(excluded), axis=0)

    cache = {}
    for i in range(len(obs)):
        fold = fitted(train(i), extended=True)
        inner = []
        for j in range(len(obs)):
            if i == j:
                continue
            key = tuple(sorted((i, j)))
            if key not in cache:
                cache[key] = fitted(train(i, j))
            inner.append((cache[key], obs[j, :, 0]))
        yield fold, {"learned": choose(inner), "guided": choose(inner, max_only=True)}


def lock_fits(obs):
    folds = list(nested(obs))
    rules = list(folds[0][1])
    settings = [f for f, _ in folds]
    proof = {
        "outer_trajectories": aggregate.numeric(np.stack([f.rate for f in settings])),
        "outer_parameters": aggregate.numeric(np.stack([f.theta for f in settings])),
        "shared_scales": aggregate.numeric(np.array([f.shared for f in settings])),
        "choices": {
            name: aggregate.numeric(
                np.asarray(
                    [[r[name].move, TIMING.index(r[name].clock)] for _, r in folds]
                )
            )
            for name in rules
        },
    }
    return folds, proof
