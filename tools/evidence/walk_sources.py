"""Download selected CC BY 4.0 walking files directly from PhysioNet.

Run outside the repository. See WALKING.md. Does not fetch EEG or extract
archives. Every download and cache hit is checked against the v1 manifest.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from cadence import MANIFEST, gait_manifest

SITE = "https://physionet.org/files/multimodal-gait-dataset/1.0.0/"


def match_files(name, *, force=False, motion=False):
    if name in ("LICENSE.txt", "Dataset/subject-info.csv"):
        return True
    if motion and name == "Dataset/IMU_Data/IMU.tar.gz":
        return True
    if motion and re.fullmatch(r"Dataset/EMG_Data/EMG_S\d+_(0\.5|0\.75|1)\.csv", name):
        return True
    return bool(
        force and re.fullmatch(r"Dataset/FP_Data/FP_S\d+_(0\.5|0\.75|1)\.csv", name)
    )


def checksum(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def download(directory, name, digest):
    target = directory / name
    if target.exists():
        if checksum(target) != digest:
            raise ValueError(f"Different file already exists: {target.name}")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temp = tempfile.mkstemp(dir=target.parent)
    os.close(fd)
    tmp = Path(temp)
    try:
        subprocess.run(
            [
                "curl",
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--retry",
                "3",
                "--proto",
                "=https",
                "--max-time",
                "3600",
                SITE + name,
                "-o",
                str(tmp),
            ],
            check=True,
        )
        if checksum(tmp) != digest:
            raise ValueError("Published checksum mismatch")
        # Do not replace an existing local file during concurrent fetches.
        os.link(tmp, target)
    finally:
        tmp.unlink(missing_ok=True)


def fetch(directory, force, motion):
    download(directory, "SHA256SUMS.txt", MANIFEST)
    all_files = gait_manifest(directory)
    names = [
        name for name in all_files if match_files(name, force=force, motion=motion)
    ]
    if len(names) != 2 + 173 * int(force) + 170 * int(motion):
        raise ValueError("Incomplete list")

    def one(name):
        download(directory, name, all_files[name])

    with ThreadPoolExecutor(3) as pool:
        for i, _ in enumerate(pool.map(one, names), 1):
            if i % 25 == 0 or i == len(names):
                print(f"Verified {i}/{len(names)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument(
        "--force-plates", action="store_true", help="173 files, approximately 2.2 GB"
    )
    parser.add_argument(
        "--motion", action="store_true", help="EMG and IMU files, approximately 4 GB"
    )
    args = parser.parse_args()
    if not (args.force_plates or args.motion):
        parser.error("Choose --force-plates or --motion")
    fetch(args.directory, args.force_plates, args.motion)
