"""Independently check the primary errors with browser fits and workbook XML.

Only Python's standard library and Node.js are needed. Data stay local.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import zipfile
from hashlib import sha256
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

BASE = Path(__file__).resolve().parent
ASSETS = BASE.parents[1] / "src/human_worldmodel/studio3d/assets"
HASHES = {
    "exercise": "1aefb9f0e175bd73c5079936e38362bb39fb1b630d0e7b07cf7bb8afc3626983",
    "water": "ccd8f2b768f8b2298621cdc8749c10db70638af940d594c242e765d4c9d67613",
}


def cells(book, index):
    text = [
        "".join(v.text or "" for v in node.findall(".//{*}t"))
        for node in ET.fromstring(book.read("xl/sharedStrings.xml"))
    ]
    data = {}
    for c in ET.fromstring(book.read(f"xl/worksheets/sheet{index}.xml")).findall(
        ".//{*}c"
    ):
        v = c.find("{*}v")
        if v is not None and v.text:
            data[c.get("r")] = text[int(v.text)] if c.get("t") == "s" else float(v.text)
    return data


def panels(kind, file):
    if (
        file.resolve().is_relative_to(BASE.parents[1])
        or sha256(file.read_bytes()).hexdigest() != HASHES[kind]
    ):
        raise ValueError("Expected the pinned workbook outside the project")
    with zipfile.ZipFile(file) as book:
        if kind == "exercise":
            data = cells(book, 1)
            # Read by literal cell addresses, keyed within each arm.
            values = {
                k: {}
                for k in ("Breakfast-Rest", "Fasted-Exercise", "Breakfast-Exercise")
            }
            for block in (5, 18, 31):
                for i in range(block, block + 12):
                    j = str(i)
                    person, arm = data["A" + j], data["B" + j]
                    values[arm][person] = [
                        [data[g + j] * 18.0156, data[f + j] / 6, data[l + j] * 9.008]
                        for g, f, l in [
                            ("S", "AJ", "CI"),
                            ("Y", "AP", "CO"),
                            ("AE", "AV", "CU"),
                        ]
                    ]
            return {
                label: [rows[j] for j in range(1, 13)] for label, rows in values.items()
            }
        insulin = cells(book, 24)
        glucose = cells(book, 25)
        arms = {}
        for k, begin in (("H", 2), ("R", 20)):
            left = {glucose["A" + str(j)]: str(j) for j in range(begin, begin + 16)}
            right = {insulin["A" + str(j)]: str(j) for j in range(begin, begin + 16)}
            if len(left) != 16 or set(left) != set(right):
                raise ValueError("Water keys")
            arms[k] = {
                person: [
                    [
                        glucose[g + left[person]] * 18.0156,
                        insulin[f + right[person]] / 6,
                    ]
                    for g, f in [("D", "D"), ("H", "G"), ("L", "I")]
                ]
                for person in left
            }
        if set(arms["H"]) != set(arms["R"]):
            raise ValueError("Water pair")
        return {k: [rows[j] for j in sorted(rows)] for k, rows in arms.items()}


def browser_fit():
    script = """
    for (let item of ['humet_data','humet_fit','humet']) require('./hwm_'+item+'.js');
    const m=globalThis.HWMStudio.Humet;
    process.stdout.write(m.weightsFile(m.train(true,1,'trajectory')));
    """
    result = subprocess.run(
        ["node", "-e", script], cwd=ASSETS, check=True, capture_output=True, timeout=20
    )
    return json.loads(result.stdout)


def predict(w, visit, update):
    x = list(visit[0])
    if len(x) == 2:
        x.append(9.46)  # frozen HuMet mean at time zero
    for j in (0, 1):
        if j == 1 and update:
            x[: len(visit[1])] = visit[1]
        features = [
            1,
            (x[0] - 90) / 20,
            (x[1] - 10) / 40,
            (x[2] - 10) / 6,
            0,
            0,
            0.2**j,
            0.7**j,
        ] + [0] * 9
        x = [
            base
            + mult * math.fsum(v * row[idx] for v, row in zip(features, w, strict=True))
            for idx, (base, mult) in enumerate(((90, 20), (10, 40), (10, 6)))
        ]
        if j == 0:
            x = [max(0, z) for z in x]
    return x


def verify(kind, worksheet, fit, summary):
    data = list(panels(kind, worksheet).values())
    name = "BE-BR" if kind == "exercise" else "R-H"
    r = summary[kind]["models"]["trajectory"]
    values = []
    for update, key in enumerate(("preserve", "replace")):
        estimates = [
            [predict(fit["weights"], visit, update) for visit in arm] for arm in data
        ]
        counts = [[sum(z[d] < 0 for z in arm) for d in range(3)] for arm in estimates]
        if counts != r["raw_negative"][key]:
            raise ArithmeticError("Floor mismatch")
        deviations = [
            abs(max(right[0], 0) - max(left[0], 0) - (v[2][0] - u[2][0]))
            for left, right, u, v in zip(
                estimates[0], estimates[-1], data[0], data[-1], strict=True
            )
        ]
        value = fmean(deviations)
        expected = r["contrasts"][name]["methods"][key]["mae"][0]
        if abs(value - expected) > 1e-4:
            raise ArithmeticError("Endpoint")
        values.append((value, sum(row[1] for row in counts)))
    return values


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in HASHES:
        parser.add_argument(key, type=Path)
    args = vars(parser.parse_args())
    fit = browser_fit()
    ref = json.loads((BASE / "humet_transfer_results.json").read_bytes())
    for key, x in args.items():
        print(key, verify(key, x, fit, ref))
