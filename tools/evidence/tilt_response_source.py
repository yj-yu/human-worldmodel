"""Guardian v2: derive timing and one summary per person, bin and signal.

Original v2 ZIPs and workbook stay outside the checkout. A compact local
cache may contain only the monitor channels used by this analysis.
"""

from __future__ import annotations

import hashlib
import itertools
import re
from collections import Counter
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np

PLAN = "0fe29e4b0976d03c0185122bd5faa7bba82d1bc7"
DOI = "10.6084/m9.figshare.12186516.v2"
BOOK = "bf9d72e548490036481238ff0deb7d9dd71428082c79b68404d01a3d8ed151fc"
PHASES = ("Resting", "TiltUp", "TiltDown")
CHANNELS = ("HR", "SV", "LVET", "sBP", "mBP", "dBP")
DIRECTIONS = ("up", "down")
POST = 3
UPDATE = 6
STEPS = 21


def require(ok, label):
    if not ok:
        raise ValueError(label)


def available(book):
    from openpyxl import load_workbook

    require(
        hashlib.sha256(book.read_bytes()).hexdigest() == BOOK, "Unexpected v2 workbook"
    )
    b = load_workbook(book, data_only=True, read_only=True)
    try:
        notes = list(b["Measurement info"].values)
    finally:
        b.close()
    eligible = set()
    for row in notes[2:]:
        for p in PHASES:
            note = row[notes[1].index(p)] or ""
            if (
                "TFM parameters not available" not in note
                and "Not cunducted" not in note
            ):
                eligible.add((int(str(row[0])[-2:]), p))
    require(len(eligible) == 71, "Expected 71 available monitor files")
    return eligible


def sources(folder):
    from scipy.io import loadmat

    folder = folder.resolve()
    require(
        not folder.is_relative_to(Path(__file__).resolve().parents[2]),
        "Use an external folder",
    )
    targets = available(folder / "additional_data.xlsx")
    paths = sorted(folder.glob("datasets_subject_*_scidata.zip"))
    if paths:
        require(len(paths) == 3, "Use all three v2 ZIP files")
        for path in paths:
            with ZipFile(path) as z:
                for name in sorted(z.namelist()):
                    m = re.fullmatch(
                        r"GDN(\d+)/GDN\1_\d+_(Resting|TiltUp|TiltDown)\.mat", name
                    )
                    if not m:
                        continue
                    key = int(m[1]), m[2]
                    if key not in targets:
                        continue
                    if z.getinfo(name).file_size > 140_000_000:
                        raise ValueError("Unexpected size")
                    row = loadmat(
                        BytesIO(z.read(name)),
                        simplify_cells=True,
                        variable_names=[
                            "tfm_param",
                            "tfm_param_time",
                            "fs_ecg",
                            "tfm_ecg2",
                            "tfm_intervention",
                            "fs_intervention",
                        ],
                    )
                    targets.remove(key)
                    yield key, row
        require(not targets, "Missing sessions")
        return
    # Same variables read from locally retained compressed MAT members.
    for i, p in sorted(targets):
        k = f"{p}{i:02d}"
        row = loadmat(folder / (k + ".mat"), simplify_cells=True)
        row.update(
            loadmat(
                folder / ("signal" + k + ".mat"),
                simplify_cells=True,
                variable_names=["tfm_ecg2", "fs_ecg"],
            )
        )
        yield (i, p), row


def buttons(values, hz):
    v = np.asarray(values, float)
    require(v.ndim == 1 and np.isfinite(hz) and hz > 0, "Button trace")
    edges = np.flatnonzero(np.diff(np.r_[0, (v < 1.7).astype("int8"), 0]))
    holds = edges.reshape(-1, 2) / hz
    holds = holds[holds[:, 1] - holds[:, 0] >= 0.150]
    if len(holds) != 2 or not (4 <= np.diff(holds[:, 0])[0] <= 42):
        return None
    return holds


