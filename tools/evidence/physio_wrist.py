"""Selective reader for the PhysioCGM raw archives on Figshare (CC0).

Use the ZIP central directories, then one bounded span per E4 recording.
No member path is used as a filesystem path. Only three named CSVs per
recording are read and cached. No ZIP extraction, pickle or external tools.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import os
import re
import time
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from http.client import IncompleteRead
from pathlib import Path
from urllib.request import Request, urlopen

if __package__:
    from .wrist_download import outside
else:
    from wrist_download import outside

DOI = "10.6084/m9.figshare.28136294.v1"
# Raw ZIP file IDs, byte counts and SHA-256 of the final 512 KiB including
# each central directory. These are NOT claimed to be whole-archive hashes.
ARCHIVES = (
    (
        51652388,
        809903768,
        "d90cdfc433ec98e492106b5373ea484163e516a4ee693306eb243f4e28d6e19a",
    ),
    (
        51653204,
        898491548,
        "51111a501f364f7d3231d90515039ee1894963476ed460c5f2004ca1e8565734",
    ),
    (
        51653708,
        844420157,
        "54b2b73aee7bd83b2132208472fb19ecbdd2e778d790c8f2d46252b2fbae5847",
    ),
    (
        51655547,
        882489348,
        "862d90747952b74cd4d398ac7cdbea821520bb36be95d1812b7ea94987cea185",
    ),
    (
        51655562,
        1017767759,
        "fa66f32e895fc99b21c968f181eb848fbd25a454e2eb878318352be740a7e3f6",
    ),
    (
        51655571,
        955264831,
        "7c926ab9e0439dcf2f071e96d0a4f359a473f98317340a7b6d8024b6dcb70e55",
    ),
    (
        51655574,
        937407974,
        "518d00d810ac923ec7c82bf20449a8bb76f39b29164f550567493668376b93b2",
    ),
    (
        51655595,
        785106838,
        "fce3fd39c2d8c8e3a69f23ed128428adeb7adb120973702f483d99c3dedbbea7",
    ),
    (
        51655601,
        1024655895,
        "0d9539b64a7c7e0ebf5fbe51d04556749cf478b595b024fe7f8891ef440d850f",
    ),
    (
        51655613,
        1010895920,
        "8d5f7d2c01d310833eefc7b72b23bd972b4d42290a9a6a13d815482667149feb",
    ),
)
TAIL = 524288
STREAMS = ("HR", "TEMP", "EDA")
HERE = Path(__file__).resolve().parent


def sha(data):
    return hashlib.sha256(data).hexdigest()


def fetch(file, total, first, end):
    if not (0 <= first < end <= total and end - first <= 2**21):
        raise ValueError("Invalid byte range")
    span = f"bytes={first}-{end - 1}"
    req = Request(
        f"https://ndownloader.figshare.com/files/{file}",
        headers={"Range": span, "Accept-Encoding": "identity"},
    )
    for tries in range(4):
        try:
            with urlopen(req, timeout=100) as r:
                if (
                    r.status != 206
                    or r.headers.get("Content-Range")
                    != f"bytes {first}-{end - 1}/{total}"
                ):
                    raise ValueError("Unexpected byte range")
                data = r.read(end - first + 1)
                if len(data) != end - first:
                    raise OSError("Short response")
                return data
        except (OSError, IncompleteRead) as err:
            if getattr(err, "code", None) in (401, 403, 404, 429) or tries == 3:
                raise
            time.sleep(2**tries)


class Spans(io.RawIOBase):
    """Read-only sparse file that preserves the absolute offsets of ZIP entries."""

    def __init__(self, size, tail):
        self.size = size
        self.tail = tail
        self.pos = 0
        self.chunk = b""
        self.start = 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def seek(self, offset, whence=0):
        pos = (0, self.pos, self.size)[whence] + offset
        if not 0 <= pos <= self.size:
            raise OSError("Outside archive")
        self.pos = pos
        return self.pos

    def tell(self):
        return self.pos

    def read(self, size=-1):
        end = self.size if size < 0 else min(self.size, self.pos + size)
        for start, buf in (
            (self.size - len(self.tail), self.tail),
            (self.start, self.chunk),
        ):
            if self.pos >= start and end <= start + len(buf):
                data = buf[self.pos - start : end - start]
                self.pos = end
                return data
        raise OSError("Range unavailable")


def entries(z):
    rows = {}
    for item in z.infolist():
        hit = re.fullmatch(r"e4/([^/]+)/(HR|TEMP|EDA)\.csv", item.filename)
        if not hit:
            continue
        key, signal = hit.groups()
        session = rows.setdefault(key, {})
        if (
            signal in session
            or item.flag_bits not in (0, 2)
            or item.compress_type not in (zipfile.ZIP_LZMA, zipfile.ZIP_STORED)
            or item.file_size > 8 * 1024**2
        ):
            raise ValueError("Unexpected wrist CSV")
        session[signal] = item
    if not rows or any(set(s) != set(STREAMS) for s in rows.values()):
        raise ValueError("Incomplete wrist stream set")
    return [rows[k] for k in sorted(rows)]


def checked(b, item):
    if len(b) != item.file_size or zlib.crc32(b) != item.CRC:
        raise ValueError("Unexpected wrist bytes")
    return b


def cache_path(root, file, index, stream):
    return root / f"{file}-{index:02d}-{stream}.csv.gz"


def cache(path, content):
    if path.exists():
        raise ValueError("Existing file")
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + f".{os.getpid()}.pending")
    temp.write_bytes(content)
    temp.replace(path)


def read_file(root, archive, download=False):
    root = outside(root)
    file, size, expected = archive
    path = root / f"{file}.dir"
    if path.exists():
        tail = path.read_bytes()
    elif download:
        tail = fetch(file, size, size - TAIL, size)
    else:
        raise FileNotFoundError(path)
    if len(tail) != TAIL or sha(tail) != expected:
        raise ValueError("Unexpected ZIP directory")
    if not path.exists():
        cache(path, tail)
    stream = Spans(size, tail)
    with zipfile.ZipFile(stream) as z:
        for index, row in enumerate(entries(z)):
            files = {k: cache_path(root, file, index, k) for k in STREAMS}
            if not all(p.exists() for p in files.values()):
                if not download:
                    raise FileNotFoundError("Missing channel")
                start = min(x.header_offset for x in row.values())
                stop = max(
                    x.header_offset + len(x.filename.encode()) + x.compress_size + 256
                    for x in row.values()
                )
                stream.chunk = fetch(file, size, start, min(stop, size))
                stream.start = start
            out = {}
            for name, p in files.items():
                item = row[name]
                if p.exists():
                    with gzip.open(p, "rb") as f:
                        b = checked(f.read(item.file_size + 1), item)
                else:
                    b = checked(z.read(item), item)
                    cache(p, gzip.compress(b, compresslevel=2, mtime=0))
                out[name] = b
            yield out


def verify(root, archive, download):
    rows = []
    for group in read_file(root, archive, download):
        rows.append([sha(group[k]) for k in STREAMS])
    return rows


def manifest(root, download=False, jobs=1):
    if jobs not in (1, 2, 3):
        raise ValueError("Choose 1, 2 or 3 workers")

    def one(archive):
        return verify(root, archive, download)

    with ThreadPoolExecutor(jobs) as pool:
        records = list(pool.map(one, ARCHIVES))
    n = sum(map(len, records))
    if n != 201:
        raise ValueError("Unexpected number of recordings")
    return {
        "source": DOI,
        "archives": len(ARCHIVES),
        "sessions": n,
        "signals": STREAMS,
        "combined_sha256": sha(json.dumps(records, separators=(",", ":")).encode()),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--jobs", type=int, default=1)
    p.add_argument("--check", action="store_true")
    opts = p.parse_args()
    meta = manifest(opts.root, opts.download, opts.jobs)
    body = json.dumps(meta, indent=2) + "\n"
    path = HERE / "physio_wrist.json"
    if opts.check:
        if path.read_text() != body:
            raise ValueError("Selected streams changed")
    else:
        path.write_text(body)
    print(body)


if __name__ == "__main__":
    main()
