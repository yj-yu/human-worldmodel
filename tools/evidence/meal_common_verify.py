"""Check unrounded browser forecasts using only in-memory histories and priors."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_common as m
else:
    import meal_common as m

JS = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_meal_common.js"
)
NODE = """
require(process.argv[1])
const {MealCommon:M}=globalThis.HWMStudio
const {common,detail,rows}=JSON.parse(require("node:fs").readFileSync(0,"utf8"))
const close=(a,b)=>Math.abs(a-b)<1e-10
if(!close(M.common,common)||!close(M.detail,detail))throw new Error("weights")
let n=0
function compare(x,y){
  if(x.length!==y.length || !x.every((v,j)=>close(v,y[j])))throw new Error("mismatch")
  n++
}
for(const {history,prior,repeat,novel,expected} of rows){
  const h=M.create(prior[0].length)
  for(const [i,src] of history.entries())h.add(i,prior[i],src)
  for(const [i,v] of repeat.entries())compare(h.repeat(i),v)
  for(const [i,prior] of novel.entries())compare(h.novel(prior),expected[i])
}
console.log(n)
"""


def examples(prior, history, menu, w, *, repeat=True):
    """Axis 1 of these arrays holds one or both history sensors."""
    expected = m.predict(prior, history, menu, w)["common"]
    known = m.repeated(prior, history, w)["separate"]
    for side in range(prior.shape[1]):
        yield {
            "history": history[:, side].tolist(),
            "prior": prior[:, side].tolist(),
            "repeat": known[:, side].tolist() if repeat else [],
            "novel": menu[:, side].tolist(),
            "expected": expected[:, side].tolist(),
        }


def site(r, w):
    later = r.later_lunches()
    for i in np.flatnonzero(r.complete()):
        others = np.arange(len(r.starts)) != i
        base, _ = m.reference(r.panel.first, others)
        menu, support = m.reference(r.lunches, others)
        yield from examples(base, r.panel.first[i], menu[later[i] & (support >= 5)], w)


def logs(records, prior, w):
    for log in records:
        if len(log) >= 5:
            mu = (log.x[:5] @ prior)[:, None, :]
            yield from examples(mu[:3], log.y[:3, None, :], mu[3:], w, repeat=False)


def check(rows, w):
    rows = list(rows)
    count = sum(len(r["repeat"]) + len(r["novel"]) for r in rows)
    if not count:
        raise ValueError("Empty verification")
    child = subprocess.run(
        ["node", "-e", NODE, str(JS)],
        input=json.dumps(
            {"common": w.common, "detail": w.detail, "rows": rows}, allow_nan=False
        ),
        capture_output=True,
        text=True,
        check=True,
    )
    if int(child.stdout) != count:
        raise ValueError("Incomplete forecast check")
    return count
