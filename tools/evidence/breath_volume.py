"""Reproduce the ventilation and tidal volume protocol in README.md.

Run only on the public source files described there, outside the checkout.
The browser receives only summaries. No model fitting or person identifiers.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import subprocess
from collections import defaultdict
from io import BytesIO
from math import isfinite, nan
from pathlib import Path
from statistics import fmean, stdev
from xml.etree import ElementTree as ET

import ergometry
import gas_exchange
import upright
from ventilation import paired

OUTPUT = upright.DYNAMICS.with_name("hwm_breath_data.js")
HUNT = "60557da187efa7fbf02aad8625d4de484836384980ec69b0fd7a37c04243f5cd"
SEOUL = "38d302b051dbad90e8d0fedb00d857cd16ab19d2cfc2cb70ba5f27f3d0e0d408"
MRI = "ca3242274e07aea4aa48f11d4fb47075028f078194dce13d527086801c975592"
METRICS = ("ventilation", "tidal")


def compact(node):
    return " ".join("".join(node.itertext()).split())


def tables(path, sha):
    doc = ET.fromstring(ergometry.verify(path, sha))
    assert "creativecommons.org/licenses/by/4.0/" in compact(doc.find(".//license"))
    return [
        [[compact(c) for c in row] for row in el.findall(".//tr")]
        for el in doc.findall(".//table-wrap")
    ]


def values(cell):
    parts = [float(v) for v in re.findall(r"\d+(?:\.\d+)?", cell)]
    if "±" not in cell or len(parts) != 2:
        raise ValueError("Check summary type")
    return parts


def hunt(path):
    tab = tables(path, HUNT)[1]
    assert tab[8][0].startswith("VE") and tab[11][0].startswith("VO2")
    stages = []
    for i in (1, 2, 5, 6):
        rate, tidal, ve, oxygen = (values(tab[j][i]) for j in (7, 9, 8, 11))
        stages.append({"breaths": rate, "tidal": tidal, "ventilation": ve, "oxygen": oxygen})
    return stages


def imaging(path):
    _, volumes, gravity, _, lobes = tables(path, MRI)
    assert lobes[0][1:] == [
        "Left lungSuperior lobe",
        "Left lungInferior lobe",
        "Right lungSuperior lobe",
        "Right lungMiddle lobe",
        "Right lungInferior lobe",
    ]
    assert [r[1] for r in gravity[2:4]] == ["Supine", "Prone"]
    assert all("Median" in r[0] for r in [volumes[7], lobes[3]])
    return {
        "frc": [values(c) for c in volumes[2][1:]],
        "tidal": [values(c) for c in volumes[6][1:]],
        "peak": [values(c) for c in volumes[10][1:]],
        "gravity": [values(r[4]) for r in gravity[2:4]],  # median and IQR
        "lobes": [values(c) for c in lobes[2][1:]],
        "lobarPeak": [values(c) for c in lobes[6][1:]],
    }


def predict(inputs):
    # Pass only the profile and workload. This also supports the commit
    # that froze breathVolumes, before integrating it into the time series.
    program = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const inputs = JSON.parse(require('fs').readFileSync(0,'utf8'));
    console.log(JSON.stringify(inputs.map(({person,events})=>{
      const steps = events.map(([label,t,n,v]) => D.makeEvent(label,t,{duration:n,amount:v}));
      const n=steps.at(-1).at+steps.at(-1).duration;
      const {data:d,flags}=D.plan(person,steps,n);
      const series=Array.from(d.breaths, (breaths,t) => {
        const oxygen = d.oxygen[t]-3.5;
        const {ventilation,tidal}=D.breathVolumes(500,14,breaths,oxygen*person.mass/1000,oxygen/40.5);
        if(d.tidal && (Math.abs(ventilation-d.ventilation[t])>1e-8 || Math.abs(tidal-d.tidal[t])>1e-8))
          throw new Error('Divergence from frozen volume calculation');
        return {breaths,ventilation,tidal};
      });
      return {capped:flags.includes('capacity'),series};
    })));
    """
    run = subprocess.run(
        ["node", "-e", program, str(upright.DYNAMICS)],
        input=json.dumps(inputs, allow_nan=False),
        check=True,
        text=True,
        capture_output=True,
    )
    return json.loads(run.stdout)


def load(person_id, person, power, duration, ventilation, tidal):
    return (
        person_id,
        power,
        {"person": person, "events": [["ergometer", 0, duration, power]]},
        {"ventilation": ventilation, "tidal": tidal * 1000},
    )


def toronto(path):
    rows = upright.read(path)
    for col, resting, change, tol in [(14, 10, 30, 0.5), (19, 0.66, 0.82, 0.005)]:
        # Table 2 and §3.2, seated baseline and average of both upright bouts.
        if (
            abs(fmean(row[col] for row in rows) - resting) > tol
            or abs(fmean(row[i] for row in rows for i in (col + 1, col + 3)) - change) > tol
        ):
            raise ValueError("Recheck posture and units against the article")
    return [
        load(i, {"age": r[3], "mass": r[5], "height": r[4]}, power, 5, r[14 + j], r[19 + j])
        for i, r in enumerate(rows)
        for power, j in ((50, 1), (100, 3))
    ]


def knoxville(path):
    import openpyxl

    wb = openpyxl.load_workbook(
        BytesIO(ergometry.verify(path, ergometry.KNOXVILLE)), read_only=True, data_only=True
    )
    try:
        header, *rows = wb.active.values
    finally:
        wb.close()
    assert header[10] == "VE-Douglas Bag (BTPS)"
    assert header[25] == "VT-K5 Breath by Breath (l/br, BTPS)"
    rests = {r[0]: r for r in rows if r[7] == 0}
    out = []
    for r in rows:
        if r[7] not in ergometry.STAGES:
            continue
        s = rests[r[0]]
        out.append(load(r[0], {"age": s[3], "mass": s[5]}, r[7], 6, r[10] - s[10], r[25] - s[25]))
    return out


