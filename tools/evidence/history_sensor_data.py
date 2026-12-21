"""Simultaneous processed glucose histories for a retrospective device audit.

CGMacros 1.0.0, Das et al., doi:10.13026/3z8q-x658. See the license,
interpolation warning and primary definition in HISTORY_SENSOR_PROTOCOL.md.
Only aggregate counters and scores may be exported.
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
    from . import rollout_data as d
else:
    import dual_cgm_data as source
    import rollout_data as d

D, L = source.DEVICES
HEADERS = ("Timestamp", D, L, "HR", "Meal Type", "Carbs", "Fat", "Protein")
N = d.HISTORY + d.STEPS
SLOTS = N * 5
REASONS = ("clock", "glucose", "last_pulse", "pulse_coverage", "eligible")


@dataclass(frozen=True)
class Sample:
    t: int
    values: tuple[float, float, float]
    food: tuple[str, ...] | None


@dataclass(frozen=True)
class Panel:
    people: np.ndarray
    logs: np.ndarray
    cgm: np.ndarray
    pulse: np.ndarray
    bend: np.ndarray

    def __post_init__(self):
        n = len(self.people)
        if (
            self.people.shape != (n,)
            or self.logs.shape != (n, N, 16)
            or self.cgm.shape != (n, N, 2)
            or self.pulse.shape != (n, d.HISTORY)
            or self.bend.shape != (n,)
            or self.bend.dtype != bool
        ):
            raise ValueError("Missing mate or invalid dimensions")
        if (
            not np.isfinite(self.logs).all()
            or not np.isfinite(self.cgm).all()
            or not np.isfinite(self.pulse[:, -1]).all()
            or (np.isfinite(self.pulse).sum(axis=1) < 18).any()
        ):
            raise ValueError("Incomplete history")

    def view(self, device):
        if device not in (0, 1):
            raise ValueError("Unexpected sensor")
        r = np.full((len(self.people), N, 2), np.nan)
        r[:, :, 0] = self.cgm[:, :, device]
        r[:, : d.HISTORY, 1] = self.pulse
        return d.Windows(self.people, self.logs, r)


def rows(handle):
    lines = csv.reader(io.TextIOWrapper(handle, encoding="utf-8-sig", newline=""))
    keys = [x.strip() for x in next(lines)]
    if any(keys.count(k) != 1 for k in HEADERS):
        raise ValueError("Expected distinct timestamp, sensors and meal columns")
    indices = tuple(keys.index(k) for k in HEADERS)
    out = []
    for row in lines:
        if not row:
            continue
        stamp, a, b, p, event, carb, fat, protein = (row[i] for i in indices)
        t = datetime.fromisoformat(stamp)
        if t.tzinfo is not None or t.microsecond:
            raise ValueError("Unexpected time units")
        values = tuple(map(source.number, (a, b, p)))
        out.append(
            Sample(
                int((t - d.EPOCH).total_seconds()),
                values,
                (stamp, carb, fat, protein) if event.strip() else None,
            )
        )
    return sorted(out, key=lambda r: r.t)


def one(rows, person, counts):
    if not rows:
        return []
    times = np.array([r.t for r in rows], dtype=np.int64)
    if (np.diff(times) < 0).any():
        raise ValueError("Samples out of order")
    signals = np.array([r.values for r in rows])
    minute = times // 60
    # First and last potential origin on the local, shifted half-hour grid.
    lo = (minute[0] + 120 + 29) // 30
    hi = (minute[-1] + 1 - 120) // 30
    if hi - lo > 2880:
        raise ValueError("Unexpected recording span")
    half_hours = np.arange(lo, hi + 1)
    start, stop = np.searchsorted(
        minute, [half_hours * 30 - 120, half_hours * 30 + 120]
    )
    counts["candidates"] += len(half_hours)
    out = []
    for h, i, j in zip(half_hours, start, stop, strict=True):
        if j - i != SLOTS or (np.diff(times[i:j]) != 60).any():
            counts["clock"] += 1
            continue
        g = signals[i:j, :2]
        if not ((g >= 40) & (g <= 400)).all():
            counts["glucose"] += 1
            continue
        rates = signals[i : i + 120, 2].reshape(d.HISTORY, 5)
        good = (rates >= 35) & (rates <= 220)
        keep = good.sum(axis=1) >= 3
        if not keep[-1]:
            counts["last_pulse"] += 1
            continue
        if keep.sum() < 18:
            counts["pulse_coverage"] += 1
            continue
        pulse = np.full(d.HISTORY, np.nan)
        pulse[keep] = np.nanmedian(np.where(good[keep], rates[keep], np.nan), axis=1)
        # Construct the calendar before looking at any subsequent food entries.
        meals = [s.food for s in rows[i : i + 120] if s.food is not None]
        log = d.logs(int(h * 6 - d.HISTORY), N, meals, [], Counter(), movement=False)
        log[d.HISTORY :, 2:] = 0
        cgm = np.median(g.reshape(N, 5, 2), axis=1)
        # Future-dependent subgroup only. Never a model input.
        curvature = np.abs(np.diff(g[120:150], axis=0, n=2))
        bend = bool((curvature > 1e-6).any(axis=0).all())
        counts["eligible"] += 1
        counts["slope_change"] += int(bend)
        out.append((person, log, cgm, pulse, bend))
    return out


def load(path):
    source.checked(path, source.SHA)
    counts = Counter(
        dict.fromkeys(("files", "candidates", *REASONS, "slope_change"), 0)
    )
    all_rows = []
    with ZipFile(path) as archive:
        files = sorted(f for f in archive.namelist() if source.PATH.fullmatch(f))
        if len(files) != 45 or len(set(files)) != 45:
            raise ValueError("Expected CGMacros 1.0.0")
        for index, name in enumerate(files):
            with archive.open(name) as f:
                data = rows(f)
            counts["files"] += 1
            all_rows.extend(one(data, index, counts))
    if (
        counts["candidates"] != sum(counts[k] for k in REASONS)
        or len(all_rows) != counts["eligible"]
    ):
        raise ArithmeticError("Unequal denominators")
    if not all_rows:
        raise ValueError("No paired histories")
    result = Panel(*map(np.stack, zip(*all_rows, strict=True)))
    counts["people"] = len(np.unique(result.people))
    counts["slope_people"] = len(np.unique(result.people[result.bend]))
    return result, dict(counts)
