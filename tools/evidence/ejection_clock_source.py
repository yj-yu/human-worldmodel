"""Read verified PEPbench annotation CSVs, never the raw waveforms.

The caller supplies a local ZIP outside the checkout. No identifiers leave
the in-memory phase tables. See EJECTION_CLOCK_PLAN.md for estimands.
"""

from __future__ import annotations

import csv
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np


@dataclass(frozen=True)
class Source:
    doi: str
    hz: int
    count: int
    checksum: str


# SHA256 over name, NUL, raw member bytes, NUL in sorted member order.
EMP = Source(
    "10.17605/osf.io/sh3xn",
    1000,
    600,
    "17654a68a187eef551c8e0c95022c1bf4c3a9051fa33d0e44be4aac6dedd0b5d",
)
GUA = Source(
    "10.17605/osf.io/gyh75",
    500,
    428,
    "1a6f3e2fcd72cdfa2471b326ce9a7fad9ca39c0e0dd86d725839286ca326926e",
)
FILE = re.compile(
    r"/rater_0([12])/reference_labels_(vp_\d+|gdn\d+)(?:_(f?tsst))?_(\w+)_(ecg|icg)\.csv$"
)
HEADER = ["heartbeat_id", "channel", "label", "sample_absolute", "sample_relative"]
PLAN = "48b50715a49a2db3413879c36a901e3bb444f2c0"


def members(path, src):
    if Path(path).resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Keep the public research sources outside the checkout")
    h = sha256()
    files = {}
    with ZipFile(path) as archive:
        for name in sorted(archive.namelist()):
            m = FILE.search(name)
            if not m:
                continue
            key = m[2], m[3] or "tilt", m[4], int(m[1]), m[5]
            if key in files or archive.getinfo(name).file_size > 65536:
                raise ValueError("Unexpected label member")
            raw = archive.read(name)
            h.update(name.encode() + b"\0" + raw + b"\0")
            files[key] = raw
    if len(files) != src.count or h.hexdigest() != src.checksum:
        raise ValueError("Check the OSF revision and annotation set")
    return files


@dataclass(frozen=True)
class Beats:
    start: np.ndarray
    end: np.ndarray
    mark: np.ndarray

    def __len__(self):
        return len(self.start)


def beats(raw: bytes, channel: str, hz: int) -> Beats:
    if channel not in ("ecg", "icg") or hz <= 0:
        raise ValueError("Unexpected channel or rate")
    reader = csv.DictReader(raw.decode("utf-8-sig").splitlines())
    if reader.fieldnames != HEADER:
        raise ValueError("Unexpected label schema")
    marker = {"ecg": "Q-wave_onset", "icg": "B-point"}[channel]
    rows = defaultdict(lambda: defaultdict(list))
    for row in reader:
        tag = row["label"]
        if tag not in ("start", "end", marker, "Artefact", ""):
            raise ValueError("Unexpected landmark")
        rows[int(row["heartbeat_id"])][tag].append(int(row["sample_absolute"]))
    out = []
    for d in rows.values():
        if len(d["start"]) != 1 or len(d["end"]) != 1:
            raise ValueError("Expected complete borders")
        a, b = d["start"][0], d["end"][0]
        if b <= a:
            raise ValueError("Invalid borders")
        ok = (
            len(d[marker]) == 1
            and not d["Artefact"]
            and not d[""]
            and a <= d[marker][0] < b
        )
        out.append((a, b, d[marker][0] if ok else np.nan))
    if not out:
        raise ValueError("Empty annotation")
    x = np.asarray(sorted(out), float) * (1000 / hz)
    if np.any(x[1:, 0] != x[:-1, 1]):
        raise ValueError("Nonconsecutive borders")
    return Beats(*x.T)


def estimate_r(ecg: Beats, init_shift=0.0, direct=False):
    """Approximate only. A start uses the PREVIOUS RR, not its own width."""
    starts = ecg.start
    r = starts + 0.35 * (ecg.end - starts)
    if direct:
        return r
    r[0] += init_shift
    for j in range(1, len(r)):
        r[j] = (starts[j] - 0.35 * r[j - 1]) / 0.65
    return r


def align(ecg: Beats, icg: Beats):
    distances = np.abs(ecg.start[:, None] - icg.start)
    j = distances.argmin(axis=1)
    i = np.arange(len(j))
    match = (distances.argmin(axis=0)[j] == i) & (distances[i, j] <= 100)
    return i[match], j[match]


