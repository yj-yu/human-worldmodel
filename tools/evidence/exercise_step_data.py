"""Grouped, gap-aware half-minute windows from pinned public releases.

Only aggregate counts are written out. EXERCISE_STEP_PLAN.md gives the sources.
"""

from __future__ import annotations

import csv
import json
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO, StringIO
from pathlib import Path

import numpy as np

if __package__:
    from . import cycle_breath_data as cycle
    from . import exercise_step_model as model
    from . import sensor_sources as src
else:
    import cycle_breath_data as cycle
    import exercise_step_model as model
    import sensor_sources as src

COLUMNS = ("VO2", "VCO2", "VE", "BF", "HR")


def number(v):
    if v is None:
        return np.nan
    if isinstance(v, str):
        return float(v.replace(",", ".")) if v.strip() else np.nan
    return float(v)


def brno(folder, download=False):
    root = Path(folder) / "but-cgm"
    manifest = "SHA256SUMS.txt"
    raw = src.verified(root, manifest, src.MANIFEST, src.BRNO + manifest, download)
    digests = {
        p: h for h, p in (row.split(maxsplit=1) for row in raw.decode().splitlines())
    }
    files = sorted(
        p for p in digests if re.fullmatch(r"(\d{3}001)/\1_CPET_data\.csv", p)
    )
    if len(files) != 54 or len({f[:3] for f in files}) != 54:
        raise ValueError("changed initial CPET series")

    def payload(name):
        return src.verified(root, name, digests[name], src.BRNO + name, download)

    for name in "README.txt", "LICENSE.txt":
        payload(name)

    def read(name):
        rows = []
        for r in csv.DictReader(
            StringIO(payload(name).decode("utf-8-sig")), delimiter=";"
        ):
            rows.append(
                [
                    cycle.centiseconds(r["t"]) / 100,
                    *(number(r[k]) for k in COLUMNS),
                    number(r["WR"]),
                    {"WarmUp": 0, "Test": 1, "CoolDown": 2}[r["Phase"]],
                ]
            )
        return np.asarray(rows, dtype=float)

    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(enumerate(pool.map(read, files)))


def check_location(path):
    path = Path(path).resolve()
    if path.is_relative_to(model.HOME.parents[1]):
        raise ValueError("Use private scratch space outside the checkout")
    return path


def redata(folder, release):
    if __package__:
        from . import gas_source as gas
    else:
        import gas_source as gas
    from hashlib import sha256

    raw = check_location(Path(folder) / (release + ".json")).read_bytes()
    info = gas.RELEASES[release]
    if sha256(raw).hexdigest() != info["sha256"]:
        raise ValueError("REDATA release changed")
    groups = {}
    files = []
    for rec in json.loads(raw):
        entry = rec["parsed_data"]
        key = entry["subject_id"]
        if not key:
            raise ValueError("missing within-release key")
        code = groups.setdefault(key, len(groups))
        table = entry["data_table"]
        for k, u in (
            ("t", "s"),
            ("VO2", "mL/min"),
            ("VCO2", "mL/min"),
            ("VE_ergo", "L/min"),
            ("Rf", "1/min"),
        ):
            if table["units"][table["headers"].index(k)] != u:
                raise ValueError("Unexpected respiratory units")
        table_rows = [
            [
                gas.seconds(r["t"]),
                number(r.get("VO2")) / 1000,
                number(r.get("VCO2")) / 1000,
                number(r.get("VE_ergo")),
                number(r.get("Rf")),
            ]
            for r in table["records"]
        ]
        files.append((code, np.asarray(table_rows, dtype=float)))
    if len(files) != info["files"] or len(groups) != info["codes"]:
        raise ValueError("unexpected file or code counts")
    return files


def excel_clock(t):
    """Restore an Excel day fraction when the workbook reader decoded its format."""
    from datetime import time, timedelta

    if isinstance(t, time):
        t = timedelta(
            hours=t.hour, minutes=t.minute, seconds=t.second, microseconds=t.microsecond
        )
    if isinstance(t, timedelta):
        return t.total_seconds() / 86400
    return t


def treadmill(folder):
    if __package__:
        from . import treadmill_gas as gas
    else:
        import treadmill_gas as gas
    from openpyxl import load_workbook

    records = gas.contents(check_location(Path(folder) / "locomotion.zip"))
    groups = {}
    files = []
    for _, name, raw in records:
        b = load_workbook(BytesIO(raw), data_only=True, read_only=True)
        try:
            rows = b.worksheets[0].iter_rows(min_col=10, max_col=16, values_only=True)
            header, unit = next(rows), next(rows)
            if header != ("t", "Rf", "VT", "VE", "IV", "VO2", "VCO2") or unit != (
                "s",
                "1/min",
                "L(btps)",
                "L/min",
                "mL",
                "mL/min",
                "mL/min",
            ):
                continue
            next(rows)
            key = re.match(r"^([sS]\d+)\b", Path(name).stem)
            if not key:
                raise ValueError("missing within-release key")
            code = groups.setdefault(key[1].lower(), len(groups))
            data = [
                [
                    gas.elapsed(excel_clock(t)),
                    number(o) / 1000,
                    number(c) / 1000,
                    number(v),
                    number(f),
                ]
                for t, f, _, v, _, o, c in rows
                if t is not None
            ]
            files.append((code, np.asarray(data, dtype=float)))
        finally:
            b.close()
    if (len(files), len(groups), sum(len(d) for _, d in files)) != (41, 6, 6917):
        raise ValueError("changed treadmill files")
    return files


