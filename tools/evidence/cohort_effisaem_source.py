"""Extract EFFISAEM baseline summaries only. Do not commit the source XML."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET

FILE = Path(__file__).with_name("cohort_effisaem_baseline.json")
SHA = "bbb71f84083305577297bd88ad8028b6ff8b1552ff18b5ad884351de91de389a"
DOI = "10.4103/ijem.ijem_189_23"
PMCID = "PMC11642514"
FAMILIES = {
    "age": ("young", "older"),
    "sex": ("male", "female"),
    "bmi": ("low_bmi", "mid_bmi", "high_bmi"),
    "a1c": ("low_a1c", "mid_a1c", "high_a1c"),
    "egfr": ("high_egfr", "mid_egfr", "low_egfr"),
}


def text(x):
    return " ".join("".join(x.itertext()).split())


def article(path):
    data = path.read_bytes()
    if sha256(data).hexdigest() != SHA:
        raise ValueError("Review source XML version")
    x = ET.fromstring(data)
    if x.findtext("front/article-meta/article-id[@pub-id-type='doi']") != DOI:
        raise ValueError("Review article identity")
    return x


def table(x, i):
    return x.find(f"body//table-wrap[@id='ijem.ijem_189_23-t00{i}']/table")


def pair(s):
    a, b = s.split("±")
    return {"mean": float(a), "sd": float(b)}


def extract(path):
    x = article(path)
    # Table 1 is the published baseline table. Only two introductory
    # columns and the baseline column of Table 2 may enter this function.
    rows = table(x, 1).findall("tbody/tr")
    n = int(
        text(x.find("body//table-wrap[@id='ijem.ijem_189_23-t001']/caption"))
        .split("n=")[1]
        .split(")")[0]
    )

    def base(i, label):
        r = rows[i]
        if label not in {text(v) for v in r[:-1]}:
            raise ValueError("Unexpected baseline label")
        return text(r[-1])

    def count(i, label):
        return int(base(i, label).split()[0])

    t = table(x, 2)
    if text(t.find("thead/tr")[2]) != "Baseline HbA1c (%) (mean±SD)":
        raise ValueError("Unexpected starting column")
    baseline = t.findall("tbody/tr")

    def start(i, label):
        row = baseline[i]
        if len(row) not in (5, 6) or label not in {text(v) for v in row[:-4]}:
            raise ValueError("Unexpected grouping")
        return pair(text(row[-4]))

    if start(0, "All subjects") != pair(base(26, "HbA1c (%)")):
        raise ValueError("Published baseline mismatch")
    partitions = {}
    for (name, keys), (i, j, labels) in zip(
        FAMILIES.items(),
        [
            (1, 1, ("20–50 years", ">50 years")),
            (3, 3, ("Male", "Female")),
            (8, 5, ("Normal", "Overweight", "Obese")),
            (27, 10, ("7.5–<8.5%)", "8.5–<10%", "≥10%")),
            (32, 13, ("≥90", "60-89", "30-59")),
        ],
        strict=True,
    ):
        names = (
            tuple(lab.replace("-", "–") for lab in labels)
            if name != "a1c"
            else ("7.5–<8.5", "8.5–10", ">10")
        )
        partitions[name] = {
            key: {"n": count(i + k, labels[k]), "baseline": start(j + k, names[k])}
            for k, key in enumerate(keys)
        }
        if sum(row["n"] for row in partitions[name].values()) != n:
            raise ValueError("Unexpected count in partition")
    return {
        "doi": DOI,
        "pmcid": PMCID,
        "sha256": SHA,
        "n": n,
        "baseline": {
            "age": pair(base(0, "Age (years)")),
            "height": pair(base(5, "Height (cm)")),
            "weight": pair(base(6, "Body weight (kg)")),
            "bmi": pair(base(7, "BMI (kg/m2)")),
            "fpg_mmol": pair(base(24, "FPG (mmol/L)")),
            "a1c": pair(base(26, "HbA1c (%)")),
            "egfr": pair(base(31, "eGFR (mL/min/m2)")),
        },
        "metformin": count(18, "Metformin"),
        "su": count(20, "Sulphonylureas"),
        "partitions": partitions,
        "threshold_note": "Table 1 uses ≥10%. Table 2 uses >10%. Their counts may differ.",
    }


def read():
    d = json.loads(FILE.read_bytes())
    if d["sha256"] != SHA or d["doi"] != DOI or d["n"] != 1340:
        raise ValueError("Check EFFISAEM baseline file")
    return d


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("path", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    d = extract(args.path)
    if args.write:
        FILE.write_text(
            json.dumps(d, indent=2, allow_nan=False, ensure_ascii=False) + "\n"
        )
    if read() != d:
        raise ValueError("Stale baseline")
    print(d["n"], d["baseline"])


if __name__ == "__main__":
    main()
