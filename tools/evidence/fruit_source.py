"""Read the public Bath crossover without exporting any individual data.

See FRUIT_TRANSFER_PLAN.md for eligibility, units and the fixed visit grid.
"""

from __future__ import annotations

import io
import os
import zipfile
from hashlib import sha256
from pathlib import Path
from urllib.request import urlopen

import numpy as np

PLAN = "ba3a2f5dc0010c325d88e320d11146d910d0defe"
LOCK = "95ad43391840d0e9df4fae437217e0521278941b"
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
URL = "https://data.mendeley.com/public-api/zip/3m82byt9s3/download/1"
WORKBOOK = "a22025f49f3f60fd580456003e9b9c9890f4a835040837c24fa1b3eac9402023"
SIZE = 62923
BOUNDS = 512 * 1024
METER = (0, 15, 30, 45, 60, 90, 120)
SENSOR = tuple(range(0, 121, 15))
PEOPLE = 15
FACTOR = 18.0156
# Available carbohydrate (g), fibre (g), fructose/glucose and planned minutes.
# Table 1 and rounded group durations from Hutchins et al. (2025).
FOODS = {
    "CONTROL": (50, 0, 0, 3),
    "PRODUCT": (50, 5, 1.8, 2),
    "SLOW": (50, 5, 1.8, 30),
    "DOSE": (30, 4, 1.8, 2),
    "FIBRE": (50, 10, 1.8, 3),
    "WHOLE": (50, 5, 1.2, 7),
    "BLEND": (50, 5, 1.2, 4),
}
PAIRS = (
    ("SLOW", "PRODUCT"),
    ("DOSE", "PRODUCT"),
    ("FIBRE", "PRODUCT"),
    ("CONTROL", "PRODUCT"),
    ("WHOLE", "PRODUCT"),
    ("BLEND", "WHOLE"),
)


def verify(raw):
    if len(raw) > BOUNDS:
        raise ValueError("Unexpected archive size")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        files = z.infolist()
        if (
            len(files) != 1
            or files[0].file_size != SIZE
            or not files[0].filename.lower().endswith(".xlsx")
        ):
            raise ValueError("Unexpected archive content")
        workbook = z.read(files[0])
    if sha256(workbook).hexdigest() != WORKBOOK:
        raise ValueError("Workbook differs from locked version")
    return workbook


def archive(directory, download=False):
    base = Path(directory).resolve()
    dest = base / "fruit.zip"
    if base.is_relative_to(ROOT) or dest.resolve().is_relative_to(ROOT):
        raise ValueError("Store the archive outside this checkout")
    if dest.is_file():
        if dest.stat().st_size > BOUNDS:
            raise ValueError("Unexpected archive size")
        return verify(dest.read_bytes())
    if not download:
        raise FileNotFoundError(
            "Pass --download or supply fruit.zip in a private directory"
        )
    with urlopen(URL, timeout=90) as f:
        raw = f.read(BOUNDS + 1)
    workbook = verify(raw)
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(dest, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as out:
        out.write(raw)
    return workbook


def columns(rows):
    # Zero based. Do not take capillary 75 or 105 even if cells look numeric.
    meter = tuple(12 + 4 * (t // 15) for t in METER)
    sensor = tuple(47 + t // 5 for t in SENSOR)
    times, names, units = rows
    if names[1] != "Participant ID" or names[6] != "Condition":
        raise ValueError("Wrong visit keys")
    for source, ix, grid, start in (
        ("Capillary mean", meter, METER, 2),
        ("CGM", sensor, SENSOR, 0),
    ):
        for k, t in zip(ix, grid, strict=True):
            if (
                " ".join(str(names[k]).split()) != source
                or units[k] != "mmol/L"
                or times[k - start] != f"{t} min"
            ):
                raise ValueError("Wrong clock, channel or unit")
    return meter, sensor


def measure(rows, headers):
    """Validate all projected columns and return two anonymous rectangular tensors."""
    meter, sensor = columns(headers)
    n = len(FOODS)
    b = np.full((PEOPLE, n, len(meter)), np.nan)
    s = np.full((PEOPLE, n, len(sensor)), np.nan)
    people = {}

    def readings(row, selection):
        values = [row[i] for i in selection]
        if not all(type(v) in (int, float) and 20 <= v * FACTOR <= 600 for v in values):
            raise ValueError("Unexpected or missing glucose reading")
        return np.array(values, dtype=float) * FACTOR

    for row in rows:
        key, food = row[1], row[6]
        if key is None and food is None and all(row[i] is None for i in meter + sensor):
            continue
        if type(key) is not int or food not in FOODS:
            raise ValueError("Missing participant or unknown trial condition")
        p = people.setdefault(key, len(people))
        c = tuple(FOODS).index(food)
        if p >= PEOPLE or np.isfinite(b[p, c, 0]):
            raise ValueError("Extra participant or duplicate visit")
        b[p, c] = readings(row, meter)
        s[p, c] = readings(row, sensor)
    if not np.isfinite(b).all() or not np.isfinite(s).all():
        raise ValueError("Incomplete crossover")
    return b, s


def read(directory, download=False):
    from openpyxl import load_workbook

    book = load_workbook(
        io.BytesIO(archive(directory, download)),
        read_only=True,
        data_only=True,
        keep_links=False,
    )
    try:
        if len(book.worksheets) != 1:
            raise ValueError("Workbook layout changed")
        rows = book.worksheets[0].iter_rows(min_row=2, max_col=72, values_only=True)
        headers = tuple(next(rows) for _ in range(3))
        return measure(rows, headers)
    finally:
        book.close()
