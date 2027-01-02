"""Frozen patient-level comparators and aggregate-only scoring rules.

The plasma bank contains synthetic trajectories. The empirical update
sees only five early samples. Do not print, log or write study rows.
"""

from __future__ import annotations

from dataclasses import dataclass
from itertools import permutations

import numpy as np

from human_worldmodel.trials import kinetic_update

from . import cohort_kinetic_plan as plan


@dataclass(frozen=True)
class Forecast:
    median: np.ndarray
    low: np.ndarray | None = None
    high: np.ndarray | None = None
    effective: np.ndarray | None = None
    weight: np.ndarray | None = None

    def __repr__(self):
        return f"<Forecast for {len(self.median)} trajectories>"


def predict(bank, early):
    """Probabilistic conditioning, no patient outcomes after hour 2."""
    obs = np.asarray(early)
    if (
        obs.ndim != 2
        or obs.shape[1] != len(plan.OBSERVED)
        or obs.shape[0] == 0
        or obs.dtype.kind not in "ifu"
        or not np.all(np.isfinite(obs) & (obs >= 0))
    ):
        raise ValueError("Expected only the five early samples")
    if (
        bank.ndim != 2
        or bank.shape[1] != len(plan.TIMES)
        or not np.isfinite(bank).all()
        or np.min(bank) <= 0
    ):
        raise ValueError("Expected complete simulated trajectories")
    n = len(obs)
    split = len(plan.OBSERVED)
    y = bank[:, split:]
    prior = np.quantile(bank, [0.1, 0.5, 0.9], axis=0, method="inverted_cdf")
    centre = prior[1, split:]
    last = obs[:, [-1]]
    result = {
        "prior": Forecast(
            *(np.tile(v[split:], (n, 1)) for v in (prior[1], prior[0], prior[2]))
        ),
        "carry": Forecast(np.tile(last, (1, len(centre)))),
        "scale": Forecast(last * (centre / prior[1, split - 1])),
    }
    for name, indices in plan.RULES.items():
        states = bank[:, indices]
        cond = [kinetic_update.condition(states, row[indices]) for row in obs]
        low, mid, high = np.stack([item.quantiles(y) for item in cond], axis=1)
        result[name] = Forecast(
            mid,
            low,
            high,
            np.array([v.effective_n for v in cond]),
            np.array([v.max_share for v in cond]),
        )
    return result


def describe(predictions):
    out = {}
    for k, v in predictions.items():
        out[k] = {"mean_ng_ml": v.median.mean(axis=0).tolist()}
        if v.low is not None:
            out[k]["mean_width"] = float((v.high - v.low).mean())
        if v.effective is not None:
            out[k].update(
                {
                    "median_effective": float(np.median(v.effective)),
                    "min_effective": float(np.min(v.effective)),
                    "max_weight": float(v.weight.max()),
                }
            )
    return out


def loss_table(pred, observed):
    """Expected errors for actual and all permuted histories."""
    if pred.shape != observed.shape or pred.shape != (6, len(plan.HELD)):
        raise ValueError("Expected six people and four held times")
    err = np.mean(np.abs(pred[:, None, :] - observed[None, :, :]), axis=2)
    idx = np.arange(len(pred))
    values = np.array([err[idx, perm].mean() for perm in permutations(idx)])
    return {
        "actual": float(np.trace(err) / len(pred)),
        "permutations": len(values),
        "mean": float(err.mean()),
        "min": float(values.min()),
        "max": float(values.max()),
        "no_higher": int((values <= values[0] + 1e-9).sum()),
        "excess": float(values.mean() - values[0]),
    }


def score(predictions, observed):
    if observed.shape != (6, 4) or not (np.isfinite(observed) & (observed >= 0)).all():
        raise ValueError("Check four future concentrations")
    summaries = {}
    for k, v in predictions.items():
        error = v.median - observed
        summaries[k] = {
            "mae": float(abs(error).mean()),
            "mae_by_time": abs(error).mean(axis=0).tolist(),
            "rmse": float(np.sqrt(np.mean(error**2))),
            "bias": float(np.mean(error)),
        }
        if v.low is not None:
            inside = (v.low <= observed) & (observed <= v.high)
            summaries[k].update(
                {
                    "inside": int(inside.sum()),
                    "mean_width": float((v.high - v.low).mean()),
                }
            )
    deltas = {}
    primary = predictions["all_five"].median
    for k, v in predictions.items():
        if k == "all_five":
            continue
        paired = (abs(primary - observed) - abs(v.median - observed)).mean(axis=1)
        omit = (paired.sum() - paired) / (len(observed) - 1)
        deltas["all_five-" + k] = {
            "mean": float(paired.mean()),
            "median": float(np.median(paired)),
            "better": int((paired < 0).sum()),
            "worse": int((paired > 0).sum()),
            "drop_one": [float(omit.min()), float(omit.max())],
        }
    return {
        "n": len(observed),
        "targets": int(observed.size),
        "mean_observed": observed.mean(axis=0).tolist(),
        "summary": summaries,
        "differences": deltas,
        "linkage": {
            k: loss_table(predictions[k].median, observed)
            for k in ("all_five", "scale")
        },
    }
