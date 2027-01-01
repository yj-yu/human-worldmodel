"""Pinned inputs and baseline-only reader for the two 24-week Korean trials.

Reads the overall column of the published baseline tables. Do not put
documents, appendices or patient records in this repository.
"""

from __future__ import annotations

import argparse
import json
import re
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree as et
from zipfile import ZipFile

from .cohort_sources import ROOT

LEE = "NCT05566028"
LIM = "NCT07076056"
PAPERS = {
    LEE: ("PMC12890737.1", "41417560", "10.1111/dom.70386", "DOM-28-2027-s001.docx"),
    LIM: ("PMC13146161.1", "41883295", "10.1111/dom.70669", "DOM-28-4847-s001.docx"),
}
HASHES = {
    "PMC12890737.1.xml": "42eadbcddfd41fe99369e740ad981742026b77171137c014d564df20aa9468ba",
    "DOM-28-2027-s001.docx": "30bba9fd20e6de1469ba4743a1f5d0dd2c4f6c671170bd30209333c006f02bd9",
    "NCT05566028.json": "1e0256de2c3003737b9cf233aee8fce47a5910a49513ce5b6ea6fbdd1eb85237",
    "PMC13146161.1.xml": "4903d65256dc66b8ca9527084e8add7e8b6ec556af2d5622cf0e18c232e0a0ca",
    "DOM-28-4847-s001.docx": "be6259a92b4f602d3e68f077c5a5adbb55faf886a356c55c43a95b51bbb241bf",
    "NCT07076056.json": "5e8c28a2545af48ef4d70bb9d068f15162a01514c44bfdeddaf843ba4fd89992",
}
PM = "https://pmc-oa-opendata.s3.amazonaws.com/"
CT = "https://clinicaltrials.gov/api/v2/studies/"
LABELS = {
    LEE: {
        "age": (1, "Age (years) b"),
        "bmi": (4, "BMI (kg/m2) b"),
        "female": (8, "Female"),
        "duration": (9, "Duration of type 2 diabetes mellitus (months) b"),
        "a1c": (12, "HbA1c (%) b"),
        "fpg": (13, "FPG (mg/dL) b"),
        "egfr": (18, "eGFR (mL/min/1.73 m2) b"),
    },
    LIM: {
        "age": (1, "Age, year"),
        "female": (3, "Sex (male)"),
        "bmi": (7, "BMI, kg/m2"),
        "a1c": (9, "HbA1c, %"),
        "low_a1c": (11, "HbA1c < 8.5%"),
        "fpg": (13, "FPG, mg/dL"),
        "low_egfr": (35, "eGFR, < 90 mL/min/1.73m2"),
        "duration": (39, "Diabetes duration, year"),
    },
}


def links():
    urls = {}
    for k, (pmc, _, _, supp) in PAPERS.items():
        for name in (pmc + ".xml", supp):
            urls[name] = f"{PM}{pmc}/{name}"
        urls[k + ".json"] = CT + k
    return urls


def checked(folder, name, *, download=False):
    if name not in HASHES:
        raise ValueError("Unexpected item")
    path = (Path(folder) / name).resolve()
    if path.is_relative_to(ROOT):
        raise ValueError("Use a source folder outside the checkout")
    if path.exists():
        content = path.read_bytes()
    elif download:
        with urlopen(links()[name], timeout=60) as resp:
            content = resp.read(16_000_000)
    else:
        raise FileNotFoundError(name)
    if sha256(content).hexdigest() != HASHES[name]:
        raise ValueError(
            f"Changed public snapshot for {name}. Review the source revision."
        )
    if not path.exists():
        path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
        with path.open("xb") as stream:
            path.chmod(0o600)
            stream.write(content)
    return content


def text(element):
    return " ".join("".join(element.itertext()).split()) if element is not None else ""


