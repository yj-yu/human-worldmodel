"""Execute the fixed world and GRU comparators with only numerical meal inputs."""

from __future__ import annotations

import json
import subprocess

import numpy as np

if __package__:
    from . import food_transfer as ft
else:
    import food_transfer as ft

NODE = """
const fs=require('node:fs')
for (const mod of process.argv.slice(1)) require(mod)
const {Dynamics:D,Rollout:R}=globalThis.HWMStudio
const {foods,times,gru}=JSON.parse(fs.readFileSync(0,'utf8'))
const state=R.prime(480,Array.from({length:24},()=>[90,60]))
const out=foods.map(([amount,fat,protein,fiber])=>{
  const event=D.makeEvent('meal',0,{amount,fat,protein,fiber})
  const run={person:{mass:72,glucose:90},events:[event],start:480,n:120}
  const {glucose}=D.metabolism(run).data
  const result={body:times.map(t=>glucose[t]-glucose[0])}
  if(gru){
    if(amount>150||fat>60||protein>75)throw Error("Clipped dose")
    const bins=Array.from({length:24},()=>({}))
    bins[0]={meal:true,carb:amount,fat,protein}
    const r=R.forecast(state,bins,'F').values
    result.gru=times.map(t=>r[t/5-1][0]-90)
  }
  return result
})
process.stdout.write(JSON.stringify(out))
"""


def frozen(food, times=ft.samples.TIMES, gru=True, assets=ft.ASSETS):
    ft.check_assets(assets)
    args = {"foods": np.asarray(food)[:, :4].tolist(), "times": times, "gru": gru}
    child = subprocess.run(
        [
            "node",
            "-e",
            NODE,
            *[
                str(ft.asset(assets, p).resolve())
                for p in ["hwm_dynamics.js", "hwm_rollout_data.js", "hwm_rollout.js"]
            ],
        ],
        text=True,
        input=json.dumps(args, allow_nan=False),
        capture_output=True,
        check=False,
    )
    if child.returncode:
        raise ValueError(child.stderr[:450])
    out = json.loads(child.stdout)
    return {k: np.array([r[k] for r in out]) for k in out[0]}
