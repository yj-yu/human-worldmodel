"""Parse the archived Warwick meal profiles without exporting person data."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
from urllib.request import urlopen

import numpy as np

# Eichenlaub et al., 10.82444/warw.33817999.v1, CC BY 4.0
SOURCE = "https://doi.org/10.82444/warw.33817999.v1"
FILES = {
    "High CHO Diet.Glucose. JACN 1985 pub.xls": [
        68662123,
        "7e2b9d68048c7fb1f2975cf904518e73d7a012edbfa7e2552fadd41b6fa2deaf",
    ],
    "High CHO Diet.Insulin. JACN 1985 pub.xls": [
        68662126,
        "64923efb189721589b7136bb67a7f875e63205ef6df176eebec1647b3d54c0f1",
    ],
    "High Fat Diet.Glucose. JACN 1985 pub.xls": [
        68662129,
        "2beaf47d87c0df2d813cbc0f2e2f2f5ce2e872f9c3a2945a29046c6dd893c96e",
    ],
    "High Fat Diet.Insulin. JACN 1985 pub.xls": [
        68662132,
        "2f0d59850d7ec2a91335fa011684f94694fa28e36650f90e7a6af88b64e598fb",
    ],
    "High Pro Diet.Glucose. JACN 1985 pub.xls": [
        68662135,
        "061ce4810e0e51c2e082d66c0f531f2bf375acb5a07956ba6570043dbc0dc5f6",
    ],
    "High Pro Diet.Insulin. JACN 1985 pub.xls": [
        68662138,
        "9dcdd330d476087853334c6e879ae650bb3129f714a8ef219aecb0ea705882f8",
    ],
    "Standard Diet.Glucose. JACN 1985 pub.xls": [
        68662144,
        "0f6de7de9c38c5b2cc634a884778f377628af8ea228e20c6b45ed40b9d20110a",
    ],
    "Standard Diet.Insulin. JACN 1985 pub.xls": [
        68662147,
        "81653bb2fd490344fc9599ff10eb54a73b9c3ee7e5d30234e34f4412d024fa09",
    ],
}
GROUPS = {
    "High Pro": (6, 5),
    "Standard": (7, 5),
    "High CHO": (6, 4),
    "High Fat": (5, 4),
}
SECTIONS = ("Males", "Females")
MEALS = ("Breakfast", "Lunch", "Dinner")
# 0, 60 and 120 minutes after each meal. Lunch and dinner start at the
# preceding +240 sample, not at the first postprandial measurement.
COLUMNS = np.array([[2, 10, 14], [18, 26, 30], [34, 42, 46]])


def verified(root, name, download=False):
    key, expected = FILES[name]
    src = (root / name).resolve()
    if src.is_relative_to(Path(__file__).resolve().parents[2]):
        raise ValueError("Store the release outside the repository")
    if src.is_file():
        data = src.read_bytes()
    elif download:
        with urlopen(f"https://ndownloader.figshare.com/files/{key}", timeout=90) as r:
            data = r.read()
    else:
        raise FileNotFoundError(src)
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError("Wrong release or file checksum")
    if not src.exists():
        src.parent.mkdir(parents=True, exist_ok=True)
        with src.open("xb") as f:
            f.write(data)
    return data


def audit(sheet, assay):
    if sheet.cell_value(0, 9) != f"{assay} Data":
        raise ValueError("Unexpected assay")
    for start, meal, cols in zip((1, 19, 35), MEALS, COLUMNS, strict=True):
        if sheet.cell_value(2, start) != meal:
            raise ValueError("Unexpected meal order")
        times = [sheet.cell_value(3, int(i)) for i in cols]
        if times != [0 if start == 1 else 240, 60, 120]:
            raise ValueError("Unexpected measurement times")


def extract(sheet, groups):
    sections = sheet.col_values(0)
    paired = {}
    for label, n in zip(SECTIONS, groups, strict=True):
        if sections.count(label) != 1:
            raise ValueError("Ambiguous section")
        offset = sections.index(label) + 1
        for i in range(offset, offset + n):
            identifier = sections[i]
            if (
                not isinstance(identifier, float)
                or not identifier.is_integer()
                or not 1 <= identifier <= n
            ):
                raise ValueError("Invalid within-section number")
            key = label, int(identifier)
            if key in paired:
                raise ValueError("Duplicate record")
            row = []
            for col in COLUMNS.ravel():
                val = sheet.cell_value(i, int(col))
                if val == "":
                    row.append(np.nan)
                elif isinstance(val, float) and np.isfinite(val) and val >= 0:
                    row.append(val)
                else:
                    raise ValueError("Unexpected assay value")
            paired[key] = np.reshape(row, (3, 3))
        if isinstance(sections[offset + n], float):
            raise TypeError("Unexpected extra record")
    return paired


def merge(glucose, insulin):
    if not glucose or set(glucose) != set(insulin):
        raise ValueError("Assays have different keys")
    return np.stack(
        [np.stack((glucose[k], insulin[k]), axis=-1) for k in sorted(glucose)]
    )


def load(root, group):
    import xlrd

    assays = []
    for key in ("Glucose", "Insulin"):
        raw = verified(root, f"{group} Diet.{key}. JACN 1985 pub.xls")
        book = xlrd.open_workbook(file_contents=raw)
        sheet = book.sheet_by_index(0)
        audit(sheet, key)
        assays.append(extract(sheet, GROUPS[group]))
    return merge(*assays)


def complete(a, second):
    if a.shape[1:] != (3, 3, 2) or second not in (1, 2):
        raise ValueError("Expected adjacent meals")
    data = a[:, second - 1 : second + 1]
    return data[np.isfinite(data).all(axis=(1, 2, 3))]


def main():
    cmd = argparse.ArgumentParser(description=__doc__)
    cmd.add_argument("folder", type=Path)
    cmd.add_argument("--download", action="store_true")
    args = cmd.parse_args()
    if args.download:
        for filename in FILES:
            verified(args.folder, filename, download=True)
    for key in GROUPS:
        a = load(args.folder, key)
        print(key, len(a), [len(complete(a, k)) for k in (1, 2)])


if __name__ == "__main__":
    main()
