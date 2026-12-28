"""Reconstruct stance CoP in a fixed foot frame for SOLE_PATH_PROTOCOL.md.

Run as a script beside overground.py. No raw records or per-person outputs.
Schreiber & Moissenet (2019), Figshare 7734767 v8, CC BY 4.0.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import numpy as np


PLAN = "745ce3d6e41c0bdc873052c3709f42100b66746a"
HERE = Path(__file__).resolve().parent
SIDES = ("R", "L")
CONDITIONS = ("C4", "C5")
# From 10% through 90% in 1% steps. All cuts use the force clock.
PHASE = np.arange(10, 91)
HARD = slice(5, -5)
CHANNELS = ("Fx", "Fy", "Fz", "Mx", "My", "Mz")


@dataclass(frozen=True)
class Platform:
    basis: np.ndarray
    center: np.ndarray
    extent: np.ndarray


@dataclass(frozen=True)
class Stance:
    # Local coordinates in percent of heel-to-metatarsal span. Force
    # components use the same axes and percent body weight.
    path: np.ndarray
    loads: np.ndarray
    span: float
    speed: float
    seconds: float


@dataclass(frozen=True)
class Contact:
    plate: Platform
    side: str
    forward: float
    speed: float
    weight: float
    begin: float
    end: float
    markers: np.ndarray
    channels: np.ndarray


class Unusable(ValueError):
    """Prespecified trial exclusions, kept separate from processing errors."""


def platform(c, plate, basis):
    """A horizontal surface, with type 2 channels and zero origin."""
    p = c["parameters"]
    fp = p["FORCE_PLATFORM"]
    channels = fp["CHANNEL"]["value"][:, plate] - 1
    names = tuple(p["ANALOG"]["LABELS"]["value"][i] for i in channels)
    units = tuple(p["ANALOG"]["UNITS"]["value"][i] for i in channels)
    if (
        names != tuple(k + str(plate + 1) for k in CHANNELS)
        or units != ("N",) * 3 + ("Nmm",) * 3
        or not np.array_equal(fp["ORIGIN"]["value"][:, plate], np.zeros(3))
        or not np.allclose(basis[2], [0.0, 0.0, -1.0])
    ):
        raise ValueError("Unexpected platform convention")
    corners = fp["CORNERS"]["value"][:, :, plate].T
    center = corners.mean(axis=0)
    bounds = np.abs((corners - center) @ basis.T)
    if not np.allclose(bounds, bounds[0]) or not np.all(bounds[0, :2] > 0):
        raise ValueError("Unexpected plate geometry")
    return Platform(basis, center, bounds[0, :2])


def surface(plate, raw, *, check_bounds=True):
    # Local Fz is negative under load. Divide the interpolated moments
    # by the interpolated force. Interpolating a ratio would be different.
    if not np.isfinite(raw).all() or (raw[:, 2] >= 0).any():
        raise Unusable("force")
    pos = np.column_stack((-raw[:, 4], raw[:, 3])) / raw[:, 2, None]
    if check_bounds and (np.abs(pos) > plate.extent + 10).any():
        raise Unusable("outside")
    return pos @ plate.basis[:2] + plate.center, raw[:, :3] @ plate.basis


def support(points, side, forward):
    """Average markers before computing the axis. +v is medial on both feet."""
    if not np.isfinite(points).all():
        raise Unusable("markers")
    heel, inner, outer = points.mean(axis=0).reshape(3, 2)
    delta = 0.5 * (inner + outer) - heel
    span = float(np.linalg.norm(delta))
    if not 100 <= span <= 300 or delta[0] * forward <= 0:
        raise Unusable("axis")
    u = delta / span
    sign = 1 if side == "R" else -1
    v = sign * np.array([-u[1], u[0]])
    return heel, np.stack((u, v), axis=1), span


def interpolate(series, times, hz):
    """Only the two neighbouring samples contribute. Refuse extrapolation."""
    t = np.asarray(times) * hz
    if t.min() < 0 or t.max() > len(series) - 1:
        raise Unusable("bounds")
    before = np.floor(t).astype(int)
    weight = (t - before)[:, None]
    return series[before] * (1 - weight) + series[np.ceil(t).astype(int)] * weight


def transfer(points, forces, foot, weight):
    origin, rotation, span = foot
    path = (points[:, :2] - origin) @ rotation * (100 / span)
    loads = np.column_stack((forces[:, :2] @ rotation, forces[:, 2])) * (100 / (weight * 9.80665))
    return path, loads


def measure(row, strict=False, anchor=20):
    cut = HARD if strict else slice(None)
    duration = row.end - row.begin
    selected = interpolate(row.channels, row.begin + duration * PHASE[cut] / 100, 1500)
    if not np.isfinite(selected).all() or (-selected[:, 2] < (100 if strict else 50)).any():
        raise Unusable("load")
    xy, force = surface(row.plate, selected)
    mark = interpolate(row.markers, row.begin + duration * np.arange(anchor, anchor + 21) / 100, 100)
    frame = support(mark, row.side, row.forward)
    pos, loads = transfer(xy, force, frame, row.weight)
    return Stance(pos, loads, frame[2], row.speed, duration)


def check_reference(c, number, metadata, raw, match, checks):
    ids = np.arange(len(raw))
    # Check every loaded raw sample inside the matched contact. Outside
    # limits are an eligibility test at the planned knots, not here.
    i = (ids >= round(match[1] * 1500)) & (ids < round(match[2] * 1500)) & (-raw[:, 2] >= 50)
    if not np.any(i):
        return
    p, f = surface(metadata, raw[i], check_bounds=False)
    reference = c["data"]["platform"][number]
    for key, values in (("center_of_pressure", p), ("force", f)):
        err = float(np.max(np.abs(values - reference[key].T[i])))
        if not np.isfinite(err) or err > 1e-6:
            raise ValueError(f"{key} does not match independent extraction")
        checks[key] = max(err, checks[key])
    checks["contacts"] += 1
    checks["samples"] += int(i.sum())


def prepare(c):
    from overground import quantities, velocity
    from walkway_motion import plate_axes, choose_plate

    q = quantities(c)
    if isinstance(q, str):
        raise Unusable(q)
    speed = velocity(q["origin"], q["right"])
    if not 1.6 <= speed <= 6.5:
        raise Unusable("speed")
    pair = {
        s: choose_plate(q["force"], q[k]) if q[k] else None
        for s, k in zip(SIDES, ("right", "left"), strict=True)
    }
    if pair["R"] and pair["L"] and pair["R"][0] == pair["L"][0]:
        raise Unusable("shared")
    return q, speed, pair, plate_axes(c)


def contact(c, subject, side, checks):
    q, speed, pair, matrices = subject
    match = pair[side]
    if match is None:
        raise Unusable("plate")
    names = [side + "_" + k for k in ("FCC", "FM1", "FM5")]
    if not all(k in q["xyz"] for k in names):
        raise Unusable("markers")
    markers = np.column_stack([q["xyz"][k][:, :2] for k in names])
    number = match[0]
    meta = platform(c, number, matrices[number])
    raw = np.column_stack([q["signals"][k + str(number + 1)] for k in CHANNELS])
    check_reference(c, number, meta, raw, match, checks)
    return Contact(meta, side, q["direction"], speed, q["weight"], match[1], match[2], markers, raw)


def extract(folder, *, conditions=CONDITIONS):
    from overground import trials

    groups = defaultdict(lambda: defaultdict(list))
    screens = defaultdict(Counter)
    checks = Counter()
    for person, kind, record in trials(folder, platforms=True, conditions=conditions):
        try:
            subject = prepare(record)
        except Unusable as error:
            subject = error
        for side in SIDES:
            try:
                if isinstance(subject, Unusable):
                    raise Unusable(str(subject))
                row = contact(record, subject, side, checks)
            except Unusable as error:
                for label in ("main", "strict", "later"):
                    screens[label, side, kind][str(error)] += 1
                continue
            for label in ("main", "strict", "later"):
                table = label, side, kind
                try:
                    value = measure(row, strict=label == "strict", anchor=30 if label == "later" else 20)
                    groups[table][person].append(value)
                    screens[table]["accepted"] += 1
                except Unusable as error:
                    screens[table][str(error)] += 1
    return groups, screens, checks
