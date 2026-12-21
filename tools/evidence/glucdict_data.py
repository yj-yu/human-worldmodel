"""Glucdict v1. Use recording folders as clusters, never infer identities.

Resolve timestamp ties and aggregate raw readings without interpolation.
Ambiguous civil times are discarded for both signals. A clock change
starts a new segment with no inherited model or calibration state.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo

import numpy as np

if __package__:
    from . import glucdict_source as src
    from . import stream_data as s
else:
    import glucdict_source as src
    import stream_data as s

CLASSES = ("local", "utc")
ZONE = ZoneInfo("Asia/Jerusalem")
EPOCH = datetime(1970, 1, 1)
FIVE = timedelta(minutes=5)
MILLIS = 300_000


def resolve(times, values, counts, label, low, high):
    """Keep one valid value per timestamp if all valid reports agree."""
    if times.dtype.kind not in "iu" or times.shape != values.shape or times.ndim != 1:
        raise ValueError("Bad sensor time or shape")
    valid = np.isfinite(values) & (values >= low) & (values <= high)
    timestamps = times[valid]
    v = values[valid]
    counts[label + "_invalid"] += int((~valid).sum())
    if not len(v):
        return timestamps, v
    sort = np.argsort(timestamps, kind="stable")
    timestamps, v = timestamps[sort], v[sort]
    start = np.r_[0, 1 + np.flatnonzero(np.diff(timestamps))]
    maximum = np.maximum.reduceat(v, start)
    different = maximum != np.minimum.reduceat(v, start)
    counts[label + "_extra_rows"] += len(v) - len(start)
    counts[label + "_conflicts"] += int(different.sum())
    clean = start[~different]
    counts[label + "_unique"] += len(clean)
    return timestamps[clean], v[clean]


def glucose(file, counts):
    time = []
    value = []
    for row in file.read_text(encoding="utf-8").splitlines():
        stamp, num = row.split(",")
        wall = datetime.fromisoformat(stamp)
        if wall.tzinfo is not None or wall.microsecond:
            raise ValueError("Expected second-resolution local glucose time")
        time.append((wall - EPOCH) // timedelta(seconds=1))
        try:
            value.append(float(num))
        except ValueError:
            value.append(np.nan)
    counts["glucose_rows"] += len(time)
    return resolve(
        np.asarray(time, dtype=np.int64),
        np.asarray(value),
        counts,
        "glucose",
        40.0,
        400.0,
    )


def pulse(files, counts):
    data = [np.loadtxt(p, delimiter=",", ndmin=2) for p in files if p.stat().st_size]
    if not data:
        return np.empty(0, dtype=np.int64), np.empty(0, dtype=float)
    a = np.concatenate(data)
    if a.shape[1] != 3 or not (a[:, 0] == 21).all() or not (a[:, 1] % 1 == 0).all():
        raise ValueError("Expected millisecond-stamped watch HR")
    counts["pulse_rows"] += len(a)
    return resolve(a[:, 1].astype(np.int64), a[:, 2], counts, "pulse", 35.0, 220.0)


@lru_cache(maxsize=4096)
def local_slot(bin_id, source):
    """The study locale changes its offset on a five-minute boundary."""
    naive = EPOCH + int(bin_id) * FIVE
    if source == "watch":
        here = naive.replace(tzinfo=UTC).astimezone(ZONE).replace(tzinfo=None)
    elif source == "glucose":
        here = naive
    else:
        raise ValueError("Unknown clock")
    a = here.replace(tzinfo=ZONE, fold=0).utcoffset()
    b = here.replace(tzinfo=ZONE, fold=1).utcoffset()
    if a != b:
        return None
    return int(a // FIVE), int((here - EPOCH) // FIVE)


def slots(record, clock, source, counts):
    if clock not in CLASSES:
        raise ValueError("Unknown alignment")
    samples = defaultdict(list)
    stamps, values = record
    bins = stamps // (300 if source == "glucose" else MILLIS)
    for bin_id, left, n in zip(
        *np.unique(bins, return_index=True, return_counts=True), strict=True
    ):
        key = (0, int(bin_id)) if clock == "utc" else local_slot(int(bin_id), source)
        if key is None:
            counts[source + "_ambiguous"] += int(n)
            continue
        if source == "watch" and n < 90:
            counts["watch_sparse_bins"] += 1
            continue
        offset, wall = key
        samples[offset].append((wall, float(np.median(values[left : left + n]))))
    return samples


def segments(folder, cgm, hr, clock, counts):
    glucose_bins = slots(cgm, clock, "glucose", counts)
    pulse_bins = slots(hr, clock, "watch", counts)
    rows = []
    # There is at most one clock change across any source recording.
    last = None
    for off, g in sorted(glucose_bins.items(), key=lambda kv: kv[1][0][0]):
        start = g[0][0]
        length = g[-1][0] - start + 1
        if length > 288 * 12 or (last is not None and start <= last):
            raise ValueError("Unexpected segment length or clock overlap")
        last = start + length - 1
        series = np.full((length, 2), np.nan, dtype=np.float32)
        for i, channel in enumerate((g, pulse_bins.get(off, []))):
            for k, x in channel:
                if start <= k <= last:
                    series[k - start, i] = x
        counts["segments"] += 1
        counts["bins"] += len(series)
        counts["glucose_bins"] += int(np.isfinite(series[:, 0]).sum())
        counts["pulse_bins"] += int(np.isfinite(series[:, 1]).sum())
        diary = s.d.logs(start, length, [], [], Counter(), False)
        session = s.replay.Session(folder, start, series, diary)
        if len(s.eligible(session, False)):
            rows.append(session)
        else:
            counts["segments_no_issue"] += 1
    return rows


def release(root):
    raw = Counter()
    counts = {key: Counter() for key in CLASSES}
    groups = {key: [] for key in CLASSES}
    for folder, paths in enumerate(src.groups(root)):
        if len(paths["Glucose"]) != 1:
            raise ValueError("Expected one glucose file per folder")
        cgm = glucose(paths["Glucose"][0], raw)
        hr = pulse(paths["Watch"], raw)
        raw["folders"] += 1
        for key in CLASSES:
            groups[key].extend(segments(folder, cgm, hr, key, counts[key]))
    if (
        raw["folders"] != 13
        or raw["glucose_rows"] != 32777
        or raw["pulse_rows"] != 9250373
    ):
        raise ValueError("Glucdict release changed")
    for key, rows in groups.items():
        idx = s.locations(rows, False)
        for ss in rows:
            regular = s.replay.issue(ss, ss.arrival(False))[0]
            np.testing.assert_array_equal(s.eligible(ss, False) + ss.start, regular)
        counts[key].update(
            eligible_segments=len(rows),
            issued=len(idx),
            folders=len(np.unique(idx.people)),
        )
    return groups, counts, raw
