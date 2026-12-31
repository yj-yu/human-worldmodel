"""Read paired spot signals and plasma measurements from pinned HuMet files.

The source signals have been normalized within assay. This module never
treats them as a concentration or divides a signal by a simulated volume.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_data as h
else:
    import humet_data as h

HERE = Path(__file__).resolve().parent
PLAN = "1017dd2a293dc0d0dcb0d803f128ffbec48a3650"
RESULT = HERE / "urine_signal_results.json"
FIT = HERE / "urine_signal_fit.json"
SPOTS = {"02090801": "glucose", "02090743": "creatinine"}
SAMPLES = (1, 3, 5, 7, 9, 10, 12, 18, 21, 29, 33, 39, 40, 46, 50, 54)
DAYS = (1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4)
HOURS = (8, 12, 16, 20, 24, 8, 12, 14, 8, 12, 16, 18, 8, 12, 16, 17)
BLOOD = ((21, 25, 27, 28, 29), (29, 30, 31, 32, 33), (40, 42, 44, 45, 46))
PROTOCOLS = ("glucose", "formula", "fat")
SIGNALS = ("glucose", "ratio", "creatinine")


@dataclass(frozen=True)
class Targets:
    before: np.ndarray
    past: np.ndarray
    change: np.ndarray

    def take(self, rows):
        return Targets(self.before[rows], self.past[rows], self.change[rows])

    @property
    def end(self):
        return self.change + self.before


@dataclass(frozen=True)
class Visits:
    plasma: np.ndarray
    spots: np.ndarray

    def outcome(self, kind):
        if kind not in SIGNALS:
            raise ValueError("Unknown assay")
        g, c = np.log2(self.spots).transpose(2, 0, 1)
        u = g if kind == "glucose" else (c if kind == "creatinine" else g - c)
        ref = u[:, :5].mean(axis=1, keepdims=True)
        # Noon on day 3 is a shared boundary. Preserve the exact same
        # sample in both computations and split only at the person level.
        start, stop = (u[:, [SAMPLES.index(t[j]) for t in BLOOD]] for j in (0, -1))
        prior = np.repeat(u[:, 5:6] - ref, len(BLOOD), axis=1)
        return Targets(start - ref, prior, stop - start)


def assemble(rows, plasma):
    """Pair by key after h.assemble has checked all source identifiers."""
    spots = np.full((h.COUNT, len(SAMPLES), 2), np.nan)
    indices = {f"{t:02d}": i for i, t in enumerate(SAMPLES)}
    for subject, point, *v in rows:
        if point not in indices:
            if not np.isnan(v).all():
                raise ValueError("Unexpected additional spot sample")
            continue
        i, j = int(subject) - 1, indices[point]
        if i < 0 or i >= h.COUNT or not np.isnan(spots[i, j]).all():
            raise ValueError("Unknown or duplicate spot sample")
        if len(v) != 2 or not np.isfinite(v).all() or min(v) <= 0:
            raise ValueError("Expected positive urine signals")
        spots[i, j] = v
    if not np.isfinite(spots).all():
        raise ValueError("Incomplete spot panel")
    if (
        plasma.shape != (h.COUNT, 56, 3)
        or not np.isfinite(plasma).all()
        or plasma.min() < 0
    ):
        raise ValueError("Incomplete plasma panel")
    return Visits(plasma[:, np.array(BLOOD) - 1, :2], spots)


def load(folder: Path):
    meta = h.read_file(folder, "met")
    urine = meta[(meta.Fluid == "U") & (meta.Platform == "non-targeted LCMS")]
    for code, name in SPOTS.items():
        got = urine.loc[urine.ID == code, ["Metabolite", "Axis"]]
        if got.values.tolist() != [[name, "normalized counts"]]:
            raise ValueError("Unexpected spot analyte or unit")
    s = h.read_file(folder, "sample")
    times = s[s.Urine][["timepoint", "day", "timepoint_time"]]
    if sorted(times.itertuples(index=False, name=None)) != list(
        zip(SAMPLES, DAYS, HOURS, strict=True)
    ):
        raise ValueError("Spot schedule changed")
    clock = {r.timepoint: (r.day, r.timepoint_time) for r in s[s.Plasma].itertuples()}
    for points, (day, hour) in zip(BLOOD, ((3, 8), (3, 12), (4, 8)), strict=True):
        for delta, t in enumerate(points):
            if clock[t] != (day, hour + delta):
                raise ValueError("Plasma schedule changed")
    plasma = h.load(folder)
    d = h.read_file(folder, "df_none_raw")
    rows = d[["subject", "timepoint", *SPOTS]].itertuples(index=False, name=None)
    return assemble(rows, plasma)
