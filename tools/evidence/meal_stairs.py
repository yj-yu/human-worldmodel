"""Audit the frozen mixed-meal stair predictions against published aggregates.

Only the two printed triples and horizontal *mean bars* enter the check.
The chart reader runs locally on the pinned CC BY 4.0 figure files.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from itertools import groupby, product
from pathlib import Path
from statistics import mean
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REPORT = HERE / "meal_stairs.json"
ASSET = ROOT / "src/human_worldmodel/studio3d/assets/hwm_meal_stairs_data.js"
SOURCE = "10.1016/j.jesf.2024.03.004"
PLAN = "4cd238ab59fadfcaf19b8280861fd69a80f5f2c8"
SHA = {
    "PMC10987319.1.xml": "90cfaf49f06913b2c7ba619530aa74160dcf25d9d69a031ff66a9c39e279ef9c",
    "gr1.jpg": "6853ebc0ed5e24cdea132746ffe97d333e0eff7d122c7122ef64915ac7ae7f75",
    "gr2.jpg": "8ea47508ed4ab3da06ff92ff5532d38ee043f495d92371dcaa6b3ef6c03a6342",
}
# Axis, tick marks, centres of arms and their one-pixel ordinate readings.
SCALES = {
    "glucose": (146, (100, 50, 0, -50), (225, 342, 458, 575)),
    "insulin": (127, (15, 10, 5, 0, -5), (208, 330, 451, 572)),
}
PUBLISHED = {
    "glucose": {
        "printed": [-14.0, -18.4, -10.0],
        "ticks": [34, 192.5, 350.5, 509],
        "bars": [334.5, 379, 393.5, 366.5],
        "missing": 10,
    },
    "insulin": {
        "printed": [-1.8, -2.8, -1.1],
        "ticks": [35.5, 167, 298.5, 430.5, 561.5],
        "bars": [264.5, 311.5, 339.5, 294.5],
        "missing": 7,
    },
}


def locked(folder, name):
    path = (Path(folder) / name).resolve(strict=True)
    if path.is_relative_to(ROOT) or path.stat().st_size > 2000000:
        raise ValueError("Keep the original article outside this checkout")
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA[name]:
        raise ValueError("Unexpected article or image")
    return path


def runs(photo, x0, x1, minimum):
    # The long horizontal centre bars are about 80 pixels wide. SD caps
    # are about 40. Ignore the frame and require multiple consecutive rows.
    rows = []
    for y in range(25, photo.height - 150):
        code = "".join(
            "1" if photo.getpixel((x, y)) <= 128 else "0" for x in range(x0, x1)
        )
        if "1" * minimum in code:
            rows.append(y)
    result = []
    for _, group in groupby(enumerate(rows), key=lambda z: z[1] - z[0]):
        seq = [row for _, row in group]
        if len(seq) >= 2:
            result.append(mean(seq))
    return result


def verify(folder):
    doc = ET.parse(locked(folder, "PMC10987319.1.xml"))
    from PIL import Image

    for j, (name, (x, levels, columns)) in enumerate(SCALES.items(), 1):
        row = PUBLISHED[name]
        entry = doc.find(f".//sec[@id='sec3.{j}']/p")
        text = " ".join("".join(entry.itertext()).split()).replace("−", "-")
        matches = re.findall(r"(\d+) minute SCD(?: conditions)? \((-\d+\.\d) ", text)
        if matches[:3] != [
            (str(duration), f"{v:.1f}")
            for duration, v in zip([1, 3, 10], row["printed"], strict=True)
        ]:
            raise ValueError("Printed comparisons changed")
        with Image.open(locked(folder, f"gr{j}.jpg")) as photo:
            if photo.mode != "L" or photo.width != 656:
                raise ValueError("Wrong chart encoding")
            ticks = runs(photo, x - 20, x + 1, 16)
            bars = [runs(photo, c - 40, c + 40, 63)[0] for c in columns]
            if (
                len(ticks) != len(levels)
                or ticks != row["ticks"]
                or bars != row["bars"]
            ):
                raise ValueError(f"{name} mean bar check failed {ticks} {bars}")


def read_chart(name):
    s = PUBLISHED[name]
    ticks = s["ticks"]
    units = SCALES[name][1]

    def map_pixel(row, axis):
        u = mean(units)
        y = mean(axis)
        slope = sum((t - y) * (v - u) for t, v in zip(axis, units, strict=True)) / sum(
            (t - y) ** 2 for t in axis
        )
        return u + (row - y) * slope

    absolute = [map_pixel(z, ticks) for z in s["bars"]]
    bounds = []
    differences = []
    for j, bar in enumerate(s["bars"]):
        # Jointly perturb the tick rows and plotted quantities. Keep a
        # common scale for both arms when taking a difference.
        vals = []
        contrasts = []
        for e in product((-1, 0, 1), repeat=len(ticks)):
            axis = [t + delta for t, delta in zip(ticks, e, strict=True)]
            for a, b in product((-1, 1), repeat=2):
                v = map_pixel(bar + a, axis)
                vals.append(v)
                contrasts.append(v - map_pixel(s["bars"][0] + b, axis))
        bounds.append([min(vals), max(vals)])
        if j:
            differences.append([min(contrasts), max(contrasts)])
            value = s["printed"][j - 1]
            if min(contrasts) > value + 0.05 or max(contrasts) < value - 0.05:
                raise ValueError("Plotted and printed differences disagree")
    return {
        **s,
        "absolute": absolute,
        "barRange": bounds,
        "differenceRange": differences,
    }


def metric(prediction, reference):
    if min(len(prediction), len(reference)) != 3 or not all(
        math.isfinite(x) for x in [*prediction, *reference]
    ):
        raise ValueError("Expected three finite contrasts")
    e = [abs(a - b) for a, b in zip(prediction, reference, strict=True)]
    ref = list(map(abs, reference))
    count = sum(a < b for a, b in zip(e, ref, strict=True))
    return {
        "mae": mean(e),
        "zero": mean(ref),
        "better": count,
        "pass": count >= 2 and mean(e) < mean(ref),
    }


def score(cells, key):
    name = "glucose" if key == "contrastG" else "insulin"
    ref = PUBLISHED[name]["printed"]
    pred = [x[key] for x in cells[1:]]
    if [x["duration"] for x in cells] != [0, 1, 3, 10]:
        raise ValueError("Wrong time grid")
    for row in cells:
        if abs(row[key] - (row[name] - cells[0][name])) > 1.1e-6:
            raise ValueError("Forecast changed")
    # Piecewise linear absolute errors may reach an extremum at a
    # prediction or at zero, so include any interior breakpoints.
    domains = []
    for x, y in zip(ref, pred, strict=True):
        a, b = x - 0.05, x + 0.05
        domains.append([a, b, *[z for z in (0, y, y / 2) if a <= z <= b]])
    rm = [metric(pred, w) for w in product(*domains)]
    return {
        "forecast": pred,
        **metric(pred, ref),
        "roundingStable": len({r["pass"] for r in rm}) == 1,
        "maeRange": [min(r["mae"] for r in rm), max(r["mae"] for r in rm)],
    }


def build():
    prior = json.loads((HERE / "meal_stairs_prior.json").read_text())
    rows = prior.pop("variants")
    results = []
    for run in rows:
        cells = run.pop("cells")
        results.append(
            {
                **run,
                "glucose": score(cells, "contrastG"),
                "insulin": score(cells, "contrastI"),
                "changes": {k: [x[k] for x in cells] for k in SCALES},
            }
        )
    return {
        "plan": PLAN,
        "source": SOURCE,
        "sha256": SHA,
        **prior,
        "study": {k: read_chart(k) for k in SCALES},
        "variants": results,
    }


def tidy(v):
    if isinstance(v, float):
        return round(v, 6)
    if isinstance(v, dict):
        return {k: tidy(x) for k, x in v.items()}
    if isinstance(v, list):
        return [tidy(x) for x in v]
    return v


def render(report):
    opts = {"allow_nan": False, "sort_keys": True}
    v = tidy(report)
    data = json.dumps(v, indent=2, **opts) + "\n"
    stage = {
        "source": SOURCE,
        "plan": PLAN,
        "study": v["study"],
        "profile": v["profile"],
        "reference": v["variants"][0],
    }
    web = (
        "/* Moore et al. (2024), CC BY 4.0. Adapted group statistics and simulated contrasts. */\n"
        "globalThis.HWMStudio.MealStairsData = "
        + json.dumps(stage, separators=(",", ":"), **opts)
        + ";\n"
    )
    return {REPORT: data, ASSET: web}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    a = p.parse_args()
    if a.source:
        verify(a.source)
    elif a.write:
        p.error("Provide the pinned article and both figures to write the result")
    report = build()
    for file, data in render(report).items():
        if a.write:
            file.write_text(data, encoding="utf-8")
        elif file.read_text(encoding="utf-8") != data:
            raise SystemExit(f"Stale {file.name}")
    for k in SCALES:
        print(k, tidy(report["variants"][0][k]), tidy(report["study"][k]["absolute"]))


if __name__ == "__main__":
    main()
