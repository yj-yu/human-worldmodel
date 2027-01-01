"""Pinned public baseline summaries for transferring SAFE-PAK fits to PIONEER 2.

Only registry baseline fields, protocol identifiers and Table 1 of Aroda
et al. are selected. The archives also contain endpoint data. Do not
request results in this step. Do not include any source files in git.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET

STUDY = "NCT02863328"
REG = STUDY + ".json"
XML = "p9321749.xml"
ARM = "Empagliflozin 25 mg"
ARTICLE = "10.1111/dom.14710"
MAIN = "10.2337/dc19-0883"
SOURCE = "https://clinicaltrials.gov/api/v2/studies/" + STUDY
HOST = "https://pmc-oa-opendata.s3.amazonaws.com/PMC9321749.1/"
DOCS = "https://cdn.clinicaltrials.gov/large-docs/28/" + STUDY + "/"
FILE = Path(__file__).with_name("cohort_pioneer_baselines.json")
ACTIVE = "BG001"
HASHES = {
    REG: "843a549167de98a0db8acd17a453bcf737a512819d55510485a5df1f09a19a11",
    XML: "e8ec4a28b5649266202b0b1b5252c5cbac2ae0deb7bc1a19b395faade7dc8e5f",
    "Prot_000.pdf": "2353505113c885934e32b7507648f05fd7527a434cdf0826305a9d4676f06f96",
    "SAP_001.pdf": "9a7d821eecee889bf14381628837f3dbe05565c62a0d85b284296835381ba546",
    "PMC9321749.1.pdf": "578072a8fcc5b08759ffa3fa22443df31d81a4f2d715fa98ac3409191c4902e1",
    "DOM-24-1338-s001.docx": "83cab0e228a6dbee3bc2e5a37e49052daec84904314563fa1707a092a058325f",
}
COUNTS = {"age": 3, "race": 3, "ethnicity": 2, "duration": 3, "bmi": 4, "a1c": 3}
TITLES = {
    "Age": "age",
    "Race": "race",
    "Ethnicity": "ethnicity",
    "Duration of diabetes": "duration",
    "Baseline BMI": "bmi",
    "Baseline HbA1c": "a1c",
}
KEYS = ("age", "duration", "a1c", "weight")
TOTAL = 821


def pinned(folder, name):
    data = (folder / name).read_bytes()
    if sha256(data).hexdigest() != HASHES[name]:
        raise ValueError("Check source version of " + name)
    return data


def registry(study):
    key = study["protocolSection"]["identificationModule"]
    module = study["resultsSection"]["baselineCharacteristicsModule"]
    if (
        key["nctId"] != STUDY
        or key["acronym"] != "PIONEER 2"
        or not any(g["id"] == ACTIVE and g["title"] == ARM for g in module["groups"])
    ):
        raise ValueError("Unexpected trial or arm")

    def one(v):
        (result,) = [item for item in v if item["groupId"] == ACTIVE]
        return result

    def values(i, title, unit, name=None):
        m = module["measures"][i]
        if m["title"] != title or m["unitOfMeasure"] != unit:
            raise ValueError("Unexpected baseline measure")
        cats = m["classes"][0]["categories"]
        (cat,) = [q for q in cats if q.get("title") == name]
        d = one(cat["measurements"])
        if name is not None:
            return int(d["value"])
        if m["paramType"] != "MEAN" or m["dispersionType"] != "STANDARD_DEVIATION":
            raise ValueError("Requires arithmetic mean and standard deviation")
        return {"mean": float(d["value"]), "sd": float(d["spread"])}

    n = int(one(module["denoms"][0]["counts"])["value"])
    female, male = (
        values(1, "Sex: Female, Male", "Participants", k) for k in ("Female", "Male")
    )
    if n != 410 or female + male != n:
        raise ValueError("Check participant counts")
    return {
        "n": n,
        "female": female,
        "age": values(0, "Age, Continuous", "years"),
        "a1c": values(4, "HbA1c", "percentage of HbA1c"),
    }


def subgroup_table(article):
    if ARTICLE not in {t.text for t in article.findall(".//front//article-id")}:
        raise ValueError("Wrong article")
    (table,) = article.findall(".//table-wrap[@id='dom14710-tbl-0001']")
    bins = {}
    family = None
    study = None
    for row in table.findall(".//tbody/tr"):
        fields = [" ".join(" ".join(a.itertext()).split()) for a in row]
        if len(fields) == 1:
            family = TITLES[fields[0]]
            bins[family] = []
            study = None
            continue
        if len(fields) == 7:
            study = fields.pop(0)
        if study != "PIONEER 2":
            continue
        label, count, *means = fields
        bins[family].append(
            {
                "label": label,
                "n": int(count),
                "means": dict(zip(KEYS, map(float, means), strict=True)),
            }
        )
    if {k: len(v) for k, v in bins.items()} != COUNTS:
        raise ValueError("Incomplete subgroups")
    for k, rows in bins.items():
        expected = {"race": 816, "bmi": 820}.get(k, TOTAL)
        if sum(t["n"] for t in rows) != expected:
            raise ValueError(f"Check denominators in {k}")
    return bins


def extract(folder):
    for name in HASHES:
        if name not in (REG, XML):
            pinned(folder, name)
    arm = registry(json.loads(pinned(folder, REG)))
    table = subgroup_table(ET.fromstring(pinned(folder, XML)))
    return {
        "registry": STUDY,
        "article": ARTICLE,
        "primary": MAIN,
        "protocol": "Table 5-1, section 5.3. Empagliflozin 10 mg daily, increase after week 8 to 25 mg if tolerated and eGFR >=60. Possible reduction and re-escalation.",
        "sha256": HASHES,
        "active": arm,
        "pooled_n": TOTAL,
        "pooled": table,
    }


def read():
    source = json.loads(FILE.read_bytes())
    if source["sha256"] != HASHES or source["registry"] != STUDY:
        raise ValueError("Source file mismatch")
    return source


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = extract(args.folder)
    if args.write:
        FILE.write_text(
            json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
    if data != read():
        raise ValueError("Check baseline summaries")
    print("Registry and Table 1 verified", data["active"]["n"], sum(COUNTS.values()))
