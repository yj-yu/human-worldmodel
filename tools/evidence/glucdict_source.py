"""Extract only measured glucose and watch channel 21 from Glucdict v1.

Sean Pikulin, Figshare DOI 10.6084/m9.figshare.25939312.v1, CC BY 4.0.
The ZIP uses Deflate64. Requires Info-ZIP unzip with ZIP64 and Deflate64.
A local archive or explicit range download may be used. All data stay in
a private directory outside this checkout. See GLUCDICT_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

if __package__:
    from .rollout_train import private
else:
    from rollout_train import private

PLAN = "4f63b6df429189ed97bbe489c6fbf3ffb4740739"
URL = "https://ndownloader.figshare.com/files/46724347"
SIZE = 4721083470
TAIL = "604185ef979a2a83e78f37f6760ce93ee7f7c287d3c53ff9123bb8475610e102"
PACKED = "56503c051a08fb508031f183fd8ec6d44a728d889f59d83f56ba7e3171fd0866"
READINGS = "e6fe96389e46f88560ac155a367c693e4a7b274be964e68b400ae9a6251d265e"
LAYOUT = "878886b04697fe854623a618ed16458e727f7baad8083c85d23a6fd3d65bf0ec"
BLOCK = 30 * 1024**2
BOM = b"\xef\xbb\xbf"


def digest(seq):
    return sha256("".join(f"{i} {x}\n" for i, x in seq).encode()).hexdigest()


def region(source, left, right):
    if not 0 <= left < right <= SIZE or right - left > BLOCK:
        raise ValueError("Invalid archive range")
    if source is not None:
        source.seek(left)
        data = source.read(right - left)
    else:
        data = subprocess.run(
            [
                "curl",
                "-fsSL",
                "--proto",
                "=https",
                "--retry",
                "2",
                "--connect-timeout",
                "18",
                "--max-time",
                "300",
                "--max-filesize",
                str(right - left),
                "--range",
                f"{left}-{right - 1}",
                URL,
            ],
            check=True,
            stdout=subprocess.PIPE,
        ).stdout
    if len(data) != right - left:
        raise ValueError("Incomplete archive block")
    return data


def verified_layout(rows):
    raw = json.dumps(rows, separators=(",", ":")).encode()
    if sha256(raw).hexdigest() != LAYOUT:
        raise ValueError("Unexpected folder assignment")
    return rows


def directory(archive):
    with ZipFile(archive) as z:
        entries = z.infolist()
        end = z.start_dir
    selected = []
    for i, info in enumerate(entries):
        parts = info.filename.split("/")
        if (
            not info.file_size
            or len(parts) != 4
            or parts[2] not in ("Watch", "Glucose")
        ):
            continue
        if (
            info.flag_bits & 1
            or info.compress_type != 9
            or info.file_size > 10**9
            or not info.filename.endswith(".csv")
            or any(x in info.filename for x in "*?[]\\")
        ):
            raise ValueError("Unexpected member format")
        right = entries[i + 1].header_offset if i + 1 < len(entries) else end
        selected.append(
            (i, parts[1], parts[2], info.filename, info.header_offset, right)
        )
    folders = sorted({k for _, k, *_ in selected})
    layout = verified_layout(
        [(i, folders.index(key), kind) for i, key, kind, *_ in selected]
    )
    return selected, layout


def measured(stream, kind):
    """Discard transmitter and user fields. Read no phone or activity files."""
    head = stream.readline().removeprefix(BOM)
    if kind == "Glucose":
        if not head.startswith(
            b"Index,Timestamp (YYYY-MM-DDThh:mm:ss),Glucose Value (mg/dL)"
        ):
            raise ValueError("Changed glucose format")
        for line in stream:
            if line.strip():
                parts = line.rstrip(b"\r\n").split(b",")
                if len(parts) != 5:
                    raise ValueError("Unexpected glucose row")
                yield parts[1] + b"," + parts[2] + b"\n"
    elif kind == "Watch":
        if head.startswith(b"21,"):
            yield head.rstrip(b"\r\n") + b"\n"
        for line in stream:
            if line.startswith(b"21,"):
                yield line.rstrip(b"\r\n") + b"\n"
    else:
        raise ValueError("Unknown file type")


def extract(path, kind, name, target):
    fp = sha256()
    with subprocess.Popen(
        ["unzip", "-p", str(path), name],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    ) as proc:
        try:
            with target.open("xb") as out:
                for row in measured(proc.stdout, kind):
                    fp.update(row)
                    out.write(row)
        finally:
            proc.stdout.close()
        if proc.wait():
            raise ValueError("Member checksum failed or unzip lacks Deflate64")
    return fp.hexdigest()


def path(root, i):
    return root / f"{i:04d}.txt"


def prepare(root, source):
    if any(root.iterdir()):
        raise ValueError("Supply a new private output folder")
    tail = region(source, SIZE - 65536, SIZE)
    if sha256(tail).hexdigest() != TAIL:
        raise ValueError("Check the archive version")
    packed = []
    clean = []
    # The ZIP64 directory contains absolute offsets. Sparse temporary
    # files hold just one compressed member plus the directory at a time.
    with tempfile.TemporaryDirectory(dir=root) as work:
        archive = Path(work) / "selected.zip"
        with archive.open("wb") as part:
            part.seek(SIZE - len(tail))
            part.write(tail)
        selected, layout = directory(archive)
        for i, _, kind, name, lo, hi in selected:
            fp = sha256()
            with archive.open("wb") as part:
                part.seek(SIZE - len(tail))
                part.write(tail)
                part.seek(lo)
                for left in range(lo, hi, BLOCK):
                    data = region(source, left, min(hi, left + BLOCK))
                    fp.update(data)
                    part.write(data)
            packed.append((i, fp.hexdigest()))
            clean.append((i, extract(archive, kind, name, path(root, i))))
            if len(clean) % 10 == 0:
                print(len(clean), "verified entries", flush=True)
    if digest(packed) != PACKED or digest(clean) != READINGS:
        raise ValueError("Archive or selected rows changed")
    (root / "layout.json").write_text(json.dumps(layout) + "\n")


def groups(root):
    layout = verified_layout(json.loads((root / "layout.json").read_bytes()))
    clean = []
    out = [{"Glucose": [], "Watch": []} for _ in range(13)]
    for i, j, kind in layout:
        src = path(root, i)
        if src.is_symlink() or not src.is_file():
            raise ValueError("Use the prepared private directory")
        clean.append((i, sha256(src.read_bytes()).hexdigest()))
        out[j][kind].append(src)
    if digest(clean) != READINGS:
        raise ValueError("Selected recordings changed")
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scratch", type=Path)
    options = parser.add_mutually_exclusive_group(required=True)
    options.add_argument("--archive", type=Path)
    options.add_argument("--download", action="store_true")
    options.add_argument("--check", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = private(args.scratch)
    if args.archive:
        if args.archive.stat().st_size != SIZE:
            raise ValueError("Unexpected archive length")
        with args.archive.open("rb") as src:
            prepare(root, src)
    elif args.download:
        prepare(root, None)
    print(len(groups(root)), "recording folders verified", READINGS)


if __name__ == "__main__":
    main()
