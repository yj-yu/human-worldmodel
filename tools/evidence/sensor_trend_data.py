"""Read only de-identified CGM time series and align observations without interpolation.

Use the four versions cited in SENSOR_TREND_PLAN.md. No archive extraction,
identifiers, timestamps or individual observations in the published outputs.
"""

from __future__ import annotations

import csv
import gzip
import io
import re
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import cgm_resolution_transfer as hall
    from . import sensor_gap_source as sh
    from . import sensor_sources as br
else:
    import cgm_resolution_transfer as hall
    import sensor_gap_source as sh
    import sensor_sources as br

SPANISH = "ed3ebc5ba84dab692120cb1851f41d7993fcb38a2b979df51edbded26daa7762"
DIGESTS = {
    "brno": br.MANIFEST,
    "shanghai": sh.ARCHIVE,
    "hupa": SPANISH,
    "stanford": hall.S1,
}
US = 60_000_000
DAY = 1440 * US
STEPS = np.arange(-100, 1, dtype=np.int64) * 15 * US
EPOCH = datetime(2000, 1, 1)
MINIMUM = 76
WINDOWS = 32


@dataclass(frozen=True)
class Log:
    key: str
    t: np.ndarray
    glucose: np.ndarray
    repeated: np.ndarray

    def __post_init__(self):
        if (
            self.t.ndim != 1
            or self.t.dtype != np.int64
            or self.t.shape != self.glucose.shape
            or not len(self.t)
            or not (np.diff(self.t) > 0).all()
            or self.repeated.dtype != bool
            or self.t.shape != self.repeated.shape
            or not ((self.glucose >= 20) & (self.glucose <= 600)).all()
        ):
            raise ValueError("Expected a strictly ordered, unit-checked sensor log")


@dataclass(frozen=True)
class Panel:
    person: np.ndarray
    past: np.ndarray
    target: np.ndarray
    exact: np.ndarray
    unique: np.ndarray
    early: np.ndarray

    def __post_init__(self):
        n = len(self.person)
        if (
            self.past.shape != (n, 101)
            or self.target.shape != (n,)
            or self.person.shape != (n,)
        ):
            raise ValueError("One forecast per row")
        for a in [self.exact, self.unique, self.early]:
            if a.shape != (n,) or a.dtype != bool:
                raise ValueError("Mask for sensitivity analysis")

    def keep(self, mask):
        return Panel(*(getattr(self, k)[mask] for k in self.__dataclass_fields__))


def stamp(t):
    if not isinstance(t, datetime) or t.tzinfo is not None:
        raise ValueError("Expected a local time")
    delta = t - EPOCH
    return delta.days * DAY + delta.seconds * 1_000_000 + delta.microseconds


def series(key, rows, flow):
    merged = defaultdict(list)
    flow["records"] += 1
    for dt, value in rows:
        flow["rows"] += 1
        if (
            not isinstance(dt, datetime)
            or dt.tzinfo is not None
            or value is None
            or not (20 <= value <= 600)
        ):
            flow["invalid"] += 1
            continue
        merged[stamp(dt)].append(value)
    if not merged:
        flow["empty"] += 1
        return
    keys = sorted(merged)
    flow["times"] += len(keys)
    flow["duplicates"] += sum(len(a) - 1 for a in merged.values())
    values = [
        a[0] if len(a) == 1 else float(np.median(a)) for k in keys if (a := merged[k])
    ]
    yield Log(
        key,
        np.asarray(keys, dtype=np.int64),
        np.asarray(values, dtype=float),
        np.array([len(merged[k]) > 1 for k in keys]),
    )


