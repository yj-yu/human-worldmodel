"""Compare four exported GRU pairs to Torch on local chronological streams.

Input is sent only to a local Node process by stdin. No per-person report
is emitted. Brno test here is a numeric check of full-cohort weights, never
an accuracy estimate. Use stream_study.py for subject-separated errors.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import stream_assets as assets
    from . import stream_data as s
    from . import stream_forward as f
else:
    import stream_assets as assets
    import stream_data as s
    import stream_forward as f

JS = """
const fs=require('node:fs');
globalThis.HWMStudio={};
for(const tag of ['rollout_data','rollout','sensor_gru','stream_data','stream']) require('./hwm_'+tag+'.js');
const {StreamData:D,Stream:R}=HWMStudio;
const sessions=JSON.parse(fs.readFileSync(0,'utf8'));
const forecasts={};
for(const [arm,fit] of Object.entries(D.models)){
  const out={H:[],F:[]};
  for(const {clock,rows,plans,issues} of sessions){
    const marks=new Set(issues);
    let state=R.begin(arm,clock);
    for(let j=1;j<=rows.length;j++){
      if(fit.persistent) state=R.update(arm,state,rows[j-1]);
      if(!marks.has(j)) continue;
      const h=fit.persistent?state:R.recent(arm,clock+5*j,rows.slice(j-24,j));
      out.H.push(R.predict(arm,h));
      if(j%288<24) out.F.push(R.predict(arm,h,plans.slice(j,j+24),'F'));
    }
  }
  forecasts[arm]=out;
}
process.stdout.write(JSON.stringify(forecasts));
"""


def package(ss):
    data = ss.series.astype(object)
    data[~np.isfinite(ss.series)] = None
    logs = ss.diary.astype(float)
    logs[:, 3:6] *= s.d.DOSE
    plans = [dict(zip(s.d.COLUMNS[2:], row[2:], strict=True)) for row in logs.tolist()]
    blank = {
        "meals_known": False,
        "dose_known": False,
        "activity_known": False,
        "sleep_known": False,
    }
    return {
        "clock": int(ss.start % 288) * 5,
        "issues": s.eligible(ss, False).tolist(),
        "rows": data.tolist(),
        "plans": plans + [blank] * 24,
    }


def actual(sessions):
    batch = subprocess.run(
        ["node", "-e", JS],
        text=True,
        capture_output=True,
        check=True,
        input=json.dumps([package(ss) for ss in sessions], allow_nan=False),
        timeout=360,
        cwd=assets.ASSET.parent,
    )
    return json.loads(batch.stdout)


def verify(sessions):
    exported = assets.stored()["models"]
    if set(exported) != set(s.ARMS):
        raise ValueError("Missing model")
    ready = {
        name: f.models(
            [
                {k: np.asarray(v, dtype=np.float32) for k, v in n.items()}
                for n in model["net"]
            ],
            name,
        )
        for name, model in exported.items()
    }
    worst = 0.0
    totals = {"H": 0, "F": 0}
    for left in range(0, len(sessions), 4):
        group = sessions[left : left + 4]
        index = s.locations(group, False)
        values = actual(group)
        for name, nets in ready.items():
            origin = f.normal(group, index, nets, name, "H")
            for mode in ["H", "F"]:
                target = f.predict(group, index, nets, name, origin, mode).mean(0)
                if mode == "F":
                    target = target[index.step % 288 < 24]
                got = np.asarray(values[name][mode])
                if got.shape != target.shape or not np.isfinite(got).all():
                    raise ValueError("Missing predictions")
                worst = max(worst, float(np.abs(target - got).max()))
                totals[mode] += got.size
        if worst > 2e-4:
            raise ArithmeticError("GRU parity failed")
    if totals["H"] != len(s.locations(sessions, False)) * len(s.ARMS) * 24 * 2:
        raise ValueError("Missing replay")
    return totals, worst


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("duke", type=Path)
    args = p.parse_args()
    if assets.render() != assets.ASSET.read_text():
        raise ValueError("Unexpected exported model")
    for path, flag in [(args.brno, False), (args.duke, True)]:
        print("Duke" if flag else "Brno", verify(s.load(path, flag)[0]), flush=True)


if __name__ == "__main__":
    main()
