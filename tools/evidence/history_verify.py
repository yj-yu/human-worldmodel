"""Cross-check all browser history variants. No records leave this process tree."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import cadence_score as audit
    from . import delay_verify as original
    from . import history_assets as assets
else:
    import cadence_score as audit
    import delay_verify as original
    import history_assets as assets

m, d = audit.m, audit.d
KEY = {**assets.KEY, "masked": audit.old.LAST}
JS = """
const fs=require('node:fs'),assert=require('node:assert/strict');
globalThis.HWMStudio={};
for(const file of ['rollout_data','rollout','sensor_gru','history_data','history'])require('./hwm_'+file+'.js');
const {CgmHistory:control,Rollout:R}=globalThis.HWMStudio;
const out=JSON.parse(fs.readFileSync(0,'utf8')).map(({clock,logs,prefix},index)=>{
  const past=logs.slice(0,R.past),future=logs.slice(R.past),result={};
  for(const [key,net] of Object.entries(control.engines)){
    const initial=net.prime(clock,prefix,past);
    const keep=control.bins(key);
    const masked=prefix.map(([v,p],i)=>[keep.includes(i)?v:null,p]);
    // Independently mask each bin. A second check changes all unused values.
    const changed=prefix.map(([v,p],i)=>[keep.includes(i)?v:183,p]);
    assert.deepEqual(net.prime(clock,changed,past),initial);
    const saved=JSON.stringify(initial);
    result[key]={};
    for(const mode of R.modes){
      const {values,state}=net.forecast(initial,future,mode);
      if(key==='masked')
        assert.deepEqual(values,R.forecast(R.prime(clock,masked,past),future,mode).values);
      if(index<3){
        const a=net.forecast(initial,future.slice(0,11),mode);
        const b=net.forecast(JSON.parse(JSON.stringify(a.state)),future.slice(11),mode);
        assert.deepEqual([...a.values,...b.values],values);
        assert.deepEqual(b.state,state);
      }
      result[key][mode]=values;
    }
    assert.equal(saved,JSON.stringify(initial));
  }
  return result;
});
process.stdout.write(JSON.stringify(out));
"""


def weights():
    out = {}
    for name in KEY:
        doc = assets.paired.model() if name == "masked" else assets.model(name)
        out[name] = [
            {k: np.asarray(v, dtype=np.float32) for k, v in w.items()}
            for w in doc["net"]
        ]
    return out


def compare(w, nets, *, torch=True):
    x = m.assemble(w)
    batch = subprocess.run(
        ["node", "-e", JS],
        input=json.dumps(original.request(x), allow_nan=False),
        text=True,
        check=True,
        capture_output=True,
        cwd=assets.ASSET.parent,
        timeout=150,
    )
    rows = json.loads(batch.stdout)
    errors = {"numpy": 0.0}
    if torch:
        errors["torch"] = 0.0
    for name, key in KEY.items():
        values = m.assemble(audit.restrict(w, key))
        for mode in m.MODES:
            y = np.asarray([r[name][mode] for r in rows])
            u = values * m.policy(mode)
            ref = np.mean([m.numpy_predict(net, u) for net in nets[name]], axis=0)
            errors["numpy"] = max(errors["numpy"], original.gap(y, ref, 5e-5))
            if torch:
                errors["torch"] = max(
                    errors["torch"], original.gap(y, m.predict(nets[name], u), 1.5e-4)
                )
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("duke", type=Path)
    args = parser.parse_args()
    if assets.render() != assets.ASSET.read_text():
        raise ValueError("Browser weights changed")
    w, _ = d.external(args.duke)
    nets = weights()
    errors = []
    for j, rows in enumerate(
        np.array_split(np.arange(len(w.people)), 1 + len(w.people) // 200)
    ):
        errors.append(compare(w.subset(rows), nets))
        print("batch", j + 1, errors[-1], flush=True)
    print(
        len(w.people),
        "origins",
        len(w.people) * len(KEY) * len(m.MODES) * d.STEPS,
        "paired forecasts",
    )
    print({k: max(row[k] for row in errors) for k in errors[0]})


if __name__ == "__main__":
    main()
