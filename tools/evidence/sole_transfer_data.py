"""Read WBDS overground force and marker text files one pass at a time.

Fukuchi, Fukuchi & Duarte (2018), Figshare 5722711 v6, CC BY 4.0.
Use SOLE_TRANSFER_PROTOCOL.md for annotations, windows and exclusions.
"""

from __future__ import annotations

import csv
import io
import re
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import sole_path_data as source
else:
    import sole_path_data as source


LABELS = (("R", "FP_RightFoot"), ("L", "FP_LeftFoot"))
GROUPS = ("main", "low", "strict")
SKIP = source.Unusable


def records(directory, *, second="F"):
    from gait_timing import ARCHIVE, INFO, verify_file

    expected = {"F": 1106, "S": 1069}[second]
    info = directory / "WBDSinfo.csv"
    data = directory / "WBDSascii.zip"
    verify_file(data, ARCHIVE)
    verify_file(info, INFO)
    with info.open(encoding="cp1252", newline="") as f:
        rows = [
            row
            for row in csv.DictReader(f)
            if re.fullmatch(rf"WBDS\d\dwalkO\d\d[C{second}]grf\.txt", row["FileName"])
        ]
    if (
        len(rows) != expected
        or len({r["Subject"] for r in rows}) != 42
        or len({r["FileName"] for r in rows}) != len(rows)
    ):
        raise ValueError("Unexpected WBDS release inventory")
    with ZipFile(data) as archive:
        for r in sorted(rows, key=lambda v: v["FileName"]):
            yield archive, r


def plates(current, other):
    """Select annotated single plates independent of the measured path."""

    def tokens(text):
        # One slower-walk annotation uses three dashes for an unassigned foot.
        if text.strip() in ("--", "---"):
            return []
        parts = []
        for segment in text.split(","):
            segment = segment.strip()
            if not re.fullmatch("FP[1-5](?:_[1-5])*", segment):
                raise ValueError("Unrecognised WBDS plate label")
            parts.append(tuple(int(x) for x in segment[2:].split("_")))
        return parts

    rows = tokens(current)
    single = {t[0] for t in rows if len(t) == 1}
    conflict = {k for part in tokens(other) for k in part}
    return sorted(single - conflict), sum(len(t) > 1 for t in rows), len(single & conflict)


def table(file, columns):
    header = file.readline().decode("ascii").strip().split("\t")
    indexes = [header.index(k) for k in columns]
    # The producer sometimes leaves empty cells. Keep their missingness.
    data = np.genfromtxt(file, delimiter="\t", usecols=indexes, dtype=float, ndmin=2)
    return dict(zip(columns, data.T, strict=True))


def read(archive, name, sides, numbers):
    stem = "51subjs/" + name[:-7]
    fields = ["Time"] + [k + str(i) for i in numbers for k in ("Fy", "COPx", "COPz")]
    grf = table(io.BytesIO(archive.read(stem + "grf.txt")), fields)
    keys = ["Time", "R.GTRX", "L.GTRX"]
    keys.extend(s + "." + k + d for s in sides for k in ("Heel", "MT1", "MT5") for d in "XYZ")
    mkr = table(io.BytesIO(archive.read(stem + "mkr.txt")), keys)
    return clocks(grf, mkr)


def clocks(grf, mkr):
    n = len(grf["Time"])
    m = len(mkr["Time"])
    if (
        abs(n - 2 * m) > 2
        or not np.array_equal(grf["Time"], np.arange(1, n + 1))
        or not np.allclose(mkr["Time"], np.arange(m) / 150, rtol=0, atol=0.0006)
    ):
        raise SKIP("clock")
    hip = (mkr["R.GTRX"] + mkr["L.GTRX"]) / 2
    forward = np.sign(hip[-1] - hip[0])
    if not np.isfinite(forward) or forward == 0:
        raise SKIP("pelvis")
    return grf, mkr, forward


def contact(force, minimum, weight):
    from scipy.signal import butter, sosfiltfilt

    if not np.isfinite(force).all() or len(force) < 20:
        raise SKIP("signal")
    smooth = sosfiltfilt(butter(4, 15, fs=300, output="sos"), force)
    edges = np.diff((smooth >= minimum).astype(np.int8))
    starts = np.flatnonzero(edges == 1) + 1
    stops = np.flatnonzero(edges == -1) + 1
    if smooth[0] >= minimum:
        stops = stops[1:]
    if smooth[-1] >= minimum:
        starts = starts[:-1]
    options = [
        (int(a), int(b))
        for a, b in zip(starts, stops, strict=True)
        if 75 <= b - a <= 390 and smooth[a:b].max() >= 0.5 * weight * 9.80665
    ]
    if len(options) != 1:
        raise SKIP("contact")
    return options[0]


