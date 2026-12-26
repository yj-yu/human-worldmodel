"""Compare browser trajectory forecasts with Python and audit the ridge updates."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.learning.blood_curve import (
    METHODS,
    ORIGINS,
    BloodCurve,
    with_baseline,
)

if __package__:
    from . import blood_curve as study
    from .blood_curve_assets import ASSETS
else:
    import blood_curve as study
    from blood_curve_assets import ASSETS

SCRIPT = """
for(const file of ['blood_curve_data','blood_curve'])require('./hwm_'+file)
const c = HWMStudio.BloodCurve
const result=JSON.parse(require('node:fs').readFileSync(0, 'utf8')).map(row=>
  ['mean','zero'].map(base=>[4,5,6].map(n=>{
    const input=row.slice(0,n), h=c.history(input,base), r=h.current
    return {p:r.predictions, parts:r.predictions.joint.map((values,i)=>
      values.map((_,j)=>c.terms(h,r.origin+(i+1)*30,j).parts))}
  }))
)
process.stdout.write(JSON.stringify(result))
"""


def verify(folder: Path):
    raw, _ = study.cohort(folder)
    records = subprocess.run(
        ["node", "-e", SCRIPT],
        input=json.dumps(raw[:, :-1].tolist(), allow_nan=False),
        cwd=ASSETS,
        capture_output=True,
        text=True,
        check=True,
    )
    observed = json.loads(records.stdout)
    if len(observed) != len(raw):
        raise AssertionError("Unexpected number of anonymous test histories")
    count = 0
    changes = 0
    worst = 0.0
    remainder = 0.0
    for i, baseline in enumerate(("mean", "zero")):
        panel = with_baseline(raw, baseline=baseline)
        previous = None
        for k, origin in enumerate(ORIGINS):
            model = BloodCurve.fit(panel, origin)
            predictions = model.predict(panel[:, : model.observations])
            joint = predictions["joint"]
            fits = [row[i][k] for row in observed]
            for method in METHODS:
                browser = np.array([f["p"][method] for f in fits])
                target = predictions[method]
                np.testing.assert_allclose(browser, target, rtol=1e-11, atol=1e-11)
                count += target.size
                worst = max(worst, float(np.abs(browser - target).max()))
            parts = np.array([f["parts"] for f in fits])
            if previous is None:
                reference = np.log(panel[:, model.observations :]).mean(axis=0)
            else:
                reference = np.log(previous[:, 1:])
                changes += joint.size
                # Independent finite differences. Perturb a single measured
                # log input and check the corresponding per-marker increment.
                for j in range(3):
                    diff = np.log(panel[:, model.observations - 1, j]) - np.log(
                        previous[:, 0, j]
                    )
                    other = panel[:, : model.observations].copy()
                    other[:, -1, j] *= np.exp(0.25)
                    weight = (model.predict_log(other)["joint"] - np.log(joint)) / 0.25
                    np.testing.assert_allclose(
                        parts[..., j],
                        weight * diff[:, None, None],
                        rtol=1e-10,
                        atol=1e-12,
                    )
            error = np.log(joint) - reference - parts.sum(axis=-1)
            np.testing.assert_allclose(error, 0.0, atol=1e-11)
            remainder = max(remainder, float(np.abs(error).max()))
            previous = joint
    return {
        "estimates": count,
        "max_absolute_difference": worst,
        "revisions": changes,
        "max_log_remainder": remainder,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.folder), indent=2))
