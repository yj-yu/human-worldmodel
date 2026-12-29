"""Read Walch (2019) sleep-accel 1.0.0 files outside the repo.

Information from https://doi.org/10.13026/hmhs-py35 is available under
ODC-By 1.0. Keep participant-level outputs local. See NIGHT_PULSE_PLAN.md.
"""

from __future__ import annotations

import hashlib
import io
import re
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SOURCE = "https://physionet.org/files/sleep-accel/1.0.0/"
MANIFEST = "a227a4b611b044fe1d2a3498fdff560f4071ce5895d744d5b1f60a3ad784fa71"
N_TRAIN = 21
SPLITS = ("train", "test")
SECONDS = 30
EPOCHS = 720
ANCHOR = 10


def fetch_file(directory, key, digest, fetch, *, source=SOURCE):
    path = directory / key
    if not path.is_file() and fetch:
        if path.resolve().is_relative_to(HERE.parents[1]):
            raise ValueError("Store source files outside the repository")
        with urllib.request.urlopen(source + key, timeout=60) as response:
            raw = response.read()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Source version changed")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stream:
            stream.write(raw)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Source checksum mismatch for {key}")
    return data


def split(files, part):
    if part not in SPLITS:
        raise ValueError("Unknown split")
    labels = {
        m[1]
        for k in files
        if (m := re.fullmatch(r"labels/([0-9]+)_labeled_sleep\.txt", k))
    }
    pulses = {
        m[1]
        for k in files
        if (m := re.fullmatch(r"heart_rate/([0-9]+)_heartrate\.txt", k))
    }
    if len(labels) != 31 or labels != pulses:
        raise ValueError("Unmatched labels and pulse")

    def rank(k):
        return hashlib.sha256(("hwm-night-pulse-v1/" + k).encode("ascii")).digest()

    people = sorted(labels, key=rank)
    return people[:N_TRAIN] if part == "train" else people[N_TRAIN:]


def sources(directory, part, fetch=False):
    manifest = fetch_file(directory, "SHA256SUMS.txt", MANIFEST, fetch)
    files = {
        key: digest
        for digest, key in (line.split() for line in manifest.decode().splitlines())
    }
    for person in split(files, part):
        stages = "labels/" + person + "_labeled_sleep.txt"
        pulse = "heart_rate/" + person + "_heartrate.txt"
        yield (
            fetch_file(directory, stages, files[stages], fetch),
            fetch_file(directory, pulse, files[pulse], fetch),
        )


# The research code maps −1 and 6 to unscored, 4 to N4 and 5 to REM.
# See source/preprocessing/psg/psg_converter.py at ojwalch/sleep_classifiers
# c357a9a26bdb26c3ca0c25fe3df374fdefe92564. Match the night lab by pooling N3/4.
STAGE = {-1: -1, 0: 0, 1: 1, 2: 2, 3: 3, 4: 3, 5: 4, 6: -1}


@dataclass(frozen=True)
class Night:
    stages: np.ndarray
    bpm: np.ndarray
    duplicates: int = 0
    conflicts: int = 0
    samples: int = 0
    deep4: int = 0

    @property
    def mask(self):
        return (
            (np.arange(len(self.bpm)) >= ANCHOR)
            & (self.stages >= 0)
            & np.isfinite(self.bpm)
        )

    @property
    def level(self):
        available = self.bpm[:ANCHOR]
        return (
            float(np.nanmedian(available))
            if np.isfinite(available).any()
            else float("nan")
        )

    @property
    def eligible(self):
        return np.isfinite(self.bpm[:ANCHOR]).sum() >= 5 and bool(self.mask.any())


def intervals(secs, bpm):
    """Median once per distinct timestamp, then once per occupied bin."""
    # np.unique sorts concatenated copies and drops exact duplicate pairs.
    unique = np.unique(np.column_stack([secs, bpm]), axis=0)
    t, index, count = np.unique(unique[:, 0], return_index=True, return_counts=True)
    first = unique[index, 1].copy()
    for j in np.flatnonzero(count > 1):
        first[j] = np.median(unique[index[j] : index[j] + count[j], 1])
    edges = np.searchsorted(t, SECONDS * np.arange(EPOCHS + 1))
    out = np.full(EPOCHS, np.nan)
    for j in np.flatnonzero(np.diff(edges)):
        out[j] = np.median(first[edges[j] : edges[j + 1]])
    return out, len(secs) - len(unique), int((count > 1).sum()), len(t)


def parse(stages, heart):
    if any(
        a.ndim != 2 or a.shape[1] != 2 or not np.isfinite(a).all()
        for a in (stages, heart)
    ):
        raise ValueError("Expected two columns of finite numbers")
    times, codes = stages.T
    if (
        not np.all(times == np.arange(len(times)) * SECONDS)
        or not set(codes) <= STAGE.keys()
    ):
        raise ValueError("Unknown label or nonuniform time grid")
    labels = np.full(EPOCHS, -1, dtype=np.int8)
    labels[: min(EPOCHS, len(codes))] = [STAGE[x] for x in codes[:EPOCHS]]
    secs, values = heart.T
    keep = (secs >= 0) & (secs < EPOCHS * SECONDS)
    if np.any(values[keep] <= 0):
        raise ValueError("Nonpositive pulse")
    return Night(
        labels, *intervals(secs[keep], values[keep]), int((codes[:EPOCHS] == 4).sum())
    )


def read(directory, part, fetch=False):
    return [
        parse(
            np.loadtxt(io.BytesIO(a), ndmin=2),
            np.loadtxt(io.BytesIO(b), delimiter=",", ndmin=2),
        )
        for a, b in sources(directory, part, fetch)
    ]


def coverage(group):
    occupied = [int(n.mask.sum()) for n in group]
    return {
        "people": len(group),
        "eligible": sum(int(n.eligible) for n in group),
        "distinct_timestamps": sum(n.samples for n in group),
        "repeated_pairs": sum(n.duplicates for n in group),
        "people_with_repeats": sum(n.duplicates > 0 for n in group),
        "conflicting_timestamps": sum(n.conflicts for n in group),
        "stage4": sum(n.deep4 for n in group),
        "anchor_bins": sum(int(np.isfinite(n.bpm[:ANCHOR]).sum()) for n in group),
        "pulse_bins": sum(int(np.isfinite(n.bpm[ANCHOR:]).sum()) for n in group),
        "labeled_bins": sum(int((n.stages[ANCHOR:] >= 0).sum()) for n in group),
        "paired_bins": sum(occupied),
        "paired_range": [min(occupied), max(occupied)],
        "bins_per_stage": np.bincount(
            np.concatenate([n.stages[n.mask] for n in group]), minlength=5
        ).tolist(),
    }
