"""Sensor and target clocks for DAILY_POSTURE_PLAN.md. No gap filling."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass

import numpy as np

if __package__:
    from . import daily_source as data
else:
    import daily_source as data

ACTIVITY = ("walk", "run", "shuffle", "up", "down", "stand", "sit", "lie", "cycle")
BANDS = ((1, 3), (3, 6), (6, 12), (12, 30))
LAGS = (10, 25, 50)
SAMPLES = 150
N = len(ACTIVITY)
WIDTH = 51
OFFSET = 5


@dataclass(frozen=True)
class Rows:
    person: np.ndarray
    features: np.ndarray
    current: np.ndarray
    future: np.ndarray

    def __len__(self):
        return len(self.person)

    def __post_init__(self):
        n = len(self)
        if (
            not n
            or self.features.shape != (n, 2 * WIDTH)
            or not np.isfinite(self.features).all()
        ):
            raise ValueError("Expected two sensors")
        for x, lo in ((self.current, 0), (self.future, -1)):
            if x.shape != (n,) or x.dtype.kind != "i" or np.any((x < lo) | (x >= N)):
                raise ValueError("Invalid activity")


def site(x):
    """150 samples by three axes per completed interval, in g."""
    mag = np.linalg.norm(x, axis=2, keepdims=True)
    v = np.concatenate((x, mag), axis=2)
    mean = v.mean(axis=1)
    z = v - mean[:, None]
    sq = (z * z).sum(axis=1)
    denom = sq.clip(min=1e-12)
    series = [
        mean,
        np.sqrt(sq / SAMPLES),
        v.min(axis=1),
        v.max(axis=1),
        np.sqrt(np.mean(np.diff(v, axis=1) ** 2, axis=1)),
    ]
    power = np.abs(np.fft.rfft(z, axis=1)) ** 2
    for a, b in BANDS:
        series.append(np.sqrt(2 * power[:, a:b].sum(axis=1)) / SAMPLES)
    for lag in LAGS:
        series.append(np.sum(z[:, lag:] * z[:, :-lag], axis=1) / denom)
    corr = []
    for a, b in ((0, 1), (0, 2), (1, 2)):
        corr.append(
            (z[:, :, a] * z[:, :, b]).sum(axis=1)
            / np.maximum(np.sqrt(sq[:, a] * sq[:, b]), 1e-12)
        )
    return np.column_stack([np.stack(series, axis=2).reshape(len(x), -1), *corr])


def features(blocks, hz):
    if (
        hz not in (50, 100)
        or blocks.ndim != 3
        or not len(blocks)
        or blocks.shape[1:] != (3 * hz, 6)
        or not np.isfinite(blocks).all()
    ):
        raise ValueError("Need complete three-second blocks at 50 or 100 Hz")
    values = np.asarray(blocks, dtype=float)
    if hz == 100:
        values = values.reshape(len(blocks), SAMPLES, 2, 6).mean(axis=2)
    return np.column_stack((site(values[:, :, :3]), site(values[:, :, 3:])))


def mode(label):
    """Collapse cycling states before counting. Last occurrence breaks ties."""
    if label.ndim != 2 or not np.isin(label, data.CODES[data.TRAIN]).all():
        raise ValueError("Unexpected reference")
    y = np.where(label >= 13, 8, label - 1)
    counts = np.column_stack([(y == j).sum(axis=1) for j in range(N)])
    candidates = np.take_along_axis(counts, y, axis=1)
    pos = np.argmax(candidates[:, ::-1], axis=1)
    return y[np.arange(len(y)), -1 - pos].astype(np.int64)


def intervals(run):
    size = run.hz * 3
    n = len(run) // size
    if not n:
        return None
    x = features(run.signals[: size * n].reshape(n, size, 6), run.hz)
    y = mode(run.label[: size * n].reshape(n, size))
    future = np.full(n, -1)
    future[:-OFFSET] = y[OFFSET:]
    return Rows(np.full(n, run.person), x, y, future)


def collect(runs):
    batches = []
    counts = Counter()
    for run in runs:
        counts["runs"] += 1
        counts["samples"] += len(run)
        counts["trailingSamples"] += len(run) % (3 * run.hz)
        rows = intervals(run)
        if rows is not None:
            batches.append(rows)
    if not batches:
        raise ValueError("No complete intervals")
    samples = Rows(
        *(
            np.concatenate([getattr(rows, k) for rows in batches])
            for k in ("person", "features", "current", "future")
        )
    )
    counts["withoutFuture"] = int((samples.future < 0).sum())
    return samples, dict(counts)


def read(path, source):
    rows, info = collect(data.recordings(path, source))
    if not np.array_equal(
        np.unique(rows.person[rows.future >= 0]), np.arange(data.PEOPLE[source])
    ):
        raise ValueError("Some participants lack a future target")
    return rows, info
