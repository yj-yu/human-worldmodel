"""Aligned, causal 10 Hz chest and gait cue measurements.

Molina Arias et al., CC BY 4.0, AGH v1. See RHYTHM_PHASE_PROTOCOL.md.
The belt has arbitrary units. Its signal is not a measure of lung volume.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import rhythm_data as source
    from . import rhythm_download as archive
else:
    import rhythm_data as source
    import rhythm_download as archive

EXPECTED_BELT = "930697f5296b17688bce4f7bf82080a311447e050e3ea0b18c421f46bdc060ae"
HORIZONS = (0.5, 1.0, 2.0, 4.0)
# Times are integer deciseconds. Every bin is timestamped at its right edge.
ORIGINS = np.arange(1200, 2361, 20)
CALIBRATION = np.arange(601, 1151)


@dataclass(frozen=True)
class Past:
    time: np.ndarray
    frequency: np.ndarray
    cue: np.ndarray
    chest: np.ndarray
    last: np.ndarray
    centre: np.ndarray
    scale: np.ndarray
    calibration: np.ndarray
    eligible: np.ndarray
    calibrated: np.ndarray


@dataclass(frozen=True)
class Series:
    subject: np.ndarray
    ratio: np.ndarray
    bout: np.ndarray
    history: Past
    target: np.ndarray


def read(path: Path, fields, hz):
    x = np.loadtxt(path, delimiter=",", skiprows=1, usecols=(0, *fields))
    index = np.arange(len(x), dtype=float) / hz
    if not np.allclose(index, x[:, 0], atol=0.00001, rtol=0):
        raise ValueError("Check sample timestamps")
    return x[:, 1:]


def bins(resp):
    # Index zero marks the start. t=1 is a complete first decisecond.
    n = (len(resp) - 1) // 40
    return np.r_[np.nan, resp[1 : 1 + 40 * n].reshape(n, 40).mean(1)]


def project(signal, frequency, step, intercept):
    # Fit each trailing window separately. Time zero is the issue.
    time = np.arange(1 - signal.shape[1], 1) * step
    angle = 2 * np.pi * frequency[:, None] * time
    components = [np.cos(angle), np.sin(angle)]
    if intercept:
        components.append(np.ones_like(angle))
    m = np.stack(components, axis=2)
    mt = m.swapaxes(1, 2)
    return np.linalg.solve(mt @ m, mt @ signal[:, :, None])[:, :2, 0]


def cue_state(log, ratio, ends):
    # EXL columns after the timestamp are Hz, active, on, coast, cue, muted.
    positions = ends * 10
    if np.min(positions) < 300 or np.max(positions) >= len(log):
        raise ValueError("Incomplete gait history")
    complete = log[positions[:, None] + np.arange(-299, 1)]
    hz, active, on, coast, signal, mute = np.moveaxis(complete, -1, 0)
    active = (
        (active == 1)
        & (on == 1)
        & (coast == 0)
        & (mute == 0)
        & np.isfinite(hz)
        & (hz > 0)
    )
    rate = np.median(hz, axis=1) / (2 * ratio)
    usable = (active.sum(axis=1) >= 270) & active[:, -1] & (rate >= 0.1) & (rate <= 1.0)
    rate = np.where(usable, rate, 0.35)
    signal = signal[:, -50:]
    usable &= np.isfinite(signal).all(axis=1)
    ab = project(signal, rate, 0.01, False)
    norm = np.linalg.norm(ab, axis=1)
    usable &= norm >= 0.1
    pair = ab / np.where(usable, norm, 1.0)[:, None]
    return rate, pair, usable


def calibrate(log, belt, ratio):
    _, pair, ok = cue_state(log, ratio, CALIBRATION)
    y = belt[CALIBRATION]
    ok = ok & np.isfinite(y)
    if np.count_nonzero(ok) < 450 or y[ok].std() <= 0:
        return np.zeros(2), False
    scaled = (y[ok] - y[ok].mean()) / y[ok].std()
    a = np.column_stack([pair[ok], np.ones(len(scaled))])
    coefficients, _, rank, _ = np.linalg.lstsq(a, scaled, rcond=None)
    return coefficients[:2], bool(rank == 3)


def history(log, belt, ratio, ends=ORIGINS):
    # No access to any measurement index later than an issue or to targets.
    if ends.min() < CALIBRATION[-1] or ends.max() >= len(belt):
        raise ValueError("Missing chest history")
    rate, cue, usable = cue_state(log, ratio, ends)
    rows = belt[ends[:, None] + np.arange(-299, 1)]
    centre, sd = rows.mean(axis=1), rows.std(axis=1)
    usable &= np.isfinite(rows).all(axis=1) & (sd > 0)
    standard = (rows - centre[:, None]) / np.where(usable, sd, 1.0)[:, None]
    chest = project(standard[:, -60:], rate, 0.1, True)
    coeff, ok = calibrate(log, belt, ratio)
    return Past(
        ends.copy(),
        rate,
        cue,
        chest,
        standard[:, -1],
        centre,
        sd,
        np.tile(coeff, (len(ends), 1)),
        usable,
        np.full(len(ends), ok),
    )


def targets(past, belt, horizons=HORIZONS):
    ix = past.time[:, None] + np.rint(np.array(horizons) * 10).astype(int)
    indices = np.where(ix < len(belt), ix, 0)
    return (belt[indices] - past.centre[:, None]) / np.where(
        past.eligible, past.scale, 1.0
    )[:, None]


def join(records):
    histories = Past(
        *(
            np.concatenate([getattr(item[2], k) for item in records])
            for k in Past.__dataclass_fields__
        )
    )
    who, rat = [
        np.concatenate([np.full(len(it[2].time), it[j]) for it in records])
        for j in (0, 1)
    ]
    bout = np.concatenate([np.full(len(it[2].time), i) for i, it in enumerate(records)])
    return Series(
        who, rat, bout, histories, np.concatenate([item[3] for item in records])
    )


def load(path: Path, *, previous=False):
    rows = source.read_rows(path / "trials.csv")
    guided = [r for r in rows if r["role"] == "guided"]
    names = [r["respiration_file"] for r in guided]
    if archive.digest(path, source.directory(path)) != source.EXPECTED:
        raise ValueError("Unrecognized AGH v1 source")
    if len(set(names)) != 84 or not all(archive.BELT.fullmatch(k) for k in names):
        raise ValueError("Missing guided trials")
    if archive.digest(path, names, belt=True) != EXPECTED_BELT:
        raise ValueError("Chest file integrity check failed")
    people = sorted({r["subject_id"] for r in guided})
    records = []
    starts = []
    for row in guided:
        name = row["respiration_file"]
        motion = row["locomotion_file"]
        if (
            float(row["locomotion_lsl_start_s"])
            != float(row["respiration_lsl_start_s"])
            or float(row["locomotion_sample_rate_hz"]) != 100.0
            or float(row["respiration_sample_rate_hz"]) != 400.0
            or motion != name.replace("respiration", "locomotion")
        ):
            raise ValueError("The assumed pair and time bases require review")
        ratio = float(row["strides_per_breath"])
        log = read(path / motion, (2, 3, 4, 5, 6, 7), 100)
        belt = bins(read(archive.included(path, name, True), (1,), 400)[:, 0])
        past = history(log, belt, ratio)
        if previous:
            starts.append(targets(past, belt, np.array(HORIZONS) - 0.5))
        records.append(
            (people.index(row["subject_id"]), ratio, past, targets(past, belt))
        )
    result = join(records)
    if (
        len(people) != 14
        or len(set(zip(result.subject, result.ratio, strict=True))) != 84
    ):
        raise ValueError("Unexpected number of independent participants or ratios")
    return (result, np.concatenate(starts)) if previous else result
