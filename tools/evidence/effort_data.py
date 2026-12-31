"""Clock alignment and private participant groups for the six-task test."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_archive as raw
else:
    import effort_archive as raw

ROOT = raw.ROOT
HERE = Path(__file__).resolve().parent
PLAN = "fd1f551cd56376abf8849752e6851e5b2ead8c81"
GROUPS = ("Walking", "Incline", "Backwards", "Running", "Cycling", "Stairs")
CHANNELS = ("oxygen", "carbon", "ventilation", "breaths", "pulse")
CODES = tuple(k for k in range(1, 22) if k != 10)
TASK = {
    code: k
    for k, group in enumerate(
        (
            (1, 2, 3),
            (4, 5, 6, 7),
            (8, 9, 10),
            (11, 12, 13, 14),
            (15, 16, 17, 18),
            (19, 20, 21),
        )
    )
    for code in group
}
FREQ = 128


def positive(x):
    return bool(np.isfinite(x).all() and np.all(x > 0))


@dataclass(frozen=True)
class Cases:
    who: np.ndarray
    task: np.ndarray
    before: np.ndarray
    after: np.ndarray
    x: np.ndarray
    y: np.ndarray

    def __post_init__(self):
        n = len(self.who)
        for a in (self.who, self.task, self.before, self.after):
            if a.shape != (n,) or a.dtype.kind not in "iu":
                raise ValueError("Expected integer keys")
        for key in (self.before, self.after):
            if not np.isin(key, CODES).all() or not np.array_equal(
                [TASK[k] for k in key], self.task
            ):
                raise ValueError("Unknown or inconsistent action")
        for a in (self.x, self.y):
            if a.shape != (n, 4, 5) or not positive(a):
                raise ValueError("Incomplete case")

    def __len__(self):
        return len(self.who)

    def select(self, mask):
        return Cases(*(getattr(self, key)[mask] for key in self.__annotations__))

    @classmethod
    def stack(cls, rows):
        if not rows:
            raise ValueError("No eligible blocks")
        return cls(*(np.array(x) for x in zip(*rows, strict=True)))


@dataclass(frozen=True)
class Data:
    switches: Cases
    controls: Cases
    references: np.ndarray
    selection: dict


def bins(table, code, start):
    """Means of simultaneous valid observations. All four bins are half-open."""
    t, c = table[:2]
    x = table[[2, 3, 6, 5, 8]].T
    mask = (c == code) & np.isfinite(x).all(axis=1) & (x > 0).all(axis=1)
    means = []
    for at in start + 30 * np.arange(4):
        chosen = np.flatnonzero(mask & (t >= at) & (t < at + 30))
        if len(chosen) < 3 or t[chosen[-1]] - t[chosen[0]] < 12:
            return None
        means.append(x[chosen].mean(axis=0))
    return np.array(means) * [60, 60, 1, 1, 1]


def changes(codes):
    if codes.ndim != 1 or not np.isin(codes, np.arange(1, 24)).all():
        raise ValueError("Invalid code")
    return np.r_[0, np.flatnonzero(codes[1:] != codes[:-1]) + 1, len(codes)]


def actions(clock, breath, mode):
    if clock.shape[0] != 2 or breath.shape[0] != 9:
        raise ValueError("Invalid sensor matrix")
    t, c = clock
    if any(not np.isfinite(v).all() or (np.diff(v) <= 0).any() for v in [t, breath[0]]):
        raise ValueError("Time must be strictly increasing")
    boundaries = changes(c)
    if not np.array_equal(c[boundaries[:-1]], breath[1, changes(breath[1])[:-1]]):
        raise ValueError("Disagreeing activity order")
    for i, j in pairwise(boundaries):
        k = int(c[i])
        if k <= 21 and TASK[k] != mode:
            raise ValueError("Action in the wrong session")
        good = np.allclose(np.diff(t[i:j]) * FREQ, 1, rtol=0.001)
        yield k, t[i], t[j - 1] + 1 / FREQ, good


def add_block(
    owner, mode, clock, breath, totals, memo, switches, controls, *, windows=None
):
    prior = None
    for k, start, end, regular in actions(clock, breath, mode):
        if k <= 21:
            totals["active"] += 1
        if k in CODES and regular:
            if end >= start + 330 - 1e-7:
                ref = bins(breath, k, start + 210)
                if ref is not None:
                    memo[owner, k].append(ref.mean(axis=0))
            if end >= start + 270 - 1e-7:
                a, b = bins(breath, k, start + 30), bins(breath, k, start + 150)
                if a is not None and b is not None:
                    controls.append((owner, mode, k, k, a, b))
                    if windows is not None:
                        windows.append((start + 150, k, k))
        if k <= 21 and prior and prior[0] <= 21 and k != prior[0]:
            totals["candidates"] += 1
            prev, old, stop, available = prior
            if prev not in CODES or k not in CODES:
                totals["unsupported"] += 1
            elif (
                not available
                or not regular
                or abs(stop - start) > 1e-5
                or old > start - 120 + 1e-7
                or end < start + 120 - 1e-7
            ):
                totals["clock"] += 1
            else:
                a, b = bins(breath, prev, start - 120), bins(breath, k, start)
                if a is None or b is None:
                    totals["missing"] += 1
                else:
                    switches.append((owner, mode, prev, k, a, b))
                    if windows is not None:
                        windows.append((start, prev, k))
        prior = k, start, end, regular


def collect(folder, *, sensors=None):
    """Collect the original cases. Pass indexed windows to an optional sensor reader.

    A reader sees only motion, EMG and eligible action timestamps. Neither
    breath outcomes nor fitted references enter its feature extraction.
    """
    switches = []
    controls = []
    totals = Counter()
    memo = defaultdict(list)
    for owner in range(10):
        with raw.open_cache(folder, owner + 1) as z:
            for key in sorted(z.files):
                if not key.endswith("_breath"):
                    continue
                task = key.removesuffix("_breath")
                mode = GROUPS.index(task.rstrip("0123456789"))
                motion = z[task + "_motion"]
                windows = [] if sensors is not None else None
                breath = z[key]
                totals["sessions"] += 1
                totals["rows"] += breath.shape[1]
                add_block(
                    owner,
                    mode,
                    motion[:2],
                    breath,
                    totals,
                    memo,
                    switches,
                    controls,
                    windows=windows,
                )
                if sensors is not None and windows:
                    sensors(motion, z[task + "_envelope"], windows)
    refs = np.full((10, 22, 5), np.nan)
    for (owner, k), rows in memo.items():
        refs[owner, k] = np.mean(rows, axis=0)
    counts = np.isfinite(refs[:, CODES, 0]).sum(axis=0)
    if counts.min() < 6:
        raise ValueError(
            "Too few contributors for codes " + str(np.array(CODES)[counts < 6])
        )
    totals.update(
        switches=len(switches),
        controls=len(controls),
        referenceBlocks=sum(map(len, memo.values())),
    )
    selection = {
        **dict(totals),
        "referencePeople": {str(k): int(n) for k, n in zip(CODES, counts, strict=True)},
    }
    return Data(Cases.stack(switches), Cases.stack(controls), refs, selection)


def means(refs, owners, minimum=5):
    owners = np.unique(owners)
    z = refs[owners][:, CODES, :]
    counts = np.isfinite(z).sum(axis=0)
    if counts.min() < minimum:
        raise ValueError("Insufficient contributors")
    table = np.full((22, 5), np.nan)
    table[list(CODES)] = np.nansum(z, axis=0) / counts
    if not positive(table[list(CODES)]):
        raise ValueError("Invalid references")
    return table


def anchored(refs, cases, owners):
    """Exclude this example's person, as well as every held-out person."""
    if not np.isin(cases.who, owners).all():
        raise ValueError("Out-of-fold example in training")
    first, last = np.empty_like(cases.x[:, 0]), np.empty_like(cases.x[:, 0])
    for p in np.unique(cases.who):
        m = cases.who == p
        ref = means(refs, np.setdiff1d(owners, [p]), minimum=3)
        first[m] = ref[cases.before[m]]
        last[m] = ref[cases.after[m]]
    return first, last


def weights(who):
    _, inv, count = np.unique(who, return_inverse=True, return_counts=True)
    return (len(who) / len(count)) / count[inv]
