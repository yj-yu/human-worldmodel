# SPDX-License-Identifier: MIT
"""Day-one features with explicit missingness and elapsed time. No future input."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import records as rec

DESCRIPTORS = (
    "first",
    "last",
    "median",
    "min",
    "max",
    "change",
    "count",
    "span",
    "lag",
    "recent",
    "delta",
    "sum",
)


@dataclass(frozen=True)
class History:
    static: np.ndarray
    series: np.ndarray

    def __len__(self):
        return len(self.static)

    def get(self, field, stat="last"):
        if field in rec.STATIC:
            return self.static[:, rec.STATIC.index(field)]
        return self.series[:, rec.SERIES.index(field), DESCRIPTORS.index(stat)]

    def labs(self, stat="last"):
        return self.series[:, : len(rec.LABS), DESCRIPTORS.index(stat)]

    def select(self, keep):
        return History(self.static[keep], self.series[keep])

    def matrix(self):
        # ICU types have no natural numerical ordering. Sum is used only
        # for urine, whose measurement frequency is a separate feature.
        unit = self.get("ICUType")
        measures = self.series[:, :, :-1].reshape(len(self), -1)
        return np.column_stack(
            (
                self.get("Age"),
                self.get("Gender"),
                self.get("Height"),
                *(unit == j for j in (1, 2, 3, 4)),
                measures,
                self.get("Urine", "sum"),
            )
        )


def encode(data):
    admission = np.full(len(rec.STATIC), np.nan)
    series = np.full((len(rec.SERIES), len(DESCRIPTORS)), np.nan)
    count = DESCRIPTORS.index("count")
    series[:, count] = 0
    for i, k in enumerate(rec.STATIC):
        if k in data and data[k][0][0] == 0:
            admission[i] = data[k][0][1]
    for i, k in enumerate(rec.SERIES):
        pairs = data.get(k)
        if not pairs:
            continue
        first, last = pairs[0], pairs[-1]
        if not 0 <= first[0] <= last[0] < rec.CUT:
            raise ValueError("Future value")
        vals = [v for _, v in pairs]
        recent = [v for t, v in pairs if t >= rec.CUT - 360]
        series[i] = (
            first[1],
            last[1],
            np.median(vals),
            min(vals),
            max(vals),
            last[1] - first[1],
            len(pairs),
            (last[0] - first[0]) / 60,
            (rec.CUT - last[0]) / 60,
            np.median(recent) if recent else np.nan,
            last[1] - vals[-2] if len(vals) > 1 else np.nan,
            sum(vals),
        )
    return admission, series


def observe(folder, split, ids):
    a = np.empty((len(ids), len(rec.STATIC)))
    b = np.empty((len(ids), len(rec.SERIES), len(DESCRIPTORS)))
    where = {v: i for i, v in enumerate(ids)}
    n = 0
    for ident, data in rec.rows(folder, split, where):
        n += 1
        a[where[ident]], b[where[ident]] = encode(data)
    if n != len(ids):
        raise ValueError("Stay mismatch")
    return History(a, b)
