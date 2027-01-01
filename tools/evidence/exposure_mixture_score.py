"""Source-shape-safe scoring of the second OGTT study.

The Figure S3a key conflicts with its caption. Preserve the frozen
forecasts by shape. Do not assign a monotherapy label for evaluation.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from statistics import mean

from . import exposure_mixture as fit
from .exposure_train import simplify

f = fit.f
dev = fit.dev
OUT = Path(__file__).with_suffix(".json")
FROZEN = "e8a5762f231530fb43c547a544c48b2ea8dff10d"
SHA = "f80223ec55c41f578e60b919687507945e376a32703be3611b9bfdf6fc31ed3f"
# Internal keys reflect the caption at the time of the early extraction.
# The drug names printed INSIDE the plot reverse the two monotherapies.
KEYS = {"triangle": "sita", "circle": "combined", "square": "dorza"}
LATER = {
    "triangle": [222.0, 268.0, 337.0],
    "circle": [273.5, 321.5, 372.5],
    "square": [188.5, 239.5, 301.5],
}
IAUC = {"sita": 378.0, "combined": 253.0, "dorza": 339.0}
LEGEND = {"triangle": "dorza", "circle": "combined", "square": "sita"}
REPORTED_N = {"sita": 9, "combined": 15, "dorza": 14}
PLOT_N = {"sita": 15, "combined": 15, "dorza": 14}
CHECK = (f.BASE, dev.HOLD, fit.FIRST, fit.SECOND, "equal")


def archive():
    if hashlib.sha256(fit.OUT.read_bytes()).hexdigest() != SHA:
        raise ValueError("Original forecast file required")
    z = json.loads(fit.OUT.read_text())
    if z["plan"] != fit.PLAN or abs(z["weight"] - fit.learn()) > 1e-10:
        raise ValueError("Check plan and weight")
    return {shape: z["fits"][name] for shape, name in KEYS.items()}


def comparisons(a):
    d = {k: {x: u[fit.KEY] - u[x] for x in CHECK} for k, u in a.items()}
    pooled = {x: mean(v[x] for v in d.values()) for x in CHECK}
    return {
        "group": d,
        "pooled": pooled,
        "beats_base_hold": all(
            v[x] < 0 for x in (f.BASE, dev.HOLD) for v in d.values()
        ),
        "beats_components": all(pooled[x] < 0 for x in (fit.FIRST, fit.SECOND)),
        "beats_equal": pooled["equal"] < 0,
    }


def evaluate():
    bank = archive()
    y = {k: data["early"] + fit.values(LATER[k]) for k, data in bank.items()}
    curves = {k: data["models"] for k, data in bank.items()}
    scores, mae = dev.score(y, curves)
    areas = {}
    for shape, z in y.items():
        v = dev.v.area(f.TIMES, dev.v.diff(z))
        areas[shape] = {
            "integrated": v,
            "plot_target": IAUC[LEGEND[shape]],
            "caption_target": IAUC[KEYS[shape]],
            "peak_increment": max(z) - z[0],
        }
    group = {k: {n: x["mae"] for n, x in a.items()} for k, a in scores.items()}
    base = comparisons(group)
    early = []
    stretch = {}
    for shape, data in bank.items():
        for pert in data["shifted"]:
            result = {
                name: mean(abs(a - b) for a, b in zip(pred, y[shape][5:], strict=True))
                for name, pred in pert["late"].items()
            }
            early.append(
                {
                    "shape": shape,
                    "time": pert["minute"],
                    "offset": pert["offset"],
                    **comparisons(group | {shape: result}),
                }
            )
        v = scores[shape]
        stretch[shape] = {
            x: dev.v.bounds(
                v[fit.KEY]["late"],
                v[x]["late"],
                [0.0] * 3,
                fit.PIXELS / fit.SCALE,
                shared=False,
            )
            for x in CHECK
        }
    pooled = {
        x: [mean(a[x][j] for a in stretch.values()) for j in (0, 1)] for x in CHECK
    }

    def flips(row):
        baseline = base["pooled"]
        return {x: (row[x] < 0) != (baseline[x] < 0) for x in CHECK}

    return {
        "archive": FROZEN,
        "hash": SHA,
        "keys": KEYS,
        "plot_labels": LEGEND,
        "late_centers": LATER,
        "observed": y,
        "areas": areas,
        "scores": scores,
        "mae": mae,
        "decisions": base,
        "passes": base["beats_base_hold"] and base["beats_components"],
        "late_bounds": stretch,
        "pooled_bounds": pooled,
        "early_pooled_flips": {
            n: sum(flips(r["pooled"])[n] for r in early) for n in CHECK
        },
        "early_group_flips": {
            shape: {
                x: sum(
                    (r["group"][shape][x] < 0) != (base["group"][shape][x] < 0)
                    for r in early
                    if r["shape"] == shape
                )
                for x in CHECK
            }
            for shape in bank
        },
        "early_worst_change": max(
            abs(r["pooled"][n] - base["pooled"][n]) for r in early for n in CHECK
        ),
        "early": early,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--supplement", type=Path)
    args = parser.parse_args()
    if (
        args.supplement
        and hashlib.sha256(args.supplement.read_bytes()).hexdigest() != fit.SOURCE
    ):
        raise ValueError("Recheck supplementary figure")
    result = evaluate()
    args.out.write_text(json.dumps(simplify(result), indent=2, allow_nan=False) + "\n")
    for key in (
        "mae",
        "decisions",
        "early_pooled_flips",
        "early_group_flips",
        "pooled_bounds",
    ):
        print(key, result[key])
