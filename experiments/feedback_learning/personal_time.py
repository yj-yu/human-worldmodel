# SPDX-License-Identifier: MIT
"""A fixed six-hour landmark and four histories, with revision-time checks."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import eicu
import records

HOURS = (6, 12, 18, 24)
MINUTES = np.array(HOURS) * 60
TESTS = tuple(k for k in records.LABS if k != "HCO3")
COLS = [records.LABS.index(k) for k in TESTS]
UNITS = tuple(records.UNITS[j] for j in COLS)
D = len(TESTS)
FEATURES = 2 + 10 * D


def level(x):
    return x[..., 3::10]


def changed(x, h):
    """Compare timestamps as well as values. A new test can repeat a value."""
    if not 1 <= h < len(HOURS):
        raise ValueError("Invalid update")
    old = x[:, h - 1, :]
    new = x[:, h, :]
    old_time = MINUTES[h - 1] - old[:, 10::10]
    new_time = MINUTES[h] - new[:, 10::10]
    known = np.isfinite(level(new))
    return known & ((level(old) != level(new)) | (old_time != new_time))


def pack(events, stop):
    """One time and one value per test and minute, in chronological order."""
    all_events = []
    for j, key in enumerate(TESTS):
        for minute, value in events.get(key, ()):
            if 0 <= minute < stop:
                all_events.append((j, minute, value))
    return all_events


@dataclass(frozen=True)
class Draws:
    """Compact sorted arrays of bedside measurements for a single clock."""

    row: np.ndarray
    col: np.ndarray
    minute: np.ndarray
    value: np.ndarray

    @classmethod
    def collect(cls, items):
        v = np.asarray(
            [(i, j, t, x) for i, entry in enumerate(items) for j, t, x in entry], float
        ).reshape(-1, 4)
        return cls(
            v[:, 0].astype(int), v[:, 1].astype(int), v[:, 2].astype(int), v[:, 3]
        )

    def perturb(self, gen, scales, condition):
        affected = self.minute >= MINUTES[0]
        if condition == "drop":
            keep = ~affected
            keep[affected] = gen.random(affected.sum()) >= 0.5
            return Draws(
                self.row[keep], self.col[keep], self.minute[keep], self.value[keep]
            )
        if condition != "noise":
            raise ValueError("Unexpected perturbation")
        v = self.value.copy()
        v[affected] = np.maximum(
            0,
            v[affected]
            + gen.normal(size=affected.sum()) * 0.25 * scales[self.col[affected]],
        )
        return Draws(self.row, self.col, self.minute, v)

    def encode(self, static, stop):
        """Compute all assay summaries without a Python loop over stays."""
        n = len(static)
        flat = np.full((D * n, 10), np.nan)
        flat[:, 5] = 0
        valid = (self.minute >= 0) & (self.minute < stop)
        k = (self.row * D + self.col)[valid]
        value = self.value[valid]
        t = self.minute[valid]
        if len(k):
            if (
                not np.all(np.diff(k) >= 0)
                or not np.all((np.diff(k) != 0) | (np.diff(t) > 0))
                or not np.isfinite(value).all()
                or np.min(value) < 0
                or k.min() < 0
                or k.max() >= len(flat)
            ):
                raise ValueError("Time ordering or value error")
            ids, start, cnt = np.unique(k, return_index=True, return_counts=True)
            end = start + cnt - 1
            ordered = value[np.lexsort((value, k))]
            med = (ordered[(start + end) // 2] + ordered[(start + end + 1) // 2]) / 2
            flat[ids] = np.column_stack(
                [
                    value[start],
                    value[end],
                    med,
                    ordered[start],
                    ordered[end],
                    cnt,
                    value[end] - value[start],
                    t[end] - t[start],
                    stop - 1 - t[end],
                    np.where(cnt > 1, value[end] - value[end - 1], np.nan),
                ]
            )
        return np.column_stack((static, flat.reshape(n, 10 * D)))


@dataclass(frozen=True)
class Panel:
    x: np.ndarray
    y: np.ndarray

    @property
    def early(self):
        return level(self.x[:, 0])

    @property
    def mask(self):
        return np.isfinite(self.y) & np.isfinite(self.early)

    def subset(self, indices):
        return Panel(self.x[indices], self.y[indices])


def challenge(folder, group):
    """Fit data or unscreened C histories. No C follow-up is read in this step."""
    ids = records.identifiers(folder, group)
    where = {key: i for i, key in enumerate(ids)}
    static = np.full((len(ids), 2), np.nan)
    items = [None] * len(ids)
    for key, events in records.rows(folder, group, where):
        i = where[key]
        for j, name in enumerate(("Age", "Gender")):
            values = [v for t, v in events.get(name, ()) if t < MINUTES[0]]
            if values and (not j or values[0] in (0, 1)):
                static[i, j] = values[0]
        items[i] = pack(events, MINUTES[-1])
    traces = Draws.collect(items)
    x = np.stack([traces.encode(static, h) for h in MINUTES], axis=1)
    return ids, x, traces


def training(folder):
    a, x, _ = challenge(folder, "a")
    b, z, _ = challenge(folder, "b")
    if set(a) & set(b):
        raise ValueError("Training key overlap")
    p = Panel(x, records.outcomes(folder, "a", a)[:, COLS])
    q = Panel(z, records.outcomes(folder, "b", b)[:, COLS])
    return (
        p.subset(x[:, 0, 0] >= 18),
        *(
            q.subset((z[:, 0, 0] >= 18) & np.isin(b, sorted(keys)))
            for keys in records.b_split(b)
        ),
    )


def revisions(rows, stop):
    """Filter both clocks before resolving a tie or reading any value."""
    return eicu.labs(
        (
            r
            for r in rows
            if int(r["labresultoffset"]) < stop
            and int(r["labresultrevisedoffset"]) < stop
        ),
        later=False,
    )[0]


def external(folder):
    base = sorted(eicu.prefix(row) for row in eicu.rows(folder, "patient"))
    ids = np.asarray([k for k, _, _ in base])
    if len(ids) != 2520 or len(np.unique(ids)) != len(ids):
        raise ValueError("eICU key mismatch")
    static = np.array([(a, g) for _, a, g in base])
    x = []
    for h in MINUTES:
        data = revisions(eicu.rows(folder, "lab"), h)
        if not set(data).issubset(ids):
            raise ValueError("Unknown stay")
        draws = Draws.collect([pack(data.get(k, {}), h) for k in ids])
        x.append(draws.encode(static, h))
    return ids, np.stack(x, axis=1), draws


def populations(source, folder):
    return {"c": challenge(source, "c"), "eicu": external(folder)}


def evaluation(source, folder, populations):
    """Only after prediction. Categories in the source never enter any model."""
    ids, x, _ = populations["c"]
    use = x[:, 0, 0] >= 18
    c = Panel(x, records.outcomes(source, "c", ids)[:, COLS])
    keys, z, _ = populations["eicu"]
    selected, _, y, _ = eicu.targets(folder, keys)
    category = {
        int(r["patientunitstayid"]): r["ethnicity"].strip()
        for r in eicu.rows(folder, "patient")
    }
    labels = np.array([category[k] for k in keys])
    return {"c": (c, use, None), "eicu": (Panel(z, y[:, COLS]), selected, labels)}
