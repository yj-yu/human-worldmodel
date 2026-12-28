"""Read three channels from the frozen CC BY 4.0 treadmill release.

Pequera et al., Mendeley Data v1. See ANCHOR_GAS_PROTOCOL.md. Neither
the archive nor any workbook, filename or participant key is exported.
"""

from __future__ import annotations

from hashlib import sha256
from io import BytesIO
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

SOURCE = {
    "doi": "10.17632/vmwrtj29kr.1",
    "files": 42,
    "matching": 41,
    "codes": 6,
    "timed": 6917,
    "sha256": "b483cd7e258ad10af6b9ed4405f124220f32fd6b48ebf5533a68163c5188aeaa",
}
COLUMNS = {"J": ("t", "s"), "O": ("VO2", "mL/min"), "P": ("VCO2", "mL/min")}


def elapsed(value):
    if isinstance(value, str):
        if not re.fullmatch(r"\d{2}:[0-5]\d", value):
            raise ValueError("Expected mm:ss")
        return int(value[:2]) * 60 + int(value[3:])
    sec = float(value) * 86400
    if not 0 <= sec < 86400 or abs(sec - round(sec)) > 1e-5:
        raise ValueError("Expected a whole number of elapsed seconds")
    return round(sec)


def contents(archive):
    """Pin workbook bytes even when the archive service changes ZIP metadata."""
    records = []
    with ZipFile(archive) as zipped:
        files = [f for f in zipped.infolist() if f.filename.lower().endswith(".xlsx")]
        if len(files) != SOURCE["files"] or sum(f.file_size for f in files) > 32_000_000:
            raise ValueError("Unexpected archive size or workbook count")
        for f in files:
            raw = zipped.read(f)
            records.append((sha256(raw).hexdigest(), f.filename, raw))
    records.sort()
    digest = sha256("".join(key for key, _, _ in records).encode("ascii")).hexdigest()
    if digest != SOURCE["sha256"]:
        raise ValueError("Workbook release changed")
    return records


def workbook(raw):
    """Keep only J, O, P from sheet1 after validating their headers and units."""
    with ZipFile(BytesIO(raw)) as book:

        def document(leaf):
            item = book.getinfo("xl/" + leaf + ".xml")
            if item.file_size > 16_000_000:
                raise ValueError("Worksheet too large")
            return ET.fromstring(book.read(item))

        shared = document("sharedStrings")
        sheet = document("worksheets/sheet1")

    def value(node):
        v = node.findtext("{*}v")
        if v is None:
            return None
        if node.get("t") == "s":
            return "".join(shared[int(v)].itertext())
        if node.get("t", "n") != "n" or node.find("{*}f") is not None:
            raise ValueError("Unexpected or calculated field")
        return float(v)

    def row_values(row):
        return {
            col: value(node)
            for node in row.findall("{*}c")
            if (col := re.sub(r"[0-9]+$", "", node.get("r", ""))) in COLUMNS
        }

    header = {}
    rows = []
    for row in sheet.findall(".//{*}sheetData/{*}row"):
        n = int(row.get("r"))
        if n < 3:
            header[n] = row_values(row)
            continue
        if any(tuple(header.get(i, {}).get(k) for i in (1, 2)) != v for k, v in COLUMNS.items()):
            return None
        if n == 3:
            continue
        data = row_values(row)
        if data.get("J") is None:
            continue
        rows.append([elapsed(data["J"]), data.get("O"), data.get("P"), np.nan, np.nan, np.nan])
    if not rows:
        raise ValueError("No clocked observations")
    return np.array(rows, dtype=float)


def read(path: Path):
    files = []
    groups = {}
    for _, name, raw in contents(path):
        data = workbook(raw)
        if data is None:
            continue
        key = re.match(r"^([sS]\d+)\b", Path(name).stem)
        if key is None:
            raise ValueError("Missing within-study grouping code")
        code = groups.setdefault(key[1].lower(), len(groups))
        files.append((code, data))
    if (len(files), len(groups), sum(len(d) for _, d in files)) != (
        SOURCE["matching"],
        SOURCE["codes"],
        SOURCE["timed"],
    ):
        raise ValueError("Unexpected eligible treadmill records")
    return files
