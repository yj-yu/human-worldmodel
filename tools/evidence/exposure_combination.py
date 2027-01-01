"""Independent concentrations after locking the second oral exposure model.

Read published adult group statistics only. See EXPOSURE_REPAIR_PLAN.md.
No averaging of different studies' sample sizes, pooling of volunteers,
or silent inference of unknown food state.
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np

from .exposure_fetch import STORE
from .exposure_model import NM
from .exposure_outcomes import checked

# Registry endpoint indexes (AUC-infinity, Cmax), meal (F = reference
# fed, N = fasted, ? = unknown), tablet arrangement (T = fixed, R = free)
# and total parent doses. Keep order as in the results record. For
# NCT01811953 use the FDA NDA 206111 review pp 16-17, arms A through F.
# Extended release refers to the metformin component.
IR = {
    "01211197": (0, 1, "NNF", "TRT", [12.5] * 3),
    "01672788": (0, 3, "FFFF", "TRTR", [12.5, 12.5, 5.0, 5.0]),
    "01811953": (0, 3, "NFNFFF", "TTRRTR", [12.5] * 4 + [5.0, 5.0]),
    "01844531": (0, 3, "FFFF", "TRTR", [12.5, 12.5, 5.0, 5.0]),
    "02577315": (4, 2, "FF", "TR", [25.0, 25.0]),
    "05083949": (4, 1, "FF", "RT", [10.0, 12.5]),
}
XR = {
    "01975220": (2, 3, "NNFFNN", "TRTRTR", [25.0] * 6),
    "02106923": (2, 3, "NNFFNN", "RTRTRT", [10.0] * 6),
    "02230995": (4, 2, "FF", "TR", [25.0, 25.0]),
    "02266472": (4, 2, "FF", "TR", [10.0, 10.0]),
}
UNKNOWN = {"02102932": (0, 2, "?" * 8, "TR" * 4, [12.5, 12.5, 5.0, 5.0] * 2)}
TRIALS = tuple(sorted((*IR, *XR, *UNKNOWN, "02028767")))
MEXICO = {
    "fh25.pdf": (
        "https://mdpi-res.com/d_attachment/pharmaceuticals/pharmaceuticals-19-00842/article_deploy/pharmaceuticals-19-00842.pdf",
        "94ac25f5e458fce1277251216c29ebef1b320dfb6f982337502816d41ec7bf49",
    ),
    "fgart13516501.xml": (
        STORE + "PMC13516501.1/PMC13516501.1.xml",
        "9ac726b654f6100f2451417918780fa765e64da4afc4f6c5b4d795b4d0a3ac55",
    ),
    "fhfed.pdf": (
        "https://mdpi-res.com/d_attachment/pharmaceuticals/pharmaceuticals-19-01200/article_deploy/pharmaceuticals-19-01200.pdf",
        "e6fe4f5b061951a5d88cf2c51764543af7916eb4c32e555becd2f408ef6391de",
    ),
}


def studies(path):
    path = Path(path)
    items = (
        [json.loads((path / ("NCT" + k + ".json")).read_text()) for k in TRIALS]
        if path.is_dir()
        else json.loads(path.read_text())["studies"]
    )
    out = {}
    for s in items:
        k = s["protocolSection"]["identificationModule"]["nctId"]
        if not k.startswith("NCT") or k[3:] not in TRIALS:
            continue
        if k[3:] in out:
            raise ValueError("Duplicate registry record")
        out[k[3:]] = s["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    if set(out) != set(TRIALS):
        raise ValueError("Incomplete trials")
    if any("empa" in x["title"].lower() for x in out["02028767"]):
        raise ValueError("Re-evaluate metformin-only outcomes")
    return out


def registry(records, spec):
    rows = {}
    for k, (ia, ic, meal, tablets, mgs) in spec.items():
        data = records[k]
        vals = {}
        names = []
        for i, endpoint, unit in [(ia, "auc", "nmol*h/L"), (ic, "peak", "nmol/L")]:
            d = data[i]
            title = d["title"].lower()
            if "empa" not in title or (
                i == ia and "∞" not in title and "infini" not in title
            ):
                raise ValueError("Check registry analyte or endpoint")
            if i == ic and "cmax" not in title and "maximum" not in title:
                raise ValueError("Check peak")
            if k == "05083949":
                unit = "(h*ng/mL)/mg" if i == ia else "(ng/mL)/mg"
            if d["unitOfMeasure"].replace("·", "*").replace(" ", "") != unit:
                raise ValueError("Check registry units")
            means = {"05083949": "GEOMETRIC_LEAST_SQUARES_MEAN", "01211197": "MEAN"}
            if d["paramType"] != means.get(k, "GEOMETRIC_MEAN"):
                raise ValueError("Check registry mean")
            groups = d["groups"]
            g = [(z["id"], "".join(z["title"].split())) for z in groups]
            if names and g != names:
                raise ValueError("Inconsistent arm order")
            names = g
            values = {
                z["groupId"]: float(z["value"])
                for z in d["classes"][0]["categories"][0]["measurements"]
            }
            if len(groups) != len(mgs) or len(values) != len(groups):
                raise ValueError("Group count")
            scale = np.array(mgs) if k == "05083949" else NM
            vals[endpoint] = np.array([values[z["id"]] for z in groups]) * scale
        rows["NCT" + k] = [
            {
                "mg": x,
                "presentation": "fixed" if form == "T" else "free",
                "meal": {"F": "fed", "N": "fast", "?": None}[condition],
                "peak": y,
                "auc": z,
            }
            for x, form, condition, y, z in zip(
                mgs, tablets, meal, vals["peak"], vals["auc"], strict=True
            )
        ]
    return rows


STUDIES = ("MX25", "MX_A", "MX_B", "MX_C", "MX_D")
DOSE = (25.0, 5.0, 12.5, 12.5, 12.5)
MET = (0.0, 850.0, 500.0, 850.0, 1000.0)
ENDPOINTS = ("peak", "tmax", "last", "auc", "half")


def article(folder):
    """Reference means and SDs in Table 2 of each paper, independently of plots."""
    import pymupdf

    inputs = {k: checked(folder / k, v[1]) for k, v in MEXICO.items()}
    with pymupdf.open(inputs["fh25.pdf"]) as doc:
        page = doc[4].get_text()
    labels = ("Cmax", "tmax", "AUC0–t", "AUC0–∞", "t½")
    blocks = page.split("Test\nReference\n", 1)[1].splitlines()[:15]
    if any(not blocks[3 * j].startswith(s) for j, s in enumerate(labels)):
        raise ValueError("Check endpoint order")
    root = ET.parse(inputs["fgart13516501.xml"])
    table = root.findall(".//table-wrap")[1]
    head = ["".join(z.itertext()).strip() for z in table.find(".//tr")]
    if (
        "Reference" not in head[2]
        or not head[2].startswith("Empagliflozin")
        or "Reference" not in head[4]
    ):
        raise ValueError("Check reference columns")
    rows = [
        ["".join(z.itertext()).strip() for z in r] for r in table.findall(".//tbody/tr")
    ]

    def record(column):
        out = {}
        for name, x in zip(ENDPOINTS, column, strict=True):
            m = re.fullmatch(r"(\d+\.\d+)\s*±\s*(\d+\.\d+)", x.replace(",", ""))
            if not m:
                raise ValueError("Check endpoint")
            out[name] = float(m[1])
            out[name + "_sd"] = float(m[2])
        return out

    emp = {STUDIES[0]: [dict(mg=DOSE[0], meal="fast", **record(blocks[2::3]))]}
    met = {}
    for i, k in enumerate(STUDIES[1:]):
        block = rows[6 * i : 6 * i + 6]
        if not block[0][0].startswith("Study " + k[-1]):
            raise ValueError("Check trial identity")
        if any(
            not row[0].replace("–", "-").startswith(label)
            for row, label in zip(
                block[1:], ["Cmax", "tmax", "AUC0-t", "AUC0-∞", "t1/2"], strict=True
            )
        ):
            raise ValueError("Check endpoints")
        emp[k] = [dict(mg=DOSE[i + 1], meal="fed", **record([x[2] for x in block[1:]]))]
        met[k] = dict(mg=MET[i + 1], **record([x[4] for x in block[1:]]))
    return emp, met
