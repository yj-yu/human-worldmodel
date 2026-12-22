"""Reproduce the six post-breakfast walking contrasts in README.md.

Only published aggregate summaries (Bellini et al., CC BY 4.0) are used.
Source checks require four figure JPEGs and two article XMLs. The manual
readings below are rows in those exact files, zero at the top.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from hashlib import sha256
from math import isfinite
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

from ergometry import DYNAMICS, verify

OUTPUT_SOLVER = DYNAMICS
OUTPUT = DYNAMICS.with_name("hwm_postmeal_data.js")
CONVERSION = 18.0156
TIMES = tuple(range(0, 121, 15))
SOURCES = {
    8912639: (
        "10.3390/nu14051080",
        "f150434d626abe3cf5d7d7470de2931d928b60f5d3e49d1a345991a5c3dcb753",
    ),
    9819328: (
        "10.3390/ijerph20010253",
        "3e69e148425940e4c75fbf4abdc9f098de123a8bbfe767da93b0b5f784c2bdca",
    ),
}

# Full-size JPEGs from the PMC Open Access bucket. Panel (a) only.
# y at 4 and 9 mmol/L, then paired markers at 0,15,...,120 min.
# Nutrients: circle & triangle, then hollow square & diamond.
# IJERPH: circle & triangle only. Ignore alternative exercise arms.
FIGURES = [
    (
        "nutrients-14-01080-g002.jpg",
        "339b59840fdb36f0700e2bf9a6cabbf20a7bec6123916f275d3394b378f427a4",
        352.5,
        18,
        [
            [297, 250, 155, 188, 247, 280, 294, 301, 317],
            [313, 274, 275, 209, 198, 245, 294, 311, 324],
            [304, 262, 172, 189, 253, 271, 267, 267, 272],
            [311, 258, 274, 220, 206, 209, 242, 274, 285],
        ],
    ),
    (
        "nutrients-14-01080-g003a.jpg",
        "5444ea822c0ab77ea48f66b876b155c2a18f0d5768250f9508fac705f9b45db1",
        478,
        21,
        [
            [390, 251, 97, 117, 198, 262, 272, 298, 348],
            [400, 265, 244, 258, 262, 262, 283, 338, 356],
            [384, 308, 130, 235, 320, 354, 355, 385, 380],
            [392, 315, 296, 279, 237, 275, 339, 364, 374],
        ],
    ),
    (
        "ijerph-20-00253-g002.jpg",
        "43fd3cafe8f6759c015f33248437efe59ee0a93991ffe096d7a1e82a4b2f1a38",
        385.75,
        19.25,
        [
            [310, 246, 124, 159, 244, 272, 291, 301, 324],
            [318, 282, 233, 237, 199, 229, 272, 313, 339],
        ],
    ),
    (
        "ijerph-20-00253-g004.jpg",
        "995759abd3ec0830d5d2b71bbc82066f0d083eab68be75bbf301962c724d4ba0",
        393.5,
        14.5,
        [
            [308, 205, 89, 153, 207, 244, 283, 295, 300],
            [311, 235, 219, 230, 202, 224, 267, 305, 305],
        ],
    ),
]

# Text values take precedence over the graphical reads. Each tuple
# contains the Results paragraph's time and arm means in figure order.
PRINTED = [
    {30: (6.96, 5.16, 6.70, 5.17), 120: (4.53, 4.42, 5.23, 5.01)},
    {30: (8.17, 6.56, 7.81, 5.99), 45: (7.95, 6.41, 6.66, 6.18)},
    {0: (5.03, 4.92), 30: (7.58, 6.08)},
    {0: (5.13, 5.09), 30: (8.03, 6.30)},
]
ARM_NAMES = [
    ("0.75CON", "0.75EX", "1.5CON", "1.5EX"),
    ("OGTT_CON", "OGTT_EX", "MEAL_CON", "MEAL_EX"),
    ("CON", "WALK"),
    ("CON", "WALK"),
]
AVERAGES = [(5.40, 5.21, 5.52, 5.48), (6.51, 5.99, 5.76, 5.74)]


def compact(element):
    return " ".join("".join(element.itertext()).split())


def series(y4, y9, ys):
    if y4 <= y9 or len(ys) != len(TIMES) or any(not y9 <= v <= y4 for v in ys):
        raise ValueError("Check axes and markers")
    return [4 + 5 * (y4 - y) / (y4 - y9) for y in ys]


def extract(directory):
    studies = []
    for pmc, (doi, digest) in SOURCES.items():
        doc = ET.fromstring(verify(directory / f"oa{pmc}.xml", digest))
        if doc.findtext(
            './/article-id[@pub-id-type="doi"]'
        ) != doi or "creativecommons.org/licenses/by/4.0/" not in compact(
            doc.find(".//license")
        ):
            raise ValueError("Check study version and license")
        studies.append(doc)
    cases = []
    for i, (name, digest, y4, y9, marks) in enumerate(FIGURES):
        verify(directory / name, digest)
        doc = studies[i // 2]
        if not any(
            g.get("{http://www.w3.org/1999/xlink}href") == name
            for g in doc.findall(".//fig/graphic")
        ):
            raise ValueError("Missing source figure")
        tables = [
            [[compact(c) for c in row] for row in el.findall(".//tr")]
            for el in doc.findall(".//table-wrap")
        ]
        j = i % 2 + 1
        n, age, mass, height = (float(row[j].split()[0]) for row in tables[0][1:5])
        # In IJERPH the methods repeat "Twelve" but Table 1 and the
        # stated total of 23 agree on 12 and 11.
        if n != [10, 11, 12, 11][i]:
            raise ValueError("Check Table 1")
        person = {"age": age, "mass": mass, "height": round(height * 100)}
        meals = tables[1]
        start = next(
            k
            for k, row in enumerate(meals)
            if row[0] in {"CHO (g)", "Carbohydrate (g)"}
        )
        trial = doc.findall(".//body/sec")[2]
        paragraphs = [
            compact(p)
            for p in trial.findall(".//p")
            if "interaction" in compact(p) and "mmol" in compact(p)
        ]
        results = paragraphs[j - 1]
        curves = []
        for arm, ys in enumerate(marks):
            reading = series(y4, y9, ys)
            for minute, values in PRINTED[i].items():
                t = TIMES.index(minute)
                value = values[arm]
                if abs(value - reading[t]) > 0.035:
                    raise ValueError("Inconsistent marker")
                if (
                    f"{ARM_NAMES[i][arm]}, {value:.2f} ±" not in results
                    and f"{ARM_NAMES[i][arm]} ({value:.2f} ±" not in results
                ):
                    raise ValueError("Check numerical summary")
                reading[t] = value
            if i < 2 and abs(fmean(reading) - AVERAGES[i][arm]) > 0.015:
                raise ValueError("Mismatched 9-point group mean")
            curves.append([v * CONVERSION for v in reading])
        for offset in range(len(curves) // 2):
            col = (1 + i * 2 + offset) if i < 2 else j
            amount, protein, fat = (
                float(meals[k][col].split()[0]) for k in range(start, start + 3)
            )
            speed = (5.7, 5.7, 1.59 * 3.6, 1.58 * 3.6)[i]
            if i >= 2 and f"{speed / 3.6:.2f} ±" not in compact(doc.find(".//body")):
                raise ValueError("Walking speed")
            meal = {
                "amount": amount,
                "protein": protein,
                "fat": fat,
                "gi": 1 if i == 1 and offset == 0 else 0.65,
            }
            cases.append(
                {
                    "source": i,
                    "n": int(n),
                    "person": person,
                    "meal": meal,
                    "speed": speed,
                    "observed": curves[2 * offset : 2 * offset + 2],
                }
            )
    return cases


def predict(cases, slower=False, timed=False, early=False):
    # Only exposure details reach the solver.
    inputs = [{k: case[k] for k in ("person", "meal", "speed")} for case in cases]
    for case in inputs:
        if timed:
            case["meal"] = {**case["meal"], "duration": 10}
        if early:
            case["person"] = {**case["person"], "walkGlucose": True}
    if slower:
        for case, config in zip(cases, inputs, strict=True):
            if case["source"] < 2:
                config["speed"] = 4.8
    program = """
    require(process.argv[1]);
    const D=HWMStudio.Dynamics;
    const cases=JSON.parse(require('fs').readFileSync(0,'utf8'));
    console.log(JSON.stringify(cases.map(({person,meal,speed})=>{
      const breakfast=D.makeEvent('meal',0,meal);
      const walk=D.makeEvent('walk',15,{amount:speed,duration:30,grade:0});
      return [[breakfast],[breakfast,walk]].map(events=>{
        const {data}=D.plan(person,events,120,540);
        return Array.from(data.glucose).filter((_,t)=>t%15===0);
      });
    })));
    """
    run = subprocess.run(
        ["node", "-e", program, str(OUTPUT_SOLVER)],
        input=json.dumps(inputs, allow_nan=False),
        check=True,
        text=True,
        capture_output=True,
    )
    return json.loads(run.stdout)


def contrast(arms, baseline=False):
    sit, walk = arms
    if (
        len(sit) != len(TIMES)
        or len(walk) != len(TIMES)
        or not all(map(isfinite, [*sit, *walk]))
    ):
        raise ValueError("Need two complete curves")
    delta = [b - a for a, b in zip(sit, walk, strict=True)]
    return [d - delta[0] for d in delta] if baseline else delta


def summaries(arms):
    contrast(arms)
    peaks = [max(arm) - arm[0] for arm in arms]
    area = [
        (sum(arm) - 0.5 * (arm[0] + arm[-1])) / (len(arm) - 1) - arm[0] for arm in arms
    ]
    return (peaks[1] - peaks[0], area[1] - area[0])


def score(actual, model, baseline=False):
    y = contrast(actual, baseline)
    z = contrast(model, baseline)
    residual = [p - o for o, p in zip(y, z, strict=True)][2:]
    return {
        "walking": fmean(
            abs(a - b) for a, b in zip(actual[1][2:], model[1][2:], strict=True)
        ),
        "seated": fmean(
            abs(a - b) for a, b in zip(actual[0][2:], model[0][2:], strict=True)
        ),
        "zero": fmean(map(abs, y[2:])),
        "mae": fmean(map(abs, residual)),
        "bias": fmean(residual),
        "early": fmean(y[2:4]),
        "earlyModel": fmean(z[2:4]),
        "late": fmean(y[4:]),
        "lateModel": fmean(z[4:]),
        "earlyError": fmean(map(abs, residual[:2])),
        "lateError": fmean(map(abs, residual[2:])),
        "fasting": y[0],
        "at15": y[1],
        "peak": summaries(actual)[0],
        "peakModel": summaries(model)[0],
        "area": summaries(actual)[1],
        "areaModel": summaries(model)[1],
    }


def aggregate(scores):
    if not scores:
        raise ValueError("No meals")
    return {k: round(fmean(s[k] for s in scores), 2) for k in scores[0]}


def graphical_bounds(cases, fitted, pixels):
    # Allow each graphical y coordinate to move independently. A difference
    # of absolute errors is piecewise linear with knots at 0 and predicted.
    bounds = []
    for case, pair in zip(cases, fitted, strict=True):
        i = case["source"]
        _, _, lower, upper, _ = FIGURES[i]
        obs = contrast(case["observed"])
        pred = contrast(pair)
        for j, t in enumerate(TIMES[2:], 2):
            width = (
                0 if t in PRINTED[i] else 2 * pixels * 5 * CONVERSION / (lower - upper)
            )
            lo = obs[j] - width
            hi = obs[j] + width
            change = [
                abs(pred[j] - y) - abs(y) for y in (lo, hi, 0, pred[j]) if lo <= y <= hi
            ]
            bounds.append([min(change), max(change)])
    return [round(fmean(c), 2) for c in zip(*bounds, strict=True)]


def evaluate(cases):
    modeled = predict(cases)
    timed = predict(cases, timed=True)
    fast = predict(cases, timed=True, early=True)
    early = predict(cases, early=True)
    slower = predict(cases, slower=True)
    scores = []
    adjusted = []
    low = []
    tests = {"quick": [], "timed": [], "early": []}
    for case, model, other, ten, quick, extra in zip(
        cases, modeled, slower, timed, fast, early, strict=True
    ):
        actual = case["observed"]
        scores.append(score(actual, model))
        adjusted.append(score(actual, model, True))
        low.append(score(actual, other))
        case["speed"] = round(case["speed"], 3)
        case["score"] = aggregate(scores[-1:])
        for key, arms in [("quick", quick), ("timed", ten), ("early", extra)]:
            tests[key].append(score(actual, arms))
            case[key + "Error"] = round(tests[key][-1]["mae"], 2)
        for key, arms in (
            ("observed", actual),
            ("model", model),
            ("quick", quick),
            ("timed", ten),
        ):
            case[key] = [[round(c, 3) for c in arm] for arm in arms]
    return {
        "cases": cases,
        "summary": aggregate(scores),
        **{key: aggregate(v) for key, v in tests.items()},
        "adjusted": aggregate(adjusted),
        "slower": aggregate(low[:4]),
        "normal": aggregate(scores[:4]),
        "precision": graphical_bounds(cases, modeled, 4),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--historical", action="store_true", help="Verify the original published simulation without changing active assets")
    args = parser.parse_args()
    if args.historical:
        OUTPUT_SOLVER = Path(__file__).with_name("frozen") / "hwm_dynamics.js"
    study = evaluate(extract(args.directory))
    js = (
        "// Bellini et al., CC BY 4.0. Graphical readings and simulations, see tools/evidence/README.md.\n"
        + "(globalThis.HWMStudio ||= {}).PostmealData = "
        + json.dumps(study, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    if args.historical:
        if sha256(js.encode("utf-8")).hexdigest() != "24637689ea7179469cd840c2a7a901d4ac05516217a66bd622a71390f432702d":
            raise SystemExit("Historical replay does not match")
    elif args.check:
        if OUTPUT.read_text() != js:
            raise SystemExit("Post-meal data do not match")
    else:
        OUTPUT.write_text(js)
    for case in study["cases"]:
        print(
            case["meal"]["amount"],
            *[
                case["score"][k]
                for k in (
                    "zero",
                    "mae",
                    "bias",
                    "early",
                    "earlyModel",
                    "late",
                    "lateModel",
                    "peak",
                    "peakModel",
                    "area",
                    "areaModel",
                )
            ],
        )
    for k in (
        "summary",
        "early",
        "timed",
        "quick",
        "adjusted",
        "normal",
        "slower",
        "precision",
    ):
        print(k, study[k])
