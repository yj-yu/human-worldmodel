"""Select the three glucose measurement columns of the pinned Shanghai release.

Only aggregate counts and anonymous arrays are returned. Workbooks stay inside
a verified archive in a private directory. Never log source rows or paths.
"""

from __future__ import annotations

import io
import os
import re
import warnings
import zipfile
from collections import Counter
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import sensor_gap_model as model
else:
    import sensor_gap_model as model

ARCHIVE = "5ea3d97d189edc38de69a73ab5a7b653085c5cda4691b2eabe2a474295e0d05e"
URL = "https://ndownloader.figshare.com/files/38259264"
SIZE = 3418039
HEADERS = ("Date", "CGM (mg / dl)", "CBG (mg / dl)")
EXPECTED = {"T1DM": (16, 12), "T2DM": (109, 100)}
RECORD = re.compile(r"[^/]+/Shanghai_(T[12]DM)/([0-9]{4})_[0-9]_[0-9]{8}\.xlsx?")
ROOT = Path(__file__).resolve().parents[2]


def archive(directory, download=False):
    place = Path(directory).resolve()
    path = place / "data.zip"
    if place.is_relative_to(ROOT) or path.is_symlink():
        raise ValueError("Keep the source outside the checkout")
    if path.exists():
        with path.open("rb") as f:
            data = f.read(SIZE + 1)
    elif download:
        with urlopen(URL, timeout=90) as request:
            data = request.read(SIZE + 1)
    else:
        raise FileNotFoundError(
            "Supply data.zip or pass --download after reviewing the source terms"
        )
    if len(data) != SIZE or sha256(data).hexdigest() != ARCHIVE:
        raise ValueError("Different Shanghai release")
    if not path.exists():
        place.mkdir(mode=0o700, parents=True, exist_ok=True)
        with os.fdopen(
            os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb"
        ) as f:
            f.write(data)
    return data


def rows(data, modern):
    # Open in memory after the archive digest is checked. Read no summary files.
    if modern:
        import openpyxl

        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            book = openpyxl.load_workbook(
                io.BytesIO(data), read_only=True, data_only=True, keep_links=False
            )
            try:
                if len(book.worksheets) != 1:
                    raise ValueError("Unexpected worksheet count")
                return list(book.worksheets[0].iter_rows(max_col=3, values_only=True))
            finally:
                book.close()
    import xlrd

    book = xlrd.open_workbook(file_contents=data, on_demand=True, logfile=io.StringIO())
    try:
        if book.nsheets != 1:
            raise ValueError("Unexpected worksheet count")
        sheet = book.sheet_by_index(0)
        return [
            tuple(
                xlrd.xldate_as_datetime(c.value, book.datemode)
                if c.ctype == xlrd.XL_CELL_DATE
                else None
                if c.ctype in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK)
                else c.value
                for c in sheet.row_slice(i, 0, 3)
            )
            for i in range(sheet.nrows)
        ]
    finally:
        book.release_resources()


def number(value):
    return type(value) in (int, float) and 20 <= value <= 600


def measure(sheet, person, record, counts, unitless=False):
    header = tuple(v.strip() for v in sheet[0])
    if header not in (HEADERS, ("Date", "CGM", "CBG")):
        raise ValueError("Unexpected time or device columns")
    omitted = header != HEADERS and not unitless
    counts["records"] += 1
    counts["unitless_records"] += int(header != HEADERS)
    pairs = []
    history = {}
    start = last = None
    for stamp, s, b in sheet[1:]:
        if stamp is None and s is None and b is None:
            counts["empty_rows"] += 1
            continue
        if not isinstance(stamp, datetime) or (last is not None and stamp <= last):
            raise ValueError("Unordered, duplicate or missing clock")
        if start is None:
            start = stamp
        last = stamp
        minute, remainder = divmod((stamp - start).total_seconds(), 60)
        if remainder:
            raise ValueError("Unexpected timestamp resolution")
        t = int(minute)
        counts["timed_rows"] += 1
        if number(s):
            history[t] = float(s)
        if b is None or s is None:
            continue
        counts["observed_pairs"] += 1
        if omitted:
            counts["no_unit"] += 1
        elif not number(s) or not number(b):
            counts["range"] += 1
        elif t - 15 not in history:
            counts["no_prior_sensor"] += 1
        else:
            pairs.append((t, float(s), float(b), history[t - 15]))
    if not pairs:
        return None
    counts["paired_records"] += 1
    counts["eligible"] += len(pairs)
    t, s, b, previous = np.asarray(pairs, dtype=float).T
    return model.Visit(
        person,
        record,
        t,
        s,
        previous,
        b,
        np.asarray([history.get(m + 15, np.nan) for m in t]),
    )


def read(directory, group, download=False, *, unitless=False):
    if group not in EXPECTED or (group == "T1DM" and unitless):
        raise ValueError("Unknown cohort or sensitivity")
    counts = Counter()
    people = {}
    visits = []
    with zipfile.ZipFile(io.BytesIO(archive(directory, download))) as source:
        for path in sorted(source.namelist()):
            match = RECORD.fullmatch(path)
            if not match or match[1] != group:
                continue
            index = people.setdefault(match[2], len(people))
            data = rows(source.read(path), path.endswith(".xlsx"))
            visit = measure(data, index, counts["records"], counts, unitless)
            if visit is not None:
                visits.append(visit)
    counts["people"] = len(people)
    counts["paired_people"] = len({v.person for v in visits})
    if (counts["records"], len(people)) != EXPECTED[group]:
        raise ValueError("Unexpected recording manifest")
    if (
        counts["eligible"]
        + sum(counts[k] for k in ("range", "no_unit", "no_prior_sensor"))
        != counts["observed_pairs"]
    ):
        raise ValueError("Inconsistent exclusions")
    return model.concat(visits), dict(counts)
