"""Bath 547 paired visits. Only the derived summaries may leave local memory.

Carroll, University of Bath, 2018, CC BY 4.0. See OVERNIGHT_PROTOCOL.md.
"""

from __future__ import annotations

import hashlib
import math
import re
from io import BytesIO
from pathlib import Path

import numpy as np

DOI = "10.15125/bath-00547"
SHA256 = "ccd8f2b768f8b2298621cdc8749c10db70638af940d594c242e765d4c9d67613"
ARMS = ("HYPO", "RE")
COUNT = 16
T15 = tuple(range(15, 121, 15))
T30 = (15, 30, 60, 90, 120)
BLOOD = ("Baseline (day 4)", "PRE-biopsy (if applicable)", 0, *T30)
DENSE = ("Baseline (day 4)", "Pre-biopsy", 0, *T15)
DAYS = ("Day 4", "Day 5")
# Starting column (1-based in the spreadsheet), literal sampling headers.
SHEETS = {
    "weight": ("Body mass (kg)", 5, DAYS),
    "gravity": ("Urine specific gravity", 5, DAYS),
    "urine": ("Urine osmolality (mOsm.kg)", 2, DAYS),
    "heat": (
        "Weight loss from heat tent (kg)",
        2,
        ("Pre-weight (kg)", "Post-weight (kg)", "Weight loss (kg)"),
    ),
    "water": (
        "Water prescription day 4 (L)",
        2,
        ("Post-heat tent water prescription (L)",),
    ),
    "serum": ("Serum osmolality (mOsm.kg)", 2, BLOOD),
    "copeptin": ("Plasma copeptin (pmol.L)", 2, DENSE),
    "insulin": ("Serum insulin (pmol.L)", 2, BLOOD),
    "glucose": ("Serum glucose (mmol.L)", 2, DENSE),
}


def number(value):
    if type(value) not in (float, int):
        return np.nan
    if not math.isfinite(value):
        raise ValueError("Nonfinite cell")
    return float(value)


def align(rows, start, labels, n=COUNT):
    """Align by key, including when worksheet orders and offsets differ."""
    col = start - 1
    end = col + len(labels)
    if not rows or tuple(rows[0][col:end]) != labels:
        raise ValueError("Sampling headers changed")
    arms = {}
    arm = None
    for row in rows:
        k = str(row[0]).strip()
        if k in ("HYPO", "RE", "HYPOHYDRATION", "REHYDRATION"):
            arm = "HYPO" if k.startswith("HYPO") else "RE"
            if arm in arms:
                raise ValueError("Duplicate policy")
            arms[arm] = {}
        elif re.fullmatch(r"HP\d{1,3}", k):
            if arm is None or k in arms[arm] or len(row) < end:
                raise ValueError("Bad participant row")
            arms[arm][k] = [number(v) for v in row[col:end]]
    if (
        set(arms) != set(ARMS)
        or len(arms["RE"]) != n
        or arms["HYPO"].keys() != arms["RE"].keys()
    ):
        raise ValueError("Mismatched visit pairs")
    keys = tuple(sorted(arms["RE"]))
    out = np.array([[arms[a][k] for a in ARMS] for k in keys])
    return keys, out


def validate(x):
    if set(x) != set(SHEETS):
        raise ValueError("Unexpected sheets")
    for name, (_, _, labels) in SHEETS.items():
        a = x[name]
        if a.shape != (COUNT, 2, len(labels)) or np.isinf(a).any():
            raise ValueError("Unexpected shape or nonfinite value")
    pre, post, listed = x["heat"].transpose(2, 0, 1)
    dose = 1000 * x["water"][:, :, 0] / pre
    # The loss column disagrees with pre minus post in one visit by 1/30 kg.
    # Only pre and post are used in the pre-specified formula.
    discrepancy = np.abs(pre - post - listed)
    if not (
        np.isfinite(x["heat"]).all()
        and (pre > 40).all()
        and (post > 40).all()
        and (pre >= post).all()
        and np.max(discrepancy) < 0.034
        and np.count_nonzero(discrepancy > 1e-7) == 1
    ):
        raise ValueError("Unexpected pre/post mass")
    if not (
        np.all((dose[:, 0] > 2.8) & (dose[:, 0] < 3.3))
        and np.all((dose[:, 1] > 30) & (dose[:, 1] < 60))
    ):
        raise ValueError("Unexpected prescription units")
    if not (np.isfinite(x["weight"]).all() and np.min(x["weight"]) > 40):
        raise ValueError("Morning weight required")
    if not np.isfinite(x["urine"][:, :, 1]).all():
        raise ValueError("Day 5 primary endpoint missing")
    return x


def load(path):
    source = Path(path).resolve()
    if source.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Keep the original file outside this checkout")
    raw = source.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA256:
        raise ValueError("Unrecognized Bath 547 workbook")
    import openpyxl

    book = openpyxl.load_workbook(BytesIO(raw), read_only=True, data_only=True)
    try:
        x = {}
        reference = None
        for key, (sheet, start, headers) in SHEETS.items():
            rows = list(
                book[sheet].iter_rows(
                    max_col=start - 1 + len(headers), values_only=True
                )
            )
            names, x[key] = align(rows, start, headers)
            if reference is None:
                reference = names
            if reference != names:
                raise ValueError("Keys differ between sheets")
    finally:
        book.close()
    return validate(x)


def gap(a):
    return a[:, 1] - a[:, 0]


def construct(x):
    """Return one row per person. Each target has both visits in that row."""
    pre, post, _ = x["heat"].transpose(2, 0, 1)
    kg = x["weight"]
    dose = 1000 * x["water"][:, :, 0] / pre
    loss = 1000 * (pre - post) / pre
    morning = {
        "mass_percent": 100 * (kg[:, :, 1] / kg[:, :, 0] - 1),
        "mass_kg": kg[:, :, 1] - kg[:, :, 0],
    }
    for name in ("urine", "gravity", "serum", "glucose", "insulin", "copeptin"):
        a = x[name]
        # The optional pre-biopsy sample never enters a fitted target.
        end = 1 if name in ("urine", "gravity") else 2
        morning[name] = a[:, :, end]
        morning[name + "_change"] = a[:, :, end] - a[:, :, 0]
    z = np.stack(
        [
            gap(morning[k]) / scale
            for k, scale in zip(
                ("urine", "serum", "mass_percent"), (400, 5, 2), strict=True
            )
        ],
        axis=1,
    )
    challenge = {name: x[name][:, :, 3:] for name in ("glucose", "serum", "insulin")}
    return {
        "dose": dose,
        "loss": loss,
        "x": gap(dose) / 40,
        "h": gap(loss) / 10,
        "morning": morning,
        "z": z,
        "challenge": challenge,
    }
