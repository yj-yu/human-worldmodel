"""Build strictly left-closed windows for the paired sensor rollout study.

Only the derived tables named in ROLLOUT_PROTOCOL.md enter the experiment.
Keep the selected releases outside version control. No ECG waveforms, meal
text, identification columns or medical profiles are used as features.
"""

from __future__ import annotations

import csv
import io
import math
import re
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta
from itertools import pairwise
from pathlib import Path
from statistics import median

import numpy as np

if __package__:
    from . import meal_external as duke
    from . import sensor_sources as source
else:
    import meal_external as duke
    import sensor_sources as source

PROTOCOL = "6846fea03ce1d1ba0da240275459a146759c752b"
HISTORY, STEPS = 24, 24
ENDPOINTS = (6, 12, 24)
EPOCH = datetime(2000, 1, 1)
BIN = timedelta(minutes=5)
CENTER = np.array([100.0, 75.0])
SCALE = np.array([20.0, 15.0])
DOSE = np.array([50.0, 20.0, 25.0])
# 16 exogenous inputs (two time columns, ten logs, four availability bits).
COLUMNS = (
    "sin",
    "cos",
    "meal",
    "carb",
    "fat",
    "protein",
    "walk",
    "run",
    "cycle",
    "strength",
    "other",
    "sleep",
    "meals_known",
    "dose_known",
    "activity_known",
    "sleep_known",
)
# Six inputs from observed glucose and pulse. No label at the same step.
INPUTS = COLUMNS + (
    "glucose",
    "pulse",
    "new_glucose",
    "new_pulse",
    "age_glucose",
    "age_pulse",
)


@dataclass(frozen=True)
class Windows:
    people: np.ndarray
    logs: np.ndarray
    readings: np.ndarray

    def subset(self, mask):
        return Windows(self.people[mask], self.logs[mask], self.readings[mask])

    @property
    def future(self):
        return self.readings[:, HISTORY:]

    @property
    def targets(self):
        return self.future[:, np.subtract(ENDPOINTS, 1)]

    def weights(self):
        _, inv, count = np.unique(self.people, return_inverse=True, return_counts=True)
        return 1.0 / (len(count) * count[inv])


def index(t):
    """The stamp of an observation selects its bin. No rounding to nearest."""
    return (t - EPOCH) // BIN


def summarize(ids, rates, counts):
    """Summarize ordered samples. Individual files need not start at midnight."""
    valid = np.isfinite(rates) & (rates >= 35) & (rates <= 220)
    counts["rate_in_range"] += int(valid.sum())
    keys, r = ids[valid], rates[valid]
    if not r.size:
        return {}
    if (np.diff(keys) < 0).any():
        order = np.argsort(keys)
        keys, r = keys[order], r[order]
    limits = np.r_[0, 1 + np.flatnonzero(np.diff(keys)), len(keys)]
    return {
        int(keys[a]): float(np.median(r[a:b]))
        for a, b in pairwise(limits)
        if b - a >= 90
    }


