"""Replay every paired forecast privately with the browser's scalar updates.

All row-level inputs and outputs travel only through pipes to a local Node
process. No records are written. Report counts and maximum differences.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import prior as p
    from . import prior_assets as assets
    from . import prior_update as update
else:
    import prior as p
    import prior_assets as assets
    import prior_update as update

RUN = r"""
require('./hwm_prior_data');
require('./hwm_prior');
const M=HWMStudio.Prior;
const records=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const rows=records.map(({iv,oral,fit})=>{
 const output={summary:M.ivState(iv)};
 for(const method of M.methods){
    for(let cut=0;cut<4;cut++){
      const prefix=M.prefix(oral,cut);
      const f=M.rollout(iv,prefix,method,fit);
      const after=f.path.slice(cut+1);
      const widths=f.band.slice(cut+1).map(r=>(r[0][1]-r[0][0])/2);
      output[method+cut]=[after,widths];
      const sum=f.trace.reduce((s,e)=>s+e.change,f.fasting);
      if(!(Math.abs(sum-f.path[4][0])<1e-8))throw Error('Innovation sum');
    }
 }
 for(const method of ['fasting','prior','iv_insulin','oral']){
   for(const key of ['glucose','insulin']){
      const prefix=M.prefix(oral,1,[[],[key==='glucose',key==='insulin']]);
      const f=M.rollout(iv,prefix,method,fit);
      output[method+key]=f.path.slice(2).map(pair=>pair[0]);
   }
 }
 return output;
});
process.stdout.write(JSON.stringify(rows));
"""


def verify(visits):
    if assets.DEST.read_text() != assets.render():
        raise ValueError("Rebuild the group asset")
    n = len(visits)
    z = visits.features()
    records = []
    for i in range(n):
        others = np.delete(z, i, axis=0)
        records.append(
            {
                "iv": visits.iv[i].tolist(),
                "oral": visits.oral[i].tolist(),
                "fit": {
                    "mean": others.mean(0).tolist(),
                    "cov": np.cov(others, rowvar=False, bias=True).tolist(),
                    "ridge": p.LAMBDA,
                },
            }
        )
    completed = subprocess.run(
        ["node", "-e", RUN],
        input=json.dumps(records, allow_nan=False),
        text=True,
        stdout=subprocess.PIPE,
        check=True,
        cwd=assets.DEST.parent,
        timeout=35,
    )
    rows = json.loads(completed.stdout)
    maximum = 0.0
    points = 0

    def compare(key, ref, part=None):
        nonlocal maximum, points
        got = np.array([r[key] if part is None else r[key][part] for r in rows])
        if (
            got.shape != ref.shape
            or not np.isfinite(got).all()
            or not np.isfinite(ref).all()
        ):
            raise ValueError("Unexpected browser result " + key)
        maximum = max(maximum, float(np.abs(got - ref).max()))
        points += ref.size
        if maximum > 1e-7:
            raise ValueError("Difference beyond tolerance in " + key)

    compare("summary", p.iv_state(visits.iv))
    for method in p.LEVELS:
        for cut in range(4):
            point, radius = p.forward(z, method, cut)
            compare(method + str(cut), point, 0)
            compare(method + str(cut), radius, 1)
    model = update.model(z, np.ones(n))
    for method in update.HISTORY:
        for extra in ("glucose", "insulin"):
            compare(method + extra, update.predict(z, model, method, extra))
    return {
        "participants": n,
        "issues": n * (4 * len(p.LEVELS) + 2 * len(update.HISTORY)),
        "values": int(points),
        "max_abs": maximum,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    print(verify(p.load(cli.parse_args().folder)))
