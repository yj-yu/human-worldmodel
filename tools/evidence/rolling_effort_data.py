"""Label-free feature windows on a fixed clock. Raw data remains local.

The activity track is available only to the cohort and scoring code.
The feature functions take times and samples separately.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, fields

import numpy as np

if __package__:
    from . import early_data as sensors
    from . import effort_data as d
else:
    import early_data as sensors
    import effort_data as d

PLAN = "75c44c412e6e70da9f96b0b21de3b05b07c26840"
STRATA = ("recent", "later", "history", "steady")
WIDTH = 15
HISTORY = 120
TARGET = 60
END = 120
ZERO = 1e-7


@dataclass(frozen=True)
class Signal:
    t: np.ndarray
    values: np.ndarray

    def __post_init__(self):
        if (
            self.t.ndim != 1
            or self.values.ndim != 2
            or self.values.shape[1] != len(self.t)
            or not len(self.t)
            or not np.isfinite(self.t).all()
            or (np.diff(self.t) <= 0).any()
        ):
            raise ValueError(
                "Expected finite, strictly increasing times and matching channels"
            )

    def window(self, start, end):
        if not (np.isfinite([start, end]).all() and start < end):
            raise ValueError("Invalid interval")
        i, j = np.searchsorted(self.t, [start, end], side="left")
        return self.t[i:j], self.values[:, i:j]


@dataclass(frozen=True)
class Samples:
    person: np.ndarray
    task: np.ndarray
    stratum: np.ndarray
    history: np.ndarray
    target: np.ndarray
    current: np.ndarray
    placebo: np.ndarray

    def __len__(self):
        return len(self.person)

    def __post_init__(self):
        n = len(self)
        for v, lim in [
            (self.person, 10),
            (self.task, len(d.GROUPS)),
            (self.stratum, len(STRATA)),
        ]:
            if (
                v.shape != (n,)
                or v.dtype.kind not in "iu"
                or ((v < 0) | (v >= lim)).any()
            ):
                raise ValueError("Unknown grouping")
        for x, m in [(self.history, 4), (self.target, 2)]:
            if x.shape != (n, m, 5) or not d.positive(x):
                raise ValueError("Missing breath bin")
        for f in [self.current, self.placebo]:
            if f.shape != (n, 12) or not np.isfinite(f).all() or (np.abs(f) > 3).any():
                raise ValueError("Missing bounded device ratio")

    def select(self, mask):
        return Samples(*(getattr(self, f.name)[mask] for f in fields(self)))

    @property
    def event(self):
        return self.stratum == 0


def origins(first, stop, person, session, shift):
    if shift not in (0.0, 7.5) or not np.isfinite([first, stop]).all() or first >= stop:
        raise ValueError("Invalid clock or offset")
    offset = ((7 * person + 4 * session) % WIDTH + 0.5 + shift) % WIDTH
    n = int(np.floor((stop - first - HISTORY - END - offset + ZERO) / WIDTH)) + 1
    return first + HISTORY + offset + WIDTH * np.arange(max(0, n))


def bins(gas, start, count):
    if gas.values.shape[0] != 5 or count not in (2, 4):
        raise ValueError("Expected five simultaneous breath channels")
    rows = []
    for k in range(count):
        times, x = gas.window(start + 30 * k, start + 30 * (k + 1))
        ok = (np.isfinite(x) & (x > 0)).all(axis=0)
        t = times[ok]
        if len(t) < 3 or t[-1] - t[0] < 12:
            return None
        rows.append(x[:, ok].mean(axis=1))
    return np.asarray(rows) * [60.0, 60.0, 1.0, 1.0, 1.0]


def devices(emg, imu, at):
    """Restrict available evidence before any reductions. The timing control overlaps the main baseline."""

    def summarize(a, b):
        return (
            sensors.envelope_mean(emg.window(at + a, at + b)[1], b - a),
            sensors.acceleration_rms(imu.window(at + a, at + b)[1], b - a),
        )

    def compare(old, new):
        v, sides, clipped = sensors.legs(old[0], new[0])
        u, ok, large = sensors.delta(old[1], new[1])
        return np.r_[v, u], np.r_[
            (sides == 0).sum(),
            (sides == 1).sum(),
            clipped.sum(),
            (~ok).sum(),
            large.sum(),
        ]

    return (
        compare(summarize(-60, 0), summarize(0, 15)),
        compare(summarize(-60, -15), summarize(-15, 0)),
    )


def label(event_times, at):
    """One label per window. A future change takes priority over history."""
    i, j, k = np.searchsorted(event_times, [at, at + WIDTH, at + END])
    if j > i:
        return 0, event_times[i:j]
    if k > j:
        return 1, event_times[i:j]
    return (2 if i and event_times[i - 1] > at - HISTORY else 3), event_times[i:j]


def streams(raw, breath, envelope):
    if any(
        x.ndim != 2 or x.shape[0] != k
        for x, k in ((raw, 14), (breath, 9), (envelope, 18))
    ):
        raise ValueError("Unexpected number of channels")
    return (
        Signal(raw[0], raw[2:]),
        Signal(breath[0], breath[[2, 3, 6, 5, 8]]),
        Signal(envelope[0], envelope[2:]),
    )


def session_windows(
    raw,
    breath,
    envelope,
    owner,
    session,
    mode,
    grid,
    log,
    availability,
    latencies,
    index=None,
):
    imu, gas, emg = streams(raw, breath, envelope)
    t = imu.t
    switch = d.changes(raw[1])[1:-1]
    times = t[switch]
    supported = np.isin(raw[1], d.CODES)
    invalid = np.r_[0, (~supported).cumsum()]
    gaps = np.r_[0, (~np.isclose(np.diff(t) * d.FREQ, 1, rtol=0.001)).cumsum()]
    wide = supported[switch] & supported[switch - 1]
    log["withinActive"] += int(wide.sum())
    log["sessions"] += 1
    for tick, at in enumerate(origins(t[0], t[-1] + 1 / d.FREQ, owner, session, grid)):
        log["candidates"] += 1
        i, j = np.searchsorted(t, [at - HISTORY, at + END])
        # A regular device runs close to 128 Hz. Its measured period can
        # differ slightly from the nominal one, accumulating 1–2 samples.
        # Check actual temporal coverage and every period, including gaps
        # at either edge, rather than substituting a nominal sample count.
        max_step = 1.00101 / d.FREQ
        if (
            j <= i
            or t[i] - (at - HISTORY) > max_step
            or at + END - t[j - 1] > max_step
            or gaps[j - 1] != gaps[i]
        ):
            log["clock"] += 1
            continue
        if invalid[j] != invalid[i]:
            log["outside"] += 1
            continue
        x = bins(gas, at - HISTORY, 4)
        if x is None:
            log["missingHistory"] += 1
            continue
        y = bins(gas, at + TARGET, 2)
        if y is None:
            log["missingOutcome"] += 1
            continue
        (current, c), (placebo, ctrl) = devices(emg, imu, at)
        group, changes = label(times, at)
        latencies.extend(at + WIDTH - changes)
        availability[0] += c
        availability[1] += ctrl
        log["eligible"] += 1
        if index is not None:
            # A separate, private index for grouping playback after scoring.
            i, j = np.searchsorted(t, [at, at + WIDTH])
            index.append((owner, session, tick, int(raw[1, i - 1]), int(raw[1, j - 1])))
        yield owner, mode, group, x, y, current, placebo


def collect(folder, *, index=None):
    """Read each compressed cache once for the two deterministic grids."""
    grids = (0.0, 7.5)
    stats = [
        "candidates",
        "clock",
        "outside",
        "missingHistory",
        "missingOutcome",
        "eligible",
        "withinActive",
        "sessions",
    ]
    rows = [[] for _ in grids]
    totals = [Counter(dict.fromkeys(stats, 0)) for _ in grids]
    audit = [np.zeros((2, 5), dtype=np.int64) for _ in grids]
    latencies = [[] for _ in grids]
    for owner in range(10):
        with d.raw.open_cache(folder, owner + 1) as cache:
            keys = sorted(k for k in cache.files if k.endswith("_breath"))
            for j, key in enumerate(keys):
                tag = key.removesuffix("_breath")
                task = d.GROUPS.index(tag.rstrip("0123456789"))
                streams_in = (
                    cache[tag + "_motion"],
                    cache[key],
                    cache[tag + "_envelope"],
                )
                for i, phase in enumerate(grids):
                    rows[i].extend(
                        session_windows(
                            *streams_in,
                            owner,
                            j,
                            task,
                            phase,
                            totals[i],
                            audit[i],
                            latencies[i],
                            index if i == 0 else None,
                        )
                    )
    samples = []
    for i, grid in enumerate(grids):
        group = Samples(*(np.asarray(v) for v in zip(*rows[i], strict=True)))
        r = dict(totals[i])
        r["gridShift"] = grid
        r["events"] = int(group.event.sum())
        r["transitions"] = len(latencies[i])
        r["delayQuartiles"] = np.percentile(latencies[i], [25, 50, 75]).tolist()
        names = ["bothMissing", "oneSided", "legClips", "sitesMissing", "motionClips"]
        for k, z in zip(("current", "placebo"), audit[i], strict=True):
            r[k] = dict(zip(names, z.tolist(), strict=True))
        if (
            r["eligible"] != len(group)
            or sum(r[k] for k in stats[1:6]) != r["candidates"]
        ):
            raise ValueError("Unaccounted windows")
        samples.append((group, r))
    return samples
