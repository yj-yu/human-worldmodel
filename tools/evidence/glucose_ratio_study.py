"""Aggregate ratio agreement for resolvable markers in Takakado et al., Fig 1B.

See GLUCOSE_RATIO_PLAN.md for the scope and CC BY-NC 4.0 source.
No personal measurements or multipliers are exported.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import challenge_data as d
    from . import glucose_ratio as m
    from . import glucose_ratio_source as figure
else:
    import challenge_data as d
    import glucose_ratio as m
    import glucose_ratio_source as figure

PLAN = "3d4ba59a7af3a365b4defcf12010d4adb742004c"
OUTPUT = Path(__file__).with_name("glucose_ratio_results.json")
SEED = 75046


def primary(fit, xy, exclude=None):
    g, y = figure.units(xy)
    path = np.maximum(0, fit.predict(g))
    base = m.gain_prediction(np.ones_like(g), y, exclude)
    pred = m.gain_prediction(m.s.mass(path), y, exclude)
    return (abs(pred - y) - abs(base - y)).mean(axis=-1)


def deletion(fit, xy):
    return primary(fit, np.stack([np.delete(xy, i, axis=0) for i in range(len(xy))]))


def describe(y, pred, base):
    err = pred - y
    diff = abs(err) - abs(base - y)
    return {
        "mae": abs(err).mean(),
        "bias": err.mean(),
        "medae": np.median(abs(err)),
        "change": diff.mean(),
        "better": (diff < -1e-8).sum(),
        "tied": (abs(diff) <= 1e-8).sum(),
        "worse": (diff > 1e-8).sum(),
        "log_mae": abs(np.log1p(pred / m.DELTA) - np.log1p(y / m.DELTA)).mean(),
    }


def study(fit, xy):
    g, y = figure.units(xy)
    predictions = m.predict(fit, g, y)
    errors = deletion(fit, xy)
    return {
        "n": len(xy),
        "scores": {
            k: describe(y, p, predictions["constant"]) for k, p in predictions.items()
        },
        "omitSpan": [errors.min(), errors.max()],
        "omitBetter": (errors < 0).sum(),
        "expectedDiff": abs(predictions["expected"] - predictions["expected15"]).mean(),
    }


def sensitivity(fit, xy):
    rng = np.random.default_rng(SEED)
    a = []
    for _ in range(20):
        coords = xy + rng.uniform(-figure.RADIUS, figure.RADIUS, size=(100, *xy.shape))
        a.extend(primary(fit, coords))
    shifts = np.array(
        [[u, v] for u in (-2, 0, 2) for v in (-2, 0, 2) if (u, v) != (0, 0)]
    )
    shifted = primary(fit, xy + shifts[:, None, :])
    n = len(xy)
    concentrated = []
    grouped = []
    for i in range(n):
        index = np.r_[np.arange(n), np.full(46 - n, i)]
        concentrated.append(primary(fit, xy[index]))
        grouped.append(primary(fit, xy[index], index[:, None] == index))

    def brief(v):
        return {
            "n": len(v),
            "span": [min(v), max(v)],
            "better": np.sum(np.asarray(v) < 0),
        }

    return {
        "jitter": brief(a) | {"percentiles": np.quantile(a, [0.025, 0.5, 0.975])},
        "shifts": brief(shifted),
        "duplicates": brief(concentrated),
        "duplicatesHeldTogether": brief(grouped),
    }


def run(folder, pdf, jpeg):
    if folder.resolve().is_relative_to(OUTPUT.resolve().parents[2]):
        raise ValueError("Keep data outside checkout")
    xy, isolated, stats = figure.extract(pdf, jpeg)
    fit = m.train(d.development(folder)[0][..., 0])
    all_points = study(fit, xy)
    checks = sensitivity(fit, xy)
    passes = (
        max(
            all_points["scores"]["renal"]["change"],
            all_points["omitSpan"][1],
            checks["jitter"]["percentiles"][-1],
            checks["duplicates"]["span"][1],
        )
        < 0
    )
    return {
        "plan": PLAN,
        "source": figure.SOURCE,
        "training": d.TRAIN,
        "figure": "1B",
        "units": "urinary glucose in mg/g creatinine",
        "seed": SEED,
        "resolution": stats,
        "visible": all_points,
        "isolated": study(fit, xy[isolated]),
        "checks": checks,
        "criterion": passes,
    }


def convert(v):
    if isinstance(v, dict):
        return {k: convert(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [convert(x) for x in v]
    if isinstance(v, (float, np.floating)):
        return round(float(v), 5)
    if isinstance(v, np.integer):
        return int(v)
    if isinstance(v, np.bool_):
        return bool(v)
    return v


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("books", type=Path)
    a.add_argument("pdf", type=Path)
    a.add_argument("jpeg", type=Path)
    q = a.add_mutually_exclusive_group(required=True)
    q.add_argument("--write", action="store_true")
    q.add_argument("--check", action="store_true")
    args = a.parse_args()
    obj = convert(run(args.books, args.pdf, args.jpeg))
    raw = json.dumps(obj, allow_nan=False, indent=2) + "\n"
    if args.write:
        OUTPUT.write_text(raw)
    elif raw != OUTPUT.read_text():
        raise RuntimeError("Different ratio scores")
    print(obj["visible"]["scores"]["renal"])
    print(obj["checks"])
