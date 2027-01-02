# SPDX-License-Identifier: MIT
"""A common 48-bin clock for the separate six-assay study."""

from __future__ import annotations

import io
from dataclasses import dataclass
from itertools import islice

import numpy as np

import held_source
import records

LABS = ("Creatinine", "BUN", "Glucose", "K", "HCT", "Platelets")
UNITS = ("mg/dL", "mg/dL", "mg/dL", "mmol/L", "%", "1000/uL")
COLUMNS = ("Creatinine", "BUN", "Glucose", "Potassium", "Hct", "Platelets")
D = len(LABS)
GLUCOSE = LABS.index("Glucose")


def median(items):
    if len(items) == 0:
        return np.nan
    return items[0] if len(items) == 1 else float(np.median(items))


def number(text):
    value = float(text)
    return value if np.isfinite(value) and value >= 0 else np.nan


def hourly(events, day):
    """Median across distinct minute values within the same elapsed hour."""
    buckets = [[[] for _ in range(D)] for _ in range(24)]
    for j, name in enumerate(LABS):
        for minute, v in events.get(name, ()):
            h = minute // 60 - 24 * day
            if 0 <= h < 24:
                buckets[h][j].append(v)
    return np.array([[median(cell) for cell in row] for row in buckets], float)


def targets(panel):
    return np.array([median(col[np.isfinite(col)]) for col in panel.T])


def features(age, sex, panel):
    """Use a native missing value for any undefined statistic."""
    if panel.shape != (24, D) or np.isinf(panel).any():
        raise ValueError("Invalid first-day panel")
    result = np.full((D, 10), np.nan)
    for j, col in enumerate(panel.T):
        t = np.flatnonzero(np.isfinite(col))
        result[j, 5] = len(t)
        if not len(t):
            continue
        obs = col[t]
        result[j] = [
            obs[0],
            obs[-1],
            median(obs),
            obs.min(),
            obs.max(),
            len(obs),
            obs[-1] - obs[0],
            t[-1] - t[0],
            23 - t[-1],
            obs[-1] - obs[-2] if len(t) > 1 else np.nan,
        ]
    return np.r_[age, sex if sex in (0, 1) else np.nan, result.ravel()]


def last(matrix):
    return matrix[:, 3::10]


@dataclass(frozen=True)
class Source:
    x: np.ndarray
    y: np.ndarray

    def subset(self, rows):
        return Source(self.x[rows], self.y[rows])


def read_training(folder, group, ids):
    """A or B only. Keep key order for neighbor ties, never use it as a feature."""
    if group not in ("a", "b"):
        raise ValueError("Unexpected training archive")
    where = {v: i for i, v in enumerate(ids)}
    if len(where) != len(ids) or np.any(np.diff(ids) <= 0):
        raise ValueError("Expected sorted keys")
    x = np.empty((len(ids), 2 + 10 * D))
    y = np.empty((len(ids), D))
    for day in (0, 1):
        seen = set()
        for key, events in records.rows(folder, group, where, later=bool(day)):
            if key in seen:
                raise ValueError("Duplicate training row")
            seen.add(key)
            t = hourly(events, day)
            if day:
                y[where[key]] = targets(t)
            else:
                age, sex = (
                    events.get(name, [(0, np.nan)])[0][1] for name in ("Age", "Gender")
                )
                x[where[key]] = features(age, sex, t)
        if len(seen) != len(ids):
            raise ValueError("Missing training stay")
    return Source(x, y)


def training(folder):
    a = records.identifiers(folder, "a")
    b = records.identifiers(folder, "b")
    if set(a) & set(b):
        raise ValueError("Repeated source key")
    all_a = read_training(folder, "a", a)
    all_b = read_training(folder, "b", b)
    first, second = records.b_split(b)
    return (
        all_a.subset(all_a.x[:, 0] >= 18),
        *(
            all_b.subset((all_b.x[:, 0] >= 18) & np.isin(b, sorted(group)))
            for group in (first, second)
        ),
    )


def read_period(lines, day):
    """Read at most 24 rows after the requested start. Skip the label column."""
    if day not in (0, 1):
        raise ValueError("Unexpected day")
    names = next(lines).strip().decode("ascii").split("|")
    if len(set(names)) != len(names):
        raise ValueError("Repeated input column")
    cols = [names.index(c) for c in COLUMNS]
    age, sex, clock = (names.index(c) for c in ("Age", "Gender", "ICULOS"))
    start = 24 * day
    out = np.full((24, D), np.nan)
    for i, row in enumerate(islice(lines, start, start + 24)):
        fields = row.rstrip(b"\n\r").split(b"|")
        if len(fields) != len(names):
            raise ValueError("Unexpected number of fields")
        if number(fields[clock]) != start + i + 1:
            return "clock", None
        out[i] = [number(fields[j]) for j in cols]
        if not day and i == 0:
            a, g = number(fields[age]), number(fields[sex])
        if i == 23:
            return "ok", targets(out) if day else features(a, g, out)
    return "short", None


def history(folder):
    """Keep statuses for the whole fixed sample without counting later rows."""
    statuses = []
    features_list = []
    for i in range(held_source.TOP):
        status, data = read_period(io.BytesIO(held_source.raw(folder, i)), 0)
        statuses.append(status)
        if status == "ok":
            features_list.append(data)
    if not features_list:
        raise ValueError("No complete first-day clocks")
    return np.asarray(statuses), np.stack(features_list)


def outcomes(folder, status):
    """Use only after verifying all first-day predictions and the sample digest."""
    rows = np.flatnonzero(status == "ok")
    y = np.full((len(rows), D), np.nan)
    codes = []
    for j, i in enumerate(rows):
        label, target = read_period(io.BytesIO(held_source.raw(folder, int(i))), 1)
        codes.append(label)
        if label == "ok":
            y[j] = target
    return np.asarray(codes), y


def counts(codes):
    return {k: int((codes == k).sum()) for k in ("ok", "short", "clock")}