def brno(directory, flow, download=False):
    root = Path(directory).resolve() / "but-cgm"
    filename = "SHA256SUMS.txt"
    manifest = br.verified(root, filename, br.MANIFEST, br.BRNO + filename, download)
    entries = {}
    for line in manifest.decode().splitlines():
        digest, path = line.split(maxsplit=1)
        if re.fullmatch(r"(\d{6})/\1_CGM\.csv", path):
            entries[path] = digest
    if not entries:
        raise ValueError("No sensor tables in manifest")

    def valid_rows(source):
        for dt, value in br.parse(source, ["Timestamp", "Glycemia"]):
            level = br.numeric(value)
            yield br.study.duke.date(dt), None if level is None else level * br.TO_MG_DL

    for path, digest in sorted(entries.items()):
        raw = br.verified(root, path, digest, br.BRNO + path, download)
        yield from series(path[:3], valid_rows(raw.decode("utf-8-sig")), flow)


def shanghai(directory, flow, download=False):
    data = sh.archive(directory, download)
    ids = set()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in sorted(z.namelist()):
            match = sh.RECORD.fullmatch(name)
            if not match or match[1] != "T2DM":
                continue
            ids.add(match[2])
            rows = sh.rows(z.read(name), name.endswith(".xlsx"))
            header = tuple(v.strip() for v in rows[0])
            if header == ("Date", "CGM", "CBG"):
                flow["no_units"] += 1
                continue
            if header != sh.HEADERS:
                raise ValueError("Unexpected glucose units")
            items = (
                (dt, float(glucose) if sh.number(glucose) else None)
                for dt, glucose, _ in rows[1:]
            )
            yield from series(match[2], items, flow)
    if (flow["records"] + flow["no_units"], len(ids)) != sh.EXPECTED["T2DM"]:
        raise ValueError("Shanghai archive structure changed")


def stanford(filename, flow, download=False):
    p = Path(filename).resolve()
    raw = br.verified(p.parent, p.name, hall.S1, hall.URL, download)
    groups = defaultdict(list)
    with gzip.open(io.BytesIO(raw), "rt", encoding="utf-8", newline="") as f:
        rows = csv.DictReader(f, delimiter="\t")
        if rows.fieldnames != hall.HEADER:
            raise ValueError("Stanford schema changed")
        for r in rows:
            key = r["subjectId"]
            if not key:
                flow["unassigned"] += 1
                continue
            groups[key].append(
                (
                    br.study.duke.date(r["DisplayTime"]),
                    br.study.duke.number(r["GlucoseValue"]),
                )
            )
    for key in sorted(groups):
        yield from series(key, groups.pop(key), flow)


def history(raw, flow):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="replace")
    lines = text.splitlines()
    start = next(i for i, v in enumerate(lines) if "Tipo de registro" in v)
    delim = max(("\t", ";", ","), key=lines[start].count)
    records = csv.reader(lines[start:], delimiter=delim)
    header = next(records)
    kind = header.index("Tipo de registro")
    if (header[kind - 1], header[kind + 1]) not in {
        ("Hora", "Histórico glucosa (mg/dL)"),
        ("Sello de tiempo del dispositivo", "Historial de glucosa mg/dL"),
    }:
        raise ValueError("Expected historical glucose in mg/dL")
    for row in records:
        if len(row) <= kind + 1 or row[kind] != "0" or not row[kind + 1]:
            flow["nonhistorical_or_empty"] += 1
            continue
        dt = row[kind - 1]
        pattern = (
            "%Y/%m/%d"
            if dt[:4].isdigit() and dt[4:5] == "/"
            else "%d-%m-%Y"
            if "-" in dt
            else "%d/%m/%y"
        )
        try:
            t = datetime.strptime(dt, pattern + " %H:%M")
        except ValueError:
            t = None
        yield t, br.numeric(row[kind + 1])


def hupa(filename, flow):
    path = Path(filename).resolve()
    if path.is_relative_to(sh.ROOT):
        raise ValueError("Use a private archive outside the checkout")
    with zipfile.ZipFile(path) as z:
        digest = sha256()
        files = defaultdict(list)
        for k in sorted(z.namelist()):
            if (
                "/Raw_Data/" not in k
                or "_free_style_sensor_" not in k
                or not k.endswith(".csv")
            ):
                continue
            if z.getinfo(k).file_size > 15_000_000:
                raise ValueError("Unexpected sensor file size")
            digest.update((sha256(z.read(k)).hexdigest() + " " + k + "\n").encode())
            files[k.split("/Raw_Data/")[1].split("/")[0]].append(k)
            flow["files"] += 1
        if digest.hexdigest() != SPANISH or flow["files"] != 27:
            raise ValueError("Use HUPA-UCM v1 with the original raw tables")
        for key, names in sorted(files.items()):
            yield from series(
                key, (row for k in names for row in history(z.read(k), flow)), flow
            )


