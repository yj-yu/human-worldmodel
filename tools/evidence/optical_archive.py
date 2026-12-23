"""Read only the synchronized numeric fields of the pinned UCI PPG-DaLiA zip.

The upstream files are Python 2 protocol 0. Never unpickle recordings or
evaluate opcodes. Identify the archive by digest first, then scan a fixed
prefix for numeric buffers. Skip chest signals and the questionnaire.
"""

from __future__ import annotations

import codecs
import hashlib
import io
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SHA = "fcda4d13f6475e88a24f1ef9658627dc98e04dd5c5dd790cd2b0a1a22e31913b"
LENGTH = 2_864_337_783
CHUNK = 1 << 20
PEOPLE = range(1, 16)
MEMBERS = {f"PPG_FieldStudy/S{i}/S{i}.pkl": i for i in PEOPLE}


@dataclass(frozen=True)
class Record:
    acceleration: np.ndarray
    optical: np.ndarray
    label: np.ndarray
    activity: np.ndarray
    rpeaks: np.ndarray


def fields(body):
    """Read token boundaries in the common prefix through the activity array.

    Find line ends in place. A single unused chest field can span 600 MB.
    Names and buffer positions refer only to this immutable archive.
    """
    values = {}
    p = 0
    for i in range(404):
        tag = body[p : p + 1]
        p += 1
        if tag in (b"(", b"d", b"t", b"R", b"N", b"b", b"s"):
            continue
        if tag == b"c":
            # A global reference is two lines of text. Skip it entirely.
            for _ in range(2):
                p = body.index(b"\n", p) + 1
            continue
        if tag not in (b"S", b"I", b"L", b"p", b"g"):
            raise ValueError("Unexpected record layout")
        end = body.index(b"\n", p)
        if tag == b"S":
            if body[p : p + 1] not in (b"'", b'"') or body[p] != body[end - 1]:
                raise ValueError("Missing string boundary")
            if end - p <= 80 or i in (43, 262, 286, 376, 400):
                if end - p > 40_000_000:
                    raise ValueError("Oversized wrist or reference field")
                values[i] = codecs.escape_decode(body[p + 1 : end - 1])[0]
        else:
            values[i] = int(body[p:end].removesuffix(b"L"))
        p = end + 1
    return values


def record(values):
    # The wrist ACC key and numeric dtype are references to previously
    # declared strings. Require little-endian, row-major arrays.
    expected = {
        3: b"rpeaks",
        25: b"i4",
        33: b"<",
        42: 0,
        47: b"signal",
        52: b"chest",
        57: b"ACC",
        58: 12,
        77: b"f8",
        82: 14,
        85: b"<",
        238: b"wrist",
        243: 12,
        258: 3,
        260: 14,
        261: 0,
        266: b"BVP",
        282: 1,
        284: 14,
        285: 0,
        339: b"label",
        358: b"f8",
        366: b"<",
        375: 0,
        380: b"activity",
        396: 1,
        398: 14,
        399: 0,
    }
    if any(values.get(i) != value for i, value in expected.items()):
        raise ValueError("Unexpected keys, dimensions, order or dtype")

    def array(size_idx, buf_idx, ncols=1, dtype="<f8"):
        n = values[size_idx]
        x = np.frombuffer(values[buf_idx], dtype=dtype)
        if n <= 0 or len(x) != n * ncols:
            raise ValueError("Inconsistent sensor dimensions")
        return x if ncols == 1 else x.reshape(n, ncols)

    return Record(
        array(257, 262, 3),
        array(281, 286),
        array(354, 376),
        array(395, 400),
        array(20, 43, dtype="<i4"),
    )


def receive(stream):
    """Allow a piped UCI file where retaining a 2.9 GB local copy is costly."""
    b = io.BytesIO()
    while chunk := stream.read(CHUNK):
        if b.tell() + len(chunk) > LENGTH + 8 * CHUNK:
            raise ValueError("Oversized UCI file")
        b.write(chunk)
    b.seek(0)
    return b


def checked(stream):
    h = hashlib.sha256()
    while chunk := stream.read(CHUNK):
        h.update(chunk)
    if stream.tell() != LENGTH or h.hexdigest() != SHA:
        raise ValueError("Unexpected PPG-DaLiA data.zip digest")
    stream.seek(0)
    with zipfile.ZipFile(stream) as z:
        files = [f for f in z.infolist() if f.filename.endswith(".pkl")]
        if len(files) != 15 or {m.filename for m in files} != set(MEMBERS):
            raise ValueError("Unexpected participant list")
        for entry in sorted(files, key=lambda e: e.header_offset):
            if entry.file_size > 1_700_000_000:
                raise ValueError("Unexpected participant file size")
            yield MEMBERS[entry.filename], record(fields(z.read(entry)))


def read(path: Path):
    """Support the original data.zip and UCI's version with an outer zip."""
    if str(path) == "-":
        src = receive(sys.stdin.buffer)
    else:
        if path.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
            raise ValueError("Keep the archive outside this checkout")
        src = path.open("rb")
    with src:
        src.seek(0, 2)
        size = src.tell()
        src.seek(0)
        if size == LENGTH:
            yield from checked(src)
        elif LENGTH < size <= LENGTH + 8 * CHUNK:
            with zipfile.ZipFile(src) as outer:
                info = outer.getinfo("data.zip")
                if info.compress_type != zipfile.ZIP_STORED or info.file_size != LENGTH:
                    raise ValueError("Unexpected UCI wrapper")
                with outer.open(info) as stream:
                    yield from checked(stream)
        else:
            raise ValueError("Unexpected PPG-DaLiA archive size")
