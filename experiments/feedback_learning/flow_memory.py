# SPDX-License-Identifier: MIT
"""Test a personal correction in a glucose-equivalent family."""

from __future__ import annotations

import argparse
import json
import os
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
import records
from flow_bounds import best_absolute
from flow_fit import DESIGN, ROOT, TIMES, model
from flow_memory_checks import change, compare_conditions, exchange
from flow_memory_model import ARMS, BOTH, CHOICES, fit


def read(folder):
    from openpyxl import load_workbook
    from tools.evidence import glucose_transit_study as study

    folder = records.external(folder)
    obs, totals = study.measurements(folder)
    groups = study.bath.load(folder)
    book = load_workbook(folder / "bath.xlsx", read_only=True, data_only=True)
    try:
        labels = [r[3] for r in book["Sheet1"].iter_rows(max_row=3, values_only=True)]
    finally:
        book.close()
    if labels[1:] != ["BM", "kg"]:
        raise ValueError("Body mass label or unit changed")
    available = {}
    for h in ARMS:
        available[h] = sum(
            type(r[3]) in (int, float) and np.isfinite(r[3]) and r[3] > 0
            for r in groups[h]
        )
    if list(available.values()) != [12, 0, 0]:
        raise ValueError("Source mass availability changed")
    mass = np.array([r[3] for r in groups["BR"]], dtype=float)
    reference = json.loads(aggregate.reference("flow_fit").read_text())
    if aggregate.numeric(obs) != reference["source"]:
        raise ValueError("Different observed curves")
    return obs, totals, mass, available


def endpoints(f):
    # This is the joint fit used for personal transfer, distinct from the
    # earlier concentration-only fit. Average histories before aggregation.
    rows = {}
    for name, c in (("low", f.bounds.low), ("high", f.bounds.high)):
        coefs = fb.admissible(f.theta, c)
        ledger = fb.ledger(coefs, DESIGN, model.DRINK)
        np.testing.assert_allclose(
            ledger["glucose"], f.nominal["glucose"], atol=1e-9, rtol=0
        )
        np.testing.assert_allclose(
            ledger["appeared"], c * f.nominal["appeared"], atol=1e-9, rtol=0
        )
        rows[name] = np.stack([ledger[k].mean(0) for k in ("glucose", "appeared")])
    return np.stack([rows["low"], rows["high"]])


def mean_trajectories(study):
    x = np.mean(np.stack(study), axis=0)
    return {
        case: dict(zip(("glucose", "appeared"), z, strict=True))
        for case, z in zip(("low", "high"), x, strict=True)
    }


def predictions(obs, mass):
    # Fix the accumulation order even if the input is a transposed view.
    obs = np.ascontiguousarray(obs, dtype=float)
    n = len(obs)
    y = obs[:, :, 0, :]
    methods = ("joint", "arm_mean", "direct", "hindsight", *CHOICES)
    preds = {k: np.full_like(y, np.nan) for k in methods}
    grams = {k: np.full(y.shape[:2], np.nan) for k in ("joint", *CHOICES)}
    bounds = {k: [0, 0] for k in CHOICES}
    single = np.full((n, 3, 3, len(TIMES)), np.nan)
    checks = np.zeros(4)
    curves = []
    for i, held in enumerate(obs):
        f = fit(np.delete(obs, i, axis=0), np.delete(mass, i))
        curves.append(endpoints(f))
        preds["joint"][i] = f.rate
        preds["arm_mean"][i] = f.means[:, 0]
        grams["joint"][i] = f.nominal["appeared"][:, -1]
        for h, source in enumerate(BOTH):
            visits = held[list(source)]
            preds["direct"][i, h] = f.empirical(h, source, visits)
            for m, fields in CHOICES.items():
                if 2 in fields and h == 0:
                    continue
                p, c = f.predict(
                    h, source, visits, variable=m, mass=mass[i] if 2 in fields else None
                )
                preds[m][i, h] = p
                grams[m][i, h] = grams["joint"][i, h] * c
                bounds[m][0] += int(c <= f.bounds.low + 1e-10)
                bounds[m][1] += int(c >= f.bounds.high - 1e-10)
                checks = np.maximum(checks, f.check(h, c))
            for s in source:
                p, c = f.predict(h, (s,), held[[s]])
                single[i, s, h] = p
                checks = np.maximum(checks, f.check(h, c))
        # Uses target values. Never used to estimate or select a feasible prediction.
        oracle = best_absolute(f.rate, y[i], f.bounds)
        preds["hindsight"][i] = oracle[:, None] * f.rate
    for group in (grams, preds):
        for name, z in group.items():
            expected = np.ones(z.shape, bool)
            if name in ("mass", "mass_rate"):
                expected[:, 0] = False
            if not np.array_equal(expected, np.isfinite(z)) or np.any(z[expected] < 0):
                raise ArithmeticError("Prediction mask or sign error")
    return preds, grams, single, bounds, checks, curves


