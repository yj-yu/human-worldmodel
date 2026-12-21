"""Run every Brno origin through the actual browser GRU and clock rules."""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_clock_assets as assets
    from . import meal_clock_score as study
else:
    import meal_clock_assets as assets
    import meal_clock_score as study

d = study.d
JS = """
for (const name of ['wrist_data','wrist_model','meal_clock_data','meal_clock']) require('./hwm_'+name+'.js')
const {WristData:D,WristModel:M,MealClock:C}=HWMStudio;
const predict=M.create(D.model);
const output=JSON.parse(require("node:fs").readFileSync(0,"utf8")).map(([history,bins])=>{
 const past=history.map(r=>[...r,null,null]);
 const logs=bins.map(([start,c,f,p,ok])=>({meal:!!start,carb:c,fat:f,protein:p,dose_known:!!ok}));
 return C.run(predict,past,logs).rows.map(r=>[r.elapsed,r.shared,r.issue,r.empty,r.full,r.unknown,r.last]);
});
process.stdout.write(JSON.stringify(output));
"""
NAMES = ("elapsed", "shared", "issue", "empty", "full", "unknown", "last")


def replay(folder):
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node required")
    v = d.select(d.brno(folder))
    output = []
    for i in range(0, len(v), 512):
        x = v.take(slice(i, i + 512))
        packed = x.logs[:, :, [0, 1, 2, 3, 5]].astype(float)
        packed[:, :, 1:4] *= d.d.grids.DOSE
        raw = list(zip(x.state[:, :12, :2].tolist(), packed.tolist(), strict=True))
        cmd = subprocess.run(
            [node, "-e", JS],
            input=json.dumps(raw, allow_nan=False),
            text=True,
            capture_output=True,
            check=False,
            cwd=assets.DEST.parent,
            timeout=180,
        )
        if cmd.returncode:
            raise ValueError("JavaScript forecast failed")
        output.append(np.asarray(json.loads(cmd.stdout)))
    values = np.concatenate(output)
    if values.shape != (len(v), 12, len(NAMES)) or not np.isfinite(values).all():
        raise ValueError("Forecast count")
    return v, values


def verify(v, values, expected):
    # Recompute the primary scores without the Python study's weighting code.
    lookup = expected["brno"]["primary"]
    gt = v.state[:, 12:, 0].astype(float)
    s = np.argmax(v.logs[:, 12:, 0] == 1, axis=1)
    if not (s < 6).all():
        raise ValueError("Eligibility")
    error = []
    diff = []
    for person in sorted(set(v.person)):
        ix = np.flatnonzero(v.person == person)
        a, b = [], []
        for i in ix:
            y = values[i, s[i] :]
            a.append(np.abs(gt[i, s[i] :, None] - y).mean(0))
            b.append(abs(y[:, 0] - y[:, 1]).mean())
        error.append(np.mean(a, 0))
        diff.append(np.mean(b))

    def close(a, b):
        np.testing.assert_allclose(a, b, rtol=0, atol=1.0e-7)

    close(np.mean(error, 0), [lookup["mae"][k] for k in NAMES])
    result = lookup["elapsed_minus"]["shared"]
    delta = np.asarray(error)[:, 0] - np.asarray(error)[:, 1]
    close(np.mean(diff), result["displacement"])
    close(np.mean(delta), result["difference"])
    rng = np.random.default_rng(122175)
    draws = rng.choice(delta, size=(10000, len(delta))).mean(1)
    close(np.quantile(draws, [0.025, 0.975]), result["fixed95"])
    if int((delta < 0).sum()) != result["lower"] or len(v) != lookup["origins"]:
        raise ValueError("Primary counts")
    print(
        len(v), "origins", int((12 - s).sum()), "steps", round(delta.mean(), 8), "mg/dL"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("brno", type=Path)
    args = p.parse_args()
    if assets.render() != assets.DEST.read_text():
        raise ValueError("Rebuild clock asset")
    raw = assets.files()
    original = d.make(args.root, "brno", args.brno)
    reference = study.fit.predict(original, raw["meal_clock_fit"]["parameters"])
    v, values = replay(args.brno)
    np.testing.assert_array_equal(original.person, v.person)
    expected = np.stack([reference[k] for k in NAMES], axis=2)
    worst = float(np.max(np.abs(values - expected)))
    print("Node vs Python", values.size, "values", worst, "max abs difference")
    np.testing.assert_allclose(values, expected, rtol=0, atol=1e-6)
    verify(v, values, raw["meal_clock_results"])


if __name__ == "__main__":
    main()
