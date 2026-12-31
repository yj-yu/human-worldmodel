"""Compare population and held-person forecasts and scores in JavaScript.

Raw inputs and predictions travel through a local pipe only. Return counts
and maximum differences for the two overlapping grids.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

if __package__:
    from . import rolling_effort_assets as a
else:
    import rolling_effort_assets as a

m = a.m

NODE = r"""
'use strict';
const vm=require('node:vm'),fs=require('node:fs');
const read=k=>fs.readFileSync(process.argv[1]+'/hwm_'+k+'.js','utf8');
const files=['effort_data','effort_response','rolling_data'].map(read);
const model=read('rolling_effort');
let count=0, values=0, scores=0, forecast=0, probability=0;
for (const {fit,batches} of JSON.parse(fs.readFileSync(0,'utf8'))){
  const ctx=vm.createContext({});
  for(const f of files)vm.runInContext(f,ctx);
  const S=ctx.HWMStudio;
  if(fit)Object.assign(S.RollingData.fit,fit);
  vm.runInContext(model,ctx);
  for(const {history,ratios,outputs,detectors} of batches){
    for(let i=0;i<history.length;i++){
      const input={emg:ratios[i].slice(0,8),motion:ratios[i].slice(8)};
      const y=S.RollingEffort.issue(history[i],input);
      if(Object.keys(y.paths).length!==7 || Object.keys(y.scores).length!==4)throw Error('methods');
      for(const [k,v] of Object.entries(outputs)){
        const path=y.paths[k].flat();
        if(path.length!==10||v[i].length!==10)throw Error('forecast size');
        for(let j=0;j<10;j++){
          const diff=Math.abs(path[j]-v[i][j]);
          if(!Number.isFinite(diff))throw Error('response');
          forecast=Math.max(forecast,diff);values++;
        }
      }
      for(const [k,v] of Object.entries(detectors)){
        const p=y.scores[k];
        if(!(p>=0&&p<=1))throw Error('probability');
        probability=Math.max(probability,Math.abs(v[i]-p));scores++;
      }
      count++;
    }
  }
}
process.stdout.write(JSON.stringify({count,values,scores,forecast,probability}));
"""


def batch(data, fit):
    outputs = m.issue(fit, data.history, data.current)
    detectors = m.detect(fit, data.current)
    return {
        "history": data.history.tolist(),
        "ratios": data.current.tolist(),
        "outputs": {
            k: m.m.bound(y).reshape(len(data), 10).tolist() for k, y in outputs.items()
        },
        "detectors": {k: m.sigmoid(score).tolist() for k, score in detectors.items()},
    }


def check(grids, models=None):
    a.s.base.save(a.ASSET, a.packed(), False)
    first = grids[0][0]
    deployed = json.loads(m.WEIGHTS.read_text())
    groups = [{"fit": None, "batches": [batch(data, deployed) for data, _ in grids]}]
    for held in range(10):
        fit = m.train(first, held) if models is None else models[held]
        groups.append(
            {
                "fit": fit,
                "batches": [
                    batch(data.select(data.person == held), fit) for data, _ in grids
                ],
            }
        )
    result = subprocess.run(
        ["node", "-e", NODE, a.ASSET.parent],
        input=json.dumps(groups, allow_nan=False).encode(),
        timeout=180,
        capture_output=True,
        check=False,
    )
    if result.returncode:
        raise ValueError("Browser evaluation failed")
    report = json.loads(result.stdout)
    expected = 2 * sum(len(data) for data, _ in grids)
    if (
        report["count"] != expected
        or report["values"] != 70 * expected
        or report["scores"] != 4 * expected
        or not (report["forecast"] <= 5e-9 and report["probability"] <= 1e-12)
    ):
        raise ValueError("Inference mismatch")
    print("JavaScript", report)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    check(m.d.collect(parser.parse_args().folder))
