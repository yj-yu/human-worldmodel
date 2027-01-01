"""Extract baseline summaries only from four named external studies.

Use only the first table. Do not inspect the outcome figures, text or
supplements when making forecasts. The separate calibration trial is
intentionally unmasked. See EXPOSURE_COHORT_TRANSFER_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from hashlib import sha256
from pathlib import Path

FILE = Path(__file__).with_name("cohort_transfer_baseline.json")
TRIAL = "NCT01719003"
PIN = "57d0563fcd54e0eccbb8e33a3b659feff1787090de96c3e7af056d6baeb922a4"
XML = {
    "fdc": (
        "13617391",
        "jdb70273-tbl-0001",
        "10.1111/1753-0407.70273",
        "0b2149abb6769f57e4e455a80dd58bbce157c14c03b28dc1894b3fe3424f0c1e",
    ),
    "italy": (
        "12587239",
        "dom70151-tbl-0001",
        "10.1111/dom.70151",
        "2e9b42b9740793a6e58c619f736fdc2cd23dcf34dd52b8c31d97406b01904c95",
    ),
    "early": (
        "11193124",
        "zoi240553t1",
        "10.1001/jamanetworkopen.2024.16786",
        "3db0c4cba33df0b2fa237ea3fe260cdcbd315ac91034faf9ae9c8f70decea62a",
    ),
    "japan": (
        "6531579",
        "Tab1",
        "10.1007/s13300-019-0604-8",
        "4306909d9286410ca50511c2b93906e4e947e528069774070c8f533384a85113",
    ),
}
KEYS = ("fdc", "italy", "early", "jp10", "jp25")


def verified(file, expected):
    data = file.read_bytes()
    if sha256(data).hexdigest() != expected:
        raise ValueError(f"Check version of {file.name}")
    return data


def text(x):
    return " ".join("".join(x.itertext()).split())


def baseline(folder, key):
    code, tag, doi, pin = XML[key]
    raw = verified(folder / (code + ".xml"), pin)
    # Stop as soon as the requested table closes. No outcome text is returned.
    from io import BytesIO

    ids = {}
    for _, x in ET.iterparse(BytesIO(raw), events=("end",)):
        if x.tag == "article-id":
            ids[x.get("pub-id-type")] = text(x)
        if x.tag == "table-wrap":
            if ids.get("doi") != doi or x.get("id") != tag:
                raise ValueError("Check baseline table")
            return x
    raise ValueError("Missing baseline table")


def accessor(t, column):
    rows = [[text(cell) for cell in row] for row in t.findall(".//table/tbody/tr")]

    def value(i, label, kind="moments"):
        if not rows[i][0].startswith(label):
            raise ValueError((i, label, rows[i][0]))
        s = rows[i][column]
        if kind == "count":
            return int(s.split()[0])
        values = list(map(float, re.findall(r"\d+(?:\.\d+)?", s)))
        if kind == "percent":
            count, rate = values
            return [int(count), rate / 100]
        if kind == "quartiles":
            med, lo, hi = values
            if not lo < med < hi:
                raise ValueError("Unordered quartiles")
            return [lo, med, hi]
        mean, sd = values
        if sd <= 0 or kind != "moments":
            raise ValueError("Check mean and SD")
        return [mean, sd]

    return value


def fdc(t):
    if "1719" not in text(t.find(".//table/thead")):
        raise ValueError("Check denominator")
    get = accessor(t, 1)
    d = {
        "n": 1719,
        "female": get(3, "Female", "count"),
        "moments": {"height": get(4, "Height"), "egfr": get(34, "eGFR")},
        "quartiles": {
            "age": get(0, "Age", "quartiles"),
            "weight": get(5, "Weight", "quartiles"),
            "duration": get(13, "Diabetes duration", "quartiles"),
            "fpg_mmol": get(28, "Fasting plasma", "quartiles"),
            "a1c": get(29, "HbA1c", "quartiles"),
        },
        "bmi": [
            get(7, "Normal", "count"),
            get(8, "Overweight", "count"),
            get(9, "Obesity", "count"),
        ],
        "smoking": [
            get(i, k, "count")
            for i, k in [(15, "Never"), (16, "Current"), (17, "Former")]
        ],
        "metformin": get(38, "Metformin", "percent"),
        "sglt2": get(39, "SGLT2i", "percent"),
    }
    if (
        d["female"] + get(2, "Male", "count") != d["n"]
        or sum(d["smoking"]) != d["n"]
        or d["n"] - sum(d["bmi"]) != 17
    ):
        raise ValueError("Review subgroup counts")
    return d


def italy(t):
    get = accessor(t, 2)
    if text(t.find(".//table/tbody/tr")[2]) != "n = 207" or "Empagliflozin" not in text(
        t.find(".//table/thead")
    ):
        raise ValueError("Check matched arm")
    return {
        "n": 207,
        "female": 207 - get(1, "Male", "count"),
        "moments": {
            "age": get(2, "Age"),
            "duration": get(3, "Duration"),
            "weight": get(5, "Body weight"),
            "bmi": get(6, "Body mass"),
            "fpg": get(9, "Fasting plasma"),
            "a1c": get(10, "HbA1c"),
            "egfr": get(15, "eGFR"),
        },
        "kidney": get(17, "eGFR <60", "count"),
        "metformin": get(22, "Metformin", "count"),
        "su": get(23, "Sulphonylurea", "count"),
        "insulin": get(25, "Basal insulin", "count"),
    }


def early(t):
    get = accessor(t, 2)
    if "Empagliflozin (n = 136)" not in text(t.find(".//table/thead")):
        raise ValueError("Check EARLY arm")
    return {
        "n": 136,
        "female": get(3, "Female", "count"),
        "smoking": get(4, "Current smoker", "count"),
        "moments": {
            "age": get(0, "Age"),
            "weight": get(18, "Body weight"),
            "bmi": get(19, "BMI"),
            "a1c": get(26, "HbA1c"),
            "fpg": get(27, "Fasting plasma glucose"),
        },
        "bmi": [get(21, "24 to", "count"), get(22, "≥28", "count")],
    }


def japan(t, column):
    get = accessor(t, column)
    mg = (10, 25)[column - 1]
    if text(t.find(".//table/thead/tr")[column]) != f"Empagliflozin {mg} mg":
        raise ValueError("Check arm")
    d = {
        "n": get(0, "Number", "count"),
        "female": get(2, "Female", "count"),
        "moments": {
            "age": get(3, "Age"),
            "weight": get(15, "Body weight"),
            "bmi": get(11, "BMI"),
            "a1c": get(16, "HbA1c"),
            "fpg": get(20, "FPG"),
            "egfr": get(24, "eGFR"),
        },
        "age": [
            get(4, "< 50", "count"),
            get(5, "50 to", "count"),
            get(6, "≥ 65", "count"),
        ],
        "duration": [
            get(8, "≤ 5", "count"),
            get(9, "> 5", "count"),
            get(10, "> 10", "count"),
        ],
        "bmi": [
            get(12, "< 25", "count"),
            get(13, "25 to", "count"),
            get(14, "≥ 30", "count"),
        ],
        "a1c": [
            get(17, "< 8", "count"),
            get(18, "8.0 to", "count"),
            get(19, "≥ 9", "count"),
        ],
    }
    if any(sum(d[k]) != d["n"] for k in ("age", "duration", "bmi", "a1c")):
        raise ValueError("Inconsistent group counts")
    return d


def calibration(folder):
    x = json.loads(verified(folder / (TRIAL + ".json"), PIN))
    if x["protocolSection"]["identificationModule"]["nctId"] != TRIAL or not any(
        ref.get("pmid") == "27493136"
        for ref in x["protocolSection"]["referencesModule"]["references"]
    ):
        raise ValueError("Different initial-combination trial")
    m = x["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    result = {"registry": TRIAL, "sha256": PIN, "week": 24}
    for k, key in enumerate(("a1c", "fpg")):
        y = m[k]
        g = {u["id"]: u["title"] for u in y["groups"]}
        if (
            not y["title"].startswith(key.upper() if k else "HbA1c")
            or "Week 24" not in y["title"]
            or g.get("OG003") != "Empagliflozin 5 mg Bid + Metformin 500 mg Bid"
            or g.get("OG005") != "Empagliflozin 10 mg qd"
            or g.get("OG007") != "Metformin 500 mg Bid"
        ):
            raise ValueError("Review calibration arms")
        contrasts = {}
        for label, control in (("vs_empa", "OG005"), ("vs_met", "OG007")):
            (a,) = [v for v in y["analyses"] if v["groupIds"] == ["OG003", control]]
            if (
                str(a["ciPctValue"]) != "95"
                or a["paramType"].casefold() != "adjusted mean"
            ):
                raise ValueError("Review estimate")
            contrasts[label] = {
                k: float(a[field])
                for k, field in [
                    ("estimate", "paramValue"),
                    ("lo", "ciLowerLimit"),
                    ("hi", "ciUpperLimit"),
                ]
            }
        result[key] = contrasts
    return result


def extract(folder):
    t = {k: baseline(folder, k) for k in XML}
    return {
        "sources": {
            k: {"pmc": "PMC" + v[0], "doi": v[2], "sha256": v[3]}
            for k, v in XML.items()
        },
        "calibration": calibration(folder),
        "arms": {
            "fdc": fdc(t["fdc"]),
            "italy": italy(t["italy"]),
            "early": early(t["early"]),
            "jp10": japan(t["japan"], 1),
            "jp25": japan(t["japan"], 2),
        },
    }


def read():
    d = json.loads(FILE.read_bytes())
    if (
        d["calibration"]["sha256"] != PIN
        or tuple(d["arms"]) != KEYS
        or any(d["sources"][k]["sha256"] != v[3] for k, v in XML.items())
    ):
        raise ValueError("Check baseline provenance")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = extract(args.directory)
    if args.write:
        with FILE.open("x") as handle:
            json.dump(data, handle, indent=2, allow_nan=False)
            handle.write("\n")
    if data != read():
        raise ValueError("Review public baselines")
    print({k: a["n"] for k, a in data["arms"].items()})
