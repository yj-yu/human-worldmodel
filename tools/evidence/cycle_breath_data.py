"""Read verified exercise stages in memory, using one record per person."""

from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO, StringIO
from itertools import groupby, pairwise
from math import isfinite
from pathlib import Path

import numpy as np

if __package__:
    from . import cycle_breath_model as m
    from . import ergometry, upright
    from . import sensor_sources as sources
else:
    import cycle_breath_model as m
    import ergometry
    import sensor_sources as sources
    import upright

POWERS = (100, 130, 160, 190)
COLUMNS = ("VE", "BF", "VO2", "VT")
PANELS = ("bag", "breath", "mixing")


def valid(row):
    return all(a is not None and isfinite(a) and a > 0 for a in row)


TICKS = 100  # Source times are mm:ss.cc. Do not subtract fractional seconds.


def centiseconds(text):
    match = re.fullmatch(r"(\d+):([0-5]\d)[.,](\d{2})", text)
    if not match:
        raise ValueError("Invalid exercise clock")
    minutes, seconds, fraction = map(int, match.groups())
    return (60 * minutes + seconds) * TICKS + fraction


def tail(stage, duration):
    end = stage[-1][0]
    start = end - duration * TICKS
    part = [row for row in stage if row[0] > start]
    if len(part) < (8 if duration == 45 else 5):
        return None
    if max(np.diff([start] + [r[0] for r in part])) > 10 * TICKS:
        return None
    readings = [r[3] for r in part]
    if not all(valid(v) for v in readings):
        return None
    return np.mean(readings, axis=0)


def select(records, age, kg, duration, flow):
    if duration not in (45, 30):
        raise ValueError("Unplanned window")
    if not records or any(a[0] >= b[0] for a, b in pairwise(records)):
        raise ValueError("Non-increasing test clock")
    stages = [(tag, list(g)) for tag, g in groupby(records, key=lambda r: (r[1], r[2]))]
    (phase, power), warm = stages[0]
    if (
        phase != "WarmUp"
        or power != 75
        or abs(warm[-1][0] - 300 * TICKS) > 10 * TICKS
        or len(stages) == 1
        or stages[1][0][0] != "Test"
    ):
        flow["warmup_excluded"] += 1
        return None
    first = next((i for i, (tag, _) in enumerate(stages) if tag == ("Test", 100)), None)
    if (
        not first
        or stages[first][1][0][0] - warm[-1][0] > 20 * TICKS
        or any(tag[0] != "Test" for tag, _ in stages[1:first])
    ):
        flow["transition_excluded"] += 1
        return None
    blocks = []
    for wanted, ((label, watts), series) in zip(POWERS, stages[first:]):
        if label == "CoolDown":
            break
        if label != "Test" or watts != wanted:
            flow["step_order_excluded"] += 1
            return None
        blocks.append((watts, series))
    if first > 1:
        flow["initial_transient_dropped"] += 1
    anchor = tail(warm, duration)
    if anchor is None:
        flow["missing_anchor"] += 1
        return None
    power = [75]
    data = [anchor]
    for watts, series in blocks:
        flow["higher_candidates"] += 1
        if series[-1][0] - series[0][0] < 105 * TICKS:
            flow["short_stage"] += 1
            continue
        outcome = tail(series, duration)
        if outcome is None:
            flow["incomplete_tail"] += 1
            continue
        power.append(watts)
        data.append(outcome)
    if len(power) < 2:
        flow["no_higher_stage"] += 1
        return None
    flow["retained"] += 1
    return m.Rider(age, kg, np.asarray(power), np.asarray(data))


def brno(directory, download=False):
    root = Path(directory) / "but-cgm"
    name = "SHA256SUMS.txt"
    manifest = sources.verified(
        root, name, sources.MANIFEST, sources.BRNO + name, download
    )
    paths = {
        p: h for h, p in (s.split(maxsplit=1) for s in manifest.decode().splitlines())
    }
    folders = sorted(
        {
            p.split("/")[0]
            for p in paths
            if re.fullmatch(r"(\d{3}001)/\1_CPET_data\.csv", p)
        }
    )
    if len(folders) != 54:
        raise ValueError("Changed Brno series")

    def read(rel):
        return sources.verified(
            root, rel, paths[rel], sources.BRNO + rel, download
        ).decode("utf-8-sig")

    read("LICENSE.txt")
    read("README.txt")

    def get(folder):
        def csv_rows(kind):
            return csv.DictReader(
                StringIO(read(f"{folder}/{folder}_CPET_{kind}.csv")), delimiter=";"
            )

        meta = {
            x["Field"]: x["Value"]
            for x in csv_rows("metadata")
            if x["Field"] in ("Age", "Weight")
        }
        age = float(meta["Age"])
        kg = float(meta["Weight"].removesuffix(" kg").replace(",", "."))
        out = []
        for r in csv_rows("data"):
            values = [
                float(r[k].replace(",", ".")) if r[k].strip() else np.nan
                for k in COLUMNS
            ]
            out.append(
                (
                    centiseconds(r["t"]),
                    r["Phase"],
                    float(r["WR"].replace(",", ".")),
                    values,
                )
            )
        return out, age, kg

    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(get, folders))


