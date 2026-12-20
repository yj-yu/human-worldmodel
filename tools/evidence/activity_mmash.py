"""MMASH 1.0.0 transformation for the independent pulse analysis.

Rossi et al., doi:10.13026/cerq-fc86, PhysioNet, Open Database License v1.0.
Any derivative database uses the ODbL. This file provides the transformation
algorithm under section 4.6b. Do not redistribute the in-memory source rows.
Only the RR interval and step channels are read, with their local clocks.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import rollout_data as data
    from . import rollout_train as train
else:
    import rollout_data as data
    import rollout_train as train

DIGEST = "ef91ee1b36b5849a6366b1918de82686ab278915d33c7f62133f07f741f70726"
MINIMUM = 210
DELAY = 3


def clock(stamps):
    """Times can repeat between adjacent RR intervals, never assume a date."""
    import pandas as pd

    t = pd.to_timedelta(pd.Series(stamps), errors="raise").dt.total_seconds().to_numpy()
    if not (np.isfinite(t) & (t >= 0) & (t < 86400) & (t == np.floor(t))).all():
        raise ValueError("invalid time")
    s = t.astype(int)
    t = s + 86400 * np.cumsum(np.diff(s, prepend=s[0]) < -43200)
    if np.any(np.diff(t) < 0) or t[-1] >= 172800:
        raise ValueError("ambiguous day rollover")
    return t


def channel(z, member, name, counts):
    import pandas as pd

    with z.open(member) as f:
        df = pd.read_csv(f, usecols=["day", "time", name])
    values = pd.to_numeric(df[name], errors="coerce").to_numpy(dtype=np.float64)
    t = clock(df.time)
    counts[name + "_invalid_date_streams"] += int((~df.day.isin([1, 2])).any())
    counts[name + "_rollovers"] += int(t[-1] // 86400)
    counts[name + "_rows"] += len(t)
    counts[name + "_gaps_over_1s"] += int((np.diff(t) > 1).sum())
    counts[name + "_repeated_seconds"] += int((np.diff(t) == 0).sum())
    return t, values


def wrist(t, steps, counts):
    """Return observed totals and observation times. No scaling to five minutes."""
    valid = np.isfinite(steps) & (steps >= 0)
    ids = t // 300
    dup = np.unique(ids[1:][np.diff(t) == 0])
    num = np.bincount(ids[valid], minlength=ids[-1] + 1)
    total = np.bincount(ids[valid], weights=steps[valid], minlength=len(num))
    usable = (num >= MINIMUM) & ~np.isin(np.arange(len(num)), dup)
    counts["wrist_bad_rows"] += int((~valid).sum())
    counts["wrist_duplicate_bins"] += len(dup)
    counts["wrist_full_bins"] += int((num == 300).sum())
    counts["wrist_valid_bins"] += int(usable.sum())
    counts["wrist_bins_in_span"] += int(ids[-1] - ids[0] + 1)
    counts["wrist_valid_seconds_used"] += int(num[usable].sum())
    return {int(i): (total[i], num[i]) for i in np.flatnonzero(usable)}


def pulse(t, ibi, counts, shift):
    # With second-resolution timestamps even successive beats can share
    # a time. No gap interpolation or reconstruction by future stamps.
    with np.errstate(divide="ignore", invalid="ignore"):
        hr = 60.0 / ibi
    return data.summarize((t + shift) // 300, hr, counts)


def windows(rates, steps, person, counts, *, half_hour_only=False):
    start = min(rates)
    n = max(rates) + 1 - start
    signals = np.full((n, 2), np.nan, dtype=np.float32)
    stride = np.full((n, 2), np.nan, dtype=np.float64)
    for i, v in rates.items():
        signals[i - start, 1] = v
    for i, v in steps.items():
        if 0 <= i - start < n:
            stride[i - start] = v
    centers = np.arange(24, n - 24 + 1)
    if half_hour_only:
        centers = centers[(centers + start) % 6 == 0]
    grid = centers[:, None] + np.arange(-24, 24)
    past = signals[grid[:, :24], 1]
    targets = grid[:, np.array(data.ENDPOINTS) + 23]
    counts["origins"] += len(centers)
    keep = np.isfinite(past[:, -1]) & (np.isfinite(past).sum(1) >= 18)
    counts["incomplete_past_rate"] += int((~keep).sum())
    for key, values in [("pulse", signals[targets, 1]), ("steps", stride[targets, 0])]:
        valid = np.isfinite(values).all(1)
        counts["incomplete_" + key] += int((keep & ~valid).sum())
        keep &= valid
    if not keep.any():
        return None
    counts["windows"] += int(keep.sum())
    blocks = grid[keep]
    log = data.logs(start, n, (), (), counts, False)
    log[:, 12:] = 0
    return (
        np.full(len(blocks), person),
        log[blocks],
        signals[blocks],
        stride[blocks, 0],
        stride[blocks, 1],
        (centers[keep] + start) % 6 == 0,
    )


def load(path: Path, shift: int = DELAY):
    if path.resolve().is_relative_to(train.HERE.parents[1]):
        raise ValueError("keep individual records outside checkout")
    if sha256(path.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("use the original MMASH.zip release")
    counts = Counter()
    with ZipFile(path) as z:
        groups = defaultdict(dict)
        for name in z.namelist():
            if m := re.fullmatch(r"DataPaper/(user_\d+)/(RR|Actigraph)\.csv", name):
                files = groups[m[1]]
                if m[2] in files:
                    raise ValueError("duplicate channel")
                files[m[2]] = name
        if len(groups) != 22 or any(len(g) != 2 for g in groups.values()):
            raise ValueError("changed MMASH structure")
        counts["records"] = len(groups)
        records = []
        for i, key in enumerate(sorted(groups)):
            pair = groups[key]
            try:
                a, x = channel(z, pair["Actigraph"], "Steps", counts)
                r, y = channel(z, pair["RR"], "ibi_s", counts)
            except ValueError:
                counts["unalignable_clock"] += 1
                continue
            if abs(a[0] - r[0]) >= 43200 or min(a[-1], r[-1]) < max(a[0], r[0]):
                counts["unalignable_clock"] += 1
                continue
            counts["max_start_offset_s"] = max(
                counts["max_start_offset_s"], int(abs(a[0] - r[0]))
            )
            hr = pulse(r, y, counts, shift)
            steps = wrist(a, x, counts)
            counts["pulse_bins_in_span"] += len(hr)
            block = windows(hr, steps, i, counts) if hr and steps else None
            if block is None:
                counts["no_windows"] += 1
            else:
                records.append(block)
    if len(records) < 5:
        raise ValueError("insufficient paired recordings")
    counts["people"] = len(records)
    return (*(np.concatenate(v) for v in zip(*records, strict=True)), dict(counts))
