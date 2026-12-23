"""Pinned PhysioNet exercise records and independently aligned ECG windows.

Only the offline reproduction command imports WFDB. Keep all recordings
outside the checkout. See OPTICAL_PROTOCOL.md for the time boundaries.
"""

from __future__ import annotations

import hashlib
import re
import subprocess
import tempfile
import zipfile
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
URL = "https://physionet.org/content/wrist/get-zip/1.0.0/"
PREFIX = "wrist-ppg-during-exercise-1.0.0/"
SHA = "3d187a65462656a830072f536363f44c7e48c05fc251fbf3025c23c3f11e732e"
NAMES = ["wrist_ppg"] + ["wrist_wide_range_accelerometer_" + a for a in "xyz"]
RATE = 256
SIZE = 8
HOP = 2


def manifest(archive):
    info = archive.infolist()
    if (
        len(info) != 60
        or len(set(archive.namelist())) != 60
        or sum(m.file_size for m in info) > 55_000_000
    ):
        raise ValueError("Unexpected exercise archive")
    raw = archive.read(PREFIX + "SHA256SUMS.txt")
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected wrist manifest")
    digests = {}
    for line in raw.decode().splitlines():
        digest, name = line.split()
        digests[name] = digest
    records = checked(archive, digests, "RECORDS").decode().splitlines()
    if (
        len(set(records)) != 19
        or len(records) != 19
        or not all(
            re.fullmatch(r"s[1-9]_(?:(?:low|high)_resistance_bike|walk|run)", k)
            for k in records
        )
    ):
        raise ValueError("Unexpected exercise records")
    checked(archive, digests, "ANNOTATORS")
    return records, digests


def checked(archive, digests, name):
    raw = archive.read(PREFIX + name)
    if hashlib.sha256(raw).hexdigest() != digests[name]:
        raise ValueError(f"Unexpected file digest for {name}")
    return raw


def download(directory: Path):
    if directory.resolve().is_relative_to(ROOT):
        raise ValueError("Select a directory outside this checkout")
    directory.mkdir(parents=True, exist_ok=True)
    dst = directory / "wrist.zip"
    if dst.exists():
        return
    part = dst.with_suffix(".part")
    with part.open("wb") as out:
        subprocess.run(
            [
                "curl",
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--proto",
                "=https",
                "--max-filesize",
                "62000000",
                "--max-time",
                "180",
                URL,
            ],
            stdout=out,
            check=True,
        )
    with zipfile.ZipFile(part) as z:
        _, hashes = manifest(z)
        for name in hashes:
            checked(z, hashes, name)
    part.rename(dst)


def read(path):
    import wfdb

    with zipfile.ZipFile(path) as archive:
        records, digests = manifest(archive)
        for key in records:
            with tempfile.TemporaryDirectory() as directory:
                stem = Path(directory) / key
                for suffix in (".atr", ".dat", ".hea"):
                    stem.with_suffix(suffix).write_bytes(
                        checked(archive, digests, key + suffix)
                    )
                record = wfdb.read_record(
                    stem, layout="uniform", channels=[1, 8, 9, 10]
                )
                ann = wfdb.read_annotations(stem, annotator="atr")
            meta = record.metadata
            names = [s.name for s in meta.signals]
            if (
                names != NAMES
                or meta.fs != RATE
                or ann.fs != RATE
                or set(ann.symbol) - {"N", '"'}
            ):
                raise ValueError("Unexpected channel order, clock or annotation")
            # The quote is a text note, not a heartbeat.
            beats = ann.sample[np.asarray(ann.symbol) == "N"]
            if len(beats) < 3 or np.any(np.diff(beats) <= 0):
                raise ValueError("Invalid R peak order")
            yield key, record.signals.values, beats, len(ann.sample) - len(beats)


def references(n, beats, shift=0):
    """Only complete R–R intervals with both beats inside a half-open window."""
    starts = np.arange(0, n - RATE * SIZE + 1, RATE * HOP) + shift * RATE
    ends = starts + RATE * SIZE
    eligible = (starts >= 0) & (ends <= n)
    i = np.searchsorted(beats, starts)
    j = np.searchsorted(beats, ends)
    use = (j - i >= 3) & eligible
    rate = np.full(len(starts), np.nan)
    a, b = i[use], j[use] - 1
    rate[use] = 60 * RATE * (b - a) / (beats[b] - beats[a])
    return rate, eligible


def windows(signal, fs):
    """Separate windows, time, channels. Do not interpolate through gaps."""
    x = np.asarray(signal, dtype=np.float64)
    if x.ndim == 1:
        x = x[:, None]
    if x.ndim != 2 or fs < 32 or fs % 32:
        raise ValueError("Unsupported sensor shape or rate")
    n = 1 + (len(x) - SIZE * fs) // (HOP * fs)
    if n <= 0:
        raise ValueError("Insufficient samples")
    # Block boundaries coincide with every window boundary.
    n_samples = (n - 1) * HOP * fs + SIZE * fs
    down = x[:n_samples].reshape(-1, fs // 32, x.shape[1]).mean(axis=1)
    return np.lib.stride_tricks.sliding_window_view(down, SIZE * 32, axis=0)[
        :: HOP * 32
    ].transpose(0, 2, 1)


def valid(x, y, eligible=None):
    if len(x) != len(y):
        raise ValueError("Unpaired windows")
    inside = np.ones(len(x), dtype=bool) if eligible is None else eligible.copy()
    counts = Counter(windows=len(x), out_of_bounds=int((~inside).sum()))
    for reason, mask in (
        ("missing_sensor", ~np.isfinite(x).all(axis=(1, 2))),
        ("constant_optical", np.ptp(x[:, :, 0], axis=1) == 0),
        ("missing_reference", ~(np.isfinite(y) & (y > 0))),
    ):
        counts[reason] = int((mask & inside).sum())
        inside &= ~mask
    counts["used"] = int(inside.sum())
    return inside, counts
