"""Read the twelve verified workbooks of final 2024 AirKorea observations.

The workbook parser streams XML. No Excel engine or locally extracted copies
are required. The monitoring archive stays outside the repository.
"""

from __future__ import annotations

import hashlib
import io
import math
import re
import statistics
import subprocess
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree as ET

if __package__:
    from . import room_air_data as air
else:
    import room_air_data as air

SHA = "4520ac843ee80097fe0a9f6c1bcf1022f5fef86fb9a1651ecdc055c38b667f16"
PAGE = "https://www.airkorea.or.kr/web/last_amb_hour_data"
URL = "https://www.airkorea.or.kr/jfile/readDownloadFile.do?fileId=1657eebba9237&fileSeq=24"
START = datetime(2024, 1, 1)
CUT = datetime(2024, 2, 1)
END = datetime(2025, 1, 1)
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
ROW = NS + "row"
VALUE = NS + "v"
HEADER = {
    "A": "지역",
    "B": "망",
    "C": "측정소코드",
    "E": "측정일시",
    "J": "PM10",
    "K": "PM25",
}


def verify(path: Path):
    with path.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SHA:
            raise ValueError("Unexpected AirKorea 2024 archive SHA-256")


def download(directory: Path) -> Path:
    if directory.resolve().is_relative_to(air.ROOT):
        raise ValueError("Select a data folder outside the repository")
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "2024.zip"
    if not path.exists():
        # Use a sibling partial so an interrupted request can never be
        # confused with a verified archive on the next run.
        part = directory / "2024.zip.part"
        with part.open("wb") as out:
            subprocess.run(
                [
                    "curl",
                    "--silent",
                    "--show-error",
                    "--fail",
                    "--location",
                    "--proto",
                    "=https",
                    "--max-time",
                    "360",
                    "--max-filesize",
                    "360000000",
                    URL,
                ],
                check=True,
                stdout=out,
            )
        verify(part)
        part.rename(path)
    verify(path)
    return path


def slot(value: str, month: int) -> datetime:
    """Label 2024013124 denotes the last hourly slot of 31 January."""
    if not re.fullmatch(r"2024[0-9]{6}", value):
        raise ValueError("Invalid reporting label")
    m, d, h = int(value[4:6]), int(value[6:8]), int(value[8:])
    if m != month or not 1 <= h <= 24:
        raise ValueError("Unexpected month or end hour")
    return datetime(2024, m, d, h - 1)


def value(cell, strings):
    s = cell.findtext(VALUE)
    if s is None:
        return ""
    kind = cell.get("t", "n")
    if kind == "s":
        return strings[int(s)]
    if kind != "n":
        raise ValueError("Unexpected cell type")
    return s


def rows(workbook: bytes, month: int, counters: Counter):
    with zipfile.ZipFile(io.BytesIO(workbook)) as book:
        sheets = [
            p
            for p in book.namelist()
            if re.fullmatch(r"xl/worksheets/sheet[0-9]+\.xml", p)
        ]
        if sheets != ["xl/worksheets/sheet1.xml"]:
            raise ValueError("Expected one observation sheet")
        strings = [
            "".join(x.itertext())
            for x in ET.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        with book.open(sheets[0]) as data:
            header = False
            for _, r in ET.iterparse(data, events=("end",)):
                if r.tag != ROW:
                    continue
                if not header:
                    cells = {c.get("r")[0]: value(c, strings) for c in r}
                    if any(cells.get(k) != v for k, v in HEADER.items()):
                        raise ValueError("Unexpected AirKorea column names")
                    header = True
                    r.clear()
                    continue
                if not len(r) or not r[0].get("r").startswith("A"):
                    raise ValueError("Missing station region")
                counters["national_rows"] += 1
                region = value(r[0], strings).strip()
                if region.startswith("서울 "):
                    counters["seoul_rows"] += 1
                    cells = {
                        c.get("r")[0]: value(c, strings)
                        for c in r
                        if c.get("r")[0] in HEADER
                    }
                    if cells["B"].strip() == "도시대기":
                        yield (
                            slot(cells["E"], month),
                            region[3:].strip(),
                            cells["C"].strip(),
                            cells.get("K", "").strip(),
                            cells.get("J", "").strip(),
                        )
                r.clear()
            if not header:
                raise ValueError("Empty worksheet")


def aggregate(observations, counters):
    readings = defaultdict(lambda: defaultdict(list))
    seen = set()
    districts = set()
    sites = set()
    times = set()
    for t, district, site, pm25, pm10 in observations:
        if not district or not site or (t, site) in seen:
            raise ValueError("Invalid or duplicate site-hour")
        seen.add((t, site))
        times.add(t)
        districts.add(district)
        sites.add(site)
        if not pm25 or not pm10:
            counters["missing"] += 1
            continue
        fine, total = float(pm25), float(pm10)
        if not (0 <= fine < math.inf and 0 <= total < math.inf):
            counters["invalid"] += 1
            continue
        if fine > total:
            counters["inversions"] += 1
            continue
        readings[t][district].append(fine)
    table = {}
    for t, groups in readings.items():
        counters["district_hours_multiple"] += sum(len(x) > 1 for x in groups.values())
        if len(groups) >= 20:
            table[t] = air.summarize([statistics.mean(x) for x in groups.values()])
    return table, {
        "page": PAGE,
        "archive_sha256": SHA,
        "national_rows": counters["national_rows"],
        "seoul_rows": counters["seoul_rows"],
        "seoul_urban_rows": len(seen),
        "hours": len(times),
        "districts": len(districts),
        "sites": len(sites),
        "district_hours_multiple": counters["district_hours_multiple"],
        "missing": counters["missing"],
        "invalid": counters["invalid"],
        "pm25_above_pm10_excluded": counters["inversions"],
        "hours_with_at_least_20_districts": len(table),
    }


def read(path: Path, verbose=False):
    verify(path)
    totals = Counter()

    def months():
        with zipfile.ZipFile(path) as archive:
            members = [n for n in archive.namelist() if n.endswith(".xlsx")]
            if len(members) != 12:
                raise ValueError("Expected twelve monthly workbooks")
            for i in range(1, 13):
                name = f"2024/2024년 {i}월.xlsx"
                if verbose:
                    print("Reading", name, flush=True)
                yield from rows(archive.read(name), i, totals)

    table, counts = aggregate(months(), totals)
    if counts["districts"] != 25:
        raise ValueError("Unexpected district coverage")
    return table, counts
