"""Turn AGH walking logs into independent as-of inputs and 120–240 s targets.

Never use communication time or locomotion from a cued bout as a predictor.
The clocks do not warrant a breath-by-stride synchronization. See
RHYTHM_PROTOCOL.md, Molina Arias et al., CC BY 4.0, doi:10.58032/AGH/D5WLM0.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from itertools import groupby
from math import nan
from pathlib import Path

import numpy as np

if __package__:
    from .rhythm_download import NAME, SELECT, digest
else:
    from rhythm_download import NAME, SELECT, digest

EXPECTED = "48597378dd4c82552c5196eabac2ead40493eaed48050516826500aa67662074"
RATIOS = (1.5, 2.0, 2.5, 3.0, 3.5, 4.0)
LABELS = ("b", "q", "o", "h", "v")
UNITS = ("breaths/min", "L/min", "mL/kg/min", "bpm", "L/breath")


@dataclass(frozen=True)
class Signals:
    b: float
    q: float
    o: float
    h: float

    @property
    def v(self) -> float:
        return self.q / self.b if self.b > 0 else nan

    def array(self):
        return np.array([self.b, self.q, self.o, self.h, self.v])


@dataclass(frozen=True)
class Trial:
    subject: int
    ratio: float
    order: int
    free_cadence: float
    free: Signals
    early: Signals
    target: Signals


def directory(path: Path) -> list[str]:
    return sorted(
        p.name for p in path.iterdir() if NAME.fullmatch(p.name) or p.name in SELECT
    )


def read_rows(path: Path):
    with path.open(encoding="utf-8", newline="") as fp:
        return list(csv.DictReader(fp))


def breaths(path: Path):
    fields = ("time_s", "bf_per_min", "ve_l_min", "vo2_ml_min_kg", "hr_per_min", "vt_l")
    rows = read_rows(path)
    return np.array([[float(r[k] or nan) for k in fields] for r in rows], dtype=float)


def window(values, start=120.0, end=240.0):
    """Mean over breath intervals. A breath ending after cutoff cannot enter."""
    t, b, q, o, h, v = values.T
    elapsed = np.diff(t, prepend=nan)
    weights = np.where(
        (elapsed > 0) & (elapsed <= 20) & (t > start) & (t <= end),
        np.minimum(elapsed, t - start),
        0.0,
    )
    mask = np.isfinite(values[:, 1:]) & (values[:, 1:] > 0)
    joint = mask[:, 0] & mask[:, 1]
    support = []
    minimum = 0.75 * (end - start)

    def average(x, ok):
        w = weights[ok]
        duration = w.sum()
        support.append(float(duration))
        return float(w @ x[ok] / duration) if duration >= minimum else nan

    result = Signals(
        average(b, joint),
        average(q, joint),
        average(o, mask[:, 2]),
        average(h, mask[:, 3]),
    )
    # Minute ventilation divided by rate is a frequency-weighted depth.
    check = joint & mask[:, 4] & (weights > 0)
    volume = nan
    if weights[check].sum() >= minimum:
        volume = float(np.average(v[check], weights=b[check] * weights[check]))
    return result, np.array(support), abs(result.v - volume)


def steps(path: Path):
    """Cadence on the locomotion clock, irrespective of spirometer availability."""
    t, hz, active, on, coast, muted = np.loadtxt(
        path, delimiter=",", skiprows=1, usecols=(0, 2, 3, 4, 5, 7), unpack=True
    )
    area = (t > 120) & (t <= 240)
    mask = area & (active == 1) & (coast == 0) & np.isfinite(hz) & (hz > 0)
    c = float(60 * np.median(hz[mask])) if mask.sum() >= 6000 else nan
    cue = mask & (on == 1) & (muted == 0)
    return c, mask.sum() / 12000, cue.sum() / 12000


def check(condition):
    if not condition:
        raise ValueError("Expected the original unmodified AGH v1 release")


def load(path: Path):
    names = directory(path)
    check(len(names) == 200 and digest(path, names) == EXPECTED)
    participants = read_rows(path / "participants.csv")
    rows = read_rows(path / "trials.csv")
    people = sorted(r["subject_id"] for r in participants)
    trials = []
    access = set(SELECT)
    quality = {k: [] for k in ("free", "guided", "initial")}
    cadence = []
    offsets = []
    phases = {}
    free_motion = []
    gaps = []
    orders = []
    for who, g in groupby(
        sorted(rows, key=lambda r: r["subject_id"]), key=lambda r: r["subject_id"]
    ):
        sid = people.index(who)
        ordered = sorted(
            (r for r in g if r["role"] != "resting"),
            key=lambda r: r["locomotion_start_iso"],
        )
        check(len(ordered) == 7 and ordered[0]["role"] == "free_breathing")
        check(len({r["locomotion_start_iso"] for r in ordered}) == 7)
        ratios = [float(r["strides_per_breath"]) for r in ordered[1:]]
        check(sorted(ratios) == list(RATIOS))
        orders.append(int(ratios == list(RATIOS)))
        for rank, row in enumerate(ordered):
            a, f = row["locomotion_file"], row["spirometry_file"]
            check(a in names and f in names and not (access & {a, f}))
            check(
                a.startswith(who + "_") and a.replace("locomotion", "spirometry") == f
            )
            check(float(row["locomotion_sample_rate_hz"]) == 100)
            access.update((a, f))
            measure = breaths(path / f)
            dt = np.diff(measure[:, 0])
            gaps.append([np.sum(~np.isfinite(dt)), np.sum(dt <= 0), np.sum(dt > 20)])
            for r in read_rows(path / f):
                if 60 < float(r["time_s"]) <= 240:
                    k = r["phase"]
                    phases[k] = phases.get(k, 0) + 1
            outcome, support, error = window(measure)
            quality["guided" if rank else "free"].append([*support, error])
            c, m, u = steps(path / a)
            if rank == 0:
                free, c0 = outcome, c
                free_motion.append([c0, m])
                continue
            check(row["role"] == "guided")
            early, support, error = window(measure, 60, 120)
            quality["initial"].append([*support, error])
            cadence.append([m, u, abs(c - c0)])
            offsets.append(abs(float(row["clock_gap_s"])))
            trials.append(Trial(sid, ratios[rank - 1], rank, c0, free, early, outcome))
    check(len(trials) == 84 and set(names) == access)

    def audit(rows):
        x = np.stack(rows)
        return {
            "valid": np.isfinite(x).sum(axis=0).tolist(),
            "mean": np.nanmean(x, axis=0).tolist(),
            "max": np.nanmax(x, axis=0).tolist(),
            "min": np.nanmin(x, axis=0).tolist(),
        }

    diag = {
        "persons": len(people),
        "ascending": sum(orders),
        "gaps_nonfinite_nonpositive_over20s": np.sum(gaps, axis=0).tolist(),
        "phase_counts": phases,
        "guided_abs_clock_gap_max_s": max(offsets),
        "guided_active_unmuted_cadence_change": audit(cadence),
        "free_cadence_active": audit(free_motion),
        "breath_support_seconds_and_abs_tidal_error": {
            k: audit(v) for k, v in quality.items()
        },
    }
    return trials, diag
