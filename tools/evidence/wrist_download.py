"""Fetch only the open wrist streams needed for the four-channel study.

Two public releases. No dates are reconstructed. No exam grades are read.
All participant files stay outside the code tree. Large recordings are cached
individually as gzip files with hashes checked against the uncompressed data.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import re
import time
from http.client import IncompleteRead
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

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


def _download(url, *, chunk=None):
    """Resume a large CSV at a validated byte boundary after short transfers."""
    blocks = []
    size = total = None
    offset = failures = 0
    while total is None or offset < total:
        try:
            req = Request(url, headers={"Accept-Encoding": "identity"})
            if chunk:
                req.add_header("Range", f"bytes={offset}-{offset + chunk - 1}")
            with urlopen(req, timeout=180) as source:
                if source.status == 206:
                    span = re.fullmatch(
                        r"bytes (\d+)-(\d+)/(\d+)",
                        source.headers.get("Content-Range", ""),
                    )
                    if not span:
                        raise ValueError("Missing byte range")
                    start, end, length = map(int, span.groups())
                    if (
                        start != offset
                        or end >= length
                        or end < start
                        or not chunk
                        or end >= start + chunk
                        or total not in (None, length)
                    ):
                        raise ValueError("Unexpected byte range")
                    total = length
                    size = end - start + 1
                elif source.status == 200 and not offset:
                    total = size = None
                else:
                    raise ValueError("Server did not honor the byte range")
                data = source.read()
                if size is None:
                    return data
                if len(data) != size:
                    raise OSError("Incomplete wrist stream")
            blocks.append(data)
            offset += size
            failures = 0
        except (OSError, IncompleteRead) as err:
            if getattr(err, "code", None) in (401, 403, 404, 429) or failures == 3:
                raise
            failures += 1
            time.sleep(2**failures)
    return b"".join(blocks)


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
        chunk = 12 * 1024**2 if base == duke.BASE and compressed else None
        data = _download(base + quote(path, safe="/"), chunk=chunk)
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