def stat(p, y):
    err = p - y
    return {
        "mae": abs(err).mean(),
        "mse": np.mean(err**2),
        "mae_by_condition": abs(err).mean(axis=(0, 2)),
    }


def assess(obs, totals, preds, grams, single):
    y = obs[:, :, 0]
    reference = json.loads(
        (ROOT / "tools/evidence/glucose_transit_results.json").read_text()
    )
    earlier = reference["bath"]["rate"]["scores"]
    scores = {k: stat(p, y) for k, p in preds.items() if k not in ("mass", "mass_rate")}
    for key in ("joint", "arm_mean"):
        if abs(scores[key]["mae"] - earlier[key]["mae"]) > 1e-6:
            raise ArithmeticError("Different population fit")
    for name in ("rate", "glucose", "joint"):
        gap = (abs(preds[name] - y) - abs(preds["hindsight"] - y)).mean(-1)
        if gap.min() < -1e-10:
            raise ArithmeticError("Hindsight bound failed")

    def pair(a, b, subset=slice(None)):
        l = abs(preds[a][:, subset] - y[:, subset])
        r = abs(preds[b][:, subset] - y[:, subset])
        return {"mae": change(l, r), "mse": change(l * l, r * r)}

    shared = [("rate", k) for k in ("joint", "arm_mean", "glucose", "direct")]
    shared.append(("glucose", "joint"))
    shared.append(("direct", "hindsight"))
    controls = [
        ("rate", "mass"),
        ("mass", "joint"),
        ("mass_rate", "mass"),
        ("mass_rate", "rate"),
    ]
    full = {a + "_minus_" + b: pair(a, b) for a, b in shared}
    full["rate_minus_joint_by_condition"] = {
        h: pair("rate", "joint", i) for i, h in enumerate(ARMS)
    }
    exercise = {a + "_minus_" + b: pair(a, b, slice(1, None)) for a, b in controls}
    single_errors = {}
    for h, source in enumerate(BOTH):
        base = abs(preds["joint"][:, h] - y[:, h])
        for s in source:
            alt = abs(single[:, s, h] - y[:, h])
            single_errors[ARMS[s] + "_to_" + ARMS[h]] = {
                "mae": alt.mean(),
                "minus_joint": change(alt, base),
            }
    integrated = {}
    for key, target in totals.items():
        err = {m: abs(grams[m] - target) for m in ("joint", "rate", "glucose")}
        integrated[key] = {
            "mae": {k: v.mean() for k, v in err.items()},
            "rate_minus_joint": change(err["rate"], err["joint"]),
        }
    return {
        "scores": scores,
        "contrasts": full,
        "grams": integrated,
        "exercise": {
            "scores": {k: stat(p[:, 1:], y[:, 1:]) for k, p in preds.items()},
            "contrasts": exercise,
        },
        "single_source": single_errors,
        "change_of_condition": compare_conditions(y, preds["joint"], single),
    }


def report(folder):
    obs, totals, mass, count = read(folder)
    preds, grams, single, bounds, checks, curves = predictions(obs, mass)
    return {
        "labs": ["exogenous appearance", "cumulative appearance"],
        "units": ["g/min", "g"],
        "conditions": ARMS,
        "minutes": TIMES,
        "people": len(obs),
        "joint_envelope": mean_trajectories(curves),
        "mass_entries": count,
        "locked_input": aggregate.numeric(obs),
        "digest": aggregate.numeric(np.stack(list(preds.values()))),
        "bounds_low_high": bounds,
        "max_checks_in_trillionths": dict(
            zip(("mass", "glucose", "rate", "cumulative"), checks * 1e12, strict=True)
        ),
        **assess(obs, totals, preds, grams, single),
        "links": exchange(obs, mass),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bath", type=Path, required=True)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    aggregate.emit("flow_memory", report(args.bath), args.output)


if __name__ == "__main__":
    main()
