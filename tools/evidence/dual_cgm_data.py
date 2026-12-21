"""Decode repeated breakfast labels on two simultaneous sensors.

Keep only composition, encounter order and anonymous arrays in memory.
No photographs, clinical variables, participant identifiers or raw traces
are written. See DUAL_CGM_PROTOCOL.md for the inclusion waterfall.
"""

from __future__ import annotations

import csv
import io
import re
from bisect import bisect_left, bisect_right
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from .meal_repeats_data import checked
else:
    from meal_repeats_data import checked

SHA = "05c8b0e6f1a2757050aced55ce4bf6ab2ac9b30f2fd8ca193056812d9c621d4d"
RECIPES = ((66, 22, 10.5, 0), (66, 66, 10.5, 0), (66, 22, 42, 0), (24, 22, 10.5, 0))
FOOD = ("Carbs", "Protein", "Fat", "Fiber")
DEVICES = ("Dexcom GL", "Libre GL")
MINUTES = np.arange(15, 121, 15)
ORIGIN = datetime(1970, 1, 1)
MISSING = float("nan")
PATH = re.compile(r"CGMacros/CGMacros-(\d+)/CGMacros-\1\.csv")


@dataclass(frozen=True)
class Reading:
    time: int  # seconds, shifted clock
    values: tuple[float, float]
    meal: str
    grams: tuple[float, ...]
    consumed: float


@dataclass(frozen=True)
class Panel:
    # People, recipes, encounter, device, quarter-hour
    first: np.ndarray  # people, recipes, device, quarter-hour
    later: np.ndarray
    starts: np.ndarray  # relative seconds for the two encounters, -1 for ineligible

    def subset(self, keep):
        return Panel(self.first[keep], self.later[keep], self.starts[keep])

    def pairs(self):
        """Both recipes must have both encounters, and a 12 h start gap."""
        start = self.starts
        available = np.all(start >= 0, axis=-1)
        latest = np.maximum(start[:, :1, 0], start[:, 1:, 0])
        soonest = np.minimum(start[:, :1, 1], start[:, 1:, 1])
        return available[:, :1] & available[:, 1:] & (soonest - latest >= 720 * 60)


def number(s):
    return MISSING if s.strip().lower() in {"", "nan", "na", "null"} else float(s)


def rows(handle, counts, *, include_lunch=False):
    lines = csv.reader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))
    columns = [c.strip() for c in next(lines)]
    counts["files"] += 1
    if "Amount Consumed" not in columns:
        counts["missingConsumptionColumn"] += 1
        return []
    order = [
        columns.index(k)
        for k in ("Timestamp", *DEVICES, "Meal Type", *FOOD, "Amount Consumed")
    ]
    if any(columns.count(columns[k]) != 1 for k in order):
        raise ValueError("Ambiguous headers")
    readings = []
    for record in lines:
        if not record:
            continue
        stamp, d, l, kind, c, p, f, b, amt = (record[j] for j in order)
        time = datetime.fromisoformat(stamp)
        if time.microsecond or time.tzinfo is not None:
            raise ValueError("Unexpected clock")
        meal = kind.strip().lower()
        take = meal == "breakfast" or (include_lunch and meal == "lunch")
        readings.append(
            Reading(
                int((time - ORIGIN).total_seconds()),
                (number(d), number(l)),
                meal,
                tuple(map(number, (c, p, f, b))) if take else (),
                number(amt) if take else MISSING,
            )
        )
    return sorted(readings, key=lambda r: r.time)


def aggregate(record, counts, *, lunches=()):
    """Each accepted label uses its own baseline, on its own device."""
    recipes = lunches or RECIPES
    visits = 1 if lunches else 2
    moments = np.full((len(recipes), visits), -1, dtype=np.int64)
    labels = np.full((2, len(recipes), visits, 2, 8), np.nan)
    if not record:
        return labels, moments
    times = [r.time for r in record]
    if times != sorted(times):
        raise ValueError("Unsorted input")
    meals = [r.time for r in record if r.meal]
    kind = "lunch" if lunches else "breakfast"
    entries = [r for r in record if r.meal == kind]
    counts["lunches" if lunches else "breakfasts"] += len(entries)
    for i, recipe in enumerate(recipes):
        events = [r for r in entries if r.grams == recipe]
        counts["matchingLunches" if lunches else "matchingBreakfasts"] += len(events)
        if len(events) != visits:
            counts["notUnique" if lunches else "notTwice"] += len(events)
            continue
        for j, e in enumerate(events):
            if e.consumed != 100:
                counts["notExplicit100"] += 1
                continue
            t = e.time
            if t - times[0] < 180 * 60:
                counts["shortRunIn"] += 1
                continue
            if (
                bisect_right(meals, t + 120 * 60) - bisect_left(meals, t - 180 * 60)
                != 1
            ):
                counts["overlap"] += 1
                continue
            left = bisect_left(times, t - 30 * 60)
            right = bisect_right(times, t + 120 * 60)
            if times[left:right] != list(range(t - 30 * 60, t + 120 * 60 + 1, 60)):
                counts["irregularGrid"] += 1
                continue
            signal = np.array([r.values for r in record[left:right]]).T
            if not np.isfinite(signal).all():
                counts["missingSignal"] += 1
                continue
            for window, pre in enumerate(([15, 20, 25], [0, 5, 10])):
                labels[window, i, j] = signal[:, 30 + MINUTES] - np.median(
                    signal[:, pre], axis=1, keepdims=True
                )
            moments[i, j] = t - times[0]
            counts["usable"] += 1
    return labels, moments


def load(archive: Path):
    checked(archive, SHA)
    counts = Counter(
        {
            k: 0
            for k in (
                "files",
                "missingConsumptionColumn",
                "breakfasts",
                "matchingBreakfasts",
                "notTwice",
                "notExplicit100",
                "shortRunIn",
                "overlap",
                "irregularGrid",
                "missingSignal",
                "usable",
            )
        }
    )
    items = []
    with ZipFile(archive) as z:
        for name in sorted(z.namelist()):
            if PATH.fullmatch(name):
                with z.open(name) as handle:
                    items.append(aggregate(rows(handle, counts), counts))
    if (
        counts["files"] != 45
        or counts["missingConsumptionColumn"] != 2
        or counts["breakfasts"] != 416
    ):
        raise ValueError("CGMacros layout mismatch")
    if counts["matchingBreakfasts"] != sum(
        counts[k]
        for k in (
            "notTwice",
            "notExplicit100",
            "shortRunIn",
            "overlap",
            "irregularGrid",
            "missingSignal",
            "usable",
        )
    ):
        raise ValueError("Exclusion waterfall mismatch")
    values, starts = map(np.stack, zip(*items, strict=True))
    panels = [
        Panel(v[:, :, 0], v[:, :, 1], starts)
        for v in values.transpose(1, 0, 2, 3, 4, 5)
    ]
    eligible = panels[0].pairs()
    both = (starts >= 0).all(axis=2)
    flow = dict(counts)
    flow.update(
        firstByRecipe=(starts[:, :, 0] >= 0).sum(axis=0).tolist(),
        bothByRecipe=both.sum(axis=0).tolist(),
        excludedByOrder=int((both[:, :1] & both[:, 1:]).sum() - eligible.sum()),
        pairsByAlternative=eligible.sum(axis=0).tolist(),
        peopleByPairCount=np.bincount(eligible.sum(axis=1), minlength=4).tolist(),
    )
    return *panels, flow
