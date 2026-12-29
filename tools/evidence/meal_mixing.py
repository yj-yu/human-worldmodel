"""Sensitivity to same-bin mixing under MEAL_MIXING_PLAN.md.

All probability statements refer to a random unit of marked mass reaching a
fixed synthetic sample, never to a person. The interval uses only the two
marginal vectors plus common proportional loss and the diagonal restriction.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from . import meal_dwell as study
from .meal_dwell_reconstruction import WIDTHS, coarsen, rebuild

OUTPUT = Path(__file__).with_name("meal_mixing_results.json")
MEASURES = ("radius", "diagonal_gap", "joint_tv", "delay_tv", "max_tail_error")
CLASSES = ("at_least_half", "below_half", "ambiguous")


def envelope(entry, renal):
    """Return Q and the diagonal lower limits in input mass units, B as share."""
    q = rebuild(entry, renal)
    a, b = np.asarray(entry, float), np.asarray(renal, float)
    if not a.sum() > 0:
        raise ValueError("Empty sample")
    opening = np.maximum(0, np.r_[0.0, np.cumsum(a - b)[:-1]])
    floor = np.maximum(0, b - opening)
    radius = float(np.maximum(0, q.diagonal() - floor).sum() / a.sum())
    return q, floor, radius


def tails(p):
    """Return T(k) for all k from zero through the impossible last delay n."""
    return np.r_[np.cumsum(p[::-1])[::-1], 0.0]


def calls(tail):
    # E[(D-k)+] = sum of tails at strictly larger thresholds.
    return np.cumsum(tail[1:][::-1])[::-1]


def audit(pairs):
    """Check a single observed matrix and the proposed inequalities."""
    mass = pairs.sum()
    a, b = pairs.sum(axis=1), pairs.sum(axis=0)
    q, floor, radius = envelope(a, b)
    s, m = pairs.diagonal(), q.diagonal()
    tol = study.TIE
    if np.min(s - floor) < -tol * mass or np.max(s - m) > tol * mass:
        raise ValueError("Same-bin restriction violated")
    if np.abs(rebuild(a, b, s) - pairs).sum() > tol * mass:
        raise ValueError("Incompatible with proportional loss")
    gap = float((m - s).sum() / mass)
    first, second = [study.distribution(z) / mass for z in (pairs, q)]
    joint = float(np.abs(pairs - q).sum() / (2 * mass))
    delay = float(np.abs(first - second).sum() / 2)
    if (
        gap < -tol
        or gap > radius + tol
        or gap > delay + tol
        or delay > joint + tol
        or joint > 2 * gap + tol
    ):
        raise ArithmeticError("Total variation bound")
    t, u = tails(first), tails(second)
    error = float(np.abs(t - u).max())
    if max(abs(error - gap), abs(t[1] - u[1] - gap)) > tol:
        raise ArithmeticError("Tail equality")
    diff = calls(t) - calls(u)
    if abs(diff[0]) > 1e-7 or diff.max() > 1e-7:
        raise ArithmeticError("Convex order")
    return (
        {
            "radius": radius,
            "diagonal_gap": gap,
            "joint_tv": joint,
            "delay_tv": delay,
            "max_tail_error": error,
            "ks_residual": abs(error - gap),
            "max_call_excess": max(0.0, float(diff.max())),
            "mean_error": abs(float(diff[0])),
        },
        t,
        u,
    )


def interval(radius, center, low, high):
    """Intersect a conservative interval with the ordered extrema."""
    if not (0 <= low <= high <= 1 and 0 <= radius <= 1 + study.TIE and 0 <= center <= 1 + study.TIE):
        raise ValueError("Invalid interval")
    a, b = max(low, center - radius), min(high, center + radius)
    if a > b + study.TIE:
        raise ArithmeticError("Incompatible intervals")
    return min(a, b), b


def evaluate(cases):
    rows = []
    for case in cases:
        n = len(case["proof"]["minutes"])
        pairs = np.zeros((n, n))
        j, i = np.tril_indices(n)
        pairs[i, j] = case["dwell"]["cells"]
        if abs(pairs.sum() - case["marked"]) > 2e-7:
            raise ValueError("Invalid mass")
        for width in WIDTHS:
            metrics, target, entropy = audit(coarsen(pairs, width))
            row = {k: case[k] for k in study.LABEL}
            if width == 1:
                for d, raw in zip(study.STEPS, case["dwell"]["tails"], strict=True):
                    low, high = raw["low"], raw["high"]
                    mid, actual = float(entropy[d]), float(target[d])
                    lo, hi = interval(metrics["radius"], mid, low, high)
                    label = study.classify(lo, hi)
                    if not (
                        lo - study.TIE <= actual <= hi + study.TIE
                        and abs(raw["actual"] - actual) < study.TIE
                    ):
                        raise ArithmeticError("Coverage")
                    if label != "ambiguous" and label != study.classify(actual, actual):
                        raise ArithmeticError("Decision changed")
                    fields = {
                        "raw_low": low,
                        "raw_high": high,
                        "raw_width_pp": (high - low) * 100,
                        "raw_class": study.classify(low, high),
                        "entropy": mid,
                        "actual": actual,
                        "low": lo,
                        "high": hi,
                        "width_pp": (hi - lo) * 100,
                        "class": label,
                    }
                    row.update({f"{k}_{d}": v for k, v in fields.items()})
            rows.append({**row, "width": width, **metrics})
    return rows


def summary(rows):
    whole = [r for r in rows if r["part"] == "all"]
    result = {"cases": len(rows) // len(WIDTHS), "checks": {}}
    for name in ("ks_residual", "max_call_excess", "mean_error"):
        result["checks"][name] = max(r[name] for r in rows)
    for key, domain in (("all", whole), ("within_range", [r for r in whole if r["grams"] < 300])):
        record = {}
        for width in WIDTHS:
            subset = [r for r in domain if r["width"] == width]
            data = {"n": len(subset), **{k: study.span([r[k] for r in subset]) for k in MEASURES}}
            if width == 1:
                for d in study.STEPS:
                    stats = {}
                    for p in ("raw_", ""):
                        labels = [r[f"{p}class_{d}"] for r in subset]
                        stats[p + "counts"] = {k: labels.count(k) for k in CLASSES}
                        stats[p + "width_pp"] = study.span([r[f"{p}width_pp_{d}"] for r in subset])
                    data[str(d)] = stats
            record[str(width)] = data
        result[key] = record
    result["examples"] = [r for r in whole if r["width"] == 1 and study.example(r)]
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--csv", type=Path)
    args = cli.parse_args()
    rows = evaluate(study.cases())
    data = json.dumps(summary(rows), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(data)
    if args.csv:
        with args.csv.open("w", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    print(data, end="")


if __name__ == "__main__":
    main()
