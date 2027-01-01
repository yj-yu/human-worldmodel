"""Predict week 16 within-study gradients using baseline information only.

The historic overall outcomes and qualitative discussion are known. This
module has no access to the subgroup figure. Freeze its numeric output
before transcribing any estimates or intervals from Figure S2.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from human_worldmodel.trials import generator as g
from human_worldmodel.trials import response as r

from . import cohort_forecast as f
from . import cohort_validation as v
from .exposure_train import simplify

STUDY = "NCT02589639"
URL = "https://pmc-oa-opendata.s3.amazonaws.com/PMC7065067.1/"
XML = "PMC7065067.1.xml"
XML_SHA = "0648455c51cc8cba09b776457006800d7c23982d6793b8cf50b8e9360bfdd281"
DOCX = "DOM-22-417-s001.docx"
SUPP_SHA = "e7c30c747b5f87653b02e11016dd420f81eb29febb62a684f8276f592cbeb22b"
DIGEST = "a26a0989de8baa780a7bc2f829cb3ce2010cfe14736133f1d198c07a35fc86f9"
OUT = Path(__file__).with_suffix(".json")
BINS = {
    "age": {"20-49": (20, 50), "50-64": (50, 65), "65-74": (65, 75)},
    "a1c": {"below8.5": (0, 8.5), "8.5+": (8.5, 11)},
    "bmi": {"below25": (0, 25), "25-30": (25, 30), "30-35": (30, 35)},
    "female": {"male": (0, 1), "female": (1, 2)},
    "egfr": {"90+": (90, 136), "60-90": (60, 90), "45-60": (45, 60)},
}
ARMS = (10, 25)
EXTRA = ("bmi", "egfr", "duration", "fpg")


def table1(file):
    raw = file.read_bytes()
    if hashlib.sha256(raw).hexdigest() != XML_SHA:
        raise ValueError("Table 1 source changed")
    root = ET.fromstring(raw)
    table = root.find(".//body//table-wrap")
    rows = [
        [" ".join("".join(cell.itertext()).split()) for cell in row]
        for row in table.findall(".//tr")
    ]
    if (
        rows[1] != ["10 mg (n=86)", "25 mg (n=90)", "(n=90)", "(n=266)"]
        or rows[5][-1] != "193 (72.6)"
    ):
        raise ValueError("Unexpected population")
    means = {}
    for k, i, title in [
        ("age", 2, "Age, years"),
        ("duration", 6, "Time since diagnosis, years"),
        ("bmi", 12, "BMI, kg/m2"),
        ("a1c", 16, "HbA1c, %"),
        ("fpg", 20, "FPG, mg/dL"),
        ("egfr", 23, "eGFR, mL/min/1.73m2"),
    ]:
        if rows[i][0] != title:
            raise ValueError("Unexpected row")
        means[k] = float(rows[i][-1].split(" ± ")[0])
    return {**means, "female": 73 / 266}


def original():
    raw = f.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Registry lock changed")
    return json.loads(raw)


def expand(q, keep, targets):
    # Additional published means. Retain the original registry HbA1c
    # rather than substituting its one-decimal table counterpart.
    x = np.column_stack([q[k][keep].astype(float) - v for k, v in targets.items()])
    scale = x.std(axis=0)
    if np.any(scale <= 0) or not np.isfinite(scale).all():
        raise ValueError("Invalid margins")
    x = x / scale
    a = np.zeros(x.shape[1])
    for _ in range(45):
        wt = f.normalized(x @ a)
        d = wt @ x
        if np.linalg.norm(d) < 1e-10:
            w = np.zeros(len(keep))
            w[keep] = wt
            return w
        cov = ((x - d).T * wt) @ (x - d)
        step = np.linalg.solve(cov, d)
        for j in range(20):
            trial = a - (0.5**j) * step
            if np.linalg.norm(f.normalized(x @ trial) @ x) < np.linalg.norm(d):
                a = trial
                break
        else:
            break
    raise ValueError("Expanded matching failed")


def gradients(q, w, targets, y):
    groups = {}
    for key, bins in BINS.items():
        x = q[key]
        groups[key] = {}
        for label, (lo, hi) in bins.items():
            s = w * ((x >= lo) & (x < hi))
            mass = s.sum()
            if mass <= 0:
                raise ValueError("Empty bin")
            s /= mass
            groups[key][label] = {
                "mass": mass,
                "effective": 1 / (s @ s),
                "a1c": {mg: s @ d["delta_a1c"] for mg, d in y.items()},
                "fpg": {mg: s @ d["delta_fpg"] for mg, d in y.items()},
                "auc": {mg: s @ d["auc"] for mg, d in y.items()},
            }
    return {
        "groups": groups,
        "balance": f.diagnostic(q, w, targets),
        "overall": {mg: w @ d["delta_a1c"] for mg, d in y.items()},
    }


def forecast(table):
    v.verify()
    locked = original()
    if set(table) != {"age", "a1c", "female", *EXTRA}:
        raise ValueError("Unexpected baseline field")
    t = locked["baseline"][STUDY]["targets"]
    if any(abs(t[k] - table[k]) > 0.051 for k in ["age", "a1c", "female"]):
        raise ValueError("Review baseline disagreement")
    extra = {**t, **{k: table[k] for k in EXTRA}}
    q = g.generate(f.N, seed=f.SEED)
    keep = f.eligible(q, STUDY)
    w = f.match(q, keep, t)
    p = r.parameters(q)
    y = {str(m): r.response(p, m, 16) for m in ARMS}
    main = gradients(q, w, t, y)
    for m, val in main["overall"].items():
        if (
            abs(val - locked["studies"][STUDY]["arms"][m]["predicted"]["matched"])
            > 1e-7
        ):
            raise ValueError("Overall prediction changed")
    return simplify(
        {
            "trial": STUDY,
            "fixed_arm_sha256": DIGEST,
            "generator": v.GENERATOR,
            "candidates": f.N,
            "seed": f.SEED,
            "publication": URL + XML,
            "xml_sha256": XML_SHA,
            "supplement": URL + DOCX,
            "supplement_sha256": SUPP_SHA,
            "table1": table,
            "registry": main,
            "expanded": gradients(q, expand(q, keep, extra), extra, y),
        }
    )


def same_forecast(current, locked):
    """Allow one last-place change in the large weighted reductions.

    Dot-product order differs between BLAS versions and thread counts.
    The archive has ten decimal places. Only effective sample size and
    AUC, both of order thousands, varied in our platform checks. All
    other fields, including HbA1c and FPG, must match exactly.
    """

    def compare(a, b, diagnostic=False):
        if isinstance(b, dict):
            return (
                isinstance(a, dict)
                and a.keys() == b.keys()
                and all(
                    compare(a[k], v, diagnostic or k in ("effective", "auc"))
                    for k, v in b.items()
                )
            )
        if diagnostic and isinstance(b, float):
            # Half a decimal step of slack for binary representation.
            return isinstance(a, float) and abs(a - b) <= 1.5e-10
        return a == b

    return compare(current, locked)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--article", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and args.article is None:
        cli.error("Table 1 source required")
    data = (
        table1(args.article) if args.article else json.loads(OUT.read_bytes())["table1"]
    )
    d = forecast(data)
    if args.write:
        OUT.write_text(json.dumps(d, indent=2, allow_nan=False) + "\n")
    if not same_forecast(d, json.loads(OUT.read_bytes())):
        raise ValueError("Subgroup lock changed")
    for k in ("registry", "expanded"):
        print(k, d[k]["balance"], d[k]["overall"])
        for label, groups in d[k]["groups"].items():
            print(label, [g["a1c"] for g in groups.values()])
    print(hashlib.sha256(OUT.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