def anchors(markers, side, forward, start, stop):
    points = np.column_stack([markers[side + "." + k + d] for k in ("Heel", "MT1", "MT5") for d in "XYZ"])
    # Fill no missing triples. Map X,-Z to the same forward and leftward
    # floor coordinates as X,Y in the first study.
    xyz = points.reshape(len(points), 3, 3)
    absent = (~np.isfinite(xyz)).any(axis=2) | (xyz == 0).all(axis=2)
    points = xyz[:, :, (0, 2)] * np.array([1.0, -1.0])
    points[absent] = np.nan
    ticks = start + (stop - start) * np.arange(20, 41) / 100
    foot = source.interpolate(points.reshape(len(points), 6), ticks / 300, 150)
    origin, rotation, span = source.support(foot, side, forward)
    _, inner, outer = foot.mean(axis=0).reshape(3, 2)
    if (inner - outer) @ rotation[:, 1] <= 0:
        raise SKIP("medial")
    return origin, rotation, span


def trace(grf, plate, start, stop, strict):
    n = str(plate)
    force = grf["Fy" + n]
    phases = source.PHASE[source.HARD] if strict else source.PHASE
    at = start + (stop - start) * phases / 100
    # Work in the native sample number domain, preserving exact on-grid samples.
    lo, hi = np.floor(at).astype(int), np.ceil(at).astype(int)
    if lo.min() < 0 or hi.max() >= len(force):
        raise SKIP("bounds")

    def moment(indices):
        f = force[indices, None]
        xy = np.column_stack((grf["COPx" + n][indices], -grf["COPz" + n][indices]))
        if not np.isfinite(f).all() or not np.isfinite(xy).all():
            raise SKIP("samples")
        if (f < (100 if strict else 50)).any():
            raise SKIP("load")
        return np.column_stack((f * xy, f))

    fraction = (at - lo)[:, None]
    result = (1 - fraction) * moment(lo) + fraction * moment(hi)
    return result[:, :2] / result[:, 2, None]


def path(trial, side, plate, weight, tag):
    g, m, forward = trial
    a, b = contact(g["Fy" + str(plate)], 5 if tag == "low" else 20, weight)
    origin, rotation, span = anchors(m, side, forward, a, b)
    centres = trace(g, plate, a, b, tag == "strict")
    return (centres - origin) @ rotation * (100 / span)


def extract(folder):
    groups = defaultdict(lambda: defaultdict(list))
    screens = defaultdict(Counter)
    ages = {}
    for archive, row in records(Path(folder)):
        person = row["Subject"]
        age = ages.setdefault(person, row["AgeGroup"])
        if age != row["AgeGroup"] or age not in ("Young", "Older"):
            raise ValueError("Age stratum changed")
        name = row["FileName"]
        kind = name[-8]
        speed = float(row["GaitSpeed(m/s)"]) * 3.6
        weight = float(row["Mass"])
        if not np.isfinite(weight) or weight <= 0:
            raise ValueError("Mass units")
        chosen = {}
        for j, (side, key) in enumerate(LABELS):
            numbers, splits, conflicts = plates(row[key], row[LABELS[1 - j][1]])
            for tag in GROUPS:
                screen = screens[tag, side, kind]
                screen["passes"] += 1
                screen["splitTokens"] += splits
                screen["sharedPlates"] += conflicts
                if not numbers:
                    screen["noPlate"] += 1
                else:
                    screen["candidates"] += len(numbers)
            if numbers:
                chosen[side] = numbers
        if not chosen:
            continue
        try:
            if not np.isfinite(speed) or speed <= 0:
                raise SKIP("speed")
            data = read(archive, name, chosen, sorted({i for ids in chosen.values() for i in ids}))
        except SKIP as error:
            for side, ids in chosen.items():
                for tag in GROUPS:
                    screens[tag, side, kind][str(error)] += len(ids)
            continue
        for side, numbers in chosen.items():
            for tag in GROUPS:
                screen = screens[tag, side, kind]
                contacts = []
                for number in numbers:
                    try:
                        contacts.append(path(data, side, number, weight, tag))
                    except SKIP as error:
                        screen[str(error)] += 1
                if contacts:
                    screen["retainedPasses"] += 1
                    screen["accepted"] += len(contacts)
                    groups[tag, side, kind][person].append((np.mean(contacts, axis=0), speed))
    return groups, screens, ages
