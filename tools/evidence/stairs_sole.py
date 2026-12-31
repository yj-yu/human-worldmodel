"""Shoe roll, contact and solid stair clearances in mm."""

from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import numpy as np


@dataclass(frozen=True)
class Anatomy:
    upper: float
    lower: float
    side: float
    ball: np.ndarray
    hull: np.ndarray
    sole: int
    yaw: float = 8


def shoe():
    path = Path(__file__).with_name("stairs_shoes.cjs")
    raw = json.loads(subprocess.check_output(["node", path], timeout=30))
    b = {k: np.asarray(x) * 1000 for k, x in raw["joints"].items()}

    def axis(x):
        x, y, z = (x - b["ankle"]).T
        c, s = np.cos(0.4363), np.sin(0.4363)
        return np.column_stack([x * c - z * s, y, x * s + z * c])

    def local(src):
        src = np.asarray(src)
        return np.column_stack((axis(src[:, :3] * 1000), src[:, 3]))

    rim = local(raw["hull"])
    shell = local(raw["shell"])
    # Keep the entire bottom. For the upper and trims keep support
    # points in each direction for each of the quantized bindings.
    ring = np.arange(48) * np.pi / 24
    axes = np.array([np.sin(ring), np.cos(ring)])
    rows = []
    for t in np.unique(shell[:, 3]):
        band = shell[shell[:, 3] == t]
        for d in [-1, 1]:
            depth = band[:, 2] * np.cos(0.14) + d * band[:, 0] * np.sin(0.14)
            scores = np.column_stack((band[:, 1], depth)) @ axes
            rows.append(band[np.unique(np.argmax(scores, axis=0))])
    hull = np.unique(np.vstack(rows), axis=0)
    return Anatomy(
        np.linalg.norm(b["hip"] - b["knee"]),
        np.linalg.norm(b["knee"] - b["ankle"]),
        b["hip"][0],
        axis(b["ball"])[0],
        np.vstack((rim, hull)),
        len(rim),
    )


def profile(rig, pitch, tip):
    """Rotate about the ankle, then blend about a common metatarsal axis.

    The skinning quaternions of the foot and toes share the same
    yaw and a single pivot. Normalizing their weighted sum gives
    the exact half-angle used by the dual-quaternion shader.
    """
    x, y, z, w = rig.hull.T
    _, by, bz = rig.ball
    a = np.radians(pitch)[:, None]
    b = np.radians(tip)[:, None]
    h = 2 * np.arctan2(
        (1 - w) * np.sin(a / 2) + w * np.sin(b / 2),
        (1 - w) * np.cos(a / 2) + w * np.cos(b / 2),
    )
    c, s = np.cos(h), np.sin(h)
    up = by * np.cos(a) + bz * np.sin(a) + (y - by) * c + (z - bz) * s
    fwd = bz * np.cos(a) - by * np.sin(a) + (z - bz) * c - (y - by) * s
    yaw = np.radians(rig.yaw)
    return np.stack(
        (x * np.cos(yaw) + fwd * np.sin(yaw), up, fwd * np.cos(yaw) - x * np.sin(yaw)),
        axis=-1,
    )


def roll(rig, cloud):
    """Integrate no slip about the moving lower envelope in the sole.

    Use the average of the material point leaving support and the
    one entering. The 1.6 mm stand-off accommodates protruding tread.
    """
    base = cloud[:, : rig.sole]
    k = np.argmin(base[:, :, 1], axis=1)
    i = np.arange(len(k))
    step = base[1:] - base[:-1]
    v = (step[i[:-1], k[:-1]] + step[i[:-1], k[1:]]) / 2
    places = np.vstack([np.zeros(3), -np.cumsum(v, axis=0)])
    places[:, 1] = 1.6 - base[i, k, 1]
    return places


def edges(sign, rise, depth, loop):
    # Each stair is the union of semi-infinite solid quadrants.
    # The end floors extend in opposite directions. Infinite flights
    # need only the faces reachable within the tracked interval.
    n = np.arange(-4, 9) if loop else np.arange(5)
    y = n * rise * sign
    z = (n - (sign == 1)) * depth
    if not loop:
        z[0 if sign == 1 else -1] = -sign * 1e5
    return np.stack([y, z], axis=1)


def closest(points, edges, sign):
    """Narrow phase for each frame. Return the nearest corner pair.

    Positive distances lie outside the union. The max of the two
    signed face distances gives a conservative corner clearance.
    """
    n = len(points)
    val = np.full(n, np.inf)
    pair = np.zeros((n, 2))
    for y, z in edges:
        # Broad phase: only two neighbours usually need the full scan.
        lo = np.maximum(
            np.min(points[:, :, 0], axis=1) - y,
            np.min(-sign * points[:, :, 1], axis=1) + sign * z,
        )
        i = np.flatnonzero(lo < val)
        if not len(i):
            continue
        a = points[i, :, 0] - y
        b = (z - points[i, :, 1]) * sign
        which = np.argmin(np.maximum(a, b), axis=1)
        k = np.arange(len(i))
        one, two = a[k, which], b[k, which]
        v = np.maximum(one, two)
        use = v < val[i]
        val[i[use]] = v[use]
        pair[i[use], 0] = one[use]
        pair[i[use], 1] = two[use]
    return val, pair
