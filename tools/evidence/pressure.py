"""Evaluate walking systolic response on fixed treadmill stages.

Only exposure settings, resting measurements and age enter. No exercise
heart rates, VO₂max estimated from exercise, or post-exercise information.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
import treadmill as tm

PREFIX = ["CVDW", "CVDS1", "CVDS2"]
REC = ["CVDR1", "CVDR2"]
SBP = [s + "SY" for s in PREFIX]
DBP = [s + "DI" for s in PREFIX]
COOL = [s + "SY" for s in REC]
REST = [f"BPX{k}{j}" for k in ("SY", "DI") for j in (2, 3)]


def load(directory, suffix):
    def read(stem, columns):
        name = stem + suffix
        source = directory / (name + ".xpt")
        with source.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != tm.HASHES[name]:
                raise ValueError(f"Unexpected data for {name}")
        table = pd.read_sas(source, format="xport").set_index("SEQN")[columns]
        if not table.index.is_unique:
            raise ValueError(f"Duplicate exam key in {name}")
        return table

    x = read(
        "CVX", SBP + DBP + COOL + tm.SPEED + tm.GRADE + tm.DURATION + tm.RECOVERY_TIME
    )
    x = x.join(read("BPX", REST)).join(read("DEMO", ["RIDAGEYR", "RIAGENDR"]))
    x = x[x.RIDAGEYR.between(18, 49) & (x[tm.DURATION] == [2, 3, 3]).all(axis=1)].copy()
    x["sbp"] = x[REST[:2]].mean(axis=1, skipna=False)
    x["dbp"] = x[REST[2:]].mean(axis=1, skipna=False)
    x = x[
        x.sbp.between(90, 155) & x.dbp.between(45, 100) & ((x.sbp - x.dbp) >= 15)
    ].copy()
    x = x.dropna(subset=tm.SPEED + tm.GRADE)
    x[tm.SPEED] = x[tm.SPEED].round(1) * 1.609344
    x[tm.GRADE] = x[tm.GRADE].round(1)
    if (
        not ((x[tm.SPEED] >= 2) & (x[tm.SPEED] <= 6.5)).all().all()
        or not ((x[tm.GRADE] >= 0) & (x[tm.GRADE] <= 15)).all().all()
    ):
        raise ValueError("Outside walking domain")
    return x.reset_index(drop=True)


def data(directory, cycles):
    return pd.concat([load(directory, s) for s in cycles], ignore_index=True)


def with_recovery(x):
    return (
        x[tm.RECOVERY_TIME].eq(1).all(axis=1) & x[COOL].gt(0).all(axis=1)
    ).to_numpy()


def development_coefficients(frame):
    """Least squares on estimated net MET, walk indicator and resting offset.

    Use only the five complete stages. The selected lag constants are
    exploratory, informed by the development responses including recovery.
    """
    x = frame[with_recovery(frame)]
    v = x[tm.SPEED].to_numpy()
    grade = x[tm.GRADE].to_numpy()
    net = (0.1 + 0.018 * grade) * v * 1000 / 210
    dur = [2, 3, 3, 1, 1]
    net = np.column_stack((net, np.full((len(x), 2), tm.COOL_SPEED * 100 / 210)))
    baseline = x.sbp.to_numpy()[:, None]

    # Fixed study windows during fitting. The simulator chooses the slower
    # decay when unloading from the exercise level.
    def lag(z):
        delta = 0
        cols = []
        for j, d in enumerate(dur):
            current = z[:, j]
            delta = current + (delta - current) * np.exp(-d / (1.25 if j < 3 else 3.5))
            cols.append(delta)
        return np.stack(cols, axis=1)

    on = lag(np.ones_like(net))
    design = np.stack([on, lag(net), on * (baseline - 115)], axis=-1)
    target = x[SBP + COOL].to_numpy() - baseline
    return np.linalg.lstsq(design.reshape(-1, 3), target.ravel(), rcond=None)[0]


def predictions(x):
    """Evaluate the same code that ships in the dashboard."""
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const samples=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const result=samples.map(([rest,v0,v1,v2,g0,g1,g2,warm])=>{
      const walk=(amount,at,grade,duration)=>D.makeEvent('walk',at,{amount,grade,duration});
      const test=[walk(v0,0,g0,2),walk(v1,2,g1,3),walk(v2,5,g2,3),
                  walk(2*1.609344,8,0,2)];
      const full=D.walkingPressure(rest,test,10);
      const flat=D.walkingPressure(rest,test.map(x=>({...x,grade:0})),10);
      const read=trace=>[2,5,8,9,10].map(t=>trace[t]);
      const staticRule=test.concat(test[3]).map(b=>rest+10*(D.demand(b)/3.5-1));
      const abrupt=D.walkingPressure(rest,test.slice(0,3),10);
      return [read(full), read(flat), staticRule, read(abrupt),D.afterWarmup(full,warm),Array.from(full)];
    });
    process.stdout.write(JSON.stringify(result));
    """
    rows = x[["sbp"] + tm.SPEED + tm.GRADE + [SBP[0]]].to_numpy().tolist()
    result = subprocess.run(
        ["node", "-e", script, str(tm.DYNAMICS)],
        input=json.dumps(rows, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    out = json.loads(result.stdout)
    return {
        name: np.array([r[i] for r in out])
        for i, name in enumerate(("model", "flat", "ten", "stop", "adjusted", "series"))
    }


def interval(diff):
    """Paired participant-level bootstrap. Stages stay together."""
    if not len(diff) or diff.ndim != 1 or not np.isfinite(diff).all():
        raise ValueError("Need one finite difference per participant")
    rng = np.random.default_rng(46023)
    reps = np.concatenate(
        [rng.choice(diff, (100, len(diff))).mean(axis=1) for _ in range(50)]
    )
    return [round(float(q), 2) for q in np.quantile(reps, [0.025, 0.975])]


def compare(obs, pred, ref):
    if not (obs.shape == pred.shape == ref.shape and obs.ndim == 2 and len(obs) > 0):
        raise ValueError("Paired stage arrays required")
    error = pred - obs
    a = np.abs(error)
    b = np.abs(ref - obs)
    difference = (a - b).mean(axis=1)

    def fmt(x):
        return round(float(x), 2)

    return {
        "n": len(obs),
        "mae": fmt(a.mean()),
        "bias": fmt(error.mean()),
        "p90": fmt(np.quantile(a, 0.9)),
        "ref": fmt(b.mean()),
        "improved": int(np.sum(difference < 0)),
        "difference": fmt(difference.mean()),
        "interval": interval(difference),
        "stages": [
            [fmt(arr[:, i].mean()) for arr in (obs, pred, error, a, b)]
            for i in range(obs.shape[1])
        ],
    }


def evaluate(x):
    eligible = len(x)
    x = x[x[SBP].gt(0).all(axis=1)].copy()
    valid = with_recovery(x)
    pred = predictions(x)
    y = x[SBP].to_numpy()
    yc = x.loc[valid, COOL].to_numpy()
    simulated = pred["model"][:, :3]

    def test(ref):
        return compare(y, simulated, pred[ref][:, :3])

    groups = {}
    for group, mask in (
        ("male", x.RIAGENDR == 1),
        ("female", x.RIAGENDR == 2),
        ("younger", x.RIDAGEYR < 35),
        ("older", x.RIDAGEYR >= 35),
    ):
        e = simulated[mask] - y[mask]
        groups[group] = [
            int(mask.sum()),
            round(float(e.mean()), 2),
            round(float(abs(e).mean()), 2),
        ]
    matched = x[DBP].gt(0).all(axis=1) & (x[DBP].to_numpy() < y).all(axis=1)
    d = x[matched]
    recorded = d[["dbp"] + DBP].to_numpy()
    return {
        "eligible": eligible,
        "vsTen": test("ten"),
        "vsLevel": test("flat"),
        "vsRest": compare(
            y, simulated, np.broadcast_to(x.sbp.to_numpy()[:, None], y.shape)
        ),
        "active": compare(yc, pred["model"][valid, 3:], pred["stop"][valid, 3:]),
        "warm": compare(y[:, 1:], pred["adjusted"], simulated[:, 1:]),
        "diastolic": {
            "n": len(d),
            "mean": recorded.mean(axis=0).round(2).tolist(),
            "sd": recorded.std(axis=0, ddof=1).round(2).tolist(),
            "unchanged": np.abs(recorded[:, 1:] - recorded[:, [0]])
            .mean(axis=0)
            .round(2)
            .tolist(),
        },
        "groups": groups,
    }


def framingham():
    """Secondary check at the published group means (Spartano et al. 2016).

    Two visits, same cohort. Do not pool participants with NHANES or infer
    individual errors. No settings were reported for the brief lead-in.
    """
    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const step=(at,mph,grade)=>D.makeEvent("walk",at,{amount:mph*1.609344,duration:3,grade});
    const protocol=[step(0,1.7,10),step(3,2.5,12)];
    const values=[114,121].map(rest=>{
      const y=D.walkingPressure(rest,protocol,6);
      // Halfway through stage 2. The target is constant from minute 3 to 6.
      return y[4]+(y[5]-y[4])*Math.expm1(-.5/1.25)/Math.expm1(-1/1.25);
    });
    process.stdout.write(JSON.stringify(values));
    """
    out = subprocess.run(
        ["node", "-e", script, str(tm.DYNAMICS)], capture_output=True, text=True, check=True
    )
    return [
        round(predicted - observed, 2)
        for predicted, observed in zip(json.loads(out.stdout), [151, 163], strict=True)
    ]


def public_summary(directory):
    """Holdout groups have at least 40 matched recovery records per workload."""
    frame = data(directory, ["_C"])
    scored = evaluate(frame)
    scored["framinghamDifferences"] = framingham()
    x = frame[frame[SBP].gt(0).all(axis=1) & with_recovery(frame)].reset_index(
        drop=True
    )
    fitted = predictions(x)["series"]
    result = []
    for settings, g in x.groupby(tm.SPEED + tm.GRADE):
        if len(g) < 40:
            continue
        obs = g[["sbp"] + SBP + COOL].to_numpy()
        series = fitted[g.index]
        error = abs(series[:, [0, 2, 5, 8, 9, 10]] - obs)
        result.append(
            {
                "n": len(g),
                "speed": [round(float(z), 6) for z in settings[:3]],
                "grade": [float(z) for z in settings[3:]],
                "mean": obs.mean(0).round(2).tolist(),
                "sd": obs.std(0, ddof=1).round(2).tolist(),
                "predicted": series.mean(0).round(2).tolist(),
                "mae": error.mean(0).round(2).tolist(),
            }
        )
    scored["protocols"] = sorted(result, key=lambda g: g["grade"][-1])
    return scored


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--holdout", action="store_true")
    args = parser.parse_args()
    table = data(args.directory, ["_C"] if args.holdout else ["", "_B"])
    if not args.holdout:
        print(
            "Training coefficients",
            development_coefficients(table[table[SBP].gt(0).all(axis=1)]),
        )
    print(json.dumps(evaluate(table), allow_nan=False))
