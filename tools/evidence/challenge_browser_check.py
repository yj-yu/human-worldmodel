"""Independently verify all external issues using the local in-browser refits."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

if __package__:
    from . import challenge_assets as assets
    from . import challenge_check as check
else:
    import challenge_assets as assets
    import challenge_check as check

VERIFY = r"""
require('./hwm_challenge_data.js');
require('./hwm_challenge.js');
const C=HWMStudio.Challenge;
const {results:ref,records:panel}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
let summaries=0,issues=0;
function close(a,b){
 if(!Number.isFinite(a+b)||Math.abs(a-b)>1e-6)throw new Error('Aggregate mismatch');
 summaries++;
}
function count(values,ref,j){
 const bias=values.reduce((s,x)=>s+x,0)/panel.length;
 const mae=values.reduce((s,x)=>s+Math.abs(x),0)/panel.length;
 close(mae,ref.mae[j]);close(bias,ref.bias[j]);
}
function forecast(model,cut,mask=C.masks()){
 issues+=panel.length;
 return panel.map(row=>C.rollout(model,C.prefix(row,mask,cut)));
}
for(const method of C.methods){
 const model=C.train(method);
 for(let cut=0;cut<4;cut++){
  const r=forecast(model,cut);
  const refRow=ref.by_issue[cut*30][method];
  for(let i=cut+1;i<5;i++)for(let j=0;j<model.dim;j++){
   const k=i-cut-1;
   count(r.map((x,n)=>x.path[i][j]-panel[n][i][j]),{mae:refRow.mae[k],bias:refRow.bias[k]},j);
   close(r.filter(x=>x.raw[i][j]<0).length,refRow.negative[k][j]);
   if(method!=='full')continue;
   const bands=r.map(x=>x.band[i][j]);
   close(bands.filter(([lo,hi],n)=>lo<=panel[n][i][j] && panel[n][i][j]<=hi).length,refRow.contained[k][j]);
   close(bands.reduce((s,[a,b])=>s+b-a,0)/bands.length,refRow.width[k][j]);
  }
 }
}
for(const [key,flags] of [['no_glucose',[false,true]],['no_insulin',[true,false]],['no_updates',[false,false]]]){
 const use=C.masks();use[2]=flags;
 const results=forecast(C.train(),2,use);
 if(results.some(x=>x.band!==null))throw new Error("Unexpected band");
 for(let j=0;j<2;j++){
  count(results.map((r,i)=>r.path[4][j]-panel[i][4][j]),ref.control_60_120[key],j);
 }
}
console.log(JSON.stringify({people:panel.length,summaries,issues}));
"""


def verify(folder):
    rows = check.read(folder / "SUGAR incretin metadata.xlsx")
    data = {
        "results": json.loads((assets.HERE / "challenge_results.json").read_bytes()),
        "records": [[r[i : i + 2] for i in range(0, 10, 2)] for r in rows],
    }
    out = subprocess.run(
        ["node", "-e", VERIFY],
        cwd=assets.DEST.parent,
        input=json.dumps(data, allow_nan=False),
        text=True,
        check=True,
        stdout=subprocess.PIPE,
        timeout=25,
    )
    return json.loads(out.stdout)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    print(verify(cli.parse_args().folder))
