"""Select and harmonise TU Delft standing trajectories for external evaluation.

Source: Leeuwis, van Aerts, Seth & Forbes (2026), DataverseNL v1.1,
doi:10.34894/rawehm, CC BY 4.0. See SWAY_EXTERNAL_PROTOCOL.md.
The default fetches the 51 preferred-stance members. --targets selects only
the 152 prescribed targets in SWAY_PREFIX_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import os
import re
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

import numpy as np

URL = "https://dataverse.nl/api/access/datafile/616439"
SIZE = 3306018069
TAIL = 170000
DIRECTORY = "f00b720a821f11ced9fdbd7cac96bed178d8da344cefbdd33959914f1320a1be"
PREFERRED = re.compile(r"(S[0-9]{2})_T[0-9]{2}_(?:pref)?_(V|NV)_mkr[.]trc")
TASKS = ("-2", "0", "2", "4", "6", "10")
PRESCRIBED = re.compile(r"(S[0-9]{2})_T[0-9]{2}_(?:target)?_(-2|0|2|4|6|10)_mkr[.]trc")
MARKERS = ("RASI", "LASI", "RPSI", "LPSI", "RACR", "LACR", "RHF", "LHF", "RHB", "LHB")
MIN_ORIGINS = 1000


class Invalid(ValueError):
    """An exclusion specified before external testing."""


@dataclass(frozen=True)
class Record:
    member: str
    person: str
    condition: str
    start: int
    stop: int

    @property
    def stem(self):
        return Path(self.member).stem


def read_bytes(start, stop):
    request = Request(
        URL,
        headers={
            "Range": f"bytes={start}-{stop - 1}",
            "User-Agent": "HumanWorldModel-PDS-replication/1",
        },
    )
    for attempt in range(4):
        try:
            with urlopen(request, timeout=95) as res:
                if (
                    res.status != 206
                    or res.headers["Content-Range"]
                    != f"bytes {start}-{stop - 1}/{SIZE}"
                ):
                    raise ValueError("Expected the pinned byte range")
                body = res.read(stop - start + 1)
                if len(body) != stop - start:
                    raise OSError("Incomplete member download")
                return body
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2**attempt)


def records(tail, *, prescribed=False):
    pattern = PRESCRIBED if prescribed else PREFERRED
    if hashlib.sha256(tail).hexdigest() != DIRECTORY:
        raise ValueError("Archive directory changed")
    with ZipFile(io.BytesIO(tail)) as z:
        files = sorted(z.infolist(), key=lambda item: item.header_offset)
        offsets = [item.header_offset for item in files] + [z.start_dir]
        out = []
        for i, item in enumerate(files):
            hit = pattern.fullmatch(Path(item.filename).name)
            if not hit:
                continue
            # zipfile reports offsets relative to the supplied suffix.
            start = SIZE - TAIL + offsets[i]
            stop = SIZE - TAIL + offsets[i + 1]
            if not (
                0 <= start < stop <= SIZE
                and stop - start <= 30000000
                and item.file_size <= 60000000
            ):
                raise ValueError("Unexpected member size")
            out.append(Record(item.filename, *hit.groups(), start, stop))
    expected = (
        dict(zip(TASKS, (26, 25, 24, 25, 26, 26), strict=True))
        if prescribed
        else {"V": 25, "NV": 26}
    )
    if (
        len({r.stem for r in out}) != sum(expected.values())
        or any(sum(r.condition == k for r in out) != n for k, n in expected.items())
        or len({r.person for r in out}) != 13
    ):
        raise ValueError("Unexpected selection")
    return out


def extract(cache, tail, r, chunk):
    # A sparse file lets ZipFile check the local header, compressed stream
    # and member CRC. Never extract a path or cache the full archive.
    with tempfile.TemporaryFile(dir=cache) as tmp:
        tmp.seek(SIZE - TAIL)
        tmp.write(tail)
        tmp.seek(r.start)
        tmp.write(chunk)
        with ZipFile(tmp) as z:
            raw = z.read(r.member)
            if len(raw) != z.getinfo(r.member).file_size:
                raise ValueError("Invalid member length")
            return raw


def coordinates(raw):
    stream = io.BytesIO(raw)
    header = [
        stream.readline().decode("ascii").rstrip("\r\n").split("\t") for _ in range(6)
    ]
    spec = header[2]
    if spec[:2] != ["100", "100"] or spec[4] != "mm":
        raise ValueError("Unexpected camera rate or unit")
    names = header[3]
    if any(names.count(m) != 1 for m in MARKERS):
        raise Invalid("marker names")
    indices = [0, 1] + [names.index(m) + axis for m in MARKERS for axis in range(3)]
    if any(header[4][j][:1] != "XYZ"[i % 3] for i, j in enumerate(indices[2:])):
        raise ValueError("Unexpected TRC axes")
    data = stream.read()
    try:
        values = np.loadtxt(io.BytesIO(data), delimiter="\t", usecols=indices, ndmin=2)
    except ValueError:
        # MATLAB writes blank floating point cells in some exports.
        values = np.genfromtxt(
            io.BytesIO(data), delimiter="\t", usecols=indices, ndmin=2, loose=False
        )
    n = len(values)
    if n != int(spec[2]) or values.shape[1] != 32:
        raise ValueError("TRC dimensions")
    if (
        n < 6000
        or not np.isfinite(values[:, :2]).all()
        or not np.all(np.diff(values[:, 0]) == 1)
        or not np.all(np.abs(np.diff(values[:, 1]) - 0.01) <= 0.001 + 1e-10)
    ):
        raise Invalid("duration or timing")
    return values[:, 2:].reshape(n, 10, 3)


def convert(markers):
    """Calibrate on the first second only, then take forward 50 ms blocks."""
    good = (np.isfinite(markers).all(axis=2) & (markers != 0).any(axis=2)).all(axis=1)
    xz = markers[:, :, [0, 2]]
    calibration = xz[:100][good[:100]]
    if len(calibration) < 50:
        raise Invalid("incomplete calibration")
    mean = calibration.mean(axis=0)
    right = mean[4] - mean[5]
    span = np.linalg.norm(right)
    if span < 100:
        raise Invalid("shoulder span")
    right = right / span
    front = np.array([right[1], -right[0]])
    depth = front @ (mean[:2].mean(axis=0) - mean[2:4].mean(axis=0))
    if abs(depth) < 20:
        raise Invalid("pelvis depth")
    front *= np.sign(depth)
    n = len(markers) // 5
    blocks = xz[: 5 * n].reshape(n, 5, 10, 2)
    valid = good[: 5 * n].reshape(n, 5).all(axis=1)
    blocks[~valid] = 0
    axes = np.column_stack((front, right))
    sites = [
        blocks[:, :, a:b].mean(axis=(1, 2)) @ axes for a, b in [(0, 4), (4, 6), (6, 10)]
    ]
    result = np.concatenate(sites, axis=1)
    result[~valid] = np.nan
    return result


def origins(data):
    # A 40-block window runs from t-34 to t+5, inclusive.
    valid = np.isfinite(data).all(axis=1)
    starts = np.lib.stride_tricks.sliding_window_view(valid, 40).all(axis=1)
    return np.flatnonzero(starts) + 34


def prepare(raw):
    try:
        data = convert(coordinates(raw))
    except Invalid as exc:
        return np.empty((0, 6)), str(exc)
    return data, "" if len(origins(data)) >= MIN_ORIGINS else "coverage"


def read(cache, r):
    with np.load(cache / (r.stem + ".npz"), allow_pickle=False) as f:
        if f["archive"].item() != DIRECTORY or f["member"].item() != r.member:
            raise ValueError("Wrong trajectory cache")
        data = f["positions"]
        if data.ndim != 2 or data.shape[1] != 6 or np.isinf(data).any():
            raise ValueError("Invalid marker cache")
        return data, f["reason"].item(), f["source_sha256"].item()


def fetch(cache, workers=2, *, prescribed=False):
    cache.mkdir(exist_ok=True, parents=True)
    path = cache / "delft.tail"
    tail = path.read_bytes() if path.exists() else read_bytes(SIZE - TAIL, SIZE)
    targets = records(tail, prescribed=prescribed)
    if not path.exists():
        path.write_bytes(tail)

    def download(r):
        final = cache / (r.stem + ".npz")
        if not final.exists():
            chunk = read_bytes(r.start, r.stop)
            raw = extract(cache, tail, r, chunk)
            positions, reason = prepare(raw)
            part = cache / (r.stem + ".partial.npz")
            np.savez_compressed(
                part,
                positions=positions,
                reason=reason,
                member=r.member,
                archive=DIRECTORY,
                source_sha256=hashlib.sha256(raw).hexdigest(),
            )
            os.replace(part, final)
        data, reason, _ = read(cache, r)
        return (len(data), len(origins(data)) if len(data) else 0, reason)

    with ThreadPoolExecutor(workers) as pool:
        for n, (frames, usable, reason) in enumerate(pool.map(download, targets), 1):
            print(
                f"{n:02d} / {len(targets)}   {frames} blocks   {usable} origins   {reason}",
                flush=True,
            )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cache", type=Path)
    cli.add_argument("--workers", type=int, choices=(1, 2, 3), default=2)
    cli.add_argument(
        "--targets",
        action="store_true",
        help="Fetch prescribed targets instead of preferred stance",
    )
    args = cli.parse_args()
    fetch(args.cache, args.workers, prescribed=args.targets)
