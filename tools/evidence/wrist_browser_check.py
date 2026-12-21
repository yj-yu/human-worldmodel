"""Replay external wrist histories through the released JS, with no future inputs."""

from __future__ import annotations

import argparse
import io
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import wrist_assets as assets
    from . import wrist_score as score
else:
    import wrist_assets as assets
    import wrist_score as score

m = score.m
d = score.d

# This process receives relative histories only. Identifiers, labels and the
# subject/session grouping used for evaluation remain on the Python side.
NODE = """
globalThis.HWMStudio={};
require('./hwm_wrist_data');
require('./hwm_wrist_model');
require('./hwm_wrist_world');
const {WristWorld:W, WristModel:M, WristData:data}=HWMStudio;
const {csv,policies}=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const predict=M.create(data.model), logs=Array(24).fill(null);
const result=csv.map(text=>{
 const history=W.parse(text);
 return policies.map(opts=>{
   const x=predict(history,logs,opts);
   return [x.values,x.clipped];
 });
});
process.stdout.write(JSON.stringify(result));
"""


def relative(history):
    out = io.StringIO()
    out.write("end_min,glucose_mg_dl,pulse_bpm,wrist_c,eda_us\r\n")
    if (
        history.shape != (12, 4)
        or not np.isnan(history[:, 0]).all()
        or not np.isfinite(history[:, 1:]).all()
    ):
        raise ValueError("Expected complete exam wrist history without glucose")
    for i, row in enumerate(history):
        # Expand small conductances instead of using exponential notation.
        vals = [np.format_float_positional(float(v), trim="-") for v in row[1:]]
        out.write(str(5 * i - 55) + ",," + ",".join(vals) + "\r\n")
    return out.getvalue()


def run_js(data, policies):
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Install Node to verify wrist forecasts")
    rows = [relative(x[:12]) for x in data.state]
    reply = subprocess.run(
        [node, "-e", NODE],
        cwd=assets.ASSETS,
        input=json.dumps(
            {"csv": rows, "policies": list(policies.values())}, allow_nan=False
        ),
        check=False,
        capture_output=True,
        text=True,
        timeout=180,
    )
    if reply.returncode:
        raise ValueError(
            "Browser replay failed. Check the local JS and the CSV contract."
        )
    result = json.loads(reply.stdout)
    values = np.asarray([[v for v, _ in line] for line in result])
    clipped = np.asarray([[c for _, c in line] for line in result], dtype=bool)
    if (
        values.shape != clipped.shape
        or values.shape != (len(data), len(policies), 12, 4)
        or not np.isfinite(values).all()
    ):
        raise ValueError("Forecast coverage")
    return {k: (values[:, i], clipped[:, i]) for i, k in enumerate(policies)}


def people(data, errors):
    result = []
    for person in sorted(set(data.person)):
        ids = data.person == person
        means = [
            errors[ids & (data.session == q)].mean(axis=0)
            for q in sorted(set(data.session[ids]))
        ]
        result.append(np.mean(means, axis=0))
    return np.asarray(result)


def replay(root):
    if assets.render() != assets.DEST.read_text():
        raise ValueError("Rebuild wrist assets")
    released = assets.stored()
    data = d.load(root, "exam")
    data = data.take(np.logical_or.reduce([data.score_mask(h) for h in (3, 6, 12)]))
    policies = {k: v for k, v in score.POLICIES.items() if k != "refit"}
    results = run_js(data, policies)
    worst = 0.0
    for k, (values, bounds) in results.items():
        expected, clipped = m.predict(data, released["model"]["fit"], **policies[k])
        np.testing.assert_array_equal(bounds, clipped)
        np.testing.assert_allclose(values, expected, atol=1.0e-8, rtol=1.0e-8)
        worst = max(worst, float(np.max(np.abs(values - expected))))
    print(
        len(data),
        "histories",
        len(results),
        "masks",
        sum(x.size for x, _ in results.values()),
        "values and flags",
        worst,
        "max absolute difference",
    )
    for h in (3, 6, 12):
        ok = data.score_mask(h)
        subset = data.take(ok)
        group = released["scores"]["exam"]["pulse"][str(h * 5)]
        if len(subset) != group["origins"]:
            raise ValueError("Wrong forecast count")
        errors = {}
        for k, (values, bounds) in results.items():
            truth = subset.state[:, 11 + h, 1:]
            mae = people(subset, np.abs(values[ok, h - 1, 1:] - truth))
            errors[k] = mae[:, 0]
            np.testing.assert_allclose(
                mae.mean(0), group["mae"][k], rtol=0, atol=1.0e-7
            )
            np.testing.assert_array_equal(
                bounds[ok, h - 1, 1:].sum(0), group["projected"][k]
            )
        delta = errors["skin"] - errors["masked"]
        rng = np.random.default_rng(122112)
        limits = np.quantile(
            rng.choice(delta, (10000, len(delta)), replace=True).mean(1), [0.025, 0.975]
        )
        contrast = group["contrasts"]["skin-masked"]
        np.testing.assert_allclose(
            [delta.mean(), *limits],
            [contrast["difference"], *contrast["fixed_95"]],
            rtol=0,
            atol=1.0e-7,
        )
        if (len(delta), int((delta < 0).sum())) != (group["n"], contrast["better"]):
            raise ValueError("Per-person comparison changed")
        print(
            h * 5, "min", len(subset), "origins", round(float(delta.mean()), 6), "bpm"
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    replay(d.files.outside(parser.parse_args().root))


if __name__ == "__main__":
    main()
