"""Audit every held-out sensor path and compare active and archived gut states.

Input files stay outside the repository. Only counts and numerical
discrepancies leave the memory of these processes.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from dataclasses import asdict
from pathlib import Path

import numpy as np

if __package__:
    from . import portion_assets as assets
else:
    import portion_assets as assets

score = assets.score
p = score.p
m = p.m
SCRIPT = """
const fs=require("node:fs");
require(process.argv[1]);
const historical=globalThis.HWMStudio.Dynamics;
for(const name of ["dynamics","intake_data","intake_model","portion_data","portion"])require("./hwm_"+name+".js");
const {Dynamics:D,Portion:P}=globalThis.HWMStudio;
const {rows,weights}=JSON.parse(fs.readFileSync(0,"utf8"));
const result=rows.map(([h,t,x,fold])=>{
 const y=P.estimate(h,t,x,weights[fold]);
 const prediction=y.filter(r=>r.t&&r.t%5===0).map(r=>[r.running,r.delay]);
 if(x.length!==1)return [prediction,null];
 const [{at,minutes,grams:[amount,fat,protein]}]=x;
 const evt={kind:"meal",amount,fat,protein,at,duration:minutes};
 const get=(solver,event)=>{
  const [r]=solver.digestion([event],120);
  return ["solid","liquid","intestine"].map(k=>Array.from(r[k].slice(1)));
 };
 const original=get(D,evt);
 const sample=Math.max(1,Math.floor(minutes/2));
 const clipped=get(D,D.serve(D.makeEvent("meal",at,evt),sample));
 for(let j=0;j<3;j++)for(let i=0;i<at+sample;i++){
  if(clipped[j][i]!==original[j][i])throw Error("Prefix mismatch");
 }
 const state=[original,get(historical,evt),get(D,{...evt,fat:0,protein:0})];
 return [prediction,state];
});
process.stdout.write(JSON.stringify(result));
"""


def independent_readout(episodes, x, drop=None):
    """Explicit weighted design plus a ridge block, without normal equations."""
    ok = np.stack([np.isfinite(e.target) for e in episodes])
    ids = np.array([e.person for e in episodes])
    keep = ids != drop if drop is not None else np.ones(len(ids), bool)
    ok[~keep] = False
    _, indices, sizes = np.unique(ids[keep], return_inverse=True, return_counts=True)
    mass = np.zeros(len(ids))
    mass[keep] = 1 / (sizes[indices] * len(sizes) * ok[keep].sum(1))
    y = np.array([(e.target - e.history[-1]) / 25 for e in episodes])[ok]
    weights = np.sqrt(mass[np.nonzero(ok)[0]])
    design = np.vstack((x[ok] * weights[:, None], np.eye(m.N) * np.sqrt(m.PENALTY)))
    target = np.r_[y * weights, np.zeros(m.N)]
    return np.linalg.lstsq(design, target, rcond=None)[0]


def compare(episodes, train, coeff, external, reported=False):
    x = p.design(episodes, reported=reported)
    test = score.evaluate(episodes, x, train, external)
    expected = np.stack([test.pred[k] for k in ("running", "delay")], axis=2)
    food = [p.inputs(e, reported=reported) for e in episodes]
    rows = [
        [
            [float(v) if np.isfinite(v) else None for v in e.history],
            e.minute,
            [asdict(a) for a in actions],
            -1 if external else int(e.person),
        ]
        for e, actions in zip(episodes, food, strict=True)
    ]
    data = json.dumps(
        {"rows": rows, "weights": {} if external else coeff}, allow_nan=False
    )
    child = subprocess.run(
        ["node", "-e", SCRIPT, str(p.data.HERE / "frozen/hwm_dynamics.js")],
        cwd=assets.ASSETS,
        input=data,
        text=True,
        capture_output=True,
        timeout=180,
        check=True,
    )
    out = json.loads(child.stdout)
    estimated = np.array([row[0] for row in out])
    np.testing.assert_allclose(estimated, expected, rtol=0, atol=1e-9)
    peak = np.max(abs(estimated - expected))
    where = [i for i, row in enumerate(out) if row[1] is not None]
    state_gap = 0.0
    count = 0
    if where:
        states = np.array([out[i][1] for i in where])
        sim = np.stack(
            [
                p.paths([food[i] for i in where], kind, every=1)[:, :, ::3].transpose(
                    0, 2, 1
                )
                * 50
                for kind in p.KINETIC
            ],
            axis=1,
        )
        np.testing.assert_allclose(states, sim, rtol=0, atol=1e-9)
        state_gap = np.max(abs(states - sim))
        count = states.size
    return expected.size, float(peak), count, float(state_gap), len(where)


def run(brno, duke):
    if assets.DEST.read_text(encoding="utf-8") != assets.render():
        raise ValueError("Unexpected browser asset")
    source = p.data.load(brno, "brno")
    x = p.design(source.single)
    train = p.training(source.single, x)
    frozen = score.freeze(train)
    folds = {}
    largest = 0.0
    for person in [None, *train["running"].ids]:
        fold = {}
        for kind in p.MODELS:
            weights = independent_readout(source.single, x[kind], person)
            expected = frozen[kind] if person is None else train[kind].held_out(person)
            np.testing.assert_allclose(weights, expected, rtol=0, atol=2e-11)
            largest = max(largest, np.max(abs(weights - expected)))
            if kind in ("running", "delay"):
                fold[kind] = weights.tolist()
        if person is not None:
            folds[int(person)] = fold
    print("Independent fit discrepancy", largest, flush=True)
    totals = []
    for site in ("brno", "duke"):
        site_data = source if site == "brno" else p.data.load(duke, "duke")
        sets = [("single", site_data.single), ("sequence", site_data.sequence)]
        if site == "duke":
            quiet = [e for e in site_data.durations if e.quiet]
            sets.extend([("nominal", quiet), ("reported", quiet)])
        for name, episodes in sets:
            row = compare(episodes, train, folds, site == "duke", name == "reported")
            totals.append(row)
            print(site, name, *row, flush=True)
    print("Forecasts, max mg/dL difference, states, max gram difference, stops")
    print(
        *[
            reduce(row[k] for row in totals)
            for k, reduce in enumerate((sum, max, sum, max, sum))
        ]
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    run(args.brno, args.duke)
