"""Fit a next-step plasma correction using out-of-fold HuMet residuals only.

Run this script before opening the independent repeated-meal data. See
HUMET_OBSERVER_PROTOCOL.md for the estimands and test-time feature restrictions.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_update as u
else:
    import humet_update as u

m = u.m
PLAN = "b73ba048c679cc07f77c1f96477a1cacb57b1c63"
OUTPUT = Path(__file__).with_name("humet_observer_fit.json")
MEAL = m.data.Episode(0, 0, (1, 2, 3), (), ((0, "formula"),))
POLICIES = ("preserve", "replace", "correct", "diagonal")


def cross_fit(a):
    """One transition trained on everyone but the person providing each residual."""
    bank = u.Bank.from_data(a)
    folds = []
    for i in range(len(a)):
        estimates, logs = bank.train((i,))
        if not all(f.converged for f in logs.values()):
            raise ArithmeticError("An out-of-fold transition did not converge")
        folds.append(estimates)
    return {key: np.stack([f[key] for f in folds]) for key in u.METHODS}


def residuals(a, weights):
    if weights.shape != (len(a), m.DIM, 3):
        raise ValueError("Expected one transition for each held-out participant")
    pairs = []
    for name, ep in m.data.EPISODES.items():
        known = m.observe(a[:, : ep.points[0]], name)
        clipped, raw = m.predict(weights, *known, ep)
        measured = m.truth(a, name)
        x = (measured[:, 0, :2] - clipped[:, 0, :2]) / m.SCALE[:2]
        y = (measured[:, 1] - raw[:, 1]) / m.SCALE
        pairs.append((x, y))
    return tuple(np.concatenate(items) for items in zip(*pairs, strict=True))


def solve(x, y):
    if x.shape != (len(y), 2) or y.shape != (len(x), 3):
        raise ValueError("Expected two inputs and three errors per row")
    if not np.isfinite(x).all() or not np.isfinite(y).all():
        raise ValueError("Missing training data")
    return np.linalg.solve(x.T @ x + np.eye(2), x.T @ y)


@dataclass(frozen=True)
class Observer:
    weights: np.ndarray
    correction: np.ndarray
    lactate: float

    def __post_init__(self):
        if self.weights.shape != (m.DIM, 3) or self.correction.shape != (2, 3):
            raise ValueError("Wrong transition or correction dimensions")
        if (
            not np.isfinite(self.weights).all()
            or not np.isfinite(self.correction).all()
            or not np.isfinite(self.lactate)
            or self.lactate <= 0
        ):
            raise ValueError("Invalid fitted parameters")

    def policy(self, key):
        if key == "preserve":
            return np.zeros_like(self.correction)
        if key == "replace":
            return self.weights[1:3]
        if key == "correct":
            return self.correction
        if key == "diagonal":
            return self.correction * np.eye(2, 3)
        raise ValueError("Unknown update policy")

    def advance(self, state, h):
        x = m.predictors(
            m.scale(state), m.trace(MEAL) * m.DECAY**h, np.zeros_like(state)
        )
        return m.CENTER + (x @ self.weights) * m.SCALE

    def issue(self, known):
        """Accept two assays at two times. No provision for +120 measurements."""
        if (
            known.ndim < 2
            or known.shape[-2:] != (2, 2)
            or not np.isfinite(known).all()
            or (known < 0).any()
        ):
            raise ValueError("Provide only the measured onset and +60 pair")
        onset = np.concatenate(
            (
                known[..., 0, :],
                np.full_like(known[..., 0, :1], self.lactate, dtype=float),
            ),
            axis=-1,
        )
        first = self.advance(onset, 0)
        forecast = np.maximum(first, 0)
        base = self.advance(forecast, 1)
        innovation = (known[..., 1, :] - forecast[..., :2]) / m.SCALE[:2]
        terms = {
            key: innovation[..., None] * self.policy(key) * m.SCALE for key in POLICIES
        }
        # Independent direct substitution check, including the +60 floor.
        replaced = forecast.copy()
        replaced[..., :2] = known[..., 1, :]
        np.testing.assert_allclose(
            base + terms["replace"].sum(-2),
            self.advance(replaced, 1),
            rtol=0,
            atol=1e-9,
        )
        return Forecast(first, base, terms)


@dataclass(frozen=True)
class Forecast:
    first: np.ndarray
    base: np.ndarray
    terms: dict

    def raw(self, key):
        return self.base + self.terms[key].sum(-2)

    def final(self, key):
        return np.maximum(self.raw(key), 0)


def fit(a):
    held = cross_fit(a)
    counts = np.ones(len(a))
    bank = u.Bank.from_data(a)
    trained, traj = u.study.fitted(bank.direct, counts)
    other, restart = u.study.fitted(bank.resets, counts)
    if not traj.converged or not restart.converged:
        raise ArithmeticError("Full training did not converge")
    trained["restart"] = other["trajectory"]
    lactate = np.mean([m.observe(a, name)[0][:, 2] for name in ("A", "B")])
    return {
        key: Observer(trained[key], solve(*residuals(a, held[key])), float(lactate))
        for key in u.METHODS
    }


def export(models):
    def values(x):
        return np.round(x, 10).tolist()

    return {
        "plan": PLAN,
        "people": m.data.COUNT,
        "rows": len(m.data.EPISODES) * m.data.COUNT,
        "episode": "formula",
        "lactate": round(models["trajectory"].lactate, 10),
        "models": {
            key: {"weights": values(obs.weights), "correction": values(obs.correction)}
            for key, obs in models.items()
        },
    }


def load(path=OUTPUT):
    x = json.loads(path.read_bytes())
    if (
        x["plan"] != PLAN
        or set(x["models"]) != set(u.METHODS)
        or x["episode"] != "formula"
        or (x["people"], x["rows"]) != (15, 90)
    ):
        raise ValueError("Unknown fit")
    return {
        key: Observer(
            np.asarray(v["weights"]), np.asarray(v["correction"]), x["lactate"]
        )
        for key, v in x["models"].items()
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("humet", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    record = export(fit(m.data.load(args.humet)))
    if args.check:
        if record != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("Plasma correction fit changed")
    else:
        OUTPUT.write_text(json.dumps(record, indent=2) + "\n")
    print("Held rows", record["rows"])
    for k, model in load().items():
        print(k, model.lactate)
        print(np.round(model.correction, 4))


if __name__ == "__main__":
    main()
