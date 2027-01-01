"""Independent food, formulation and arrival-time scores, round two."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_combination as read
from . import exposure_marks as marks
from . import exposure_model as m
from . import exposure_repair as repair
from .exposure_train import simplify

FIT = "16aead430cfe283a9e4843071e65d3921bdf10cb"
TARGET = Path(__file__).with_name("exposure_comparison.json")
METHODS = ("exchange", "alternate", "single", "rule", "curve", "summary")


def averages(rows, weights=None):
    return {
        k: float(np.average([r[k] for r in rows], weights=weights)) for k in rows[0]
    }


def endpoints(data, rows, weights=None):
    """First average within each trial, then between trials."""
    result = {}
    for name in METHODS:
        trial = []
        for arms in rows.values():
            contrasts = []
            for item in arms:
                pred = data["arms"][item["meal"]]["per_mg"][name]
                ratios = {k: pred[k] * item["mg"] / item[k] for k in ("auc", "peak")}
                delta = {
                    "peak_given_auc_pct": 100.0
                    * abs(ratios["peak"] / ratios["auc"] - 1.0)
                }
                for k, v in ratios.items():
                    delta[k] = abs(np.log(v))
                    delta[k + "_bias"] = np.log(v)
                    delta[k + "_pct"] = 100 * abs(v - 1)
                if "tmax" in item and "tmax" in pred:
                    delta["tmax_h"] = abs(pred["tmax"] - item["tmax"])
                    delta["half_h"] = abs(pred["half"] - item["half"])
                contrasts.append(delta)
            trial.append(averages(contrasts))
        x = averages(trial, weights)
        for k in ("auc", "peak", "auc_bias", "peak_bias"):
            x[k] = np.exp(x[k])
        result[name] = x
    return result


def eval_curves(i, lock, old, pk, observed_auc):
    meal = "fast" if i == 0 else "fed"
    dose = read.DOSE[i]
    t, obs, u, pair, test = marks.decode(i).T
    predictions = {}
    for k, model in old.items():
        spec, f = model.formulation(meal)
        predictions[k] = m.concentration(spec, t, dose * f)
    predictions["curve"] = m.concentration(
        pk[meal], t, dose * lock["arms"][meal]["extent"]
    )

    def scores(truth, multipliers=None):
        valid = np.isfinite(truth)
        peak = np.max(truth[valid])
        early = valid & (t <= 1.0)
        ok = valid & (t >= 0.5) & (truth >= 2.0)
        out = {}
        for name, values in predictions.items():
            y = values if multipliers is None else values * multipliers[name]
            e = abs(y - truth)
            out[name] = {
                "normalized": np.mean(e[valid]) / peak,
                "early": np.mean(e[early]) / peak,
                "mae": np.mean(e[valid]),
                "early_mae": np.mean(e[early]),
                "log": np.mean(abs(np.log(y[ok] / truth[ok]))),
            }
        return out

    ref = np.isfinite(obs)
    known = {
        k: observed_auc / (dose * lock["arms"][meal]["per_mg"][k]["auc"])
        for k in predictions
    }
    record = {
        "known_auc": scores(obs, known),
        "time": t,
        "reference": [float(x) if np.isfinite(x) else None for x in obs],
        "test": test,
        "reference_points": int(sum(ref)),
        "early_points": int(sum(ref & (t <= 1.0))),
        "log_points": int(sum(ref & (obs >= 2.0) & (t >= 0.5))),
        "scores": scores(obs),
        "pair": scores(pair),
        "low": scores(np.maximum(0.0, obs - u)),
        "high": scores(obs + u),
    }
    return record


def pooled(records, kind, weights):
    out = {}
    for k in records[0][kind]:
        row = averages([x[kind][k] for x in records], weights)
        row["aafe"] = np.exp(row.pop("log"))
        out[k] = row
    return out


def areas(points):
    """Linear or linear-up/log-down check on the visible test formulation."""
    t, c = points[:, 0], points[:, 4]
    x = np.r_[0.0, c[:-1]]
    dt = t - np.r_[0.0, t[:-1]]
    linear = dt * (x + c) * 0.5
    decline = (c > 0) & (x > c)
    mixed = linear.copy()
    mixed[decline] = (
        dt[decline] * (x[decline] - c[decline]) / np.log(x[decline] / c[decline])
    )
    return {
        "linear": sum(linear),
        "mixed": sum(mixed),
        "last3_difference": sum((linear - mixed)[-3:]),
    }


def case(data, arm):
    row = arm.copy()
    if arm["meal"] is not None:
        est = data["arms"][arm["meal"]]["per_mg"]["summary"]
        for k in ("auc", "peak"):
            row[k + "_ratio"] = est[k] * arm["mg"] / arm[k]
        row["peak_given_auc_ratio"] = row["peak_ratio"] / row["auc_ratio"]
    return row


def run(folder, registry):
    lock, pks = repair.load()
    old = m.load()[1]
    rec = read.studies(registry)
    mx, met = read.article(folder)
    ir = read.registry(rec, read.IR)
    xr = read.registry(rec, read.XR)
    unknown = read.registry(rec, read.UNKNOWN)
    marks.verify(folder)
    # The two Mexican papers have shared procedures. Weight by article.
    weights = [4, 1, 1, 1, 1]
    times = {
        k: eval_curves(i, lock, old, pks, mx[k][0]["auc"])
        for i, k in enumerate(read.STUDIES)
    }
    experiments = {
        "primary": endpoints(lock, mx, weights),
        "by_study": endpoints(lock, mx),
        "immediate": endpoints(lock, ir),
        "extended": endpoints(lock, xr),
    }
    # NCT01975220 protocol text conflicts with its low-strength
    # results label. Re-score without both of those arms.
    experiments["extended_strict"] = endpoints(
        lock, {k: (arms[:4] if k == "NCT01975220" else arms) for k, arms in xr.items()}
    )
    # Use both extremes of food state as sensitivity for the unlabelled trial.
    for meal in ["fast", "fed"]:
        experiments["unknown_as_" + meal] = endpoints(
            lock, {k: [{**a, "meal": meal} for a in v] for k, v in unknown.items()}
        )
    all_arms = mx | ir | xr | unknown
    return simplify(
        {
            "fit": FIT,
            "arms": {k: [case(lock, x) for x in arms] for k, arms in all_arms.items()},
            "metformin": met,
            "experiments": experiments,
            "times": times,
            "trajectories": {
                kind: pooled(list(times.values()), kind, weights)
                for kind in ("scores", "pair", "low", "high", "known_auc")
            },
            "equal_trial": pooled(list(times.values()), "scores", None),
            "test_areas": {
                k: areas(marks.decode(i)) for i, k in enumerate(read.STUDIES)
            },
        },
        n=8,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("registry", type=Path)
    p.add_argument("--out", type=Path, default=TARGET)
    args = p.parse_args()
    r = run(args.folder, args.registry)
    args.out.write_text(json.dumps(r, indent=2, allow_nan=False) + "\n")
    for name, ex in r["experiments"].items():
        print(
            name,
            [
                (k, round(v["auc"], 3), round(v["peak"], 3))
                for k, v in ex.items()
                if k in ("exchange", "rule", "summary")
            ],
        )
    for k, v in r["trajectories"]["scores"].items():
        print(k, round(v["normalized"], 4), round(v["early"], 4), round(v["aafe"], 4))


if __name__ == "__main__":
    main()
