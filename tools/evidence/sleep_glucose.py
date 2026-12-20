"""75 g OGTT after one or repeated short sleep opportunities.

Recompute on the same solver as Studio. No parameter fitting. The appendix
to Cheung et al. (CC BY 4.0) supplies group estimates, not raw trajectories.
Only a numerical text result is checked for Hsu et al. See SLEEP.md.
"""

from __future__ import annotations

import argparse
import io
import itertools
import json
import math
import subprocess
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from ergometry import DYNAMICS, verify

SINGAPORE = "b7fd4b1a575a508c52ab889d7f5122fffa0789108949bc75af211a679a5a4de9"
TABLES = "2965b5d32c1f56a882c5f93c6c32a38fc7843e327b3fa0ec792772d1e937fa8a"
ACUTE = "1bb444265161a494c290e4a01dcb02c138b75995335a6cb4d62818ce3a7e4c39"
TIMES = [0, 15, 30, 60, 120]
ACUTE_TIMES = [0, 15, 30, 45, 60, 90, 120]
MG_DL = 18.0182
GROUPS = ["Control", "Stableshort", "Variableshort"]
NIGHTS = [[8] * 5, [6] * 5, [8, 4, 8, 4, 6]]
VISITS = ["B2", "M15", "M25"]
MARKERS = ["glucose", "insulin"]


def trapz(series, times):
    if len(series) != len(times) or len(times) < 2:
        raise ValueError("Wrong number of samples")
    if not all(math.isfinite(v) for v in (*times, *series)):
        raise ValueError("Non-finite sample")
    if any(b <= a for a, b in itertools.pairwise(times)):
        raise ValueError("Need increasing times")
    return sum(
        (times[k] - times[k - 1]) * (series[k] + series[k - 1]) / 2
        for k in range(1, len(series))
    )


def estimates(row, day, rounding_bound):
    """S2/3 columns list AUC, followed by measurements. Never add the AUC column."""
    if row[0] != day or len(row) != 19:
        raise ValueError("Unexpected day or table width")
    means = list(map(float, row[1::3]))
    errors = list(map(float, row[2::3]))
    limits = [list(map(float, cell.split(","))) for cell in row[3::3]]
    for value, sem, (a, b) in zip(means, errors, limits, strict=True):
        if not (0 <= a < value < b and 0 < sem < b - a):
            raise ValueError("Check the confidence interval")
    # Model-based estimates are tabulated separately. AUC of the rounded
    # means does not in general equal the reported AUC.
    if abs(trapz(means[1:], TIMES) - means[0]) > rounding_bound:
        raise ValueError("Check integration and source units")
    return {"auc": means[0], "ci": limits[0], "curve": means[1:], "sem": errors[1:]}


def cheung(directory):
    paper = ET.fromstring(verify(directory / "oa13089489.xml", SINGAPORE))
    if "10.1093/sleep/zsaf339" not in "".join(paper.itertext()):
        raise ValueError("Study identifier missing")
    tab = [
        ["".join(c.itertext()).strip() for c in row]
        for row in paper.findall(".//table-wrap")[0].findall(".//tbody/tr")
    ]
    if [tab[i][0].split()[0] for i in (0, 1, 3)] != ["n", "Age", "BMI"]:
        raise ValueError("Expected group sizes, ages and BMI in table 1")
    profile = [
        {"n": int(tab[0][c]), "age": float(tab[1][c]), "bmi": float(tab[3][c])}
        for c in [1, 3, 5]
    ]
    if [p["n"] for p in profile] != [15, 18, 15]:
        raise ValueError("Check final analysis counts")
    doc = verify(directory / "supplementary_tables_25oct2025_zsaf339.docx", TABLES)
    with ZipFile(io.BytesIO(doc)) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    tb = [
        [
            [
                ("".join(x.text or "" for x in c.findall(".//{*}t"))).strip()
                for c in r.findall("{*}tc")
            ]
            for r in block.findall("{*}tr")
        ]
        for block in root.findall(".//{*}tbl")
    ]
    p = {}
    for k, marker in enumerate(MARKERS):
        title, auc = tb[0][2 + k * 7 : 4 + k * 7]
        if (
            tb[0][0][-1] != "Group × day interaction"
            or tb[0][1][-2] != "p"
            or title[0].lower() != marker
            or auc[0] != "AUC"
        ):
            raise ValueError("Expected interaction p value in S1")
        p[marker] = float(auc[-2])
        source = tb[k + 1]
        if (
            source[0][1:] != ["AUC", *(f"{t} min" for t in TIMES)]
            or source[1][1:] != ["Mean", "SEM", "95% CI"] * 6
        ):
            raise ValueError("Check sample times")
        for j, group in enumerate(profile):
            index = 2 + j * 7
            if source[index][0] != GROUPS[j]:
                raise ValueError("Unexpected group")
            group[marker] = [
                estimates(source[index + d], visit, 1.1 if k == 0 else 30)
                for d, visit in enumerate(VISITS, 1)
            ]
    return profile, p


