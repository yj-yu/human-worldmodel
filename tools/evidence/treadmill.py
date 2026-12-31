"""Aggregate checks on the public NHANES submaximal treadmill component.

Study design, caveats and reproduction in README.md. No identifiers or
participant-level results leave the process. This estimates engineering
error conditional on the assigned treadmill settings. Not a population estimate.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess

import numpy as np
import pandas as pd

DYNAMICS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
HASHES = {
    "BPX": "ab99dc870f4d5fbec80642ad4b72bde73cb50d0ae630f01c9e74de5a309759f4",
    "BPX_B": "d4214e708ccd12816a00e681f310e1e0eca14ac933c3b1cab21b1e000b871ad8",
    "BPX_C": "4df5a7dbd9e3b882b34ad516e80d09abbd0688a46d011711e7f9cdecf53ece36",
    "CVX": "56085d2ea88e6440db3c1fa61db8daef5a1b393f4ffe28fa0031ce7fc3a5af89",
    "CVX_B": "0335e28e78ce7ff1ef1ac114d9b71bbf65cea1eeca79c7a937574a398363f898",
    "CVX_C": "c082843f02a1d64551c270c67efe296d9127a229aefbb21820e0a2b06bad254a",
    "DEMO": "a17bd1ebfd6007b8dc93f16259cb090678eb6c467a39363b7e932bba15febf89",
    "DEMO_B": "6458dc2307cee244ab6ba26f70ec78c7b842ffc68e668bc43f0ab6b9737937d9",
    "DEMO_C": "2a2fdb88263337bfa06f0516bfb419631595f0a0ee88fb96069bed13d1857c6f",
}
HR = ["CVDWHR", "CVDS1HR", "CVDS2HR"]
SPEED = ["CVAWS1", "CVDS1S", "CVDS2S"]
GRADE = ["CVAWG1", "CVDS1G", "CVDS2G"]
DURATION = ["CVDWTIM", "CVDS1TIM", "CVDS2TIM"]
PROFILE = ["RIDAGEYR", "BPXPLS", "CVDVOMAX"]
RECOVERY_HR = ["CVDR1HR", "CVDR2HR"]
RECOVERY_TIME = ["CVDR1TIM", "CVDR2TIM"]
COOL_SPEED = 2 * 1.609344  # 2 mph, 0%, NHANES CV manual Appendix J


def cohort(
    directory: Path, suffix: str, *, recovery: bool = False, with_cuff: bool = False
) -> pd.DataFrame:
    def read(stem, columns):
        key = stem + suffix
        path = directory / (key + ".xpt")
        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != HASHES[key]:
                raise ValueError("Unexpected NHANES version for " + key)
        table = pd.read_sas(path, format="xport").set_index("SEQN")[columns]
        if not table.index.is_unique:
            raise ValueError("Repeated exam key")
        return table

    # CVDVOMAX is the non-exercise prediction used to assign a protocol.
    # Never use CVDESVO2, derived from the pulse outcomes under study.
    extra = RECOVERY_HR + RECOVERY_TIME if recovery else []
    x = read("CVX", HR + SPEED + GRADE + DURATION + ["CVDVOMAX"] + extra)
    x = x.join(read("DEMO", ["RIDAGEYR"])).join(read("BPX", ["BPXPLS"])).dropna()
    x = x[x.RIDAGEYR.between(18, 49) & x.BPXPLS.between(40, 105) & x.CVDVOMAX.between(18, 85)]
    x = x[(x[DURATION] == [2, 3, 3]).all(axis=1)].copy()
    if recovery:
        x = x[x[RECOVERY_TIME].eq(1).all(axis=1)].copy()
    x[SPEED] = x[SPEED].round(1) * 1.609344
    x[GRADE] = x[GRADE].round(1)
    if not (x[SPEED].ge(2) & x[SPEED].le(6.5)).all().all() or not (
        x[GRADE].ge(0) & x[GRADE].le(15)
    ).all().all():
        raise ValueError("Outside walking model bounds")
    if with_cuff:
        # Extra columns must never change the pulse cohort or row order. Bind
        # measurements here, before removing the within-cycle examination key.
        if not recovery:
            raise ValueError("Cuff update requires the recovery protocol")
        cuff = read("CVX", [HR[-1], *RECOVERY_HR, "CVDS2SY", "CVDR1SY", "CVDR2SY"])
        pulse = [HR[-1], *RECOVERY_HR]
        if not x[pulse].equals(cuff.loc[x.index, pulse]):
            raise ValueError("Inconsistent cuff and pulse records")
        x = x.join(cuff.drop(columns=pulse)).join(read("DEMO", ["RIAGENDR"]))
    return x.reset_index(drop=True)


def predict(rows: pd.DataFrame) -> dict[str, np.ndarray]:
    """Feed actual three-stage protocols to the production solver."""
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const samples=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const results=samples.map(([age,hr,fitness,w,s1,s2,g0,g1,g2,warm])=>{
      const full=[w,s1,s2].map((amount,i)=>D.makeEvent('walk',[0,2,5][i],
          {amount,grade:[g0,g1,g2][i],duration:i===0?2:3}));
      const sample=(person,list) => {
        const r=D.plan(person,list,8);
        return [2,5,8].map(t=>r.data.hr[t]);
      };
      const walkReading={speed:w,slope:g0,pulse:warm};
      return [
        sample({age,hr,fitness},full),
        sample({age,hr},full),
        sample({age,hr,fitness},full.map(e=>({...e,grade:0}))),
        sample({age,hr,fitness,walkReading},full),
        sample({age,hr,walkReading},full),
      ];
    });
    process.stdout.write(JSON.stringify(results));
    """
    proc = subprocess.run(
        ["node", "-e", script, str(DYNAMICS)],
        input=json.dumps(rows[PROFILE + SPEED + GRADE + [HR[0]]].to_numpy().tolist(), allow_nan=False),
        check=True, capture_output=True, text=True, timeout=60,
    )
    y = np.array(json.loads(proc.stdout))
    paths = ["profile", "fixed_fitness", "level", "adjusted", "adjusted_fixed_fitness"]
    return {k: y[:, i] for i, k in enumerate(paths)}


