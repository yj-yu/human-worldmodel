"""Implement MEAL_WINDOWS_PLAN.md with synthetic recovery-conditioned mass."""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import subprocess
import sys
from time import perf_counter

import numpy as np

from . import meal_dwell as study
from . import meal_mixing as mixing
from .meal_dwell_reconstruction import rebuild

OUTPUT = Path(__file__).with_name("meal_windows_results.json")
STEPS = (5, 15)
METHODS = ("order", "older", "envelope", "capped")
REFINEMENTS = (("order", "older"), ("order", "envelope"), ("older", "capped"), ("envelope", "capped"))


def solve(problems, *, order=False):
    """Pass the two histograms to the identical browser implementation."""
    raw = "".join(
        json.dumps(
            {
                "entry": list(map(float, a)),
                "renal": list(map(float, b)),
                "steps": list(steps),
                "order": order,
            },
            allow_nan=False,
        )
        + "\n"
        for a, b, steps in problems
    )
    rows = subprocess.check_output(
        ["node", str(Path(__file__).with_suffix(".cjs"))], input=raw, text=True, timeout=240
    )
    return [json.loads(line) for line in rows.splitlines()]


def check(a, b, d, diagonal, target, *, capped):
    """Reconstruct every cell and check independently in normalized mass."""
    total = float(a.sum())
    q, floor, _ = mixing.envelope(a, b)
    cap = q.diagonal() if capped else np.minimum(a, b)
    s = np.array(diagonal, dtype=float)
    errors = {
        "diagonal": max(0.0, float(np.max(floor - s)), float(np.max(s - cap))),
        "endpoint": float(np.max(np.minimum(np.abs(s - floor), np.abs(s - cap)))),
    }
    p = rebuild(a, b, s)
    # distribution rejects any negative or out-of-order mass.
    h = study.distribution(p)
    errors.update(
        total=abs(float(h.sum()) - total),
        entry_l1=float(np.abs(p.sum(axis=1) - a).sum()),
        renal_l1=float(np.abs(p.sum(axis=0) - b).sum()),
        objective=abs(float(h[d:].sum()) - target * total),
    )
    # Compute the opening inventory of every earlier row directly
    # from the reconstructed future payments, not the DP recurrence.
    future = np.cumsum(p[:, ::-1], axis=1)[:, ::-1]
    older = np.triu(future, 1)
    r = older.sum(axis=0)
    rates = np.divide(b - s, r, out=np.zeros_like(r), where=r > 0)
    errors["proportional_l1"] = float(np.abs(np.triu(p, 1) - older * rates).sum())
    errors = {k: v / total for k, v in errors.items()}
    if not all(0 <= v <= study.TIE for v in errors.values()):
        raise ArithmeticError(errors)
    return errors


def record(case, d, actual, intervals):
    """All comparisons are made within one fixed sample and threshold."""
    labels = {k: case[k] for k in study.LABEL}
    row = {**labels, "threshold_steps": d, "marked_mg": case["marked"], "model_share": actual}
    truth = study.classify(actual, actual)
    for k in METHODS:
        lo, hi = intervals[k]
        label = study.classify(lo, hi)
        if not (0 <= lo <= hi <= 1 and lo - study.TIE <= actual <= hi + study.TIE):
            raise ArithmeticError(("coverage", k, lo, actual, hi))
        if label not in (truth, "ambiguous"):
            raise ArithmeticError("Decision contradicts the day model")
        row.update({f"{k}_low": lo, f"{k}_high": hi, f"{k}_width_pp": 100 * (hi - lo), f"{k}_class": label})
    for weak, strong in REFINEMENTS:
        outer_lo, outer_hi = intervals[weak]
        x, y = intervals[strong]
        if x < outer_lo - study.TIE or y > outer_hi + study.TIE:
            raise ArithmeticError(("nesting", weak, strong))
        old, new = row[f"{weak}_class"], row[f"{strong}_class"]
        if old != new and old != "ambiguous":
            raise ArithmeticError("Decision contradicts a previous answer")
        row[f"{weak}_to_{strong}"] = int(old != new)
    return row


def margins(case):
    n = len(case["proof"]["minutes"])
    p = np.zeros((n, n))
    j, i = np.tril_indices(n)
    p[i, j] = case["dwell"]["cells"]
    return p.sum(axis=1), p.sum(axis=0), STEPS


def evaluate(cases, *, report_time=False):
    inputs = [margins(case) for case in cases]
    start = perf_counter()
    answers = solve(inputs)
    if report_time:
        print(f"Window solver, including Node and JSON: {perf_counter() - start:.3f}s", file=sys.stderr)
    rows = []
    checks = {}
    for case, (a, b, steps), result in zip(cases, inputs, answers, strict=True):
        q, _, radius = mixing.envelope(a, b)
        entropy = mixing.tails(study.distribution(q) / a.sum())
        # Verify conditional membership of the original trajectory at all
        # cells. The optimization above did not have access to this joint.
        n = len(a)
        j, i = np.tril_indices(n)
        p = np.zeros_like(q)
        p[i, j] = case["dwell"]["cells"]
        mixing.audit(p)
        if abs(p.sum() - case["marked"]) > study.TIE * p.sum():
            raise ArithmeticError("Marked mass mismatch")
        for d, run in zip(steps, result, strict=True):
            if run["d"] != d:
                raise ValueError("Threshold mismatch")
            raw = case["dwell"]["tails"][study.STEPS.index(d)]
            lo, hi = raw["low"], raw["high"]
            actual = float(np.triu(p, d).sum() / a.sum())
            if abs(actual - raw["actual"]) > study.TIE:
                raise ArithmeticError("Model tail")
            intervals = {"order": (lo, hi), "envelope": mixing.interval(radius, float(entropy[d]), lo, hi)}
            for mode in ("older", "capped"):
                limits = run[mode]
                intervals[mode] = limits["low"], limits["high"]
                for key, side in (("minimizer", "low"), ("maximizer", "high")):
                    errors = check(a, b, d, limits[key], limits[side], capped=mode == "capped")
                    for k, v in errors.items():
                        checks[k] = max(v, checks.get(k, 0.0))
            rows.append(record(case, d, actual, intervals))
    return rows, checks


def describe(rows):
    result = {"n": len(rows)}
    for mode in METHODS:
        labels = [r[f"{mode}_class"] for r in rows]
        result[mode] = {
            "width_pp": study.span([r[f"{mode}_width_pp"] for r in rows]),
            "counts": {k: labels.count(k) for k in mixing.CLASSES},
        }
    for weak, strong in REFINEMENTS:
        key = f"{weak}_to_{strong}"
        result[key] = sum(r[key] for r in rows)
    return result


def summary(rows, checks):
    result = {"witnesses": len(rows) * 4, "checks": checks}
    for d in STEPS:
        data = [r for r in rows if r["threshold_steps"] == d]
        whole = [r for r in data if r["part"] == "all"]
        result[str(d)] = {
            "all": describe(whole),
            "within_range": describe([r for r in whole if r["grams"] < 300]),
            "examples": [r for r in whole if study.example(r)],
            "controls": [r for r in data if r["part"] != "all"],
        }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--csv", type=Path)
    args = parser.parse_args()
    rows, checks = evaluate(study.cases(), report_time=True)
    data = json.dumps(summary(rows, checks), indent=2, allow_nan=False) + "\n"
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
