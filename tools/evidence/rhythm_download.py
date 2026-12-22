"""Download the selected AGH v1 walking records to a private directory.

Source and terms in RHYTHM_PROTOCOL.md. Only public, unrestricted files from
the CC BY 4.0 v1 release of 10.58032/AGH/D5WLM0. Do not include the downloaded
CSVs, individual estimates or metadata in the application or repository.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ORIGIN = "https://agh.rodbuk.pl/api/"
RELEASE = ORIGIN + "datasets/:persistentId/?persistentId=doi:10.58032/AGH/D5WLM0"
SELECT = {"00_README.txt", "participants.csv", "data_dictionary.csv", "trials.csv"}
NAME = re.compile(
    r"S(?:0[1-9]|1[0-4])_(?:free_breathing|guided_(?:[234]to1|[357]to2))_(?:spirometry|locomotion)\.csv"
)
BELT = re.compile(r"S(?:0[1-9]|1[0-4])_guided_(?:[234]to1|[357]to2)_respiration\.csv")
ROOT = Path(__file__).resolve().parents[2]


def fetch(url: str) -> bytes:
    return subprocess.check_output(
        [
            "curl",
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--proto",
            "=https",
            "--retry",
            "2",
            "--max-time",
            "75",
            url,
        ]
    )


def included(folder: Path, name: str, belt: bool):
    return folder / (name + ".gz" if belt else name)


def original(path: Path, belt: bool):
    return gzip.decompress(path.read_bytes()) if belt else path.read_bytes()


def digest(folder: Path, names: list[str], belt=False) -> str:
    h = hashlib.sha256()
    for name in sorted(names):
        h.update(
            name.encode() + b"\0" + original(included(folder, name, belt), belt) + b"\0"
        )
    return h.hexdigest()


def download(folder: Path, belt=False):
    folder = folder.resolve()
    if folder == ROOT or ROOT in folder.parents:
        raise ValueError("Choose a private folder outside the source tree")
    meta = json.loads(fetch(RELEASE))["data"]["latestVersion"]
    if (meta["versionNumber"], meta["versionMinorNumber"], meta["license"]["name"]) != (
        1,
        0,
        "CC BY 4.0",
    ):
        raise ValueError(
            "Review the new source version and its license before continuing"
        )
    files = {}
    for f in meta["files"]:
        d = f["dataFile"]
        name = d["filename"]
        if BELT.fullmatch(name) if belt else (name in SELECT or NAME.fullmatch(name)):
            if (
                f["restricted"]
                or d["checksum"]["type"] != "MD5"
                or d["filesize"] > (12000000 if belt else 7000000)
                or name in files
            ):
                raise ValueError("Unexpected source file")
            files[name] = d
    if len(files) != (84 if belt else 200):
        raise ValueError("Unexpected number of files for AGH v1")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)

    def one(name):
        d = files[name]
        dst = included(folder, name, belt)
        if dst.is_symlink():
            raise ValueError("Cannot use symbolic links")
        raw = (
            original(dst, belt)
            if dst.exists()
            else fetch(ORIGIN + "access/datafile/" + str(int(d["id"])))
        )
        if (
            len(raw) != d["filesize"]
            or hashlib.md5(raw, usedforsecurity=False).hexdigest()
            != d["checksum"]["value"]
        ):
            raise ValueError(f"Source integrity check failed for {name}")
        if not dst.exists():
            with dst.open("xb") as out:
                out.write(gzip.compress(raw, compresslevel=2, mtime=0) if belt else raw)
        return len(raw)

    with ThreadPoolExecutor(max_workers=3) as pool:
        sizes = list(pool.map(one, files))
    print(
        "Files",
        len(sizes),
        "bytes",
        sum(sizes),
        "SHA-256",
        digest(folder, list(files), belt),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument(
        "--belt",
        action="store_true",
        help="Download the 84 guided chest files instead, stored with gzip compression",
    )
    args = parser.parse_args()
    download(args.folder, args.belt)
