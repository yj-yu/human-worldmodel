"""Read only selected numeric columns of the locked Brazilian trial release.

Kimura-Medorima & Sposito, REDU v1, doi:10.25824/REDU/7IB3LY,
CC BY-NC 4.0. Non-commercial research. Use the file outside this tree.
Only cohort-level diagnostics are intended to leave the process.
"""

from __future__ import annotations

import hashlib
import io
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile, is_zipfile

import numpy as np

DOI = "10.25824/REDU/7IB3LY"
SIZE = 963302
SHA = "40ff085e4cd687175f7b5dd89436850b883a8cbc8ee990bb44ec57be097fdc2b"
ROOT = Path(__file__).resolve().parents[2]
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
N = 96
BASE = {
    0: "rdzgrou",
    2: "Ageyears",
    12: "dm_duration",
    27: "Altura_Metro",
    123: "BMIkgm2D0",
    301: "FastingbloodglucosemgdLD0",
    384: "Gendermale",
    385: "genero",
    395: "Glicose_pre",
    409: "grupo",
    411: "HbA1c_pre",
    413: "HbA1cD0",
    432: "idade",
    441: "IMC_Pre",
    662: "Peso_Pre_g",
}


def verified(path: Path):
    path = path.resolve(strict=True)
    if path.is_relative_to(ROOT) or not path.is_file():
        raise ValueError("Keep the trial workbook outside this repository")
    if path.stat().st_size > 3_000_000 or not is_zipfile(path):
        raise ValueError("Expected the pinned REDU file or archive")
    content = path.read_bytes()
    if len(content) != SIZE:
        with ZipFile(io.BytesIO(content)) as outer:
            members = [
                i
                for i in outer.infolist()
                if i.file_size == SIZE and i.filename.lower().endswith(".xlsx")
            ]
            if len(members) != 1:
                raise ValueError("Expected a single trial workbook")
            content = outer.read(members[0])
    if len(content) != SIZE or hashlib.sha256(content).hexdigest() != SHA:
        raise ValueError("Unexpected ADDENDA-BHS2 release")
    return content


def _letter(idx):
    a, s = idx + 1, ""
    while a:
        a, r = divmod(a - 1, 26)
        s = chr(65 + r) + s
    return s


def _numeric(value):
    if value in ("", "."):
        return np.nan
    if not re.fullmatch(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?", value):
        raise ValueError("Non-numeric value in selected column")
    x = float(value)
    if not np.isfinite(x):
        raise ValueError("Non-finite measurement")
    return x


def _columns(path, columns):
    """Accept only the checksum-pinned v1 sheet. Never evaluate formulas."""
    keys = {_letter(i): i for i in columns}
    out = {j: np.full(N, np.nan) for j in columns}
    with (
        ZipFile(io.BytesIO(verified(path))) as book,
        book.open("xl/worksheets/sheet1.xml") as xml,
    ):
        n = 0
        for _, row in ET.iterparse(xml, events=("end",)):
            if row.tag != NS + "row":
                continue
            n += 1
            if n > N + 1 or row.get("r") != str(n):
                raise ValueError("Unexpected row sequence")
            seen = set()
            for c in row.iterfind(NS + "c"):
                ref = c.get("r")
                j = keys.get(ref.rstrip("0123456789"))
                if j is None:
                    continue
                if (
                    j in seen
                    or c.find(NS + "f") is not None
                    or c.get("t", "n") not in ("inlineStr", "n", "e")
                ):
                    raise ValueError("Unexpected column type or duplicate cell")
                seen.add(j)
                if c.get("t") == "e":
                    if n == 1:
                        raise ValueError("Heading is an Excel error")
                    continue  # Missing. Never parse a cached error as a number.
                key = NS + "is/" + NS + "t" if c.get("t") == "inlineStr" else NS + "v"
                value = (c.findtext(key) or "").strip()
                if n == 1:
                    if value != columns[j]:
                        raise ValueError("Column header mismatch")
                else:
                    out[j][n - 2] = _numeric(value)
            if n == 1 and len(seen) != len(columns):
                raise ValueError("Missing heading")
            row.clear()
    if n != N + 1:
        raise ValueError("Unexpected study size")
    return out


def baseline(path):
    return _profiles(_columns(path, BASE))


def _profiles(c):
    for i, j in [(2, 432), (123, 441), (301, 395), (384, 385), (411, 413)]:
        if not np.array_equal(c[i], c[j], equal_nan=True):
            raise ValueError("Duplicate baseline columns disagree")
    if any(np.isnan(c[i]).any() for i in set(BASE) - {12, 301, 395}):
        raise ValueError("Required baseline missing")
    if not (
        np.array_equal(2 - c[0], c[409])
        and np.isin(c[0], [0, 1]).all()
        and np.isin(c[384], [1, 2]).all()
    ):
        raise ValueError("Unexpected assignment or recorded sex coding")
    kg = c[662] / 1000
    if not np.all((c[27] > 0) & (np.abs(kg / c[27] ** 2 - c[123]) < 0.01)):
        raise ValueError("Check body mass units against height and BMI")
    # Match the 96-person paper, Table 1. Do not infer from the
    # order of the groups or use the larger 97-person report instead.
    active = c[0] == 1
    female = c[384] == 2
    for m, size, male, h, fpg in (
        (active, 47, 28, 7.8, 165),
        (~active, 49, 30, 7.9, 169),
    ):
        if (
            m.sum(),
            (~female & m).sum(),
            np.median(c[2][m]),
            np.median(c[411][m]),
            np.nanmedian(c[301][m]),
        ) != (size, male, 59, h, fpg):
            raise ValueError("Baseline does not match substudy assignment")
    return {
        "active": active,
        "age": c[2],
        "female": female,
        "duration": c[12],
        "kg": kg,
        "bmi": c[123],
        "a1c": c[411],
        "fpg": c[301],
    }
