"""Check offline interpolation against independent one-minute propagation.

Compare the actual Node/browser module after rounding and mass correction
with an exact-time matrix exponential on the same compressed mixture.
This cannot quantify systematic errors against people or other priors.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from . import exposure_paired as d

e, w = d.e, d.w
OUT = Path(__file__).with_suffix(".json")
FIELDS = (*w.NAMES, "plasma")
SCRIPT = r"""
for (const k of ['data','flow','routes_data','paired_data','routes','paired'])
   require('./hwm_exposure_'+k+'.js');
const S=globalThis.HWMStudio, D=S.ExposurePairedData;
const key=process.argv[1], model=S.ExposurePaired.create(key,process.argv[2]);
const read=r=>[...D.fields.slice(0,-4).map(k=>r.mass[k]),...r.flows,r.sample.plasma];
const rows=[];
for (let i=0;i<=model.through*60;i++){
    const t=model.at(i/60);
    rows.push([read(t.alone),read(t.together)]);
}
console.log(JSON.stringify({start: model.minHour, rows}));
"""


def browser(key, mode):
    if key not in d.PAIRS.values() or mode not in d.MODES:
        raise ValueError("Invalid pair or panel")
    v = json.loads(
        subprocess.check_output(
            ["node", "-e", SCRIPT, key, mode], text=True, cwd=d.ASSET.parent
        )
    )
    return float(v["start"]), np.asarray(v["rows"], dtype=float)


def minutes(paths, weights, mg, stop):
    """Accumulate all states and weighted local outflows before reporting."""
    from scipy.linalg import expm

    transition = np.stack([expm(e.r.r.generator(p) / 60) for p in paths])
    n = len(paths)
    ticks = stop * 60 + 1
    flow = w.flow_weights(paths)
    state = np.zeros((n, len(w.J)))
    state[:, 0] = np.asarray(weights) * mg
    masses = np.empty((ticks, len(w.J)))
    rates = np.empty((ticks, 4))
    i, j, k, h = map(w.J.get, ("artery", "kidney", "liver", "new_liver"))
    for t in range(ticks):
        masses[t] = state.sum(axis=0)
        rates[t] = [
            flow[0] @ state[:, i],
            flow[1] @ state[:, j],
            flow[2] @ state[:, j],
            flow[3] @ (state[:, k] + state[:, h]),
        ]
        if t < ticks - 1:
            state = np.einsum("ij,ijk->ik", state, transition)
    if masses.min() < -1e-9 or abs(masses.sum(axis=1) - mg).max() > 1e-7:
        raise ArithmeticError("Invalid shadow replay")
    mass = np.array(
        [list(paths[0].ledger(row).values()) for row in np.maximum(masses, 0)]
    )
    plasma = masses[:, w.J["vein"]] * 1000 / paths[0].capacity()["vein"]
    return np.column_stack((mass, rates, plasma))


def differences(sample, truth, start):
    if (
        sample.shape != truth.shape
        or truth.shape[1:] != (2, len(FIELDS))
        or not np.isfinite(sample).all()
    ):
        raise ValueError("Check shadow and browser shapes")
    first = int(np.ceil(start * 60))

    def ratio(v):
        return v[first:, 1, -1] / v[first:, 0, -1]

    delta = abs(sample - truth)
    errors = abs(ratio(sample) - ratio(truth))
    if not np.isfinite(errors).all():
        raise ArithmeticError("Check ratio")

    def peak(x, shift=0):
        j = int(np.argmax(x))
        return {"max": float(x[j]), "minute": j + shift}

    return {
        "minutes": len(sample),
        "ratio": peak(errors, first),
        "alone": {k: peak(delta[:, 0, j]) for j, k in enumerate(FIELDS)},
        "together": {k: peak(delta[:, 1, j]) for j, k in enumerate(FIELDS)},
    }


def run():
    report = {}
    data = d.m.inputs()
    for meal in ("fed", "fast"):
        bank = e.pool([e.net(meal, seed) for seed in e.SEEDS])
        core = d.profiles(meal, e.SEEDS)
        for k, key in d.PAIRS.items():
            if data[k]["meal"] != meal:
                continue
            for mode in d.MODES:
                start, model = browser(key, mode)
                through = (len(model) - 1) // 60
                if through != (47 if k == "gem" else 48):
                    raise ValueError("Check the comparison window")
                actual = []
                for name in (k + "0", k):
                    v = data[name]
                    _, _, paths, weights, _ = d.mixture(v, bank, core, mode)
                    actual.append(minutes(paths, weights, v["mg"], through))
                row = differences(model, np.stack(actual, axis=1), start)
                print(key, mode, row["ratio"], row["together"]["plasma"], flush=True)
                report[key + "/" + mode] = row
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    dest.write_text(
        json.dumps(w.simplify(run(), n=12), indent=2, allow_nan=False) + "\n"
    )
