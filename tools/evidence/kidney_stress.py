"""Cross-method stress test on published group means. No individual calibration."""

from __future__ import annotations

import argparse
import itertools
import json
import math
from pathlib import Path
from statistics import fmean

PLAN = "3317e9e4f0c97c657c7f29d6ef9c77a770ddbf7d"
RESULT = Path(__file__).with_name("kidney_stress_results.json")
SOURCE = "10.1007/s10286-018-0570-7"
EXTERNAL = "10.14814/phy2.13674"
SUCTION = (15, 30)
MRI_P = (85, 83, 86, 85)
MRI_Q = (1152, 1039, 950, 1012)
# Zero-based pixels on the two PMC release images, x then y.
# Group, visit, MAP and velocity baselines, pressure pair, velocity pair.
PLOTS = (
    (
        "young",
        "first",
        87,
        52.6,
        ((149, 213.5), (463, 289.5)),
        ((145, 139), (462, 235)),
    ),
    ("older", "first", 91, 51.0, ((263, 109), (577, 260)), ((260, 197), (577, 381))),
    (
        "young",
        "repeat",
        86,
        50.2,
        ((206, 226), (520, 292)),
        ((202, 159.5), (519, 315.5)),
    ),
    (
        "older",
        "repeat",
        91,
        52.1,
        ((320, 176), (634, 141.5)),
        ((317, 193), (634, 336.5)),
    ),
)
MODELS = ("unchanged", "pressure", "pressureFit", "buffered", "zero", "zeroFit")


def pressure_change(y):
    return 2 - (y - 68) * 14 / (510 - 68)


def velocity_change(y):
    return -(y - 54) * 14 / (496 - 54)


def driving(p, p0, outlet):
    if outlet is None:
        return 1.0
    if min(p, p0) <= outlet:
        raise ValueError("Pressure outside the model")
    return (p - outlet) / (p0 - outlet)


def learn(outlet):
    """Two group stages only. Fit in log ratios through zero."""
    xs = [s / 30 for s in SUCTION]
    target = [
        math.log(driving(p, MRI_P[0], outlet)) - math.log(q / MRI_Q[0])
        for p, q in zip(MRI_P[1:3], MRI_Q[1:3], strict=True)
    ]
    return sum(x * y for x, y in zip(xs, target, strict=True)) / sum(x * x for x in xs)


def predict(p, p0, suction):
    fixed = driving(p, p0, 50)
    zero = driving(p, p0, 0)
    x = suction / 30
    return {
        name: 100 * (ratio - 1)
        for name, ratio in (
            ("unchanged", 1.0),
            ("pressure", fixed),
            ("pressureFit", fixed * math.exp(-x * learn(50))),
            ("buffered", math.exp(-x * learn(None))),
            ("zero", zero),
            ("zeroFit", zero * math.exp(-x * learn(0))),
        )
    }


def external_row(group, i, dp=0, dv=0):
    age, visit, p0, v0, prow, vrow = group
    delta_p = pressure_change(prow[i][1] + dp)
    delta_v = velocity_change(vrow[i][1] + dv)
    target = 100 * delta_v / v0
    pred = predict(p0 + delta_p, p0, SUCTION[i])
    return {
        "age": age,
        "visit": visit,
        "suction": SUCTION[i],
        "map": p0,
        "speed": v0,
        "mapPoint": list(prow[i]),
        "speedPoint": list(vrow[i]),
        "mapChange": delta_p,
        "speedChange": delta_v,
        "target": target,
        "predicted": pred,
        "ae": {k: abs(v - target) for k, v in pred.items()},
    }


def contrast(r):
    return r["ae"]["pressureFit"] - r["ae"]["pressure"]


def score(visit):
    rows = []
    for group in PLOTS:
        if group[1] != visit:
            continue
        for i in range(2):
            nominal = external_row(group, i)
            offsets = range(-2, 3)
            # Additive objective and independent markers. The extrema
            # separate by cell, equivalent to checking all 25^4 combinations.
            delta = [
                contrast(external_row(group, i, a, b))
                for a, b in itertools.product(offsets, repeat=2)
            ]
            rows.append({**nominal, "range": [min(delta), max(delta)]})
    if len(rows) != 4:
        raise ValueError("Expected both age groups and both stages")
    ae = {k: fmean(r["ae"][k] for r in rows) for k in MODELS}
    by_age = {
        age: fmean(contrast(r) for r in rows if r["age"] == age)
        for age in ("young", "older")
    }
    change = ae["pressureFit"] - ae["pressure"]
    return {
        "visit": visit,
        "rows": rows,
        "mae": ae,
        "difference": change,
        "byAge": by_age,
        "range": [fmean(r["range"][i] for r in rows) for i in range(2)],
        "favorable": change < 0 and max(by_age.values()) < 0,
    }


def result():
    return {
        "format": "hwm.kidney.stress.v1",
        "plan": PLAN,
        "mri": SOURCE,
        "doppler": EXTERNAL,
        "mriStages": [
            {
                "suction": s,
                "map": p,
                "flow": q,
                "target": 100 * (q / MRI_Q[0] - 1),
                "predicted": predict(p, MRI_P[0], s),
            }
            for s, p, q in zip((0, 15, 30, 0), MRI_P, MRI_Q, strict=True)
        ],
        "slope": {
            "pressureFit": learn(50),
            "buffered": learn(None),
            "zeroFit": learn(0),
        },
        "first": score("first"),
        "repeat": score("repeat"),
    }


def rounded(x):
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return round(x, 8) + 0.0 if isinstance(x, float) else x


def encode():
    return json.dumps(rounded(result()), indent=2, allow_nan=False) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = ap.parse_args()
    if args.write:
        RESULT.write_text(encode())
    elif RESULT.read_text() != encode():
        raise SystemExit("Stale response scores")
    out = rounded(result())
    for r in out["mriStages"]:
        print(r)
    for k in ("first", "repeat"):
        print(k, {a: b for a, b in out[k].items() if a != "rows"})


if __name__ == "__main__":
    main()
