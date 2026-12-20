"""Compare step rates and steady walking demand with independent measurements.

See WALKING.md for the frozen split, protocol and source attribution.
Input paths are local. Only aggregate results enter Studio.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import subprocess
from collections import Counter
from pathlib import Path

from ergometry import DYNAMICS, verify

SOURCES = {
    "young": (
        "12966_2019_769_MOESM2_ESM.xls",
        "406216105434a4f6234a3b72556bdde5e8549b19bd4d239d0286976ce71c4e41",
        21,
        40,
    ),
    "middle": (
        "12966_2020_1045_MOESM1_ESM.csv",
        "4a4faf64af24d69c743ae880b02170df01dc26bf2f062d7107122df5a5a6de4c",
        41,
        60,
    ),
    "older": (
        "12966_2021_1199_MOESM1_ESM.csv",
        "552921af62c0726987ad697e903316243166ab22676e7751522ae5363ca5168a",
        61,
        85,
    ),
}
MANIFEST = "d2e302605b86e264bb7b0d710c7e19214cd5bf487d2f1c70170f9fae4961c147"
CADENCE = [4.658634257, 0.435702258, -0.060273130, -0.600792786]
NO_HEIGHT = [4.657365212, 0.433099863, -0.063650390]
LEVEL = [8.057678718, 0.089422669, 0.035996247]
FIXED_RATIO = 0.362232568
MIN_CELL = 10


def gait_manifest(directory):
    text = verify(directory / "SHA256SUMS.txt", MANIFEST).decode()
    return {
        path: value
        for value, path in (
            line.strip().split() for line in text.splitlines() if line.strip()
        )
    }


def gait_meta(directory, manifest):
    import pandas as pd

    name = "Dataset/subject-info.csv"
    body = pd.read_csv(
        io.BytesIO(verify(directory / name, manifest[name])),
        usecols=["Subject", "Age", "WEIGHT(kg)", "HEIGHT(mm)"],
    )
    # The five summary rows include swapped Min and Max age labels.
    body = body.loc[body.Subject.str.fullmatch(r"S\d+")].copy()
    if (
        len(body) != 59
        or not body.Subject.is_unique
        or not body.Age.between(20, 44).all()
    ):
        raise ValueError("Unexpected participant count or age")
    body["height"] = body["HEIGHT(mm)"] / 10
    body["weight"] = body["WEIGHT(kg)"] * 9.80665
    return body.set_index("Subject")


def treadmill(directory, group):
    import pandas as pd

    file, digest, low, high = SOURCES[group]
    raw = io.BytesIO(verify(directory / file, digest))
    df = (
        pd.read_excel(raw, engine="xlrd") if file.endswith(".xls") else pd.read_csv(raw)
    )
    df = df.rename(
        columns={
            "TreadmillSpeed_MPH": "mph",
            "Cadence_stepsmin": "cadence",
            "HeightCMAvg": "height",
            "VO2mlkgmin": "oxygen",
            "Age_years": "age",
        }
    )
    required = ["ID", "mph", "cadence", "height", "oxygen", "age"]
    if not df.age.between(low, high).all() or df.duplicated(["ID", "mph"]).any():
        raise ValueError("Check cohort and bout identities")
    identity = df.groupby("ID")[["age", "height", "WeightKGAvg"]].nunique(dropna=False)
    if df.ID.isna().any() or (identity != 1).any().any():
        raise ValueError("Demographic fields vary within a walking code")
    df = df.loc[df.mph.between(1, 4), required].dropna().copy()
    if not (df[["height", "cadence", "oxygen"]] > 0).all().all():
        raise ValueError("Invalid outcome")
    df["v"] = df.mph * 1.609344
    return df


def refit(data):
    import numpy as np

    if data.ID.nunique() != 76 or len(data) != 507:
        raise ValueError("Training cohort mismatch")
    v = data.v.to_numpy()
    count = data.groupby("ID").ID.transform("size").to_numpy()
    w = 1 / np.sqrt(count)
    x = np.log(v / 4)
    u = np.log(data.height.to_numpy() / 170)

    def fit(cols, y, expected):
        m = np.column_stack((np.ones(len(v)), *cols))
        co = np.linalg.lstsq(m * w[:, None], y * w, rcond=None)[0]
        if not np.allclose(co, expected, rtol=0, atol=5.01e-10):
            raise ValueError("Coefficients do not reproduce")

    fit([x, x * x, u], np.log(data.cadence), CADENCE)
    fit([x, x * x], np.log(data.cadence), NO_HEIGHT)
    fit([v**2, v**3], data.oxygen, LEVEL)
    ratio = v / 3.6 * 60 / (data.cadence * data.height / 100)
    if not math.isclose(
        ratio.groupby(data.ID).mean().mean(), FIXED_RATIO, rel_tol=0, abs_tol=5.01e-10
    ):
        raise ValueError("Reference step length changed")


def predict(df):
    import numpy as np

    # No identifiers, ages, weights or outcomes are sent to Node.
    js = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const rows = JSON.parse(require("fs").readFileSync(0,"utf8"));
    console.log(JSON.stringify(rows.map(([v,h])=>{
       const r=D.levelWalk(v,h);
       const acsm=D.demand({kind:'walk',amount:v,grade:0},72);
       return [r.cadence,r.oxygen,acsm];
    })));
    """
    raw = subprocess.run(
        ["node", "-e", js, str(DYNAMICS)],
        input=json.dumps(df[["v", "height"]].values.tolist(), allow_nan=False),
        capture_output=True,
        check=True,
        text=True,
        timeout=30,
    )
    out = df.copy()
    out[["spm", "demand", "acsm"]] = np.asarray(json.loads(raw.stdout))
    x = np.log(out.v / 4)
    out["noHeight"] = np.exp(NO_HEIGHT[0] + NO_HEIGHT[1] * x + NO_HEIGHT[2] * x * x)
    out["fixed"] = out.v * 1000 / 60 / (FIXED_RATIO * out.height / 100)
    if not (
        np.allclose(
            out.spm,
            np.exp(
                CADENCE[0]
                + CADENCE[1] * x
                + CADENCE[2] * x**2
                + CADENCE[3] * np.log(out.height / 170)
            ),
            rtol=0,
            atol=1e-8,
        )
        and np.allclose(
            out.demand,
            LEVEL[0] + LEVEL[1] * out.v**2 + LEVEL[2] * out.v**3,
            rtol=0,
            atol=1e-8,
        )
    ):
        raise ValueError("Studio equation changed")
    return out


