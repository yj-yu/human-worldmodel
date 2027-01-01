"""Aggregate endpoints read after ddeeac5c. No artwork or patient records.

The primary Italian rates are transcriptions of labels in Figure 1.
We verify panel, ordering and image digest, not the text inside the image.
The Chinese FAS and subgroup rates come from the paper's prose. The
graphic's conflicting inequalities are recorded separately.
"""

from __future__ import annotations

import argparse
import json
import re
import xml.etree.ElementTree as ET
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from . import cohort_transfer_source as src

FILE = Path(__file__).with_suffix(".json")
LOCK = "ddeeac5cb9320ecc4b73682a1f1c7f4d99233de0"
EXTRA = {
    "JDB-18-e70273-s001.docx": "4f9bc81684ff395737a96351b507d517f6a4816fa0e13ee0c5f651a4c434a1e5",
    "JDB-18-e70273-g001.webp": "bc526a08f0ed5761d2066653f2b215c5624a91f041d2141f29618f703f439653",
    "JDB-18-e70273-g003.webp": "facc3d3cda056bfc2fd60c50f1839cae211feb4693fdeb6b2a8b34cffb28bee4",
    "DOM-27-7431-g002.jpg": "fcbdd4fab106d445961e03df24b38994252fc8e841cc02282cfbb99598615867",
    "jamanetwopen-e2416786-g003.jpg": "b024363f1e1a45ee5bac36622384a6ea53c5bb8fbfe616df201fd3a49dfca166",
    "jamanetwopen-e2416786-s002.pdf": "0712acf1f6af90ad36190484aab37ac99bba2f9edaa49ba10d7a7da23c1e777c",
    "NCT02589626.json": "185a17bcd4bbed720e738db1d679dad31e9cdf4db895008ef715d20b088d8c6b",
}


def body(directory, key):
    code, _, doi, digest = src.XML[key]
    root = ET.fromstring(src.verified(directory / (code + ".xml"), digest))
    if root.findtext("front/article-meta/article-id[@pub-id-type='doi']") != doi:
        raise ValueError("Check article")
    return root.find("body")


def paras(b, title):
    for s in b.findall("sec/sec"):
        if src.text(s.find("title")) == title:
            return [
                src.text(p).replace("− ", "-").replace("−", "-") for p in s.findall("p")
            ]
    raise ValueError(f"Missing {title}")


def panel(b, index, file, marker):
    f = b.findall(".//fig")[index]
    if (
        marker not in src.text(f.find("caption"))
        or f.find(".//graphic").get("{http://www.w3.org/1999/xlink}href") != file
    ):
        raise ValueError("Check panel")


def match(line, pattern, kind=float):
    result = re.findall(pattern, line)
    if len(result) != 1:
        raise ValueError(f"Check extraction of {pattern}")
    v = result[0]
    if isinstance(v, str):
        return kind(v)
    return [kind(y) for y in v]


def supplement(data):
    root = ET.fromstring(ZipFile(BytesIO(data)).read("word/document.xml"))
    for node in root.iter():
        node.tag = node.tag.split("}")[-1]

    def table(t):
        return [
            [
                " ".join("".join(v.text or "" for v in d.iter("t")).split())
                for d in tr.findall("tc")
            ]
            for tr in t.findall("tr")
        ]

    first, second, third = map(table, root.findall("body/tbl"))
    groups = [match(c, r"N=(\d+)", int) for c in first[0][1:]]
    changes = {}
    for month, j in ((3, 1), (6, 4)):
        if "Post-treatment - baseline" != second[0][2] or not second[j][0].startswith(
            f"Fasting blood glucose, mmol/L: {month} months"
        ):
            raise ValueError("Check fasting glucose labels")
        med, lo, hi = map(float, re.findall(r"-?\d+\.\d+", second[j + 2][2]))
        changes[str(month)] = {
            "n": int(second[j + 1][2].split()[0]),
            "q": [lo, med, hi],
        }
    if third[2][0] != "Daily dosage (tablets)":
        raise ValueError("Check units")
    return {
        "fpg_change_mmol": changes,
        "regimen_n": groups,
        "daily_tablets": {r[0]: int(r[1].split()[0]) for r in third[3:8]},
    }


