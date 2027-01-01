"""Compare locked changes and threshold rates with separate PIONEER 2 estimands."""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path

import numpy as np

from . import cohort_pioneer as p
from . import cohort_pioneer_outcomes as observed
from . import cohort_pioneer_sources as src
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
VARIANTS = ("raw", "same_female_share", "standardized")
MAIN = ("simulated", "adjusted")
LABELS = ("26", "26_without_rescue", "52")


def gap_bounds(first, second, lo, hi):
    """Exact range of |second - y| minus |first - y| on [lo,hi]."""
    if not all(math.isfinite(x) for x in (first, second, lo, hi)) or hi < lo:
        raise ValueError("Invalid forecast interval")
    pts = [lo, hi, *(x for x in (first, second) if lo < x < hi)]
    diffs = [abs(second - y) - abs(first - y) for y in pts]
    return {"lo": min(diffs), "hi": max(diffs)}


def comparison(measure, guess):
    n = measure["n"]
    y = measure["mean"]
    first, second = (guess[k] for k in MAIN)
    unit = 0.5 * 10.0 ** (-measure["digits"])
    half = 1.96 * measure["sd"] / math.sqrt(n)
    rounding = gap_bounds(first, second, y - unit, y + unit)
    return {
        "n": n,
        "observed": y,
        "sd": measure["sd"],
        "mean_lo": y - half,
        "mean_hi": y + half,
        "round_lo": y - unit,
        "round_hi": y + unit,
        "errors": {k: guess[k] - y for k in p.FIT},
        "absolute": {k: abs(guess[k] - y) for k in p.FIT},
        "adjusted_minus_simulated": abs(second - y) - abs(first - y),
        "rounding": rounding,
        "uncertainty": gap_bounds(first, second, y - half, y + half),
        "rounding_stable": rounding["lo"] > 0 or rounding["hi"] < 0,
    }


def targets(t, d, assigned):
    result = {}
    for level in ("7.0", "6.5"):
        c = t[level]
        n, yes, no = c["n"], c["yes"], c["no"]
        if not (0 < n <= assigned and min(yes, no) >= 0 and yes + no == n):
            raise ValueError("Check target denominator")
        y = 100 * yes / n
        e = {k: 100 * d["target"][level][k] - y for k in p.FIT}
        result[level] = {
            "yes": yes,
            "n": n,
            "observed": y,
            "all_missing_fail": 100 * yes / assigned,
            "all_missing_pass": 100 * (yes + assigned - n) / assigned,
            "errors": e,
            "absolute": {k: abs(v) for k, v in e.items()},
        }
    return result


def registry(r, arm, total):
    a1c = {k: comparison(r["a1c"][k], arm["visits"][k[:2]]) for k in LABELS}
    binary = {}
    glucose = {}
    for week in ("26", "52"):
        d = arm["visits"][week]
        c = r["fpg"][week]
        y = c["mean"] * p.response.MM
        glucose[week] = {
            "n": c["n"],
            "observed": y,
            "simulated": d["fpg"],
            "error": d["fpg"] - y,
        }
        binary[week] = targets(r["targets"][week], d, total)
    mean_abs = {
        k: sum(v["absolute"][k] for pair in binary.values() for v in pair.values()) / 4
        for k in p.FIT
    }
    return {
        "a1c": a1c,
        "fpg": glucose,
        "targets": binary,
        "mean_target_error": mean_abs,
    }


def cell_loss(y, q, ordered):
    """Center within one family only. Cells represent overlapping partitions."""
    y = np.asarray(y, dtype=float)
    q = np.asarray(q, dtype=float)
    if y.shape != q.shape or y.ndim != 1 or len(y) < 2 or not np.isfinite([y, q]).all():
        raise ValueError("Need all printed values and forecasts")
    err = q - y
    result = {
        "errors": err,
        "mae": np.abs(err).mean(),
        "centered_mae": np.abs(err - err.mean()).mean(),
        "flat_centered_mae": np.abs(y - y.mean()).mean(),
    }
    if ordered:
        result["observed_first_minus_last"] = y[0] - y[-1]
        result["model_first_minus_last"] = q[0] - q[-1]
    return result


def group_scores(forecast, outcomes, variant):
    if variant not in VARIANTS:
        raise ValueError("Unknown comparison")
    scores = {}
    for family, observations in outcomes.items():
        if variant == "standardized" and family == "a1c":
            continue
        field = "standardized" if variant == "standardized" else "predicted"
        rows = forecast[
            "same_female_share" if variant == "same_female_share" else "groups"
        ][family]
        y = [v["change"] for v in observations["rows"]]
        scores[family] = {
            key: cell_loss(y, [d[field][key] for d in rows], family in p.CUTS)
            for key in p.FIT
        }
    means = {
        k: {
            loss: float(np.mean([r[k][loss] for r in scores.values()]))
            for loss in ("mae", "centered_mae", "flat_centered_mae")
        }
        for k in p.FIT
    }
    return {"cells": scores, "average": means}


def score():
    source = observed.read()
    forecast = p.read()
    info = src.read()
    r = source["registry"]
    total = info["active"]["n"]
    return simplify(
        {
            "precommit": observed.COMMIT,
            "forecast": observed.DIGEST,
            "outcomes": sha256(observed.FILE.read_bytes()).hexdigest(),
            "main": registry(r, forecast["main"], total),
            "sensitivity": {
                key: registry(r, v, total) for key, v in forecast["sensitivity"].items()
            },
            "groups": {
                k: group_scores(forecast, source["week52_on_treatment"], k)
                for k in VARIANTS
            },
        },
        8,
    )


def read():
    return json.loads(FILE.read_bytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = score()
    if args.write:
        FILE.write_text(
            json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        )
    if data != read():
        raise ValueError("Recheck the PIONEER 2 comparison")
    print("Week 26 gain", data["main"]["a1c"]["26"]["adjusted_minus_simulated"])
    for key, loss in data["groups"]["raw"]["average"].items():
        print(key, loss["mae"], loss["centered_mae"])
