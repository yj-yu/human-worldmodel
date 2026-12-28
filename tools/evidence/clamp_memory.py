"""One prior group collection versus later renal glucose loss under a clamp.

Run with --check to reproduce the committed numerical record offline. The
two public plots are optional hash checks, never fetched at test time.
"""

from __future__ import annotations

import argparse
import hashlib
from itertools import product
import json
import math
from pathlib import Path
from statistics import fmean, linear_regression

BASE = Path(__file__).resolve().parent
INPUT = BASE / "clamp_pixels.json"
OUTPUT = BASE / "clamp_results.json"
METHODS = ("fixed", "carry", "update", "slope")
COMPARATORS = ("fixed", "carry")
SCENARIOS = {
    "main": {},
    "default_filtration": {"use_default": True},
    "no_delay": {"delay": 0},
    "delay_15": {"delay": 15},
    "filtration_85": {"scale": 0.85},
    "filtration_115": {"scale": 1.15},
}


def rate(g: float, gfr: float) -> float:
    """Model production in mg/min. G is in mg/dL and gfr is in mL/min."""
    mean = 33700 / 139
    width = 2 * (mean - 190)
    rise = max(0, g - 190)
    spill = rise**2 / (2 * width) if rise < width else g - mean
    return gfr / 100 * (spill + 0.0003 * (g - spill))


def read(plot, points):
    """Fit all labeled ticks. Pixel centers use a zero-based top-left origin."""
    xy = plot["y_ticks"]
    factor = 1 / 40 if plot["unit"] == "mg/40min" else 1.0
    if plot["unit"] not in {"mg/40min", "mg/min"}:
        raise ValueError("Unknown axis")
    slope, intercept = linear_regression([row[0] for row in xy], [row[1] for row in xy])
    err = max(abs((slope * y + intercept - v) / slope) for y, v in xy)
    if slope >= 0 or err > 0.6:
        raise ValueError("Misaligned calibration ticks")
    if not all(0 <= x < plot["size"][0] and 0 <= y < plot["size"][1] for _, x, y in points):
        raise ValueError("Point outside raster")
    values = [(slope * y + intercept) * factor for _, _, y in points]
    return values, {
        "mg_min_per_px": abs(slope) * factor,
        "zero_y": -intercept / slope,
        "max_tick_error_px": err,
    }


def timed(target, step, gfr, lag):
    """Only the unexpired part of a previous step can cross the boundary."""
    older = target - step
    predicted = (1 - lag) * rate(target, gfr) + lag * rate(older, gfr)
    capacity = gfr / 100 * (target - step * lag)
    return predicted, capacity


def predict(targets, anchor, gfr, lag):
    """Expose only one previous reading. Never update on a scored outcome."""
    step = targets[1] - targets[0]
    if step <= 0 or any(g - h != step for h, g in zip(targets, targets[1:])):
        raise ValueError("Targets must be ordered and uniformly spaced")
    prior, _ = timed(targets[0], step, gfr, lag)
    rows = []
    for target in targets[1:]:
        fixed, capacity = timed(target, step, gfr, lag)
        update = max(0, min(capacity, fixed + anchor - prior))
        rows.append(
            {
                "target_mg_dl": target,
                "fixed": fixed,
                "carry": anchor,
                "update": update,
                "slope": anchor + gfr / 100 * (target - targets[0]),
            }
        )
    return prior, rows


def evaluate(values, predictions):
    if len(predictions) != len(values) - 1:
        raise ValueError("Different target counts")
    rows = []
    for obs, row in zip(values[1:], predictions, strict=True):
        error = {k: row[k] - obs for k in METHODS}
        rows.append({**row, "read": obs, "error": error})
    return {k: fmean(abs(row["error"][k]) for row in rows) for k in METHODS}, rows


def deviations(mae):
    return {k: mae["update"] - mae[k] for k in COMPARATORS}


