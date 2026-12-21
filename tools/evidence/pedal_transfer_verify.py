"""Replay every held-out transfer through Node. Never write observation files."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

if __package__:
    from . import pedal as P
    from . import pedal_transfer as T
else:
    import pedal as P
    import pedal_transfer as T

CHECK = r"""
'use strict';
const readline=require('node:readline');
for(const file of ['pedal_data','pedal_model','pedal_transfer_data','pedal_transfer']){
    require('./hwm_'+file+'.js');
}
const S=globalThis.HWMStudio;
const learn=S.PedalLearning.learn;
const input=readline.createInterface({input:process.stdin});
input.on('line',line=>{
    const {reference,groups,target,weights}=JSON.parse(line);
    const out=Buffer.alloc(groups.length*360*5*8);
    let p=0;
    for(const g of groups){
        const obs=g.map(k=>reference[k]);
        const predict=slopes=>learn(obs,weights,slopes).predict(target[1],target[0]);
        const a=predict(true),fixed=predict(false);
        if(a.used)throw new RangeError('Leaked target');
        for(const f of [a.population,a.copy,a.carry,fixed.adaptive,a.adaptive]){
            for(let i=0;i<360;i++){
                out.writeDoubleLE(f(i*Math.PI/180),p);
                p+=8;
            }
        }
    }
    process.stdout.write(out);
});
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    data = P.moments(args.directory / "knee.csv")
    final = T.fit(data, np.ones(len(data.rider), bool))
    peak = np.zeros(len(T.METHODS))
    count = 0
    export_max = 0.0
    with subprocess.Popen(
        ["node", "-e", CHECK],
        cwd=P.ASSET.parent,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    ) as child:
        try:

            def run(target, model, refs, groups):
                packet = {
                    "reference": {
                        s: {
                            "rpm": P.SETTINGS[s][0],
                            "watts": P.SETTINGS[s][1],
                            "moment": v.tolist(),
                        }
                        for s, v in refs.items()
                    },
                    "groups": [s for s, _ in groups],
                    "target": P.SETTINGS[target],
                }
                if model is not None:
                    packet["weights"] = model.encode()
                child.stdin.write(
                    (json.dumps(packet, allow_nan=False) + "\n").encode("utf8")
                )
                child.stdin.flush()
                size = (len(groups), len(T.METHODS), 360)
                reply = child.stdout.read(8 * int(np.prod(size)))
                actual = np.frombuffer(reply, dtype="<f8").reshape(size)
                fit = model or final
                expected = np.stack([fit.forecasts(target, s, v) for s, v in groups])
                difference = np.abs(expected - actual)
                if not np.isfinite(difference).all():
                    raise ValueError("Nonfinite result")
                return difference.max(axis=(0, 2))

            for _, s, _, model, refs in T.folds(data):
                groups = list(T.choices(refs, 1)) + list(T.choices(refs, 2))
                peak = np.maximum(peak, run(s, model, refs, groups))
                # Also compare the rounded all-data browser artifact to
                # the all-data fit. These are numerical checks only.
                export_max = max(export_max, float(run(s, None, refs, groups).max()))
                count += len(groups)
        finally:
            child.stdin.close()
        if child.wait(timeout=60):
            raise ValueError("Node failed")
    print("Choices", count, "point forecasts per method", count * 360)
    print(
        "Held-out maximum per method", dict(zip(T.METHODS, peak.tolist(), strict=True))
    )
    print("Full precision to exported model", export_max)
    if peak.max() > 1e-8 or export_max > 1e-3:
        raise ValueError("Pedal update parity")


if __name__ == "__main__":
    main()
