"""Fetch only the open wrist streams needed for the four-channel study.

Two public releases. No dates are reconstructed. No exam grades are read.
All participant files stay outside the code tree. Large recordings are cached
individually as gzip files with hashes checked against the uncompressed data.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import time
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

if __package__:
    from . import meal_external as duke
else:
    import meal_external as duke

EXAM = "https://physionet.org/files/wearable-exam-stress/1.0.0/"
MANIFEST = "9b83f8414e3dc26b363d821614b9ae7a60ac8175d7231c43736f50fd2a3a7ed2"


def outside(root):
    p = Path(root).resolve()
    if p.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Use an external data folder")
    return p


def read(folder, base, path, digest, download=False):
    root = outside(folder)
    compressed = path.endswith(".csv")
    p = (root / (path + (".gz" if compressed else ""))).resolve()
    if not p.is_relative_to(root):
        raise ValueError("Invalid file")
    if p.is_file():
        reader = gzip.open if compressed else open
        with reader(p, "rb") as content:
            data = content.read()
    elif download:
        for trial in range(3):
            try:
                with urlopen(base + quote(path, safe="/"), timeout=120) as source:
                    data = source.read()
                break
            except OSError as err:
                if getattr(err, "code", None) in (401, 403, 404, 429) or trial == 2:
                    raise
                time.sleep(2 ** (trial + 1))
    else:
        raise FileNotFoundError(p)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Wrist stream checksum mismatch")
    if not p.exists():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(
            gzip.compress(data, compresslevel=2, mtime=0) if compressed else data
        )
    return data


def manifest(folder, *, exam=False, download=False):
    base, expected = (EXAM, MANIFEST) if exam else (duke.BASE, duke.SUMS)
    raw = read(folder, base, "SHA256SUMS.txt", expected, download)
    hashes = {
        p: h for h, p in (row.split(maxsplit=1) for row in raw.decode().splitlines())
    }
    read(folder, base, "LICENSE.txt", hashes["LICENSE.txt"], download)
    return hashes


def fetch(folder, *, exam=False):
    target = outside(folder) / ("exam" if exam else "duke")
    hashes = manifest(target, exam=exam, download=True)
    if exam:
        paths = [
            p
            for p in hashes
            if p.startswith("data/")
            and p.endswith(("/HR.csv", "/EDA.csv", "/TEMP.csv"))
        ]
        if len(paths) != 90:
            raise ValueError("Expected thirty exam sessions")
    else:
        paths = [
            f"{i:03}/{key}_{i:03}.csv"
            for i in range(1, 17)
            if i != 3
            for key in ("TEMP", "EDA")
        ]
    for i, path in enumerate(sorted(paths), 1):
        data = read(target, EXAM if exam else duke.BASE, path, hashes[path], True)
        print(
            f"{target.name} {i}/{len(paths)} · {len(data)} bytes verified", flush=True
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--exam", action="store_true")
    args = parser.parse_args()
    fetch(args.root, exam=args.exam)
