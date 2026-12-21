"""Match 75 g oral challenges within one record of DataverseNO KRYLXN v1.3.

No cross-row linkage or participant exports. Verify the workbook against the
separate, rounded text file and check the numeric insulin convention.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
from collections import Counter
from io import BytesIO, StringIO
from pathlib import Path
from urllib.request import urlopen

import numpy as np

SOURCE = "https://doi.org/10.18710/KRYLXN"
PINNED = {
    "dv47-4956.xlsx": (
        4956,
        "1d2aa8ad56382044c974155331956f303e67db161f8fbbf977375e63eb761bbd",
    ),
    "dv47-4957.txt": (
        4957,
        "bd9bda69bbc99229a167091627bd66a6c8139b5a89dddec7a3ad7416822d477f",
    ),
    "dv47.txt": (
        10817,
        "21d3c04ac4fe7c7678affc43b5203a7c3c87f1c8a754171f8619f8283b30e423",
    ),
}
FIELDS = ("Glukose", "PreINS", "postGlukose", "PostINS")
INDEX = ("HOMAIR", "PostHOMAIR")


def read(root, key, download=False):
    path = (root / key).resolve()
    number, digest = PINNED[key]
    if path.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Keep source files outside the repository")
    if path.is_file():
        raw = path.read_bytes()
    elif download:
        with urlopen(
            f"https://dataverse.no/api/access/datafile/{number}", timeout=75
        ) as response:
            raw = response.read()
    else:
        raise FileNotFoundError(path)
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Release checksum mismatch")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as f:
            f.write(raw)
    return raw


def number(x):
    if x == "#NULL!":
        return np.nan
    v = float(str(x).replace(",", "."))
    if not np.isfinite(v):
        raise ValueError("Nonfinite measurement")
    return v


def columns(rows):
    head = next(rows)
    keys = [
        "ID",
        "VISIT2",
        *INDEX,
        *[f"{key}{t}" for key in FIELDS for t in [0, 60, 120]],
    ]
    if not all(head.count(k) == 1 for k in keys):
        raise ValueError("Inconsistent columns")
    order = [head.index(key) for key in keys]
    return np.array([[number(row[i]) for i in order] for row in rows])


def validate(values):
    if values.shape != (67, 16) or not np.isfinite(values[:, :2]).all():
        raise ValueError("Unexpected source dimensions")
    complete = np.isfinite(values[:, 4:]).all(1)
    panel = values[:, 4:].reshape(-1, 2, 2, 3).swapaxes(2, 3)
    visits = np.isfinite(panel[:, 1]).any(axis=(1, 2))
    if not np.array_equal(visits, values[:, 1] == 0) or visits.sum() != 28:
        raise ValueError("Visit attendance differs")
    matched = panel[complete]
    counts = Counter(values[:, 0])
    ids = values[complete, 0]
    unique = np.array([counts[z] == 1 for z in ids])
    if (
        len(matched) != 23
        or len(set(ids)) != 23
        or unique.sum() != 22
        or (matched <= 0).any()
    ):
        raise ValueError("Paired cohort changed")
    # The dictionary's concentration label is inconsistent with HOMA-IR.
    # This numerical identity is a scale check, not calibration of the assay.
    index = values[complete, 2:4]
    if not (np.isfinite(index) & (index > 0)).all():
        raise ValueError("Missing HOMA-IR")
    ratio = matched[:, :, 0].prod(axis=-1) / (22.5 * index)
    if not np.allclose(ratio, 1, rtol=0.01, atol=0):
        raise ValueError("Insulin convention not supported")
    return (
        matched,
        unique,
        {
            "rows": len(panel),
            "attended": visits.sum(),
            "complete": len(ids),
            "unique": unique.sum(),
            "homa_max_relative_error": np.abs(ratio - 1).max(0),
        },
    )


def load(root):
    import openpyxl

    read(root, "dv47.txt")
    book = openpyxl.load_workbook(
        BytesIO(read(root, "dv47-4956.xlsx")), data_only=True, read_only=True
    )
    try:
        excel = columns(iter(book.worksheets[0].values))
    finally:
        book.close()
    flat = StringIO(read(root, "dv47-4957.txt").decode("utf-16"))
    text = columns(csv.reader(flat, delimiter="\t"))
    if not np.allclose(excel[:, :2], text[:, :2], rtol=0, atol=0) or not np.allclose(
        excel[:, 4:], text[:, 4:], rtol=0, atol=0.00501, equal_nan=True
    ):
        raise ValueError("Workbook and text export disagree")
    return validate(excel)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--download", action="store_true")
    args = cli.parse_args()
    if args.download:
        for name in PINNED:
            read(args.folder, name, True)
    print(load(args.folder)[2])
