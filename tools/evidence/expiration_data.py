"""Extract paired, non-diagnostic trajectories from the public CDC/NCHS NHANES release.

Only the reproducibility command reads participant records. Keep downloaded
files outside the repository. The application ships aggregate coefficients.
"""

from __future__ import annotations

import hashlib
import io
from dataclasses import dataclass, fields
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
YEARS = {"E": 2007, "F": 2009, "G": 2011}
BASE = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/{}/DataFiles/"
HASHES = {
    "DEMO_E.xpt": "02b8e97703d04bc99769c751881bece51ac9ba68cf18a2992a45d3bdfb856147",
    "DEMO_F.xpt": "78c4d4a6e5eafa9da3bbb24a90d140fef5d8c0cda932a7ff8ee609288d4fae07",
    "DEMO_G.xpt": "eaf0525d1952626885af3e935415a1f66ad62c18698080e7354789c125af252d",
    "SPXRAW_E.zip": "190f2e8bfc82f0b5a3bf7ba1277cdab34a9ea3fea3b8be5ca8a9ecee8c957a2e",
    "SPXRAW_F.zip": "e266b2a1d3ad7cb705f2560851e42560381c5f4697f626d1ce78170c5cb4d706",
    "SPXRAW_G.zip": "e10fda23ead8cb7efcbc6169b03f4ecc1b952de7c2cf380f84cadcc290f7b3ae",
}
CUT = 140
STOP = 640
START = 40
TICKS = 10


@dataclass(frozen=True, repr=False)
class Traces:
    """One row per selected effort in ascending participant order, in litres."""

    x: np.ndarray
    y: np.ndarray
    weight: np.ndarray
    subject: np.ndarray
    age: np.ndarray
    stratum: np.ndarray
    psu: np.ndarray
    order: np.ndarray

    def __len__(self):
        return len(self.x)

    def take(self, rows):
        return Traces(*(getattr(self, f.name)[rows] for f in fields(self)))


@dataclass(frozen=True, repr=False)
class Sample:
    first: Traces
    previous: Traces
    current: Traces
    counts: dict[str, int]
    design: dict[int, tuple[int, ...]]
    second: Traces
    third: Traces


@dataclass(frozen=True, repr=False)
class Survey:
    sample: Sample
    all_ids: frozenset[int]
    sensitivity: Sample | None


def read_bytes(folder: Path, cycle: str, name: str, download: bool = False) -> bytes:
    expected = HASHES[name]
    if cycle not in YEARS or name.split(".", 1)[0].split("_")[-1] != cycle:
        raise ValueError("Survey file and cycle differ")
    file = (folder / name).resolve()
    if ROOT in file.parents:
        raise ValueError("Use a data directory outside the repository")
    if download and not file.is_file():
        url = BASE.format(YEARS[cycle]) + name
        with urlopen(url, timeout=180) as response:
            data = response.read()
    else:
        data = file.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Unexpected {name} SHA-256")
    if not file.is_file():
        file.parent.mkdir(parents=True, exist_ok=True)
        with file.open("xb") as dest:
            dest.write(data)
    return data


def trajectory(raw: bytes, n: float, factor: float):
    """Signed BTPS bins. No filtering, landmark search or outcome scaling."""
    if (
        not isinstance(raw, bytes)
        or not np.isfinite(factor)
        or factor <= 0
        or not np.isfinite(n)
        or n < STOP
    ):
        return None
    try:
        values = np.fromstring(raw, sep=",", dtype=np.float64)
    except (ValueError, UnicodeError):
        return None
    if len(values) != n or not np.all((values >= -63) & (values <= 192) & (values == np.trunc(values))):
        return None
    prefix = values[START:CUT].reshape(-1, TICKS).sum(axis=1) * factor / 1000
    future = values[CUT:STOP].reshape(-1, TICKS).sum(axis=1).cumsum() * factor / 1000
    return prefix, future


def select(rows: Traces, counts: dict, design: dict) -> Sample:
    """Keep an earlier qualifying effort and the next one in the same examination."""
    ids = rows.subject
    if not len(ids) or np.any(np.diff(ids) < 0) or np.any((np.diff(ids) == 0) & (np.diff(rows.order) <= 0)):
        raise ValueError("Expected unique, ordered maneuvers")
    first = np.r_[0, np.flatnonzero(np.diff(ids)) + 1]
    size = np.diff(np.r_[first, len(ids)])
    paired = first[size >= 2]
    triple = first[size >= 3]
    prior = rows.take(paired)
    current = rows.take(paired + 1)
    if not np.array_equal(prior.subject, current.subject) or not np.array_equal(
        prior.weight, current.weight
    ):
        raise ValueError("Inconsistent linkage")
    return Sample(
        rows.take(first),
        prior,
        current,
        dict(counts, validCurves=len(rows), firstPeople=len(first), pairedPeople=len(paired)),
        design,
        rows.take(triple + 1),
        rows.take(triple + 2),
    )


