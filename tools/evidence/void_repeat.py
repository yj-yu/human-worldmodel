"""First-point transfer on plotted Q and V, Almas et al., Supplement Fig. S2.

See VOID_REPEAT_PROTOCOL.md. The estimand V / Q is an implied time in seconds.
The methods all know target V. Only aggregates leave the scoring procedure.
"""

from __future__ import annotations

import argparse
from itertools import product
import json
from pathlib import Path

import numpy as np

if __package__:
    from .void_repeat_source import PAPER_SHA, SCALES, readings, scale
else:
    from void_repeat_source import PAPER_SHA, SCALES, readings, scale

RESULTS = Path(__file__).with_name("void_repeat_results.json")
METHODS = ("game", "time", "rate", "root", "fit")


def validate(line):
    line = np.asarray(line, dtype=float)
    if line.ndim != 2 or line.shape[1] != 2 or len(line) < 2 or not np.all(np.isfinite(line) & (line > 0)):
        raise ValueError("Need a calibration point and a later point with positive Q and V")
    return line


def fit(lines):
    """One vote per line, regardless of the number of later points."""
    xy = xx = 0.0
    for line in lines:
        q, v = validate(line).T
        x = np.log(v[1:] / v[0])
        y = x - np.log(q[1:] / q[0])
        xy += np.mean(x * y)
        xx += np.mean(x * x)
    if xx <= 0:
        raise ValueError("No volume variation on training lines")
    return float(xy / xx)


def estimates(q0, v0, v, beta):
    d0 = v0 / q0
    return np.array([v / 11.47, np.full(len(v), d0), v / q0, d0 * np.sqrt(v / v0), d0 * (v / v0) ** beta])


def summarize(lines):
    rows = []
    slopes = []
    for i, line in enumerate(lines):
        beta = fit(lines[:i] + lines[i + 1 :])
        slopes.append(beta)
        (q0, v0) = line[0]
        q, v = line[1:].T
        actual = v / q
        predicted = estimates(q0, v0, v, beta)
        delta = predicted - actual
        errors = np.stack([abs(delta), delta, abs(np.log(predicted / actual)), abs(v / predicted - q)])
        rows.append(errors.mean(axis=2))
    scores = np.array(rows)
    primary = scores[:, 0, 3] - scores[:, 0, 1]
    remove_one = (primary.sum() - primary) / (len(lines) - 1)
    return {
        "lines": len(lines),
        "targets": sum(len(line) - 1 for line in lines),
        "mae_s": dict(zip(METHODS, scores[:, 0].mean(axis=0))),
        "bias_s": dict(zip(METHODS, scores[:, 1].mean(axis=0))),
        "mean_abs_log_ratio": dict(zip(METHODS, scores[:, 2].mean(axis=0))),
        "rate_mae_ml_s": dict(zip(METHODS, scores[:, 3].mean(axis=0))),
        "root_minus_time_s": primary.mean(),
        "lines_improved": int(np.count_nonzero(primary < 0)),
        "omit_one_range_s": [min(remove_one), max(remove_one)],
        "training_exponents": [min(slopes), max(slopes)],
    }


def eligible(lines, threshold):
    keep = []
    for line in lines:
        if line[0, 1] >= threshold:
            subset = line[line[:, 1] >= threshold]
            if len(subset) >= 2:
                keep.append(subset)
    return keep


def interval_error(pred_low, pred_high, actual_low, actual_high):
    """Absolute distance on two closed intervals, in separate relaxations."""
    lo = np.maximum(0, np.maximum(actual_low - pred_high, pred_low - actual_high))
    hi = np.maximum(abs(actual_low - pred_high), abs(pred_low - actual_high))
    return lo, hi


def bound_line(line, step):
    """Outer bounds. Relax shared coordinates even within a visit pair."""
    low, high = line - step, line + step
    if np.any(low <= 0):
        raise ValueError("Pixel sensitivity crosses a zero")
    ql, vl = low.T
    qh, vh = high.T
    truth = vl[1:] / qh[1:], vh[1:] / ql[1:]
    time = interval_error(vl[0] / qh[0], vh[0] / ql[0], *truth)
    root = interval_error(np.sqrt(vl[0] * vl[1:]) / qh[0], np.sqrt(vh[0] * vh[1:]) / ql[0], *truth)
    return np.array([np.mean(root[0] - time[1]), np.mean(root[1] - time[0])])


def study(lines, axes):
    lines = [validate(line) for line in lines]
    if len(lines) < 5:
        return {"lines": len(lines), "omitted": True}
    subset = eligible(lines, 150)
    step = np.array([scale(axis) for axis in axes])
    bounds = np.mean([bound_line(line, step) for line in lines], axis=0)
    shifts = []
    for dq, dv in product((-1, 0, 1), repeat=2):
        shifted = summarize([line + step * [dq, dv] for line in lines])
        shifts.append(
            {
                "axis_zero_px": [dq, dv],
                "mae_s": shifted["mae_s"],
                "root_minus_time_s": shifted["root_minus_time_s"],
            }
        )
    return {
        "all": summarize(lines),
        "second": summarize([line[:2] for line in lines]),
        "both_ge150": summarize(subset) if len(subset) >= 5 else {"lines": len(subset), "omitted": True},
        "pixel_step_q_v": step.tolist(),
        "marker_outer_bounds_s": bounds.tolist(),
        "grid_shifts": shifts,
    }


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return list(map(rounded, x))
    if isinstance(x, (float, np.floating)):
        return round(float(x), 8)
    return x


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    how = parser.add_mutually_exclusive_group()
    how.add_argument("--write", action="store_true")
    how.add_argument("--check", action="store_true")
    args = parser.parse_args()
    results = rounded(
        {
            "source": {
                "doi": "10.3390/jcm13102857",
                "panel": "Supplement Fig. S2",
                "license": "CC BY 4.0",
                "supplement_pdf_sha256": PAPER_SHA,
            },
            "endpoint": "implied seconds V/Q, known target V, average within line then over lines",
            **{key: study(lines, SCALES[key]) for key, lines in readings(args.archive).items()},
        }
    )
    content = json.dumps(results, indent=2, allow_nan=False) + "\n"
    if args.write:
        RESULTS.write_text(content, encoding="utf-8")
    if args.check and RESULTS.read_text(encoding="utf-8") != content:
        raise SystemExit("Fig. S2 transfer results differ")
    for key in SCALES:
        group = results[key]
        print(key, group.get("all", group))
        if "all" in group:
            shifts = [z["root_minus_time_s"] for z in group["grid_shifts"]]
            print("bounds", group["marker_outer_bounds_s"], "grid", min(shifts), max(shifts))
            for test in ("second", "both_ge150"):
                print(test, group[test].get("mae_s", group[test]), group[test].get("lines"))


if __name__ == "__main__":
    main()
