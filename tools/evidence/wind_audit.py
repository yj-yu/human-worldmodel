"""Independent arithmetic check of paired contrasts in WIND_PROTOCOL.md.

No spreadsheet reader, model code or fit from the production implementation
is used to compute predictions. Derive cells from the original XML, fit by
weighted least squares and compare with the two committed reports.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter, defaultdict
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import numpy as np

HERE = Path(__file__).resolve().parent


def table(path, expected, number):
    data = path.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError("Workbook has changed")
    with ZipFile(BytesIO(data)) as book:
        strings = [
            "".join(t.text or "" for t in node.findall(".//{*}t"))
            for node in ElementTree.fromstring(book.read("xl/sharedStrings.xml"))
        ]
        xml = book.read(f"xl/worksheets/sheet{number}.xml")
    rows = []
    for row in ElementTree.fromstring(xml).findall(".//{*}sheetData/{*}row"):
        out = {}
        for cell in row.findall("{*}c"):
            text = cell.findtext("{*}v")
            if not text:
                continue
            col = cell.attrib["r"].rstrip("0123456789")
            out[col] = strings[int(text)] if cell.get("t") == "s" else float(text)
        if out:
            rows.append(out)
    return rows


def estimate(rows, gait):
    # Only the ID, gait, airflow and measured cost columns.
    data = [
        (r["A"], r["F"], r["Q"]) for r in rows[2:] if r.get("D") == gait and "Q" in r
    ]
    rest = {p: y for p, u, y in data if u == 0}
    cases = [(p, u, y - rest[p]) for p, u, y in data if u != 0]
    signs = [(p, u > 0) for p, u, _ in cases]
    weights = Counter(signs)
    w = np.array([weights[t] ** -0.5 for t in signs])
    x = np.array([[max(u, 0) ** 2, min(u, 0) ** 2] for _, u, _ in cases])
    y = np.array([y for _, _, y in cases])
    return np.linalg.lstsq(x * w[:, None], y * w, rcond=None)[0]


def analyze(rows, column, coefficients):
    # Use condition strings, not the original numeric direction/speed columns.
    data = defaultdict(dict)
    speeds = {}
    for row in rows[1:]:
        if row.get("C") != 1 or column not in row:
            continue
        face, _, wind = row["A"].split()
        person = row["B"]
        speeds[person] = row["D"]
        data[person][(face, int(wind))] = row[column]
    samples = []
    for p, record in data.items():
        held = []
        for u in (2, 4, 6):
            try:
                f = record["Front", u] - record["Front", 0]
                b = record["Back", u] - record["Back", 0]
            except KeyError:
                continue
            # 1 km/h = 1000/60 m/min.
            estimate = (
                (coefficients[0] - coefficients[1])
                * u
                * u
                * speeds[p]
                * 1000
                / 60
                / 20.5
            )
            held.append((f - b, estimate))
        if held:
            samples.append(np.array(held))
    return samples


def scores(samples):
    measured, forecast, without, directed = np.mean(
        [
            [np.mean(x), np.mean(y), np.mean(abs(x)), np.mean(abs(y - x))]
            for x, y in (r.T for r in samples)
        ],
        axis=0,
    )
    return np.array([measured, forecast, without, directed, directed - without])


def audit(root):
    first = table(
        root / "Dataset.xlsx",
        "bf8cfccc1cf5ed0e947021276386cfc68405a6ebcb955fae4fcb8374ca84dfaf",
        1,
    )
    confirm = json.loads((HERE / "wind_external.json").read_text())["gaits"]
    frozen = json.loads((HERE / "wind_fit.json").read_text())["gaits"]
    for gait, letter, page, field in (("run", "R", 2, "M"), ("walk", "W", 4, "O")):
        external = table(
            root / "Final Windstudy datafiles 24052024.xlsx",
            "10dcf0649b3bf6f9f12be95ad998a4001f347b9ecca0f59c18448454e5968bb8",
            page,
        )
        xy = estimate(first, letter)
        targets = frozen[gait]["cost"]["coefficients"]
        np.testing.assert_allclose(
            xy, [targets["front"], targets["back"]], rtol=0, atol=1e-12
        )
        available = analyze(external, field, xy)
        kept = [z for z in available if gait == "walk" or len(z) == 3]
        main = confirm[gait]["paired"]
        if (len(kept), sum(map(len, kept))) != (main["people"], main["contrasts"]):
            raise ValueError("Sample discrepancy")
        actual = scores(kept)
        np.testing.assert_allclose(
            actual,
            [
                main["observed"],
                main["directed"]["mean"],
                main["ignored"]["mae"],
                main["directed"]["mae"],
                main["directed-ignored"]["mae_difference"],
            ],
            rtol=0,
            atol=1e-9,
        )
        print(gait, "checked", len(kept), actual.round(6))
        print(
            "Descriptive sensitivity, available pairs",
            len(available),
            scores(available).round(6),
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    audit(parser.parse_args().directory)
