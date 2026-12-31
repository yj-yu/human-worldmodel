"""Five-second summaries and video-defined activity changes for EVERYDAY_PLAN.md."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, fields

import numpy as np

if __package__:
    from . import daily_source as data
else:
    import daily_source as data

SHIFTS = (0, 5)
GROUPS = ("multiple", "seatOrLie", "shuffle", "stairs")


@dataclass(frozen=True)
class Blocks:
    person: np.ndarray
    hz: np.ndarray
    start: np.ndarray
    stop: np.ndarray
    bins: np.ndarray
    event: np.ndarray
    delay: np.ndarray
    tags: np.ndarray

    def __len__(self):
        return len(self.person)

    def __post_init__(self):
        n = len(self)
        if (
            not n
            or self.bins.shape != (n, 12, 2, 4)
            or not np.isfinite(self.bins).all()
            or np.any(self.bins[:, :, :, 0] < 0)
        ):
            raise ValueError("Expected twelve finite summaries at two sites")
        if (
            self.tags.shape != (n, 4)
            or self.tags.dtype.kind != "b"
            or self.event.dtype.kind != "b"
        ):
            raise ValueError("Invalid window flags")
        if any(
            getattr(self, f).shape != (n,)
            for f in ("person", "hz", "start", "stop", "event", "delay")
        ):
            raise ValueError("Invalid columns")
        if not np.isin(self.hz, (50, 100)).all() or np.any(self.start >= self.stop):
            raise ValueError("Invalid sample clock")
        if (
            not np.isfinite(self.delay).all()
            or np.any(self.event != (self.delay > 0))
            or np.any((self.delay < 0) | (self.delay > 15))
            or np.any(self.tags[~self.event])
        ):
            raise ValueError("Invalid reference timing")

    def select(self, mask):
        return Blocks(*(getattr(self, f.name)[mask] for f in fields(self)))


def summarize(x, hz):
    """Return site-specific dynamic RMS and vector means. No labels required."""
    if (
        x.ndim != 2
        or x.shape[1] != 6
        or hz not in (50, 100)
        or not np.isfinite(x).all()
    ):
        raise ValueError("Invalid accelerometer stream")
    size = 5 * hz
    z = x[: len(x) // size * size].reshape(-1, size, 2, 3)
    means = z.mean(axis=1)
    rms = np.sqrt(np.square(z - means[:, None]).sum(axis=-1).mean(axis=1))
    return np.concatenate([rms[..., None], means], axis=-1)


def windows(run):
    """Compute both clocks from a single run, preserving the preceding sample."""
    hz = run.hz
    bins = summarize(run.signals, hz)
    for shift in SHIFTS:
        idx = np.arange(shift // 5, len(bins) - 11, 3)
        if not len(idx):
            continue
        starts = idx * 5 * hz
        reference = starts[:, None] + np.arange(30 * hz, 45 * hz)
        left = run.label[reference - 1]
        right = run.label[reference]
        change = left != right
        count = change.sum(axis=1)
        delay = np.where(count > 0, 15 - change.argmax(axis=1) / hz, 0.0)
        tags = [count > 1]
        for classes in ((7, 8), (3,), (4, 5)):
            matches = np.isin(left, classes) | np.isin(right, classes)
            tags.append(np.any(change & matches, axis=1))
        yield (
            shift,
            Blocks(
                np.full(len(idx), run.person),
                np.full(len(idx), hz),
                run.elapsed[starts],
                run.elapsed[starts + 60 * hz - 1] + 1000000 // hz,
                bins[idx[:, None] + np.arange(12)],
                count > 0,
                delay,
                np.column_stack(tags),
            ),
        )


def collect(runs):
    batches = {shift: [] for shift in SHIFTS}
    counts = Counter()
    for run in runs:
        counts["runs"] += 1
        counts["samples"] += len(run)
        counts["observedSeconds"] += len(run) / run.hz
        counts["runsBelow60"] += int(len(run) < 60 * run.hz)
        for shift, batch in windows(run):
            batches[shift].append(batch)
    return {
        shift: Blocks(
            *(
                np.concatenate([getattr(row, f.name) for row in blocks])
                for f in fields(Blocks)
            )
        )
        for shift, blocks in batches.items()
    }, dict(counts)


def read(path, source):
    grids, counts = collect(data.recordings(path, source))
    for rows in grids.values():
        if not np.array_equal(np.unique(rows.person), np.arange(data.PEOPLE[source])):
            raise ValueError("Missing people on clock")
    return grids, counts