def ecg_alignment(x, hz, time):
    """Lag of the median absolute bandpassed ECG around monitor stamps.

    Short runs of missing ECG samples separate filter spans. A shifted
    sample without finite support is never converted into voltage zero.
    """
    from scipy.signal import butter, sosfiltfilt

    require(hz == 2000, "Expected 2 kHz ECG")
    idx = np.flatnonzero(np.diff(np.r_[0, np.isfinite(x).astype("int8"), 0])).reshape(
        -1, 2
    )
    y = np.full(len(x), np.nan)
    sos = butter(3, [6, 30], btype="bandpass", fs=hz, output="sos")
    fs = int(hz)
    for i, j in idx:
        if j - i >= fs:
            y[i:j] = np.abs(sosfiltfilt(sos, x[i:j]))
    t = np.rint(time * fs).astype(int)
    t = t[(t >= 6 * fs) & (t < len(x) - 6 * fs)]
    if len(t) < 30:
        return [None] * 3
    grid = np.arange(-6000, 6001, 2)
    lags = []
    for start in (0, len(t) // 2 - 15, len(t) - 30):
        positions = t[start : start + 30, None] + (grid * 2)[None, :]
        stack = y[positions]
        complete = np.isfinite(stack).all(1)
        if sum(complete) < 15:
            lags.append(None)
            continue
        med = np.median(stack[complete], axis=0)
        lags.append(int(grid[med.argmax()]) if med.max() > 0 else None)
    return lags


def valid_beats(x):
    rate = x[:, 0]
    flag = np.isfinite(x) & (x > 0)
    joint = (
        flag.all(1)
        & (rate * x[:, 2] < 60000)
        & (x[:, 3] >= x[:, 4])
        & (x[:, 4] >= x[:, 5])
    )
    return joint, flag[:, :2].all(1)


@dataclass(frozen=True)
class Record:
    times: np.ndarray
    x: np.ndarray
    output: np.ndarray
    triggers: np.ndarray | None
    lags: list


def records(folder):
    data = {}
    codes = {}
    for k, row in sources(folder):
        rep = row["tfm_param"]
        t = row["tfm_param_time"]
        require(
            t.ndim == 1 and np.isfinite(t).all() and np.all(np.diff(t) > 0),
            "Beat clock",
        )
        x = np.column_stack([rep[c] for c in CHANNELS])
        y = rep["HZV"]
        require(x.shape == (len(t), 6) and y.shape == t.shape, "Beat records")
        trig = None
        if k[1] != "Resting":
            trig = buttons(row["tfm_intervention"], row["fs_intervention"])
        ecg = row["tfm_ecg2"]
        lags = ecg_alignment(ecg, row["fs_ecg"], t)
        data[k] = Record(t, x, y, trig, lags)
        h = hashlib.sha256()
        vectors = [t, x, y, ecg]
        if k[1] != "Resting":
            vectors.append(row["tfm_intervention"])
        for v in vectors:
            a = np.asarray(v, "<f8")
            h.update(str(a.shape).encode())
            h.update(a.tobytes())
        codes[k] = h.digest()
    digest = hashlib.sha256(b"".join(codes[k] for k in sorted(codes))).hexdigest()
    return data, digest


def support(data):
    result = {}
    for phase in PHASES:
        sel = [r for (i, p), r in data.items() if p == phase]
        x = np.vstack([r.x for r in sel])
        q, h = valid_beats(x)
        elapsed = [np.ptp(r.triggers[:, 0]) for r in sel if r.triggers is not None]
        lags = np.array([r.lags for r in sel], float)
        bad = (~np.isfinite(x)) | (x <= 0)
        observed = np.concatenate([r.output for r in sel])
        usable = h & np.isfinite(observed) & (observed > 0)
        mismatch = np.abs(observed[usable] - x[usable, 0] * x[usable, 1] / 1000)
        result[phase] = {
            "records": len(sel),
            "beats": len(x),
            "kept": int(q.sum()),
            "validPair": int(h.sum()),
            "absent": dict(zip(CHANNELS, bad.sum(0), strict=True)),
            "missing": dict(
                zip(CHANNELS, np.sum(~np.isfinite(x), axis=0), strict=True)
            ),
            "product": {
                "n": len(mismatch),
                "mae": mismatch.mean(),
                "p95": np.quantile(mismatch, 0.95),
            },
            "timed": len(elapsed),
            "duration": np.quantile(elapsed, [0, 0.5, 1]) if elapsed else None,
            "ecg": [
                {
                    "n": len(v),
                    "median": np.median(v),
                    "absP90": np.quantile(abs(v), 0.90),
                    "within50": int((abs(v) <= 50).sum()),
                    "within200": int((abs(v) <= 200).sum()),
                }
                if len(v)
                else {"n": 0}
                for v in (col[np.isfinite(col)] for col in lags.T)
            ],
        }
    return result


@dataclass(frozen=True)
class Panel:
    initial: np.ndarray
    targets: np.ndarray

    def __len__(self):
        return len(self.initial)

    def __post_init__(self):
        n, d = self.initial.shape
        require(d in (2, 6) and self.targets.shape == (n, STEPS, d + 1), "Panel shape")
        require(
            np.isfinite(self.initial).all() and np.isfinite(self.targets).all(),
            "Complete panel required",
        )

    def subset(self, idx):
        return Panel(self.initial[idx], self.targets[idx])


def valid_x(rec, n):
    full, both = valid_beats(rec.x)
    mask = full if n == 6 else both
    x = rec.x[mask, :n]
    return rec.times[mask], np.column_stack([x, x[:, 0] * x[:, 1] / 1000])


def panel(data, direction, channels=6, shift=0.0, release=False):
    require(direction in DIRECTIONS and channels in (2, 6), "Panel type")
    earlier, later = PHASES[:2] if direction == "up" else PHASES[1:]
    audit = Counter()
    records = []
    for pid in sorted({k[0] for k in data}):
        if (pid, earlier) not in data or (pid, later) not in data:
            continue
        audit["available"] += 1
        ref = data[pid, earlier]
        r = data[pid, later]
        if r.triggers is None:
            continue
        audit["triggers"] += 1
        prior, x = valid_x(ref, channels)
        x = x[prior > ref.times[-1] - 120]
        if len(x) < 20:
            continue
        audit["baseline"] += 1
        start, stop = r.triggers[:, int(release)] + shift
        t, y = valid_x(r, channels)
        edges = np.r_[np.linspace(start, stop, 4), stop + np.arange(10, 181, 10)]
        ids = np.searchsorted(t, edges)
        if np.min(np.diff(ids)) < 3:
            continue
        audit["complete"] += 1
        records.append(
            (
                np.median(x[:, :channels], axis=0),
                [np.median(y[i:j], axis=0) for i, j in itertools.pairwise(ids)],
            )
        )
    a = np.asarray([x for x, _ in records]).reshape(-1, channels)
    y = np.asarray([x for _, x in records]).reshape(-1, STEPS, channels + 1)
    return Panel(a, y), dict(audit)
