"""Verify three pinned HuMet files and recover measured plasma states only.

Local files only. No rows or subject identifiers are exported. See HUMET_PROTOCOL.md.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import numpy as np

RELEASE = "8d53f6d8c46ca48bf4ce0157b16bad4f9cb4a21a"
FILES = {
    "sample": "bf63b74ba56038ada373eb30569716340b66f92e9c574f3b5ba6b85c6d2fe7f1",
    "met": "56dff0ae88c756f5cfccdadd27269135ad5927efb4769f676e0b6a119a1d50b3",
    "df_none_raw": "48cf44e8332988b2f1350d1f76b5e674e74d48f604f42ae5710c1cd15fa59f45",
}
ANALYTES = {
    "01050036": ("glucose", "mg/dl"),
    "01050035": ("insulin", "muU/ml"),
    "01050037": ("lactate", "mg/dl"),
}
COUNT = 15
EVENTS = ("formula", "glucose", "cycling", "lipid", "cold")


@dataclass(frozen=True)
class Episode:
    day: int
    hour: int
    points: tuple[int, ...]
    past: tuple[int, ...]
    # Integer hours before the forecast and the known scheduled event
    onsets: tuple[tuple[int, str], ...]

    @property
    def steps(self):
        return len(self.points) - 1


EPISODES = {
    "A": Episode(
        2, 12, (12, 16, 18, 19, 20), (10, 11), ((4, "formula"), (0, "formula"))
    ),
    "glucose": Episode(3, 8, (21, 25, 27, 28, 29), (), ((0, "glucose"),)),
    "B": Episode(
        3, 12, (29, 30, 31, 32, 33), (21, 27), ((4, "glucose"), (0, "formula"))
    ),
    "cycling": Episode(
        3, 16, (33, 37, 39), (29, 31), ((8, "glucose"), (4, "formula"), (0, "cycling"))
    ),
    "lipid": Episode(4, 8, (40, 42, 44, 45, 46), (), ((0, "lipid"),)),
    "cold": Episode(4, 16, (50, 54, 56), (46, 48), ((8, "lipid"), (0, "cold"))),
}


def read_file(folder: Path, key: str):
    path = folder / f"{key}.rds"
    if hashlib.sha256(path.read_bytes()).hexdigest() != FILES[key]:
        raise ValueError(f"Unexpected {key}.rds hash")
    import pyreadr

    return pyreadr.read_r(str(path))[None]


def verify_times(times):
    """Use one-based identifiers and the calendar, never the plotted positions."""
    if len(times) != 56 or set(times) != set(range(1, 57)):
        raise ValueError("Expected 56 distinct plasma timepoints")
    for name, part in EPISODES.items():
        hours = [part.hour + t for t in range(part.steps + 1)]
        if part.past:
            hours = [part.hour - 4, part.hour - 2] + hours
        for tp, hour in zip(part.past + part.points, hours, strict=True):
            if times[tp] != (part.day, hour):
                raise ValueError(f"Clock differs for {name} at {tp}")


def assemble(records):
    """Require an exact rectangular grid even when rows are supplied out of order."""
    out = np.full((COUNT, 56, 3), np.nan)
    extra = {"10.5": "70", "11.5": "71", "27.5": "72", "57": "57"}
    for code, sid, point, *values in records:
        if code != f"s_{sid}_t_{extra.get(point, point)}":
            raise ValueError("Mismatched source key")
        if point in extra:
            if not np.isnan(values).all():
                raise ValueError("Unexpected extra blood sample")
            continue
        i, j = int(sid) - 1, int(point) - 1
        if not (0 <= i < COUNT and 0 <= j < 56):
            raise ValueError("Unexpected person or timepoint")
        if not np.isnan(out[i, j]).all():
            raise ValueError("Repeated measurement")
        if len(values) != 3 or not np.isfinite(values).all() or min(values) < 0:
            raise ValueError("Invalid plasma measurement")
        out[i, j] = values
    if np.isnan(out).any():
        raise ValueError("Incomplete plasma grid")
    return out


def load(folder: Path):
    meta = read_file(folder, "met")
    biochem = meta[(meta.Platform == "Biochemistry") & (meta.Fluid == "P")]
    for code, labels in ANALYTES.items():
        rows = biochem.loc[biochem.ID == code, ["Metabolite", "Axis"]]
        if rows.values.tolist() != [list(labels)]:
            raise ValueError("Unexpected platform or analyte")
    samples = read_file(folder, "sample")
    plasma = samples[samples.Plasma]
    if len(plasma) != 56:
        raise ValueError("Unexpected plasma sample count")
    verify_times({r.timepoint: (r.day, r.timepoint_time) for r in plasma.itertuples()})
    d = read_file(folder, "df_none_raw")
    cols = ["code", "subject", "timepoint", *ANALYTES]
    return assemble(d[cols].itertuples(index=False, name=None))
