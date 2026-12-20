"""Fukuchi, Fukuchi & Duarte's running biomechanics release 5.

The archive and article describe CC BY 4.0. See RUN_PROTOCOL.md for the
pilot, inclusion criteria, sampling frequencies and phase definitions.
"""

from __future__ import annotations

import hashlib
import urllib.request
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
DOI = "10.6084/m9.figshare.4543435.v5"
JOINTS = ("hip", "knee", "ankle")
SPEEDS = (2.5, 3.5, 4.5)
COLUMNS = 100
FREQUENCY = 300
DEVELOPMENT = range(2, 29)
EXTENSION = range(29, 40)


def sources(manifest):
    files = {}
    for line in Path(manifest).read_text().splitlines():
        name, remote, digest = line.split()
        if name in files or Path(name).name != name or not name.startswith("RBDS"):
            raise ValueError("Invalid file list")
        files[name] = (int(remote), digest)
    return files


def fetch(directory, name, files, download=False):
    remote, digest = files[name]
    path = Path(directory) / name
    missing = not path.exists()
    if missing and download:
        if path.resolve().is_relative_to(HERE.parents[1]):
            raise ValueError("Choose an external directory for the study files")
        url = f"https://ndownloader.figshare.com/files/{remote}"
        with urllib.request.urlopen(url, timeout=60) as stream:
            data = stream.read((16 if name.endswith(".c3d") else 2) << 20)
    else:
        data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected data for {name}, expected Figshare v5")
    if missing:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as out:
            out.write(data)
    return data


@dataclass(frozen=True)
class Trial:
    person: int
    speed: float
    angles: np.ndarray
    timing: np.ndarray | None = None
    sensitivity: np.ndarray | None = None
    contact_first: np.ndarray | None = None
    peak_cadence: float | None = None


def curves(table, speed):
    # The paper defines global Z as mediolateral. Each side's first
    # contact is the origin of its own published average gait cycle.
    if len(table) != COLUMNS + 1 or not np.array_equal(
        table["PercGcycle"], np.arange(101)
    ):
        raise ValueError("Expected 0 to 100 percent, inclusive")
    suffix = f"{int(speed * 10)}"
    names = [f"{side}{joint}AngZ{suffix}" for side in "RL" for joint in JOINTS]
    if not all(k in table.dtype.names for k in names):
        return None
    block = np.stack([table[k][:-1] for k in names])
    if not np.isfinite(block).all():
        return None
    return block.reshape(2, len(JOINTS), COLUMNS).mean(0)


def intervals(filtered, threshold, contact_first=False):
    # Consecutive contacts are alternating feet on this single belt.
    # A step period is half a stride. Never count the initial partial step.
    changes = np.diff((filtered > threshold).astype(np.int8))
    on = np.flatnonzero(changes == 1) + 1
    off = np.flatnonzero(changes == -1) + 1
    if len(on) < 2:
        return np.empty((0, 2))
    off = off[off > on[0]]
    if contact_first:
        # Post hoc correction. A short excursion cannot close a valid
        # step simply because its own duration is rejected afterwards.
        on = on[: len(off)]
        keep = (off - on) >= 0.1 * FREQUENCY
        on, off = on[keep], off[keep]
    span = np.diff(on) / FREQUENCY
    contact = (off[: len(span)] - on[:-1]) / FREQUENCY
    valid = (span >= 0.22) & (span <= 0.55) & (contact >= 0.10) & (contact < span)
    return np.column_stack((span, contact))[valid]


def timing(filtered, threshold=20, contact_first=False):
    good = intervals(filtered, threshold, contact_first)
    if len(good) < 20:
        return None
    period, stance = np.median(good, axis=0)
    return np.array([60 / period, stance / (2 * period)])


def peaks(filtered):
    from scipy.signal import find_peaks

    at, _ = find_peaks(filtered, distance=0.22 * FREQUENCY, prominence=500, height=500)
    if len(at) < 21:
        return None
    return float(60 * FREQUENCY / np.median(np.diff(at)))


def force(data):
    from scipy.signal import butter, sosfiltfilt

    seq = np.genfromtxt(
        BytesIO(data), delimiter="\t", names=True, usecols=("Time", "Fy")
    )
    if not np.isfinite(seq["Fy"]).all() or not np.all(np.diff(seq["Time"]) == 1):
        raise ValueError("Incomplete force signal")
    return sosfiltfilt(butter(4, 10, fs=FREQUENCY, output="sos"), seq["Fy"])


def load(directory, *, download=False, extension=False, seen=()):
    ids = EXTENSION if extension else DEVELOPMENT
    manifest = HERE / ("run_extra.txt" if extension else "run_dev.txt")
    files = sources(manifest)
    prior = {x.angles.tobytes() for x in seen}
    records = []
    audit = {
        "available_ids": len(ids),
        "missing_or_nonfinite": 0,
        "duplicates": 0,
        "incomplete_exclusions": 0,
    }
    for index in ids:
        code = f"RBDS{index:03}"
        content = fetch(directory, code + "processed.txt", files, download)
        table = np.genfromtxt(BytesIO(content), names=True, delimiter="\t")
        results = []
        for speed in SPEEDS:
            angles = curves(table, speed)
            if angles is None:
                audit["missing_or_nonfinite"] += 1
                continue
            if angles.tobytes() in prior:
                audit["duplicates"] += 1
                continue
            name = f"{code}runT{int(speed * 10)}forces.txt"
            if name in files:
                series = force(fetch(directory, name, files, download))
                item = Trial(
                    index,
                    speed,
                    angles,
                    timing(series),
                    timing(series, 40),
                    timing(series, contact_first=True),
                    peaks(series),
                )
            else:
                item = Trial(index, speed, angles)
            results.append(item)
        if extension or len(results) == len(SPEEDS):
            records.extend(results)
        else:
            audit["incomplete_exclusions"] += len(results)
    audit.update(
        people=len({r.person for r in records}),
        trials=len(records),
        with_timing=sum(r.timing is not None for r in records),
        sensitivity=sum(r.sensitivity is not None for r in records),
        contact_first=sum(r.contact_first is not None for r in records),
        peaks=sum(r.peak_cadence is not None for r in records),
    )
    return records, audit
