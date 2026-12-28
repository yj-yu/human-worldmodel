"""Predict the central void duration and shape in a repeated example.

Planned in VOID_CURVE_PROTOCOL.md. One color corresponds to one plotted
session. Source: Almas, Dasdelen et al., doi:10.3390/jcm13102857 Fig. 5,
CC BY 4.0. No sensor stream or personal profile is an input.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from math import pi, sin, sqrt
from pathlib import Path
from statistics import fmean, median

import numpy as np

if __package__:
    from .void_curve_source import A, B, COLORS, PDF_SHA256, panels, trace
else:
    from void_curve_source import A, B, COLORS, PDF_SHA256, panels, trace

PHASE = np.arange(101) / 100
HERE = Path(__file__).resolve().parent
RESULTS = HERE / "void_curve_results.json"
ASSET = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_void_curve_data.js"


def integrate(q):
    rates = np.asarray(q, dtype=float)
    if rates.ndim != 1 or not np.all(np.isfinite(rates) & (rates >= 0)):
        raise ValueError("Expected non-negative finite flow in mL/s at 1 s intervals")
    return np.r_[0.0, np.cumsum((rates[:-1] + rates[1:]) / 2)]


def crossing(volume, target):
    """First crossing for a nondecreasing series with one-second knots."""
    i = np.searchsorted(volume, target, side="left")
    if not i:
        return 0.0
    if i == len(volume):
        raise ValueError("unreached volume")
    return float(i - 1 + (target - volume[i - 1]) / (volume[i] - volume[i - 1]))


@dataclass(frozen=True)
class Profile:
    ml: float
    start: float
    end: float
    fractions: np.ndarray

    @property
    def duration(self):
        return self.end - self.start


def profile(volume):
    v = np.asarray(volume, dtype=float)
    if (
        v.ndim != 1
        or v.size < 2
        or not np.isfinite(v).all()
        or v[0] != 0
        or v[-1] <= 0
        or (np.diff(v) < 0).any()
    ):
        raise ValueError("invalid cumulative volume")
    start = crossing(v, 0.05 * v[-1])
    end = crossing(v, 0.95 * v[-1])
    frac = np.interp(start + PHASE * (end - start), np.arange(len(v)), v) / v[-1]
    return Profile(float(v[-1]), start, end, frac)


def cosine(t, peak=0.35):
    """Unit-duration raised cosine CDF, matching HomeUroflow."""
    w = peak if t < peak else 1 - peak
    x = t if t < peak else 1 - t
    area = x - w * sin(pi * x / w) / pi
    return area if t < peak else 1 - area


def cosine_inverse(p):
    lo, hi = 0.0, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if cosine(mid) < p:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def reference(ml):
    start, end = cosine_inverse(0.05), cosine_inverse(0.95)
    y = np.array([cosine(start + t * (end - start)) for t in PHASE])
    return Profile(ml, ml * start / 11.47, ml * end / 11.47, y)


def fit(training):
    """Only summaries of the integrated A curves appear on the training side."""
    if not training:
        raise ValueError("empty training fold")
    return {
        "root": median(p.duration / sqrt(p.ml) for p in training),
        "linear": median(p.duration / p.ml for p in training),
        "constant": median(p.duration for p in training),
        "fractions": np.mean([p.fractions for p in training], axis=0),
    }


def predict(training, ml):
    ref = reference(ml)
    model = fit(training)
    duration = {
        "cosine": ref.duration,
        "root": model["root"] * sqrt(ml),
        "linear": model["linear"] * ml,
        "constant": model["constant"],
    }
    curves = {"cosine": ref.fractions, "trained": model["fractions"], "line": 0.05 + 0.90 * PHASE}
    return duration, curves


def score(derived, measured, names):
    rows = {}
    for removed in names:
        truth = measured[removed]
        training = [derived[k] for k in names if k != removed]
        seconds, curves = predict(training, truth.ml)
        errors = {k: n - truth.duration for k, n in seconds.items()}
        shape = {k: float(100 * np.mean(abs((y - truth.fractions)[1:-1]))) for k, y in curves.items()}
        rows[removed] = {
            "volume_ml": truth.ml,
            "d90_s": truth.duration,
            "predicted_s": seconds,
            "signed_s": errors,
            "absolute_s": {k: abs(d) for k, d in errors.items()},
            "shape_pp": shape,
        }

    def means(key):
        return {k: fmean(r[key][k] for r in rows.values()) for k in rows[names[0]][key]}

    timing = means("absolute_s")
    shape = means("shape_pp")
    return {
        "n": len(rows),
        "timing_mae_s": timing,
        "bias_s": means("signed_s"),
        "difference_s": timing["root"] - timing["cosine"],
        "improved": sum(r["absolute_s"]["root"] < r["absolute_s"]["cosine"] for r in rows.values()),
        "shape_mae_pp": shape,
        "shape_difference_pp": shape["trained"] - shape["cosine"],
        "shape_improved": sum(r["shape_pp"]["trained"] < r["shape_pp"]["cosine"] for r in rows.values()),
        "sessions": rows,
    }


def compare(inputs, a_offset=0, b_offset=0, *, bridge_tail=False):
    rates, recorded = inputs
    a, b, check = {}, {}, {}
    names = list(COLORS)
    for k in names:
        integrated = integrate(trace(rates[k], A, k, a_offset, bridge_tail=bridge_tail))
        volume = trace(recorded[k], B, k, b_offset)
        a[k], b[k] = profile(integrated), profile(volume)
        delta = a[k].ml - b[k].ml
        check[k] = {
            "integrated_ml": a[k].ml,
            "plateau_ml": b[k].ml,
            "difference_ml": delta,
            "flag": abs(delta) > max(10.0, 0.05 * b[k].ml),
            "d90_a_s": a[k].duration,
            "d90_b_s": b[k].duration,
            "start_difference_s": a[k].start - b[k].start,
            "end_difference_s": a[k].end - b[k].end,
        }
    primary = score(a, b, names)
    return primary, check, a, b


def summary(result):
    return {k: v for k, v in result.items() if k != "sessions"}


def study(inputs):
    main, check, a, b = compare(inputs)
    unflagged = [k for k in COLORS if not check[k]["flag"]]
    restricted = [k for k in COLORS if b[k].ml >= 150]
    shifted = {}
    for ia in [-1, 0, 1]:
        for ib in [-1, 0, 1]:
            if ia or ib:
                shifted[f"{ia},{ib}"] = summary(compare(inputs, ia, ib)[0])
    return {
        "source": {
            "doi": "10.3390/jcm13102857",
            "panels": "5A, 5B",
            "sha256": PDF_SHA256,
            "license": "CC BY 4.0",
            "people": 1,
        },
        "cross_check": check,
        "held_out": main,
        "unflagged": summary(score(a, b, unflagged)) if len(unflagged) > 1 else None,
        "at_least_150_ml": summary(score(a, b, restricted)),
        "zero_shift_pixels": shifted,
        "bridged_tails_first_reading": summary(compare(inputs, bridge_tail=True)[0]),
        "pooled": fit(list(a.values())),
    }


def rounded(value):
    if isinstance(value, dict):
        return {k: rounded(v) for k, v in value.items()}
    if isinstance(value, (list, np.ndarray)):
        return [rounded(x) for x in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), 8)
    return value


def asset(report):
    pooled = report["pooled"]
    held = report["held_out"]
    value = {
        "doi": report["source"]["doi"],
        "people": 1,
        "sessions": held["n"],
        "scale": pooled["root"],
        "seconds": pooled["constant"],
        "fraction": pooled["fractions"],
        "durationMAE": held["timing_mae_s"],
        "fractionMAE": held["shape_mae_pp"],
        "limits": [
            min(row["volume_ml"] for row in held["sessions"].values()),
            max(row["volume_ml"] for row in held["sessions"].values()),
        ],
    }
    return (
        "/* Almas, Dasdelen et al. 2024, Fig. 5, doi:10.3390/jcm13102857. CC BY 4.0.\n"
        " * Derived mean central fraction and timing. One person, nine repeated sessions.\n"
        " * Regenerate with tools/evidence/void_curve.py. See VOID_CURVE.md for limits. */\n"
        "globalThis.HWMStudio.VoidCurveData = Object.freeze("
        + json.dumps(value, separators=(",", ":"), allow_nan=False)
        + ");\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = rounded(study(panels(args.pdf)))
    outputs = {
        RESULTS: json.dumps(report, indent=2, allow_nan=False) + "\n",
        ASSET: asset(report),
    }
    for path, data in outputs.items():
        if args.write:
            path.write_text(data, encoding="utf-8")
        elif args.check and path.read_text(encoding="utf-8") != data:
            raise SystemExit(f"Reproduction mismatch: {path.name}")
    print(json.dumps(summary(report["held_out"]), indent=2))


if __name__ == "__main__":
    main()
