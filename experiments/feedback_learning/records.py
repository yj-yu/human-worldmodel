# SPDX-License-Identifier: MIT
"""Stream official PhysioNet 2012 archives without extracting participant files.

A prefix always ends before minute 1440. This module knows nothing about
the original challenge outcomes. Sorting by ID fixes row order only.
"""

from __future__ import annotations

import hashlib
import os
import re
import tarfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BASE = "https://physionet.org/files/challenge-2012/1.0.0/"
CATALOG = {
    "a": (6632372, "8cb250f179cd0952b4b9ebcf8954b63d70383131670fac1cfee13deaa13ca920"),
    "b": (6652690, "b1637a2a423a8e76f8f087896cfc5fdf28f88519e1f4e874fbda69b2a64dac30"),
    "c": (6600293, None),
}
LABS = ("Creatinine", "BUN", "Glucose", "Na", "K", "HCO3", "HCT", "Platelets")
UNITS = ("mg/dL", "mg/dL", "mg/dL", "mEq/L", "mEq/L", "mmol/L", "%", "cells/nL")
SERIES = LABS + (
    "HR",
    "MAP",
    "NIMAP",
    "RespRate",
    "Temp",
    "GCS",
    "Urine",
    "Weight",
    "MechVent",
    "FiO2",
    "PaO2",
    "PaCO2",
    "pH",
    "SaO2",
    "Mg",
    "Lactate",
    "WBC",
    "Bilirubin",
    "Albumin",
    "AST",
    "ALT",
)
STATIC = ("Age", "Gender", "ICUType", "Height")
CUT = 24 * 60
LABSET = set(LABS)
INPUT = set(STATIC + SERIES + ("RecordID",))


def external(path):
    d = Path(path).resolve()
    if d.is_relative_to(ROOT):
        raise ValueError("Keep all data and working files outside the checkout")
    return d


def source(folder, split):
    if split not in CATALOG:
        raise ValueError("Use a, b or c")
    return external(external(folder) / f"set-{split}.tar.gz")


def fingerprint(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 16), b""):
            h.update(block)
    return h.hexdigest()


def verify(path, split):
    size, digest = CATALOG[split]
    if path.stat().st_size != size:
        raise ValueError("Archive size mismatch")
    actual = fingerprint(path)
    if digest and digest != actual:
        raise ValueError("Different archive")
    return actual


def download(folder, split):
    """Download exactly the requested public file. No automatic scoring."""
    import tempfile
    from urllib.request import urlopen

    path = source(folder, split)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not path.exists():
        with tempfile.TemporaryDirectory(dir=path.parent) as td:
            temp = Path(td) / "part"
            with (
                urlopen(BASE + path.name, timeout=120) as response,
                temp.open("xb") as f,
            ):
                while block := response.read(1 << 16):
                    f.write(block)
                    if f.tell() > CATALOG[split][0]:
                        raise ValueError("Excess data")
            verify(temp, split)
            os.chmod(temp, 0o600)
            os.link(temp, path)
    print(path.name, verify(path, split))


def members(tar, split):
    """Yield safe numeric keys and regular file handles, never unpack the tar."""
    seen = set()
    pattern = re.compile(rf"(?:\./)?set-{split}/([0-9]+)\.txt")
    for item in tar:
        if item.isdir():
            continue
        m = pattern.fullmatch(item.name)
        if not item.isfile() or not m or not 0 < item.size < 2**21:
            raise ValueError("Unexpected member")
        ident = int(m[1])
        if ident in seen:
            raise ValueError("Duplicate stay")
        seen.add(ident)
        yield ident, item
    if len(seen) != 4000:
        raise ValueError("Check release version")


def identifiers(folder, split):
    path = source(folder, split)
    verify(path, split)
    with tarfile.open(path, "r:gz") as archive:
        return np.array(sorted(i for i, _ in members(archive, split)), dtype=np.int64)


def b_split(ids):
    """Use an explicit digest order to avoid arbitrary file ordering."""

    def order(i):
        return hashlib.sha256(f"HWM-ICU-2027-B/{int(i)}".encode()).digest()

    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate stay")
    keys = sorted(ids, key=order)
    return set(keys[: len(keys) // 2]), set(keys[len(keys) // 2 :])


def readings(lines, *, later=False):
    """Partition by the clock before decoding a value, including malformed ones."""
    if next(lines).strip() != b"Time,Parameter,Value":
        raise ValueError("Bad header")
    accept = LABSET if later else INPUT
    events = {}
    for line in lines:
        if not line.strip():
            continue
        clock, remainder = line.split(b",", 1)
        hour, minute = map(int, clock.split(b":"))
        if not 0 <= minute < 60 or hour < 0:
            raise ValueError("Bad time")
        t = 60 * hour + minute
        if (t >= CUT) != later or t > 2 * CUT:
            continue
        field, raw = remainder.split(b",", 1)
        key = field.decode("ascii")
        if key not in accept:
            continue
        value = float(raw)
        if not np.isfinite(value):
            raise ValueError("Non-finite observation")
        if value < 0:
            continue
        events.setdefault(key, {}).setdefault(t, []).append(value)
    # Multiple assays at the same time contribute one value.
    return {
        k: [
            (t, v[0] if len(v) == 1 else float(np.median(v)))
            for t, v in sorted(values.items())
        ]
        for k, values in events.items()
    }


def rows(folder, split, allowed, *, later=False):
    path = source(folder, split)
    verify(path, split)
    with tarfile.open(path, "r:gz") as archive:
        for ident, item in members(archive, split):
            if ident not in allowed:
                continue
            with archive.extractfile(item) as f:
                data = readings(f, later=later)
            if not later and data.get("RecordID") != [(0, float(ident))]:
                raise ValueError("Stay key mismatch")
            data.pop("RecordID", None)
            yield ident, data


def outcomes(folder, split, ids):
    """Use only the eight later tests. No admission information is decoded."""
    y = np.full((len(ids), len(LABS)), np.nan)
    where = {v: i for i, v in enumerate(ids)}
    n = 0
    for ident, data in rows(folder, split, where, later=True):
        n += 1
        for j, k in enumerate(LABS):
            if k in data:
                y[where[ident], j] = np.median([v for _, v in data[k]])
    if n != len(ids):
        raise ValueError("Stay mismatch")
    return y