def simulate(specs):
    js = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const cases = JSON.parse(require("fs").readFileSync(0, "utf8"));
    console.log(JSON.stringify(cases.map(({person, times, hours, start}) => {
        const plan = [
            D.makeEvent("sleep", 0, {amount: hours}),
            D.makeEvent("meal", 0, {amount:75, drinkRate:2.5, duration:5})
        ];
        const {data} = D.plan(person, plan, 120, start);
        return times.map(t=>[data.glucose[t], data.insulin[t]]);
    })));
    """
    result = subprocess.run(
        ["node", "-e", js, str(DYNAMICS)],
        input=json.dumps(specs, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
        timeout=20,
    )
    output = []
    for spec, samples in zip(specs, json.loads(result.stdout), strict=True):
        row = {}
        for k, marker in enumerate(MARKERS):
            curve = [v[k] / (MG_DL if k == 0 else 1) for v in samples]
            row[marker] = {
                "auc": round(trapz(curve, spec["times"]), 2),
                "curve": [round(x, 3) for x in curve],
            }
        output.append(row)
    return output


def difference(values, control=None):
    # Contrasts of means. The covariance matrix is not available, so the
    # published CI for one level must not be reused on its difference.
    change = [v - values[0] for v in values[1:]]
    if control is not None:
        change = [
            delta - (ctrl - control[0])
            for delta, ctrl in zip(change, control[1:], strict=True)
        ]
    return [round(delta, 2) for delta in change]


def contrasts(source, model, marker):
    control = [v["auc"] for v in source[0][marker]]
    out = []
    for arm in source[1:]:
        observed = difference([v["auc"] for v in arm[marker]], control)
        expected = difference([m[marker]["auc"] for m in model])[0]
        out.extend((v, expected) for v in observed)
    return {
        "adjusted": [v for v, _ in out],
        "model": expected,
        "maeZero": round(fmean(abs(v) for v, _ in out), 2),
        "maeModel": round(fmean(abs(m - v) for v, m in out), 2),
    }


def results(directory):
    groups, p = cheung(directory)
    acute = " ".join(
        "".join(
            ET.fromstring(verify(directory / "oa12948875.xml", ACUTE)).itertext()
        ).split()
    )
    if not all(
        token in acute
        for token in (
            "10.1007/s00421-025-05909-9",
            "924 [95% CI 865, 982]",
            "1012 [95% CI 945, 1080]",
        )
    ):
        raise ValueError("Verify the seated acute comparison")
    # Identical inputs in each simulated arm, except for sleep duration.
    # Shared adult profile near the Singapore cohort's BMI and age.
    reference = {"age": 23, "mass": 60.7, "height": 170, "glucose": 90}
    trial = {
        "age": 26,
        "height": 176,
        "mass": 71,
        "glucose": 4.9 * MG_DL,
        "fitness": 48,
    }
    cases = [
        {"person": trial, "times": ACUTE_TIMES, "hours": h, "start": 510}
        for h in (8, 3)
    ]
    # In sensitivity checks only, estimate mass from Table 1 and condition
    # on that arm's measured baseline glucose. Carry those inputs forward.
    for person in [
        reference,
        *[
            {
                "age": g["age"],
                "height": 170,
                "mass": g["bmi"] * 1.7**2,
                "glucose": g["glucose"][0]["curve"][0] * MG_DL,
            }
            for g in groups
        ],
    ]:
        cases.extend(
            {"person": person, "times": TIMES, "hours": h, "start": 540} for h in (8, 6)
        )
    one, short, *models = simulate(cases)
    model = models[:2]
    for i, g in enumerate(groups):
        g["nights"] = NIGHTS[i]
        g["sensitivity"] = {
            key: difference(
                [models[2 * i + j][key]["auc"] for j in [2, 3 if i else 2]]
            )[0]
            for key in MARKERS
        }
    return {
        "times": TIMES,
        "groups": groups,
        "p": p,
        "person": reference,
        "models": model,
        "contrasts": {key: contrasts(groups, model, key) for key in MARKERS},
        "acute": {
            "observed": [924, 1012],
            "model": [s["glucose"]["auc"] for s in (one, short)],
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = results(args.directory)
    js = (
        "// Group estimates adapted from Cheung et al. S1–S3, CC BY 4.0. See tools/evidence/SLEEP.md.\n"
        "(globalThis.HWMStudio ||= {}).SleepGlucoseData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    target = DYNAMICS.with_name("hwm_sleep_glucose_data.js")
    if args.check:
        if target.read_text() != js:
            raise SystemExit("Sleep/glucose comparison has changed")
    else:
        target.write_text(js)
    print("Acute", data["acute"])
    for key in MARKERS:
        print(
            key,
            data["p"][key],
            data["contrasts"][key],
            [g["sensitivity"][key] for g in data["groups"]],
        )
