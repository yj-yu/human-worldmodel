"""Verify reruns against linear axes in the reference release's SVG output.

Only record maximum pointwise displacement in SVG points. Do not ship
reference artwork or resample the images as surrogate clinical observations.
"""

from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from . import exposure_external as e

CHECK = Path(__file__).with_suffix(".json")


def ticks(panel, axis):
    pts = []
    for item in panel.findall(".//{*}g"):
        if not item.get("id", "").startswith(axis + "tick_"):
            continue
        note = next((k.text for k in item.iter() if k.tag == ET.Comment), None)
        use = item.find(".//{*}use")
        if note is not None and use is not None:
            pts.append((float(note), float(use.get(axis))))
    x, y = np.transpose(pts)
    if len(x) < 3:
        raise ValueError("Insufficient labeled ticks")
    scale, offset = np.polyfit(x, y, 1)
    if max(abs(x * scale + offset - y)) > 1e-5:
        raise ValueError("Nonlinear plot")
    return float(scale), float(offset)


def panel_data(svg, number):
    a = svg.find(f".//{{*}}g[@id='axes_{number}']")
    sx, ox = ticks(a, "x")
    sy, oy = ticks(a, "y")
    lines = []
    for item in a.findall("./{*}g"):
        if not item.get("id", "").startswith("line2d_"):
            continue
        path = item.find("./{*}path")
        # Dashed lines connect data, solid strokes are model paths.
        if path is None or "dasharray" in path.get("style", ""):
            continue
        d = path.get("d", "")
        xy = re.findall(r"[ML] ([-0-9.]+) ([-0-9.]+)", d)
        if len(xy) < 14:
            continue
        x, y = np.array(xy, dtype=float).T
        if np.diff(x).min() < -1e-6:
            raise ValueError("Wrong curve orientation")
        lines.append(((x - ox) / sx, y))
    return lines, sy, oy, sx


def check(root, download=False):
    results = {}
    inputs = e.read_external()
    data = e.groups()
    files = json.loads(e.verified(root, "release.json", e.MANIFEST, download))["files"]
    for study, prefix, count, urine in [
        ("Sarashina2014", "jp_", 4, 3),
        ("Macha2014f", "ckd_", 5, 2),
        ("Macha2014", "", 2, 4),
    ]:
        name = "Fig1_3_Tab2A" if prefix else "Fig2"
        path = f"simulations/{study}/{study}_{name}.svg"
        b = e.verified(root, path, files[path], download)
        svg = ET.fromstring(
            b, parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))
        )
        if prefix:
            keys = [prefix + k for k in ["normal", "mild", "moderate", "severe"]]
            configs = {1: keys, urine: keys}
        else:
            configs = {
                1: ["gem0", "gem"],
                2: ["rif0", "rif"],
                3: ["prob0", "prob"],
                4: ["prob0", "prob"],
            }
        for panel, ids in configs.items():
            lines, scale, offset, sx = panel_data(svg, panel)
            if len(lines) != count:
                raise ValueError((path, panel, len(lines), count))
            # ESRD is intentionally omitted, the first four curves match
            # the released normal, mild, moderate, severe order.
            for key, (time, y) in zip(ids, lines[: len(ids)], strict=True):
                z = inputs[key]
                plasma = panel != urine
                field = "plasma" if plasma else "parent"
                # plasma ng/mL to micromol/L, urinary fraction as %
                # of parent mg to micromol
                unit = 1 / e.MW if plasma else data[key]["mg"] * 10 / e.MW
                hours = np.array(z["times"][1:])
                reference = np.asarray(z["released"][field][1:]) * unit
                if min(hours) < time[0] or max(hours) > time[-1] + 1e-5:
                    raise ValueError("Check plotted time limits")
                dy = offset + scale * reference - np.interp(hours, time, y)
                # A small horizontal offset on a steep rise can look like
                # a large vertical difference. Also check shortest distance
                # from each solver point to the rendered vector segments.
                curve = np.column_stack((sx * time, y))
                steps = np.diff(curve, axis=0)
                left = np.column_stack((sx * hours, offset + scale * reference))
                sep = left[:, None, :] - curve[None, :-1, :]
                fraction = np.clip(
                    np.sum(sep * steps, axis=2)
                    / np.maximum(np.sum(steps**2, axis=1), 1e-20),
                    0,
                    1,
                )
                nearest = np.linalg.norm(
                    sep - fraction[:, :, None] * steps, axis=2
                ).min(1)
                j = int(np.argmax(abs(dy)))
                results[key + "_" + field] = {
                    "n": len(dy),
                    "nearest_pt": nearest.max(),
                    "max_pt": float(abs(dy[j])),
                    "at_h": hours[j],
                    "after_day": float(np.max(abs(dy[hours > 24]))),
                }
    return e.simplify(results, n=7)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--out", type=Path, default=CHECK)
    a = p.parse_args()
    records = check(a.directory, a.fetch)
    e.write(records, a.out)
    print("Max displacement", max(v["max_pt"] for v in records.values()))
