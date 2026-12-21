"""Verify JS composition on the 1,494 co-logged windows.

This is a software parity test of the shared weights. No comparison
against outcomes uses those all-person fits. No records leave this
process tree or enter an asset.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import composition_assets as assets
    from . import composition_score as score
    from . import delay_verify as reference
else:
    import composition_assets as assets
    import composition_score as score
    import delay_verify as reference

JS = """
const fs=require('node:fs');
globalThis.HWMStudio={};
for (const tag of ['rollout_data','rollout','sensor_gru','composition_data','composition'])require('./hwm_'+tag+'.js');
const {Composition:C}=globalThis.HWMStudio;
const inputs=JSON.parse(fs.readFileSync(0,'utf8'));
const rows = inputs.map(({clock,logs,prefix})=>{
  const result={};
  for(const arm of Object.keys(C.fits)){
    const {values}=C.run(arm,clock,prefix,logs.slice(0,24),logs.slice(24));
    result[arm]=values;
  }
  return result;
});
process.stdout.write(JSON.stringify(rows));
"""


def run(w):
    z = w.subset(score.train.categories(w.logs[:, 24:]) == 3)
    if len(z.people) != 1494:
        raise ValueError("Expected all joint origins")
    x = score.m.assemble(z)
    actual = []
    for i in range(0, len(x), 128):
        data = json.dumps(reference.request(x[i : i + 128]), allow_nan=False)
        step = subprocess.run(
            ["node", "-e", JS],
            input=data,
            check=True,
            text=True,
            capture_output=True,
            timeout=120,
            cwd=assets.ASSET.parent,
        )
        actual.extend(json.loads(step.stdout))
    total = 0
    errors = {}
    for arm, model in {**assets.stored()["models"], "all": assets.base.model()}.items():
        net = [
            {k: np.asarray(v, dtype=np.float32) for k, v in row.items()}
            for row in model["net"]
        ]
        predictions = {
            k: score.m.predict(net, score.edit(x, k)) for k in score.TRAJECTORIES
        }
        predictions["D"] = score.additive(predictions)
        errors[arm] = {}
        for key, y in predictions.items():
            actual_y = np.array([row[arm][key] for row in actual])
            errors[arm][key] = reference.gap(actual_y, y, 1e-4)
            total += actual_y.size
    return total, errors


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    args = p.parse_args()
    w, _ = score.d.brno(args.brno)
    total, errors = run(w)
    print(total, max(max(row.values()) for row in errors.values()), json.dumps(errors))


if __name__ == "__main__":
    main()
