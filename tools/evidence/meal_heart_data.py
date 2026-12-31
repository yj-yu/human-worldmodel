"""Read only planned breakfast composition, the clock and minute HR.

CGMacros 1.0.0. No raw rows or file identifiers are exported. See
MEAL_HEART_PLAN.md for decision order and missingness handling.
"""

from __future__ import annotations

import csv
import io
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile

import numpy as np

from .dual_cgm_data import FOOD, ORIGIN, PATH, RECIPES, SHA, number
from .meal_repeats_data import checked

ENERGY = (448, 608, 712, 268)
HORIZONS = (30, 60, 90, 120)
WIDTH = 10
GAP = 12 * 60


@dataclass(frozen=True)
class Episode:
    person: int
    start: int
    recipe: int
    baseline: float
    long: float
    targets: tuple[float, ...]


@dataclass(frozen=True)
class Panel:
    person: np.ndarray
    start: np.ndarray
    recipe: np.ndarray
    baseline: np.ndarray
    targets: np.ndarray

    def __len__(self):
        return len(self.person)

    @property
    def y(self):
        return self.targets - self.baseline[:, None]

    @property
    def n(self):
        return len(np.unique(self.person))

    @property
    def kcal(self):
        if np.any((self.recipe < 0) | (self.recipe >= len(ENERGY))):
            raise ValueError("Panel has no standard breakfast recipe")
        return np.array(ENERGY)[self.recipe]

    @property
    def x(self):
        phase = (2 * np.pi / 1440) * (self.start % 1440)
        return np.column_stack(
            [
                self.baseline,
                np.sin(phase),
                np.cos(phase),
                self.kcal,
                np.array(RECIPES)[self.recipe, :3],
            ]
        )

    def subset(self, index):
        return Panel(
            self.person[index],
            self.start[index],
            self.recipe[index],
            self.baseline[index],
            self.targets[index],
        )

    def pairs(self):
        visits = defaultdict(list)
        for j, (person, food) in enumerate(zip(self.person, self.recipe, strict=True)):
            visits[(person, food)].append(j)
        first, later = [], []
        for indices in visits.values():
            a, *rest = sorted(indices, key=lambda j: self.start[j])
            b = next((j for j in rest if self.start[j] - self.start[a] >= GAP), None)
            if b is not None:
                first.append(a)
                later.append(b)
        return np.array(first, int), np.array(later, int)


def panel(episodes, *, long=False, matched=False):
    rows = [
        e
        for e in episodes
        if (not (long or matched) or np.isfinite(e.long))
        and (long or np.isfinite(e.baseline))
    ]
    if not rows:
        raise ValueError("Empty meal sample")
    return Panel(
        np.array([e.person for e in rows]),
        np.array([e.start for e in rows]),
        np.array([e.recipe for e in rows]),
        np.array([e.long if long else e.baseline for e in rows]),
        np.array([e.targets for e in rows]),
    )


def window(hr, stop, width):
    values = [hr[i] for i in range(stop - width, stop) if i in hr]
    if 3 * len(values) < 2 * width:
        return np.nan
    return float(np.median(values))


def episodes_for(handle, person, counts):
    lines = csv.reader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))
    columns = [c.strip() for c in next(lines)]
    keys = ("Timestamp", "HR", "Meal Type", "Calories", *FOOD)
    has_amount = "Amount Consumed" in columns
    if has_amount:
        keys += ("Amount Consumed",)
    counts["tables"] += 1
    if not has_amount:
        counts["noAmountColumn"] += 1
    if any(columns.count(k) != 1 for k in keys):
        raise ValueError("Unexpected breakfast table")
    idx = [columns.index(k) for k in keys]
    readings = defaultdict(list)
    meals = []
    selected = []
    for row in lines:
        if not row:
            continue
        time, value, label, energy, *grams = (row[j] for j in idx)
        stamp = datetime.fromisoformat(time)
        if stamp.tzinfo is not None or stamp.second or stamp.microsecond:
            raise ValueError("Expected local minute timestamps")
        minute = int((stamp - ORIGIN).total_seconds() // 60)
        rate = number(value)
        counts["minutes"] += 1
        if 30 <= rate <= 220:
            readings[minute].append(rate)
        elif np.isfinite(rate):
            counts["outsideHR"] += 1
        else:
            counts["missingHR"] += 1
        label = label.strip().lower()
        if label:
            meals.append(minute)
        if label != "breakfast":
            continue
        counts["breakfast"] += 1
        kcal = number(energy)
        if (
            kcal not in ENERGY
            or tuple(map(number, grams[:4])) != RECIPES[ENERGY.index(kcal)]
        ):
            counts["otherRecipe"] += 1
            continue
        if not has_amount or number(grams[-1]) != 100:
            counts["amountUnknownOrNot100"] += 1
            continue
        selected.append((minute, ENERGY.index(kcal)))

    counts["duplicateValidMinutes"] += sum(len(v) - 1 for v in readings.values())
    hr = {k: v[0] if len(v) == 1 else float(np.median(v)) for k, v in readings.items()}
    out = []
    for start, recipe in sorted(selected):
        if sum(start - 180 <= m <= start + 120 for m in meals) != 1:
            counts["otherMeal"] += 1
            continue
        counts["isolated"] += 1
        baseline = window(hr, start, 15)
        longer = window(hr, start, 30)
        targets = tuple(window(hr, start + t, WIDTH) for t in HORIZONS)
        for t, v in zip((0, *HORIZONS), (baseline, *targets), strict=True):
            if not np.isfinite(v):
                counts[f"missingWindow{t}"] += 1
        if not np.isfinite(baseline):
            counts["missingBaseline"] += 1
        elif not np.isfinite(targets).all():
            counts["missingTargetAfterBaseline"] += 1
        else:
            counts["complete"] += 1
        if np.isfinite(targets).all() and (
            np.isfinite(baseline) or np.isfinite(longer)
        ):
            out.append(Episode(person, start, recipe, baseline, longer, targets))
    return out


def read(path: Path):
    checked(path, SHA)
    counts = Counter()
    episodes = []
    with ZipFile(path) as z:
        names = sorted(k for k in z.namelist() if PATH.fullmatch(k))
        if len(names) != 45 or len(set(names)) != len(names):
            raise ValueError("Expected exactly 45 distinct minute tables")
        for i, name in enumerate(names):
            with z.open(name) as handle:
                episodes.extend(episodes_for(handle, i, counts))
    return episodes, dict(counts)
