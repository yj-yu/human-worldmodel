"""Check all held-person and deployment early forecasts in JavaScript."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import early_assets as assets
else:
    import early_assets as assets

m = assets.learn

NODE = r"""
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const text=key=>fs.readFileSync(path.join(process.argv[1],"hwm_"+key+".js"),"utf8");
const base={};for(const key of ["effort_data","effort_response","early_data"])vm.runInNewContext(text(key),base);
const js=text("early_response"),payload=JSON.parse(fs.readFileSync(0,"utf8"));
let count=0,values=0,difference=0;
for (const {fit,rows} of payload){
 const ctx={HWMStudio:{EffortResponse:base.HWMStudio.EffortResponse,EarlyData:fit?{fit}:base.HWMStudio.EarlyData}};
 vm.runInNewContext(js,ctx);
 const M=ctx.HWMStudio.EarlyResponse;
 for(const r of rows){
   const {issued:z}=M.forecast(r,r);
   const masked=M.forecast({...r,after:r.before},r).issued;
   if(Object.keys(z).length!==Object.keys(r.gold).length)throw Error("Method count");
   for(const [k,truth] of Object.entries(r.gold)){
     if(z[k].length!==2)throw Error("Time");
     truth.flat().forEach((v,i)=>{
       const value=z[k].flat()[i];
       if(!Number.isFinite(value))throw Error("Signal");
       if(k.startsWith("blind")&&masked[k].flat()[i]!==value)throw Error("Leaked command");
       values++;difference=Math.max(Math.abs(v-value),difference);
     });
   }
   count++;
 }
}
process.stdout.write(JSON.stringify({count,values,difference}));
"""


def batch(table, params, rows, template, packed=False):
    keep = {k: v for k, v in params.items() if k in template["weights"]}
    c = rows.cases
    predictions = m.predict(c.x, table[c.before], table[c.after], rows.channels, keep)

    def entry(i):
        return {
            "before": int(c.before[i]),
            "after": int(c.after[i]),
            "history": c.x[i].tolist(),
            **{k: rows.channels[k][i].tolist() for k in ["emg", "motion"]},
            "gold": {k: m.m.bound(predictions[k][i]).tolist() for k in keep},
        }

    if packed:
        fit = None
    else:
        fit = {
            **template,
            "actions": {str(k): table[k].tolist() for k in m.d.CODES},
            "weights": {k: np.array(w)[:, -10:].tolist() for k, w in keep.items()},
        }
    return {"fit": fit, "rows": [entry(i) for i in range(len(c))]}


def check(data, main, steady):
    template = m.export(data, main)
    if template != assets.packed()["fit"]:
        raise ValueError("Stale model")
    packet = []
    for person in [None, *range(len(data.references))]:
        table, params = m.train(data, main, person)
        for records in (main, steady):
            pick = (
                records
                if person is None
                else records.select(records.cases.who == person)
            )
            packet.append(batch(table, params, pick, template, person is None))
        if person is None:
            continue
        mask = main.cases.who == person
        for task in np.unique(main.cases.task[mask]):
            table, params = m.train(data, main, person, task)
            rows = main.select(mask & (main.cases.task == task))
            packet.append(batch(table, params, rows, template))
    result = subprocess.run(
        ["node", "-e", NODE, assets.ASSET.parent],
        input=json.dumps(packet, allow_nan=False).encode(),
        capture_output=True,
        timeout=90,
        check=False,
    )
    if result.returncode:
        raise ValueError("Browser replay error")
    audit = json.loads(result.stdout)
    n = 3 * len(main.cases) + 2 * len(steady.cases)
    if audit["count"] != n or audit["values"] != n * 100 or audit["difference"] > 1e-8:
        raise ValueError("JS forecast mismatch")
    print("Matched sensor forecasts", audit)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    check(*m.e.collect(parser.parse_args().cache)[:3])
