# SPDX-License-Identifier: MIT
"""Compare the two outputs after learning different transit histories."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

for key in (
    "OMP_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "MKL_NUM_THREADS",
    "BLIS_NUM_THREADS",
):
    os.environ[key] = "1"

import numpy as np

import aggregate
import flow
import flow_score
import flow_timing_model as tm


def fit_shapes(settings, prediction):
    """No target can enter this step, aside from the readout in the estimate."""
    result = {}
    checks = []
    for name, hull in settings.items():
        for joint in (False, True):
            curves, check = hull.fit(prediction, joint)
            checks.append(check)
            result[name + ("_joint" if joint else "_rate")] = curves[:, tm.TIMES]
    np.testing.assert_allclose(
        result["fixed_joint"], result["fixed_rate"], rtol=0, atol=1e-8
    )
    return result, np.max(checks, axis=0)


def solutions(folds, obs):
    data = []
    checks = []
    for i, (f, _) in enumerate(folds):
        train = np.delete(obs, i, axis=0)
        pred = tm.direct(train, obs[i, :, 0, 5])
        estimate = {
            "direct": pred,
            "arm_mean": train.mean(0),
            "original": f.comparisons["glucose"],
        }
        estimates = []
        for j in range(3):
            result, verified = fit_shapes(tm.models(f, j), pred[j])
            estimates.append(result)
            checks.append(verified)
        estimate.update({k: np.stack([e[k] for e in estimates]) for k in estimates[0]})
        data.append(estimate)
    return {k: np.stack([e[k] for e in data]) for k in data[0]}, np.max(checks, axis=0)


def representational(folds, actual):
    """Oracle on measured outputs, kept separate from the predictive pathway."""
    results = {}
    for i, (f, _) in enumerate(folds):
        for j in range(3):
            truth = actual[i, j]
            for name, hull in tm.models(f, j).items():
                trajectory, _ = hull.fit(truth, True)
                residual = tm.features(trajectory[:, tm.TIMES] - truth, True)
                results.setdefault(name, []).append(np.sum(residual**2))
    if np.max(np.subtract(results["expanded"], results["native"])) > 1e-8:
        raise ArithmeticError("Nested hulls in wrong order")
    return {
        k: {
            "above_1e-8": sum(v > 1e-8 for v in values),
            "min_squared_distance": np.min(values),
            "mean_squared_distance": np.mean(values),
        }
        for k, values in results.items()
    }


def score(choices, obs):
    errors = {}
    for horizon, part in (("late", slice(6, None)), ("all", slice(None))):
        signals = {}
        for j, name in enumerate(("rate", "glucose")):
            losses = {
                key: abs(v[:, :, j, part] - obs[:, :, j, part]).mean((1, 2))
                for key, v in choices.items()
            }
            signals[name] = {
                "mae": {k: v.mean() for k, v in losses.items()},
                "expanded_joint_minus": {
                    k: flow_score.contrast(losses["expanded_joint"] - v)
                    for k, v in losses.items()
                    if k != "expanded_joint"
                },
            }
        errors[horizon] = signals
    return errors


def report(lock, folds, obs):
    forecasts, checks = solutions(folds, obs)
    estimates = {name: value.mean((0, 1)) for name, value in forecasts.items()}
    return {
        "labs": lock["labs"],
        "units": lock["units"],
        "minutes": lock["minutes"],
        "digest": aggregate.digest(lock),
        "routes": tm.EXTENDED,
        "fraction_limits": tm.FRACTIONS,
        "fit_scales": tm.UNITS,
        "forecast_digests": {k: aggregate.numeric(v) for k, v in forecasts.items()},
        "maxima_in_trillionths": dict(
            zip(("grams", "mg_per_dL", "inequality"), checks * 1e12, strict=True)
        ),
        "forecast_means": estimates,
        "reference_means": obs.mean((0, 1)),
        "errors": score(forecasts, obs),
        "observation_to_hull": representational(folds, obs),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    lock, folds, obs = flow.fit(args.bath, None)
    aggregate.emit("flow_timing", report(lock, folds, obs), args.output)


if __name__ == "__main__":
    main()