def china(b, supp):
    panel(b, 1, "JDB-18-e70273-g003.webp", "HbA1c < 7.0%")
    panel(b, 3, "JDB-18-e70273-g001.webp", "HbA1c > 7%")
    p, q = paras(b, "HbA1c")
    (s,) = paras(b, "Exploratory Subgroup Analyses")
    fasting = paras(b, "Secondary Effectiveness Indicators")[0]
    that = paras(b, "Characteristics of the Patients")
    n = match(that[0], r"FAS comprised (\d+) patients", int)
    weight = match(that[1], r"mean body weight was ([\d.]+) ± ([\d.]+) kg")
    bmi = match(that[1], r"median BMI was ([\d.]+) kg/m2 \(([\d.]+), ([\d.]+)\)")
    start, end = match(p, r"from ([\d.]+)% at baseline to ([\d.]+)% at 6 months")
    groups = match(
        s,
        r"was ([\d.]+)% among patients aged < 60 years and ([\d.]+)% among those aged ≥ 60 years",
    )
    initial = match(
        s,
        r"were ([\d.]+)% for patients with baseline HbA1c < 8.5% and ([\d.]+)% for those with baseline HbA1c ≥ 8.5%",
    )
    sizes = match(
        s,
        r"was ([\d.]+)% in patients with normal BMI, ([\d.]+)% in those who were overweight, and ([\d.]+)% in those with obesity",
    )
    reg = match(
        s,
        r"from ([\d.]+)% at baseline to ([\d.]+)%\..*from ([\d.]+)% at baseline to ([\d.]+)%\.",
    )
    month3 = match(q, r"Among (\d+) patients", int)
    raw = match(p, r"among (\d+) patients with evaluable effectiveness data", int)
    pp = match(p, r"In the PPS \(n = (\d+)\)", int)
    sup = supplement(supp)
    changes = [
        -v
        for v in match(
            q, r"median reductions of ([\d.]+) and ([\d.]+) percentage points"
        )
    ]
    if [
        -v
        for v in match(
            fasting, r"reduction of ([\d.]+) mmol/L.*to a ([\d.]+) mmol/L decrease"
        )
    ] != [row["q"][1] for row in sup["fpg_change_mmol"].values()]:
        raise ValueError("FPG mismatch")
    tab = [
        [src.text(c) for c in row]
        for row in b.findall(".//table-wrap")[1].findall(".//table/tbody/tr")
    ]
    if [tab[j][0] for j in (2, 6, 10)] != ["Used", "Combined", "Combined"]:
        raise ValueError("Check accompanying therapy")
    return {
        "fas": n,
        "baseline": start,
        "six": end,
        "gain": match(p, r"(\d+) achieved HbA1c", int),
        "loss": match(p, r"only (\d+) failed", int),
        "three": {"n": month3, "printed": match(q, r"rate was ([\d.]+)%")},
        "observed": {
            "n": raw,
            "yes": match(p, r"\(n = (\d+)\)\. In the PPS", int),
            "printed": match(
                p,
                r"evaluable effectiveness data, the HbA1c target achievement rate was ([\d.]+)%",
            ),
        },
        "protocol": {
            "n": pp,
            "yes": match(p, r"\(n = (\d+)\) \(Figure", int),
            "printed": match(p, r"PPS.*?was ([\d.]+)%"),
        },
        "change_pp": dict(zip(("3", "6"), changes, strict=True)),
        "groups": {
            "age": dict(zip(("younger", "older"), groups, strict=True)),
            "baseline": dict(zip(("lower", "higher"), initial, strict=True)),
            "bmi": dict(zip(("normal", "overweight", "obesity"), sizes, strict=True)),
        },
        "six_month_regimen": [reg[1], reg[3]],
        "baseline_regimen": [reg[0], reg[2]],
        "weight": weight,
        "bmi_q": [bmi[1], bmi[0], bmi[2]],
        "month6_therapy": {
            label: [int(tab[j][2].split()[0]), int(tab[j - 1][2].split()[0])]
            for label, j in (("fdc", 2), ("insulin", 6), ("other", 10))
        },
        "figure2a_axis": ">7",
        "figure4_axis": ">7",
        "methods": "<7",
        **sup,
    }


def italy(b):
    panel(b, 0, "DOM-27-7431-g002.jpg", "HbA1c <6.5%")
    c = paras(b, "Glycaemic control")[0]
    if "≤6.5%" not in c:
        raise ValueError("Check endpoint definitions")
    d = paras(b, "Exposure and persistence")[0]
    # Visual transcriptions. The yellow series is empagliflozin.
    # B,E are mean changes. C,F are estimated proportions (printed percent).
    return {
        "treatment_policy": {"target": 16.5, "change": -0.4, "n_panel_a": 71},
        "trial_product": {"target": 14.2, "change": -0.5, "n_panel_d": 54},
        "caption": "<6.5",
        "text": "≤6.5",
        "model_baseline": match(c, r"from a baseline of ([\d.]+)% in both groups"),
        "initial25": match(d, r"and at 25 mg in ([\d.]+)%"),
        "final25": match(d, r"25 mg in the remaining ([\d.]+)%"),
    }