def score(df, target, candidate, baseline, extra=None):
    """Equal participant weights, including when a participant stopped early."""
    import numpy as np

    result = {}

    def person(values):
        return values.groupby(df.ID).mean().to_numpy()

    a = person((df[candidate] - df[target]).abs())
    b = person((df[baseline] - df[target]).abs())
    if not len(a) or not np.isfinite(a - b).all():
        raise ValueError("Missing comparison")
    draw = np.random.default_rng(20261220).choice(
        a - b, size=(10000, len(a)), replace=True
    )
    result["mae"] = round(float(a.mean()), 2)
    result["reference"] = round(float(b.mean()), 2)
    result["mean"] = round(float(person(df[target]).mean()), 2)
    result["bias"] = round(float(person(df[candidate] - df[target]).mean()), 2)
    result["delta"] = round(float((a - b).mean()), 2)
    result["ci"] = np.round(np.percentile(draw.mean(axis=1), [2.5, 97.5]), 2).tolist()
    result["improved"] = int(np.sum(a < b))
    if extra:
        result["fixed"] = round(float(person((df[extra] - df[target]).abs()).mean()), 2)
    return result


def report(data):
    df = predict(data)
    keys = {"cadence": ("spm", "noHeight", "fixed")}
    if "oxygen" in data:
        keys["oxygen"] = ("demand", "acsm", None)
    summary = {
        "n": int(df.ID.nunique()),
        "bouts": len(df),
        **{k: score(df, k, *models) for k, models in keys.items()},
    }
    speeds = []
    for v, sub in df.groupby("v"):
        if len(sub) != sub.ID.nunique():
            raise ValueError("Repeated speed per person")
        if len(sub) < MIN_CELL:
            continue
        s = {"kmh": round(float(v), 6), "n": len(sub)}
        for key, (m, b, _) in keys.items():
            s[key] = {
                "observed": round(float(sub[key].mean()), 2),
                "sd": round(float(sub[key].std()), 2),
                "model": round(float(sub[m].mean()), 2),
                "baseline": round(float(sub[b].mean()), 2),
                "mae": round(float((sub[m] - sub[key]).abs().mean()), 2),
                "reference": round(float((sub[b] - sub[key]).abs().mean()), 2),
            }
        speeds.append(s)
    summary["speeds"] = speeds
    return summary


