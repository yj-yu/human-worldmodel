"""Count one food log bin once, irrespective of overlapping model windows.

Use only verified files outside the checkout. No meal labels, identifying
columns, timestamps or individual records are serialized. The original
window builder and frozen inputs are unchanged.
"""

from __future__ import annotations

import csv
import io
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, time
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as d
    from . import rollout_train as train
else:
    import rollout_data as d
    import rollout_train as train

PLAN = "280eb1e22b57a88ee502064df5028ca9824df41e"
FUTURE = 24
SHIFT = 6
AGES = (12, 24)
CEILING = 3 * d.DOSE
BANDS = (
    "under_25",
    "25_to_50",
    "50_to_75",
    "75_to_100",
    "100_to_125",
    "125_to_150_inclusive",
    "over_150_under_300",
    "300_or_more",
)
FIELDS = ("carb", "fat", "protein")


@dataclass(frozen=True)
class Meals:
    person: int
    t: np.ndarray
    dose: np.ndarray
    first_second: np.ndarray
    raw_rows: int
    durations: Counter

    @property
    def known(self):
        return np.isfinite(self.dose).all(1)


@dataclass(frozen=True)
class Session:
    foods: Meals
    readings: np.ndarray
    log: np.ndarray
    origins: np.ndarray


@dataclass(frozen=True)
class Index:
    windows: d.Windows
    dose: np.ndarray
    timing: np.ndarray

    @property
    def targets(self):
        return self.windows.readings[:, d.HISTORY + np.array(AGES) - 1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def logs(directory, site):
    """Yield sessions in the exact order used by the paired model reader."""
    root = Path(directory).resolve()
    require(not root.is_relative_to(train.HERE.parents[1]), "private source directory")
    if site == "brno":
        root = root / "but-cgm"
        verify = d.source.verified

        def read(name, digest):
            return verify(root, name, digest, d.source.BRNO + name, False).decode(
                "utf-8-sig"
            )

        text = read("SHA256SUMS.txt", d.source.MANIFEST)
        names = {p: h for h, p in (s.split(maxsplit=1) for s in text.splitlines())}
        folders = sorted(
            {
                p[:6]
                for p in names
                if re.fullmatch(r"\d{6}/\d{6}_meals\.csv", p)
                and all(
                    f"{p[:6]}/{p[:6]}_{k}.csv" in names
                    for k in ("CGM", "activities", "sleep")
                )
                and any(
                    x.startswith(p[:6] + "/") and x.endswith("_HR.csv") for x in names
                )
            }
        )
        people = sorted({k[:3] for k in folders})
        require((len(folders), len(people)) == (60, 56), "Brno sessions")
        for k in folders:
            key = f"{k}/{k}_meals.csv"
            rows = d.source.parse(
                read(key, names[key]), ("Time", "Carbs", "Fats", "Protein")
            )
            yield people.index(k[:3]), [(when, None, values) for when, *values in rows]
    elif site == "duke":
        text = d.duke.checked("SHA256SUMS.txt", root, d.duke.SUMS, False)
        names = {p: h for h, p in (s.split(maxsplit=1) for s in text.splitlines())}
        for i in range(1, 17):
            p = f"{i:03}/Food_Log_{i:03}.csv"
            require((root / p).resolve().is_relative_to(root), "source path")
            table = csv.DictReader(
                io.StringIO(d.duke.checked(p, root, names[p], False))
            )
            macros = ("total_carb", "total_fat", "protein")
            if not {"time_begin", *macros}.issubset(table.fieldnames or []):
                continue
            yield (
                i,
                [
                    (r["time_begin"], r.get("time_end"), [r[k] for k in macros])
                    for r in table
                ],
            )
    else:
        raise ValueError("unknown source")


def bins(person, rows, start, log):
    grouped = defaultdict(list)
    durations = Counter()
    for raw, end, values in rows:
        when = d.duke.date(raw)
        if when is None or not 0 <= (t := d.index(when) - start) < len(log):
            continue
        second = (when - (d.EPOCH + (start + t) * d.BIN)).total_seconds()
        stop = d.duke.date(end)
        # The release describes datetimes. Recorded end fields are often
        # bare times. Report the same-day difference, never invent a date
        # rollover or a length of ingestion and never use it in predictions.
        if stop is None and end:
            stop = datetime.combine(when.date(), time.fromisoformat(end))
            durations["time_only"] += 1
        elif stop is not None:
            durations["datetime"] += 1
        if stop is None:
            durations["no_end"] += 1
        else:
            gap = (stop - when).total_seconds()
            durations[
                "positive" if gap > 0 else "same" if gap == 0 else "negative"
            ] += 1
            if 300 <= gap <= 7200:
                durations["5_to_120_min"] += 1
        grams = [d.source.numeric(v) for v in values]
        require(len(grams) == 3, "nutrient count")
        valid = all(g is not None and g >= 0 for g in grams)
        grouped[t].append((second, grams if valid else None))
    times = np.array(sorted(grouped), dtype=np.int64)
    require(np.array_equal(times, np.flatnonzero(log[:, 2])), "meal time mismatch")
    seconds = np.array([min(s for s, _ in grouped[t]) for t in times])
    raw = np.full((len(times), 3), np.nan)
    for index, t in enumerate(times):
        items = [v for _, v in grouped[t]]
        if all(v is not None for v in items):
            # Suppress binary arithmetic noise at boundaries such as 150 g.
            raw[index] = np.round(np.sum(items, axis=0), 8)
    result = Meals(
        person, times, raw, seconds, sum(map(len, grouped.values())), durations
    )
    require(np.array_equal(result.known, log[times, 13]), "dose mask mismatch")
    encoded = np.minimum(3, np.nan_to_num(result.dose) / d.DOSE)
    require(
        np.allclose(encoded, log[times, 3:6], atol=2e-6, rtol=1e-6),
        "dose encoding mismatch",
    )
    return result


def read(directory, site):
    sessions = []
    order = iter(logs(directory, site))

    def accept(person, start, readings, log):
        key, rows = next(order)
        require(key == person, "session order")
        meals = bins(person, rows, start, log)
        origins = d.origins(start, readings, Counter())
        sessions.append(Session(meals, readings, log, origins))

    loader = {"brno": d.brno, "duke": d.external}[site]
    windows, counts = loader(directory, on_session=accept)
    require(next(order, None) is None, "extra log")
    require(
        sum(len(s.origins) for s in sessions) == len(windows.people), "window mismatch"
    )
    require(
        sum(s.foods.raw_rows for s in sessions)
        == counts["meals"] - counts.get("meal_outside", 0),
        "row count",
    )
    return sessions, train.signature(windows), counts


def coverage(session):
    """The union of original complete windows. No sums over repeats."""
    s = session

    def union(back):
        offsets = np.arange(-back, FUTURE)
        grid = np.zeros(len(s.log), bool)
        grid[s.origins[:, None] + offsets] = True
        return grid[s.foods.t]

    return union(d.HISTORY), union(0)


def select(session, counts):
    foods = session.foods
    t = foods.t
    counts["all"] += len(t)
    keep = np.ones(len(t), bool)

    def drop(key, eligible):
        counts[key] += int((keep & ~eligible).sum())
        keep[:] &= eligible

    drop("unknown_dose", foods.known)
    drop("clock_span", (t >= d.HISTORY) & (t + FUTURE <= len(session.log)))
    valid = np.isfinite(session.readings)
    for tag, shift in [("first", 0), ("new", SHIFT)]:
        i = (t + shift)[:, None] + np.arange(-d.HISTORY, 0)
        seen = valid[i.clip(0, len(valid) - 1)]
        drop(tag + "_last", seen[:, -1].all(1))
        drop(tag + "_short", (seen.sum(1) >= 18).all(1))
    pos = t[:, None] + np.array(AGES) - 1
    drop("missing_target", valid[pos.clip(0, len(valid) - 1)].all((1, 2)))
    counts["matched"] += int(keep.sum())
    return keep


def summary(ids, raw):
    known = np.isfinite(raw).all(1)

    def n(mask):
        return {"bins": int(mask.sum()), "people": len(np.unique(ids[mask]))}

    def limits(v, cap):
        return {"at": n(v == cap), "over": n(v > cap)}

    carbs = raw[:, 0]
    band = np.select(
        [carbs < k for k in (25, 50, 75, 100, 125)] + [carbs <= 150, carbs < 300],
        range(7),
        default=7,
    )
    return {
        "all": n(np.ones(len(raw), bool)),
        "unknown": n(~known),
        "known": n(known),
        "limits": {k: limits(raw[:, j], CEILING[j]) for j, k in enumerate(FIELDS)},
        "any_over": n((raw > CEILING).any(1)),
        "box_or_more": n((carbs >= 300) & (raw[:, 1] >= 84)),
        "bands": {k: n((band == j) & known) for j, k in enumerate(BANDS)},
    }


def evaluate(sessions):
    starts, ids, amounts, times, logs, observed = [], [], [], [], [], []
    counts, ends = Counter(), Counter()
    for s in sessions:
        meals = s.foods
        ends.update(meals.durations)
        anywhere, future = coverage(s)
        matched = select(s, counts)
        t = meals.t[matched]
        starts.append(
            np.column_stack((np.ones(len(matched), bool), anywhere, future, matched))
        )
        ids.append(np.full(len(matched), meals.person))
        amounts.append(meals.dose)
        times.append(meals.first_second[matched])
        take = t[:, None] + np.arange(-d.HISTORY, FUTURE)
        observed.append(s.readings[take])
        logs.append(s.log[take])
    scopes = np.concatenate(starts)
    ids, raw = np.concatenate(ids), np.concatenate(amounts)
    assay = {
        name: summary(ids[m], raw[m])
        for m, name in zip(
            scopes.T, ("span", "in_window", "in_future", "matched"), strict=True
        )
    }
    w = d.Windows(ids[scopes[:, -1]], np.concatenate(logs), np.concatenate(observed))
    sample = Index(w, raw[scopes[:, -1]], np.concatenate(times))
    require(counts["all"] == sum(counts.values()) - counts["all"], "attrition")
    require(np.isfinite(sample.targets).all(), "missing labels")
    return sample, {
        "support": assay,
        "meals": dict(counts),
        "in_span_rows": sum(s.foods.raw_rows for s in sessions),
        "logged_ends": dict(sorted(ends.items())),
    }
