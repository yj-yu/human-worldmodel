"""Verify all five continuations, with no future measurements supplied to Node.

This is a numerical implementation check, separate from the MAE evaluation.
Input files and the anonymous history never leave the local machine.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import delay_assets as assets
    from . import delay_score as score
else:
    import delay_assets as assets
    import delay_score as score

d, base, lag = score.data, score.base, score.lag

JS = """
const fs=require('node:fs'),assert=require('node:assert/strict');
for (const name of ['dynamics','food_filter','rollout_data','rollout','sensor_gru','delay_data','delay'])
  require('./hwm_'+name+'.js');
const {Delay:R}=globalThis.HWMStudio;
const out=JSON.parse(fs.readFileSync(0,'utf8')).map(({clock,logs,prefix})=>{
 const past=logs.slice(0,R.past),future=logs.slice(R.past);
 const initial=R.prime(clock,prefix,past),saved=JSON.stringify(initial);
 const result={};
 for (const k of R.modes){
  const {values,features,state}=R.forecast(initial,future,k);
  const a=R.forecast(initial,future.slice(0,9),k);
  const b=R.forecast(JSON.parse(JSON.stringify(a.state)),future.slice(9),k);
  assert.deepEqual([...a.values,...b.values],values);
  assert.deepEqual([...a.features,...b.features],features);
  assert.deepEqual(state,b.state);
  assert.equal(saved,JSON.stringify(initial));
  result[k]=values.map((row,i)=>[...row,...features[i]]);
 }
 return result;
});
process.stdout.write(JSON.stringify(out));
"""


def request(x):
    # Use the original dosages in grams, the known channels and local clock.
    rows = []
    for episode in x:
        clock = (round(np.arctan2(*episode[d.HISTORY, :2]) * 1440 / (2 * np.pi))) % 1440
        raw = episode[:, :16].astype(float)
        raw[:, 3:6] *= d.DOSE
        logs = [
            dict(zip(d.COLUMNS[2:], line[2:].tolist(), strict=True)) for line in raw
        ]
        prefix = []
        for row in episode[: d.HISTORY]:
            v = d.CENTER + d.SCALE * row[16:18]
            prefix.append([float(v[j]) if row[18 + j] else None for j in range(2)])
        rows.append({"clock": clock, "logs": logs, "prefix": prefix})
    return rows


def javascript(x):
    batch = subprocess.run(
        ["node", "-e", JS],
        input=json.dumps(request(x), allow_nan=False),
        text=True,
        check=True,
        capture_output=True,
        cwd=assets.ASSET.parent,
        timeout=120,
    )
    values = json.loads(batch.stdout)
    return {k: np.array([row[k] for row in values]) for k in base.MODES}


def gap(a, b, tol):
    if a.shape != b.shape or not np.isfinite(a).all() or not np.isfinite(b).all():
        raise ValueError("Incomplete output")
    diff = float(np.abs(a - b).max())
    if diff > tol:
        raise ArithmeticError(f"Excessive error {diff}")
    return diff


def compare(x, *, torch=True):
    weights = score.train.restore(score.train.FIT, "delay", 7)
    out = javascript(x)
    errors = {}
    for k, y in out.items():
        masked = x * base.policy(k)
        design = lag.augment(masked)
        expected = np.mean([base.numpy_predict(w, design) for w in weights], axis=0)
        metrics = {
            "features": gap(y[:, :, 2:], design[:, d.HISTORY :, lag.RAW :], 2e-6),
            "numpy": gap(y[:, :, :2], expected, 5e-5),
        }
        if torch:
            metrics["torch"] = gap(y[:, :, :2], base.predict(weights, design), 0.00015)
            import torch as tensor

            for kind in lag.KINDS:
                learned = lag.Training(kind)(tensor.from_numpy(masked)).numpy()
                gap(learned, lag.augment(masked, kind), 2e-6)
        errors[k] = metrics
    return {key: max(row[key] for row in errors.values()) for key in errors["F"]}


def sample(path):
    group, _ = score.load(path, external=True)
    w = group.w
    x = base.assemble(w)
    # Check independence from every outcome, including intermediate ones.
    changed = w.readings.copy()
    changed[:, d.HISTORY :] = np.nan
    if not np.array_equal(x, base.assemble(d.Windows(w.people, w.logs, changed))):
        raise ValueError("Observations leaked into the future")
    # Exercise starts in two different states as well as matched schedules,
    # and all eligible Duke histories with an unfinished eating pulse.
    pairs = group.pairs()
    changed = score.swap(x, pairs)
    unfinished = np.any(w.logs[:, d.HISTORY - 9 : d.HISTORY, 2] > 0, axis=1)
    return np.concatenate([x[np.unique(pairs)], changed, x[unfinished]])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("duke", type=Path)
    args = p.parse_args()
    if assets.render() != assets.ASSET.read_text():
        raise ValueError("Browser weights changed")
    x = sample(args.duke)
    errors = [compare(batch) for batch in np.array_split(x, 1 + len(x) // 192)]
    print(
        len(x), "input windows,", len(x) * len(base.MODES) * d.STEPS, "endpoint pairs"
    )
    print({k: max(row[k] for row in errors) for k in errors[0]})


if __name__ == "__main__":
    main()
