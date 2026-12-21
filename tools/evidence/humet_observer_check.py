"""Independently recompute meal scores with the browser's local model.

Read the combined block only, by column address. The main analysis instead
joins the sections above it by two-part keys. Never print person records.
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
from pathlib import Path

import xlrd

if __package__:
    from . import humet_repeated_meals as data
else:
    import humet_repeated_meals as data

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
SCRIPT = """
const assert=require('node:assert/strict');
require('./hwm_observer_data.js');
require('./hwm_observer.js');
const M=globalThis.HWMStudio.Observer;
const sheets=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
let checks=0;
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
for(const name of M.groups)for(const key of M.methods)for(const period of M.periods){
   const expected=M.archive(key,name,period);
   const start=period==='dinner_lunch'?1:0;
   const panel=sheets[name].map(v=>v.slice(start,start+2)).filter(pair=>pair.flat().every(Number.isFinite));
   assert.equal(panel.length,expected.n);
   const model=M.train(key,1);
   const results=panel.map(p=>M.compare(model,p.map(row=>row.slice(0,4))));
   const verify=(a,b)=>{if(Math.abs(a-b)>1e-7||!Number.isFinite(a+b))throw new Error('Aggregate mismatch');checks++};
   for(let j=0;j<2;j++){
      const diffs=panel.map(([l,r])=>r[j+4]-l[j+4]);
      let loss={};
      for(const [policy,score] of Object.entries(expected.errors)){
        const gap=panel.map(([l,r],i)=>policy==='zero'?0:policy==='start'?r[j]-l[j]:policy==='hour'?r[j+2]-l[j+2]:results[i].gap[policy][j]);
        const ae=gap.map((v,i)=>Math.abs(v-diffs[i]));
        verify(mean(ae),score[j]); loss[policy]=ae;
      }
      const difference=loss.correct.map((v,i)=>v-loss.replace[i]);
      verify(mean(difference),expected.change[j]);
      verify(difference.filter(v=>v<0).length,expected.wins[j]);
   }
}
console.log(checks,'checks on group scores with the browser model');
"""


def combined(folder, name, assay):
    file = f"{name} Diet.{assay}. JACN 1985 pub.xls"
    book = xlrd.open_workbook(file_contents=data.verified(folder, file))
    sheet = book.sheet_by_name("Sheet1")
    start = sheet.col_values(0).index("Males & Females") + 1
    result = []
    for i in range(start, sheet.nrows):
        if sheet.cell_type(i, 0) != xlrd.XL_CELL_NUMBER:
            break
        values = []
        for letter in ("C", "K", "O", "S", "AA", "AE", "AI", "AQ", "AU"):
            col = 0
            for ch in letter:
                col = 26 * col + ord(ch) - 64
            value = sheet.cell_value(i, col - 1)
            if value != "" and (
                not isinstance(value, float) or not math.isfinite(value)
            ):
                raise ValueError("Invalid cell")
            values.append(None if value == "" else value)
        result.append(values)
    if len(result) != sum(data.GROUPS[name]):
        raise ValueError("Unknown repeated block")
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    args = cli.parse_args()
    panels = {}
    for name in data.GROUPS:
        g = combined(args.folder, name, "Glucose")
        i = combined(args.folder, name, "Insulin")
        panels[name] = [
            [
                [
                    value
                    for pair in zip(
                        x[start : start + 3], y[start : start + 3], strict=True
                    )
                    for value in pair
                ]
                for start in (0, 3, 6)
            ]
            for x, y in zip(g, i, strict=True)
        ]
    subprocess.run(
        ["node", "-e", SCRIPT],
        cwd=ASSETS,
        input=json.dumps(panels, allow_nan=False),
        text=True,
        timeout=30,
        check=True,
    )


if __name__ == "__main__":
    main()
