"""Glucose-only drinks vs two publications. See README.md for protocols.

Raw records never enter the Studio. Only group changes and error summaries
are returned. PDF positions are important because cells in the middle of
several rows are blank.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

from ergometry import DYNAMICS, verify

MEYER = "976fcc53705df9b2d9d9ffc4bb5f1de2f0802676217d867a7c2cf49a77eaa4e5"
RECORDS = "e18df8098d048b0c7bf8d9ecb4dec2d689996221829d9d8b75508976458f1eb6"
HAMMOND = "f69425166929e48baca1d212c6a02c81d850fa352494048dfbb3eb00ffad6fb0"
TIMES = (0, 15, 30, 45, 60, 90, 120, 180)
ORAL_TIMES = (*TIMES[:-1], 150, 180)
DOSES = (10, 25, 75)
RATES = (None, 2.5, 1, 4)
CONVERSION = 18.0182


def rows(data):
    output = subprocess.run(
        ["pdftotext", "-bbox", "-", "-"], input=data, capture_output=True, check=True
    )
    doc = ET.fromstring(output.stdout)
    for page in doc.findall(".//{*}page")[:6]:
        by_y = defaultdict(list)
        for word in page.findall(".//{*}word"):
            by_y[round(float(word.attrib["yMin"]))].append(
                (float(word.attrib["xMax"]), word.text.strip())
            )
        for _, line in sorted(by_y.items()):
            yield sorted(line)


def columns(line):
    # Right-aligned numeric cells spaced 50.76 PDF points apart.
    out = {}
    for x, token in line:
        k = round((x - 151.2) / 50.76)
        if k in out or k < 0 or k > 11 or abs(x - (151.2 + 50.76 * k)) > 0.95:
            raise ValueError("Unexpected record position")
        v = float(token)
        if not math.isfinite(v) or v < 0:
            raise ValueError("Invalid observation")
        out[k] = v
    return out


def participants(directory):
    paper = ET.fromstring(verify(directory / "oa4778796.xml", MEYER))
    if "10.6084/m9.figshare.2743669" not in "".join(paper.itertext()):
        raise ValueError("Source link missing")
    source = rows(verify(directory / "gas-f1.pdf", RECORDS))
    if [next(source)[0][1], next(source)[0][1]] != ["mmol/L", "Glucose"]:
        raise ValueError("Check units")
    readings = {}
    for key in ("glucose", "insulin"):
        if key == "insulin" and [v for _, v in next(source)] != ["Insulin", "µU/mL"]:
            raise ValueError("Check insulin units")
        for label, start in [("Lean", 1), ("Obese", 13)]:
            for dose in (0, *DOSES):
                prefix = f"{label}_" + (f"{dose}g" if dose else "tapwater")
                if next(source)[0][1] != prefix:
                    raise ValueError("Unknown visit")
                ids = columns(next(source))
                if ids != {i: i + start for i in range(12)}:
                    raise ValueError("Check column IDs")
                sample = []
                for expected in TIMES:
                    row = next(source)
                    if int(row[0][1]) != expected:
                        raise ValueError("Unknown time point")
                    sample.append(columns(row[1:]))
                for i in range(12):
                    if not all(i in frame for frame in sample):
                        continue
                    scale = CONVERSION if key == "glucose" else 1.0
                    readings[key, start + i, dose] = [
                        (frame[i] - sample[0][i]) * scale for frame in sample
                    ]
    return readings


def simulate(person, doses, duration, clock, times=TIMES):
    js = """
    require(process.argv[1]);
    const D=HWMStudio.Dynamics;
    const {person,doses,rates,duration,clock,times}=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const rows=doses.map(amount=>rates.map(rate=>{
      const e=D.makeEvent('meal',0,{amount,gi:1,duration,...(rate?{drinkRate:rate}:{})});
      const data=D.plan(person,[e],180,clock).data, tract=D.digestion([e],180)[0];
      const delta=k=>times.map(t=>data[k][t]-data[k][0]);
      return {glucose:delta("glucose"),insulin:delta("insulin"),
        emptied:[45,90,120].map(t=>100*(1-tract.stomach[t]/amount))};
    }));
    console.log(JSON.stringify(rows));
    """
    payload = {
        "person": person,
        "doses": doses,
        "duration": duration,
        "clock": clock,
        "times": times,
        "rates": RATES,
    }
    run = subprocess.run(
        ["node", "-e", js, str(DYNAMICS)],
        input=json.dumps(payload, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    return dict(zip(doses, json.loads(run.stdout), strict=True))


def compare(observed, models):
    """A unit here is one complete visit or a published trajectory."""
    errors = [[v - o for v, o in zip(curve, observed, strict=True)] for curve in models]
    signed = list(map(fmean, errors))
    absolute = [fmean(map(abs, e)) for e in errors]
    return [fmean(map(abs, observed)), *absolute, *signed[:2]]


def summarize(pairs):
    import numpy as np

    units = defaultdict(list)
    for person, row in pairs:
        units[person].append(row)
    scores = np.array([np.mean(visits, axis=0) for visits in units.values()])
    if not len(scores) or scores.shape[1] != 7 or not np.all(np.isfinite(scores)):
        raise ValueError("Incomplete score")
    change = scores[:, 2] - scores[:, 1]
    resampled = np.random.default_rng(705).choice(
        change, size=(10000, len(change)), replace=True
    )
    bounds = np.percentile(resampled.mean(axis=1), [2.5, 97.5])
    out = compact(scores.mean(axis=0))
    out.update(
        n=len(scores),
        visits=len(pairs),
        improved=int((change < 0).sum()),
        change=round(float(change.mean()), 3),
        interval=rounded(bounds),
    )
    return out


def rounded(xs):
    return [round(float(v), 3) for v in xs]


def compact(scores):
    return dict(
        zip(
            ["zero", "meal", "liquid", "slow", "fast", "mealBias", "bias"],
            rounded(scores),
            strict=True,
        )
    )


def evaluate(values, ids, key, models, *, water=False):
    pairs = []
    by_dose = []
    for dose in DOSES:
        trials = []
        sim = [m[key] for m in models[dose]]
        errors = []
        for i in ids:
            if (key, i, dose) not in values:
                continue
            x = values[key, i, dose]
            if water:
                if (key, i, 0) not in values:
                    continue
                x = [u - v for u, v in zip(x, values[key, i, 0], strict=True)]
            row = compare(x[1:], [curve[1:] for curve in sim])
            pairs.append((i, row))
            errors.append(row)
            trials.append(x)
        by_dose.append(
            {
                "dose": dose,
                "n": len(trials),
                "observed": rounded(map(fmean, zip(*trials, strict=True))),
                "meal": rounded(sim[0]),
                "liquid": rounded(sim[1]),
                "errors": compact(map(fmean, zip(*errors, strict=True))),
            }
        )
    return {"summary": summarize(pairs), "doses": by_dose}


def oral(directory):
    doc = ET.fromstring(verify(directory / "oa9502814.xml", HAMMOND))

    def table(i):
        return [
            ["".join(elem.itertext()).strip().replace("−", "-") for elem in row]
            for row in doc.findall(".//table-wrap")[i].findall(".//tr")
        ]

    def read(value):
        return [float(x.strip()) for x in value.split("±")]

    people, emptying, blood = table(0), table(1)[3:], table(2)[3:]
    if (
        people[2][1:3] != ["5", "5"]
        or [int(r[0].split()[0]) for r in emptying] != [45, 90, 120]
        or [int(r[0]) for r in blood] != list(ORAL_TIMES[1:])
    ):
        raise ValueError("Unexpected oral experiment")
    if "Maltodextrin" not in table(1)[2] or "Phytoglycogen" not in table(2)[2]:
        raise ValueError("Check column order")
    result = []
    for col in [1, 2]:
        age, bmi = read(people[3][col])[0], read(people[4][col])[0]
        person = {"age": age, "mass": round(1.70**2 * bmi, 4), "height": 170}
        sims = simulate(person, [50], 5, 540, ORAL_TIMES)[50]
        row = {"person": person}
        for key in ("emptied", "glucose"):
            if key == "emptied":
                points = [read(r[col]) for r in emptying]
                curves = [curve[key] for curve in sims]
            else:
                points = [read(r[2 * col - 1] + r[2 * col]) for r in blood]
                points = [[v * CONVERSION for v in point] for point in points]
                curves = [curve[key][1:] for curve in sims]
            observed, sem = zip(*points, strict=True)
            row[key] = {
                "observed": rounded(observed),
                "sem": rounded(sem),
                "meal": rounded(curves[0]),
                "liquid": rounded(curves[1]),
                "errors": compact(compare(observed, curves)),
            }
        result.append(row)
    return result


def results(directory):
    values = participants(directory)
    report = {"minutes": TIMES, "oralMinutes": ORAL_TIMES, "oral": oral(directory)}
    for group, start, age, bmi in [("first", 1, 24.3, 22), ("second", 13, 29, 38.8)]:
        person = {"age": age, "height": 170, "mass": round(1.7**2 * bmi, 4)}
        predictions = simulate(person, DOSES, 2, 480)
        fixed = simulate({**person, "mass": 72}, DOSES, 2, 480)
        report[group] = {"person": person}
        for key in ["glucose", "insulin"]:
            ids = range(start, start + 12)
            primary = evaluate(values, ids, key, predictions)
            primary["water"] = evaluate(values, ids, key, predictions, water=True)[
                "summary"
            ]
            primary["mass72"] = evaluate(values, ids, key, fixed)["summary"]
            report[group][key] = primary
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    report = results(args.directory)
    js = (
        "// Group means and paired errors. See tools/evidence/README.md.\n(globalThis.HWMStudio ||= {}).DrinkData = "
        + json.dumps(report, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_drink_data.js")
    if args.check:
        if path.read_text() != js:
            raise SystemExit("Stale drink results")
    else:
        path.write_text(js)
    for group in ("first", "second"):
        for key in ["glucose", "insulin"]:
            x = report[group][key]
            print(group, key, x["summary"])
            print(
                "doses",
                [
                    (d["n"], d["errors"]["meal"], d["errors"]["liquid"])
                    for d in x["doses"]
                ],
            )
            print(
                "water and 72 kg",
                [(x[k]["meal"], x[k]["liquid"]) for k in ("water", "mass72")],
            )
    for row in report["oral"]:
        for key in ["emptied", "glucose"]:
            print("oral", key, row[key]["errors"])
