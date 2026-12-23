"""Select 351 PDS v1 marker trials on three additional training conditions.

Use an external cache. Source membership, checksums and the split are fixed.
Keep the six transformed coordinates locally instead of archiving raw files.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import sway_data as source
else:
    import sway_data as source

RELEASE = "296580ca65c84d23ddae66fb6569351a26d80528e27959b09c369935e585921f"
CONDITIONS = ("CR", "OF", "CF")
DIGEST = "f372837ea87671094cf4baf547b27b1bfcc3d9ee3ea904b9c169c2caaaca56f0"
# One or more required pelvic markers absent throughout all 6,000 frames.
# Their membership and original deposit hashes remain pinned above.
INCOMPLETE = {
    "PDS38CF1mkr.txt": "R.ASIS",
    "PDS43CF1mkr.txt": "R.ASIS, R.PSIS",
    "PDS43CF2mkr.txt": "R.PSIS",
    "PDS43CF3mkr.txt": "R.ASIS, R.PSIS",
}


def selected(raw, people=source.TRAIN):
    rows = sorted(
        (r["name"], r["id"], r["size"], r["supplied_md5"])
        for r in json.loads(raw)["files"]
        if re.fullmatch(r"PDS\d\d(CR|OF|CF)[123]mkr\.txt", r["name"])
        and int(r["name"][3:5]) in people
    )
    digest = hashlib.sha256(
        json.dumps(rows, separators=(",", ":")).encode()
    ).hexdigest()
    if digest != RELEASE:
        raise ValueError("Unexpected PDS v1 training manifest")
    return [r for r in rows if r[0] not in INCOMPLETE]


def record(folder, row):
    return folder / (row[0][:-4] + ".npy")


def validate(data):
    if (
        data.shape != (source.LENGTH, 6)
        or data.dtype != np.dtype("<f8")
        or not np.isfinite(data).all()
    ):
        raise ValueError("Invalid 20 Hz marker centres")
    return data


def acquire(folder, row, read):
    path = record(folder, row)
    if path.exists():
        validate(np.load(path, allow_pickle=False))
        return
    raw = read(row[1], row[2])
    source.verify(raw, row)
    values = validate(source.centres(raw).astype("<f8"))
    with tempfile.NamedTemporaryFile(dir=folder, delete=False) as temp:
        np.save(temp, values, allow_pickle=False)
    Path(temp.name).replace(path)


def fetch(ident, size):
    with urlopen(f"https://ndownloader.figshare.com/files/{ident}", timeout=90) as f:
        return f.read(size + 1)


def labelled(folder):
    rows = selected((folder / "metadata.json").read_bytes())
    checksum = hashlib.sha256()
    out = {c: {p: [] for p in source.TRAIN} for c in CONDITIONS}
    for row in rows:
        values = validate(np.load(record(folder, row), allow_pickle=False))
        name = row[0]
        checksum.update(name.encode())
        checksum.update(values.tobytes(order="C"))
        out[name[5:7]][int(name[3:5])].append(values)
    if checksum.hexdigest() != DIGEST:
        raise ValueError("Unexpected trajectory digest " + checksum.hexdigest())
    return {
        c: {p: np.stack(a) for p, a in people.items() if a} for c, people in out.items()
    }


def groups(folder):
    return {k: list(v.values()) for k, v in labelled(folder).items()}


def download(folder):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "metadata.json"
    if not path.exists():
        with urlopen(source.URL, timeout=60) as s:
            raw = s.read(2_000_000)
        selected(raw)
        path.write_bytes(raw)
    rows = selected(path.read_bytes())

    def get(row):
        try:
            acquire(folder, row, fetch)
        except (OSError, ValueError) as exc:
            print(row[0], exc, flush=True)
            return False
        return True

    count = 0
    with ThreadPoolExecutor(3) as pool:
        for i, ok in enumerate(pool.map(get, rows), 1):
            count += ok
            if i % 15 == 0 or i == len(rows):
                print(count, "verified of", i, flush=True)
    if count != len(rows):
        raise ValueError("Incomplete acquisition. Re-run to retry missing files.")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--download", action="store_true")
    args = cli.parse_args()
    if Path(__file__).resolve().parents[2] in [
        args.folder.resolve(),
        *args.folder.resolve().parents,
    ]:
        cli.error("Choose a directory outside the repository")
    if args.download:
        download(args.folder)
    for c, group in groups(args.folder).items():
        print(c, len(group), "people", sum(map(len, group)), "trials")
