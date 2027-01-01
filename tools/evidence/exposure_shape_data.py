"""Figure 2 aggregate readings. No participant rows or image redistribution."""

from __future__ import annotations

import hashlib
from pathlib import Path

PLAN = "19f70a0f47330d67470b6792866b1a8276d1cab8"
IMAGE = "681159a8756d892b8b7ece2b70636fe84215f30e62c9146ab952d967c9f21301"
GROUPS = ("no_diabetes", "T2D")
VISITS = ("baseline", "hours48", "day14")
GLUCOSE = tuple(range(140, 461, 40))
SCALE = {"no_diabetes": 200.0 / 120, "T2D": 2.0}
ZERO = {"no_diabetes": 518.0, "T2D": 518.5}
PIXELS = 1.5
# Manually reviewed coordinates, origin at upper left pixel edge.
# Dots, open circles and downward triangles in the lower panels.
X = {
    "no_diabetes": [113, 139, 165, 190, 223, 253, 281, 312, 341],
    "T2D": [469, 495, 521, 547, 578, 609, 637, 668, 697],
}
Y = {
    "no_diabetes": {
        "baseline": [517.5, 517.0, 509.0, 504.0, 491.0, 469.0, 458.5, 456.0, 434.5],
        "hours48": [425.5, 441.5, 437.5, 429.5, 420.0, 425.0, 414.0, 387.0, 389.0],
        "day14": [428.0, 440.0, 419.5, 419.5, 411.5, 421.0, 374.5, 383.0, 352.5],
    },
    "T2D": {
        "baseline": [513.5, 512.5, 509.0, 501.5, 494.0, 479.5, 469.5, 458.0, 440.0],
        "hours48": [403.0, 419.0, 417.0, 409.0, 408.5, 392.0, 411.0, 395.5, 376.5],
        "day14": [380.0, 371.5, 392.5, 372.5, 376.5, 356.0, 385.5, 376.5, 333.0],
    },
}
SUMMARY = {"no_diabetes": [20.0, 62.0, 69.0], "T2D": [16.0, 57.0, 73.0]}


def verify(path: Path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != IMAGE:
        raise ValueError("Figure version changed")


def readings(visit):
    if visit not in VISITS:
        raise ValueError("Unknown visit")
    return {k: [(ZERO[k] - y) / SCALE[k] for y in Y[k][visit]] for k in GROUPS}
