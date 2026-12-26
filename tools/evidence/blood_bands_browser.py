"""Check the browser's fixed-split forecasts and limits, in working units."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_bands import METHODS, ORIGINS, SCOPES
from human_worldmodel.learning.blood_curve import with_baseline

if __package__:
    from .blood_bands import BASELINES, example
    from .blood_curve import cohort
    from .blood_curve_assets import ASSETS
else:
    from blood_bands import BASELINES, example
    from blood_curve import cohort
    from blood_curve_assets import ASSETS

JS = """
for(const k of ['blood_curve_data','blood_curve','blood_bands_data','blood_bands']) require('./hwm_'+k);
const B=HWMStudio.BloodBands;
const {raw,methods,bases,scopes}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const rows=raw.map(person=>bases.map(base=>methods.map(method=>{
 const all=B.forecast(person,base,method).points;
 for(const end of [4,5]){
    const prefix=B.forecast(person.slice(0,end),base,method).points;
    for(const [i,v] of prefix.entries()){
      if(v.value!==all[i].value)throw Error('A later draw changed an earlier forecast');
      for(const k of scopes)if(v.limits[k].lo!==all[i].limits[k].lo||v.limits[k].hi!==all[i].limits[k].hi)throw Error('Bounds changed');
    }
 }
 return all.map(p=>[p.value,...scopes.flatMap(s=>[p.limits[s].lo,p.limits[s].hi])]);
})));
process.stdout.write(JSON.stringify(rows));
"""


def verify(folder: Path):
    raw, _ = cohort(folder)
    data = {
        "raw": raw[:, :-1].tolist(),
        "methods": METHODS,
        "scopes": SCOPES,
        "bases": BASELINES,
    }
    proc = subprocess.run(
        ["node", "-e", JS],
        cwd=ASSETS,
        text=True,
        input=json.dumps(data, allow_nan=False),
        check=True,
        capture_output=True,
    )
    actual = np.asarray(json.loads(proc.stdout))
    expected = np.empty((len(raw), 2, len(METHODS), 18, 7))
    for b, base in enumerate(BASELINES):
        levels = with_baseline(raw, baseline=base)
        bands = example(levels)
        for k, method in enumerate(METHODS):
            steps = []
            for i, origin in enumerate(ORIGINS, 2):
                endpoints = []
                for scope in SCOPES:
                    y, lo, hi = bands.predict_log(
                        levels[:, :i], origin, method=method, scope=scope
                    )
                    endpoints.extend([lo, hi])
                steps.append(
                    np.stack([y, *endpoints], axis=-1).reshape(len(raw), -1, 7)
                )
            expected[:, b, k] = np.exp(np.concatenate(steps, axis=1))
    np.testing.assert_allclose(actual, expected, rtol=1e-11, atol=1e-12)
    errors = np.abs(actual - expected)
    return {
        "centers": errors[..., 0].size,
        "limits": errors[..., 1:].size,
        "max_level_error": float(errors[..., 0].max()),
        "max_limit_error": float(errors[..., 1:].max()),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(verify(parser.parse_args().folder))
