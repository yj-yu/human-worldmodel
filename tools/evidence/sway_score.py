"""Score the frozen PDS displacement estimates on the ten held-out participants."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from .sway_data import LENGTH, RATE, RELEASE, TEST, trials
    from .sway_fit import FIT, HORIZONS, LAGS, SEED, summarise
else:
    from sway_data import LENGTH, RATE, RELEASE, TEST, trials
    from sway_fit import FIT, HORIZONS, LAGS, SEED, summarise

RESULTS = Path(__file__).with_name("sway_results.json")
ORIGINS = np.arange(max(LAGS), LENGTH - max(HORIZONS))
POINTS = ("pelvis", "shoulders", "head")


def features(group, origins):
    """All values are relative to the instant at which the forecast is issued."""
    now = group[:, origins]
    return np.concatenate([now - group[:, origins - lag] for lag in LAGS], axis=-1)


def predict(x, delta_250ms, models, horizon):
    return {
        "hold": np.zeros_like(x[..., :6]),
        "velocity": delta_250ms * horizon / 5,
        **{k: x @ weight for k, weight in models[str(horizon)].items()},
    }


def rms(person, forecasts, horizon):
    now = person[:, ORIGINS]
    future = person[:, ORIGINS + horizon] - now
    return {
        k: np.sqrt(
            np.mean(np.sum(((future - y).reshape(-1, 3, 2)) ** 2, axis=-1), axis=0)
        )
        for k, y in forecasts.items()
    }


def paired(values, indices):
    ci = np.percentile(values[indices].mean(axis=1), [2.5, 97.5])
    return {
        "mean_mm": round(float(np.mean(values)), 6),
        "interval_mm": ci.round(6).tolist(),
        "people_improved": int(np.sum(values < 0)),
    }


def evaluate(groups, model):
    draws = np.random.default_rng(SEED).integers(
        0, len(groups), size=(20000, len(groups))
    )
    summaries = {}
    xs = [
        (features(group, ORIGINS), group[:, ORIGINS] - group[:, ORIGINS - 5])
        for group in groups
    ]
    for h in HORIZONS:
        scores = [
            rms(group, predict(*x, model["displacement_weights"], h), h)
            for group, x in zip(groups, xs, strict=True)
        ]
        values = {k: np.stack([s[k] for s in scores]) for k in scores[0]}
        summary = {}
        for i, point in enumerate(POINTS):
            cost = {k: v[:, i] for k, v in values.items()}
            summary[point] = {
                "rms_mm": {k: round(float(v.mean()), 6) for k, v in cost.items()},
                "joint_minus_separate": paired(cost["joint"] - cost["separate"], draws),
                "joint_minus_hold": paired(cost["joint"] - cost["hold"], draws),
            }
        summaries[str(h)] = summary
    return summaries


def score(folder, check):
    raw = FIT.read_bytes()
    model = json.loads(raw)
    if (
        model["release"] != RELEASE
        or model["lags"] != list(LAGS)
        or model["rate"] != RATE
    ):
        raise ValueError("Incompatible motion model")
    groups, excluded = trials(folder, TEST)
    evaluated = evaluate(groups, model)
    results = {
        "fit_sha256": hashlib.sha256(raw).hexdigest(),
        "rate": RATE,
        "test_people": len(groups),
        "test_trials": sum(map(len, groups)),
        "exclusions": excluded,
        "forecasts_per_trial": len(ORIGINS),
        "test_summary": summarise(groups),
        "by_horizon_steps": evaluated,
    }
    content = json.dumps(results, allow_nan=False, indent=2) + "\n"
    if check:
        if RESULTS.read_text() != content:
            raise ValueError("Stale holdout scores")
    else:
        RESULTS.write_text(content)
    print("Test people / trials", results["test_people"], results["test_trials"])
    print("Primary (head at 250 ms)", evaluated["5"]["head"])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    score(args.folder, args.check)
