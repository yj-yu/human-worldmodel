"""Check the browser's local virtual-patient calculations against SciPy.

The Node subprocess generates synthetic data only. It sends each simulated
profile, latent effects and concentrations in memory to this process for
an independent recomputation. The command reports maximum errors only.
No input from the clinical profiles is accepted.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np

from human_worldmodel.trials import dapa_disposition as pk
from human_worldmodel.trials import kinetic_assay, kinetic_update

from . import cohort_kinetic_plan as plan

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
SCRIPT = """
for (const key of ['data','engine','disposition','draws'])
    require('./hwm_trial_'+key+'.js');
const B=HWMStudio.TrialDraws,n=Number(process.argv[1]),
      frame=JSON.parse(process.argv[2]);
const bank=B.allocate(n);
B.generate(bank,frame,n);
B.finish(bank);
const data=Buffer.alloc(23*8*n);
let offset=0;
for(let i=0;i<n;i++){
 const q=frame??B.participant(i);
 for (const x of [q.age,q.weight,+q.female,q.crcl,...B.normals(i),...bank.cols.map(a=>a[i])]){
    data.writeDoubleLE(x,offset);
    offset+=8;
 }
}
const demo=frame??{age:40,weight:84.1,female:false,crcl:100};
const samples=[Array(5).fill(null)];
for(let i=0;i<6;i++){
   const a=B.example(demo,5332+i).labs.slice(0,5);
   samples.push(a,a.map((x,j)=>j===1||j===4?x:null));
}
samples.push([367,734,650,599,601]);
process.stdout.write(data);
process.stdout.write(JSON.stringify(samples.map(y=>[y,B.estimate(bank,y)])));
"""


def browser(n, profile=None):
    exe = shutil.which("node")
    if not exe:
        raise RuntimeError("Node required for the independent client calculation")
    binary = subprocess.run(
        [exe, "-e", SCRIPT, str(n), json.dumps(profile)],
        cwd=ASSETS,
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    x = np.frombuffer(binary, dtype="<f8", count=23 * n).reshape(n, 23)
    return x, json.loads(binary[23 * n * 8 :])


def verify(n=65536, profile=None):
    x, checks = browser(n, profile)
    out = []
    for j in range(0, n, 256):
        v = x[j : j + 256]
        base = pk.cohort(
            age=v[:, 0], kg=v[:, 1], female=v[:, 2].astype(bool), crcl_ibw=v[:, 3]
        )
        # Last two effects influence only metabolite kinetics.
        latent = np.column_stack((v[:, 4:14], np.zeros(len(v))))
        p = plan.apply(base, latent)
        out.append(
            pk.profile(
                p, plan.TIMES, history=plan.REGIMEN, convolution=plan.numeric.general
            ).plasma_ng_ml
        )
    ref = np.vstack(out)
    actual = x[:, 14:]
    error = float(abs(actual - ref).max())
    if error > 1e-7:
        raise ArithmeticError("Parent kinetics mismatch")
    # Test weighting and inversion on identical columns, to isolate
    # rounding differences at discontinuous empirical quantiles.
    worst = {"plasma": error, "latent": 0.0, "reading": 0.0, "relative_ess": 0.0}
    for y, result in checks:
        indices = [i for i, a in enumerate(y) if a is not None]
        if indices:
            cond = kinetic_update.condition(actual[:, indices], [y[i] for i in indices])
        else:
            cond = kinetic_update.Conditional(np.full(n, 1 / n), float(n), 1 / n)
        lab = kinetic_assay.measurement_interval(cond, actual[:, 5:])
        q = cond.quantiles(actual[:, 5:])
        if not indices:
            # Equal masses, use exact integer thresholds in both engines.
            q = np.quantile(
                actual[:, 5:], [0.1, 0.5, 0.9], axis=0, method="inverted_cdf"
            )
        worst["reading"] = max(
            worst["reading"], float(abs(lab.T - result["laboratory"]).max())
        )
        worst["latent"] = max(
            worst["latent"], float(abs(q.T - result["predictions"]).max())
        )
        worst["relative_ess"] = max(
            worst["relative_ess"], abs(result["ess"] / cond.effective_n - 1)
        )
    if (
        worst["reading"] > 2e-5
        or worst["latent"] > 1e-8
        or worst["relative_ess"] > 1e-8
    ):
        raise ArithmeticError(worst)
    return worst


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--quick", action="store_true")
    args = cli.parse_args()
    for case in [
        None,
        {"age": 40, "weight": 84.1, "female": False, "crcl": 100},
        {"age": 68, "weight": 57, "female": True, "crcl": 30},
    ]:
        size = 256 if args.quick else plan.N
        print(size, case, verify(size, case), flush=True)
