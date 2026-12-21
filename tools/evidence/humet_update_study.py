"""Evaluate how much of a new measurement enters a later forecast.

Local pinned HuMet files only. Compare against the prior elementary endpoints.
No individual-level data leave the analysis.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from functools import cache
from itertools import product
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_update as u
else:
    import humet_update as u

m = u.m
prior = u.study
PLAN = "7f6ad178e2859bd658ecbe85d8b197a94d6fb92d"
OUTPUT = Path(__file__).with_name("humet_update_results.json")
SEED = 221226
DRAWS = 10_000


def scores(target, predicted):
    """Participant, visit, horizon after update, assay."""
    diff = predicted - target
    error = u.gap(diff)
    return {
        "mae": abs(error).mean((0, 1)),
        "visits_mae": abs(diff).mean((0, 2)),
        "visits_hourly_mae": abs(diff).mean(0),
        "bias": error.mean(0),
        "hours": abs(error).mean(0),
        "predicted": u.gap(predicted).mean(0),
    }


def paired(target, issued, now):
    baseline = abs(u.gap(issued - target)[:, :, 0]).mean(1)
    diff = abs(u.gap(now - target)[:, :, 0]).mean(1) - baseline
    rng = np.random.default_rng(SEED)
    resample = diff[rng.integers(len(diff), size=(DRAWS, len(diff)))].mean(1)
    return {
        **prior.stat.paired(diff),
        "fixed_interval": np.percentile(resample, [2.5, 97.5]),
        "resamples": DRAWS,
        "seed": SEED,
    }


def strategy(a, target, w, folds, name):
    predicted = u.reissue(a, w, 1.0)
    gains = {
        k: np.array([r.gains[name][k] for r in folds])[:, None]
        for k in ("paired", "level")
    }
    result = {}
    for key, mix in {"preserve": 0.0, "half": 0.5, "replace": 1.0, **gains}.items():
        trial = u.reissue(a, w, mix)
        out = trial.corrected
        line = predicted.original + np.asarray(mix).reshape(-1, 1, 1, 1) * (
            predicted.corrected - predicted.original
        )
        result[key] = {
            "gain_range": np.quantile(mix, [0, 0.5, 1]),
            "gain_mean": np.mean(mix),
            "negative": (trial.raw < 0).sum((0, 1)),
            "interpolation_max": np.max(abs(line - out), axis=(0, 1, 2)),
            "against_preserve": paired(target, predicted.original, out),
            **scores(target, out),
        }
    return result


def channels(a, w, target):
    """All masks in G, I, L order. Decompose the full replacement by source.

    Each step's nonnegative correction enters once, at that step, then
    propagates through the current-state rows just like a measurement.
    """
    all_data = [u.reissue(a, w, float(k)) for k in (0, 1)]
    initial, complete = all_data
    subsets = {}
    for mask in product([0, 1], repeat=3):
        key = "".join(map(str, mask))
        trial = u.reissue(a, w, np.broadcast_to(mask, (len(a), 3)))
        subsets[key] = {
            **scores(target, trial.corrected),
            "change": u.gap(trial.corrected - initial.corrected).mean(0),
            "negative": (trial.raw < 0).sum((0, 1)),
        }
    # Row-vector convention. Divide each input and restore each output scale.
    linear = w[:, 1:4] * m.SCALE[None, None, :] / m.SCALE[None, :, None]
    innovation = u.gap(complete.reading - complete.first)
    per_input = innovation[:, :, None] * np.eye(3)
    clipping = np.zeros_like(innovation)
    records = []
    for step in range(3):
        per_input = per_input @ linear
        extra = u.gap(
            (complete.corrected - complete.raw) - (initial.corrected - initial.raw)
        )[:, step]
        clipping = (clipping[:, None] @ linear)[:, 0] + extra
        computed = per_input.sum(1) + clipping
        actual = u.gap(complete.corrected - initial.corrected)[:, step]
        np.testing.assert_allclose(computed, actual, rtol=0, atol=1e-9)
        records.append(
            {
                "hour": step + 2,
                "from_channels": per_input.mean(0),
                "floor": clipping.mean(0),
                "total": actual.mean(0),
            }
        )
    return {
        "observed_gap_at_1": u.gap(complete.reading).mean(0),
        "original_gap_at_1": u.gap(complete.first).mean(0),
        "innovation_gap": innovation.mean(0),
        "mean_state_rows": linear.mean(0),
        "positive_entries": (linear > 0).sum(0),
        "masks": subsets,
        "attribution": records,
    }


def agreement(results):
    prev = json.loads(prior.OUTPUT.read_bytes())["memory"]
    for k in ("hourly", "trajectory"):
        for name, key in (
            ("before_correction", "preserve"),
            ("after_correction", "replace"),
        ):
            r = results[k][key]
            for prev_field, field in [
                ("mae", "mae"),
                ("bias", "bias"),
                ("hourly_mae", "hours"),
                ("predicted", "predicted"),
            ]:
                np.testing.assert_allclose(
                    prev[name][prev_field][k], r[field], rtol=0, atol=1e-7
                )
    return True


def study(a):
    bank = u.Bank.from_data(a)
    logs = []

    @cache
    def fit(exclude):
        weights, state = bank.train(exclude)
        logs.append((weights, state))
        return weights, state

    n = len(a)
    folds = [u.outer(a, i, fit) for i in range(n)]
    if len(logs) != n * (n + 1) // 2:
        raise ArithmeticError("Every outer and inner split must be visited")
    w = {k: np.stack([row.weights[k] for row in folds]) for k in u.METHODS}
    target = u.truth(a)
    report = {k: strategy(a, target, w[k], folds, k) for k in u.METHODS}
    checks = {}
    for tag, entries in (
        ("outer", [(q.weights, q.logs) for q in folds]),
        ("all", logs),
    ):
        rows = {k: np.stack([r[k] for r, _ in entries]) for k in u.METHODS}
        checks[tag] = {
            "n": len(entries),
            "radii": prior.stat.stability(rows),
            "training": {
                key: prior.report_fits({key: rows[key]}, [f[key] for _, f in entries])
                for key in ("trajectory", "restart")
            },
        }
    fit.cache_clear()
    return prior.prior.clean(
        {
            "plan": PLAN,
            "release": m.data.RELEASE,
            "participants": n,
            "previous_sha256": hashlib.sha256(prior.OUTPUT.read_bytes()).hexdigest(),
            "endpoints_match": agreement(report),
            "training": checks,
            "target": u.gap(target).mean(0),
            "primary": report["trajectory"]["paired"]["against_preserve"],
            "forecasts": report,
            "trajectory_channels": channels(a, w["trajectory"], target),
        }
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = study(m.data.load(args.folder))
    if args.check:
        if json.loads(OUTPUT.read_bytes()) != result:
            raise SystemExit("Update results changed")
    else:
        OUTPUT.write_text(prior.prior.format_json(result) + "\n")
    print(json.dumps(result["primary"]))
    for name, c in result["training"]["all"]["training"].items():
        print(name, c["n"], "fits,", c["unconverged"], "unconverged")


if __name__ == "__main__":
    main()
