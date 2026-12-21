"""Reading graph coordinates from De Gaetano et al., PLOS ONE (2014).
See RENAL_TIME.md for CC BY 4.0 attribution and limits of reconstruction.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

PIXELS = Path(__file__).with_name("renal_time_pixels.json")
MOLAR = 180.156  # mg/mmol


@dataclass(frozen=True)
class Point:
    minute: int
    value: float
    units_per_pixel: float


@dataclass(frozen=True)
class Trace:
    filtration: float  # L/min
    at: np.ndarray  # nominal minutes
    plasma: np.ndarray  # mmol/L
    times: np.ndarray  # nominal minutes
    rates: np.ndarray  # mg/min


def marks():
    return json.loads(PIXELS.read_bytes())


def verify_images(folder: Path):
    """Check TIFF checksums and 12 ink positions on every open circle.

    Read RGB as in the published PDF. This detects transposed coordinates
    and many missing or displaced rings. Lines can also cross the rim.
    """
    from PIL import Image

    source = marks()
    n = []
    for k in (2, 3, 4):
        row = source[f"F{k}"]
        path = folder / f"pone.0086963.g00{k}.tif"
        if sha256(path.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError(path.name)
        with Image.open(path) as image:
            rgb = np.asarray(image)[:, :, :3]
            darkness = 1.0 - rgb.mean(axis=-1) / 255
        dots = [
            point for panel in row["plasma" if k == 2 else "loss"] for point in panel
        ]
        for x, y in dots:
            for d in (-3, 0, 3):
                if (
                    min(
                        darkness[y + j, x + i]
                        for i, j in [(d, 6), (d, -6), (6, d), (-6, d)]
                    )
                    < 0.42
                ):
                    raise ValueError(f"Missing rim in F{k} near {x},{y}")
        n.append(len(dots))
    return n


def scaling(labels, pixels):
    """Least squares. Through the marked zero for the urinary rate."""
    a = np.asarray(labels, float)
    p = np.asarray(pixels, float)
    if len(p) < 2 or not np.all(np.diff(p) < 0) or not np.all(np.diff(a) > 0):
        raise ValueError("Tick order")
    start = a[0] if a[0] == 0 else a.mean()
    pos = p[0] if a[0] == 0 else p.mean()
    s = np.dot(a - start, p - pos) / np.dot(p - pos, p - pos)
    return start - s * pos, s


def read_chart(source, k, panel):
    row = source[f"F{k}"]
    minutes, pixels = row["short" if panel == 4 else "x"]
    slope, origin = np.polyfit(pixels, minutes, 1)
    a, s = scaling(*row["y"][panel])
    vals = {}
    for x, y in row["plasma" if k == 2 else "loss"][panel]:
        t = x * slope + origin
        i = round(t)
        if abs(t - i) >= 0.31 or i in vals or (vals and i <= max(vals)):
            raise ValueError(f"Ambiguous marker near {x}")
        vals[i] = Point(i, a + s * y, s)
    return vals


def series(mode="mean", rng=None):
    """Pair digitizations by minute, count a marker at most once."""
    if mode not in ("mean", "fig3", "fig4", "overlap"):
        raise ValueError(mode)
    source = marks()
    out = []
    for panel, filtration in enumerate(source["filtration_ml_min"]):
        plasma, a, b = [read_chart(source, i, panel) for i in (2, 3, 4)]
        if min(plasma) != 0:
            raise ValueError("No baseline")
        xs = sorted(plasma)
        errors = np.zeros(len(xs)) if rng is None else rng.uniform(-2, 2, len(xs))
        g = [
            plasma[t].value + d * plasma[t].units_per_pixel
            for t, d in zip(xs, errors, strict=True)
        ]
        keys = {
            "mean": a.keys() | b.keys(),
            "fig3": a.keys(),
            "fig4": b.keys(),
            "overlap": a.keys() & b.keys(),
        }[mode]
        times = sorted(t for t in keys if 5 <= t <= max(xs))
        if not times or min(times) > 5 or max(times) < 25 or min(g) <= 0:
            raise ValueError("Panel support")
        loss = []
        for t in times:
            selected = [a] if mode == "fig3" else [b] if mode == "fig4" else [a, b]
            error = 0 if rng is None else rng.uniform(-2, 2)
            arrivals = [
                max(0, rec[t].value + error * rec[t].units_per_pixel)
                for rec in selected
                if t in rec
            ]
            loss.append(MOLAR * sum(arrivals) / len(arrivals))
        out.append(
            Trace(
                filtration / 1000,
                np.array(xs),
                np.array(g),
                np.array(times),
                np.array(loss),
            )
        )
    return out


def comparison():
    source = marks()
    differences, single = [], []
    for j in range(5):
        a, b = [read_chart(source, k, j) for k in (3, 4)]
        for t in sorted(set(a) | set(b)):
            if t in a and t in b:
                differences.append(
                    MOLAR * abs(max(0.0, a[t].value) - max(0.0, b[t].value))
                )
            else:
                single.append([j + 1, t, 3 if t in a else 4])
    return {
        "paired": len(differences),
        "single": single,
        "mean_abs_mg_min": float(np.mean(differences)),
        "max_abs_mg_min": max(differences),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    print(verify_images(p.parse_args().folder))
    print(comparison())
