"""Read the PIONEER 2 aggregates after freezing the transport forecasts.

The main plots have embedded numeric labels. Supplementary values are
a manual transcription, reconciled with printed figures in Appendix S1.
Never replace an arm mean with a semaglutide contrast or an odds ratio.
No third-party figures or participant data are included here.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from . import cohort_pioneer as p
from . import cohort_pioneer_sources as src

FILE = Path(__file__).with_suffix(".json")
COMMIT = "024334c65c8b61b70b018334d68a5bf4ac1d1ff8"
DIGEST = "dbe2b80d2a2a0993a82bf338cee74c9032d7744cdcc9d6ea6515f60b49459cc4"
PAGES = {"age": 6, "duration": 7, "a1c": 8}
# PIONEER 2 panel A, yellow arm. n at baseline, baseline HbA1c, change in pp.
PRINTED = {
    "age": ("1", [44, 256, 110], [8.5, 8.2, 7.9], [-0.5, -0.8, -0.8]),
    "race": ("S3", [353, 33, 21], [8.1, 8.3, 8.2], [-0.8, -0.5, -1.1]),
    "ethnicity": ("S4", [108, 302], [8.3, 8.1], [-0.9, -0.8]),
    "duration": ("2", [168, 130, 112], [8.1, 8.2, 8.2], [-0.8, -0.9, -0.6]),
    "bmi": ("S11", [23, 117, 139, 131], [8.3, 8.0, 8.1, 8.2], [-0.4, -0.6, -0.8, -1.0]),
    "a1c": ("3", [229, 105, 76], [7.4, 8.5, 9.7], [-0.5, -1.0, -1.4]),
}
SUPPLEMENT = {
    "S3": "0f8f17ff999292ededa994f89c7b6b49ac6d2a0b217b5d9aa945204fde2c0b36",
    "S4": "4107220bb6f811a235c64c3e351b392f3045963344e6b68c2a0108cb07aa5515",
    "S11": "2147566ac2b14fc87cd67c563db21ba7f8b515995a57b1aece05db24d5a7dad3",
}
OR_ONLY = ("S2", "S7", "S8", "S10", "S13", "S16")
VISITS = {
    0: "Week 0, week 26",
    2: "Week 0, week 52",
    4: "Week 0, week 26, week 52",
    23: "Week 26 and week 52",
    24: "Week 26 and week 52",
}
TITLES = {
    0: ("Change in HbA1c", "Percentage-point of HbA1c"),
    2: ("Change in HbA1c (%)", "Percentage of HbA1c"),
    4: ("Change in Fasting Plasma Glucose", "Millimoles per liter (mmol/L)"),
    23: (
        "Participants Who Achieve HbA1c <7.0 % (53 mmol/Mol) ADA Target (Yes/no)",
        "Participants",
    ),
    24: (
        "Participants Who Achieve HbA1c ≤6.5% (48 mmol/Mol), AACE Target (Yes/no)",
        "Participants",
    ),
}


def check_forecast():
    if sha256(p.FILE.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("The external forecast must match the fixed copy")
    if p.read()["inputs"] != {
        k: sha256(v.read_bytes()).hexdigest() for k, v in p.INPUTS.items()
    }:
        raise ValueError("Check training and baseline files")


def outcome(measures, i, label=None):
    m = measures[i]
    if (m["title"], m["unitOfMeasure"]) != TITLES[i] or m["timeFrame"] != VISITS[i]:
        raise ValueError(f"Check outcome {i}")
    (group,) = [q for q in m["groups"] if q["title"] == src.ARM]
    (block,) = [c for c in m["classes"] if c.get("title") == label]
    (units,) = block.get("denoms", m["denoms"])
    if units["units"] != "Participants":
        raise ValueError("Invalid unit for available counts")

    def one(fields):
        (entry,) = [q for q in fields if q["groupId"] == group["id"]]
        return entry

    n = int(one(units["counts"])["value"])
    if not 0 < n <= 410:
        raise ValueError("Check denominator")
    row = {"outcome": i, "class": label, "n": n}
    if i in (23, 24):
        cats = {
            d["title"]: int(one(d["measurements"])["value"])
            for d in block["categories"]
        }
        if (
            m["paramType"] != "COUNT_OF_PARTICIPANTS"
            or set(cats) != {"Yes", "No"}
            or min(cats.values()) < 0
            or sum(cats.values()) != n
        ):
            raise ValueError("Unexpected target counts")
        return {**row, "yes": cats["Yes"], "no": cats["No"]}
    if m["paramType"] != "MEAN" or m["dispersionType"] != "Standard Deviation":
        raise ValueError("Unrecognized mean or spread")
    (cat,) = block["categories"]
    entry = one(cat["measurements"])
    y = entry["value"]
    if "." not in y or float(entry["spread"]) <= 0:
        raise ValueError("Invalid mean precision or SD")
    row.update(
        mean=float(y), digits=len(y.partition(".")[-1]), sd=float(entry["spread"])
    )
    if "lowerLimit" in entry:
        if i != 2 or entry["lowerLimit"] != entry["spread"]:
            raise ValueError("Check additional field")
        row["redundant_lowerLimit"] = entry["lowerLimit"]
    return row


def collect(study):
    if src.registry(study) != src.read()["active"]:
        raise ValueError("Different baseline record")
    m = study["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    return {
        "a1c": {
            "26": outcome(m, 0, "In-trial"),
            "26_without_rescue": outcome(
                m, 0, "On-treatment without rescue medication"
            ),
            "52": outcome(m, 2),
        },
        "fpg": {str(w): outcome(m, 4, f"Week {w}") for w in p.DATES},
        "targets": {
            str(w): {
                k: outcome(m, i, f"Week {w}") for k, i in [("7.0", 23), ("6.5", 24)]
            }
            for w in p.DATES
        },
    }


def verify_pdf(folder):
    import pymupdf

    with pymupdf.open(
        stream=src.pinned(folder, "PMC9321749.1.pdf"), filetype="pdf"
    ) as pdf:
        for family, page in PAGES.items():
            words = pdf[page - 1].get_text("words")

            def values(low, high, pieces=words):
                cells = sorted(
                    (x, text)
                    for x, y, _, _, text, *_ in pieces
                    if 157 < x < 218 and low < y < high
                )
                if len(cells) != 6:
                    raise ValueError("Check plot boundaries")
                # Pairs in PIONEER 2 alternate semaglutide then empagliflozin.
                return [
                    float(t.replace("–", "-").replace("−", "-")) for _, t in cells[1::2]
                ]

            rows = (values(92, 98), values(99, 104), values(135, 235))
            if rows != PRINTED[family][1:]:
                raise ValueError("Read PIONEER 2 plot labels again")


def verify_appendix(folder):
    with ZipFile(BytesIO(src.pinned(folder, "DOM-24-1338-s001.docx"))) as z:
        tree = ET.fromstring(z.read("word/document.xml"))
        rel = ET.fromstring(z.read("word/_rels/document.xml.rels"))
        pictures = {v.get("Id"): v.get("Target") for v in rel}
        fig = None
        assets = {}
        for par in tree.findall(".//{*}body/{*}p"):
            text = "".join(t.text or "" for t in par.findall(".//{*}t")).strip()
            if text.startswith("Figure S"):
                fig = text.split(".", 1)[0].split()[1]
                if fig in OR_ONLY and "Estimated odds ratio" not in text:
                    raise ValueError("Inspect binary endpoints")
            for image in par.findall(".//{*}blip"):
                (key,) = [v for k, v in image.attrib.items() if k.endswith("}embed")]
                assets[fig] = pictures[key]
        if not set(OR_ONLY) <= assets.keys():
            raise ValueError("Missing binary outcome plot")
        for fig, digest in SUPPLEMENT.items():
            if (
                assets[fig] != f"media/image{fig[1:]}.png"
                or sha256(z.read("word/" + assets[fig])).hexdigest() != digest
            ):
                raise ValueError("Check printed supplemental labels")


def groups():
    out = {}
    for family, count in src.COUNTS.items():
        fig, ns, base, delta = PRINTED[family]
        if len(ns) != count or sum(ns) != (407 if family == "race" else 410):
            raise ValueError("Check printed subgroup denominators")
        out[family] = {
            "figure": fig + "A",
            "rows": [
                {"baseline_n": n, "baseline_mean": v, "change": d}
                for n, v, d in zip(ns, base, delta, strict=True)
            ],
        }
    return out


def extract(folder):
    check_forecast()
    verify_pdf(folder)
    verify_appendix(folder)
    return {
        "precommit": COMMIT,
        "forecast": DIGEST,
        "study": src.STUDY,
        "active": src.ARM,
        "source_hashes": src.HASHES,
        "registry": collect(json.loads(src.pinned(folder, src.REG))),
        "week52_on_treatment": groups(),
        "targets_in_supplement": "No arm-specific percentages in the six odds ratio figures",
    }


def read():
    check_forecast()
    raw = json.loads(FILE.read_bytes())
    if (
        raw["precommit"] != COMMIT
        or raw["source_hashes"] != src.HASHES
        or raw["forecast"] != DIGEST
        or raw["week52_on_treatment"] != groups()
    ):
        raise ValueError("Outcomes must correspond to the frozen transfer")
    return raw


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    data = extract(args.folder)
    if args.write:
        FILE.write_text(
            json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
        )
    if data != read():
        raise ValueError("Recheck PIONEER 2 results")
    print(src.STUDY, len(PRINTED), "sets of subgroups")
