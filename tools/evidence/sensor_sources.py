"""Read two frozen evaluation releases without exporting participant rows.

Keep the work directory private and outside the repository. Only the
selected BUT CGM tables and the paired Loughborough workbook are needed.
Use the latter for noncommercial research under CC BY-NC 4.0.
"""

from __future__ import annotations

import csv
import re
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO, StringIO
from pathlib import Path
from statistics import median
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import sensor_study as study
else:
    import sensor_study as study

BRNO = "https://physionet.org/files/but-cgm/1.0.0/"
MANIFEST = "e340391f80a2aa336e4d3b242eae14a997aed7b914ff35e104b16283a79a86c1"
BREAKFAST = "https://ndownloader.figshare.com/files/41784183"
WORKBOOK = "29e0e07b7cf0098b6e91994afd8fa16faaa7cc12a40d3ef1e4155105f9544cb7"
TO_MG_DL = 18.0182


def verified(root, path, digest, url, download):
    dest = (root / path).resolve()
    if not dest.is_relative_to(root.resolve()) or dest.is_relative_to(
        study.meal.HERE.parents[1]
    ):
        raise ValueError("Use a private data directory outside the checkout")
    if dest.is_file():
        data = dest.read_bytes()
    elif download:
        for trial in range(3):
            try:
                with urlopen(url, timeout=50) as r:
                    data = r.read(6_000_000)
                break
            except OSError:
                if trial == 2:
                    raise
                time.sleep(2**trial)
    else:
        raise FileNotFoundError(dest)
    if sha256(data).hexdigest() != digest:
        raise ValueError(f"File version mismatch for {path}")
    if not dest.exists():
        dest.parent.mkdir(exist_ok=True, parents=True)
        dest.write_bytes(data)
    return data


def release(directory, download=False):
    directory = Path(directory) / "but-cgm"
    index = "SHA256SUMS.txt"
    manifest = verified(directory, index, MANIFEST, BRNO + index, download)
    paths = {
        p: h
        for h, p in (line.split(maxsplit=1) for line in manifest.decode().splitlines())
    }
    folders = sorted({p[:6] for p in paths if re.match(r"^\d{6}/", p)})
    if len(folders) != 65 or len({p[:3] for p in folders}) != 60:
        raise ValueError("unexpected number of BUT CGM participants or records")

    def source(rel):
        raw = verified(directory, rel, paths[rel], BRNO + rel, download)
        return raw.decode("utf-8-sig")

    source("LICENSE.txt")
    source("README.txt")

    def pair(folder):
        files = [f"{folder}/{folder}_{key}.csv" for key in ("meals", "CGM")]
        if not all(p in paths for p in files):
            return None
        return (folder[:3], source(files[0]), source(files[1]))

    with ThreadPoolExecutor(max_workers=3) as pool:
        records = list(pool.map(pair, folders))
    return records


def numeric(x):
    return study.duke.number(x.replace(",", ".") if isinstance(x, str) else x)


def units(series):
    if not series:
        raise ValueError("empty glucose stream")
    typical = median(series)
    if 2 <= typical <= 20:
        return TO_MG_DL
    if 40 <= typical <= 360:
        return 1.0
    raise ValueError("unknown glucose units, review before scoring")


def parse(text, fields):
    rows = csv.DictReader(StringIO(text), delimiter=";")
    if not set(fields).issubset(rows.fieldnames or []):
        raise ValueError("schema mismatch")
    for row in rows:
        if None in row:
            raise ValueError("misaligned table")
        yield tuple(row[k] for k in fields)


def brno_record(meals, sensor, shift, counts):
    times = defaultdict(list)
    for raw, value in parse(sensor, ["Timestamp", "Glycemia"]):
        t = study.duke.date(raw)
        y = numeric(value)
        counts["sensor_rows"] += 1
        if t is None or y is None:
            counts["invalid_sensor"] += 1
            continue
        times[t].append(y)
    scale = units([median(v) for v in times.values()])
    obs = {k: scale * median(v) for k, v in times.items()}
    events = defaultdict(list)
    for raw, *macros in parse(meals, ["Time", "Carbs", "Fats", "Protein"]):
        counts["meal_rows"] += 1
        t = study.duke.date(raw)
        if t is None:
            counts["invalid_time"] += 1
            continue
        values = tuple(numeric(x) for x in macros)
        events[t + study.MINUTE * shift].append((*values, 0.0))
    return sorted(events.items()), obs, scale


