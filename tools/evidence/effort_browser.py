"""Replay every roll-out with JavaScript. Only maximum errors leave the pipe."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_assets as assets
else:
    import effort_assets as assets

s = assets.score
m = s.m
d = m.d

NODE = r"""
'use strict';
const fs=require('node:fs'),vm=require('node:vm');
const js=fs.readFileSync(process.argv[1],'utf8');
const payload=JSON.parse(fs.readFileSync(0,'utf8'));
let worst=0,checked=0,count=0;
function same(a,b){
 if (Array.isArray(b)) {
   if(!Array.isArray(a)||a.length!==b.length) throw Error('array shape');
   b.forEach((v,i)=>same(a[i],v));
 } else if (typeof b==='object') {
   if(Object.keys(a).length!==Object.keys(b).length) throw Error('keys');
   for(const k of Object.keys(b))same(a[k],b[k]);
 } else {
   if(!Number.isFinite(a)||!Number.isFinite(b)) throw Error('numeric result');
   worst=Math.max(worst,Math.abs(a-b));checked++;
 }
}
for(const {fit,rows} of payload) {
 const ctx={HWMStudio:{EffortData:{fit}}};
 if(!fit)vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8'),ctx);
 vm.runInNewContext(js,ctx);
 const M=ctx.HWMStudio.EffortResponse;
 for (const {x,a,b,y,first,updated} of rows) {
   const state=M.issue(x,a,b);
   same(state.first,first);
   const late=M.advance(state,y.slice(0,2));
   const limited=M.advance(state,[y[0][4],y[1][4]]);
   const answer=M.reveal(late,y.slice(2));
   same(late.revised,updated);
   same(limited.revised.pulse,updated.pulse);
   same(answer.outcome,y);
   if(state.outcome||late.outcome||answer.first!==state.first||answer.revised!==late.revised)throw Error('timing');
   count++;
 }
}
process.stdout.write(JSON.stringify({count,checked,worst}));
"""


def batch(t, params, rows, deployed=False):
    if not len(rows):
        raise ValueError("Empty replay")
    a = t[rows.before]
    b = t[rows.after]
    first = m.issue(params, rows.x, a, b)
    revised = m.revise(params, rows.x, a, b, rows.y[:, :2])

    def values(items, i):
        return {k: m.bound(x[i]).tolist() for k, x in items.items()}

    return {
        "fit": None if deployed else m.model(t, params),
        "rows": [
            {
                "a": int(rows.before[i]),
                "b": int(rows.after[i]),
                "x": x.tolist(),
                "y": y.tolist(),
                "first": values(first, i),
                "updated": values(revised, i),
            }
            for i, (x, y) in enumerate(zip(rows.x, rows.y, strict=True))
        ],
    }


def check(data, transfer=True):
    t, params = m.train(data)
    if m.encode(m.model(t, params)) != m.DEPLOY.read_text():
        raise ValueError("Changed weights")
    rows = []
    for task in (data.switches, data.controls):
        rows.append(batch(t, params, task, True))
    for p in range(10):
        t, params = m.train(data, held=p)
        for task in (data.switches, data.controls):
            held = task.select(task.who == p)
            rows.append(batch(t, params, held))
        if transfer:
            r = data.switches
            for kind in np.unique(r.task[r.who == p]):
                chosen = r.select((r.who == p) & (r.task == kind))
                rows.append(batch(*m.train(data, held=p, omit=kind), chosen))
    result = subprocess.run(
        [
            "node",
            "-e",
            NODE,
            assets.ASSET.with_name("hwm_effort_response.js"),
            assets.ASSET,
        ],
        input=json.dumps(rows, allow_nan=False).encode(),
        capture_output=True,
        timeout=90,
        check=False,
    )
    if result.returncode:
        raise ValueError("JavaScript comparison failed")
    outcome = json.loads(result.stdout)
    expected = 2 * (len(data.switches) + len(data.controls)) + int(transfer) * len(
        data.switches
    )
    if outcome["count"] != expected or outcome["worst"] > 5e-9:
        raise ValueError("Forecast discrepancy")
    print("JavaScript", outcome)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(d.collect(parser.parse_args().folder))
