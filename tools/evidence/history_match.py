"""Replace only the earlier glucose path while fixing the current sample.

Match within each anonymous recording. Query row indices, earlier row
indices and translated readings exist only in memory. See HISTORY_PROTOCOL.md.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import history_train as experiment
else:
    import history_train as experiment

d = experiment.d
BEFORE = d.HISTORY
DAY = 288
DISTANCE = DAY // 8  # 180 minutes in five-minute bins
SEPARATION = d.HISTORY + d.STEPS


def previous(group, *, exact=False):
    """One deterministic earlier eligible path per complete query if available.

    Anchors and matching costs use no outcome. Eligibility still requires
    known endpoints by design, as for every original analysis window.
    """
    w = group.w
    donors = np.full(len(w.people), -1, dtype=int)
    glucose = w.readings[:, :BEFORE, 0].astype(float)
    glucose_ok = np.isfinite(glucose).all(axis=1)
    last = w.readings[:, BEFORE - 1, :].astype(float)
    if not np.isfinite(last).all():
        raise ValueError("No final pair")
    low = glucose.min(axis=1)
    high = glucose.max(axis=1)
    for file in np.unique(group.recording):
        ids = np.flatnonzero((group.recording == file) & glucose_ok)
        t = group.step[ids]
        for n, i in enumerate(ids):
            stop = np.searchsorted(t, t[n] - SEPARATION, side="right")
            if stop == 0:
                continue
            j = ids[:stop]
            dt = (t[n] - t[:stop]) % DAY
            time = np.minimum(dt, DAY - dt)
            delta = last[i, 0] - last[j, 0]
            g = np.abs(delta)
            p = np.abs(last[i, 1] - last[j, 1])
            good = (
                (g <= (0 if exact else 2))
                & (p <= 10)
                & (time <= DISTANCE)
                & (low[j] + delta >= 40)
                & (high[j] + delta <= 400)
            )
            if not good.any():
                continue
            cost = g / 2 + p / 10 + time / DISTANCE
            # Reverse the chronological tie order, then take the first minimum.
            cost = np.where(good, cost, np.inf)
            donors[i] = j[-1 - np.argmin(cost[::-1])]
    return donors


def matched_inputs(w, donors):
    if (
        donors.shape != w.people.shape
        or donors.dtype.kind != "i"
        or (donors >= len(w.people)).any()
        or (donors < -1).any()
    ):
        raise ValueError("Unknown match")
    query = np.flatnonzero(donors >= 0)
    other = donors[query]
    if (w.people[other] != w.people[query]).any() or (other >= query).any():
        raise ValueError("Match chronology")
    real = w.subset(query)
    values = real.readings[:, :BEFORE, 0]
    last = values[:, -1]
    past = w.readings[other, :BEFORE, 0].astype(float)
    translated = past + (last - past[:, -1])[:, None]
    translated[:, -1] = last
    if not (
        np.isfinite(values).all()
        and np.isfinite(translated).all()
        and (translated >= 40).all()
        and (translated <= 400).all()
    ):
        raise ValueError("Out of support")

    def copy(g):
        v = real.readings.copy()
        v[:, :BEFORE, 0] = g
        return d.Windows(real.people, real.logs, v)

    groups = {
        "actual": real,
        "exchanged": copy(translated),
        "flat": copy(last[:, None]),
    }
    x0 = values[:, -1] - values[:, -7]
    x1 = past[:, -1] - past[:, -7]
    opposite = ((x0 >= 10) & (x1 <= -10)) | ((x0 <= -10) & (x1 >= 10))
    return query, groups, opposite


def verify(group, ids, exact=False):
    """An independent scalar implementation with minute-of-day from sin/cos."""
    w = group.w
    g = w.readings[:, :BEFORE, 0].astype(float)
    complete = np.isfinite(g).all(axis=1)
    last = w.readings[:, BEFORE - 1, :].astype(float)
    phase = w.logs[:, BEFORE, :2]
    minute = (
        np.rint(np.arctan2(phase[:, 0], phase[:, 1]) * 1440 / (2 * np.pi)).astype(int)
        % 1440
    )
    by_file = {}
    for i, recording in enumerate(group.recording):
        if not complete[i]:
            if ids[i] != -1:
                raise AssertionError("Incomplete path used")
            continue
        candidates = by_file.setdefault(recording, [])
        level, pulse = last[i]
        chosen = -1
        best = np.inf
        # Visit from most to least recent. Only a strict improvement can
        # displace the more recent measurement. Ignore tail observations.
        for j in reversed(candidates):
            if group.step[i] - group.step[j] < 48:
                continue
            gap = abs(minute[i] - minute[j])
            gap = min(gap, 1440 - gap)
            if gap > 180:
                continue
            delta = level - last[j, 0]
            dist = abs(delta)
            if dist > (0 if exact else 2):
                continue
            bpm = abs(pulse - last[j, 1])
            if bpm > 10:
                continue
            translated = g[j] + delta
            if translated.max() > 400 or translated.min() < 40:
                continue
            cost = dist / 2 + bpm / 10 + gap / 180
            if cost < best:
                chosen = j
                best = cost
        if ids[i] != chosen:
            raise AssertionError("Independent match differs")
        candidates.append(i)
