# SPDX-License-Identifier: MIT
"""Held-person tests of whether a more flexible response repairs hidden rates."""

from __future__ import annotations

import argparse
import os
from itertools import combinations
from math import comb
from pathlib import Path

for key in (
    "OPENBLAS_NUM_THREADS",
    "OMP_NUM_THREADS",
    "BLIS_NUM_THREADS",
    "MKL_NUM_THREADS",
):
    os.environ[key] = "1"

import json

import numpy as np

import aggregate
import flow_bounds as fb
from flow_fit import TIMES
from flow_history import configs, estimate
from flow_memory import read
from flow_memory_checks import change
from flow_memory_model import ARMS, fit
from flow_response_model import envelope

DIAGNOSTICS = ("grams", "plasma", "rate", "mae", "primal", "dual", "gap")
SIZES = (11, 3)


def rated(f, objects, h, history, source, readings):
    """Predict before providing any held target to the caller."""
    forecasts = history.predict(h, source, readings)
    desired = forecasts["shrunk"]
    forecasts["joint"] = f.rate[h]
    forecasts["scaled"] = fb.best_absolute(f.rate[h], desired, f.bounds) * f.rate[h]
    forecasts["response"], stats = objects["response"].project(desired)
    distance = abs(forecasts["response"] - desired).mean()
    bound = abs(forecasts["scaled"] - desired).mean()
    if "static" in objects:
        forecasts["static"], s = objects["static"].project(desired)
        stats = np.maximum(s, stats)
        val = abs(forecasts["static"] - desired).mean()
        if val > bound + 1e-7 or val < distance - 1e-7:
            raise ArithmeticError("Static response nesting failed")
        forecasts["linear_response"], s = objects["response"].project(
            forecasts["scalar"]
        )
        stats = np.maximum(s, stats)
    if distance > bound + 1e-7:
        raise ArithmeticError("Scale projection missing from the feasible set")
    return forecasts, stats


def method_table(sums, counts, group):
    """One score per person, averaging repeated evaluations before resampling."""
    n = len(counts)
    if n != 12 or not np.all(counts == counts[0]) or counts.min() <= 0:
        raise ArithmeticError("Inconsistent subset weighting")
    losses = {k: v / counts[:, None, None] for k, v in sums.items()}
    basic = [
        "scaled",
        "raw",
        "scalar",
        "pointwise",
        "shrunk",
        "joint",
        "adjusted",
        "arm_mean",
    ]
    pairs = [("response", k) for k in basic] + [
        ("shrunk", k) for k in ("scalar", "pointwise", "raw", "adjusted")
    ]
    if group == 11:
        pairs.extend([("response", k) for k in ("static", "linear_response", "oracle")])
        pairs.extend([("linear_response", "scalar"), ("oracle", "scalar")])
    score = {}
    for j, name in enumerate(("mae", "mse")):
        rows = {k: v[:, :, j] for k, v in losses.items()}
        score[name] = {
            "means": {k: v.mean() for k, v in rows.items()},
            "by_history": {k: v.mean(0) for k, v in rows.items()},
            "diff": {a + "_minus_" + b: change(rows[a], rows[b]) for a, b in pairs},
        }
    return score


def study(obs, kg, group):
    n = len(obs)
    sizes = (1, 2)
    sums = {s: {} for s in sizes}
    counts = np.zeros(n, dtype=int)
    weights = {s: [] for s in sizes}
    worst = np.zeros(len(DIAGNOSTICS))
    runs = 0
    for j, subset in enumerate(combinations(range(n), group)):
        ids = list(subset)
        training = obs[ids]
        f = fit(training, kg[ids])
        rules = {s: estimate(training[:, :, 0], s) for s in sizes}
        for s in sizes:
            weights[s].append(rules[s].weight)
        env = [{"response": envelope(f, h)} for h in range(3)]
        if group == 11:
            for h, obj in enumerate(env):
                obj["static"] = envelope(f, h, changing=False)
        for i in sorted(set(range(n)) - set(ids)):
            counts[i] += 1
            held = obs[i, :, 0]
            estimates = {}
            for s in sizes:
                for h, source in configs(s):
                    predictions, stats = rated(
                        f, env[h], h, rules[s], source, held[list(source)]
                    )
                    estimates[s, h, source] = predictions
                    runs += 3 if group == 11 else 1
                    worst = np.maximum(worst, stats)
            # This optimistic capacity check is unavailable to a predictor.
            # Share it over source choices since it uses only the answer.
            if group == 11:
                oracle = []
                for h, y in enumerate(held):
                    lower, stats = env[h]["response"].project(y)
                    oracle.append(lower)
                    worst = np.maximum(worst, stats)
                    runs += 1
            for (s, h, source), predictions in estimates.items():
                y = held[h]
                if group == 11:
                    predictions["oracle"] = oracle[h]
                    limit = abs(oracle[h] - y).mean()
                    if any(
                        abs(predictions[m] - y).mean() < limit - 1e-7
                        for m in (
                            "joint",
                            "scaled",
                            "static",
                            "response",
                            "linear_response",
                        )
                    ):
                        raise ArithmeticError("Oracle check failed")
                for m, p in predictions.items():
                    if m not in sums[s]:
                        sums[s][m] = np.zeros((n, 3, 2))
                    err = p - y
                    sums[s][m][i, h] += np.array([abs(err).mean(), (err**2).mean()]) / (
                        3 - s
                    )
        if (j + 1) % 50 == 0:
            print("Completed training subsets", j + 1, flush=True)
    if counts[0] != comb(n - 1, group) or len(weights[2]) != comb(n, group):
        raise ArithmeticError("Missing training sets")
    tables = {}
    for s in sizes:
        tables[str(s)] = {
            "mean_weight": np.mean(weights[s]),
            "sets_at_zero": np.sum(np.asarray(weights[s]) == 0),
            **method_table(sums[s], counts, group),
        }
    if group == 11:
        original = json.loads(aggregate.reference("flow_memory").read_text())["scores"]
        for k, other in (
            ("joint", "joint"),
            ("scalar", "direct"),
            ("arm_mean", "arm_mean"),
        ):
            for metric in ("mae", "mse"):
                if (
                    abs(tables["2"][metric]["means"][k] - original[other][metric])
                    > 1e-8
                ):
                    raise ArithmeticError("Unmatched reference score")
    return {
        "subsets": comb(n, group),
        "held_per_person": counts[0],
        "replays": runs,
        "max_checks_in_billionths": dict(zip(DIAGNOSTICS, worst * 1e9, strict=True)),
        "sources": tables,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    obs, _, kg, _ = read(args.bath)
    data = {
        "labs": ["rate of systemic appearance"],
        "units": ["g/min"],
        "people": len(obs),
        "minutes": TIMES,
        "conditions": ARMS,
        "training": {str(group): study(obs, kg, group) for group in SIZES},
    }
    aggregate.emit("flow_response", data, args.output)


if __name__ == "__main__":
    main()
