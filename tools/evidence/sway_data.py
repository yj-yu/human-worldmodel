"""Read the selected training and test marker files from PDS v1.

dos Santos, Fukuchi, Fukuchi & Duarte (2017), 10.6084/m9.figshare.4525082.v1.
See SWAY_PROTOCOL.md. Do not fetch the participants' metadata or static files.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

import numpy as np

URL = "https://api.figshare.com/v2/articles/4525082/versions/1"
RELEASE = "80383cae90a408ad14b0ca1fbffffce270b1cf3bb1c74d3fffeeba492cd63edb"
TRANSFER = "3059fc8c00a98dc0d8d0b31e31cb41590fc0eb470a73483ebd48870ca10f8f0a"
NAMES = (
    ("R.ASIS", "L.ASIS", "R.PSIS", "L.PSIS"),
    ("R.Shoulder", "L.Shoulder"),
    ("R.Front.Head", "L.Front.Head", "R.Back.Head", "L.Back.Head"),
)
RATE = 20
LENGTH = 60 * RATE
TRAIN = tuple(i for i in range(1, 50) if i % 5 != 4)
TEST = tuple(i for i in range(1, 50) if i % 5 == 4)


def manifest(raw: bytes, *, transfer=False) -> list:
    condition = "(?:CR|OF|CF)" if transfer else "OR"
    rows = sorted(
        (r["name"], r["id"], r["size"], r["supplied_md5"])
        for r in json.loads(raw)["files"]
        if re.fullmatch(rf"PDS\d\d{condition}[123]mkr\.txt", r["name"])
        and (not transfer or int(r["name"][3:5]) in TEST)
    )
    digest = hashlib.sha256(
        json.dumps(rows, separators=(",", ":")).encode()
    ).hexdigest()
    if digest != (TRANSFER if transfer else RELEASE):
        raise ValueError("Unexpected PDS v1 marker manifest")
    return rows


def verify(raw, record):
    name, _, size, digest = record
    if (
        len(raw) != size
        or hashlib.md5(raw, usedforsecurity=False).hexdigest() != digest
    ):
        raise ValueError(f"Download or file integrity failure for {name}")


def download(folder: Path, people, *, transfer=False):
    folder.mkdir(parents=True, exist_ok=True)
    with urlopen(URL, timeout=60) as f:
        raw = f.read(2_000_000)
    rows = manifest(raw)
    if transfer:
        rows.extend(manifest(raw, transfer=True))
    (folder / "metadata.json").write_bytes(raw)

    def get(row):
        name, ident, size, _ = row
        path = folder / (name + ".gz")
        if path.exists():
            verify(gzip.decompress(path.read_bytes()), row)
            return
        url = f"https://ndownloader.figshare.com/files/{ident}"
        with urlopen(url, timeout=90) as f:
            raw = f.read(size + 1)
        verify(raw, row)
        path.write_bytes(gzip.compress(raw, compresslevel=2, mtime=0))

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(get, (r for r in rows if int(r[0][3:5]) in people)))


def centres(raw: bytes) -> np.ndarray:
    stream = io.BytesIO(raw)
    header = stream.readline().decode("ascii").strip().split("\t")
    use = ["Time"] + [f"{m}_{axis}" for group in NAMES for m in group for axis in "XZ"]
    if any(header.count(m) != 1 for m in use):
        raise ValueError("Missing or duplicate marker")
    points = np.loadtxt(stream, delimiter="\t", usecols=[header.index(n) for n in use])
    if points.shape != (6000, len(use)) or not np.isfinite(points).all():
        raise ValueError("Incomplete or invalid motion record")
    if not np.allclose(points[:, 0], np.arange(6000) / 100, atol=1e-6, rtol=0):
        raise ValueError("Unexpected resolution or timing gap")
    result = []
    start = 1
    for group in NAMES:
        stop = start + len(group) * 2
        result.append(
            points[:, start:stop].reshape(LENGTH, 5 * len(group), 2).mean(axis=1)
        )
        start = stop
    return 1000 * np.concatenate(result, axis=1)


def trials(folder: Path, people, condition="OR"):
    rows = manifest((folder / "metadata.json").read_bytes(), transfer=condition != "OR")
    data, excluded = [], []
    for person in people:
        group = []
        for record in rows:
            name = record[0]
            if int(name[3:5]) != person or name[5:7] != condition:
                continue
            raw = gzip.decompress((folder / (name + ".gz")).read_bytes())
            verify(raw, record)  # Missing or altered downloads must be repaired.
            try:
                group.append(centres(raw))
            except ValueError as exc:
                excluded.append((name, str(exc)))
        if not group:
            raise ValueError("No usable trial for a prespecified participant")
        data.append(np.stack(group))
    return data, excluded


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "folder", type=Path, help="external cache (outside this repository)"
    )
    cli.add_argument("--include-test", action="store_true")
    cli.add_argument(
        "--transfer",
        action="store_true",
        help="also include the ten test participants in all conditions",
    )
    args = cli.parse_args()
    if Path(__file__).resolve().parents[2] in [
        args.folder.resolve(),
        *args.folder.resolve().parents,
    ]:
        cli.error("Choose an external cache directory")
    download(
        args.folder,
        TRAIN + TEST if (args.include_test or args.transfer) else TRAIN,
        transfer=args.transfer,
    )
