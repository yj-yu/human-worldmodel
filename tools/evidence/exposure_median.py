"""Diagnostic on aggregate observed median curves in Fig S3 of Liu et al.

No participant records. The optional source check uses only the named
group summary sheet, columns for the time, count and observed median.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path
from statistics import mean

from . import exposure_ogtt as m
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = "f96bcebc5b851db3e352dc445cf5678946934bd8"
BOOK = "1a2736b2f835b1312edddeefbd2d4f2d85745a46c551d917ccfd4eb7feb99ea5"
PDF = "2f2dba6af29f56c9d720719fd60ec42d9a5ec1f60484aa0ad5b5b774ecf3a070"
IMAGE = "6253289c67ecad5469eff9abbe8af3bf358ce6ad605d188df8a5842e9d0cd743"
TIMES = [0, 30, 60, 90, 120, 150, 180, 240]
LINE = list(range(0, 241, 30))
# Median lines read in pixel edge coordinates from the embedded 1280x355 image.
# Only seven post-drink times were sampled. 210 is on the drawn line only.
PIXELS = {
    "single": {
        "x": [54.3, 93.6, 132.9, 172.2, 211.5, 250.8, 290.1, 329.4, 368.7],
        "y": [267.5, 225.0, 184.5, 165.5, 161.5, 181.0, 212.5, 233.5, 253.5],
        "tick_y": [248.5, 154.75, 61.5],
        "tick": [10, 20, 30],
    },
    "combined": {
        "x": [480.5, 520.3, 560.1, 599.9, 639.7, 679.5, 719.3, 759.1, 798.9],
        "y": [248.0, 206.0, 176.5, 165.5, 173.5, 194.0, 221.0, 242.0, 262.0],
        "tick_y": [314.5, 223.5, 132.5],
        "tick": [0, 10, 20],
    },
}
# Source Data spreadsheet, "Data in FigureS3", 50% real.
OBS = {
    "single": [141.0, 226.0, 304.0, 339.0, 349.0, 308.0, 248.0, 168.0],
    "combined": [130.0, 213.0, 273.0, 295.0, 278.0, 237.0, 184.0, 102.0],
}


def validate(folder):
    """Compare Fig. S3 metadata and only observed summary columns C–E."""
    import openpyxl

    path = folder / "41467_2026_71798_MOESM4_ESM.xlsx"
    pdf = folder / "41467_2026_71798_MOESM1_ESM.pdf"
    if (
        hashlib.sha256(path.read_bytes()).hexdigest() != BOOK
        or hashlib.sha256(pdf.read_bytes()).hexdigest() != PDF
    ):
        raise ValueError("Check source versions")
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        page = wb["Data in FigureS3"]
        for name, n in (("single", 9), ("combined", 106)):
            if page.cell(n, 5).value.strip() != "50% real":
                raise ValueError("Expected observed median")
            values = list(
                page.iter_rows(
                    min_row=n + 1, max_row=n + 8, min_col=3, max_col=5, values_only=True
                )
            )
            expected = list(zip(TIMES, [15] * 8, OBS[name], strict=True))
            if values != expected:
                raise ValueError("Observed summary mismatch")
    finally:
        wb.close()


def figure():
    out = {}
    bounds = {}
    for name, a in PIXELS.items():
        y0, y1 = a["tick_y"][0], a["tick_y"][-1]
        u, v = a["tick"][0], a["tick"][-1]
        factor = m.c.UNIT * (v - u) / (y0 - y1)
        bounds[name] = factor * 2.0
        out[name] = [m.c.UNIT * u + (y0 - y) * factor for y in a["y"]]
    return out, bounds


def diff(values):
    return [x - values[0] for x in values]


def minus(a, b):
    return [x - y for x, y in zip(a, b, strict=True)]


def area(times, values):
    return sum(
        (times[j] - times[j - 1]) * (values[j] + values[j - 1]) / 120.0
        for j in range(1, len(times))
    )


def bounds(a, b, y, w, shared=True):
    """Sharp bounds on MAE(a) minus MAE(b) for independent ordinate shifts.

    For a fixed baseline shift, extrema occur at the endpoints of each
    ordinate interval. The sum is piecewise linear in the common baseline
    shift, so include every kink and both endpoints.
    """
    if not w >= 0 or not len(y) == len(a) == len(b) > 0:
        raise ValueError("Check paired interval")
    points = {0.0}
    if shared:
        points.update({-w, w})
        for x, z, q in zip(a, b, y, strict=True):
            for u in (x, z):
                for sign in (-w, w):
                    t = u - q - sign
                    if abs(t) < w:
                        points.add(t)
    lo = []
    hi = []
    for offset in points:
        sides = []
        for x, z, q in zip(a, b, y, strict=True):
            sides.append(
                [abs(x - r) - abs(z - r) for r in (q + offset - w, q + offset + w)]
            )
        lo.append(mean(min(pair) for pair in sides))
        hi.append(mean(max(pair) for pair in sides))
    return [min(lo), max(hi)]


def stats(pred, obs):
    e = minus(pred, obs)
    return {"mae": mean(abs(x) for x in e[1:]), "bias": mean(e[1:]), "error": e}


def series(times, observed, bands, history):
    control = observed["single"]
    pc = [history["single"]["rows"][j][2] for j in times]
    observed_effect = minus(diff(observed["combined"]), diff(control))
    output = {}
    for k, v in history.items():
        pred = [v["rows"][j][2] for j in times]
        y = control if k == "single" else observed["combined"]
        effect = minus(diff(pred), diff(pc))
        output[k] = {
            "values": pred,
            "increments": diff(pred),
            "peak_min": times[pred.index(max(pred))],
            "absolute": stats(pred, y),
            "change": stats(diff(pred), diff(y)),
            "effect": None if k == "single" else stats(effect, observed_effect),
            "area": area(times, diff(pred)),
        }
    rows = {}
    for k, values in observed.items():
        rows[k] = {
            "values": values,
            "peak_min": times[values.index(max(values))],
            "area": area(times, diff(values)),
        }
    comparisons = {}
    for key in ("absolute", "change", "effect"):
        a, b = (output[k][key]["error"][1:] for k in ("sink", "appearance"))
        w = bands["combined"] + (bands["single"] if key == "effect" else 0)
        comparisons[key] = bounds(a, b, [0.0] * len(a), w, shared=key != "absolute")
    return {
        "times": times,
        "observed": rows,
        "observed_effect": observed_effect,
        "scenarios": output,
        "bounds": comparisons,
    }


def evaluate():
    paths = m.panel(m.Protocol(), 1)
    drawn, width = figure()
    verify = {
        k: minus([v[LINE.index(t)] for t in TIMES], OBS[k]) for k, v in drawn.items()
    }
    for k, v in verify.items():
        if max(map(abs, v)) > width[k]:
            raise ArithmeticError("Check reading against supplied median")
    return {
        "plan": PLAN,
        "geometry": PIXELS,
        "allowance": width,
        "pixel_minus_source": verify,
        "line": series(LINE, drawn, width, paths),
        "source": series(TIMES, OBS, dict.fromkeys(OBS, 0.0), paths),
    }


def save(report, dest):
    dest.write_text(json.dumps(simplify(report), indent=2, allow_nan=False) + "\n")
    with dest.with_suffix(".csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(
            [
                "version",
                "minute",
                "scheduled",
                "single_median_mg_dl",
                "combination_median_mg_dl",
                *report["source"]["scenarios"],
            ]
        )
        for key in ("line", "source"):
            a = report[key]
            for i, t in enumerate(a["times"]):
                writer.writerow(
                    simplify(
                        [
                            key,
                            t,
                            int(t in TIMES),
                            *(r["values"][i] for r in a["observed"].values()),
                            *(z["values"][i] for z in a["scenarios"].values()),
                        ],
                        6,
                    )
                )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--sources", type=Path)
    args = parser.parse_args()
    if args.sources:
        validate(args.sources)
    result = evaluate()
    save(result, args.out)
    for k in ("line", "source"):
        print(k, result[k]["bounds"])
