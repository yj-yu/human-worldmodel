"""Compare every evaluated path with Node using in-memory pipes."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from dataclasses import asdict
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_assets as assets
    from . import intake_update as u
else:
    import intake_assets as assets
    import intake_update as u

d = u.d
m = u.m
SCRIPT = """
const fs=require('node:fs');
globalThis.HWMStudio={};
require('./hwm_intake_data.js');
require('./hwm_intake_model.js');
const M=HWMStudio.IntakeModel;
const out=JSON.parse(fs.readFileSync(0,'utf8')).map(([history,time,items,mode,duration,options,revision])=>{
 const source=mode.startsWith('reported')?items.map(a=>({...a,minutes:duration})):items;
 const compare=mode==='reported'?'timed':mode==='reported_midpoint'?'midpoint':mode;
 const a=M.alternatives(source,compare);
 const path=M.run(history,time,a,options);
 const row=path.slice(1).map(r=>r.value);
 if(revision){
   const [u,y]=revision;
   const s=items.find(a=>a.at>=5).at;
   const prefix=M.run(history,time,M.alternatives(items,'first'),options);
   const logged=M.run(history,time,items.filter(a=>a.at<=s),options);
   for(const r of M.revision(prefix,logged,u,y)){
      if(r.t>u&&r.t<=u+30)row.push(r.revised_first,r.revised_logged);
   }
 }
 return row;
});
process.stdout.write(JSON.stringify(out));
"""


def compare(e, inputs, reference, modes, external, w):
    h = [float(x) if np.isfinite(x) else None for x in e.history]
    spec = {} if external else {"w": w.tolist()}
    items = [asdict(a) for a in e.items]
    for mode in modes:
        y = e.history[-1] + 25 * e.design(mode) @ w
        extra = None
        if mode == "timed" and u.subset(e) == "use":
            k = int(e.second // 5)
            g = e.target[k - 1]
            extra = [5 * k, float(g)]
            f = e.history[-1] + 25 * e.design("first") @ w
            c = (g - f[k - 1]) * np.exp(-np.arange(1, 7) / 6)
            y = np.r_[y, np.c_[f[k : k + 6] + c, y[k : k + 6] + c].ravel()]
        inputs.append([h, e.minute, items, mode, e.reported, spec, extra])
        reference.append(y)


def replay(brno, duke):
    if assets.DEST.read_text(encoding="utf-8") != assets.render():
        raise ValueError("Check the published coefficients")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node is required")
    train = d.load(brno, "brno")
    t = u.base.fit.training(train.single)
    full = u.base.checked_readout(t)
    held = {p: t.held_out(p) for p in t.ids}
    q = 0
    largest = 0.0
    for site, group in (("brno", train), ("duke", d.load(duke, "duke"))):
        inputs = []
        reference = []
        external = site == "duke"
        for episodes, modes in [
            (group.single, ("timed", "none")),
            (group.sequence, m.MODES),
            (group.durations, m.SPEED),
        ]:
            for e in episodes:
                compare(
                    e,
                    inputs,
                    reference,
                    modes,
                    external,
                    full if external else held[e.person],
                )
        cmd = subprocess.run(
            [node, "-e", SCRIPT],
            cwd=assets.ASSETS,
            input=json.dumps(inputs, allow_nan=False),
            capture_output=True,
            text=True,
            timeout=180,
            check=False,
        )
        if cmd.returncode:
            raise ValueError("JavaScript forecast failed")
        y = np.concatenate(reference)
        values = np.concatenate(json.loads(cmd.stdout))
        np.testing.assert_allclose(y, values, rtol=0, atol=1e-9)
        q += len(y)
        largest = max(largest, np.abs(y - values).max())
        print(site, len(reference), "paths", len(y), "outputs", flush=True)
    print("aggregate outputs", q, "max absolute difference", largest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    replay(args.brno, args.duke)
