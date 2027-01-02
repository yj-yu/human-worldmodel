# SPDX-License-Identifier: MIT
"""An exploratory check of temporal resolution at fixed glucose."""

from __future__ import annotations

import argparse
import json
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

import numpy as np

import aggregate
import flow_bounds as fb
from flow_fit import TIMES
from flow_history import estimate
from flow_memory import read
from flow_memory_checks import change
from flow_memory_model import ARMS, BOTH, fit
from flow_response import DIAGNOSTICS, SIZES
from flow_response_model import TIME, envelope

METRICS = (
    "mae",
    "mse",
    "grams_vs_total",
    "grams_vs_trapezoid",
    "total_variation",
    "between_grid",
)


def interpolate(y):
    return np.interp(TIME, np.r_[0, TIMES], np.r_[0, y])


def errors(r, reference, total, trapezoid, *, replay):
    """One curve at a time. A replay rate at t describes [t,t+1)."""
    u = r[TIMES] if replay else r
    if u.shape != (12,) or not np.isfinite(r).all() or np.min(r) < 0:
        raise ValueError("Expected one nonnegative finite rate curve")
    e = u - reference
    line = interpolate(u)
    if replay:
        grams = r[:-1].sum()
        mask = TIME % 10 != 0
        deviation = abs(r[mask] - line[mask]).mean()
    else:
        grams = np.trapezoid(line)
        deviation = 0.0
    tv = abs(np.diff(r if replay else line)).sum()
    return np.array(
        [
            abs(e).mean(),
            (e * e).mean(),
            abs(grams - total),
            abs(grams - trapezoid),
            tv,
            deviation,
        ]
    )


def predict(f, rule, h, source, visits, coarse, fine):
    direct = rule.predict(h, source, visits)
    y = direct["shrunk"]
    r, checks = coarse.reconstruct(y)
    extended, validation = fine.reconstruct(y)
    c = fb.best_absolute(f.rate[h], y, f.bounds)
    if abs(extended[TIMES] - y).sum() > abs(r[TIMES] - y).sum() + 1e-7:
        raise ArithmeticError("A coarser fit improved the projection loss")
    simulation = {
        "scaled": c * f.nominal["rate"][h],
        "response": r,
        "flexible": extended,
    }
    return direct, simulation, np.maximum(checks, validation)


def summarize(group, sums, counts):
    if group not in SIZES or len(counts) != 12 or not np.all(counts == comb(11, group)):
        raise ArithmeticError("Unequal evaluation counts")
    previous = json.loads(aggregate.reference("flow_response").read_text())["training"][
        str(group)
    ]["sources"]["2"]
    rows = {}
    labels = [
        "response",
        "scaled",
        "raw",
        "scalar",
        "pointwise",
        "shrunk",
        "adjusted",
        "arm_mean",
    ]
    if group == 11:
        labels.append("flexible_oracle")
    for j, metric in enumerate(METRICS):
        val = {k: v[:, :, j] / counts[:, None] for k, v in sums.items()}
        if metric in ("mae", "mse"):
            for name in labels:
                if name == "flexible_oracle":
                    continue
                saved = previous[metric]["by_history"][name]
                np.testing.assert_allclose(val[name].mean(0), saved, atol=1e-8, rtol=0)
        data = {
            "mean": {k: v.mean() for k, v in val.items()},
            "by_history": {k: v.mean(0) for k, v in val.items()},
        }
        if metric not in ("total_variation", "between_grid"):
            data["flexible_minus"] = {
                k: change(val["flexible"], val[k]) for k in labels
            }
        rows[metric] = data
    return rows


def measure(group, obs, kg, totals):
    worst = np.zeros(len(DIAGNOSTICS))
    counts = np.zeros(12, dtype=int)
    sums = {}
    for j, subset in enumerate(combinations(range(12), group)):
        ids = list(subset)
        train = obs[ids]
        f = fit(train, kg[ids])
        rule = estimate(train[:, :, 0], 2)
        models = [(envelope(f, h), envelope(f, h, sampled=True)) for h in range(3)]
        for i in sorted(set(range(12)) - set(ids)):
            counts[i] += 1
            for h, source in enumerate(BOTH):
                coarse, fine = models[h]
                direct, sim, checks = predict(
                    f, rule, h, source, obs[i, list(source), 0], coarse, fine
                )
                worst = np.maximum(worst, checks)
                y = obs[i, h, 0]
                if group == 11:
                    r, checks = fine.reconstruct(y)
                    sim["flexible_oracle"] = r
                    worst = np.maximum(worst, checks)
                    err = abs(r[TIMES] - y).mean()
                    if any(err > abs(x[TIMES] - y).mean() + 1e-7 for x in sim.values()):
                        raise ArithmeticError("Hindsight loss exceeded feasible loss")
                for key, v in (direct | sim).items():
                    if key not in sums:
                        sums[key] = np.zeros((12, 3, len(METRICS)))
                    sums[key][i, h] += errors(
                        v,
                        y,
                        totals["total"][i, h],
                        totals["trapezoid"][i, h],
                        replay=key in sim,
                    )
        if (j + 1) % 50 == 0:
            print("Completed subsets", j + 1, flush=True)
    return {
        "subsets": comb(12, group),
        "per_person": counts[0],
        "checks_in_billionths": dict(zip(DIAGNOSTICS, worst * 1e9, strict=True)),
        "results": summarize(group, sums, counts),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    obs, totals, kg, _ = read(args.bath)
    data = {
        "labs": METRICS,
        "units": ["g/min", "g^2/min^2", "g", "g", "g/min", "g/min"],
        "people": 12,
        "conditions": ARMS,
        "minutes": TIMES,
        "sources": 2,
        "training": {str(g): measure(g, obs, kg, totals) for g in SIZES},
    }
    aggregate.emit("flow_schedule", data, args.output)


if __name__ == "__main__":
    main()
