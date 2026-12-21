"""Private CGMacros reader for a guarded replay test of a frozen observer.

Only the named columns of the numbered CSVs are parsed. Minute labels are
processed data. Mask the final fifteen minutes of each glucose history before
any eligibility checks or forecasts. See ARRIVAL_PAIR_PROTOCOL.md.
"""

from __future__ import annotations

import csv
import io
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import dual_cgm_data as source
else:
    import dual_cgm_data as source

# Preserve the earlier recipe identities, reorder nutrients to observer units.
NAMES = ("A", "B", "C", "D")
DOSES = np.asarray(source.RECIPES)[:, [0, 2, 1]]
LOW = np.array([40.0, 40.0, 35.0])
HIGH = np.array([400.0, 400.0, 220.0])
BEFORE = 120
RECEIPT = 30
GUARD = 15
TARGET = 60
PRED = 6
BINS = 30
HISTORY = BINS - PRED
CLOCK = 24 * 3600


@dataclass(frozen=True)
class Series:
    seconds: np.ndarray
    values: np.ndarray
    food: np.ndarray
    breakfasts: list


@dataclass(frozen=True)
class Prefix:
    owner: int
    time: int
    recipe: int
    values: np.ndarray

    @property
    def minute(self):
        return self.time % CLOCK / 60


@dataclass(frozen=True)
class Breakfasts:
    issues: tuple[Prefix, ...]
    outcomes: np.ndarray
    counts: dict


def decode(handle, counts):
    lines = csv.reader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))
    cols = [c.strip() for c in next(lines)]
    counts["files"] += 1
    if "Amount Consumed" not in cols:
        counts["no_consumption_column"] += 1
        return None
    fields = (
        "Timestamp",
        *source.DEVICES,
        "HR",
        "Meal Type",
        *source.FOOD,
        "Amount Consumed",
    )
    if not all(cols.count(k) == 1 for k in fields):
        raise ValueError("Missing or ambiguous fields")
    ids = [cols.index(k) for k in fields]
    rows = []
    for line in lines:
        if not line:
            continue
        stamp, d, l, hr, meal, *grams = (line[k] for k in ids)
        local = datetime.fromisoformat(stamp)
        if local.tzinfo is not None or local.microsecond:
            raise ValueError("Check timestamp precision")
        second = int((local - source.ORIGIN).total_seconds())
        name = meal.strip().lower()
        food = name not in {"", "na", "nan", "null"}
        amount = tuple(map(source.number, grams)) if name == "breakfast" else None
        rows.append((second, tuple(map(source.number, (d, l, hr))), food, amount))
    rows.sort(key=lambda r: r[0])
    return Series(
        np.array([r[0] for r in rows]),
        np.array([r[1] for r in rows]),
        np.array([r[2] for r in rows], dtype=bool),
        [(i, r[3][:-1], r[3][-1]) for i, r in enumerate(rows) if r[3] is not None],
    )


def grid(seconds, t, minutes):
    first, last = np.searchsorted(seconds, [t, t + minutes * 60])
    if last - first != minutes or not np.array_equal(
        seconds[first:last], t + 60 * np.arange(minutes)
    ):
        return None
    return slice(first, last)


def bins(rows):
    y = np.asarray(rows, dtype=float)
    if y.ndim != 2 or y.shape[1] != 3 or len(y) % 5:
        raise ValueError("Expected complete five-minute spans of three channels")
    valid = (y >= LOW) & (y <= HIGH)
    a = np.where(valid, y, np.nan).reshape(-1, 5, 3)
    result = np.full((len(a), 3), np.nan)
    for j in range(3):
        keep = valid[:, j].reshape(-1, 5).any(axis=1)
        if keep.any():
            result[keep, j] = np.nanmedian(a[keep, :, j], axis=1)
    return result


def eligible(z, owner, counts):
    issues = []
    for i, recipe, amount in z.breakfasts:
        counts["breakfasts"] += 1
        if recipe not in source.RECIPES:
            counts["other_recipe"] += 1
            continue
        if amount != 100:
            counts["incomplete"] += 1
            continue
        t = int(z.seconds[i])
        window = grid(z.seconds, t - 60 * BEFORE, BEFORE + RECEIPT)
        if window is None:
            counts["prefix_grid"] += 1
            continue
        if z.food[window].sum() != 1:
            counts["another_food"] += 1
            continue
        raw = z.values[window].copy()
        raw[-GUARD:, :2] = np.nan
        x = bins(raw)
        present = np.isfinite(x)
        if any(
            not present[end - 1, j] or present[end - 24 : end, j].sum() < 18
            for j, end in enumerate((27, 27, 30))
        ):
            counts["sensor_coverage"] += 1
            continue
        counts["issued"] += 1
        issues.append(Prefix(owner, t, source.RECIPES.index(recipe), x))
    return issues


def score_bin(z, issue, counts):
    future = grid(z.seconds, issue.time + 60 * (TARGET - 5), 5)
    if future is None:
        counts["target_grid"] += 1
        return np.full(2, np.nan)
    values = bins(z.values[future])[0, :2]
    if not np.isfinite(values).all():
        counts["target_missing"] += 1
        return np.full(2, np.nan)
    counts["scored"] += 1
    return values


def dataset(archive):
    source.checked(archive, source.SHA)
    counts = Counter(
        dict.fromkeys(
            (
                "files",
                "no_consumption_column",
                "breakfasts",
                "other_recipe",
                "incomplete",
                "prefix_grid",
                "another_food",
                "sensor_coverage",
                "issued",
                "target_grid",
                "target_missing",
                "scored",
            ),
            0,
        )
    )
    issues = []
    future = []
    with ZipFile(archive) as batch:
        for owner, name in enumerate(
            sorted(n for n in batch.namelist() if source.PATH.fullmatch(n))
        ):
            with batch.open(name) as handle:
                z = decode(handle, counts)
            if z is None:
                continue
            current = eligible(z, owner, counts)
            issues.extend(current)
            future.extend(score_bin(z, event, counts) for event in current)
    if (
        counts["files"] != 45
        or counts["no_consumption_column"] != 2
        or counts["breakfasts"] != 416
    ):
        raise ValueError("Unexpected source tables")
    if (
        sum(
            counts[k]
            for k in (
                "other_recipe",
                "incomplete",
                "prefix_grid",
                "another_food",
                "sensor_coverage",
                "issued",
            )
        )
        != counts["breakfasts"]
    ):
        raise ValueError("Eligibility mismatch")
    if (
        sum(counts[k] for k in ("target_grid", "target_missing", "scored"))
        != counts["issued"]
        or not issues
    ):
        raise ValueError("Scoring mismatch")
    y = np.array(future)
    for i, name in enumerate(NAMES):
        sample = [j for j, e in enumerate(issues) if e.recipe == i]
        scored = [j for j in sample if np.isfinite(y[j]).all()]
        counts["issued_" + name] = len(sample)
        counts["scored_" + name] = len(scored)
        counts["people_" + name] = len({issues[j].owner for j in scored})
    counts["issued_people"] = len({e.owner for e in issues})
    counts["scored_people"] = len(
        {e.owner for j, e in enumerate(issues) if np.isfinite(y[j]).all()}
    )
    return Breakfasts(tuple(issues), y, dict(counts))
