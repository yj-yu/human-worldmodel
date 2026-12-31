"""Private numeric cache for Ingraham et al. 2018 v4. Keep outside this checkout."""

from __future__ import annotations

import argparse
import hashlib
import io
import os
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]

DOI = "10.6084/m9.figshare.7473191.v4"
FILES = (
    (
        13842833,
        681478562,
        "d306d2ff5172805a50f55578c2ec4676e01057a8f976b5a64f1a1f8f9a7af57f",
    ),
    (
        13842842,
        842481834,
        "5270e029547c7ab3e6a3fd13a9c1959b5cda6a9120dcf8bd473c9ee8e57664a9",
    ),
    (
        13842845,
        770276342,
        "b731309e972dfbdd5ecaa411665ab9b7491cbb5386cb76613ef25445ca3101e1",
    ),
    (
        13842854,
        773837977,
        "c7e73253f55c99d3af45f8039411f436741aa90d73d02f8cb4dbbe990b634e02",
    ),
    (
        13842860,
        826989363,
        "7c99e66bd0761e7fa6b73d5f2ea32ea2a73dc8e027d56b1173b40b7d1cc5ac63",
    ),
    (
        13842881,
        950909056,
        "e11c0315c9bf058c50680ace0119018d289e3efd0975e142a6799ab8636e8874",
    ),
    (
        13842884,
        946963534,
        "a548ef51ec3e2a813975452aa76b238653b4d4883b2969be79cacd149f09ec17",
    ),
    (
        13842887,
        960931901,
        "7bf2a59312fae34adfcb6054f919469c42ebc8a37323fff7bb648a79bdf7093f",
    ),
    (
        13842893,
        986036341,
        "9cf12b074b7747eb66c3303bfbaa2fbe104535cd09011f13cc6ecff78b5a9dae",
    ),
    (
        13842896,
        850945396,
        "b601e4299175c55c73a47279c426e0f1b8eafcaac0d29208f8650770fbd942f7",
    ),
)
MUSCLE = (
    "Gluteus maximus",
    "Rectus femoris",
    "Vastus lateralis",
    "Semitendinosis",
    "Biceps femoris",
    "Medial gastrocnemius",
    "Soleus",
    "Tibialis anterior",
)
GASES = (
    "Time (s)",
    "Activity Code",
    "VO2 (mL/s)",
    "VCO2 (mL/s)",
    "RER",
    "Breath Frequency (1/min)",
    "Minute Ventiltation (L/min)",
    "Oxygen Saturation, SpO2 (%)",
    "Heart Rate (1/min)",
)
SITES = ("Waist", "Chest", "Left Ankle", "Right Ankle")
ROWS = list(range(2)) + [2 + 9 * i + j for i in range(len(SITES)) for j in range(3)]


def check_labels(f, group, labels, frequency=None):
    if frequency is not None and group["SamplingRate"][0, 0] != frequency:
        raise ValueError("Unexpected sample frequency")
    keys = group["Labels"][:]
    if len(keys) != len(labels) or len(keys) != len(group["Data"]):
        raise ValueError("Channel count")
    for row, wanted in zip(keys, labels, strict=True):
        if wanted is None:
            continue
        actual = tuple(
            "".join(chr(c) for c in f[item][:].ravel()).strip() for item in row
        )
        if actual != wanted:
            raise ValueError(f"Unexpected channel description {actual!r}")