def belt_signal(force, mass_force, *, hz=1000, trim=3):
    """Trim and filter in newtons. No timestamp in the files is used."""
    import numpy as np
    from scipy.signal import butter, sosfiltfilt

    if not np.isfinite(force).all() or not math.isfinite(mass_force) or mass_force <= 0:
        return "missing"
    if hz <= 40 or trim < 1:
        raise ValueError("Invalid sampling rate or trim")
    padding = trim * hz
    measured = force[padding:-padding]
    if len(measured) < 10 * hz:
        return "short"
    total = measured.sum(axis=1)
    if not 0.80 <= total.mean() / mass_force <= 1.20:
        return "mean"
    if total.std() / total.mean() > 0.30:
        return "variability"
    if not 0.35 <= measured[:, 0].mean() / total.mean() <= 0.65:
        return "balance"
    low_pass = butter(4, 20, btype="lowpass", fs=hz, output="sos")
    return sosfiltfilt(low_pass, measured, axis=0) / mass_force


def belt_strides(f, *, hz=1000):
    import numpy as np

    state = f >= 0.05
    transition = np.diff(state.astype(np.int8))
    starts = np.flatnonzero(transition == 1) + 1
    ends = np.flatnonzero(transition == -1) + 1
    a, b = starts[:-1], starts[1:]
    if not len(a):
        return np.empty((0, 3), dtype=int)
    # Each consecutive pair of onsets brackets one contact offset.
    leave = ends[np.searchsorted(ends, a, side="right")]
    stance = (leave - a) / (b - a)
    use = (
        ((b - a) >= 0.75 * hz)
        & ((b - a) <= 2.8 * hz)
        & (stance >= 0.45)
        & (stance <= 0.85)
    )
    return np.stack((a[use], leave[use], b[use]), axis=1)


def belt_data(directory):
    import re

    import pandas as pd

    manifest = gait_manifest(directory)
    meta = gait_meta(directory, manifest)
    for name, digest in sorted(manifest.items()):
        match = re.fullmatch(r"Dataset/FP_Data/FP_(S\d+)_(0\.5|0\.75|1)\.csv", name)
        if not match:
            continue
        uid, speed = match.groups()
        v = round(float(speed) * 3.6, 2)
        data = verify(directory / name, digest)
        if not data.startswith(b"1:Timestamp"):
            yield uid, v, "header"
            continue
        values = pd.read_csv(io.BytesIO(data), usecols=["1:Fz", "2:Fz"])
        if list(values.columns) != ["1:Fz", "2:Fz"]:
            raise ValueError("Check force belt order")
        signal = belt_signal(values.to_numpy(), float(meta.at[uid, "weight"]))
        yield uid, v, signal


def plate_report(directory):
    import pandas as pd

    meta = gait_meta(directory, gait_manifest(directory))
    counts = Counter()
    accepted = [[], []]
    for uid, v, signal in belt_data(directory):
        counts["files"] += 1
        if isinstance(signal, str):
            counts[signal] += 1
            continue
        for i, rows in enumerate(accepted):
            cycles = belt_strides(signal[:, i])
            if len(cycles) < 12:
                counts[["leftFew", "rightFew"][i]] += 1
                continue
            spm = 120000 / (cycles[:, 2] - cycles[:, 0]).mean()
            rows.append(
                {
                    "ID": uid,
                    "v": v,
                    "cadence": spm,
                    "height": float(meta.at[uid, "height"]),
                    "cycles": len(cycles),
                }
            )
    if counts["files"] != 173:
        raise ValueError("Check file discovery")
    result = {"screen": dict(counts)}
    for side, rows in zip(("left", "right"), accepted, strict=True):
        result[side] = report(pd.DataFrame(rows))
        result[side]["cycles"] = sum(r["cycles"] for r in rows)
    return result


def run(directory):
    young = treadmill(directory, "young")
    refit(young)
    data = {"young": report(young), "middle": report(treadmill(directory, "middle"))}
    old = treadmill(directory, "older")
    data["older"] = report(old[old.age <= 80])
    data["extended"] = report(old)
    data["belts"] = plate_report(directory / "gait")
    return data


def publish(data, check):
    js = (
        "// CADENCE-Adults and Katmah et al. CC BY 4.0. Methods and citations in tools/evidence/WALKING.md.\n"
        "(globalThis.HWMStudio ||= {}).CadenceData = "
        + json.dumps(data, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )
    target = DYNAMICS.with_name("hwm_cadence_data.js")
    if check:
        if js != target.read_text():
            raise SystemExit("Stale cadence data")
    else:
        target.write_text(js)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = run(args.directory)
    for name in ("young", "middle", "older", "extended"):
        print(name, {k: v for k, v in data[name].items() if k != "speeds"})
    print("force exclusions", data["belts"]["screen"])
    for side in ("right", "left"):
        print(side, {k: v for k, v in data["belts"][side].items() if k != "speeds"})
    publish(data, args.check)