def causal_pulse(midnight, qrs, counts, rr=None):
    """Attach each inferred rate to the later QRS, omitting cross-day pairs."""
    q = np.asarray(qrs, dtype=np.float64)
    delta = np.diff(q)
    if rr is not None:
        counts["rr_tested"] += len(delta)
        counts["rr_matches_next"] += int((delta == np.asarray(rr)[:-1]).sum())
    counts["qrs"] += len(q)
    inside = (q >= 0) & (q < 86400000)
    ok = inside[:-1] & inside[1:] & (delta > 0)
    counts["bad_qrs_pairs"] += int((~ok).sum())
    bins = index(midnight) + (q[1:][ok] // 300000).astype(np.int64)
    return summarize(bins, 60000 / delta[ok], counts)


def brno_pulse(path, raw, counts):
    midnight = datetime.fromisoformat(path.split("_")[-2])
    handle = io.BytesIO(raw)
    if handle.readline().decode("utf-8-sig").strip() != "HR;RR;QRS":
        raise ValueError("unexpected heart rate format")
    counts["hr_days"] += 1
    values = np.loadtxt(handle, delimiter=";", ndmin=2, usecols=(1, 2))
    return causal_pulse(midnight, values[:, 1], counts, values[:, 0])


def glucose(rows, counts, brno=True):
    pairs = []
    for ts, amount in rows:
        when = duke.date(ts)
        value = source.numeric(amount)
        counts["cgm_rows"] += 1
        if when is not None and value is not None:
            pairs.append((index(when), value))
    if brno and source.units([r for _, r in pairs]) != source.TO_MG_DL:
        raise ValueError("recheck glucose units")
    scale = source.TO_MG_DL if brno else 1.0
    bins = defaultdict(list)
    for k, y in pairs:
        if 40 <= y * scale <= 400:
            bins[k].append(y * scale)
            counts["cgm_in_range"] += 1
    return {k: median(v) for k, v in bins.items()}


def activity_kind(label):
    text = label.lower()
    if any(k in text for k in ("running", "jogging")):
        return "run"
    if any(k in text for k in ("cycling", "biking")):
        return "cycle"
    if any(k in text for k in ("walk", "hik")):
        return "walk"
    if any(k in text for k in ("strength", "resistance")):
        return "strength"
    return "other"


def activity_rows(text, counts):
    for kind, raw, duration in source.parse(
        text, ["Activity Type", "Date", "Duration"]
    ):
        counts["activities"] += 1
        t = duke.date(raw)
        hh, mm, ss = map(int, duration.split(":"))
        d = timedelta(hours=hh, minutes=mm, seconds=ss)
        if t is None or not timedelta() < d <= timedelta(days=1):
            counts["bad_activity"] += 1
            continue
        yield activity_kind(kind), t, t + d


def sleep_rows(text, counts):
    for day, start, end in source.parse(text, ["Date", "Sleep_Start", "Sleep_End"]):
        counts["nights"] += 1
        a = duke.date(day + " " + start)
        b = duke.date(day + " " + end)
        if a is None or b is None or a == b:
            counts["bad_night"] += 1
            continue
        if a > b:
            a -= timedelta(days=1)
        yield "sleep", a, b


def logs(start, length, meals, activities, counts, movement=True):
    arr = np.zeros((length, len(COLUMNS)), dtype=np.float32)
    theta = 2 * np.pi * ((np.arange(length) + start) % 288) / 288
    arr[:, 0] = np.sin(theta)
    arr[:, 1] = np.cos(theta)
    arr[:, 12:14] = 1
    if movement:
        arr[:, 14:] = 1
    for raw, *fields in meals:
        counts["meals"] += 1
        t = duke.date(raw)
        if t is None or not 0 <= (i := index(t) - start) < length:
            counts["meal_outside"] += 1
            continue
        arr[i, 2] = 1
        values = [source.numeric(v) for v in fields]
        if any(v is None or v < 0 for v in values):
            arr[i, 13] = 0
            counts["missing_doses"] += 1
        else:
            arr[i, 3:6] += values
    arr[:, 3:6] = np.minimum(3, arr[:, 3:6] / DOSE) * arr[:, 13:14]
    # Keep unknown movement distinct from a known, empty activity log.
    # Never expose activity or sleep fractions behind a missing-log flag.
    if not movement:
        return arr
    for k, a, b in activities:
        j = COLUMNS.index(k)
        first = (a - EPOCH) / BIN - start
        last = (b - EPOCH) / BIN - start
        for i in range(max(0, math.floor(first)), min(length, math.ceil(last))):
            arr[i, j] = min(1, arr[i, j] + max(0, min(i + 1, last) - max(i, first)))
    return arr


def origins(start, signals, counts):
    steps = np.arange(HISTORY + (-(start + HISTORY)) % 6, len(signals) - STEPS + 1, 6)
    counts["origins"] += len(steps)

    def select(mask, key):
        nonlocal steps
        counts[key] += int((~mask).sum())
        steps = steps[mask]

    valid = np.isfinite(signals)
    select(valid[steps - 1].all(axis=1), "no_last_pair")
    hist = valid[steps[:, None] + np.arange(-HISTORY, 0)]
    select((hist.sum(axis=1) >= 18).all(axis=1), "short_history")
    targets = valid[steps[:, None] + np.subtract(ENDPOINTS, 1)]
    select(targets.all(axis=(1, 2)), "incomplete_endpoints")
    counts["windows"] += len(steps)
    return steps


def recording(person, g, h, meals, activities, counts, movement=True, *, on_session=None):
    counts["sessions"] += 1
    if not g or not h:
        counts["empty"] += 1
        return None
    start = min(g)
    length = max(g) - start + 1
    if length > 180 * 288:
        raise ValueError("check recording span")
    signals = np.full((length, 2), np.nan, dtype=np.float32)
    for j, source_series in enumerate([g, h]):
        for k, value in source_series.items():
            if 0 <= k - start < length:
                signals[k - start, j] = value
    counts["glucose_bins"] += len(g)
    counts["pulse_bins_in_span"] += int(np.isfinite(signals[:, 1]).sum())
    exo = logs(start, length, meals, activities, counts, movement)
    if on_session is not None:
        # Give chronological evaluation the full signal grid before complete-
        # endpoint selection. The training windows below stay unchanged.
        on_session(person, start, signals.copy(), exo.copy())
    steps = origins(start, signals, counts)
    if not len(steps):
        counts["empty"] += 1
        return None
    ids = steps[:, None] + np.arange(-HISTORY, STEPS)
    counts["sessions_used"] += 1
    return Windows(np.full(len(ids), person), exo[ids], signals[ids])


def join(items, counts):
    items = [x for x in items if x is not None]
    if not items:
        raise ValueError("no eligible windows")
    data = Windows(
        *(
            np.concatenate([getattr(x, k) for x in items], axis=0)
            for k in ("people", "logs", "readings")
        )
    )
    counts["people"] = len(np.unique(data.people))
    if counts["origins"] != sum(
        counts[k]
        for k in ("no_last_pair", "short_history", "incomplete_endpoints", "windows")
    ):
        raise ValueError("attrition mismatch")
    return data, dict(sorted(counts.items()))


def brno(directory, download=False, *, on_session=None):
    root = Path(directory).resolve() / "but-cgm"
    name = "SHA256SUMS.txt"
    manifest = source.verified(
        root, name, source.MANIFEST, source.BRNO + name, download
    )
    paths = {
        p: h
        for h, p in (row.split(maxsplit=1) for row in manifest.decode().splitlines())
    }
    kinds = ("CGM", "meals", "activities", "sleep", "HR")
    folders = sorted(
        set.intersection(
            *[
                {
                    p[:6]
                    for p in paths
                    if p.endswith("_" + k + ".csv") and re.fullmatch(r"\d{6}/.+", p)
                }
                for k in kinds
            ]
        )
    )
    keys = sorted({f[:3] for f in folders})
    if len(folders) != 60 or len(keys) != 56:
        raise ValueError("unexpected cohort")

    def get(rel):
        return source.verified(root, rel, paths[rel], source.BRNO + rel, download)

    for rel in ("LICENSE.txt", "README.txt"):
        get(rel)
    items = []
    counts = Counter()
    with ThreadPoolExecutor(max_workers=3) as pool:
        for f in folders:

            def table(k, f=f):
                return get(f"{f}/{f}_{k}.csv").decode("utf-8-sig")

            g = glucose(source.parse(table("CGM"), ["Timestamp", "Glycemia"]), counts)
            meals = source.parse(table("meals"), ["Time", "Carbs", "Fats", "Protein"])
            acts = [
                *activity_rows(table("activities"), counts),
                *sleep_rows(table("sleep"), counts),
            ]
            h = {}
            daily = sorted(
                p for p in paths if p.startswith(f + "/") and p.endswith("_HR.csv")
            )
            for rel, raw in zip(daily, pool.map(get, daily), strict=True):
                h.update(brno_pulse(rel, raw, counts))
            items.append(
                recording(keys.index(f[:3]), g, h, meals, acts, counts, on_session=on_session)
            )
    return join(items, counts)


def wrist(raw, counts):
    import pandas as pd

    table = pd.read_csv(io.StringIO(raw), skipinitialspace=True)
    if list(table.columns) != ["datetime", "hr"]:
        raise ValueError("wrist format")
    # The watch export includes minute-resolution stamps in some records.
    # Retain ties as separate samples when aggregating the signed file.
    times = pd.to_datetime(
        table.datetime, format="mixed", dayfirst=False, errors="coerce"
    )
    valid = times.notna()
    counts["wrist_rows"] += len(times)
    counts["wrist_invalid_time"] += int((~valid).sum())
    stamps = ((times[valid] - EPOCH) // BIN).to_numpy(dtype=np.int64)
    rates = pd.to_numeric(table.hr[valid], errors="coerce").to_numpy(dtype=np.float64)
    return summarize(stamps, rates, counts)


def external(directory, download=False, *, on_session=None):
    root = Path(directory).resolve()
    if root.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("use a private folder outside this checkout")
    hashes = {
        p: h
        for h, p in (
            s.split()
            for s in duke.checked(
                "SHA256SUMS.txt", root, duke.SUMS, download
            ).splitlines()
        )
    }

    def text(rel):
        if not (root / rel).resolve().is_relative_to(root):
            raise ValueError("invalid location")
        return duke.checked(rel, root, hashes[rel], download)

    text("LICENSE.txt")
    counts = Counter()
    items = []
    for i in range(1, 17):

        def table(key, i=i):
            return text(f"{i:03}/{key}_{i:03}.csv")

        rows = csv.DictReader(io.StringIO(table("Food_Log")))
        cols = ("time_begin", "total_carb", "total_fat", "protein")
        if not set(cols).issubset(rows.fieldnames or []):
            counts["nonstandard"] += 1
            continue
        records = csv.DictReader(io.StringIO(table("Dexcom")))
        g = glucose(
            (
                (r[duke.TIMESTAMP], r["Glucose Value (mg/dL)"])
                for r in records
                if r["Event Type"] == "EGV"
            ),
            counts,
            False,
        )
        h = wrist(table("HR"), counts)
        meals = (tuple(r[k] for k in cols) for r in rows)
        items.append(
            recording(i, g, h, meals, (), counts, movement=False, on_session=on_session)
        )
    return join(items, counts)
