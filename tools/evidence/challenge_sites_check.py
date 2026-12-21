"""Independent scalar audit of the paired Bath workbook. Standard library only."""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import re
import zipfile
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

if __package__:
    from . import challenge_insulin_check as scalar
else:
    import challenge_insulin_check as scalar

BOOK = "f36089ded84d982e27fc2dcd6fdbafd2905174a6f58e7b23b9729ac21d4f65d0"
COLUMNS = {"V": "I AC M AG Q AK Y", "A": "J AD N AH R AL Z"}
close = scalar.close


def read(path):
    if (
        path.resolve().is_relative_to(scalar.c.HERE.parents[1])
        or hashlib.sha256(path.read_bytes()).hexdigest() != BOOK
    ):
        raise ValueError("Original workbook outside this project required")
    with zipfile.ZipFile(path) as book:
        strings = [
            "".join(e.itertext())
            for e in ET.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        rows = ET.fromstring(book.read("xl/worksheets/sheet1.xml")).findall(".//{*}row")
    result = {}
    for row in rows[1:]:
        cells = {}
        for cell in row.findall("{*}c"):
            col = re.sub(r"\d", "", cell.attrib["r"])
            value = cell.findtext("{*}v")
            if value is not None:
                cells[col] = (
                    strings[int(value)] if cell.attrib.get("t") == "s" else value
                )
        if "A" not in cells:
            continue
        for site, labels in COLUMNS.items():
            key = (int(cells["A"]), cells["B"], site)
            if key in result:
                raise ValueError("Duplicate record")
            result[key] = tuple(float(cells[k]) for k in labels.split())
    if set(result) != set(
        itertools.product(range(1, 11), ("Rest", "Exercise"), COLUMNS)
    ):
        raise ValueError("Incomplete set of pairs")
    return result


def convert(row, rate=6.0):
    return tuple(x / rate if i % 2 else x * 18.0156 for i, x in enumerate(row))


def mae(actual, forecast):
    return fmean(abs(v - w) for v, w in zip(actual, forecast, strict=True))


def primary(rows, fits, report, rate):
    changes = []
    for x in rows:
        r = convert(x, rate)
        a, b = [scalar.direct(r, k, fits[k]["weights"]) for k in ("late", "none")]
        changes.append(abs(a - r[-1]) - abs(b - r[-1]))
    close(fmean(changes), report["change"])
    omit = [fmean(changes[:i] + changes[i + 1 :]) for i in range(len(changes))]
    close(min(omit), report["omit"][0])
    close(max(omit), report["omit"][1])
    wins = sum(c < 0 for c in changes)
    losses = sum(c > 0 for c in changes)
    close(wins, report["better"])
    close(losses, report["worse"])
    n = wins + losses
    extreme = sum(
        abs(sum(outcome)) >= abs(wins - losses)
        for outcome in itertools.product([1, -1], repeat=n)
    )
    close(extreme / 2**n, report["sign_p"])


def check_gap(actual, pred, carry, g):
    for key, values in zip(
        ("measured", "predicted", "last"), (actual, pred, carry), strict=True
    ):
        close(fmean(values), g[key]["mean"])
        close(fmean(map(abs, values)), g[key]["mean_abs"])
    close(mae(pred, actual), g["vs_zero"]["mae"])
    close(mae(carry, actual), g["vs_last"]["reference_mae"])
    close(sum(v * w > 0 for v, w in zip(actual, pred, strict=True)), g["agree"])


def check(data):
    result = json.loads((scalar.c.HERE / "challenge_sites_results.json").read_text())
    fits = scalar.load("insulin_fit")["models"]
    weights = scalar.load("fit")["main"]["full"]["weights"]
    primary_rows = [row for (_, v, s), row in data.items() if v == "Rest" and s == "V"]
    primary(primary_rows, fits, result["primary"], 6.0)
    primary(primary_rows, fits, result["divisor_6_945"], 6.945)
    pool = {}
    # Compare the released means (including imputation) with Edinburgh et al.
    # Table 1, mmol/L rounded to two decimals, as used in TRANSIT.md.
    table = {
        ("Rest", "V"): (5.24, 5.84),
        ("Rest", "A"): (5.43, 6.50),
        ("Exercise", "V"): (4.95, 5.85),
        ("Exercise", "A"): (4.88, 6.23),
    }
    for (v, site), expected in table.items():
        for pos, value in zip((0, 6), expected, strict=True):
            mean = fmean(data[i, v, site][pos] for i in range(1, 11))
            if abs(mean - value) > 0.00501:
                raise ArithmeticError("Group means disagree with publication")
    for key, item in data.items():
        row = convert(item)
        pool[key] = (row[6], scalar.c.run(weights, row[:6]), row[4])

    def get(v, s, channel, ids):
        return [pool[i, v, s][channel] for i in ids]

    def sub(a, b):
        return [x - y for x, y in zip(a, b, strict=True)]

    for label, record in result["visits"].items():
        group = "Rest" if label == "rest" else "Exercise"
        ids = [i for i in range(1, 11) if i != 2 or label != "exercise"]
        for site in COLUMNS:
            target, pred, last = [get(group, site, c, ids) for c in range(3)]
            info = record[site]["results"]
            close(mae(target, pred), info["full"]["mae"])
            close(mae(target, last), info["last"]["mae"])
            for name, fit in fits.items():
                values = [
                    scalar.direct(convert(data[i, group, site]), name, fit["weights"])
                    for i in ids
                ]
                close(mae(target, values), info[name]["mae"])
            other = get(group, "A" if site == "V" else "V", 1, ids)
            name = "A_to_V" if site == "V" else "V_to_A"
            close(mae(other, target), record["switch"][name]["mae"])
        diffs = [
            sub(get(group, "A", j, ids), get(group, "V", j, ids)) for j in range(3)
        ]
        check_gap(*diffs, record["switch"]["difference"])
    for label in ("paired", "paired_filled"):
        ids = [i for i in range(1, 11) if i != 2 or label != "paired"]
        changes = {}
        for site in COLUMNS:
            changes[site] = [
                sub(get("Exercise", site, j, ids), get("Rest", site, j, ids))
                for j in range(3)
            ]
            check_gap(*changes[site], result[label][site])
        check_gap(
            *(sub(changes["A"][j], changes["V"][j]) for j in range(3)),
            result[label]["interaction"],
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    check(read(args.folder / "Final_Data.xlsx"))
    print(
        "Reproduced primary, sign test, conversion check, 6 direct models, full, carry, site and exercise contrasts"
    )


if __name__ == "__main__":
    main()
