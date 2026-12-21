"""Clock-aligned histories for the four-channel wrist experiment."""

from __future__ import annotations

import argparse
import io
import itertools
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import rollout_data as grids
    from . import wrist_download as files
else:
    import rollout_data as grids
    import wrist_download as files

PROTOCOL = "f4535be1160d05c745ac31c89ac0507e031358a3"
PAST = 12
FUTURE = 12
NAMES = ("glucose", "pulse", "temperature", "conductance")
UNITS = ("mg/dL", "bpm", "°C", "µS")
LO = np.array([40.0, 35.0, 15.0, 0.0])
HI = np.array([400.0, 220.0, 45.0, 100.0])
CENTER = np.array([110.0, 75.0, 32.0, 0.6])
SCALE = np.array([25.0, 18.0, 3.0, 0.8])
MINIMUM = [1, 90, 360, 360]
SAMPLE = {"HR": 1, "TEMP": 4, "EDA": 4}


def normalize(x):
    values = np.array(x, dtype=float, copy=True)
    values[..., 3] = np.log1p(values[..., 3])
    return (values - CENTER) / SCALE


def decode(x):
    values = (
        np.clip(np.asarray(x, dtype=float), normalize(LO), normalize(HI)) * SCALE
        + CENTER
    )
    values[..., 3] = np.expm1(values[..., 3])
    return np.clip(values, LO, HI)


def medians(stamp, values, channel, counters):
    if stamp.shape != values.shape or stamp.dtype.kind not in "iu":
        raise ValueError("Wrist timing")
    key = NAMES[channel]
    keep = np.isfinite(values) & (values >= LO[channel]) & (values <= HI[channel])
    counters[key + "_rows"] += len(values)
    counters[key + "_out_of_range"] += int((~keep).sum())
    ticks = stamp[keep]
    data = values[keep]
    if not len(ticks):
        return {}
    if (np.diff(ticks) < 0).any():
        order = np.argsort(ticks)
        ticks = ticks[order]
        data = data[order]
        counters[key + "_sorted_files"] += 1
    cut = np.r_[0, 1 + np.flatnonzero(np.diff(ticks)), len(ticks)]
    result = {
        int(ticks[a]): float(np.median(data[a:b]))
        for a, b in itertools.pairwise(cut)
        if b - a >= MINIMUM[channel]
    }
    counters[key + "_short_bins"] += int(len(cut) - 1 - len(result))
    counters[key + "_bins"] += len(result)
    return result


