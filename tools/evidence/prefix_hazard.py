"""Separate hazard regressions for known survivors at the +15 issue.

Freeze on the original Brno development cohort before evaluating the new
contrasts. Only all-participant coefficients can be serialized here.
Run with OPENBLAS_NUM_THREADS=1. See PASSAGE_PREFIX_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy.special import expit, logit

if __package__:
    from . import passage_score as prior
else:
    import passage_score as prior

fit = prior.fit
PLAN = "67f92c748bea4ca5d23d826b4cca6207814684bb"
PENALTY = 0.01
RISE = 20
AT = prior.AT
N = prior.N - AT
MODELS = {"origin": 10, "endpoint": 11, "recent": 12, "full": 13}
FROZEN = fit.HERE / "prefix_hazards.json"
RESULTS = fit.HERE / "prefix_results.json"


def features(e):
    """For the hazard comparator only the first three changes are available."""
    base = e.design("first")[: prior.N]
    origin = base[0, :6] / (-np.expm1(-5 / 60))
    g = np.sum([item.grams for item in e.items], axis=0) / fit.m.DOSE
    y = e.target[:AT] - e.history[-1]
    return base, np.r_[
        origin, g, e.items[0].at / 5, y[2] / 20, (y[2] - y[1]) / 10, (y[1] - y[0]) / 10
    ]


@dataclass(frozen=True, repr=False)
class Data:
    ids: np.ndarray
    x: np.ndarray
    terms: np.ndarray
    delta: np.ndarray

    @classmethod
    def select(cls, episodes):
        if not all(e.single and e.quiet for e in episodes):
            raise ValueError("Need isolated starts")
        rows = [
            e
            for e in episodes
            if np.isfinite(e.target[: prior.N]).all()
            and (e.target[:AT] - e.history[-1] < RISE).all()
        ]
        parts = [features(e) for e in rows]
        return cls(
            np.asarray([e.person for e in rows]),
            np.stack([x for x, _ in parts]),
            np.stack([v for _, v in parts]),
            np.stack([e.target[: prior.N] - e.history[-1] for e in rows]),
        )

    @property
    def visits(self):
        return fit.visits(self.delta[:, AT:], RISE)


def regress(x, y, ids):
    """Newton step with backtracking. Logistic loss is averaged by person."""
    if not (len(x) == len(y) == len(ids) and y.any() and not y.all()):
        raise ValueError("Each risk set needs visits and non-visits")
    vote = fit.equal_weight(ids)
    eye = PENALTY * np.eye(x.shape[1])
    eye[0, 0] = 0
    out = np.zeros(x.shape[1])
    out[0] = logit(vote @ y)

    def loss(w):
        z = x @ w
        return vote @ (np.logaddexp(0, z) - y * z) + 0.5 * w @ eye @ w

    for _ in range(50):
        p = expit(x @ out)
        grad = x.T @ (vote * (p - y)) + eye @ out
        if np.linalg.norm(grad, np.inf) <= 1e-10:
            return out
        hess = (x.T * (vote * p * (1 - p))) @ x + eye
        step = np.linalg.solve(hess, grad)
        value = loss(out)
        for j in range(32):
            weight = 2.0 ** (-j)
            candidate = out - weight * step
            if loss(candidate) <= value - 1e-4 * weight * (grad @ step) + 1e-15:
                out = candidate
                break
        else:
            break
    raise ValueError("Logistic fit did not converge")


@dataclass(frozen=True, repr=False)
class Hazards:
    coefficients: dict
    frequency: np.ndarray

    def forecasts(self, x):
        p = {"frequency": np.broadcast_to(self.frequency, (len(x), N))}
        for key, d in MODELS.items():
            hazard = expit(x[:, :d] @ self.coefficients[key].T)
            p["hazard_" + key] = 1 - np.cumprod(1 - hazard, axis=1)
        return p


def estimate(data, omit=None):
    take = data.ids != omit if omit is not None else np.ones(len(data.ids), bool)
    if omit is not None and take.all():
        raise ValueError("Unknown participant")
    ids, x, y = data.ids[take], data.terms[take], data.visits[take]
    frequency = fit.equal_weight(ids) @ y
    models = {k: np.empty((N, d)) for k, d in MODELS.items()}
    risk = np.ones(len(y), bool)
    for j in range(N):
        for key, d in MODELS.items():
            models[key][j] = regress(x[risk, :d], y[risk, j], ids[risk])
        risk &= ~y[:, j]
    return Hazards(models, frequency)


def release(data):
    h = estimate(data)
    locked = json.loads(fit.FIT.read_bytes())
    return {
        "protocol": PLAN,
        "gaussian_fit": prior.DIGEST,
        "credit": locked["credit"],
        "people": len(np.unique(data.ids)),
        "starts": len(data.ids),
        "endpoints": list(range(20, 61, 5)),
        "penalty": PENALTY,
        "terms": [
            "intercept",
            "last_centered_110_per_25",
            "last_minus_recent_per_10",
            "recent_minus_previous_per_25",
            "clock_sin",
            "clock_cos",
            "carbohydrate_per_50",
            "fat_per_20",
            "protein_per_25",
            "offset_per_5",
            "change_at_15_per_20",
            "change_from_10_to_15_per_10",
            "change_from_5_to_10_per_10",
        ],
        "frequency": h.frequency.tolist(),
        "coefficients": {k: w.tolist() for k, w in h.coefficients.items()},
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    episodes = fit.data.load(args.brno, "brno").single
    prior.locked(fit.Development(episodes))
    full = Data.select(episodes)
    record = release(full)
    if (record["starts"], record["people"]) != (670, 56):
        raise ValueError("Check eligibility")
    fit.base.write(FROZEN, record, args.check)