def article(folder, k):
    pmc, pmid, doi, supp = PAPERS[k]
    root = et.fromstring(checked(folder, pmc + ".xml"))
    meta = {
        a.get("pub-id-type"): text(a)
        for a in root.findall("./front/article-meta/article-id")
    }
    files = {
        z.get("{http://www.w3.org/1999/xlink}href")
        for z in root.findall(".//supplementary-material/media")
    }
    if (meta.get("pmcid-ver"), meta.get("pmid"), meta.get("doi")) != (
        pmc,
        pmid,
        doi,
    ) or supp not in files:
        raise ValueError("Unexpected article metadata")
    methods = root.findall("body/sec")[1]
    if k not in text(methods):
        raise ValueError("Study ID missing from methods")
    return root


def supplement(folder, k):
    with ZipFile(BytesIO(checked(folder, PAPERS[k][3]))) as z:
        return et.fromstring(z.read("word/document.xml")).find("{*}body")


def cell(e):
    return " ".join(
        "".join(
            v.text or ""
            for v in e.iter(
                "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"
            )
        ).split()
    )


def screen(folder, k):
    protocol = json.loads(checked(folder, k + ".json"))["protocolSection"]
    if protocol["identificationModule"]["nctId"] != k:
        raise ValueError("Unexpected registration")
    t = cell(supplement(folder, k).find("{*}tbl"))
    checks = ["270 mg/dL", "<45 mL/min/1.73 m²"]
    checks += (
        ["≥7.0% and ≤10.0%", "≥18.5 kg/m² and ≤40.0 kg/m²"]
        if k == LEE
        else ["≥7.0% and ≤10.5%", "BMI >45 kg/m²"]
    )
    if any(s not in t for s in checks):
        raise ValueError("Eligibility mismatch")
    return {
        "a1c": [7.0, 10.0 if k == LEE else 10.5],
        "bmi": [18.5, 40.0] if k == LEE else [18.0, 45.0],
        "age": [20, 79],
        "egfr": [45.0, 135.0],
        "fpg": [75.0, 260.0],
    }


def parse(k, rows):
    # Published overall baseline sets, not randomized N or the sum of
    # rounded arm percentages. Convert months to years only for Lee.
    pos, n = (4, 171) if k == LEE else (1, 226)
    if rows[0][pos].lower() != f"total (n = {n})":
        raise ValueError("Unexpected baseline analysis set")
    means = {}
    spreads = {}
    for field, (i, expected) in LABELS[k].items():
        if rows[i][0] != expected:
            raise ValueError("Unexpected Table 1 row")
        value = rows[i][pos]
        if field in ("female", "low_egfr", "low_a1c"):
            m = re.fullmatch(r"([0-9]+) \(([0-9.]+)\)", value)
            if (
                not m
                or not 0 < int(m[1]) < n
                or abs(int(m[1]) / n * 100 - float(m[2])) > 0.051
            ):
                raise ValueError("Unexpected count or percentage")
            count = int(m[1])
            if k == LIM and field == "female":
                count = n - count
            means[field] = count / n
        else:
            pattern = (
                r"([0-9.]+) \(([0-9.]+)\)" if k == LEE else r"([0-9.]+) ± ([0-9.]+)"
            )
            m = re.fullmatch(pattern, value)
            if not m or min(map(float, m.groups())) <= 0:
                raise ValueError("Unexpected baseline statistic")
            scale = 12.0 if k == LEE and field == "duration" else 1.0
            means[field] = float(m[1]) / scale
            spreads[field] = float(m[2]) / scale
    return {"n": n, "means": means, "sd": spreads}


def inputs(folder):
    tables = {}
    for k in PAPERS:
        root = article(folder, k)
        table = root.find("body//table-wrap")
        if "baseline" not in text(table.find("caption")).lower():
            raise ValueError("Missing baseline table")
        rows = [[text(c) for c in tr] for tr in table.findall(".//tr")]
        tables[k] = {**parse(k, rows), "screen": screen(folder, k)}
    return tables


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    for name in links():
        checked(args.folder, name, download=args.download)
    tables = inputs(args.folder)
    print("Verified two articles, two supplements and two registrations")
    print("Table 1 populations", [(k, x["n"]) for k, x in tables.items()])


if __name__ == "__main__":
    main()