def records(folder: Path, cycle: str, download=False):
    """Read authenticated public files without filtering on end quality."""
    import pandas as pd

    src = read_bytes(folder, cycle, f"DEMO_{cycle}.xpt", download)
    demo = pd.read_sas(io.BytesIO(src), format="xport").set_index("SEQN", verify_integrity=True)
    if demo.index.hasnans:
        raise ValueError("Missing subject")
    # SAS XPORT can expose an encoded zero as a denormalized number.
    demo = demo.mask(demo.abs() < 1e-65, 0)
    mec = demo.loc[demo.WTMEC2YR > 0, ["WTMEC2YR", "RIDAGEYR", "SDMVSTRA", "SDMVPSU"]]
    if mec.isna().any().any():
        raise ValueError("Incomplete MEC design")
    design = {
        int(k): tuple(sorted(int(i) for i in rows.SDMVPSU.unique())) for k, rows in mec.groupby("SDMVSTRA")
    }
    if not design or min(map(len, design.values())) < 2:
        raise ValueError("Insufficient PSUs in a stratum")
    adult = mec[mec.RIDAGEYR.between(20, 79)]
    data = read_bytes(folder, cycle, f"SPXRAW_{cycle}.zip", download)
    with ZipFile(io.BytesIO(data)) as zipped:
        (member,) = zipped.namelist()
        if member.lower() != f"spxraw_{cycle.lower()}.sas7bdat":
            raise ValueError("Unexpected SAS member")
        raw = pd.read_sas(io.BytesIO(zipped.read(member)), format="sas7bdat")
    if not raw.SEQN.isin(demo.index).all():
        raise ValueError("Missing demographic record")
    pre = raw[raw.SEQN.isin(adult.index) & (raw.SPATTYPE == b"Pre")]
    return demo, mec, design, adult, len(raw), pre


def qualified(cycle: str, records) -> Survey:
    """Preserve design cells even when no selected subject is present."""
    demo, mec, design, adult, total, pre = records
    base = pre[(pre.SPAPOS == b"Standing") & (pre.SPAACC == b"Y") & (pre.SPAPLAT == b"Y")]
    if base.duplicated(["SEQN", "SPAMANU"]).any() or base.SPAMANU.isna().any():
        raise ValueError("Nonunique maneuver number")
    ordered = base.sort_values(["SEQN", "SPAMANU"])

    def cohort(grades):
        frame = ordered.loc[ordered.SPAQEFF.isin(grades)]
        extracted = [trajectory(r.SPXRAW, r.SPXPTS, r.SPAFACT) for r in frame.itertuples()]
        counts = dict(
            records=total,
            mecPeople=len(mec),
            mecAdults=len(adult),
            adultBaselineCurves=len(pre),
            standingAcceptablePlateaus=len(base),
            eligibleGrade=len(frame),
            short=int((frame.SPXPTS < STOP).sum()),
            otherInvalid=sum(a is None for a in extracted) - int((frame.SPXPTS < STOP).sum()),
        )
        valid = frame.loc[[a is not None for a in extracted]]
        x, y = map(np.stack, zip(*(a for a in extracted if a is not None), strict=True))
        ages = adult.loc[valid.SEQN]
        traces = Traces(
            x,
            y,
            ages.WTMEC2YR.to_numpy(),
            valid.SEQN.to_numpy(dtype=int),
            ages.RIDAGEYR.to_numpy(dtype=int),
            ages.SDMVSTRA.to_numpy(dtype=int),
            ages.SDMVPSU.to_numpy(dtype=int),
            valid.SPAMANU.to_numpy(dtype=int),
        )
        return select(traces, counts, design)

    return Survey(
        cohort([b"A"]),
        frozenset(int(n) for n in demo.index),
        cohort([b"A", b"B"]) if cycle == "G" else None,
    )


def survey(folder: Path, cycle: str, download=False) -> Survey:
    return qualified(cycle, records(folder, cycle, download))