def early(b, supp, *, parse_pdf):
    panel(b, 2, "jamanetwopen-e2416786-g003.jpg", "Post Hoc")
    p = paras(b, "Primary and Secondary Outcomes")[1]
    a = match(p, r"empagliflozin \((-?[\d.]+)% \[SE, ([\d.]+)%")
    first = match(p, r"empagliflozin \(([\d.]+)% \[(\d+) of (\d+)\]; P < .*?\) groups")
    second = match(p, r"empagliflozin \(([\d.]+)% \[(\d+) of (\d+)\]; P < \.001\)\.")

    def outcome(row):
        rate, yes, n = row
        return {"printed": rate, "yes": int(yes), "n": int(n)}

    # Supplement 2, eTable 4 (ITT), eTable 5 (unadjusted), eTable 6 (completers).
    extra = {
        "itt_change_se": [-1.45, 0.21],
        "itt_fpg_mmol_se": [-1.31, 0.48],
        "unadjusted_change_sd": [-1.32, 0.88],
        "complete_n": 107,
        "complete_change_se": [-1.44, 0.19],
    }
    if parse_pdf:
        import pymupdf

        with pymupdf.open(stream=supp, filetype="pdf") as doc:

            def page(i):
                return " ".join(doc[i].get_text().split())

            for i, token in (
                (9, "HbA1c, % -1.63 (0.21) -1.45 (0.21)"),
                (9, "Fasting plasma glucose, mmol/L -1.12 (0.48) -1.31 (0.48)"),
                (12, "HbA1c, % -1.49 (0.97) -1.32 (0.88)"),
                (14, "Empagliflozin 107 29 -1.44 (0.19)"),
            ):
                if token not in page(i):
                    raise ValueError("Check EARLY supplement")
    return {
        "article_change_se": a,
        "7.0": outcome(first),
        "6.5": outcome(second),
        **extra,
    }


def japan(b, reg):
    p, q = paras(b, "Efficacy")[:2]

    def extract(s):
        a, b, c, d = match(s, r"was (-[\d.]+) \(([\d.]+)\) and (-[\d.]+) \(([\d.]+)\)")
        return [[a, b], [c, d]]

    a1c = extract(p)
    fpg = extract(q)
    if reg["protocolSection"]["identificationModule"]["nctId"] != "NCT02589626":
        raise ValueError("Check registry")
    entry = reg["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"][1]
    ids = [g["id"] for g in entry["groups"]]
    counts = entry["denoms"][0]["counts"]
    values = entry["classes"][0]["categories"][0]["measurements"]
    if (
        entry["timeFrame"] != "baseline and 52 weeks"
        or "HbA1c" not in entry["title"]
        or "adjusted means" not in entry["description"]
        or [g["title"] for g in entry["groups"]]
        != ["Empagliflozin 10 mg", "Empagliflozin 25 mg"]
        or ids != [c["groupId"] for c in counts]
        or ids != [v["groupId"] for v in values]
        or [int(c["value"]) for c in counts] != [32, 33]
    ):
        raise ValueError("Check 52-week contrast")
    records = [[float(v["value"]), float(v["spread"])] for v in values]
    if records != a1c or entry["dispersionType"] != "Standard Deviation":
        raise ValueError("Review registry conflict")
    return {
        "a1c_se": a1c,
        "fpg_se": fpg,
        "registry": records,
        "paper_spread": "SE",
        "registry_spread": entry["dispersionType"],
    }


def extract(directory, *, parse_pdf=False):
    f = {k: body(directory, k) for k in src.XML}
    raw = {name: src.verified(directory / name, v) for name, v in EXTRA.items()}
    return {
        "lock_commit": LOCK,
        "sources": src.read()["sources"],
        "extra": EXTRA,
        "fdc": china(f["fdc"], raw["JDB-18-e70273-s001.docx"]),
        "italy": italy(f["italy"]),
        "early": early(
            f["early"], raw["jamanetwopen-e2416786-s002.pdf"], parse_pdf=parse_pdf
        ),
        "japan": japan(f["japan"], json.loads(raw["NCT02589626.json"])),
    }


def read():
    data = json.loads(FILE.read_bytes())
    if (
        data["lock_commit"] != LOCK
        or data["sources"] != src.read()["sources"]
        or data["extra"] != EXTRA
    ):
        raise ValueError("Check outcome provenance")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--write", action="store_true")
    parser.add_argument(
        "--pdf",
        action="store_true",
        help="Confirm supplementary transcriptions using PyMuPDF",
    )
    args = parser.parse_args()
    data = extract(args.directory, parse_pdf=args.pdf)
    if args.write:
        with FILE.open("x") as fp:
            json.dump(data, fp, ensure_ascii=False, allow_nan=False, indent=2)
            fp.write("\n")
    if data != read():
        raise ValueError("Outcome mismatch")
    print(
        data["fdc"]["six"],
        data["italy"]["treatment_policy"],
        data["early"]["7.0"],
        data["japan"]["a1c_se"],
    )
