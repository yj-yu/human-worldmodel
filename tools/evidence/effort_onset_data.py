"""Five-second measurement sequences for EFFORT_ONSET_PLAN.md.

Only the cohort builder reads the protocol track. The feature extractor
receives the two devices stripped of labels, with an explicit time bound.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, fields

import numpy as np

if __package__:
    from . import rolling_effort_data as grid
else:
    import rolling_effort_data as grid

PLAN = "df2f4c41dacd984f003035172ce3a2f4e7f252c2"
MODES = ("now", "later")
STEPS = {"now": 9, "later": 12}
DURATION = 5
BASE = 6
COUNTS = ("sideLoss", "siteLoss", "sideClips", "siteClips", "oneSide", "noSide")


@dataclass(frozen=True)
class Samples:
    person: np.ndarray
    event: np.ndarray
    delay: np.ndarray
    ratios: np.ndarray
    series: np.ndarray
    index: np.ndarray

    def __len__(self):
        return len(self.person)

    def __post_init__(self):
        n = len(self)
        if (
            self.person.dtype.kind not in "iu"
            or self.person.shape != (n,)
            or ((self.person < 0) | (self.person >= 10)).any()
        ):
            raise ValueError("Unknown owner")
        if (
            self.index.shape != (n, 5)
            or self.index.dtype.kind not in "iu"
            or not np.array_equal(self.person, self.index[:, 0])
        ):
            raise ValueError("Bad replay keys")
        if (
            self.event.shape != (n,)
            or self.event.dtype.kind != "b"
            or self.delay.shape != (n,)
        ):
            raise ValueError("Event labels")
        if (
            not np.array_equal(self.event, self.delay > 0)
            or not np.isfinite(self.delay).all()
            or (self.delay < 0).any()
            or (self.delay > 15).any()
        ):
            raise ValueError("Unexpected latency")
        for v, shape in [(self.ratios, (n, 12)), (self.series, (n, 12, 12))]:
            if v.shape != shape or not np.isfinite(v).all() or (abs(v) > 3).any():
                raise ValueError("Expected finite log ratios clipped to ±3")

    def select(self, mask):
        return Samples(*(getattr(self, k.name)[mask] for k in fields(self)))


def amplitude(emg, acc, start):
    """Summarize one [start, start+5) slice, retaining each side."""
    end = start + DURATION
    v = grid.sensors.envelope_mean(emg.window(start, end)[1], DURATION)
    a = grid.sensors.acceleration_rms(acc.window(start, end)[1], DURATION)
    return np.concatenate((v.ravel(), a))


def normalize(raw):
    """First 30 s geometric reference per channel in every rolling window."""
    if raw.ndim != 2 or raw.shape[1] != 20 or len(raw) not in STEPS.values():
        raise ValueError("Expected nine or twelve bins of twenty channels")
    ok = np.isfinite(raw) & (raw > 0)
    level = np.log2(np.where(ok, raw, 1.0))
    count = ok[:BASE].sum(axis=0)
    ref = level[:BASE].sum(axis=0) / np.maximum(1, count)
    ok &= count >= 4
    delta = np.where(ok, level - ref, 0.0)
    large = abs(delta) > 3
    z = np.clip(delta, -3, 3)
    sides = ok[:, :8].astype(int) + ok[:, 8:16]
    combined = (z[:, :8] + z[:, 8:16]) / np.maximum(1, sides)
    loss = ~ok
    # Count availability only over the bins visible by each deadline.
    checks = np.column_stack(
        [
            loss[:, :16].sum(axis=1),
            loss[:, 16:].sum(axis=1),
            large[:, :16].sum(axis=1),
            large[:, 16:].sum(axis=1),
            (sides == 1).sum(axis=1),
            (sides == 0).sum(axis=1),
        ]
    )
    return np.column_stack((combined, z[:, 16:])), checks


def sequence(emg, acc, at, mode, *, cache=None):
    """Read no measurements at or past the specified decision time.

    A cache, if used, belongs to this session and clock only.
    """
    if mode not in MODES or not np.isfinite(at):
        raise ValueError("Unknown deadline")
    values = []
    for j in range(STEPS[mode]):
        start = at + DURATION * (j - BASE)
        v = None if cache is None else cache.get(start)
        if v is None:
            v = amplitude(emg, acc, start)
            if cache is not None:
                cache[start] = v
        values.append(v)
    return normalize(np.asarray(values))


def add_session(rows, audit, raw, breath, envelope, owner, session, task, shift):
    """Delegate eligibility, reference labels and old inputs to study 66."""
    index = []
    delays = []
    legacy = list(
        grid.session_windows(
            raw,
            breath,
            envelope,
            owner,
            session,
            task,
            shift,
            Counter(),
            np.zeros((2, 5), dtype=int),
            delays,
            index,
        )
    )
    if not legacy:
        return
    imu, _, emg = grid.streams(raw, breath, envelope)
    starts = grid.origins(imu.t[0], imu.t[-1] + 1 / grid.d.FREQ, owner, session, shift)
    cache = {}
    offset = 0
    for parts, key in zip(legacy, index, strict=True):
        _, _, stratum, _, _, ratios, _ = parts
        event = stratum == 0
        delay = delays[offset] if event else 0.0
        offset += int(event)
        z, checks = sequence(emg, imu, starts[key[2]], "later", cache=cache)
        for mode, counts in audit.items():
            counts += checks[: STEPS[mode]].sum(axis=0)
        rows.append((owner, event, delay, ratios, z, key))
    if offset != len(delays):
        raise ValueError("More than one code change in a scoring interval")


def collect(folder):
    shifts = (0.0, 7.5)
    rows = [[] for _ in shifts]
    audits = [{m: np.zeros(len(COUNTS), dtype=int) for m in MODES} for _ in shifts]
    for owner in range(10):
        with grid.d.raw.open_cache(folder, owner + 1) as cache:
            keys = sorted(k for k in cache.files if k.endswith("_breath"))
            for j, key in enumerate(keys):
                tag = key.removesuffix("_breath")
                task = grid.d.GROUPS.index(tag.rstrip("0123456789"))
                devices = (cache[tag + "_motion"], cache[key], cache[tag + "_envelope"])
                for i, shift in enumerate(shifts):
                    add_session(rows[i], audits[i], *devices, owner, j, task, shift)
    output = []
    for records, a in zip(rows, audits, strict=True):
        samples = Samples(*(np.asarray(v) for v in zip(*records, strict=True)))
        counts = {k: dict(zip(COUNTS, q.tolist(), strict=True)) for k, q in a.items()}
        output.append((samples, counts))
    return output