def nearest(t, grid, tolerance):
    # Only the two immediate neighbours of a requested time are candidates.
    upper = np.searchsorted(t, grid)
    left = np.maximum(upper - 1, 0)
    right = np.minimum(upper, len(t) - 1)
    ix = np.where(abs(t[left] - grid) <= abs(t[right] - grid), left, right)
    return ix, abs(t[ix] - grid) <= tolerance


def history_slots(record, origins, counts):
    """A value outside the past-only window never contributes, even to selection."""
    t = record.t
    idx, valid = nearest(t, origins[:, None] + STEPS, 7 * US)
    if not (t[idx[:, -1]] == origins).all():
        raise ValueError("Only issue at stored observations")
    historical = valid[:, :95]
    n = historical.sum(1)
    runs = (
        np.lib.stride_tricks.sliding_window_view(historical, 4, axis=1).all(-1).sum(1)
    )
    delta = abs(np.diff(t[idx[:, 95:]], axis=1) - 15 * US)
    ok = np.ones(len(n), dtype=bool)
    for label, condition in (
        ("early_slots", n >= MINIMUM),
        ("early_runs", runs >= WINDOWS),
        ("latest_slots", valid[:, 95:].all(1)),
        ("recent_spacing", (delta <= 2 * US).all(1)),
    ):
        counts[label] += int((ok & ~condition).sum())
        ok &= condition
    counts["issued"] += int(ok.sum())
    past = np.where(valid[ok], record.glucose[idx[ok]], np.nan)
    clean = ~(valid[ok] & record.repeated[idx[ok]]).any(1)
    return ok, past, clean


def examples(record, flow, block=2048):
    t = record.t
    for chunk in range(0, len(t), block):
        at = t[chunk : chunk + block]
        ok, inputs, clean = history_slots(record, at, flow)
        if not ok.any():
            continue
        idx, keep = nearest(t, at[ok] + 15 * US, US)
        flow["missing_target"] += int((~keep).sum())
        if not keep.any():
            continue
        out = idx[keep]
        yield (
            inputs[keep],
            record.glucose[out],
            t[out] - at[ok][keep] == 15 * US,
            clean[keep] & ~record.repeated[out],
            t[out] - t[0] < 14 * DAY,
        )


def collect(logs, flow):
    owners = []
    chunks = []
    for record in logs:
        for row in examples(record, flow):
            owners.append((record.key, len(row[1])))
            chunks.append(row)
    people = sorted({name for name, _ in owners})
    if not people:
        raise ValueError("No valid sensor history")
    ids = {name: i for i, name in enumerate(people)}
    p = np.repeat([ids[x] for x, n in owners], [n for x, n in owners])
    panel = Panel(p, *(np.concatenate(a) for a in zip(*chunks, strict=True)))
    flow.update(people=len(ids), targets=len(p))
    if (
        flow["rows"] != flow["times"] + flow["duplicates"] + flow["invalid"]
        or flow["times"]
        != sum(
            flow[k]
            for k in (
                "early_slots",
                "early_runs",
                "latest_slots",
                "recent_spacing",
                "issued",
            )
        )
        or flow["issued"] != flow["missing_target"] + len(p)
    ):
        raise ValueError("Observation flow mismatch")
    return panel, dict(flow)


def read(site, source, download=False):
    flow = Counter()
    if site == "hupa":
        logs = hupa(source, flow)
    else:
        logs = {"stanford": stanford, "brno": brno, "shanghai": shanghai}[site](
            source, flow, download
        )
    return collect(logs, flow)
