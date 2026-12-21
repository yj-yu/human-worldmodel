"""Versioned extraction of four follow-ups from Neto, Figshare v1.

See BREAKS_PROTOCOL.md. Return arrays only locally, never person identifiers.
Rows are matched by the workbook's numeric ordering. The moderate SBP label
column is deliberately not selected. Check alignment by the MAP identity.
"""

from __future__ import annotations

import hashlib
import math
import re
from io import BytesIO
from pathlib import Path

import numpy as np

DOI = "10.6084/m9.figshare.32736966.v1"
SHA256 = "72bc0f40c13bc6a93bed836f1c42dc3a0530d20375c15654e35be76ef8f18fc6"
ARM = ("Control", "Light", "Moderate")
HOURS = (0, 1, 2, 3)
COUNT = 21
SITES = ("Right Thigh", "Left Thigh", "Left Calf", "Right Calf")


def block(sheet, row, col):
    return [
        list(r)
        for r in sheet.iter_rows(
            min_row=row,
            max_row=row + COUNT - 1,
            min_col=col,
            max_col=col + len(HOURS) - 1,
            values_only=True,
        )
    ]


def numeric(rows):
    def read(cell):
        if type(cell) is str and re.fullmatch(r"-?[0-9]+\.[0-9]+", cell.strip()):
            cell = float(cell.strip())
        if type(cell) not in (int, float) or not math.isfinite(cell):
            raise ValueError("Missing or ambiguous workbook value")
        return cell

    return np.array([[read(c) for c in row] for row in rows], dtype=float)


def check_keys(sheet, start, column):
    keys = list(
        sheet.iter_rows(
            min_row=start,
            max_row=start + COUNT - 1,
            min_col=column,
            max_col=column,
            values_only=True,
        )
    )
    if keys != [(i,) for i in range(1, COUNT + 1)]:
        raise ValueError("Participant ordering differs across visits")


def check_times(sheet, row, col):
    if tuple(sheet.cell(row, col + i).value for i in HOURS) != HOURS:
        raise ValueError("Workbook hours changed")


def signals(sheet):
    values = []
    for arm, col in zip(ARM, (2, 8, 14), strict=True):
        if sheet.cell(2, col).value != arm:
            raise ValueError("Unknown visit label")
        check_times(sheet, 2, col + 1)
        if not (sheet.title == "SBP" and arm == "Moderate"):
            check_keys(sheet, 4, col)
        values.append(numeric(block(sheet, 4, col + 1)))
    return np.stack(values, axis=1)


def skin(sheet):
    values = []
    for arm, row in zip(ARM, (1, 27, 53), strict=True):
        if sheet.cell(row, 2).value != arm:
            raise ValueError("Skin visit order changed")
        check_keys(sheet, row + 4, 1)
        sites = []
        for name, col in zip(SITES, (2, 7, 12, 17), strict=True):
            if str(sheet.cell(row + 2, col).value).strip() != name:
                raise ValueError("Skin measurement site changed")
            check_times(sheet, row + 3, col)
            sites.append(numeric(block(sheet, row + 4, col)))
        values.append(np.stack(sites))
    measurements = np.stack(values, axis=2)
    return measurements[:2].mean(0), measurements[2:].mean(0)


def aligned(sbp, dbp, mean):
    if sbp.shape != dbp.shape or sbp.shape != mean.shape or sbp.shape != (COUNT, 3, 4):
        raise ValueError("Unexpected pressure measurements")
    consistent = np.abs(mean - (sbp + 2 * dbp) / 3) <= 1
    counts = consistent.sum(axis=(0, 2))
    return {
        "tested_per_arm": COUNT * 4,
        "within_one_mmHg": counts.tolist(),
        "include_sbp": bool((counts >= 0.95 * COUNT * 4).all()),
    }


def load(path: Path):
    import openpyxl

    if path.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Keep research inputs outside the repository")
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Expected version 1 data file from Figshare")
    book = openpyxl.load_workbook(BytesIO(raw), data_only=True, read_only=True)
    try:
        values = {s.lower(): signals(book[s]) for s in ("HR", "SBP", "DBP", "MAP")}
        values["thigh"], values["calf"] = skin(book["Termography"])
    finally:
        book.close()
    agreement = aligned(values["sbp"], values["dbp"], values["map"])
    if not agreement["include_sbp"]:
        del values["sbp"]
    return values, agreement
