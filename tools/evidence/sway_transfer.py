"""Same OR covariance. Compare head predictors across the other three PDS conditions."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from .sway_data import TEST, TRAIN, TRANSFER, trials
    from .sway_fit import FIT, LAGS, RIDGE, SEED, covariance, periodogram
    from .sway_score import paired
else:
    from sway_data import TEST, TRAIN, TRANSFER, trials
    from sway_fit import FIT, LAGS, RIDGE, SEED, covariance, periodogram
    from sway_score import paired

REPORT = Path(__file__).with_name("sway_transfer.json")
DENSE = tuple(range(1, 33))
ALL = (0, 1, 2, 3, 4, 5)
HEAD = (4, 5)
MODELS = {
    "head": (HEAD, LAGS),
    "dense_head": (HEAD, DENSE),
    "head_shoulders": ((2, 3, 4, 5), LAGS),
    "head_pelvis": ((0, 1, 4, 5), LAGS),
    "joint": (ALL, LAGS),
    "dense_joint": (ALL, DENSE),
}
ORIGINS = np.arange(34, 1160)
NEW = ("CR", "OF", "CF")


def fit_head(c, axes, lags, delay):
    # Index pairs (time offset and axis) rather than constructing
    # complete matrices for channels that are never observed.
    i = np.tile(axes, len(lags))
    a = np.repeat(lags, len(axes))
    s = i[:, None]
    d = a[:, None]
    h = 5 + delay
    xx = c[0, s, i] - c[-a, s, i] - c[d, s, i] + c[d - a, s, i]
    xy = c[h, s, HEAD] - c[0, s, HEAD] - c[h + d, s, HEAD] + c[d, s, HEAD]
    scale = np.sqrt(np.diag(xx))
    matrix = xx / np.outer(scale, scale) + RIDGE * np.eye(len(xx))
    return (np.linalg.solve(matrix, xy / scale[:, None]) / scale[:, None]).round(9)


def train(folder):
    data, _ = trials(folder, TRAIN)
    c = covariance(np.mean([periodogram(group) for group in data], axis=0))
    weights = {
        delay: {k: fit_head(c, axes, lags, delay) for k, (axes, lags) in MODELS.items()}
        for delay in [0, 2]
    }
    original = json.loads(FIT.read_text())["displacement_weights"]["5"]["joint"]
    np.testing.assert_allclose(
        weights[0]["joint"], np.array(original)[:, 4:], rtol=0, atol=1e-9
    )
    return weights


def forecast(person, delay, weights):
    issue = ORIGINS - delay
    now = person[:, issue]
    output = {}
    for k, (axes, lags) in MODELS.items():
        # Accumulate displacements in mm from the last available head position.
        # No data beyond issue belong in this routine.
        x = np.concatenate(
            [(now - person[:, issue - lag])[..., axes] for lag in lags], axis=-1
        )
        output[k] = now[..., HEAD] + x @ weights[k]
    return output


def errors(groups, delay, weights):
    people = []
    for person in groups:
        actual = person[:, ORIGINS + 5, 4:]
        hats = forecast(person, delay, weights)
        people.append(
            {
                k: np.sqrt(np.sum((y - actual) ** 2, axis=-1).mean())
                for k, y in hats.items()
            }
        )
    return {k: np.array([person[k] for person in people]) for k in MODELS}


def compare(values, draws):
    return {
        "rms_mm": {k: round(float(v.mean()), 6) for k, v in values.items()},
        "joint_minus_dense_head": paired(values["joint"] - values["dense_head"], draws),
    }


def evaluate(folder):
    weights = train(folder)
    draws = np.random.default_rng(SEED).integers(0, len(TEST), size=(20000, len(TEST)))
    rows = {}
    totals = {}
    for condition in ("OR", *NEW):
        groups, excluded = trials(folder, TEST, condition)
        totals[condition] = {"trials": sum(map(len, groups)), "exclusions": excluded}
        for delay, w in weights.items():
            rows.setdefault(delay, {})[condition] = errors(groups, delay, w)
    report = {
        "extra_release": TRANSFER,
        "test_people": len(TEST),
        "forecasts_per_trial": len(ORIGINS),
        "coverage": totals,
    }
    for delay, conditions in rows.items():
        conditions["transfer"] = {
            k: np.mean([conditions[c][k] for c in NEW], axis=0) for k in MODELS
        }
        report[f"delay_{delay * 50}_ms"] = {
            k: compare(v, draws) for k, v in conditions.items()
        }
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    report = evaluate(args.folder)
    content = json.dumps(report, allow_nan=False, indent=2) + "\n"
    if args.check:
        if REPORT.read_text() != content:
            raise ValueError("Stale transfer results")
    else:
        REPORT.write_text(content)
    print("Coverage", report["coverage"])
    print("Primary", report["delay_0_ms"]["transfer"])
