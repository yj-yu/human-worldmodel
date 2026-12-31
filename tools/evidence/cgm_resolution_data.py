"""Preserve the original meal selection, then resolve a paired five-minute grid."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass

import numpy as np

if __package__:
    from . import cgm_resolution_model as m
    from . import meal_next_data as old
    from . import meal_next_transfer as transfer
else:
    import cgm_resolution_model as m
    import meal_next_data as old
    import meal_next_transfer as transfer


@dataclass(frozen=True)
class Panel:
    who: np.ndarray
    unit: np.ndarray
    at: np.ndarray
    tight: np.ndarray
    x: m.Inputs
    target: np.ndarray

    def __post_init__(self):
        n = len(self.who)
        if (
            not n
            or self.tight.dtype != bool
            or len(self.x.day) != n
            or not m.levels_ok(self.target).all()
        ):
            raise ValueError("Incomplete comparisons")
        if any(
            v.shape != (n,)
            for v in (self.who, self.unit, self.at, self.tight, self.target)
        ):
            raise ValueError("Inconsistent grid")

    def take(self, ix):
        return Panel(
            self.who[ix],
            self.unit[ix],
            self.at[ix],
            self.tight[ix],
            self.x.take(ix),
            self.target[ix],
        )


def latest(t, y, edges, left_closed):
    """Return last glucose, source time and multiplicity for each five-minute bin."""
    side = "left" if left_closed else "right"
    if (
        t.shape != y.shape
        or not len(t)
        or not np.all(np.diff(t) > 0)
        or not np.isfinite(t).all()
    ):
        raise ValueError("Use ordered, deduplicated observations")
    lo = np.searchsorted(t, edges - 5, side=side)
    hi = np.searchsorted(t, edges, side=side)
    idx = np.maximum(hi - 1, 0)
    ok = (hi > lo) & m.levels_ok(y[idx])
    return np.where(ok, y[idx], np.nan), np.where(ok, t[idx], np.nan), hi - lo


def issue(t, y, origins):
    """Actual labels stay separate from the seven readings available at issue."""
    grid = origins[:, None] + np.array([-30, -25, -20, -15, -10, -5, 0, 15])
    z, times, n = latest(t, y, grid, False)
    dt = times[:, -1] - times[:, -2]
    tight = (n == 1).all(1) & (dt >= 14 - 1e-8) & (dt <= 16 + 1e-8)
    return z[:, :7], z[:, 7], tight


def breakfast(episodes, days, flow, counts, expected):
    profiles = [old.profile(d) for d in days]
    base, base_flow = old.select(episodes, profiles, flow, counts)
    if (len(base.ids), len(np.unique(base.ids))) != expected:
        raise ValueError("Original eligibility changed")
    origins = np.array(m.ISSUES)
    seen = 0
    found = Counter()
    rows = []
    earlier = []
    for event, source, profile in zip(episodes, days, profiles, strict=True):
        first = old.clock.prefix(event.signal)
        if first is None or not isinstance(profile, tuple):
            continue
        start, bins = profile
        levels = old.readings(event.signal, start)
        if levels is None or not m.levels_ok(first + start).all():
            continue
        number = seen
        seen += 1
        if event.person != base.ids[number] or not np.array_equal(
            levels, base.levels[number]
        ):
            raise ValueError("Original meals differ")
        t, v = np.asarray(source).T
        fine, _, _ = latest(t, v, np.arange(-1435, -14, 5), True)
        d = np.r_[bins, fine]
        fill = m.counts(d[None])[0]
        if fill[2] < m.MIN_SLOTS:
            found["missing_five"] += 1
            continue
        if fill[3] < m.MIN_WINDOWS:
            found["too_few_windows"] += 1
            continue
        t, change = event.signal.T
        x, y, tight = issue(t, start + change, origins)
        keep = np.isfinite(x).all(1) & np.isfinite(y)
        matched = np.isin(origins, m.prior.ISSUES)
        if not np.array_equal(
            x[matched][:, ::3], base.previous[number]
        ) or not np.array_equal(y[matched], base.truth[number]):
            raise ValueError("Mismatched 15-minute readings")
        found["missing_issue"] += int((~keep).sum())
        if not keep.any():
            found["no_issues"] += 1
            continue
        found["complete_meals"] += int(keep.all())
        for k in np.flatnonzero(keep):
            rows.append((number, len(earlier), origins[k], tight[k], x[k], y[k]))
        earlier.append(d)
    if not rows or seen != len(base.ids):
        raise ValueError("No matched meals or changed selection")
    unit, day, at, strict, features, truth = map(np.asarray, zip(*rows, strict=True))
    _, ix = np.unique(base.ids, return_inverse=True)
    panel = Panel(
        ix[unit], unit, at, strict, m.Inputs(np.array(earlier), day, features), truth
    )
    found.update(
        base_meals=len(base.ids),
        base_people=expected[1],
        eligible=len(earlier),
        issues=len(at),
        people=len(np.unique(panel.who)),
        tight_issues=int(strict.sum()),
    )
    if seen != sum(
        found[k] for k in ("missing_five", "too_few_windows", "no_issues", "eligible")
    ) or len(at) + found["missing_issue"] != (found["no_issues"] + len(earlier)) * len(
        m.ISSUES
    ):
        raise ValueError("Unaccounted meal exclusions")
    return base, panel, {"coarse": base_flow, "fine": dict(found)}


def brno(directory, download=False):
    source = old.clock.source
    days = []
    episodes, flow, scale = source.brno(
        source.release(directory, download), on_history=days.append
    )
    if scale != source.TO_MG_DL:
        raise ValueError("Wrong units")
    return breakfast(
        episodes, days, {**flow, "unit_factor": scale}, (652, 642, 597), (578, 58)
    )


def duke(directory, download=False):
    records = transfer.records
    if download:
        records.study.duke.release(directory, True)
    flow = Counter()
    days = []
    cases = list(records.duke(directory, flow, on_history=days.append))
    return breakfast(cases, days, dict(flow), (150, 150, 131), (131, 14))
