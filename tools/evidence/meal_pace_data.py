"""Audit and read only prespecified numeric fields from Zannidi (2026).

CC BY 4.0, University of Reading, doi:10.17864/1947.001546. Never merge
identifiers across studies. Only study-level summaries may leave this analysis.
"""

from __future__ import annotations

import csv
import hashlib
import math
from collections import Counter
from pathlib import Path

import numpy as np

FOODS = ("MP", "RP", "MB", "RB")
HORIZONS = (45, 60, 90, 120, 150, 180)
BREAKFAST = "Chapter3and4Study1.csv"
OLDER = "Chapter5and6Study2OA.csv"
MIXED = "Chapter5and6Study2YA.csv"
HASHES = {
    OLDER: "52ab7166a340b90077ee13a0a575a5ee1814ee8bbf8ebcc1216deda4fd8b7b0b",
    MIXED: "a83f1ce70f7e6621bc1af52585b243870f14037e211f52371e1d32c1405785a9",
    BREAKFAST: "325298ecb50c12830b77e436d43cacb7bbf547616bf81d6ac48352b70ff7f78b",
}
AGE = "Age"
CATEGORY = "Age category"
RATES = tuple(f"{key} Eating rate (g/min)" for key in FOODS)
FAST = "FastingglucosebaselineT0mmolL"
EARLY = "GlucoseT30"
TOTAL = "totaldurationofmealtimemins"
BASELINE = (AGE, "Sex", "BMIkgm2", FAST)
LEVELS = tuple("GluoseT120" if n == 120 else f"GlucoseT{n}" for n in HORIZONS)
DURATION_PARTS = ("Foodinmouthminsi.e.totaloralexposuretime", "Nofoodinmouthmins")
COUNTS = ("BitesN", "ChewsN")
CHANGES = tuple("GlucosechangeT" + str(n) for n in (15, 30, *HORIZONS))
AUX = ("GlucoseT15", "GlucosechangeBASELINE", *CHANGES, *DURATION_PARTS, "eatingrategmin")
FIELDS = (*BASELINE, TOTAL, EARLY, *LEVELS, *COUNTS, *AUX)


def number(s):
    try:
        n = float(s)
    except ValueError:
        return None
    return n if math.isfinite(n) else None


def rows(reader, fields):
    """One numeric row per file-local ID, without retaining IDs in the result."""
    header = [" ".join(x.split()) for x in next(reader)]
    keys = ("ID", *fields)
    if any(header.count(k) != 1 for k in keys):
        raise ValueError("A required column is absent or duplicated")
    columns = [header.index(k) for k in keys]
    stats = dict(rows=0, no_id=0, duplicate_rows=0, conflicts=0)
    people = {}
    conflict = set()
    for row in reader:
        if row and len(row) != len(header):
            raise ValueError("Unexpected column count")
        stats["rows"] += 1
        if not row or not (key := row[columns[0]].strip()):
            stats["no_id"] += 1
            continue
        values = tuple(number(row[j]) for j in columns[1:])
        if key not in people:
            people[key] = values
        elif people[key] == values:
            stats["duplicate_rows"] += 1
        else:
            conflict.add(key)
    stats["conflicts"] = len(conflict)
    valid = [dict(zip(fields, v, strict=True)) for k, v in people.items() if k not in conflict]
    stats["unique_nonconflicting"] = len(valid)
    return valid, stats


def read(folder: Path, name: str, fields):
    path = folder / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != HASHES[name]:
        raise ValueError(f"Expected the exact deposited version of {name}")
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return rows(csv.reader(file), fields)


def valid(row, keys):
    return all(row[k] is not None and row[k] > 0 for k in keys)


def separate(oa, mixed):
    """The combined YA sheet repeats OA. Fail closed if its structure changes."""

    def rates(person):
        return tuple(person[k] for k in RATES)

    older = [rates(p) for p in oa if valid(p, RATES) and (p[AGE] or 0) >= 65]
    younger = []
    within = []
    for p in mixed:
        if not valid(p, (*RATES, AGE)):
            continue
        if p[CATEGORY] == 0 and p[AGE] < 65:
            younger.append(rates(p))
        elif p[CATEGORY] in (1, 2) and p[AGE] >= 65:
            within.append(rates(p))
        else:
            raise ValueError("Age and group disagree")
    if Counter(older) != Counter(within) or set(older).intersection(younger):
        raise ValueError("Unsafe participant split in mixed-age sheet")
    return np.array(older, float), np.array(younger, float), len(within)


def foods(folder):
    a, oa = read(folder, OLDER, (AGE, *RATES))
    b, mixed = read(folder, MIXED, (AGE, CATEGORY, *RATES))
    old, young, copies = separate(a, b)
    oa.update(eligible=len(old))
    mixed.update(eligible=len(young), older_tuples_excluded=copies, overlap_retained=0)
    return old, young, dict(OA=oa, YA=mixed)


def breakfast(folder):
    data, log = read(folder, BREAKFAST, FIELDS)
    ok = [p for p in data if valid(p, (AGE, "BMIkgm2", FAST, TOTAL, EARLY, *LEVELS)) and p["Sex"] in (0, 1)]
    people = [p for p in ok if p[TOTAL] <= 30]
    if not people:
        raise ValueError("No eligible breakfasts")
    delta = []
    ingredients = []
    mass = []
    for p in people:
        for field, change in zip(
            (FAST, "GlucoseT15", EARLY, *LEVELS), ("GlucosechangeBASELINE", *CHANGES), strict=True
        ):
            if p[field] is not None and p[change] is not None:
                delta.append(abs(p[field] - p[FAST] - p[change]))
        if all(p[k] is not None for k in DURATION_PARTS):
            ingredients.append(abs(p[TOTAL] - sum(p[k] for k in DURATION_PARTS)))
        if valid(p, (DURATION_PARTS[0], "eatingrategmin")):
            mass.append(p[DURATION_PARTS[0]] * p["eatingrategmin"])
    if (
        not delta
        or max(delta) > 1e-6
        or not ingredients
        or max(ingredients) > 0.011
        or not mass
        or max(abs(q - 115.7) for q in mass) > 0.2
    ):
        raise ValueError("Check meal time, mass and glucose labels against the deposited version")

    def matrix(fields):
        return np.array([[p[k] for k in fields] for p in people], float)

    x = matrix((*BASELINE, TOTAL, EARLY))
    y = matrix(LEVELS)
    counts = matrix(COUNTS)
    log.update(
        eligible=len(people),
        incomplete_primary=len(data) - len(ok),
        late=len(ok) - len(people),
        sex_category_1=int(sum(x[:, 1])),
        change_checks=len(delta),
        max_abs_level_change_discrepancy=max(delta),
        max_abs_duration_discrepancy_min=max(ingredients),
        median_rate_times_exposure_g=float(np.median(mass)),
        min_max_age_years=[min(x[:, 0]), max(x[:, 0])],
        min_max_duration_min=[min(x[:, 4]), max(x[:, 4])],
    )
    x[:, 4] = np.log(x[:, 4])
    return x, y, counts, log
