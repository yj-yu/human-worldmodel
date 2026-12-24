"""Replay the prospectively specified forehead comparison on two published means.

The scalar readings are adapted from Fig. 4 in Baker et al. (2019), CC BY 4.0.
Reference inputs from Taylor & Machado-Moreira (2013), CC BY 2.0. Source links,
licences, pixel conventions and study limitations are in FOREHEAD.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from itertools import product
from pathlib import Path
from statistics import fmean

BARS = (426, 398)
ZERO, NINE = 521, 334
DIGEST = "0ef7965a8c4bb9df499a6c645a93027512cbd7235dcaca511600b8a9afb662e3"
# T&M Tables 3/4 (reference body and exercise) and text near Figures 7/8.
EXERCISE = 1_000_000 / (60 * 18_070)
RATIOS = {"F": 3.389 / EXERCISE, "U": 1.0, "H": 2.450 / EXERCISE}


def pixels(path: Path) -> tuple[int, int]:
    """Verify the image and locate each upper bar edge, excluding error bars."""
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the original PMC Figure 4 JPEG")
    from PIL import Image

    with Image.open(path) as im:
        if im.size != (793, 577) or im.mode != "L":
            raise ValueError("Image geometry changed")

        def top(columns: tuple[int, ...]) -> int:
            # Skip the error bar cap, stem and the common dashed y=1 line.
            return next(
                y
                for y in range(377, 499)
                if all(im.getpixel((x, y)) < 160 for x in columns)
            )

        bars = top((746, 747, 750)), top((753, 754, 757, 758))
        if bars != BARS:
            raise ValueError(f"Review bar boundaries {bars}")
        return bars


def ratios(low: int, mod: int, zero: int = ZERO, nine: int = NINE) -> list[float]:
    return [9 * (zero - y) / (zero - nine) for y in (low, mod)]


def score(observed: list[float]) -> dict:
    summary = {}
    for name, candidate in RATIOS.items():
        errors = [candidate - o for o in observed]
        summary[name] = {
            "ratio": candidate,
            "errors": errors,
            "mae": fmean(map(abs, errors)),
        }
    return summary


def sensitivity(anchors: bool) -> dict:
    """Enumerate independent pixel shifts, with optional shared axis uncertainty."""
    offsets = range(-2, 3)
    anchor = offsets if anchors else [0]
    tests = [
        ratios(BARS[0] + a, BARS[1] + b, ZERO + z, NINE + n)
        for a, b, z, n in product(offsets, offsets, anchor, anchor)
    ]
    changes = []
    for test in tests:
        scores = score(test)
        changes.append(
            [
                abs(f) - abs(u)
                for f, u in zip(
                    scores["F"]["errors"], scores["U"]["errors"], strict=True
                )
            ]
        )
    return {
        "cases": len(tests),
        "observations": [[min(v), max(v)] for v in zip(*tests, strict=True)],
        "mae_change": [min(map(fmean, changes)), max(map(fmean, changes))],
        "largest_change": [max(v) for v in zip(*changes, strict=True)],
        "supported": all(max(c) < 0 for c in changes),
    }


def evaluate() -> dict:
    observations = ratios(*BARS)
    scores = score(observations)
    return {
        "observed": observations,
        "scores": scores,
        "mae_change": scores["F"]["mae"] - scores["U"]["mae"],
        "pixels": sensitivity(False),
        "pixels_and_anchors": sensitivity(True),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--figure", type=Path, help="verify the local CC BY image (Pillow)"
    )
    args = parser.parse_args()
    if args.figure:
        pixels(args.figure)
    print(json.dumps(evaluate(), indent=2, allow_nan=False))
