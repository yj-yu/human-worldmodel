"""Check the full regional heat replay with Node.js and separate clock alignment.

Run as a module with the original files. No pythermalcomfort needed.
No individual measurements are written out or passed to the simulator.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

import numpy as np
import openpyxl

from tools.evidence.regional_heat import BOOKS, FAN, ROOM, SHA256

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"

NODE = """
globalThis.HWMStudio={};
require('./hwm_thermal_network.js');
const simulate = ({person,weather,mode})=>{
  const m=HWMStudio.ThermalNetwork.create(person), par=58.15/m.bmr;
  const clo=Array(17).fill(.6);
  if(mode==='collar')clo[1]=0;
  return weather.map(([tdb,tr,rh,speed])=>{
    const v=Array(17).fill(mode==='uniform'?speed:.1);
    v[1]=speed;
    const s=m.step({tdb,tr,rh,v,clo,par,posture:'sitting'}).skin;
    return [s[2],.5*(s[5]+s[8]),.5*(s[6]+s[9]),s[1]];
  });
};
const tests=JSON.parse(require('fs').readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(tests.map(simulate)));
"""


def read(root, key, i):
    filename = root / key / (BOOKS[i] + ".xlsx")
    if hashlib.sha256(filename.read_bytes()).hexdigest() != SHA256[key][i]:
        raise ValueError("Unexpected workbook")
    book = openpyxl.load_workbook(filename, read_only=True, data_only=True)
    try:
        return list(book.active.values)[1:]
    finally:
        book.close()


def windows(z):
    return np.stack(
        [np.mean(z[:, i - 5 : i], axis=1) for i in range(30, z.shape[1] + 1, 5)], axis=1
    )


def diff(x):
    return x - x[:, 0:1]


def compare(root, key, report, profiles):
    fan = key == FAN
    subjects, env, plan, measurements = [read(root, key, i) for i in range(4)]
    people = {
        k: {
            "age": age,
            "sex": "female" if sex.startswith("F") else "male",
            "height": h if fan else h * 0.01,
            "weight": w,
        }
        for k, age, sex, h, w, *_ in subjects
    }
    modes = ("uniform", "local", "collar") if fan else ("uniform",)
    air = defaultdict(dict)
    skin = defaultdict(lambda: defaultdict(list))
    for k, t, *v in env:
        air[k][t] = [v[j] for j in (0, 5, 6, 7)]
    for k, t, c, n, a, f, *_ in measurements:
        skin[k][t].append([c, a, f, n] if fan else [c, a, f])
    jobs, observed, labels = [], [], []
    for k, clo, met, label, *_ in plan:
        assert clo == 0.6 and met == 1
        t0 = min(skin[k])
        # Inputs at t - 1 drive the endpoint at t.
        times = [t0 + timedelta(minutes=m) for m in range(1, 131 if fan else 181)]
        weather = [air[k][t - timedelta(minutes=1)] for t in times]
        observed.append([np.mean(skin[k][t], axis=0) for t in times])
        labels.append("fan" if fan else label)
        for mode in modes:
            jobs.append({"person": people[k], "weather": weather, "mode": mode})
    result = subprocess.run(
        ["node", "-e", NODE],
        cwd=ASSETS,
        text=True,
        input=json.dumps(jobs, allow_nan=False),
        stdout=subprocess.PIPE,
        check=True,
    )
    trace = np.array(json.loads(result.stdout))
    actual = windows(np.array(observed))
    mean = diff(actual)
    worst = 0.0
    for j, mode in enumerate(modes):
        model = windows(trace[j :: len(modes), :, : actual.shape[2]])
        pred = diff(model)
        mae = np.abs(mean[:, 1:] - pred[:, 1:]).mean(axis=(0, 1))
        if not fan:
            expected = report["room"]["changes"]["jos"]["site_mae"]
            np.testing.assert_allclose(
                np.abs(actual[:, 1:] - model[:, 1:]).mean(),
                report["room"]["absolute_mae"],
                rtol=0,
                atol=5.1e-7,
            )
        elif mode == "collar":
            expected = report["exploratory_neck"]["open"]["site_mae"]
            mae = mae[3:]
        else:
            expected = (
                report["fan"]["changes"][mode]["site_mae"]
                + report["fan"]["neck"][mode]["site_mae"]
            )
        np.testing.assert_allclose(mae, expected, rtol=0, atol=5.1e-7)
        for label in set(labels):
            mask = np.asarray(labels) == label
            p = profiles[label]
            assert mask.sum() == p["n"]
            for name, x in (("observed", mean), ("jos" if j == 0 else mode, pred)):
                curve = x[mask].mean(axis=0)
                if name == "collar":
                    curve = curve[:, 3]
                worst = max(worst, float(np.abs(curve - p[name]).max()))
    assert worst < 0.00005001
    print(
        key,
        len(jobs),
        "replays",
        trace.shape[0] * trace.shape[1],
        "steps. All site errors and curves within publication precision.",
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    root = parser.parse_args().root
    report = json.loads((HERE / "regional_heat.json").read_text())
    js = (ASSETS / "hwm_regional_heat_data.js").read_text()
    profiles = json.loads(js.split("RegionalHeatData=")[1].strip().rstrip(";"))
    for key in ROOM, FAN:
        compare(root, key, report, profiles)


if __name__ == "__main__":
    main()
