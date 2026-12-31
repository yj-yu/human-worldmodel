"""Use pipes to compare every frozen browser forecast to the NumPy refit."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import joint_power_export as assets
else:
    import joint_power_export as assets

d = assets.d
m = assets.jp.m
rt = assets.rt
NODE = r"""
const fs=require("node:fs"),path=require("node:path");
for(const tag of ["joint_power_data","joint_power"])
  require(path.join(process.argv[1],"hwm_"+tag+".js"));
const P=globalThis.HWMStudio.JointPower,rows=JSON.parse(fs.readFileSync(0,"utf8"));
const out={};
function test(a,b,key){
 if(Array.isArray(b)){
    if(!Array.isArray(a)||a.length!==b.length) throw Error("shape");
    b.forEach((v,i)=>test(a[i],v,key));
 }else{
    if(!Number.isFinite(a)||!Number.isFinite(b))throw Error("number");
    const series=out[key]??={n:0,error:0};
    series.n++;
    series.error=Math.max(series.error,Math.abs(a-b));
 }
}
for(const [s,degrees,trial,kind,expected] of rows){
 const fit=trial?P.trial(trial,s):null;
 const j=P.solve(s,degrees,fit,kind);
 const curves=j.over&&degrees>0?j.power.map(row=>row.map((_,i)=>row[(i+64)%100])):j.power;
 test(curves,expected[0],"power");
 test(j.seconds,expected[1],"duration");
 if(expected.length===3)test(j.work.map(w=>[w.positive,w.negative]),expected[2],"work");
}
console.log(JSON.stringify({profiles:rows.length,...out}));
"""


def profiles(development, external):
    source = m.endpoints(development)
    fit = m.fit(source)
    rows = []

    def add(speed, grade, trial, key, p, t):
        expect = [p.tolist(), float(t)]
        if trial is None or trial.shape[1] == 150:
            expect.append(m.integral(p, np.array(t)).tolist())
        rows.append(
            [speed, grade, None if trial is None else trial.tolist(), key, expect]
        )

    # Full ten-person refit in the UI. Only the research comparison
    # evaluates the separate leave-one-person-out predictions.
    for k, speed in enumerate(d.SPEED.values()):
        for j, deg in enumerate(d.ANGLE.values()):
            add(
                speed,
                deg,
                None,
                "group",
                development.power[:, k, j].mean(0),
                development.duration[:, k, j].mean(),
            )
    for trial in source.power[:, :, 1]:
        pred = fit.predict(trial)
        for k, speed in enumerate(d.SPEED.values()):
            for j, deg in enumerate([-5, 5]):
                for key, name in [
                    ("group", "midpoint"),
                    ("full", "transfer"),
                    ("learned", "learned"),
                ]:
                    add(speed, deg, trial[k], key, pred[name][k, j], fit.duration[k, j])

    frozen = rt.d.train(development)
    for trial in external.power[:, 0]:
        pred = rt.m.direct(trial, frozen)
        for j, deg in enumerate([-10, 10]):
            for key, name in [
                ("group", "group"),
                ("full", "full"),
                ("learned", "frozen"),
            ]:
                add(
                    1,
                    deg,
                    trial,
                    key,
                    pred[name][1, j],
                    development.duration[:, 1, 4 * j].mean(),
                )
    return rows


def verify(rows):
    process = subprocess.run(
        ["node", "-e", NODE, str(assets.ASSET.parent)],
        input=json.dumps(rows, allow_nan=False),
        text=True,
        capture_output=True,
        check=False,
        timeout=100,
    )
    if process.returncode:
        raise ValueError("Browser numerical comparison failed")
    outcome = json.loads(process.stdout)
    if outcome["profiles"] != 309 or outcome["power"]["n"] != 121950:
        raise ValueError("Missing browser profiles")
    for key, limit in [("power", 1.6e-6), ("duration", 6e-7), ("work", 2e-6)]:
        if outcome[key]["error"] > limit:
            raise ValueError("Browser rounding tolerance exceeded")
    return outcome


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    cli.add_argument("directory", type=Path)
    args = cli.parse_args()
    print(verify(profiles(d.load(args.archive)[0], rt.d.load(args.directory)[0])))
