# SPDX-License-Identifier: MIT
"""Table adapter for the open eICU demo. No identifiers enter the feature matrix."""

from __future__ import annotations

import csv
import gzip
import hashlib
import os
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np

import features
import records

URL = "https://physionet.org/files/eicu-crd-demo/2.0.1/"
SOURCE = {
    "patient": (
        136791,
        "15e1eb52169828e3cfff3b67132a087298de4d0365bbb31bb294f6043bffd474",
    ),
    "lab": (
        5729763,
        "e06852850abeb65211bc22ac43f17121ba41b14656fac862396449af84d8273a",
    ),
}
FIELDS = (
    "creatinine",
    "bun",
    "glucose",
    "sodium",
    "potassium",
    "bicarbonate",
    "hct",
    "platelets x 1000",
)
SYSTEM = ("mg/dL", "mg/dL", "mg/dL", "mmol/L", "mmol/L", "mmol/L", "%", "K/mcL")
INDEX = {v: i for i, v in enumerate(FIELDS)}


def path(folder, name):
    if name not in SOURCE:
        raise ValueError("Unknown table")
    return records.external(records.external(folder) / (name + ".csv.gz"))


def verify(file, name):
    n, digest = SOURCE[name]
    if file.stat().st_size != n or records.fingerprint(file) != digest:
        raise ValueError(f"Expected the public 2.0.1 {name} table")


def download(folder):
    from urllib.request import urlopen

    for name in SOURCE:
        target = path(folder, name)
        target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        if not target.exists():
            with tempfile.TemporaryDirectory(dir=target.parent) as td:
                tmp = Path(td) / "part"
                with (
                    urlopen(URL + target.name, timeout=120) as response,
                    tmp.open("xb") as f,
                ):
                    while block := response.read(1 << 15):
                        f.write(block)
                        if f.tell() > SOURCE[name][0]:
                            raise ValueError("Excess download")
                verify(tmp, name)
                os.chmod(tmp, 0o600)
                os.link(tmp, target)
        verify(target, name)
        print("Verified", target.name)


def rows(folder, name):
    file = path(folder, name)
    verify(file, name)
    with gzip.open(file, "rt", encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


def number(value):
    try:
        z = float(value)
    except (ValueError, TypeError):
        return np.nan
    return z if np.isfinite(z) and z >= 0 else np.nan


def age(row):
    raw = row["age"].replace(" ", "")
    return 90.0 if raw == ">89" else number(raw)


def prefix(row):
    """The predictor can read only age, sex code and the visit key for joins."""
    gender = {"female": 0.0, "male": 1.0}.get(row["gender"].strip().lower(), np.nan)
    return int(row["patientunitstayid"]), age(row), gender


def selection(info, ids):
    """Called at evaluation only. Duration and repeated stays never affect forecasts."""
    best = {}
    unit = adult = long_enough = 0
    seen = set()
    for row in info:
        key = int(row["patientunitstayid"])
        if key in seen:
            raise ValueError("Duplicate visit")
        seen.add(key)
        if int(row["unitvisitnumber"]) != 1:
            continue
        unit += 1
        if not age(row) >= 18:
            continue
        adult += 1
        if int(row["unitdischargeoffset"]) < 2 * records.CUT:
            continue
        long_enough += 1
        patient = row["uniquepid"].strip()
        if not patient:
            raise ValueError("No patient key for grouping")
        value = hashlib.sha256(f"HWM-eICU-2027/{key}".encode("ascii")).digest()
        if patient not in best or value < best[patient][0]:
            best[patient] = (value, key)
    if seen != set(ids):
        raise ValueError("Different unit stays")
    keep = np.isin(ids, [key for _, key in best.values()])
    if keep.sum() != len(best):
        raise ValueError("Repeated patient")
    return keep, {
        "stays": len(seen),
        "unit_visit_one": unit,
        "also_adult": adult,
        "also_48_hours": long_enough,
        "one_per_person": len(best),
    }


def labs(items, *, later):
    """Partition on draw time before reading result. Use latest eligible revisions."""
    values = {}
    omitted = np.zeros(len(FIELDS), dtype=int)
    for row in items:
        t = int(row["labresultoffset"])
        if t < 0 or (t >= records.CUT) != later or t > 2 * records.CUT:
            continue
        revision = int(row["labresultrevisedoffset"])
        if not later and revision >= records.CUT:
            continue
        name = " ".join(row["labname"].lower().split())
        if name not in INDEX:
            continue
        j = INDEX[name]
        if row["labmeasurenamesystem"] != SYSTEM[j]:
            raise ValueError("Unrecognized unit")
        site = row["labmeasurenameinterface"].upper().strip()
        if name in ("potassium", "bicarbonate") and site.endswith("/ML"):
            omitted[j] += 1
            continue
        value = number(row["labresult"])
        if not np.isfinite(value):
            continue
        key = (int(row["patientunitstayid"]), records.LABS[j], t)
        if key not in values or revision > values[key][0]:
            values[key] = (revision, [value])
        elif revision == values[key][0]:
            values[key][1].append(value)
    out = defaultdict(dict)
    for (ident, name, t), (_, v) in sorted(values.items()):
        out[ident].setdefault(name, []).append(
            (t, v[0] if len(v) == 1 else float(np.median(v)))
        )
    return out, omitted


def observe(folder):
    base = sorted(prefix(row) for row in rows(folder, "patient"))
    ids = np.array([row[0] for row in base])
    if len(base) != 2520 or len(set(ids)) != len(base):
        raise ValueError("Check unit stay key")
    data, skip = labs(rows(folder, "lab"), later=False)
    if not set(data).issubset(ids):
        raise ValueError("Unknown unit stay")
    static = []
    series = []
    for ident, a, g in base:
        data[ident].update({"Age": [(0, a)], "Gender": [(0, g)]})
        x, z = features.encode(data[ident])
        static.append(x)
        series.append(z)
    return ids, features.History(np.array(static), np.array(series)), skip


def targets(folder, ids):
    keep, counts = selection(rows(folder, "patient"), ids)
    data, skip = labs(rows(folder, "lab"), later=True)
    if not set(data).issubset(ids):
        raise ValueError("Unknown unit stay")
    y = np.full((len(ids), len(FIELDS)), np.nan)
    for i, ident in enumerate(ids):
        for name, times in data[ident].items():
            y[i, records.LABS.index(name)] = np.median([v for _, v in times])
    return keep, counts, y, skip
