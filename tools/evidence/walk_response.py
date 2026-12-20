"""Does a better level oxygen estimate also improve downstream outcomes?

Unfitted comparisons after ec4f7d9. See WALKING.md for repeated cohorts,
scheduled windows, model assumptions, citations and units.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import math
import subprocess
from pathlib import Path

import breath_volume
import gas_exchange
from cadence import score
from ergometry import DYNAMICS, verify

YOUNG = (
    "12966_2021_1096_MOESM1_ESM.csv",
    "0e7bb2440e083334f6af98d9179bfb007e031081a7d94c952a5e3865d36be456",
)
OLDER = (
    "12966_2023_1543_MOESM2_ESM.xlsx",
    "6f66f992e996224f480678b3a348b466e8109efd5994a3ac3d8f3ebe3cbebec7",
)
KEYS = ["hr", "oxygen", "breaths", "ventilation", "tidal"]


def solve(rows, paired=False):
    js = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const {rows,paired,keys} = JSON.parse(require("fs").readFileSync(0,"utf8"));
    const window = y => paired
        ? (y[4]+2*y[5]+y[6])/4-y[0]
        : (y[2]+23*y[3]+31*y[4]+9*y[5])/64;
    console.log(JSON.stringify(rows.map(({age,hr,mass,v}) => {
        return [false,true].map(levelCost=>{
          const evt = D.makeEvent("walk",0,{duration:paired?6:5,amount:v,levelCost});
          const {data}=D.plan({age,hr,mass,fitness:44},[evt],evt.duration);
          return keys.map(k=>window(data[k]));
        });
    })));
    """
    result = subprocess.run(
        ["node", "-e", js, str(DYNAMICS)],
        input=json.dumps(
            {"rows": rows, "paired": paired, "keys": KEYS}, allow_nan=False
        ),
        capture_output=True,
        text=True,
        check=True,
        timeout=90,
    )
    return json.loads(result.stdout)


def evaluate(frame, metric):
    return {
        "n": int(frame.ID.nunique()),
        "bouts": len(frame),
        **score(frame, metric, "model", "baseline"),
    }


def coherent(frame):
    # Fail closed on ambiguous repeated codes. Check *before* dropping
    # any stages. Do not reassign rows based on the other fields.
    cols = ["Age_years", "HeightCMAvg", "WeightKGAvg", "RestHR_bpm"]
    groups = frame.groupby("ID")
    stable = (groups[cols].nunique(dropna=False) == 1).all(axis=1)
    ordered = groups.TreadmillSpeed_MPH.apply(
        lambda speeds: sorted(speeds) == [0.5 * (i + 1) for i in range(len(speeds))]
    )
    return set(stable[stable & ordered].index)


def row_error(df):
    return {
        "bouts": len(df),
        "reference": round(float((df.baseline - df.HR_bpm).abs().mean()), 2),
        "mae": round(float((df.model - df.HR_bpm).abs().mean()), 2),
        "bias": round(float((df.model - df.HR_bpm).mean()), 2),
    }


def adults(directory):
    import pandas as pd

    a = pd.read_csv(io.BytesIO(verify(directory / YOUNG[0], YOUNG[1])))
    b = pd.read_excel(io.BytesIO(verify(directory / OLDER[0], OLDER[1])))
    required = ["ID", "TreadmillSpeed_MPH", "Age_years", "HR_bpm", "RestHR_bpm"]
    good = coherent(b)
    if (
        (
            a.groupby("ID")[
                ["Age_years", "HeightCMAvg", "WeightKGAvg", "RestHR_bpm"]
            ].nunique()
            > 1
        )
        .any()
        .any()
    ):
        raise ValueError("Check young group codes")
    a["consistent"] = True
    b["consistent"] = b.ID.isin(good)
    required.append("consistent")
    df = pd.concat([a[required], b[required]], ignore_index=True).dropna()
    df = df[
        df.TreadmillSpeed_MPH.between(1, 4)
        & df.Age_years.between(21, 80)
        & df.RestHR_bpm.between(40, 105)
        & (df.HR_bpm > 0)
    ].copy()
    df["v"] = df.TreadmillSpeed_MPH * 1.609344
    samples = solve(
        [
            {"age": p.Age_years, "hr": p.RestHR_bpm, "v": p.v, "mass": 72}
            for p in df.itertuples()
        ]
    )
    df["baseline"] = [s[0][0] for s in samples]
    df["model"] = [s[1][0] for s in samples]
    result = []
    for lo in (21, 41, 61):
        frame = df[df.Age_years.between(lo, lo + 19) & df.consistent]
        if frame.duplicated(["ID", "v"]).any():
            raise ValueError("Duplicate workload")
        result.append({"minAge": lo, **evaluate(frame, "HR_bpm")})
    return result, {
        "coherent": len(good),
        "codes": int(b.ID.nunique()),
        **row_error(df[df.Age_years >= 61]),
    }


def free(agh):
    import pandas as pd

    volume = {uid: d for uid, _, _, d in breath_volume.walk(agh)}
    rows = []
    inputs = []
    with (agh / "participants.csv").open(encoding="utf-8-sig", newline="") as f:
        for p in csv.DictReader(f):
            uid = p["subject_id"]
            before, after = [
                gas_exchange.observations(agh / f"{uid}_{k}_spirometry.csv")
                for k in gas_exchange.PROTOCOLS
            ]
            valid = 40 <= before["hr"] <= 105
            inputs.append(
                {
                    "age": 35,
                    "hr": before["hr"] if valid else 60,
                    "mass": float(p["body_mass_kg"]),
                    "v": float(p["preferred_speed_km_h"]),
                }
            )
            delta = {k: after[k] - before[k] for k in gas_exchange.METRICS}
            if not valid:
                delta["hr"] = math.nan
            rows.append({"ID": uid, **delta, **volume[uid]})
    result = solve(inputs, True)
    summary = {}
    for k, key in enumerate(KEYS):
        frame = pd.DataFrame(
            [
                {
                    "ID": row["ID"],
                    key: row[key],
                    "baseline": model[0][k],
                    "model": model[1][k],
                }
                for row, model in zip(rows, result, strict=True)
                if math.isfinite(row[key])
            ]
        )
        summary[key] = evaluate(frame, key)
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("agh", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    primary, rows = adults(args.directory)
    report = {"age": primary, "olderRows": rows, "agh": free(args.agh)}
    for name, data in report.items():
        print(name, data)
    js = (
        "// CADENCE-Adults and AGH, CC BY 4.0. See tools/evidence/WALKING.md for methods and attribution.\n"
        "(globalThis.HWMStudio ||= {}).WalkResponse = "
        + json.dumps(report, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    path = DYNAMICS.with_name("hwm_walk_response.js")
    if args.check:
        if js != path.read_text():
            raise SystemExit("New downstream results")
    else:
        path.write_text(js)
