"""Check browser inference against Python using synthetic inputs by default.

Supply the two pinned releases to check the implementations on survey and
challenge inputs entirely in memory. No rows are written to disk or logged.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from . import load_forecast_assets as assets
from . import load_forecast_fit as nn
from . import load_forecast_verify as verify
from . import load_update as u
from . import sparse_collection as renal

PRELUDE = """
for(const k of ['dynamics','collection','sparse_collection_data','sparse_collection','load_forecast_data','load_forecast']) require('./hwm_'+k+'.js')
const M=HWMStudio.LoadForecast,C=HWMStudio.SparseCollection,D=HWMStudio.LoadForecastData;
const batch=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
"""


def node(script, inputs=None):
    proc = subprocess.run(
        ["node", "-e", PRELUDE + script],
        cwd=assets.TARGET.parent,
        input=json.dumps(inputs, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
        timeout=120,
    )
    return json.loads(proc.stdout or "null")


def same(x, y):
    if not np.allclose(x, y, rtol=0, atol=1e-7):
        raise ValueError("Browser inference mismatch")


def check_nets(x):
    models = json.loads(u.prior.FIT.read_bytes())["models"]
    values = node(
        """process.stdout.write(JSON.stringify(Object.fromEntries(
       Object.keys(D.prior.models).map(k=>[k,batch.map(row=>{const q=M.survey(row,k);return [q.bottom,q.mid,q.top,q.lo,q.hi]})]))))""",
        x.tolist(),
    )
    for name, m in models.items():
        q = nn.predict(m, x)[0]
        same(np.column_stack([q, nn.interval(q, m["factor"])[:, [0, 2]]]), values[name])
    print(len(x), "fasting inputs, six survey models verified")


def check_curves(x, y):
    # All real inputs must pass the UI limits. Public checks can contain
    # ages outside the training ages and are counted separately.
    rows = np.column_stack([x[:, :3], y[:, :3]])
    valid = np.all(
        (rows >= [50, 20, 14, 40, 40, 40]) & (rows <= [175, 79, 55, 400, 400, 400]),
        axis=1,
    )
    rows = rows[valid]
    x, y = x[valid], y[valid]
    features = np.column_stack([x[:, 0], nn.predict(u.survey(), x)[0][:, 1]])
    models = json.loads(u.FIT.read_bytes())["sources"]["norway"]
    for mode, m in models.items():
        joint = u.Joint.read(m["joint"])
        for k, obs in u.MASKS.items():
            known = u.reveal(y, obs)
            view = np.column_stack([rows[:, :3], *known.values()])
            q = joint.predict(features[:, : len(mode)], known)
            lo, hi = q.interval(m["factors"][k])
            mass = renal.mass(np.column_stack([x[:, 0], q.point]))
            ref = np.column_stack([q.point, lo, hi, mass])
            data = node(
                """const [mode,times,rows]=batch;
            process.stdout.write(JSON.stringify(rows.map(([fasting,age,bmi,...glucose])=>{
              const v=Object.fromEntries(times.map((t,i)=>[t,glucose[i]]));
              const f=M.forecast({fasting,age,bmi},v,mode);
              const run=M.simulate(f);
              return [...f.point,...f.lo,...f.hi,run.active.collected]
            })))""",
                [mode, obs, view.tolist()],
            )
            same(ref, data)
    print(
        len(x),
        "profiles inside UI bounds,",
        len(valid) - len(x),
        "outside, two fits and eight masks verified",
    )


def synthetic():
    rng = np.random.default_rng(11211)
    x = rng.uniform([50, 20, 14, 4], [175, 79, 55, 8.5], (37, 4))
    x[:, 1] = x[:, 1].round()
    check_nets(x)
    check_curves(x, rng.uniform(40, 400, (len(x), 3)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--survey", type=Path)
    parser.add_argument("--challenges", type=Path)
    a = parser.parse_args()
    synthetic()
    if a.survey:
        check_nets(verify.read(a.survey, "I")[:, :4])
    if a.challenges:
        for _, data in verify.workbooks(a.challenges):
            panel = np.array(data)
            check_curves(panel[:, :3], panel[:, 3:6])
