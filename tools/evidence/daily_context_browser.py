"""Replay raw accelerations in the offline JS model and compare to NumPy."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_context_assets as a
else:
    import daily_context_assets as a

c = a.c
NODE = r"""
'use strict';
for(const name of ['effort_data','effort_response','onset_data','daily_data','daily_model','daily_context_data','daily_context'])
    require(process.argv[1]+'/hwm_'+name+'.js');
const {DailyModel:M,DailyContext:G}=globalThis.HWMStudio;
const raw=require('node:fs').readFileSync(0);
let pos=0,frames=0,count=0,worst=0;
function next(){const x=raw.readDoubleLE(pos);pos+=8;return x;}
function compare(x){
 const err=Math.abs(x-next());
 if(!(Number.isFinite(err)&&x>=0&&x<=1))throw Error('Forecast');
 count++;worst=Math.max(worst,err);
}
while(pos<raw.length){
 const hz=next(),n=next();
 const samples=Array.from({length:n},()=>Array.from({length:6},next));
 const gate=G.stream();
 for(let i=0;i+3*hz<=n;i+=3*hz){
    const row={...M.read(samples,hz,i),end:i/hz+3};
    row.blends=gate(row);
    for(const key of G.methods){
       const {p,w}=G.read(row,key);
       for (const x of p)compare(x);
       for (const x of w)compare(x);
    }
    frames++;
 }
}
process.stdout.write(JSON.stringify({frames,count,worst}));
"""


def packets(runs):
    parts = []
    model = a.score.model()
    base = c.base()
    for run in runs:
        r = c.d.intervals(run)
        if r is None:
            continue
        p = c.component(base, r.features)
        rms = c.movement(r.features)
        paths, gates = c.mix(model, p, rms, np.arange(len(r)) == 0)
        forecasts = np.column_stack(
            [z for k in c.VARIANTS for z in (paths[k], gates[k])]
        )
        block = np.concatenate(
            [np.array([run.hz, len(run)]), run.signals.ravel(), forecasts.ravel()]
        )
        parts.append(block.astype("<f8").tobytes())
        if sum(map(len, parts)) > 16_000_000:
            yield b"".join(parts)
            parts = []
    if parts:
        yield b"".join(parts)


def verify(runs):
    count = frames = 0
    worst = 0.0
    for packet in packets(runs):
        run = subprocess.run(
            ["node", "-e", NODE, a.ASSET.parent],
            input=packet,
            capture_output=True,
            check=True,
            timeout=240,
        )
        result = json.loads(run.stdout)
        frames += result["frames"]
        count += result["count"]
        worst = max(worst, result["worst"])
    print(frames, count, worst, flush=True)
    if not frames or frames * 60 != count or not worst < 1e-8:
        raise ValueError("Inconsistent JavaScript forecasts")
    return frames


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("train", type=Path)
    cli.add_argument("external", type=Path)
    args = cli.parse_args()
    if a.ASSET.read_text(encoding="utf-8") != a.packed():
        raise ValueError("Stale context release")
    for path, source, n in (
        (args.train, c.data.TRAIN, 41406),
        (args.external, c.data.EXTERNAL, 14932),
    ):
        if verify(c.data.recordings(path, source)) != n:
            raise ValueError("Missing recordings")