def brno(records, shift=0, *, on_history=None):
    counts = Counter(records=len(records))
    scales = set()
    episodes = []
    for entry in records:
        if entry is None:
            counts["missing_files"] += 1
            continue
        person, meals, sensor = entry
        events, obs, scale = brno_record(meals, sensor, shift, counts)
        scales.add(scale)
        episodes.extend(
            study.isolated(person, events, obs, counts, on_history=on_history)
        )
    if len(scales) != 1:
        raise ValueError("inconsistent Brno units")
    steps = [
        "neighbour",
        "coverage",
        "composition",
        "baseline",
        "endpoints",
        "early",
        "included",
    ]
    if counts["onsets"] != sum(counts[key] for key in steps):
        raise ValueError("inconsistent Brno exclusions")
    return episodes, dict(counts), scales.pop()


def paired_release(directory, download=False):
    import openpyxl

    b = verified(directory, "breakfast.xlsx", WORKBOOK, BREAKFAST, download)
    workbook = openpyxl.load_workbook(BytesIO(b), read_only=True, data_only=True)
    sheets = []
    try:
        for sheet in workbook:
            rows = sheet.iter_rows(max_col=3, values_only=True)
            if next(rows) != ("time", "CGM-reading", "BG"):
                raise ValueError("unexpected Loughborough sheet")
            sheets.append(list(rows))
    finally:
        workbook.close()
    if len(sheets) != 30:
        raise ValueError("unexpected sheet count")
    return sheets


def paired_record(rows):
    cgm, plasma = defaultdict(list), defaultdict(list)
    for raw, sensor, blood in rows:
        t = numeric(raw)
        if t is None or not -45 <= t <= 240:
            continue
        for x, out in [(sensor, cgm), (blood, plasma)]:
            value = numeric(x)
            if value is not None:
                out[t].append(value)
    return tuple({t: median(v) for t, v in r.items()} for r in (cgm, plasma))


def loughborough(sheets, onset=-15):
    if onset not in (-15, 0):
        raise ValueError("unknown breakfast origin")
    energy = 2121 / 4.184
    meal = (0.76 * energy / 4, 0.10 * energy / 9, 0.14 * energy / 4, 0)
    counts = Counter(sheets=len(sheets))
    units_cgm, units_blood = set(), set()
    cases, plasma = [], []
    for i, sheet in enumerate(sheets):
        cgm, vpg = paired_record(sheet)
        if cgm:
            units_cgm.add(units(list(cgm.values())))
        if vpg:
            units_blood.add(units(list(vpg.values())))
        prior = [cgm[t] for t in [-30, -25, -20] if t in cgm]
        if len(prior) < 2 or -45 not in vpg:
            counts["baseline"] += 1
            continue
        base = median(prior)
        stream = [
            (t - onset, cgm[t] - base) for t in sorted(cgm) if onset < t <= onset + 30
        ]
        if not study.enough(t for t, _ in stream):
            counts["early"] += 1
            continue
        targets = [onset + dt for dt in study.model.HORIZONS]
        if any(t not in cgm or t not in vpg for t in targets):
            counts["endpoints"] += 1
            continue
        sensor_scale = units(list(cgm.values()))
        blood_scale = units(list(vpg.values()))
        y = tuple((cgm[t] - base) * sensor_scale for t in targets)
        cases.append(
            study.Episode(str(i), meal, np.asarray(stream) * [1, sensor_scale], y)
        )
        plasma.append([(vpg[t] - vpg[-45]) * blood_scale for t in targets])
        counts["included"] += 1
    if len(units_cgm) != 1 or len(units_blood) != 1:
        raise ValueError("inconsistent Loughborough units")
    return cases, np.array(plasma), dict(counts), [units_cgm.pop(), units_blood.pop()]
