"""Read externally reported endpoints after the development lock.

All inputs are published adult group summaries. Read the intratrial
comparisons as reported. Do not derive their uncertainty from a false
assumption of independent arms. No training or remote access here.
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from hashlib import sha256
from pathlib import Path

import numpy as np

from .exposure_model import NM

ARTICLES = {
    "10377562": "8b4391543b3b7e3b16a00a7c381ee0616faad4c6c13419d7d647fba53839a2bc",
    "8879246": "f492553da4fbfcc2e4534d9aea5c774255f389799082005ca0877e5b4b897be2",
    "5451423": "d905b6eef167fd875bf0a31f4be459a23cff1a783804f954556c01820af3b366",
    "8167502": "42ce986832f3c4f1b948873725103e69528c653ddb305366e899c31a14ad0f8a",
    "12988607": "a9d1858ced4f60603eeb7980c1cbcfb6a20f77249ce92772d1858378d8527dbf",
    "3927118": "5e9d24fac1636b006f8d9d87bd837ea2f9ff503cfe9789f9725fff53b37c765f",
}
BARS = "8056d3a8a95b82c4caf763fcba7a053a39cdc22602e9a39678adc5613a5bee2d"
REGISTRY = (
    "01242176",
    "01301742",
    "01634100",
    "01304329",
    "01276301",
    "01284621",
    "01111331",
    "01111318",
    "01316341",
    "01581658",
    "01907113",
)


def checked(path, sha):
    if sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError("Unexpected source " + path.name)
    return path


def table(folder, id_, index):
    key = str(id_)
    root = ET.parse(checked(folder / ("fgart" + key + ".xml"), ARTICLES[key])).getroot()
    rows = root.findall(".//table-wrap")[index].findall(".//tbody/tr")
    return [[" ".join("".join(y.itertext()).split()) for y in x] for x in rows]


def number(text):
    # The first number in these specific cells is the group statistic.
    # Never interpret BQL as measured zero.
    m = re.match(r"^(-?\d+(?:\.\d+)?)(?:\b|±)", text)
    if m is None:
        raise ValueError("No group estimate")
    return float(m[1])


def pkrow(tab, col, peak, auc, tm, half=None, scale=1.0):
    out = {
        "peak": number(tab[peak][col]) * scale,
        "auc": number(tab[auc][col]) * scale,
        "tmax": number(tab[tm][col]),
    }
    if half is not None:
        out["half"] = number(tab[half][col])
    return out


def journals(folder):
    cn = table(folder, 12988607, 2)
    fasting = pkrow(cn, 2, 1, 3, 0, 5)
    fed = pkrow(cn, 3, 1, 3, 0, 5)
    raw = table(folder, 12988607, 1)
    if raw[0][2:4] != ["BQL", "BQL"]:
        raise ValueError("Check predose censoring")
    series = np.array([[number(z) for z in x[1:4]] for x in raw[1:]])
    if series.shape != (19, 3) or np.min(np.diff(series[:, 0])) <= 0:
        raise ValueError("Sample clock")
    # Jordan's reference table puts AUC to the last draw above AUC∞.
    # There is no separate fasted and fed reference summary either.
    jo = table(folder, 8879246, 0)
    jordan = pkrow(jo, 2, 0, 3, 1, 4)
    if number(jo[2][2]) <= jordan["auc"]:
        raise ValueError("Recheck inconsistent row")
    kr = pkrow(table(folder, 10377562, 1), 2, 1, 3, 0, 4)
    eg = pkrow(table(folder, 5451423, 0), 1, 0, 5, 1, 2, NM)
    timing = table(folder, 8167502, 2)
    periods = [pkrow(timing, j, 1, 3, 0) for j in [1, 2]]
    intervals = table(folder, 8167502, 1)
    glucose = np.array([[number(row[-2]), number(row[-1])] for row in intervals])
    return {
        "main": [("Korea", 25.0, kr), ("Egypt12", 25.0, eg), ("China", 10.0, fasting)],
        "other": {"fed": fed, "jordan": jordan, "periods": periods},
        "time": series,
        "glucose": glucose,
    }


def seman(folder):
    import pymupdf

    # Figure 2, Scheen 2014, redrawn trial. Use the 0.5–100 mg bars
    # only. Use the textual report as a check on digitization, not as
    # an additional group. No copying or output of source artwork.
    path = checked(folder / "fgSeman.jpg", BARS)
    bar = pymupdf.Pixmap(str(path))
    im = (
        np.frombuffer(bar.samples, dtype=np.uint8)
        .reshape(bar.height, bar.width, bar.n)
        .mean(axis=2)
    )
    ticks = np.flatnonzero(im[399:738, 108] < 165) + 399
    y = [q.mean() for q in np.split(ticks, np.flatnonzero(np.diff(ticks) > 1) + 1)]
    if len(y) != 11 or np.max(abs(np.diff(y) - 33.1)) > 1.5:
        raise ValueError("Check bar axis")
    slope, bias = np.polyfit(y, np.arange(100, -1, -10), 1)
    values = []
    for x in [228, 344, 446, 510, 563, 614]:
        col = im[402:733, x - 5 : x + 5].mean(axis=1)
        idx = np.flatnonzero(col < 214)
        if idx.size < 8 or not np.all(np.diff(idx) == 1):
            raise ValueError("Recheck bars")
        values.append((idx[0] + 401.5) * slope + bias)
    # Two published textual amounts in the same review for sensitivity.
    root = ET.parse(checked(folder / "fgart3927118.xml", ARTICLES["3927118"])).getroot()
    text = " ".join("".join(root.itertext()).split())
    if "3.1 g with the 0.5 mg dose" not in text or "71.7 g" not in text:
        raise ValueError("Check textual comparisons")
    return np.array([0.5, 2.5, 10, 25, 50, 100]), np.asarray(values)


def studies(path):
    path = Path(path)

    def records():
        if path.is_dir():
            for k in REGISTRY:
                yield json.loads((path / f"NCT{k}.json").read_text())
        else:
            yield from json.loads(path.read_text())["studies"]

    out = {}
    for item in records():
        n = item["protocolSection"]["identificationModule"]["nctId"]
        if n[:3] != "NCT" or n[3:] not in REGISTRY:
            continue
        if n[3:] in out:
            raise ValueError("Duplicate trial")
        out[n[3:]] = item["resultsSection"]["outcomeMeasuresModule"]["outcomeMeasures"]
    if set(out) != set(REGISTRY):
        raise ValueError("Missing planned trial")
    return out


def values(outcome, unit, row=0):
    if outcome["unitOfMeasure"] != unit:
        raise ValueError("Wrong outcome units")
    groups = [g["id"] for g in outcome["groups"]]
    items = outcome["classes"][row]["categories"][0]["measurements"]
    seq = {x["groupId"]: float(x["value"]) for x in items}
    if len(groups) != len(seq) or len(items) != len(seq):
        raise ValueError("Ambiguous registry row")
    return np.array([seq[g] for g in groups])


def ratio(outcome, j):
    ref = outcome["groups"][0]["id"]
    with_drug = outcome["groups"][j]["id"]
    rows = [a for a in outcome["analyses"] if set(a["groupIds"]) == {ref, with_drug}]
    if len(rows) != 1:
        raise ValueError("Need a unique contrast")
    v = rows[0]
    if float(v["ciPctValue"]) != 90.0 or "ratio" not in v["paramType"].lower():
        raise ValueError("Expected reported ratio and 90% CI")
    triple = (
        np.array([float(v[x]) for x in ["paramValue", "ciLowerLimit", "ciUpperLimit"]])
        * 0.01
    )
    if not 0 < triple[1] <= triple[0] <= triple[2]:
        raise ValueError("Invalid CI")
    # Verify direction against the standalone and coadministration cells.
    arms = values(outcome, outcome["unitOfMeasure"])
    if abs(arms[j] / arms[0] - triple[0]) > 0.025:
        raise ValueError("Check ratio definition")
    return triple


def registry_pk(records):
    rows = []
    pairs = []
    for trial, dose, n, drugs in [
        ("01242176", 25, 1, []),
        ("01301742", 25, 1, ["gemfibrozil"]),
        ("01634100", 10, 1, ["rifampicin", "probenecid"]),
        ("01304329", 25, 1, ["simvastatin"]),
        ("01276301", 25, 1, ["verapamil"]),
        ("01284621", 25, 5, ["ramipril"]),
        ("01111331", 25, 5, ["warfarin"]),
    ]:
        o = records[trial]
        auc, peak = o[0], o[2 if trial == "01304329" else 1]
        unit = "nmol" if trial == "01276301" else "nmol/L"
        if (
            "cmax" not in peak["title"].lower()
            or "area under" not in auc["title"].lower()
        ):
            raise ValueError("Unexpected endpoints")
        targets = {
            "auc": values(auc, "nmol*h/L")[0] * NM,
            "peak": values(peak, unit)[0] * NM,
        }
        if n == 1:
            if unit == "nmol":
                targets.pop("peak")
            rows.append(("NCT" + trial, dose, targets))
        for j, agent in enumerate(drugs, 1):
            for v in [auc, peak]:
                name = v["groups"][j]["title"].lower()
                if agent[:3] not in name:
                    raise ValueError("Unexpected coding of coadministration")
            pairs.append(
                {
                    "trial": "NCT" + trial,
                    "agent": agent,
                    "doses": n,
                    "mg": dose,
                    "auc": ratio(auc, j),
                    "peak": ratio(peak, j),
                }
            )
    return rows, pairs