def prepare_emg(raw):
    """Rectified EMG envelope, producing 50 Hz time-aligned bins without look-ahead."""
    from scipy.signal import butter, sosfilt

    high = butter(4, [30, 350], btype="bandpass", fs=1000, output="sos")
    low = butter(4, 5, btype="lowpass", fs=1000, output="sos")
    n = raw.shape[1] // 20
    env = np.full((18, n), np.nan, dtype=np.float64)
    env[:2] = raw[:2, 19 : 20 * n : 20]
    # A gap resets filter memory. Do not manufacture a pulse across a gap.
    for i in range(2, 18):
        x = raw[i, : 20 * n]
        mask = np.isfinite(x)
        cuts = np.flatnonzero(np.diff(np.r_[False, mask, False]))
        for a, b in cuts.reshape(-1, 2):
            if b - a < 20:
                continue
            y = sosfilt(low, np.abs(sosfilt(high, x[a:b])))
            start = (a + 19) // 20
            if b // 20 > start:
                env[i, start : b // 20] = np.maximum(0, y[20 * start - a + 19 :: 20])
    return env


def _unpack(path, source, subject):
    import h5py

    rows = [("Time (s)", "", ""), ("Activity Code", "", "")]
    acc = rows.copy()
    for site in SITES:
        acc.extend((site, "Acceleration (m/s^2)", d) for d in "xyz")
        acc.extend([None] * 6)
    acc.extend([None] * 18)
    emg = rows + [
        (side, "Raw EMG (V)", muscle)
        for side in ("Left Leg", "Right Leg")
        for muscle in MUSCLE
    ]
    groups = ["Walking", "Incline", "Backwards", "Running", "Cycling"] + (
        [] if subject == 1 else ["Stairs"]
    )
    entries = {}
    with h5py.File(io.BytesIO(source), "r") as f:
        data = f[f"Subject{subject:02}"]
        if not set(groups).issubset(data) or not all(
            k.rstrip("0123456789") in groups for k in data
        ):
            raise ValueError(f"Unexpected sessions {list(data)}")
        for task in data:
            group = data[task]
            gas = group["Metabolics_System"]
            imu = group["APDM_Accel"]
            signal = group["EMG"]
            check_labels(f, gas, [(k,) for k in GASES])
            check_labels(f, imu, acc, 128)
            check_labels(f, signal, emg, 1000)
            entries[task + "_breath"] = gas["Data"][:]
            entries[task + "_motion"] = imu["Data"][:][ROWS]
            raw = signal["Data"][:]
            entries[task + "_envelope"] = prepare_emg(raw)
            if task.startswith("Stairs"):
                entries[task + "_emg"] = raw
    np.savez_compressed(path, **entries)


def private(folder):
    folder = Path(folder).resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("Keep data outside the repository")
    return folder


def slot(folder, subject):
    if type(subject) is not int or subject not in range(1, 11):
        raise ValueError("Recording index")
    path = private(folder) / f"p{subject:02}.npz"
    stamp = path.with_suffix(".sha")
    for file in [path, stamp]:
        if file.is_symlink():
            raise ValueError("Use local files")
    return path, stamp


def open_cache(folder, subject):
    path, stamp = slot(folder, subject)
    if stamp.read_text(encoding="ascii").strip() != FILES[subject - 1][2]:
        raise ValueError("Unexpected source digest")
    return np.load(path, allow_pickle=False)


def checked(stream, subject):
    file, size, sha = FILES[subject - 1]
    body = io.BytesIO()
    digest = hashlib.sha256()
    while chunk := stream.read(1024 * 1024):
        if body.tell() + len(chunk) > size:
            raise ValueError(f"Overlong file {file}")
        body.write(chunk)
        digest.update(chunk)
    if body.tell() != size or digest.hexdigest() != sha:
        raise ValueError(f"Wrong file {file}")
    return body.getvalue()


def prepare(folder, subject, source_folder=None):
    folder = private(folder)
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    path, stamp = slot(folder, subject)
    file, size, sha = FILES[subject - 1]
    if path.exists():
        with open_cache(folder, subject) as z:
            if "Walking_breath" not in z or (subject > 1 and "Stairs_motion" not in z):
                raise ValueError("Incomplete cache")
        print("Existing recording", subject, flush=True)
        return
    if source_folder is None:
        with urllib.request.urlopen(
            f"https://ndownloader.figshare.com/files/{file}", timeout=300
        ) as r:
            source = checked(r, subject)
    else:
        local = private(private(source_folder) / f"Subject{subject:02}.mat")
        with local.open("rb") as stream:
            source = checked(stream, subject)
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        work = Path(temp)
        _unpack(work / path.name, source, subject)
        (work / stamp.name).write_text(sha + "\n", encoding="ascii")
        (work / stamp.name).replace(stamp)
        (work / path.name).replace(path)
    print("Prepared", file, size, "bytes", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--download",
        action="store_true",
        help="Read all ten pinned HTTPS files, 8.6 GB total",
    )
    group.add_argument("--local", type=Path, help="Directory with the ten MATLAB files")
    args = parser.parse_args()
    os.umask(0o077)
    for i in range(1, 11):
        prepare(args.folder, i, args.local)


if __name__ == "__main__":
    main()
