"""Independent arithmetic and alternative marker check for Figure 1B.

Uses the original panel calibration, and either the disc fits or one
bounding-box center per connected object. No inferred rows are saved.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from statistics import fmean, median

import numpy as np

if __package__:
    from . import challenge_data as d
    from . import glucose_ratio_source as src
    from . import sparse_collection_verify as verify
else:
    import challenge_data as d
    import glucose_ratio_source as src
    import sparse_collection_verify as verify

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "glucose_ratio_sensitivity.json"


def curve(train, g):
    mu, sd = train[:, 2].mean(), train[:, 2].std()
    z = (train[:, 2] - mu) / sd
    x = np.vstack((np.column_stack((np.ones(len(z)), z)), [0, np.sqrt(0.10 * len(z))]))
    target = np.vstack((train, np.zeros((1, 5))))
    b = np.linalg.lstsq(x, target, rcond=None)[0]
    profiles = np.maximum(0, b[0] + b[1] * (g[:, None] - mu) / sd)
    profiles[:, 2] = g
    return profiles


def shapes(train, xy):
    g, y = src.units(xy)
    paths = curve(train, g)
    params = [{}, {"threshold": 171}, {"trace": 0.12}]
    batch = [([0, 30, 60, 90, 120], p.tolist(), s) for s in params for p in paths]
    renal, h171, r012 = verify.browser(batch).reshape(3, len(xy))
    return (
        g,
        y,
        {
            "constant": np.ones_like(g),
            "plasma": g,
            "over160": np.clip(g - 160, 0, None),
            "over190": np.clip(g - 190, 0, None),
            "renal": renal,
            "h171": h171,
            "r012": r012,
        },
    )


def direct(x, y, keep):
    """Check every breakpoint of an absolute-error profile."""
    t, v = x[keep], y[keep]
    candidates = np.unique(np.r_[0.0, v[t > 0] / t[t > 0]])
    error = np.sum(abs(candidates[:, None] * t - v), axis=1)
    return candidates[np.flatnonzero(error <= error.min() + 1e-9)[0]]


def test(x, y, shapes, distance=None):
    err = {k: [] for k in shapes}
    err["neighbors"] = []
    err["isotonic"] = []
    from scipy.optimize import isotonic_regression

    for i, g in enumerate(x):
        keep = (np.arange(len(x)) != i) if distance is None else (abs(x - g) > distance)
        for k, m in shapes.items():
            err[k].append(m[i] * direct(m, y, keep) - y[i])
        train = x[keep]
        labels = y[keep]
        delta = abs(train - g)
        cut = sorted(delta)[4]
        err["neighbors"].append(median(labels[delta <= cut]) - y[i])
        u, index, count = np.unique(train, return_inverse=True, return_counts=True)
        z = np.bincount(index, weights=labels) / count
        fitted = isotonic_regression(z, weights=count).x
        err["isotonic"].append(np.interp(g, u, fitted) - y[i])
    return {k: fmean(map(abs, errors)) for k, errors in err.items()}


def run(folder, pdf, jpg):
    if folder.resolve().is_relative_to(HERE.parents[1]):
        raise ValueError("Use local external data")
    report = json.loads((HERE / "glucose_ratio_results.json").read_bytes())
    train = d.development(folder)[0][..., 0]
    xy, iso, _ = src.extract(pdf, jpg)
    a, _ = src.pixels(pdf, jpg)
    parts = src.components(a)[0]
    # No disc fitting. Edge of the upper cap plus three pixels if the axis intersects.
    simple = np.array(
        [
            [(l + r - 1) / 2, min(1334.5, t + 3.0) if b == 1334 else (t + b - 1) / 2]
            for _, l, r, t, b, _ in parts
        ]
    )
    primary = shapes(train, xy)
    for tag, args in (("visible", primary), ("isolated", shapes(train, xy[iso]))):
        result = test(*args)
        if any(
            abs(v - report[tag]["scores"][k]["mae"]) > 6e-6 for k, v in result.items()
        ):
            raise ArithmeticError("Independent score disagreement")
    shifted = [0, 1, 5, 10, 20]

    def values(v):
        return {k: round(x, 4) for k, x in v.items()}

    return {
        "source": src.SOURCE,
        "units": "ratio MAE mg/g creatinine",
        "simpleN": len(simple),
        "simple": values(test(*shapes(train, simple))),
        "omissionMgDl": {str(h): values(test(*primary, h)) for h in shifted},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("jpg", type=Path)
    q = parser.add_mutually_exclusive_group(required=True)
    q.add_argument("--write", action="store_true")
    q.add_argument("--check", action="store_true")
    a = parser.parse_args()
    data = run(a.folder, a.pdf, a.jpg)
    output = json.dumps(data, indent=2, allow_nan=False) + "\n"
    if a.write:
        OUTPUT.write_text(output)
    elif output != OUTPUT.read_text():
        raise ValueError("Sensitivity mismatch")
    print(
        "Checked nine shapes by independent solvers for visible and isolated markers."
    )
