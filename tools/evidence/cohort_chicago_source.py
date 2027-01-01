"""Read the UIC mHealth release with explicit month limits and no identifier output.

Sharp et al. 2023. doi:10.25417/uic.24002007.v1. Use only the public
release outside this checkout. The baseline gate reads no follow-up file.
Study IDs are discarded after the validated in-memory join.
"""

from __future__ import annotations

import csv
import hashlib
import io
from pathlib import Path

import numpy as np

DOI = "10.25417/uic.24002007.v1"
N = 221
COHORT = (52527, "f53a7dda6c1ea9072e0d4b1ee2d5a93830b6d7b48438ea851273cbb82e6cc877")
VISITS = (206074, "1ae8cb3bf920e1429d06c65bc832775c5df35d223978c03b97c31a41e6f1698a")
ROOT = Path(__file__).resolve().parents[2]
FIELDS = {
    "age": "age",
    "duration": "diab_duration",
    "bmi": "bmi",
    "adherence": "ma1",
    "diet": "sdsca_gen_diet",
    "exercise": "sdsca_exercise",
    "h0": "percent_a1c",
}
SEX = ("Male", "Female")
GROUPS = ("African American", "Latino/Hispanic")
LABELS = {"AB": "Intervention", "BA": "Usual Care"}
MONTHS = (6, 12, 18, 24)


def _rows(path, pin):
    p = path.resolve(strict=True)
    n, digest = pin
    if p.is_relative_to(ROOT) or not p.is_file() or p.stat().st_size != n:
        raise ValueError("Use the original UIC files outside the repository")
    content = p.read_bytes()
    if hashlib.sha256(content).hexdigest() != digest:
        raise ValueError("Trial release checksum mismatch")
    table = csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""))
    if not table.fieldnames or len(set(table.fieldnames)) != len(table.fieldnames):
        raise ValueError("Missing or duplicate headers")
    return table


def _numeric(s):
    if s in ("NA", ""):
        return np.nan
    try:
        value = float(s)
    except (ValueError, TypeError):
        raise ValueError("Unexpected UIC measurement") from None
    if not np.isfinite(value):
        raise ValueError("Invalid measurement")
    return value


def _code(s, levels):
    if s not in levels:
        raise ValueError("Unexpected UIC category")
    return s == levels[1]


def _cohort(rows):
    link = {}
    values = []
    for row in rows:
        key = row["study_id"]
        group = row["seq_group"]
        if (
            not key
            or key in link
            or row["months"] != "0"
            or row["year"] != "0"
            or group not in LABELS
            or row["seq_label_yr1"] != LABELS[group]
        ):
            raise ValueError("Check baseline visit or assigned sequence")
        link[key] = len(values)
        values.append(
            {
                "first": group == "AB",
                "female": _code(row["gender"], SEX),
                "latino": _code(row["ethnic"], GROUPS),
                **{k: _numeric(row[v]) for k, v in FIELDS.items()},
            }
        )
    if len(values) != N:
        raise ValueError("Unexpected enrollment count")
    q = {key: np.array([v[key] for v in values]) for key in values[0]}
    for k, (lo, hi) in {
        "age": (21, 75),
        "duration": (0, 75),
        "h0": (3, 20),
        "bmi": (10, 85),
        "adherence": (0, 100),
        "diet": (0, 7),
        "exercise": (0, 7),
    }.items():
        m = q[k]
        if (k != "bmi" and np.isnan(m).any()) or ((m < lo) | (m > hi)).any():
            raise ValueError("Unexpected baseline value")
    return q, link


def _join(q, link, rows, through):
    seen = set()
    months = [t for t in MONTHS if t <= through]
    h = {f"h{t}": np.full(len(link), np.nan) for t in months}
    for row in rows:
        t = int(row["months"])
        if t not in MONTHS:
            raise ValueError("Unknown visit month")
        # Never select an endpoint at a later visit than requested.
        if t > through:
            continue
        j = link.get(row["study_id"])
        if j is None or (j, t) in seen:
            raise ValueError("Unexpected participant visit key")
        seen.add((j, t))
        first = bool(q["first"][j])
        if (
            row["seq_group"] != ("AB" if first else "BA")
            or row["year"] != ("1" if t <= 12 else "2")
            or row["treatment"] != str(int(first == (t <= 12)))
            or row["time"] != str(int(t % 12 == 0))
        ):
            raise ValueError("Incorrect treatment period or sequence")
        h[f"h{t}"][j] = _numeric(row["percent_a1c"])
    if len(seen) != len(months) * len(link):
        raise ValueError("Visit grid incomplete")
    return {**q, **h}


def read(baseline, visits=None, *, through=0):
    if type(through) is not int or through not in (0, *MONTHS):
        raise ValueError("Unsupported month")
    q, link = _cohort(_rows(baseline, COHORT))
    if (
        q["first"].sum(),
        q["female"].sum(),
        q["latino"].sum(),
        np.isnan(q["bmi"]).sum(),
    ) != (109, 154, 73, 8):
        raise ValueError("Check UIC baseline coding")
    if through == 0:
        return q
    if visits is None:
        raise ValueError("Missing follow-up file")
    return _join(q, link, _rows(visits, VISITS), through)
