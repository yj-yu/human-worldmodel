"""Time-bounded sensor summaries for EMG_EARLY_PLAN.md.

The outcome-free functions here operate only on synchronized voltage
envelopes and accelerometers. Original readings stay outside the tree.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import effort_data as d
else:
    import effort_data as d

PLAN = "13d545e07c9f21929710a5cc15de92ae9ca1b522"
MUSCLES = d.raw.MUSCLE
SITES = d.raw.SITES
SPANS = (5, 15, 30)
RATE = 50
MINIMUM = 0.95


def select(data, start, end, code):
    if not np.isfinite([start, end]).all() or start >= end or code not in d.CODES:
        raise ValueError("Invalid sensor window")
    i, j = np.searchsorted(data[0], [start, end], side="left")
    block = data[:, i:j]
    return block[2:, block[1] == code]


def voltages(data, start, end, code):
    """One positive mean per muscle and side. NaN denotes unavailable."""
    if data.ndim != 2 or data.shape[0] != 18:
        raise ValueError("Expected sixteen envelopes")
    return envelope_mean(select(data, start, end, code), end - start)


def envelope_mean(samples, seconds):
    """Per-side envelope summary of an already cropped, label-free window."""
    if (
        samples.ndim != 2
        or samples.shape[0] != 16
        or not (np.isfinite(seconds) and seconds > 0)
    ):
        raise ValueError("Invalid envelope window")
    result = np.full(16, np.nan)
    for j, x in enumerate(samples):
        good = x[np.isfinite(x) & (x >= 0)]
        if len(good) >= MINIMUM * RATE * seconds and len(good) and np.ptp(good) > 0:
            mu = good.mean()
            if np.isfinite(mu) and mu > 0:
                result[j] = mu
    return result.reshape(2, 8)


def movement(data, start, end, code):
    """RMS length after removing the mean vector for each site."""
    if data.ndim != 2 or data.shape[0] != 14:
        raise ValueError("Expected four three-axis accelerometers")
    return acceleration_rms(select(data, start, end, code), end - start)


def acceleration_rms(block, seconds):
    """Dynamic acceleration from a timestamp-bounded measurement matrix."""
    if (
        block.ndim != 2
        or block.shape[0] != 3 * len(SITES)
        or not (np.isfinite(seconds) and seconds > 0)
    ):
        raise ValueError("Invalid acceleration window")
    result = np.full(len(SITES), np.nan)
    for j, x in enumerate(np.split(block, len(SITES), axis=0)):
        good = x[:, np.isfinite(x).all(axis=0)]
        if good.shape[1] < MINIMUM * d.FREQ * seconds or not good.size:
            continue
        if np.ptp(good, axis=1).max() == 0:
            continue
        y = good - good.mean(axis=1, keepdims=True)
        rms = np.sqrt(np.sum(y * y, axis=0).mean())
        if np.isfinite(rms) and rms > 0:
            result[j] = rms
    return result


def delta(prior, current):
    """Clip per side before combining. A missing partner gets no weight."""
    if prior.shape != current.shape:
        raise ValueError("Sensor shapes")
    keep = np.isfinite(prior) & (prior > 0) & np.isfinite(current) & (current > 0)
    change = np.zeros_like(current, dtype=float)
    change[keep] = np.log2(current[keep]) - np.log2(prior[keep])
    return np.clip(change, -3, 3), keep, np.abs(change) > 3


def legs(old, new):
    if old.shape != (2, 8):
        raise ValueError("Expected both sides of all muscles")
    x, valid, clipped = delta(old, new)
    sides = valid.sum(axis=0)
    return x.sum(axis=0) / np.maximum(1, sides), sides, clipped.sum(axis=0)


def extract(emg, acc, t, before, after, span=15):
    if span not in SPANS:
        raise ValueError("Unsupported sensor duration")
    v = voltages(emg, t - 60, t, before)
    w = voltages(emg, t, t + span, after)
    change, sides, saturated = legs(v, w)
    a = movement(acc, t - 60, t, before)
    b = movement(acc, t, t + span, after)
    motion, present, clipped = delta(a, b)
    return {
        "emg": change,
        "motion": motion,
        "sides": sides,
        "emgClipped": saturated,
        "sites": present,
        "motionClipped": clipped,
    }


def features(emg, acc, t, before, after):
    row = extract(emg, acc, t, before, after)
    row["placebo"], row["placeboSides"], row["placeboClipped"] = legs(
        voltages(emg, t - 60, t - 15, before), voltages(emg, t - 15, t, before)
    )
    prior = voltages(emg, t - 60, t, before)
    for span in (5, 30):
        name = f"emg{span}"
        row[name], row[name + "Sides"], row[name + "Clipped"] = legs(
            prior, voltages(emg, t, t + span, after)
        )
    return row


def alignment(acc, emg):
    for signal in (acc, emg):
        if not np.isfinite(signal[0]).all() or (np.diff(signal[0]) <= 0).any():
            raise ValueError("Unordered clock")
    joints, events = (d.changes(k[1])[:-1] for k in (acc, emg))
    if not np.array_equal(acc[1, joints], emg[1, events]):
        raise ValueError("Sensor sequence differs")
    return np.abs(acc[0, joints] - emg[0, events])


@dataclass(frozen=True)
class Readings:
    cases: d.Cases
    channels: dict

    def __post_init__(self):
        for k, v in self.channels.items():
            n = 4 if k in ("motion", "sites", "motionClipped") else 8
            if v.shape != (len(self.cases), n) or not np.isfinite(v).all():
                raise ValueError("Incomplete sensor array " + k)

    def select(self, mask):
        return Readings(
            self.cases.select(mask), {k: v[mask] for k, v in self.channels.items()}
        )

    def audit(self):
        details = {}
        for key in ("sides", "emg5Sides", "emg30Sides", "placeboSides"):
            x = self.channels[key]
            details[key] = [int((x == n).sum()) for n in (0, 1, 2)]
        details["sitesMissing"] = int((~self.channels["sites"]).sum())
        for k, v in self.channels.items():
            if k.endswith("Clipped"):
                details[k] = int(v.sum())
        return details


def collect(folder, *, record=None):
    rows = {True: [], False: []}
    skew = []

    def visit(acc, emg, windows):
        offsets = alignment(acc, emg)
        # Check the clock separately. No part of the forecast uses the
        # timing of an event after its own feature window.
        for t, before, after in windows:
            if before != after:
                j = np.searchsorted(acc[0], t)
                boundaries = d.changes(acc[1])[:-1]
                k = np.searchsorted(boundaries, j)
                if k >= len(boundaries) or boundaries[k] != j or offsets[k] > 0.025:
                    raise ValueError("Unexpected activity clock discrepancy")
                skew.append(offsets[k])
                if record is not None:
                    record(emg, t, before, after)
            rows[before != after].append(
                (before, after, features(emg, acc, t, before, after))
            )

    data = d.collect(folder, sensors=visit)

    def pack(cases, raw):
        if len(cases) != len(raw) or not all(
            (a, b) == (cases.before[i], cases.after[i])
            for i, (a, b, _) in enumerate(raw)
        ):
            raise ValueError("Sensor order differs from original cases")
        return Readings(
            cases, {key: np.stack([r[key] for _, _, r in raw]) for key in raw[0][2]}
        )

    main = pack(data.switches, rows[True])
    steady = pack(data.controls, rows[False])
    audit = {
        "maxClockMs": float(np.max(skew) * 1000),
        "medianClockMs": float(np.median(skew) * 1000),
        "switch": main.audit(),
        "steady": steady.audit(),
    }
    return data, main, steady, audit
