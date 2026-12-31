"""Replay every reported evaluation prediction through the actual JS functions.

Pipe only model features to a local Node subprocess through stdin. No files
or person-level logs. The shell never receives measurements as arguments.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import cooldown_assets as asset
    from . import cooldown_model as m
    from . import cooldown_ranges as bounds
    from . import cooldown_score as s
    from . import cooldown_support as ref
else:
    import cooldown_assets as asset
    import cooldown_model as m
    import cooldown_ranges as bounds
    import cooldown_score as s
    import cooldown_support as ref

JS = """
const fs=require("node:fs");
require(process.argv[1]);
require(process.argv[2]);
const M=globalThis.HWMStudio.CooldownModel;
const p=JSON.parse(fs.readFileSync(0,"utf8"));
const out=p.data.map(data=>{
 const row=Object.fromEntries(p.keys.map((k,i)=>[k,data[i]]));
 return [...p.models.map(k=>M.predict(k,row)),
         ...p.models.flatMap(k=>{const a=M.support(k,row);return [a.distance,Number(a.unusual)]}),
         ...M.modes.flatMap(k=>M.bounds.map(rule=>M.radius(k,row,rule))),
         ...p.joint.flatMap(key=>M.joint(row,key))];
});
process.stdout.write(JSON.stringify(out));
"""


def run(rows, names, joint):
    keys = ["R", "E", "F", *m.CONTEXT]
    if joint:
        keys.extend(["P", "Q"])
    data = m.source(rows, keys)
    reply = subprocess.run(
        [
            "node",
            "-e",
            JS,
            str(asset.PATH),
            str(asset.PATH.with_name("hwm_cooldown_model.js")),
        ],
        input=json.dumps(
            {"keys": keys, "data": data.tolist(), "models": names, "joint": joint},
            allow_nan=False,
        ),
        check=False,
        capture_output=True,
        text=True,
        timeout=35,
    )
    if reply.returncode:
        raise ValueError("Local JS replay failed")
    return np.asarray(json.loads(reply.stdout), dtype=float)


def compare(folder):
    if asset.PATH.read_text(encoding="utf-8") != asset.bundle():
        raise ValueError("Stale browser bundle")
    estimates = s.locked()["models"]
    params = json.loads(bounds.PATH.read_text(encoding="utf-8"))["params"]
    spec = json.loads(ref.PATH.read_text(encoding="utf-8"))
    base = m.load(folder, "2003")
    pulse = [k for k in estimates if k in asset.replay.FORECASTS and k in m.PULSE]
    pressure = [k for k in estimates if k in asset.replay.FORECASTS and k in m.CUFF]
    for rows, models, use in [(base, pulse, False), (m.subset(base), pressure, True)]:
        items = [m.predict(estimates[k], rows) for k in models]
        for name in models:
            detail = spec["models"][spec["reuse"].get(name, name)]
            distance = ref.distance(ref.standardized(estimates[name], rows), detail)
            items.extend([distance, distance > detail["cut"]])
        for k in bounds.METHODS:
            radii = bounds.widths(rows, params, k)
            items.extend(radii[v] for v in bounds.RULES)
        joint = []
        if use:
            joint = list(params["joint"])
            for key in joint:
                q = params["joint"][key]
                v = (
                    (7 * q, 12 * q)
                    if key == "constant"
                    else (q * bounds.scale(rows, params["scale"]), 12 * q)
                    if key == "scaled"
                    else q
                )
                items.extend(np.broadcast_to(k, (len(rows),)) for k in v)
        expected = np.column_stack(items)
        got = run(rows, models, joint)
        if expected.shape != got.shape or not np.allclose(
            expected, got, rtol=0, atol=3e-10
        ):
            raise ValueError("Point, support or radius mismatch")
        print(
            "Verified",
            len(rows),
            "rows of",
            len(models),
            "models with distances, flags and",
            len(items) - 3 * len(models),
            "radii",
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    compare(p.parse_args().folder)
