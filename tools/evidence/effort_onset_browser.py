"""Verify all immediate and delayed probabilities locally in JavaScript."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

if __package__:
    from . import effort_onset_assets as a
else:
    import effort_onset_assets as a

m = a.m
NODE = r"""
'use strict';
const vm=require('node:vm'),fs=require('node:fs');
const file=k=>fs.readFileSync(process.argv[1]+'/hwm_'+k+'.js','utf8');
const modules=['effort_data','effort_response','onset_data'].map(file);
const code=file('effort_onset');
let count=0,values=0,worst=0;
for(const {fit,batches} of JSON.parse(fs.readFileSync(0,'utf8'))){
 const context=vm.createContext({});
 for (const src of modules)vm.runInContext(src,context);
 const S=context.HWMStudio;
 if(fit)Object.assign(S.OnsetData.fit,fit);
 vm.runInContext(code,context);
 for(const {series,output} of batches){
    for(let i=0;i<series.length;i++){
       for(const [mode,n] of [['now',9],['later',12]]){
          const row=series[i].slice(0,n);
          const result=S.EffortOnset.issue(row,mode);
          for(const name of ['both','network','waist','emg','motion']){
             const diff=Math.abs(result[name]-output[mode+'_'+name][i]);
             if(!Number.isFinite(diff)||!(result[name]>=0&&result[name]<=1))throw Error('invalid');
             worst=Math.max(worst,diff);
             values++;
          }
       }
       count++;
    }
 }
}
process.stdout.write(JSON.stringify({count,values,worst}));
"""


def batch(data, fit):
    outputs = a.s.predict(fit, data.ratios, data.series)
    return {
        "series": data.series.tolist(),
        "output": {
            k: m.old.sigmoid(z).tolist()
            for k, z in outputs.items()
            if k not in ("reference", "original")
        },
    }


def check(grids, models=None):
    a.s.base.save(a.ASSET, a.packed(), False)
    deployed = json.loads(m.PATH.read_bytes())
    groups = [{"fit": None, "batches": [batch(x, deployed) for x, _ in grids]}]
    for j in range(10):
        fit = m.train(grids[0][0], j) if models is None else models[str(j)]
        groups.append(
            {
                "fit": fit,
                "batches": [batch(x.select(x.person == j), fit) for x, _ in grids],
            }
        )
    proc = subprocess.run(
        ["node", "-e", NODE, a.ASSET.parent],
        input=json.dumps(groups, allow_nan=False).encode(),
        timeout=240,
        capture_output=True,
        check=False,
    )
    if proc.returncode:
        raise ValueError("JavaScript replay failed")
    result = json.loads(proc.stdout)
    expected = 2 * sum(len(x) for x, _ in grids)
    if (
        result["count"] != expected
        or result["values"] != 10 * expected
        or not result["worst"] < 1e-11
    ):
        raise ValueError("Unexpected JavaScript probabilities")
    print("JavaScript", result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(m.d.collect(parser.parse_args().folder))
