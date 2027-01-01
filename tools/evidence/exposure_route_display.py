"""Compare every selectable minute with direct matrix propagation.

Offline numerical verification, independent of the JavaScript interpolation.
This does not measure uncertainty in the physiological model or clinical error.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np

from . import exposure_routes as w

OUT = Path(__file__).with_suffix(".json")
# Each group has a common dose, clock, eGFR and early input panel.
CLOCK = (0, 1, 2, 4, 6, 12, 24)
COLUMNS = (
    "plasma_ng_ml",
    "recovered_percent",
    "kidney_mg",
    "excretion_mg_h",
    "storage_mg_h",
    "liver_mg",
    "fat_mg",
    "muscle_mg",
    "retained_mg",
    "inflow_mg_h",
    "outflow_mg_h",
    "other_mg_h",
)
BROWSER = """
for (const suffix of ['exposure_data','exposure_flow','specimen','exposure_routes_data','exposure_routes'])
 require('./hwm_'+suffix+'.js');
const R=globalThis.HWMStudio.ExposureRoutes;
const out={};
for(const [k,v] of Object.entries(R.profiles)){
 for(const mode of Object.keys(v.models)){
   const m=R.measure(k,mode);
   out[k+'/'+mode]=Array.from({length:60*m.horizon+1},(_,i)=>{
     const r=m.at(i/60),z=r.mass,f=r.flows;
     return [r.sample.plasma,r.percent,z.kidney,f[2],r.net,z.liver,z.fat,z.muscle,r.retained,f[0],f[1],f[3]];
   });
 }
}
console.log(JSON.stringify(out));
"""


def runs():
    records = json.loads(w.ASSET.read_text().split(" = ", 1)[1].rstrip(";\n"))
    batches = defaultdict(list)
    for key, row in records["profiles"].items():
        for name, d, _, _ in w.variants(key, row):
            hour = int(name[5:]) if name.startswith("urine") else 0
            collect = (
                (hour, dict(row["urine"])[hour], w.p.WIDTH[hour]) if hour else None
            )
            target = d.get("target")
            mode = "fixed" if target is not None else "varied" if hour else name
            blood = [dict(row["plasma"])[i] for i in (1, 2, 6)]
            method = (
                row["events"],
                mode,
                row.get("egfr", 100.0),
                row["through"],
                target,
            )
            batches[method].append((key + "/" + name, row["mg"], blood, collect))
    return batches


def direct(method, group, order=3):
    """Fit at the input times, then replay the 24 states at a one-minute step."""
    events, mode, egfr, hours, target = method
    base = w.p.design(
        events,
        "linked" if mode == "renal" else mode,
        CLOCK,
        egfr,
        "renal" if mode == "renal" else "power",
        center=target / (egfr / 100) if target is not None else w.p.CENTER,
        order=order,
    )
    weights = []
    doses = []
    for _, mg, blood, collection in group:
        fit = base.infer(mg, blood, collection)
        weights.append(mg * fit.prob * fit.mean)
        doses.append(mg)
    after = np.array(weights)
    paths = base.candidates
    # Compute exponentials at 1/60 h. No access to the precomputed trajectories.
    t = np.array([w.r.matrix(v, 1.0 / 60) for v in paths])
    x = np.zeros(t.shape[:2])
    x[:, 0] = 1
    n = 60 * int(hours) + 1
    out = np.empty((len(group), n, len(COLUMNS)))
    if events > 1:
        day = np.linalg.matrix_power(t, 1440)
        for _ in range(events - 1):
            x = np.einsum("bi,bij->bj", x, day)
            x[:, 0] += 1
    capacity = paths[0].capacity()["vein"]
    flux = after[:, None, :] * w.flow_weights(paths)[None, :, :]
    # Start the new collection on each path before averaging. Subtracting
    # the results of a matrix-vector and a matrix-matrix product can leave
    # a spurious nonzero first sample after prior events on some BLAS builds.
    initial = x[:, w.J["urine"]].copy()
    live = [w.J[s] for s in w.r.STATES if s not in w.r.SINK and w.J[s] >= 3]
    for i in range(n):

        def field(k, state=x):
            return state[:, w.J[k]]

        total = after @ x

        def amount(k, mean=total):
            return mean[:, w.J[k]]

        delivered = flux[:, 0] @ field("artery")
        returned = flux[:, 1] @ field("kidney")
        released = flux[:, 2] @ field("kidney")
        other = flux[:, 3] @ (field("liver") + field("new_liver"))
        out[:, i, :] = np.array(
            [
                1000 * amount("vein") / capacity,
                100 * (after @ (field("urine") - initial)) / doses,
                amount("kidney"),
                released,
                delivered - returned - released,
                amount("liver") + amount("new_liver"),
                amount("fat"),
                amount("muscle") + amount("segment") + amount("store"),
                total[:, live].sum(axis=1),
                delivered,
                returned,
                other,
            ]
        ).T
        x = np.einsum("bi,bij->bj", x, t)
    if not np.isfinite(out).all() or abs(x.sum(axis=1) - events).max() > 1e-7:
        raise ArithmeticError("Propagation")
    return {desc[0]: a for desc, a in zip(group, out, strict=True)}


def evaluate(ref):
    data = json.loads(
        subprocess.run(
            ["node", "-e", BROWSER],
            cwd=w.ASSET.parent,
            stdout=subprocess.PIPE,
            text=True,
            check=True,
        ).stdout
    )
    if set(data) != set(ref):
        raise ValueError("Missing comparisons")
    summary = {}
    errors = {key: np.abs(np.asarray(data[key]) - ref[key]) for key in ref}
    for i, col in enumerate(COLUMNS):
        worst, key, minute = max(
            (float(e[:, i].max()), k, int(np.argmax(e[:, i])))
            for k, e in errors.items()
        )
        avg = np.mean(np.concatenate([e[:, i] for e in errors.values()]))
        summary[col] = {
            "mae": avg,
            "max": worst,
            "case": key,
            "minute": minute,
            "direct": ref[key][minute, i],
            "display": data[key][minute][i],
        }
    return w.simplify(
        {
            "methods": len(ref),
            "minutes": sum(len(z) for z in ref.values()),
            "errors": summary,
        },
        10,
    )


def compute():
    ref = {}
    batches = runs()
    for j, (method, group) in enumerate(batches.items(), 1):
        ref.update(direct(method, group))
        print(j, len(batches), len(ref), flush=True)
    return ref


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    result = evaluate(compute())
    args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(result)
