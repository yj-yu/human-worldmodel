"""Digitize Figure 3 of Keegan et al. 2015 (CC BY 4.0) for waveform tests.

Original source 10.1186/s12968-014-0105-x. Pass the JPEG extracted from
page six of the public PDF. Never export individual curves or original images.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HASH = "b336653d29933e2cac338577368c99e49663b2b459119f33e7edf1c8fc5b5209"
# Pairs of time ticks 0 and 1000 ms, velocity ticks 800 and 0 mm/s, measured
# at the center of the gray strokes. Right, then left. Row 8 (right) continues
# above the highest printed tick. Top of panel is given separately there.
BOXES = (
    ((197.37, 705.34, 72.02, 197.62), (879.35, 1387.99, 72.02, 197.62)),
    ((192.45, 705.33, 263.72, 390.42), (875.08, 1387.98, 263.72, 390.41)),
    ((192.45, 705.34, 463.35, 601.76), (875.08, 1387.98, 463.35, 598.36)),
    ((192.45, 705.35, 663.01, 790.11), (875.09, 1387.99, 663.01, 790.10)),
    ((192.44, 705.34, 862.49, 989.10), (875.07, 1387.98, 862.50, 989.10)),
    ((192.44, 705.33, 1062.63, 1189.34), (875.07, 1387.98, 1062.64, 1189.33)),
    ((188.18, 701.07, 1270.19, 1397.30), (870.79, 1383.70, 1270.20, 1397.29)),
    ((190.95, 705.33, 1495.00, 1596.96), (870.78, 1383.70, 1469.60, 1596.95)),
    ((188.18, 701.07, 1669.84, 1796.48), (870.79, 1383.71, 1669.84, 1796.48)),
    ((192.45, 705.34, 1877.38, 2004.45), (875.08, 1387.98, 1877.38, 2014.29)),
)
GRID = np.arange(50, 651, 10, dtype=float)
EXCLUDED = (3, 1)


def require(value, message):
    if not value:
        raise ValueError(message)


def pixels(path: Path):
    from PIL import Image

    with path.open("rb") as f:
        require(hashlib.file_digest(f, "sha256").hexdigest() == HASH, "Fig. 3 checksum")
    with Image.open(path) as image:
        require(image.size == (1420, 2098) and image.mode == "RGB", "figure dimensions")
        return np.asarray(image, dtype=np.int16)


@dataclass(frozen=True)
class Trace:
    ms: np.ndarray
    speed: np.ndarray

    def sample(self, grid=GRID):
        return np.interp(grid, self.ms, self.speed)

    def visible(self, grid=GRID, margin=2.0):
        return (
            np.min(np.abs(np.asarray(grid)[:, None] - self.ms[None, :]), axis=1)
            <= margin
        )

    def gap(self, grid=GRID):
        inner = self.ms[(self.ms > min(grid)) & (self.ms < max(grid))]
        return float(np.max(np.diff(np.r_[min(grid), inner, max(grid)])))


def columns(chroma, box, top, repeat, threshold):
    x, X, y, Y = box
    a, b, c, d = map(round, (x, X, top, Y))
    area = chroma[c : d + 1, a : b + 1]
    visible = (area if repeat else -area) >= threshold
    slots = np.nonzero(visible.any(0))[0]
    require(len(slots) >= 2, "no trace")
    first = visible.argmax(0)[slots]
    last = (len(visible) - 1) - visible[::-1].argmax(0)[slots]
    ts = 1000 * (slots + a - x) / (X - x)
    speed = 800 * (Y - c - 0.5 * (first + last)) / (Y - y)
    return Trace(ts, speed)


def traces(rgb, threshold=55):
    require(rgb.shape == (2098, 1420, 3), "figure dimensions")
    chroma = rgb[:, :, 0].astype(np.int16) - rgb[:, :, 2].astype(np.int16)
    output = {}
    for person, lr in enumerate(BOXES):
        for side, box in enumerate(lr):
            top = 1469.60 if (person, side) == (7, 0) else box[2]
            for repeat in [False, True]:
                if repeat and (person, side) == EXCLUDED:
                    continue
                result = columns(chroma, box, top, repeat, threshold)
                output[person, side, repeat] = result
    return output


def summary(curves):
    result = {}
    for repeat in [False, True]:
        data = [v for (_, _, r), v in curves.items() if r == repeat]
        masks = np.array([v.visible() for v in data])
        gaps = [v.gap() for v in data]
        values = np.array([v.sample() for v in data])
        result["second" if repeat else "first"] = {
            "n": len(data),
            "visible": float(masks.mean()),
            "least": float(masks.mean(axis=1).min()),
            "medianMaxGap": float(np.median(gaps)),
            "largestGap": max(gaps),
            "meanSpeed": float(values.mean()),
            "meanMaximum": float(values.max(axis=1).mean()),
            "meanPeakMS": float(GRID[values.argmax(axis=1)].mean()),
            "fullyCovered": sum(
                int(v.ms[0] <= GRID[0] and v.ms[-1] >= GRID[-1]) for v in data
            ),
        }
    return result
