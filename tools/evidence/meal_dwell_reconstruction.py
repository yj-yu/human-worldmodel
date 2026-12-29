"""Reconstruct a conditional joint mass ledger from small retrospective records.

The original solver is used only as a reference. The reconstruction
takes row totals, column totals and an optional same-bin diagonal.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

import numpy as np

from . import meal_dwell as study

REPORT = Path(__file__).with_name("meal_dwell_reconstruction_results.json")
WIDTHS = (1, 5, 15, 30)


def rebuild(entry, renal, diagonal=None):
    """Allocate the exiting mass in proportion to eligible old stock.

    Without a diagonal, all of this bin's retained input is eligible.
    With a diagonal, reserve it first and exclude this bin's remaining
    supply until after serving current demand. All balances use mg.
    """
    a, b = np.asarray(entry, dtype=float), np.asarray(renal, dtype=float)
    s = np.zeros_like(a) if diagonal is None else np.asarray(diagonal, dtype=float)
    if a.ndim != 1 or not len(a) or a.shape != b.shape or a.shape != s.shape:
        raise ValueError("Shape mismatch")
    if not all(np.all(np.isfinite(x) & (x >= 0)) for x in (a, b, s)):
        raise ValueError("Invalid mass")
    total = a.sum()
    if not np.isfinite(total) or abs(total - b.sum()) > total * 1e-11:
        raise ValueError("Mass mismatch")
    eps = total * 1e-11
    if np.any(s > np.minimum(a, b) + eps):
        raise ValueError("Diagonal exceeds a marginal")
    stock = np.zeros_like(a)
    pairs = np.zeros((len(a), len(a)))
    for j in range(len(a)):
        if diagonal is None:
            stock[j] = a[j]
        remaining = max(0.0, b[j] - s[j])
        opening = stock.sum()
        if remaining > opening + eps:
            raise ValueError("Insufficient eligible stock")
        if opening:
            allocation = stock * min(1.0, remaining / opening)
            pairs[:, j] = allocation
            stock -= allocation
        if diagonal is not None:
            pairs[j, j] = s[j]
            stock[j] = max(0.0, a[j] - s[j])
    if np.abs(pairs.sum(axis=1) - a).sum() > eps or np.abs(pairs.sum(axis=0) - b).sum() > eps:
        raise ArithmeticError("Reconstruction violates margins")
    return pairs


def coarsen(pairs, width):
    """Coarsen the original pairs on both axes, preserving the last partial bin."""
    if not isinstance(width, int) or width < 1:
        raise ValueError("Bin width")
    cuts = np.arange(0, len(pairs), width)
    return np.add.reduceat(np.add.reduceat(pairs, cuts, axis=0), cuts, axis=1)


def comparison(pairs, reconstructed, width):
    mg = pairs.sum()
    x, y = (study.distribution(z) / mg for z in (pairs, reconstructed))
    diff = np.abs(pairs - reconstructed).sum()
    stats = {
        "joint_tv": float(diff / (2 * mg)),
        "delay_tv": float(np.abs(x - y).sum() / 2),
        "l1_mg": float(diff),
    }
    if width == 1:
        a, b = x[15:].sum(), y[15:].sum()
        stats.update(
            error15=float(abs(a - b)),
            median_error=abs(study.lower_median(x) - study.lower_median(y)),
            changed=int((a >= 0.5 - study.TIE) != (b >= 0.5 - study.TIE)),
        )
    return stats


def evaluate(cases):
    rows = []
    for case in cases:
        n = len(case["proof"]["minutes"])
        pairs = np.zeros((n, n))
        j, i = np.tril_indices(n)
        pairs[i, j] = case["dwell"]["cells"]
        if abs(pairs.sum() - case["marked"]) > 2e-7 or not pairs.sum() > 0:
            raise ValueError("Invalid target")
        for width in WIDTHS:
            z = coarsen(pairs, width)
            a, b = z.sum(axis=1), z.sum(axis=0)
            with_same = rebuild(a, b, z.diagonal())
            without = rebuild(a, b)
            for kind, p in (("same", with_same), ("margins", without)):
                metrics = comparison(z, p, width)
                if kind == "same" and (metrics["l1_mg"] > 2e-7 or metrics.get("error15", 0) > 1e-7):
                    raise ArithmeticError(("Same-bin test", case["grams"], width, metrics))
                row = {k: case[k] for k in study.LABEL}
                if width == 1:
                    row["diagonal_excess_mg"] = float(max(0.0, (z.diagonal() - without.diagonal()).max()))
                rows.append({**row, "width": width, "kind": kind, **metrics})
    return rows


def summary(rows):
    whole = [r for r in rows if r["part"] == "all"]
    result = {"cases": len(rows) // (2 * len(WIDTHS)), "checks": {}}
    for w in WIDTHS:
        checked = [r for r in rows if r["width"] == w and r["kind"] == "same"]
        item = {"max_same_l1_mg": max(r["l1_mg"] for r in checked)}
        if w == 1:
            item["max_same_share_error"] = max(r["error15"] for r in checked)
            item["max_diagonal_excess_mg"] = max(r["diagonal_excess_mg"] for r in checked)
            item["diagonal_violations"] = sum(r["diagonal_excess_mg"] > 1e-9 for r in checked)
        result["checks"][str(w)] = item
    for label, subset in (("all", whole), ("within_range", [r for r in whole if r["grams"] < 300])):
        record = {}
        for w in WIDTHS:
            record[str(w)] = {}
            for kind in ("same", "margins"):
                filtered = [r for r in subset if r["width"] == w and r["kind"] == kind]
                stats = {"n": len(filtered)}
                for k in ("joint_tv", "delay_tv", "error15", "median_error"):
                    if k in filtered[0]:
                        stats[k] = study.span([r[k] for r in filtered])
                if w == 1:
                    stats["changed"] = sum(r["changed"] for r in filtered)
                record[str(w)][kind] = stats
        result[label] = record
    result["examples"] = [
        r for r in whole if r["width"] == 1 and r["kind"] == "margins" and study.example(r)
    ]
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--csv", type=Path)
    args = cli.parse_args()
    rows = evaluate(study.cases())
    report = summary(rows)
    text = json.dumps(report, indent=2, allow_nan=False) + "\n"
    if args.write:
        REPORT.write_text(text)
    if args.csv:
        with args.csv.open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    print(text, end="")


if __name__ == "__main__":
    main()
