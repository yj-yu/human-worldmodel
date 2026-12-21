"""Independent source and scalar check. Requires only Python's standard library."""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import zipfile
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

HERE = Path(__file__).resolve().parent
RELEASE = "ea8f046cfb14ad9ed84ca77de79b339fe4a63f1faabeb66ddbd4b430485b1797"


def read(path):
    if (
        path.resolve().is_relative_to(HERE.parents[1])
        or hashlib.sha256(path.read_bytes()).hexdigest() != RELEASE
    ):
        raise ValueError("Expected the pinned external workbook")
    # Read headers as the criterion for inclusion rather than relying on positions.
    with zipfile.ZipFile(path) as book:
        strings = [
            "".join(node.itertext())
            for node in ET.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))

    def cells(r):
        result = {}
        for cell in r.findall("{*}c"):
            v = cell.findtext("{*}v")
            if not v:
                continue
            value = strings[int(v)] if cell.attrib.get("t") == "s" else v
            result[re.sub(r"[0-9]", "", cell.attrib["r"])] = value
        return result

    rows = sheet.findall(".//{*}sheetData/{*}row")
    key = {v: k for k, v in cells(rows[1]).items()}
    columns = [key[f"o{x}.{t}"] for t in (0, 30, 60, 90, 120) for x in ("g", "i")]
    result = []
    for row in rows[2:]:
        record = cells(row)
        items = [record.get(k, "NA") for k in columns]
        if "NA" not in items:
            result.append(list(map(float, items)))
    if len(result) != 95:
        raise ValueError("Wrong number of profiles")
    return result


def run(coef, inputs):
    if len(inputs) != 6:
        raise ValueError("Expected the six earlier values")

    def scale(g, i):
        return (g - 100) / 40, math.log1p(i) - math.log(11)

    origin, prior, now = [scale(inputs[t], inputs[t + 1]) for t in (0, 2, 4)]
    for t in (2, 3):
        given = [
            *origin,
            now[0] - origin[0],
            now[1] - origin[1],
            now[0] - prior[0],
            now[1] - prior[1],
        ]
        values = [
            origin[j]
            + coef[t][j]
            + sum(coef[i + 4][j] * u for i, u in enumerate(given))
            for j in (0, 1)
        ]
        glucose = max(0, 100 + 40 * values[0])
        insulin = max(0, 11 * math.exp(values[1]) - 1)
        prior, now = now, scale(glucose, insulin)
    return glucose


def check(rows):
    record = json.loads((HERE / "challenge_fit.json").read_bytes())
    w = record["main"]["full"]["weights"]
    last = [abs(r[8] - r[4]) for r in rows]
    ae = [abs(r[8] - run(w, r[:6])) for r in rows]
    change = [a - b for a, b in zip(ae, last, strict=True)]
    omit = [fmean(change[:j] + change[j + 1 :]) for j in range(len(rows))]
    return {
        "n": len(rows),
        "mae": fmean(ae),
        "last": fmean(last),
        "change": fmean(change),
        "better": sum(v < 0 for v in change),
        "omit": [min(omit), max(omit)],
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    args = cli.parse_args()
    summary = check(read(args.folder / "SUGAR incretin metadata.xlsx"))
    expected = json.loads((HERE / "challenge_results.json").read_bytes())["primary"]
    for key, value in summary.items():
        if isinstance(value, list):
            assert all(
                abs(a - b) < 1e-7 for a, b in zip(value, expected[key], strict=True)
            )
        else:
            assert abs(expected[key] - value) < 1e-7
    print(summary)
