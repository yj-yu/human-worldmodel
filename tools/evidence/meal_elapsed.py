"""MEAL_ELAPSED_PLAN.md. Bounds from unknown times within minute bins.

All histograms describe marked mass in a selected simulated specimen.
The construction places each positive cell independently on its own two
clocks. It makes no claim that a continuous model can generate those times.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from . import meal_dwell as study
from . import meal_windows as windows
from .meal_dwell_reconstruction import rebuild

OUTPUT = Path(__file__).with_name("meal_elapsed_results.json")
METHODS = ("order", "older", "capped", "model")
CLOCKS = (5, 6, 15, 16)


def placement(i, j, upper):
    """Quarter and three-quarter phases also handle ties in one bin."""
    return (i + 0.25, j + 0.75) if upper else (np.where(i == j, i + 0.25, i + 0.75), j + 0.25)


def certify(a, b, p, d, maximum, expected):
    """Check the timed cells in mass units then scale residuals."""
    if not np.isfinite(p).all() or p.min() < 0:
        raise ValueError("Invalid joint")
    total = float(a.sum())
    i, j = np.nonzero(p)
    start, end = placement(i, j, maximum)
    if np.any(start > end) or np.any(start.astype(int) != i) or np.any(end.astype(int) != j):
        raise ArithmeticError("Illegal time assignment")
    tail = p[i, j][end - start >= d].sum() / total
    checks = {
        "entry_l1": float(np.abs(p.sum(axis=1) - a).sum() / total),
        "renal_l1": float(np.abs(p.sum(axis=0) - b).sum() / total),
        "mass": abs(float(p.sum() / total) - 1),
        "tail": abs(float(tail) - expected),
    }
    if not max(checks.values()) <= study.TIE:
        raise ArithmeticError(checks)
    return checks


def compare(case, a, b, bins, d, checks):
    n = len(a)
    p = np.zeros((n, n))
    j, i = np.tril_indices(n)
    p[i, j] = case["dwell"]["cells"]

    def event(k, mode, upper):
        data = bins[k]
        side = "high" if upper else "low"
        if mode == "model":
            return float(np.triu(p, k).sum() / p.sum()), p
        if mode == "order":
            record = data[mode][side]
            return record["value"], study.witness(record["edges"], n)
        bound = data[mode]
        diagonal = bound["maximizer" if upper else "minimizer"]
        windows.check(a, b, k, diagonal, bound[side], capped=mode == "capped")
        return bound[side], rebuild(a, b, diagonal)

    row = {k: case[k] for k in study.LABEL}
    row.update(minutes=d, marked_mg=case["marked"])
    outer = (0.0, 1.0)
    for mode in METHODS:
        lo, left = event(d + 1, mode, False)
        hi, right = event(d, mode, True)
        step, _ = event(d, mode, False)
        if not (
            outer[0] - study.TIE <= lo <= step + study.TIE
            and step <= hi + study.TIE
            and hi <= outer[1] + study.TIE
        ):
            raise ArithmeticError(("Nesting", mode, lo, step, hi, outer))
        outer = (lo, hi)
        before = study.classify(step, hi)
        after = study.classify(lo, hi)
        if before != after and (before != "at_least_half" or after != "ambiguous"):
            raise ArithmeticError("Unexpected direction")
        for z, high, target in ((left, False, lo), (right, True, hi)):
            errors = certify(a, b, z, d, high, target)
            for k, v in errors.items():
                checks[k] = max(v, checks.get(k, 0.0))
        row.update(
            {
                f"{mode}_{k}": v
                for k, v in {
                    "steps_low": step,
                    "steps_class": before,
                    "low": lo,
                    "high": hi,
                    "width_pp": max(0.0, 100 * (hi - lo)),
                    "class": after,
                    "changed": int(before != after),
                }.items()
            }
        )
    return row


def evaluate(cases):
    inputs = [(*windows.margins(case)[:2], CLOCKS) for case in cases]
    checks = {}
    rows = []
    results = windows.solve(inputs, order=True)
    for case, (a, b, _), solved in zip(cases, inputs, results, strict=True):
        bins = {item["d"]: item for item in solved}
        for d in windows.STEPS:
            rows.append(compare(case, a, b, bins, d, checks))
    return rows, checks


def summarize(rows, checks):
    report = {"witnesses": len(rows) * len(METHODS) * 2, "checks": checks}
    for d in windows.STEPS:
        current = [r for r in rows if r["minutes"] == d]
        whole = [r for r in current if r["part"] == "all"]
        info = {
            "examples": [r for r in whole if study.example(r)],
            "controls": [r for r in current if r["part"] != "all"],
        }
        for name, selection in (("all", whole), ("within_range", [r for r in whole if r["grams"] < 300])):
            summary = {"n": len(selection)}
            for mode in METHODS:
                labels = [r[mode + "_class"] for r in selection]
                summary[mode] = {
                    "at_least_half": labels.count("at_least_half"),
                    "below_half": labels.count("below_half"),
                    "ambiguous": labels.count("ambiguous"),
                    "changed": sum(r[mode + "_changed"] for r in selection),
                    "width_pp": study.span([r[mode + "_width_pp"] for r in selection]),
                }
            info[name] = summary
        report[str(d)] = info
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--csv", type=Path)
    args = cli.parse_args()
    rows, checks = evaluate(study.cases())
    data = json.dumps(summarize(rows, checks), indent=2, allow_nan=False) + "\n"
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