def extract(source, duration=45):
    flow = Counter(tests=len(source), seconds=duration)
    pairs = [select(records, age, kg, duration, flow) for records, age, kg in source]
    return [p for p in pairs if p is not None], dict(flow)


def external_path(filename):
    path = Path(filename).resolve()
    if path.is_relative_to(m.ROOT.parents[1]):
        raise ValueError("Keep exercise data outside the checkout")
    return path


def knoxville(path):
    import openpyxl

    raw = ergometry.verify(external_path(path), ergometry.KNOXVILLE)
    book = openpyxl.load_workbook(BytesIO(raw), read_only=True, data_only=True)
    try:
        header, *rows = book["Data Entry"].values
    finally:
        book.close()
    labels = {
        "bag": (
            "VE-Douglas Bag (BTPS)",
            "RF-K5 Breath by Breath (br/min)",
            "VO2-Douglas Bag (l/min)",
            "VT-K5 Breath by Breath (l/br, BTPS)",
        ),
    }
    for key, system in (("breath", "Breath by Breath"), ("mixing", "Mixing Chamber")):
        labels[key] = tuple(
            f"{k}-K5 {system} ({unit})"
            for k, unit in zip(
                ("VE", "RF", "VO2", "VT"),
                ("BTPS", "br/min", "l/min", "l/br, BTPS"),
                strict=True,
            )
        )
    sets = defaultdict(dict)
    for r in rows:
        row = dict(zip(header, r, strict=True))
        power = row["Work Rate"]
        who = row["ID"]
        if power in sets[who]:
            raise ValueError("Duplicate work rate")
        sets[who][power] = row
    if len(sets) != 15 or not all(0 in g for g in sets.values()):
        raise ValueError("Unexpected Knoxville cases")
    result = {}
    for key, names in labels.items():
        people = []
        flow = Counter(people=len(sets))
        for by_power in sets.values():

            def read(at, group=by_power, columns=names):
                return [group[at][k] for k in columns]

            if 50 not in by_power or not valid(read(50)):
                flow["missing_anchor"] += 1
                continue
            levels = [50]
            for w in (100, 150, 200):
                if w in by_power and valid(read(w)):
                    levels.append(w)
                else:
                    flow["missing_target"] += 1
            if len(levels) == 1:
                flow["no_higher_stage"] += 1
                continue
            flow["retained"] += 1
            people.append(
                m.Rider(
                    by_power[0]["Age"],
                    by_power[0]["Weight (kg)"],
                    np.asarray(levels),
                    np.array([read(w) for w in levels]),
                )
            )
        result[key] = people, dict(flow)
    return result


def toronto(path):
    import openpyxl

    raw = ergometry.verify(external_path(path), upright.SHA)
    book = openpyxl.load_workbook(BytesIO(raw), read_only=True, data_only=True)
    try:
        names, labels, *rows = book.active.values
    finally:
        book.close()
    if len(rows) != 20 or labels[3] != "Age" or labels[5] != "Weight (kg)":
        raise ValueError("Changed Toronto cases")
    positions = (14, 24, 9, 19)
    columns = (
        "Minute Ventilation (L/min)",
        "Breathing Frequency (breaths/min)",
        "Rate of Oxygen Consumption (L/min)",
        "Tidal Volume (L)",
    )
    for j, name in zip(positions, columns, strict=True):
        if names[j] != name or labels[j : j + 4] != (
            "Seated Baseline",
            "DUR50W",
            "DSUR50W",
            "DUR100W",
        ):
            raise ValueError("Expected upright changes from seated baseline")
    people = []
    flow = Counter(people=len(rows))
    for r in rows:
        if any(r[j + d] is None for j in positions for d in (0, 1, 3)):
            flow["missing_value"] += 1
            continue
        values = [[r[j] + r[j + d] for j in positions] for d in (1, 3)]
        if not all(valid(v) for v in values):
            flow["invalid_value"] += 1
            continue
        people.append(m.Rider(r[3], r[5], np.array([50, 100]), np.array(values)))
        flow["retained"] += 1
    return people, dict(flow)
