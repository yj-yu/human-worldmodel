"""Build the rolling comparison, retaining only transient arrays in memory."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from itertools import pairwise

import numpy as np

if __package__:
    from . import meal_day_model as day
    from . import meal_hour_data as clock
    from . import meal_next_model as m
else:
    import meal_day_model as day
    import meal_hour_data as clock
    import meal_next_model as m


@dataclass(frozen=True)
class Meals:
    ids: np.ndarray
    past: m.History
    levels: np.ndarray
    early: np.ndarray

    def __post_init__(self):
        n = len(self.ids)
        if (
            self.levels.shape != (n, 7)
            or self.early.shape != (n, 6)
            or self.past.count.shape != (n,)
        ):
            raise ValueError("Need aligned day and checkpoint rows")
        if (
            not m.usable_levels(self.levels).all()
            or not (self.matched | np.isnan(self.early).all(axis=1)).all()
        ):
            raise ValueError("Need complete windows")

    def take(self, index):
        return Meals(
            self.ids[index],
            self.past.take(index),
            self.levels[index],
            self.early[index],
        )

    @property
    def previous(self):
        return np.lib.stride_tricks.sliding_window_view(self.levels[:, :6], 3, axis=-1)

    @property
    def truth(self):
        return self.levels[:, 3:]

    @property
    def matched(self):
        return m.usable_levels(self.early).all(axis=1)

    @property
    def delayed(self):
        return np.lib.stride_tricks.sliding_window_view(
            self.early[self.matched], 3, axis=-1
        )


def profile(points):
    reference = day.history(points)
    if reference is None:
        return None
    base, center, _ = reference
    t, y = np.asarray(points, dtype=float).T
    if not m.usable_levels(y).all():
        return "history_range"
    edges = np.searchsorted(t, np.arange(-1440, -14, 15), side="left")
    bins = np.array(
        [np.median(y[i:j]) if j > i else np.nan for i, j in pairwise(edges)]
    )
    if not np.nanmedian(bins) == center:
        raise ValueError("Different prior-day reference")
    if np.isfinite(m.windows(bins)).all(axis=-1).sum() < m.SPEC["windows"]:
        return "short_runs"
    return base, bins


def readings(signal, base, delay=0):
    if delay not in (0, 5):
        raise ValueError("Expected nominal clock or a five-minute shift")
    t, y = signal.T
    end = np.arange(30, 120 if delay else 121, 15) - delay
    if np.any(np.diff(t) <= 0) or not np.isfinite(signal).all():
        raise ValueError("Expected ordered CGM readings")
    idx = np.searchsorted(t, end, side="right") - 1
    if np.any(idx < 0) or np.any(t[idx] <= end - 5):
        return None
    current = base + y[idx]
    return current if m.usable_levels(current).all() else None


def select(episodes, profiles, flow, expected):
    counts = Counter(flow)
    rows = []
    for event, history in zip(episodes, profiles, strict=True):
        prefix = clock.prefix(event.signal)
        if prefix is None:
            counts["no_prefix"] += 1
            continue
        counts["prefix"] += 1
        if history is None:
            counts["insufficient_day"] += 1
            continue
        counts["with_history"] += 1
        if isinstance(history, str):
            counts[history] += 1
            continue
        base, bins = history
        values = readings(event.signal, base)
        if values is None or not m.usable_levels(prefix + base).all():
            counts["incomplete_grid"] += 1
            continue
        earlier = readings(event.signal, base, delay=5)
        if earlier is None:
            earlier = np.full(6, np.nan)
        else:
            counts["matched_shift"] += 1
        rows.append((event.person, bins, values, earlier))
    if (len(episodes), counts["prefix"], counts["with_history"]) != expected:
        raise ValueError("Previous meal eligibility changed")
    counts["complete"] = len(rows)
    if (
        sum(
            counts[k]
            for k in ("history_range", "short_runs", "incomplete_grid", "complete")
        )
        != counts["with_history"]
    ):
        raise ValueError("Unaccounted eligible meals")
    ids, bins, levels, early = map(np.asarray, zip(*rows, strict=True))
    return Meals(ids, m.summarize(bins), levels, early), dict(counts)


def brno(directory, download=False):
    source = clock.source
    profiles = []
    episodes, flow, scale = source.brno(
        source.release(directory, download),
        on_history=lambda p: profiles.append(profile(p)),
    )
    if scale != source.TO_MG_DL:
        raise ValueError("Unexpected conversion")
    return select(episodes, profiles, {**flow, "unit_factor": scale}, (652, 642, 597))
