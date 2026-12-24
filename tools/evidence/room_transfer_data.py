"""Read selected numeric columns and the clock from each public release file.

Source: Van Rooyen et al. (2026), DOI 10.17632/47gjkbm29h.2, CC BY 4.0.
The files are pickles. Never unpickle them. Check their hashes and inspect
only literal records up to the first table's metadata with pickletools.
"""

from __future__ import annotations

import hashlib
import json
import pickletools
import subprocess
import zlib
from pathlib import Path

import numpy as np

MANIFEST = Path(__file__).with_name("room_transfer_sources.json")
RELEASE = "https://data.mendeley.com/public-api/zip/47gjkbm29h/download/2"


def checked(data: bytes, row: dict) -> bytes:
    if len(data) != row["size"] or hashlib.sha256(data).hexdigest() != row["sha256"]:
        raise ValueError("Unrecognised room sensor release")
    return data


def fetch(row: dict) -> bytes:
    """Request just the compressed member, omitting the survey and images."""
    n = row["compressed"]
    start = row["offset"]
    packed = subprocess.check_output(
        [
            "curl",
            "-fsSL",
            "--max-filesize",
            str(n),
            "--max-time",
            "180",
            "--retry",
            "2",
            "--range",
            f"{start}-{start + n - 1}",
            RELEASE,
        ]
    )
    if len(packed) != n:
        raise ValueError("Expected a byte range from the version 2 ZIP")
    decoder = zlib.decompressobj(-15)
    data = decoder.decompress(packed, row["size"] + 1)
    if not decoder.eof or decoder.unused_data:
        raise ValueError("Bad archive range")
    return checked(data, row)


def read_columns(
    data: bytes, home: int, fields: tuple[str, ...]
) -> tuple[np.ndarray, ...]:
    """Read only the requested contiguous little-endian float64 columns.

    Resolve each column by its label and the corresponding integer
    placement slice, not by the order of the blocks in the file.
    """
    tokens = []
    blocks = []
    for op, value, pos in pickletools.genops(data):
        if op.name in {"FRAME", "MEMOIZE"}:
            continue
        if op.name == "SHORT_BINUNICODE":
            tokens.append(value)
            if value == "_flags":
                break
        elif op.name == "BINBYTES":
            blocks.append((len(tokens), pos + 5, len(value)))
            tokens.append("BINBYTES")
        elif op.name in {"BININT", "BININT1", "BININT2", "SHORT_BINBYTES"}:
            tokens.append(value)
        else:
            tokens.append(op.name)

    if (
        tokens[:4] != ["PROTO", "EMPTY_DICT", "MARK", f"p{home}"]
        or tokens[-1] != "_flags"
    ):
        raise ValueError("Unexpected first table")
    if tokens[38] != "f8" or "<" not in tokens[:55] or b"ns" not in tokens[-115:]:
        raise ValueError("Unexpected cell type or clock resolution")
    label = tokens.index("living_co2")
    begin = max(i for i in range(label) if tokens[i] == "EMPTY_LIST") + 2
    names = tokens[begin : tokens.index("APPENDS", begin)]
    if len(set(names)) != len(names):
        raise ValueError("Ambiguous headers")
    k, location, size = blocks[-1]
    count = tokens[33]
    if (
        size != count * 8
        or "M8" not in tokens[k - 100 : k]
        or tokens[k - 1] != "NEWFALSE"
    ):
        raise ValueError("Unexpected timestamp layout")
    times = np.frombuffer(data, dtype="<i8", count=count, offset=location)

    def column(key: str) -> np.ndarray:
        index = names.index(key)
        locations = []
        for j, start, length in blocks[:-1]:
            # The first block declares builtins.slice. The others use
            # a three-integer placement following a memo reference.
            offset = j + (6 if tokens[j + 3] == "builtins" else 4)
            if tokens[offset : offset + 4] == [index, index + 1, 1, "TUPLE3"]:
                if (
                    length != size
                    or tokens[j - 1] != "NEWFALSE"
                    or "f8" not in tokens[:j]
                ):
                    raise ValueError("Unexpected vector layout")
                locations.append(start)
        if len(locations) != 1:
            raise ValueError("Expected one numeric column")
        return np.frombuffer(data, dtype="<f8", count=count, offset=locations[0])

    return times.copy(), *(column(k).copy() for k in fields)


def literals(data: bytes, home: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    return read_columns(
        data, home, ("living_co2", "bedroom_co2" if home == 1 else "bedroom1_co2")
    )


def series(directory: Path, download: bool = False, *, reader=literals):
    rows = json.loads(MANIFEST.read_text())
    for row in rows:
        path = directory / row["name"]
        if not path.exists() and download:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(fetch(row))
        yield row["id"], reader(checked(path.read_bytes(), row), row["id"])
