"""Check all original 3-second and 15-second windows in the offline JS model.

The pipe transports only samples and outputs. No participant identifier,
label, archive or timestamp is exposed to the prediction module.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import daily_motion_assets as assets
else:
    import daily_motion_assets as assets

a = assets.a
b = assets.b
data = assets.data
NODE = r"""
'use strict';
const fs=require('node:fs');
for(const name of ['effort_data','effort_response','onset_data','daily_data','daily_model'])
  require(process.argv[1]+'/hwm_'+name+'.js');
const M=globalThis.HWMStudio.DailyModel,raw=fs.readFileSync(0);
let pos=0,frames=0,windows=0,count=0;
const worst={feature:0,forecast:0,rms:0,alert:0};
function next(){
 const v=raw.readDoubleLE(pos);pos+=8;return v;
}
function compare(x,kind){
 const ref=next(),err=Math.abs(x-ref);
 if(!Number.isFinite(err))throw Error('Invalid '+kind);
 if(['forecast','alert'].includes(kind)){
    if(x<0||x>1)throw Error('Range');
    count++;
 }
 worst[kind]=Math.max(err,worst[kind]);
}
while(pos<raw.length){
 const hz=next(),n=next();
 const x=Array.from({length:n},()=>[next(),next(),next(),next(),next(),next()]);
 for(let k=0;k+3*hz<=n;k+=3*hz){
    const z=M.features(x,hz,k);
    for(const v of z)compare(v,'feature');
    const p=M.predict(z,true);
    for(const name of ['back_raw','back','pair_raw','pair','future_raw','future','transition']){
        for(const q of p[name])compare(q,'forecast');
    }
    frames++;
 }
 if(n<hz*60)continue;
 const bins=[];
 for(let k=0;k+5*hz<=n;k+=5*hz){
    const row=M.bin(x,hz,k);
    for(const v of row.flat())compare(v,'rms');
    bins.push(row);
 }
 for(const shift of [0,1]){
    for(let j=shift;j+12<=bins.length;j+=3){
       for(const [mode,size] of [['now',9],['later',12]]){
          const r=M.detect(bins.slice(j,j+size),mode);
          for(const name of ['frozen','offset','back','pair','network'])compare(r[name],'alert');
       }
       windows++;
    }
 }
}
process.stdout.write(JSON.stringify({worst,frames,windows,count}));
"""


def packets(runs):
    posture = json.loads(a.PATH.read_bytes())
    detector = json.loads(b.PATH.read_bytes())
    parts = []
    for run in runs:
        sample = a.d.intervals(run)
        if sample is None:
            continue
        values = a.predict(posture, sample.features)
        block = [np.array([run.hz, len(run)]), run.signals]
        block.append(
            np.column_stack(
                (
                    sample.features,
                    *(
                        values[k]
                        for k in (
                            *assets.posture.NOW,
                            "future_raw",
                            "future",
                            "transition",
                        )
                    ),
                )
            )
        )
        if len(run) >= run.hz * 60:
            block.append(b.d.summarize(run.signals, run.hz))
            for _, row in b.d.windows(run):
                y = b.predict(detector, row.bins)
                block.append(np.column_stack([b.sigmoid(y[v]) for v in b.KEYS[1:]]))
        parts.extend(v.astype("<f8", copy=False).tobytes() for v in block)
        if sum(map(len, parts)) > 32 * 1024**2:
            yield b"".join(parts)
            parts.clear()
    if parts:
        yield b"".join(parts)


def verify(runs):
    frames = windows = count = 0
    errors = {}
    for batch in packets(runs):
        proc = subprocess.run(
            ["node", "-e", NODE, assets.ASSET.parent],
            input=batch,
            capture_output=True,
            timeout=180,
            check=False,
        )
        if proc.returncode != 0:
            raise ValueError("Offline model verification failed")
        result = json.loads(proc.stdout)
        frames += result["frames"]
        windows += result["windows"]
        count += result["count"]
        for key, v in result["worst"].items():
            errors[key] = max(errors.get(key, 0.0), v)
    print(frames, windows, count, errors, flush=True)
    if (
        not frames
        or not windows
        or count != frames * 63 + windows * 10
        or not max(errors.values()) < 1e-8
    ):
        raise ValueError("Inconsistent JavaScript scores")
    return frames, windows, count


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("train", type=Path)
    p.add_argument("external", type=Path)
    args = p.parse_args()
    if assets.packed() != assets.ASSET.read_text(encoding="utf-8"):
        raise ValueError("Wrong JS release")
    for path, source, expected in (
        (args.train, data.TRAIN, (41406, 13641)),
        (args.external, data.EXTERNAL, (14932, 4610)),
    ):
        print("UCI", source, flush=True)
        if verify(data.recordings(path, source))[:2] != expected:
            raise ValueError("Unexpected raw sample count")


if __name__ == "__main__":
    main()