def pixels(values, targets, gfr, lag, unit):
    """All center and ±2 px reads. Each comparison uses paired outcomes."""
    shifts = (-2 * unit, 0.0, 2 * unit)
    worst = dict.fromkeys(COMPARATORS, -math.inf)
    count = 0
    for anchor in shifts:
        _, predictions = predict(targets, values[0] + anchor, gfr, lag)
        for tail in product(shifts, repeat=len(values) - 1):
            shifted = [values[0] + anchor, *(v + dv for v, dv in zip(values[1:], tail, strict=True))]
            mae, _ = evaluate(shifted, predictions)
            for k, diff in deviations(mae).items():
                worst[k] = max(worst[k], diff)
            count += 1
    return {"paired_patterns": count, "worst_update_minus": worst}


def curve(data, group, *, use_default=False, scale=1.0, delay=5, detail=False):
    plot = data["plots"][group["plot"]]
    gfr = (120 if use_default else group["gfr"] or 120) * scale
    lag = min(1, max(0, delay - plot["settled"]) / plot["duration"])
    points = group["points"]
    targets = [p[0] for p in points]
    values, axis = read(plot, points)
    prior, pred = predict(targets, values[0], gfr, lag)
    mae, rows = evaluate(values, pred)
    result = {"gfr": gfr, "previous_step_weight": lag, "mae": mae, "update_minus": deviations(mae)}
    if detail:
        result.update(
            axis=axis,
            anchor={"target_mg_dl": targets[0], "read": values[0], "fixed": prior},
            scored=rows,
            pixels=pixels(values, targets, gfr, lag, axis["mg_min_per_px"]),
        )
    return result


def analyze(data):
    groups = data["groups"]
    if [item["key"] for item in groups] != ["healthy", "diabetes", "transfer"] or [
        len(item["points"]) for item in groups
    ] != [6, 6, 2]:
        raise ValueError("Three curves and 11 held-out targets are required")
    outcomes = {}
    for label, settings in SCENARIOS.items():
        results = {item["key"]: curve(data, item, detail=label == "main", **settings) for item in groups}
        means = {k: fmean(item["mae"][k] for item in results.values()) for k in METHODS}
        ok = all(d < 0 for item in results.values() for d in item["update_minus"].values())
        outcomes[label] = {"curves": results, "equal_group_mae": means, "passes": ok}
    pixel_ok = all(
        d < 0
        for item in outcomes["main"]["curves"].values()
        for d in item["pixels"]["worst_update_minus"].values()
    )
    return {
        "protocol": data["protocol"],
        "units": "mg/min",
        "scores": outcomes,
        "primary_pass": outcomes["main"]["passes"],
        "pixel_pass": pixel_ok,
        "stable": pixel_ok and all(x["passes"] for x in outcomes.values()),
    }


def tidy(v):
    if isinstance(v, dict):
        return {k: tidy(a) for k, a in v.items()}
    if isinstance(v, list):
        return [tidy(a) for a in v]
    if isinstance(v, float):
        return round(v, 8)
    return v


def render(data):
    return json.dumps(tidy(analyze(data)), indent=2, allow_nan=False, ensure_ascii=False) + "\n"


def verify_plots(data, directory):
    for key, plot in data["plots"].items():
        digest = hashlib.sha256((directory / (key + ".jpg")).read_bytes()).hexdigest()
        if digest != plot["sha256"]:
            raise ValueError(f"Unexpected source raster for {key}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    p.add_argument("--plots", type=Path, help="Directory with defronzo.jpg and polidori.jpg")
    args = p.parse_args()
    data = json.loads(INPUT.read_text(encoding="utf-8"))
    if args.plots:
        verify_plots(data, args.plots)
    text = render(data)
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise SystemExit("Stale clamp results")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
    report = json.loads(text)
    for k, v in report["scores"].items():
        print(k, v["passes"], v["equal_group_mae"])
    print("Stable", report["stable"])


if __name__ == "__main__":
    main()