@dataclass(frozen=True)
class Rater:
    hr: float
    qb: np.ndarray
    index: np.ndarray
    qr: dict[str, np.ndarray]
    ecg: int
    icg: int
    paired: int

    def median(self, key="qb", variant="estimate", skip=5):
        if key == "qb":
            return float(np.median(self.qb)) if len(self.qb) >= 5 else None
        if key not in ("rb", "qr"):
            raise ValueError("Unknown clock")
        v = self.qr[variant]
        x = (v if key == "qr" else self.qb - v)[self.index >= skip]
        return float(np.median(x)) if len(x) >= 3 else None


def annotate(ecg: Beats, icg: Beats) -> Rater:
    i, j = align(ecg, icg)
    good = (
        icg.mark[j] > ecg.mark[i]
    )  # Both survive their own windows and artifact flags.
    l = i[good]
    q = ecg.mark[l]
    qr = {
        name: estimate_r(ecg, delta, name == "direct")[l] - q
        for name, delta in [
            ("estimate", 0),
            ("direct", 0),
            ("early", -100),
            ("late", 100),
        ]
    }
    return Rater(
        float(60000 / np.median(ecg.end - ecg.start)),
        icg.mark[j[good]] - q,
        l,
        qr,
        len(ecg),
        len(icg),
        len(i),
    )


def read(path, src):
    parts = members(path, src)
    out = defaultdict(dict)
    for (person, visit, phase, rater, sensor), value in parts.items():
        if sensor != "ecg":
            continue
        other = parts[person, visit, phase, rater, "icg"]
        out[person, visit, phase][rater] = annotate(
            beats(value, "ecg", src.hz), beats(other, "icg", src.hz)
        )
    if sum(map(len, out.values())) * 2 != src.count:
        raise ValueError("Unpaired files")
    return dict(out)


@dataclass(frozen=True)
class Window:
    rate: float
    interval: float


def windows(data, clock="qb", raters=(1, 2), **opts):
    out = {}
    for key, obs in data.items():
        if any(k not in obs for k in raters):
            continue
        values = [obs[k].median(clock, **opts) for k in raters]
        if None not in values:
            out[key] = Window(
                float(np.mean([obs[k].hr for k in raters])), float(np.mean(values))
            )
    return out


def describe(v):
    a = np.array(list(v), float)
    if not a.size:
        return {"n": 0}
    if a.ndim != 1 or not np.all(np.isfinite(a)):
        raise ValueError("Expected finite values")
    return {
        "n": len(a),
        "mean": a.mean(),
        "median": np.median(a),
        "middle": np.quantile(a, [0.25, 0.75]),
    }


def phases(data):
    """Summarize by condition and phase. Never average unrelated windows."""
    result = {}
    for visit, phase in sorted({k[1:] for k in data}):
        raw = {k: v for k, v in data.items() if k[1:] == (visit, phase)}
        c = Counter()
        for reps in raw.values():
            for a in reps.values():
                c.update(
                    ecg=a.ecg, icg=a.icg, matched=a.paired, kept=len(a.qb), raters=1
                )
        pooled = windows(raw)
        v = {"files": dict(c), "hr": describe(y.rate for y in pooled.values())}
        for key in ("qb", "rb", "qr"):
            v[key] = describe(y.interval for y in windows(raw, key).values())
        for key in ("qb", "rb"):
            first = windows(raw, key, (1,))
            second = windows(raw, key, (2,))
            v[key + "Rater"] = [
                describe(y.interval for y in w.values()) for w in (first, second)
            ]
            both = sorted(first.keys() & second.keys())
            diff = np.array([first[k].interval - second[k].interval for k in both])
            v[key + "Gap"] = {"signed": describe(diff), "absolute": describe(abs(diff))}
        v["sensitivity"] = {
            option: describe(y.interval for y in windows(raw, "rb", **kwargs).values())
            for option, kwargs in [
                ("all", {"skip": 0}),
                ("eight", {"skip": 8}),
                ("direct", {"variant": "direct"}),
                ("early", {"variant": "early"}),
                ("late", {"variant": "late"}),
            ]
        }
        result.setdefault(visit, {})[phase] = v
    return result
