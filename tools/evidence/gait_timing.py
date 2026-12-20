"""Check kinematic landmarks against synchronized treadmill forces.

Derived only from the Figshare v6 release by Fukuchi, Fukuchi and Duarte.
See GAIT.md for attribution, participant split, measurement limits and units.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import math
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

from cadence import belt_signal, belt_strides, score
from ergometry import DYNAMICS, verify

INFO = "1bd39bd02dae423c415bc8a8092bde47ea3af7b1b30046984534a278197808e3"
ARCHIVE = "4939654308739a5ac020705869f599cca39ad7bb98628fbe43d5b59ec194774d"
GROUPS = ("fit", "young", "older")


def verify_file(file, digest):
    with file.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError(f"Check release and file integrity for {file.name}")


def landmarks(forward, hz, trim=1):
    """Find triplets in native frames. Input columns in metres relative to the pelvis."""
    import numpy as np
    from scipy.signal import butter, find_peaks, sosfiltfilt

    if (
        forward.ndim != 2
        or forward.shape[1] != 2
        or not np.isfinite(forward).all()
        or hz <= 12
    ):
        raise ValueError("Expected forward ankle and forefoot in metres")
    smooth = sosfiltfilt(butter(4, 6, fs=hz, output="sos"), forward, axis=0)
    peaks = find_peaks(smooth[:, 0], prominence=0.15, distance=math.ceil(0.68 * hz))[0]
    peaks = peaks[(peaks >= trim * hz) & (peaks < len(forward) - trim * hz)]
    a, b = peaks[:-1], peaks[1:]
    low = np.array(
        [i + smooth[i:j, 1].argmin() for i, j in zip(a, b, strict=True)], dtype=int
    )
    duty = (low - a) / (b - a)
    keep = (
        ((b - a) >= 0.75 * hz) & ((b - a) <= 2.8 * hz) & (duty >= 0.45) & (duty <= 0.85)
    )
    return np.stack([a[keep], low[keep], b[keep]], axis=1)


def pairs(kinematic, force):
    """Use seconds from the same origin. Reject repeats and nonmutual matching."""
    import numpy as np

    if len(kinematic) == 0 or len(force) == 0:
        return []
    idx = np.array([0, 2])
    dist = np.abs(kinematic[:, None, idx] - force[None, :, idx])
    closest = dist.argmin(axis=1)
    reverse = dist.argmin(axis=0)
    result = []
    for i, (j, end) in enumerate(closest):
        if j != end or not np.all(reverse[j] == i):
            continue
        if dist[i, j].max() <= 0.25 * (force[j, 2] - force[j, 0]):
            result.append((i, j))
    return result


def records(directory):
    import pandas as pd

    rows = pd.read_csv(
        io.BytesIO(verify(directory / "WBDSinfo.csv", INFO)), encoding="cp1252"
    )
    df = rows[rows.FileName.str.fullmatch(r"WBDS\d\dwalkT\d\dgrf\.txt")].copy()
    df["speed"] = df["GaitSpeed(m/s)"].astype(float)
    use = df[(df.TreadHands == "No") & df.speed.between(0.45, 1.05)].copy()
    if df.Subject.nunique() != 51 or use.FileName.duplicated().any():
        raise ValueError("Check treadmill inventory")
    use["split"] = [
        "older" if p.AgeGroup == "Older" else "fit" if p.Subject % 2 else "young"
        for p in use.itertuples()
    ]
    if use.groupby("split").size().to_dict() != {"fit": 39, "young": 39, "older": 48}:
        raise ValueError("Source eligibility changed")
    if use.groupby("Subject").split.nunique().max() != 1:
        raise ValueError("A participant appears in more than one group")
    return use


def short_gaps(frame):
    """Sensitivity analysis only. Bridge internal gaps up to 100 ms at 150 Hz."""
    import numpy as np

    values = frame.mask((frame == 0) | ~np.isfinite(frame))
    result = values.interpolate(method="linear", axis=0, limit=15, limit_area="inside")
    return None if result.isna().any().any() else result


def match_trial(z, row, *, bridge=False):
    import numpy as np
    import pandas as pd

    base = "51subjs/" + row.FileName[:-7]

    def read(suffix, fields):
        return pd.read_csv(
            io.BytesIO(z.read(base + suffix + ".txt")), sep="\t", usecols=fields
        )[fields]

    g = read("grf", ["Time", "Fy1", "Fy2", "COPz1", "COPz2"])
    m = read(
        "mkr",
        [
            "Time",
            "R.GTRX",
            "L.GTRX",
            "R.AnkleX",
            "R.HeelX",
            "R.MT1X",
            "R.MT5X",
            "R.AnkleZ",
            "L.AnkleZ",
        ],
    )
    if (
        abs(len(g) - len(m) * 2) > 2
        or not np.allclose(g.Time, np.arange(1, len(g) + 1))
        or not np.allclose(m.Time, np.arange(len(m)) / 150, atol=0.0006)
    ):
        return "clock"
    if not np.isfinite(m.to_numpy()).all() or (m.iloc[:, 1:] == 0).any().any():
        filled = short_gaps(m.iloc[:, 1:]) if bridge else None
        if filled is None:
            return "marker"
        m = m[["Time"]].join(filled)
    fy = g[["Fy1", "Fy2"]].to_numpy()
    normalized = belt_signal(fy, row.Mass * 9.80665, hz=300, trim=1)
    if isinstance(normalized, str):
        return normalized
    lateral = m["R.AnkleZ"] - m["L.AnkleZ"]
    cop = [
        g.loc[fy[:, j] > row.Mass * 9.80665 * 0.3, f"COPz{j + 1}"].median()
        for j in (0, 1)
    ]
    if not (
        lateral.median() > 0
        and (m["R.MT1X"] - m["R.HeelX"]).median() > 0
        and cop[1] > cop[0]
    ):
        return "axes"
    force = (belt_strides(normalized[:, 1], hz=300) + 300) / 300
    mid = (m["R.GTRX"] + m["L.GTRX"]) * 0.5
    ball = (m["R.MT1X"] + m["R.MT5X"]) * 0.5

    def events(site):
        trace = np.column_stack([m["R." + site + "X"] - mid, ball - mid]) * 0.001
        return landmarks(trace, 150) / 150

    k = events("Ankle")
    matched = pairs(k, force)
    if len(matched) < 8:
        return "few"
    h = events("Heel")
    heel = {j: h[i, 0] for i, j in pairs(h, force)}
    frame = pd.DataFrame(
        [
            {
                "ID": row.Subject,
                "trial": row.FileName,
                "split": row.split,
                "a": k[i, 0],
                "b": k[i, 1],
                "c": k[i, 2],
                "start": force[j, 0],
                "end": force[j, 1],
                "next": force[j, 2],
                "heel": heel.get(j, np.nan),
            }
            for i, j in matched
        ]
    )
    return (len(k), len(force), frame)


def trials(directory, *, bridge=False):
    import pandas as pd

    data = records(directory)
    archive = directory / "WBDSascii.zip"
    verify_file(archive, ARCHIVE)
    frames = []
    checks = {k: Counter() for k in GROUPS}
    with ZipFile(archive) as z:
        for row in data.itertuples():
            out = match_trial(z, row, bridge=bridge)
            if isinstance(out, str):
                checks[row.split][out] += 1
            else:
                k, f, frame = out
                checks[row.split].update(
                    {"motion": k, "force": f, "paired": len(frame)}
                )
                frames.append(frame)
    return pd.concat(frames, ignore_index=True), checks


def fit(df):
    sample = df[df.split == "fit"]
    stride = sample.c - sample.a
    return [
        round(
            float(
                ((sample[k] - sample[truth]) / stride)
                .groupby(sample.ID)
                .median()
                .median()
            ),
            7,
        )
        for k, truth in (("a", "start"), ("b", "end"))
    ]


# Locked on the odd-ID young group before running either evaluation group.
OFFSET = [-0.0264694, 0.0366071]


def evaluate(frame, offset):
    df = frame.copy()
    d = df.c - df.a
    df["rawOn"] = 1000 * (df.a - df.start)
    df["rawOff"] = 1000 * (df.b - df.end)
    df["on"] = df.rawOn - 1000 * d * offset[0]
    df["off"] = df.rawOff - 1000 * d * offset[1]
    df["heelError"] = 1000 * (df.heel - df.start)
    df["zero"] = 0.0
    df["trueDuty"] = 100 * (df.end - df.start) / (df.next - df.start)
    df["rawDuty"] = 100 * (df.b - df.a) / d
    df["adjusted"] = df.rawDuty - 100 * (offset[1] - offset[0])
    out = {
        "n": int(df.ID.nunique()),
        "trials": int(df.trial.nunique()),
        "strides": len(df),
    }
    for name, truth, model, base in [
        ("initial", "zero", "on", "rawOn"),
        ("final", "zero", "off", "rawOff"),
        ("stance", "trueDuty", "adjusted", "rawDuty"),
    ]:
        out[name] = score(df, truth, model, base)
        out[name]["rawBias"] = round(
            float((df[base] - df[truth]).groupby(df.ID).mean().mean()), 2
        )
    check = df.dropna(subset=["heelError"])
    out["heel"] = {
        "n": int(check.ID.nunique()),
        "strides": len(check),
        **score(check, "zero", "heelError", "rawOn"),
    }
    return out


def audit(directory):
    df, counts = trials(directory)
    if fit(df) != OFFSET:
        raise ValueError("Timing calibration changed")
    extra, screen = trials(directory, bridge=True)
    sensitivity = {}
    for key in ["young", "older"]:
        group = extra.loc[extra.split == key]
        sensitivity[key] = {**evaluate(group, OFFSET), "screen": screen[key]}
    return {
        "sensitivity": sensitivity,
        "offset": OFFSET,
        "screen": counts,
        **{key: evaluate(df.loc[df.split == key], OFFSET) for key in GROUPS},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = audit(args.directory)
    for name, data in result.items():
        print(name, data)
    js = (
        "// Fukuchi, Fukuchi & Duarte v6, CC BY 4.0. See tools/evidence/GAIT.md for reanalysis.\n(globalThis.HWMStudio ||= {}).GaitTiming = "
        + json.dumps(result, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_gait_timing.js")
    if args.check:
        if path.read_text() != js:
            raise SystemExit("Timing results changed")
    else:
        path.write_text(js)
