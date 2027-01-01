"""Check the day-five empirical transfer and the physical constraint it breaks.

The forecasts are fixed at 5aa9d6c8. Mean plasma points are summaries
for one group of 16 people. Their residuals are dependent.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import cohort_split as lock
from .cohort_korea import same
from .exposure_train import simplify

COMMIT = "5aa9d6c8d3124b8b3650bf87e47749416bb60a5e"
PIN = "1e0da62fe6c8b02066bdd0c1006eaa853a6c35c6f64491bd8c7e20757415a54e"
FILE = Path(__file__).with_suffix(".json")
BID = "Macha2015a_empagliflozin_EMP5.tsv"
SHA = "153e193844210721a30f0baa12a7d6d20098569e877398e440d2d02686f4d96f"
METHODS = ("periodic", "delay", "delay_extent", "twice")
CREDIT = "Macha et al. (2015), doi:10.1016/j.clinthera.2015.06.003. Study means curated by Alejandro, Elias, Babaeva and König (2026), doi:10.5281/zenodo.18480677. Converted units and derived projections. CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/"


def windows(t, y, guess):
    """The 12-hour endpoint belongs to the morning for point losses.
    It is also needed at the left boundary of the second integral.
    """

    def metrics(mask):
        e = (guess - y)[mask]
        z = np.argmax(abs(e))
        return {
            "n": len(e),
            "mae": np.mean(abs(e)),
            "bias": np.mean(e),
            "worst": e[z],
            "hour": t[mask][z],
        }

    return {
        "first": metrics(t <= 12.0),
        "evening": metrics(t > 12.0),
        "all": metrics(t >= 0.0),
        "profile": profile(t, guess),
    }


def profile(t, y):
    return {
        **lock.describe(y, t),
        "early_area": np.trapezoid(y[t <= 12], t[t <= 12]),
        "late_area": np.trapezoid(y[t >= 12], t[t >= 12]),
    }


def compare(t, y, base, delay):
    """Paired point comparison, plus post hoc perturbation diagnostics."""
    clock = t[t > 12.0]
    a, b = (np.abs(g - y)[t > 12.0] for g in (base, delay))
    delta = b - a
    loo = (delta.sum() - delta) / (len(delta) - 1)
    return {
        "difference": delta.mean(),
        "reduction_pct": 100 * (1.0 - b.mean() / a.mean()),
        "better": int(sum(delta < 0.0)),
        "worse_at": clock[delta > 0.0],
        "omit_one_min": loo.min(),
        "omit_one_max": loo.max(),
        # Each model is a positive linear average of Q with unit sum.
        # If Q and y move by epsilon, a residual moves by at most 2 epsilon.
        "uniform_perturbation_limit": -delta.mean() / 4.0,
    }


def matched(t, y):
    """Lower bound for a linear time-invariant nonnegative plasma kernel.

    At the same elapsed time after morning and evening, all earlier terms
    repeat, plus one more nonnegative term in the evening. This holds
    before a steady state, starting from no drug. At periodicity the two
    responses are equal. Use disjoint pairs, with special care at midnight.
    """
    t, y = np.asarray(t), np.asarray(y)
    if (
        t.ndim != 1
        or y.shape != t.shape
        or len(t) < 3
        or not np.isfinite(y).all()
        or not np.all(np.diff(t) > 0)
        or t[0] != 0
        or 12.0 not in t
        or t[-1] != 24.0
    ):
        raise ValueError("Expected a complete day with both event times")
    values = dict(zip(np.round(t, 8), y, strict=True))
    if len(values) != len(t):
        raise ValueError("Ambiguous resolution")
    pairs = []
    for time, early in values.items():
        later = round(time + 12.0, 8)
        if time < 12.0 and later in values:
            diff = early - values[later]
            pairs.append(
                {
                    "elapsed": time,
                    "gap": diff,
                    "finite_min": max(0.0, diff),
                    "periodic_min": abs(diff),
                }
            )
    # 0, 12, 24 have a common fitted value at periodicity. Trading one
    # endpoint off against another cannot beat the observed range in L1.
    anchors = [values[t] for t in (0.0, 12.0, 24.0)]
    total = sum(p["periodic_min"] for p in pairs[1:]) + max(anchors) - min(anchors)
    worst = max(pairs, key=lambda p: p["finite_min"])
    return {
        "pairs": pairs,
        "violations": sum(int(p["finite_min"] > 0) for p in pairs),
        "finite_floor": sum(p["finite_min"] for p in pairs) / len(t),
        "periodic_floor": total / len(t),
        "largest_gap": worst["finite_min"],
        "at": worst["elapsed"],
        "min_max_error": 0.5 * worst["finite_min"],
    }


def score(t, y, pred):
    if (
        t.shape != y.shape
        or not np.all(np.diff(t) > 0)
        or len(t[t > 12]) < 2
        or not np.isfinite(y).all()
        or y.min() <= 0
        or set(pred) != set(METHODS)
        or any(v.shape != t.shape or not np.isfinite(v).all() for v in pred.values())
    ):
        raise ValueError("Check times and forecasts")
    return {
        "observed": profile(t, y),
        "scores": {k: windows(t, y, guess) for k, guess in pred.items()},
        "comparison": compare(t, y, pred["periodic"], pred["delay"]),
        "post_hoc_constraint": matched(t, y),
    }


def frozen(t):
    lock.check(lock.FILE, PIN)
    values = lock.read()
    index = [values["hours"].index(float(v)) for v in t]
    return {k: np.asarray(values["forecasts"][k])[index] for k in METHODS}


def build(folder):
    q = lock.curve(folder / lock.QD, lock.QDSHA, "EMP10")
    t, y = lock.curve(folder / BID, SHA, "EMP5")
    pred = frozen(t)
    replay = lock.at(t, q, lock.inputs())
    if any(np.max(abs(replay[k] - v)) > 1e-8 for k, v in pred.items()):
        raise ValueError("Recomputed forecast differs from the published lock")
    return simplify(
        {
            "comparison_commit": COMMIT,
            "lock": PIN,
            "source": SHA,
            "credit": CREDIT,
            "hours": t,
            "plasma_ng_ml": y,
            **score(t, y, pred),
        }
    )


def read():
    d = json.loads(FILE.read_bytes())
    t = np.asarray(d["hours"])
    z = simplify(score(t, np.asarray(d["plasma_ng_ml"]), frozen(t)))
    if (
        d["comparison_commit"] != COMMIT
        or d["lock"] != PIN
        or d["source"] != SHA
        or d["credit"] != CREDIT
        or not same(z, {k: d[k] for k in z})
    ):
        raise ValueError("Check day-five scores")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path, nargs="?")
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.directory:
        cli.error("The public group mean files are required")
    if args.directory:
        result = build(args.directory)
        if args.write:
            with FILE.open("x") as handle:
                json.dump(result, handle, ensure_ascii=False, indent=2, allow_nan=False)
                handle.write("\n")
        if not same(result, read()):
            raise ValueError("Check replay against the source")
    data = read()
    print(data["comparison"])
    for k, s in data["scores"].items():
        print(
            k,
            *[round(s[a]["mae"], 4) for a in ("first", "evening", "all")],
            round(s["profile"]["area"], 4),
        )
    print({k: v for k, v in data["post_hoc_constraint"].items() if k != "pairs"})