def duke_signal(raw, key, counters):
    import pandas as pd

    tab = pd.read_csv(io.BytesIO(raw), skipinitialspace=True)
    if list(tab.columns) != ["datetime", key.lower()]:
        raise ValueError("Unexpected wrist columns")
    times = pd.to_datetime(
        tab.datetime, format="mixed", dayfirst=False, errors="coerce"
    )
    valid = times.notna()
    counters[key.lower() + "_time_missing"] += int((~valid).sum())
    stamp = ((times[valid] - grids.EPOCH) // grids.BIN).to_numpy(dtype=np.int64)
    x = pd.to_numeric(tab[key.lower()][valid], errors="coerce").to_numpy(
        dtype=np.float64
    )
    return medians(stamp, x, {"TEMP": 2, "EDA": 3}[key], counters)


def exam_signal(raw, key, counters):
    text = io.BytesIO(raw)
    start = float(text.readline())
    rate = float(text.readline())
    if rate != SAMPLE[key] or not np.isfinite(start):
        raise ValueError("Unexpected watch clock")
    x = np.loadtxt(text, dtype=np.float64, ndmin=1)
    if x.ndim != 1:
        raise ValueError("Single-channel recording expected")
    # Do not round the HR start time to that of either other sensor.
    stamp = np.floor((start + np.arange(len(x)) / rate) / 300).astype(np.int64)
    return medians(stamp, x, {"HR": 1, "TEMP": 2, "EDA": 3}[key], counters)


def pack_series(x, first, raw_by_channel):
    for channel, series in raw_by_channel.items():
        for k, v in series.items():
            if 0 <= k - first < len(x):
                x[k - first, channel] = v


@dataclass
class Windows:
    person: np.ndarray
    session: np.ndarray
    state: np.ndarray
    logs: np.ndarray

    def take(self, ok):
        return Windows(*(x[ok] for x in self.arrays()))

    def arrays(self):
        return self.person, self.session, self.state, self.logs

    def __len__(self):
        return len(self.person)

    def train_mask(self):
        valid = np.isfinite(self.state)
        return (
            valid[:, PAST - 1].all(axis=1)
            & valid[:, PAST - 7, 1]
            & (valid[:, :PAST].sum(axis=1) >= 6).all(axis=1)
            & (valid[:, PAST:].sum(axis=1) >= 6).all(axis=1)
        )

    def score_mask(self, steps, glucose=False):
        if steps not in (3, 6, 12):
            raise ValueError("Protocol horizon")
        valid = np.isfinite(self.state[:, :, 0 if glucose else 1 :])
        return valid[:, :PAST].all(axis=(1, 2)) & valid[:, PAST + steps - 1].all(axis=1)


def windows(person, session, start, signals, logs=None, *, training=False):
    # The exam windows may end early. Mark the unrecorded tail missing.
    whole = FUTURE if training else 3
    issues = np.arange(PAST + (-(start + PAST)) % 3, len(signals) - whole + 1, 3)
    indices = issues[:, None] + np.arange(-PAST, FUTURE)
    series = np.pad(
        signals.astype(np.float32),
        ((0, FUTURE - whole), (0, 0)),
        constant_values=np.nan,
    )[indices]
    if logs is None:
        diet = np.zeros((*indices.shape, 6), dtype=np.float32)
    else:
        diet = np.pad(logs.astype(np.float32), ((0, FUTURE - whole), (0, 0)))[indices]
    candidate = Windows(
        np.full(len(indices), person), np.full(len(indices), session), series, diet
    )
    return candidate.take(candidate.train_mask()) if training else candidate


def join(batches):
    return Windows(
        *(
            np.concatenate(group, axis=0)
            for group in zip(*(b.arrays() for b in batches), strict=True)
        )
    )


def duke_windows(folder, original):
    counts = Counter()
    fit = []
    test = []
    target = files.outside(folder) / "duke"
    hashes = files.manifest(target)

    def on_session(person, start, paired, logs):
        if person == 3:
            raise ValueError("Missing diary headings")
        arr = np.full((len(paired), 4), np.nan, dtype=np.float32)
        arr[:, :2] = paired
        extra = {}
        for j, key in enumerate(("TEMP", "EDA"), 2):
            k = f"{person:03}/{key}_{person:03}.csv"
            extra[j] = duke_signal(
                files.read(target, files.duke.BASE, k, hashes[k]), key, counts
            )
        pack_series(arr, start, extra)
        events = logs[:, [2, 3, 4, 5, 12, 13]]
        fit.append(windows(person, person, start, arr, events, training=True))
        test.append(windows(person, person, start, arr, events))
        counts["sessions"] += 1

    grids.external(files.outside(original), on_session=on_session)
    if len(fit) != 15 or any(len(b) == 0 for b in fit):
        raise ValueError("Review Duke training coverage")
    return join(fit), join(test), counts


def exam_windows(folder):
    target = files.outside(folder) / "exam"
    hashes = files.manifest(target, exam=True)
    rel = sorted({k.rsplit("/", 1)[0] for k in hashes if k.endswith("/HR.csv")})
    if len(rel) != 30:
        raise ValueError("Expected thirty wrist sessions")
    batches = []
    counts = Counter()
    for session, parent in enumerate(rel):
        person = int(parent.split("/")[1][1:])
        values = {}
        for j, key in enumerate(("HR", "TEMP", "EDA"), 1):
            path = parent + "/" + key + ".csv"
            values[j] = exam_signal(
                files.read(target, files.EXAM, path, hashes[path]), key, counts
            )
        ticks = [tick for row in values.values() for tick in row]
        if not ticks:
            counts["empty_sessions"] += 1
            continue
        start = min(ticks)
        size = max(ticks) - start + 1
        if size > 288:
            raise ValueError("Check shifted clocks within exam")
        arr = np.full((size, 4), np.nan, dtype=np.float32)
        pack_series(arr, start, values)
        batches.append(windows(person, session, start, arr))
        counts["sessions"] += 1
    return join(batches), counts


def save(root, name, data):
    np.savez_compressed(
        files.outside(root) / (name + ".npz"),
        person=data.person,
        session=data.session,
        state=data.state,
        logs=data.logs,
    )


def load(root, name):
    with np.load(files.outside(root) / (name + ".npz"), allow_pickle=False) as z:
        return Windows(*(z[k] for k in ("person", "session", "state", "logs")))


def coverage(data):
    report = {}
    for h in (3, 6, 12):
        sub = data.take(data.score_mask(h))
        report[h * 5] = [
            len(np.unique(sub.person)),
            len(np.unique(sub.session)),
            len(sub),
        ]
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wrist", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument(
        "--duke", type=Path, help="Duke diary, pulse and CGM root. Omit for exam data."
    )
    args = parser.parse_args()
    dest = files.outside(args.output)
    dest.mkdir(exist_ok=True, parents=True)
    if args.duke:
        name = "duke"
        train, score, quality = duke_windows(args.wrist, args.duke)
        save(dest, "fit", train)
        quality["training_windows"] = len(train)
    else:
        name = "exam"
        score, quality = exam_windows(args.wrist)
    save(dest, name, score)
    info = {"quality": quality, "wrist_coverage": coverage(score)}
    (dest / (name + "_quality.json")).write_text(json.dumps(info, indent=2) + "\n")
    print(json.dumps(info))
