"""Audit first-to-second change pairs in Figure S2 without using time as a target.

The original held-out analysis is in void_repeat.py. This exploratory
extension is specified in VOID_RATE_PAIRING_PROTOCOL.md. All released
summaries are line-weighted aggregates computed from the same selection.
"""

from __future__ import annotations

import argparse
from itertools import product
import json
from pathlib import Path

import numpy as np

if __package__:
    from .void_repeat import rounded, validate
    from .void_repeat_source import PAPER_SHA, SCALES, readings, scale
else:
    from void_repeat import rounded, validate
    from void_repeat_source import PAPER_SHA, SCALES, readings, scale

OUT = Path(__file__).with_name("void_pairing_results.json")


def log_changes(steps):
    q, v = np.moveaxis(steps, -1, 0)
    x = np.log(v[:, 1] / v[:, 0])
    y = np.log(q[:, 1] / q[:, 0])
    return x, y, q[:, 0], q[:, 1]


def bounds(pred, observed):
    """All perfect matchings of two fixed arrays, absolute loss."""
    a, b = np.asarray(pred), np.asarray(observed)
    if a.ndim != 1 or a.shape != b.shape or not a.size:
        raise ValueError("A nonempty equal number of predictions and observations required")
    cost = np.abs(a[:, None] - b)
    left, right = np.sort(a), np.sort(b)
    return {
        "low": np.mean(np.abs(left - right)),
        "mean": cost.mean(),
        "high": np.mean(np.abs(left - right[::-1])),
        "paired_minus_mean": cost.diagonal().mean() - cost.mean(),
    }


def leave_out(x, y):
    """Refit on other lines in this figure, removing both markers."""
    beta = []
    for i in range(len(x)):
        xt = np.delete(x, i)
        yt = np.delete(y, i)
        denom = xt @ xt
        beta.append(xt @ yt / denom if denom > 0 else 0.0)
    return np.array(beta)


def limits(series):
    return [np.min(series), np.max(series)]


def contrasts(steps):
    x, y, _, _ = log_changes(steps)
    return [
        bounds(0.5 * x, y)["paired_minus_mean"],
        np.mean(np.abs(0.5 * x - y) - np.abs(y)),
    ]


def sensitivity(steps, increments):
    step = np.array(increments, dtype=float)
    if step.shape != (2,) or not np.all(np.isfinite(step) & (step > 0)):
        raise ValueError("Positive pixel steps required for both axes")
    # Shifts are shared by all lines in one role, e.g. both Q1 and Q2
    # may move, with different signs, across the entire panel pair.
    usable = []
    for delta in product((-1, 0, 1), repeat=4):
        shifted = steps + np.reshape(delta, (2, 2)) * step
        if np.min(shifted) > 0:
            usable.append(contrasts(shifted))

    def spans(rows):
        return {
            name: limits(values)
            for name, values in zip(("paired_minus_mean", "root_minus_rate"), np.array(rows).T, strict=True)
        }

    return {
        "leave_one": spans([contrasts(np.delete(steps, i, axis=0)) for i in range(len(steps))]),
        "four_roles": spans(usable),
        "invalid_shifts": 81 - len(usable),
    }


def audit(lines, increments):
    if len(lines) < 5:
        raise ValueError("At least five plotted lines required")
    steps = np.stack([validate(line)[:2] for line in lines])
    x, y, q0, q1 = log_changes(steps)
    beta = leave_out(x, y)
    rows = {}
    power = y @ y
    for name, a in (("rate", 0), ("root", 0.5), ("time", 1), ("fit", beta)):
        pred = a * x
        resid = y - pred
        row = {
            "log_mae": np.mean(np.abs(resid)),
            "log_mse": np.mean(resid**2),
            "log_r2_vs_rate": 1.0 - (resid @ resid) / power if power > 0 else None,
            "mae_ml_s": np.mean(np.abs(q0 * np.exp(pred) - q1)),
        }
        if name == "fit":
            row["exponents"] = limits(beta)
        else:
            row["pairing"] = bounds(pred, y)
        rows[name] = row
    return {
        "lines": len(lines),
        "rules": rows,
        "root_minus_rate": rows["root"]["log_mae"] - rows["rate"]["log_mae"],
        "root_minus_time": rows["root"]["log_mae"] - rows["time"]["log_mae"],
        "sensitivity": sensitivity(steps, increments),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    group = cli.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = cli.parse_args()
    results = {
        "source": {
            "doi": "10.3390/jcm13102857",
            "panel": "Supplement Fig. S2",
            "license": "CC BY 4.0",
            "supplement_pdf_sha256": PAPER_SHA,
            "protocol": "0f440a386ccb51b541fd0e7835f279578af98627",
        },
        "endpoint": "log rate ratio, first two points of each plotted line only",
    }
    for key, lines in readings(args.archive).items():
        results[key] = audit(lines, [scale(axis) for axis in SCALES[key]])
    out = json.dumps(rounded(results), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUT.write_text(out, encoding="utf-8")
    elif OUT.read_text(encoding="utf-8") != out:
        raise SystemExit(f"Check {OUT.name} against the original input")
    for side in ["female", "male"]:
        row = results[side]
        print(side, row["lines"], rounded(row["rules"]["root"]), rounded(row["sensitivity"]))


if __name__ == "__main__":
    main()