def nominal(left):
    if left < 0 or left >= 780 or left % 30:
        raise ValueError("scheduled clock")
    return 75 if left < 300 else 100 + 30 * ((left - 300) // 120)


def blocks(data, counts, is_bike):
    """Split on backward clocks first, then keep the first row at a tie."""
    t = data[:, 0]
    if not np.isfinite(t).all() or np.min(t) < 0:
        raise ValueError("invalid time")
    cut = np.flatnonzero(np.diff(t) < 0) + 1
    if is_bike and len(cut):
        raise ValueError("reversed Brno clock")
    counts["restarts"] += len(cut)
    for segment in np.split(data, cut):
        keep = np.r_[True, np.diff(segment[:, 0]) != 0]
        counts["ties"] += int(np.sum(~keep))
        yield segment[keep]


def compress(data, counts, is_bike, offset=0, duration=False):
    """Map signed elapsed-time intervals to nominal right edges. Never read a later row to complete a bin."""
    if is_bike and (offset not in (0, 5) or duration):
        raise ValueError("unplanned Brno clock")
    if not is_bike and (offset not in (0, 15) or offset and duration):
        raise ValueError("unplanned locomotion clock")
    n = 5 if is_bike else 4
    t = data[:, 0]
    bins = {}
    if data.shape[1] != (8 if is_bike else 5) or not (np.diff(t) > 0).all():
        raise ValueError("columns or clock")
    start = int(np.searchsorted(t, offset, side="right"))
    for left in range(0, 780 if is_bike else int(np.ceil(t[-1] - offset)), 30):
        lo, hi = left + offset, left + offset + 30
        stop = int(np.searchsorted(t, hi, side="right"))
        rows = data[start:stop]
        previous = start
        start = stop
        counts["bins"] += 1
        if not len(rows):
            counts["empty"] += 1
            continue
        if is_bike:
            match = (rows[:, -2] == nominal(left)) & (rows[:, -1] == int(left >= 300))
            if 2 * int(match.sum()) < len(rows) or np.any(rows[:, -1] == 2):
                counts["ended"] += 1
                break
        v = rows[:, 1 : 1 + n]
        keep = np.isfinite(v).all(axis=1) & (v > 0).all(axis=1)
        s = rows[:, 0]
        if duration:
            # A breath's preceding interval belongs only to its ending bin.
            before = np.r_[t[previous - 1] if previous else -np.inf, s[:-1]]
            keep &= (s - before) <= 10
            weights = s - np.maximum(before, lo)
        r = s[keep]
        if len(r) < 5 or r[-1] - r[0] < 18 or np.diff(np.r_[lo, r, hi]).max() > 10:
            counts["incomplete"] += 1
            continue
        bins[left + 30] = np.average(
            v[keep], axis=0, weights=weights[keep] if duration else None
        )
        counts["valid"] += 1
    return bins


def summarize(files, is_bike, offset=0, duration=False):
    counts = Counter(
        files=len(files),
        people=len({i for i, _ in files}),
        breaths=sum(len(rec) for _, rec in files),
    )
    bins = []
    for code, data in files:
        for segment in blocks(data, counts, is_bike):
            result = compress(segment, counts, is_bike, offset, duration)
            bins.append((code, result))
    return bins, dict(counts)


def windows(segments, steps=1, ends=None, bike=True):
    groups, issues, history, future, power = [], [], [], [], []
    missing = Counter()
    for key, bins in segments:
        for end in sorted(bins) if ends is None else ends:
            earlier = range(end - 90, end + 1, 30)
            later = range(end + 30, end + 30 * steps + 1, 30)
            if any(t not in bins for t in earlier):
                missing["history"] += 1
                continue
            if any(t not in bins for t in later):
                missing["outcome"] += 1
                continue
            groups.append(key)
            issues.append(end)
            history.append([bins[t] for t in earlier])
            future.append([bins[t] for t in later])
            if bike:
                power.append([nominal(t - 30) for t in [*earlier, *later]])
    if not groups:
        raise ValueError("no eligible windows")
    window = model.Window(
        np.asarray(groups),
        np.asarray(issues),
        np.asarray(history),
        np.asarray(future),
        np.asarray(power, dtype=float) if bike else None,
    )
    return window, dict(missing)