def walk(path):
    gas_exchange.verify(path)

    def visit(sid, stage):
        file = path / f"{sid}_{stage}_spirometry.csv"
        with file.open(encoding="utf-8-sig", newline="") as stream:
            rows = list(csv.DictReader(stream))
        times = [float(r["time_s"]) for r in rows]
        return {
            key: scale * gas_exchange.ending_mean(times, [float(r[col] or nan) for r in rows])
            for key, col, scale in [("ventilation", "ve_l_min", 1), ("tidal", "vt_l", 1000)]
        }

    with (path / "participants.csv").open(encoding="utf-8-sig", newline="") as f:
        out = []
        for p in csv.DictReader(f):
            sid = p["subject_id"]
            rest, exercise = (visit(sid, stage) for stage in gas_exchange.PROTOCOLS)
            person = {"age": 35, "mass": float(p["body_mass_kg"])}
            inputs = {"person": person, "events": [["walk", 0, 6, float(p["preferred_speed_km_h"])]]}
            out.append((sid, 0, inputs, {k: exercise[k] - rest[k] for k in METRICS}))
    return out


def summarize(pairs):
    """One weight per participant. Average absolute errors before bootstrapping."""
    if not pairs or any(not all(map(isfinite, row)) for _, row in pairs):
        raise ValueError("No complete comparison")
    by_id = defaultdict(list)
    for sid, row in pairs:
        by_id[sid].append(row)

    def means(function):
        return [fmean(function(*r) for r in visits) for visits in by_id.values()]

    measured = means(lambda y, b, p: y)
    simulated = means(lambda y, b, p: p)
    baseline = means(lambda y, b, p: abs(b - y))
    updated = means(lambda y, b, p: abs(p - y))
    return dict(
        n=len(by_id),
        count=len(pairs),
        observed=round(fmean(measured), 4),
        sd=round(stdev(measured), 4),
        predicted=round(fmean(simulated), 4),
        bias=round(fmean(simulated) - fmean(measured), 4),
        fixed=round(fmean(baseline), 4),
        mae=round(fmean(updated), 4),
        **paired(baseline, updated),
    )


def evaluate(rows, walking=False):
    forecast = predict([r[2] for r in rows])
    capped = sum(r["capped"] for r in forecast)
    all_visits = defaultdict(list)
    stages = defaultdict(lambda: defaultdict(list))
    for (sid, work, _, observed), model in zip(rows, forecast, strict=True):
        d = model["series"]

        def delta(k, d=d):
            y = (d[4][k] + 2 * d[5][k] + d[6][k]) / 4 if walking else d[-1][k]
            return y - d[0][k]

        for k in METRICS:
            if not isfinite(observed[k]):
                continue
            fixed = 0 if k == "tidal" else delta("breaths") * 0.5
            result = (sid, (observed[k], fixed, delta(k)))
            all_visits[k].append(result)
            stages[work][k].append(result)
    out = {k: summarize(all_visits[k]) for k in METRICS}
    out["capped"] = capped
    if not walking:
        out["stages"] = [
            {"watts": w, **{k: summarize(g[k]) for k in METRICS}} for w, g in sorted(stages.items())
        ]
    return out


def seoul(path):
    table = tables(path, SEOUL)[2]
    assert table[0][4] == "Oronasal" and table[1][0] == "VT (L)"
    assert table[6][0].startswith("Rf") and table[11][0].startswith("VE")
    speeds = [5, 7, 9, 10, 11]
    person = {"age": 24.1, "mass": 62.7, "height": 163.4}
    seq = [["walk" if i == 0 else "run", 2 * i, 2, v] for i, v in enumerate(speeds)]
    result = predict([{"person": person, "events": seq}])[0]
    if result["capped"]:
        raise ValueError("Recheck simulated capacity")
    cases = []
    for i, v in enumerate(speeds):
        stage = result["series"][2 * i + 2]
        row = {"speed": v}
        for key, j, factor in (("tidal", 1, 1000), ("breaths", 6, 1), ("ventilation", 11, 1)):
            cells = table[i + j]
            offset = 1 if i == 0 else 0
            assert float(cells[offset]) == v
            source, sd = values(cells[offset + 3])
            row[key] = [source * factor, sd * factor, round(stage[key], 4)]
        cases.append(row)
    return cases


def build(args):
    return {
        "imaging": imaging(args.mri),
        "hunt": hunt(args.hunt),
        "toronto": evaluate(toronto(args.toronto)),
        "knoxville": evaluate(knoxville(args.knoxville)),
        "walk": evaluate(walk(args.agh), walking=True),
        "seoul": seoul(args.seoul),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for source in ["mri", "hunt", "toronto", "knoxville", "agh", "seoul"]:
        parser.add_argument("--" + source, type=Path, required=True)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = build(args)
    js = (
        "// Derived group summaries, sources and protocols in tools/evidence/README.md.\n"
        "(globalThis.HWMStudio ||= {}).BreathData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    if args.check:
        if OUTPUT.read_text() != js:
            raise SystemExit("Breath data do not match")
    else:
        OUTPUT.write_text(js)
    print(data["imaging"])
    for label in ("toronto", "knoxville", "walk"):
        print(label, data[label]["capped"], "at capacity")
        for k in METRICS:
            print(label, k, data[label][k])
    for r in data["seoul"]:
        print(r)
