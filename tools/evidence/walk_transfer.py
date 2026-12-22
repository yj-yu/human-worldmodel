"""Check the frozen post-meal response against two distinct protocols.

Hashimoto et al. report means, peak values and areas in text. No article
material is redistributed. For Solomon et al. (CC BY 4.0) we read the
top edges of three group bars in Fig. 3b. See README.md for assumptions.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
from hashlib import sha256
from pathlib import Path
from statistics import fmean
from xml.etree import ElementTree as ET

from ergometry import DYNAMICS, verify
from postmeal import CONVERSION

OUTPUT_SOLVER = DYNAMICS

HASHIMOTO = "7191efd93a457e0918d86a3a90c016a25be58d60de140bee498ef84fbd8758ee"
SOLOMON = "89d47cb6ed13d193ce68553823b0e3725b4b2d4a3da191326619008a80b29cb9"


def differences(values):
    a, b, c = values
    return [b - a, c - a]


def fingertip(directory):
    doc = ET.fromstring(verify(directory / "oa12216464.xml", HASHIMOTO))
    results = next(
        s
        for s in doc.findall(".//body/sec")
        if "result" in s.findtext("title", "").lower()
    )
    text = " ".join("".join(results.itertext()).split())
    means, peaks = [], []
    for label, found in re.findall(
        r"(10-min walk|control|30-min walk) condition \(([\d.]+) ± [\d.]+ mg/dL", text
    ):
        (means if len(means) < 3 else peaks).append((label, float(found)))
    areas = [
        (k, float(x))
        for k, x in re.findall(
            r"(10-min walk|control|30-min walk) condition \(([\d.]+) ± [\d.]+ mg·min/dL",
            text,
        )
    ]

    def ordered(rows):
        if len(rows) != 3 or len(dict(rows)) != 3:
            raise ValueError("Check results paragraph")
        return differences(
            [dict(rows)[k] for k in ["control", "10-min walk", "30-min walk"]]
        )

    return {
        k: ordered(r) for k, r in (("mean", means), ("peak", peaks), ("area", areas))
    }


def sensor(directory):
    from io import BytesIO

    from pypdf import PdfReader

    fig = (
        PdfReader(BytesIO(verify(directory / "oa7035221.pdf", SOLOMON)))
        .pages[5]
        .images[0]
        .image
    )
    if fig.size != (1775, 1359):
        raise ValueError("Unexpected panel")

    def dark(x, y):
        p = fig.getpixel((x, y))
        return (p if isinstance(p, int) else p[0]) < 120

    def center(ys):
        if not ys or ys[-1] - ys[0] + 1 != len(ys):
            raise ValueError("Ambiguous marker")
        return fmean(ys)

    top, base = (
        center([y for y in range(v - 6, v + 7) if dark(89, y)]) for v in [966, 1251]
    )

    def bar(start):
        y = center(
            [
                j
                for j in range(1100, 1170)
                if sum(dark(x, j) for x in range(start, start + 50)) > 35
            ]
        )
        return CONVERSION * (4 + (base - y) * 3.5 / (base - top))

    # A (control), C (immediate), D (delayed). Omit B, pre-meal walk.
    return {"mean": differences([bar(x) for x in (142, 358, 465)])}


def simulate(case, method):
    program = """
    require(process.argv[1]);
    const D=HWMStudio.Dynamics;
    const {person,meal,speed,start,walks}=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const output=[null,...walks].map(w=>{
      const events=[D.makeEvent('meal',0,meal)];
      if(w)events.push(D.makeEvent('walk',w[0],{amount:speed,duration:w[1]}));
      return Array.from(D.plan(person,events,120,start).data.glucose);
    });
    console.log(JSON.stringify(output));
    """
    info = dict(case)
    if method == "standard":
        info["meal"] = {k: v for k, v in case["meal"].items() if k != "duration"}
    elif method == "quick":
        info["person"] = {**case["person"], "walkGlucose": True}
    elif method != "timed":
        raise ValueError("method")
    run = subprocess.run(
        ["node", "-e", program, str(OUTPUT_SOLVER)],
        input=json.dumps(info, allow_nan=False),
        text=True,
        check=True,
        capture_output=True,
    )
    return json.loads(run.stdout)


def lag(curve):
    out = [curve[0]]
    for x in curve[1:]:
        out.append(out[-1] + (x - out[-1]) * (-math.expm1(-0.1)))
    return out


def endpoints(curves, interval, *, filtered=False):
    if (
        interval not in (5, 10)
        or len(curves) != 3
        or any(len(c) != 121 or not all(map(math.isfinite, c)) for c in curves)
    ):
        raise ValueError("Expected control and two complete 120-minute traces")
    values = [(lag(curve) if filtered else curve)[::interval] for curve in curves]
    return {
        "mean": differences(list(map(fmean, values))),
        "peak": differences(list(map(max, values))),
        "area": differences(
            [interval * (sum(x) - 0.5 * (x[0] + x[-1])) for x in values]
        ),
    }


def results(directory):
    japan = {
        "person": {"mass": 59.6, "age": 20, "height": 167.6},
        "meal": {"amount": 75, "gi": 1, "duration": 1},
        "speed": 3.8,
        "walks": [[1, 10], [31, 30]],
        "start": 500,
    }
    brisk = {
        "person": {"age": 24, "mass": 66},
        "meal": {"amount": 71, "protein": 24, "fat": 13, "gi": 0.65, "duration": 10},
        "speed": 3.5 * 1.609344,
        "walks": [[10, 30], [40, 30]],
        "start": 480,
    }
    y, yg = fingertip(directory), sensor(directory)
    report = {}
    for name, case, observed, interval, filtered in [
        ("finger", japan, y, 10, False),
        ("sensor", brisk, yg, 5, False),
        ("sensorLag", brisk, yg, 5, True),
        ("sensorAlt", {**brisk, "walks": [[0, 30], [30, 30]]}, yg, 5, False),
    ]:
        modes = {
            k: endpoints(simulate(case, k), interval, filtered=filtered)
            for k in ("standard", "timed", "quick")
        }
        report[name] = {}
        for endpoint, obs in observed.items():
            row = {
                "observed": [round(v, 2) for v in obs],
                "zero": round(fmean(map(abs, obs)), 2),
            }
            for k, model in modes.items():
                pred = model[endpoint]
                delta = [p - v for p, v in zip(pred, obs, strict=True)]
                row[k] = {
                    "model": [round(v, 2) for v in pred],
                    "residual": [round(v, 2) for v in delta],
                    "mae": round(fmean(map(abs, delta)), 2),
                }
            report[name][endpoint] = row
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--historical", action="store_true", help="Verify the original published simulation without changing active assets")
    args = parser.parse_args()
    if args.historical:
        OUTPUT_SOLVER = Path(__file__).with_name("frozen") / "hwm_dynamics.js"
    report = results(args.directory)
    js = (
        "// Group contrasts from published summaries, see tools/evidence/README.md.\n(globalThis.HWMStudio ||= {}).WalkTransfer = "
        + json.dumps(report, allow_nan=False, separators=(",", ":"))
        + ";\n"
    )
    output = DYNAMICS.with_name("hwm_walk_transfer.js")
    if args.historical:
        if sha256(js.encode("utf-8")).hexdigest() != "39cbaa09b59a17ef4c4abc0550b4168d303a90de1c38a3b3273a085ee131e9d4":
            raise SystemExit("Historical replay does not match")
    elif args.check:
        if js != output.read_text():
            raise SystemExit("Walking transfers do not match")
    else:
        output.write_text(js)
    for source, row in report.items():
        for metric, test in row.items():
            print(source, metric, test)
