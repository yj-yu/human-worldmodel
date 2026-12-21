"""Verify two public archives. No demographics or identifiers reach the model."""

from __future__ import annotations

import argparse
import hashlib
from collections import Counter
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import humet_visits as source
else:
    import humet_visits as source

PLAN = "e8a8d6d50bcf2d953a34157b8b3d4d4e0609f605"
TRAIN = source.SOURCE
TEST = "https://doi.org/10.6084/m9.figshare.24978102.v1"
FILE = "SUGAR incretin metadata.xlsx"
DOWNLOAD = "https://ndownloader.figshare.com/files/43990941"
HASH = "ea8f046cfb14ad9ed84ca77de79b339fe4a63f1faabeb66ddbd4b430485b1797"
TIMES = (0, 30, 60, 90, 120)
GLUCOSE = 18.0156


def materialize(raw, labels, signals, missing):
    import openpyxl

    book = openpyxl.load_workbook(BytesIO(raw), read_only=True, data_only=True)
    try:
        it = iter(book.worksheets[0].values)
        for _ in range(labels - 1):
            next(it)
        header = next(it)
        if not all(header.count(k) == 1 for k in signals):
            raise ValueError("Unknown columns")
        cols = [header.index(k) for k in signals]
        values = [
            [np.nan if row[i] == missing else float(row[i]) for i in cols] for row in it
        ]
    finally:
        book.close()
    return np.array(values, dtype=float)


def validate(panel):
    if not np.isfinite(panel).all() or np.any(panel <= 0):
        raise ValueError("Invalid laboratory measurement")


def baseline(values):
    if values.shape != (67, 12) or not np.isfinite(values[:, 0]).all():
        raise ValueError("Incompatible baseline archive")
    counts = Counter(values[:, 0])
    complete = np.isfinite(values[:, 2:]).all(1)
    unique = np.array([counts[k] == 1 for k in values[:, 0]])
    kept = values[complete & unique]
    raw = kept[:, 2:].reshape(-1, 5, 2)
    validate(raw)
    homa = kept[:, 1]
    comparable = np.isfinite(homa) & (homa > 0)
    consistent = comparable & np.isclose(
        raw[:, 0].prod(-1) / 22.5, homa, rtol=0.01, atol=0
    )
    if (complete.sum(), len(kept), comparable.sum(), consistent.sum()) != (
        58,
        57,
        56,
        52,
    ):
        raise ValueError("Development cohort changed")
    return raw * [GLUCOSE, 1], consistent


def development(folder):
    names = ["ID", "HOMAIR", *[f"{k}{t}" for t in TIMES for k in ("Glukose", "PreINS")]]
    return baseline(
        materialize(source.read(folder, "dv47-4956.xlsx"), 1, names, "#NULL!")
    )


def external_bytes(folder, *, download=False):
    path = (folder / FILE).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Store external data outside the repository")
    if path.is_file():
        raw = path.read_bytes()
    elif download:
        with urlopen(DOWNLOAD, timeout=90) as response:
            raw = response.read()
    else:
        raise FileNotFoundError(path)
    if hashlib.sha256(raw).hexdigest() != HASH:
        raise ValueError("Unknown SUGAR release")
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as f:
            f.write(raw)
    return raw


def external(folder):
    names = ["patient", "gfr_comb", *[f"{k}.{t}" for t in TIMES for k in ("og", "oi")]]
    values = materialize(external_bytes(folder), 2, names, "NA")
    if (
        values.shape != (99, 12)
        or not np.isfinite(values[:, 0]).all()
        or len(set(values[:, 0])) != 99
    ):
        raise ValueError("Incompatible external archive")
    keep = np.isfinite(values[:, 2:]).all(1)
    panel = values[keep, 2:].reshape(-1, 5, 2)
    filtration = values[keep, 1]
    if (
        np.isfinite(values[:, 1]).sum(),
        len(panel),
        np.isfinite(filtration).sum(),
        (filtration < 60).sum(),
    ) != (98, 95, 95, 56):
        raise ValueError("External cohort changed")
    validate(panel)
    return panel, filtration < 60


if __name__ == "__main__":
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("folder", type=Path)
    arg.add_argument("--download", action="store_true")
    args = arg.parse_args()
    if args.download:
        source.read(args.folder, "dv47-4956.xlsx", True)
        external_bytes(args.folder, download=True)
    print("Development records", len(development(args.folder)[0]))