def score(x: pd.DataFrame, stage_centers: np.ndarray, changes: np.ndarray) -> dict:
    reference = x[HR].to_numpy()
    results = predict(x)
    results["flat"] = np.broadcast_to(x.BPXPLS.to_numpy()[:, None], reference.shape)
    results["stage_median"] = np.broadcast_to(stage_centers, reference.shape)
    # The warm-up outcome was used by the individual correction. Restrict
    # all comparisons involving this reading to subsequent stages.
    results["warm_plus_median"] = np.column_stack([reference[:, 0], reference[:, :1] + changes])
    results["profile_after_warm"] = results["profile"]
    results["fixed_after_warm"] = results["fixed_fitness"]
    report = dict(n=len(x), observed=reference.mean(axis=0).round(2).tolist())
    for label, pred in results.items():
        err = pred - reference
        if label.startswith("adjusted") or "warm" in label:
            err = err[:, 1:]
        report[label] = dict(
            mae=float(np.abs(err).mean().round(2)),
            by_stage=np.abs(err).mean(axis=0).round(2).tolist(),
            bias=err.mean(axis=0).round(2).tolist(),
            rmse=float(np.sqrt(np.mean(err**2)).round(2)),
            p90=float(np.quantile(np.abs(err), .9).round(2)),
        )
    return report


def recovery_traces(x: pd.DataFrame) -> np.ndarray:
    """Scheduled pulses at the switch, +60 and +120, before any recovery readings."""
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const {samples, speed}=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const cool=D.makeEvent('walk',8,{amount:speed,duration:2});
    const results=samples.map(([age,hr,fitness,w,s1,s2,g0,g1,g2,warm])=>{
      const stages=[w,s1,s2].map((amount,i)=>D.makeEvent('walk',[0,2,5][i],
          {amount,duration:i===0?2:3,grade:[g0,g1,g2][i]}));
      const active=stages.concat(cool);
      const pulse=(p,schedule)=>Array.from(D.plan(p,schedule,10).data.hr.slice(8));
      const p={age,hr,fitness};
      const walkReading={speed:w,slope:g0,pulse:warm};
      return [pulse(p,stages),pulse(p,active),pulse({...p,walkReading},active)];
    });
    process.stdout.write(JSON.stringify(results));
    """
    features = x[PROFILE + SPEED + GRADE + [HR[0]]].to_numpy().tolist()
    proc = subprocess.run(
        ["node", "-e", script, str(DYNAMICS)],
        input=json.dumps({"samples": features, "speed": COOL_SPEED}, allow_nan=False),
        check=True, capture_output=True, text=True, timeout=40,
    )
    return np.array(json.loads(proc.stdout))


def recovery_score(x: pd.DataFrame) -> dict:
    """Score 50 s and 110 s into the level cooldown for complete tests.

    Both scheduled predictions are independent of recovery readings. The
    last exercise heart rate enters the descriptive no-change baseline only.
    """
    traces = recovery_traces(x)
    seen = x[RECOVERY_HR].to_numpy()
    result = {"n": len(x), "speed": COOL_SPEED, "seconds": [50, 110]}

    def report(y):
        err = y - seen
        return dict(
            mae=float(np.abs(err).mean().round(2)),
            stage_mae=np.abs(err).mean(axis=0).round(2).tolist(),
            bias=err.mean(axis=0).round(2).tolist(),
        )

    last = x[[HR[-1]]].to_numpy()
    result["unchanged"] = report(last)
    result["observed"] = np.median(seen, axis=0).round(2).tolist()
    result["observed_drop"] = np.mean(last - seen, axis=0).round(2).tolist()
    for i, mode in enumerate(("stop", "moving", "adjusted")):
        y = traces[:, i, :]
        # Each endpoint reading is captured at :50 in the manual, section
        # 3.9.10. Interpolate only the simulation, never a recorded pulse.
        pred = (y[:, :2] + 5 * y[:, 1:]) / 6
        result[mode] = dict(
            **report(pred),
            median=np.median(pred, axis=0).round(2).tolist(),
            minute_mae=float(np.abs(seen - y[:, 1:]).mean().round(2)),
            predicted_drop=np.mean(y[:, :1] - pred, axis=0).round(2).tolist(),
        )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--evaluate", action="store_true", help="Also evaluate 2003–04")
    options = parser.parse_args()
    training = pd.concat([cohort(options.directory, suffix) for suffix in ("", "_B")], ignore_index=True)
    centers = training[HR].median(axis=0).to_numpy()
    signals = training[HR].to_numpy()
    changes = np.median(signals[:, 1:] - signals[:, :1], axis=0)
    print("Development medians and warm-up differences", centers, changes)
    print("Development 1999–02", json.dumps(score(training, centers, changes)))
    recovery = pd.concat([cohort(options.directory, s, recovery=True) for s in ("", "_B")], ignore_index=True)
    print("Active recovery 1999–02", json.dumps(recovery_score(recovery)))
    if options.evaluate:
        print("Active recovery 2003–04", json.dumps(recovery_score(cohort(options.directory, "_C", recovery=True))))
        print("Evaluation 2003–04", json.dumps(score(cohort(options.directory, "_C"), centers, changes)))
