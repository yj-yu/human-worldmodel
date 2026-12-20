"""Does a prior 50 W breathing reading transfer to different workloads?

Use the prespecified paired comparison in tools/evidence/README.md. Each
person supplies a separate 50 W observation. Never fit to the target bout.
Public data reanalysis of Bentley 2025 and Crouter 2019, CC BY 4.0.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from io import BytesIO
from pathlib import Path

import ergometry
import upright


def knoxville(path: Path) -> list[dict]:
    from openpyxl import load_workbook

    raw = ergometry.verify(path, ergometry.KNOXVILLE)
    book = load_workbook(BytesIO(raw), read_only=True, data_only=True)
    try:
        header, *rows = book["Data Entry"].values
    finally:
        book.close()
    cols = ("ID", "Work Rate", "Age", "Weight (kg)", "RF-K5 Breath by Breath (br/min)")
    subjects = {}
    for row in rows:
        subject, power, age, kg, value = (row[header.index(k)] for k in cols)
        if power != 0 and power not in ergometry.STAGES:
            continue
        group = subjects.setdefault(subject, {"age": age, "mass": kg, "rates": {}})
        if power in group["rates"]:
            raise ValueError("Repeated stage")
        group["rates"][power] = value
    result = []
    for g in subjects.values():
        rates = g.pop("rates")
        if 50 in rates:
            result.append(
                {**g, "rest": rates[0], "changes": {k: v - rates[0] for k, v in rates.items() if k}}
            )
    return result


def toronto(path: Path) -> list[dict]:
    return [
        {"age": r[3], "mass": r[5], "rest": r[24], "changes": {50: r[25], 100: r[27]}}
        for r in upright.read(path)
    ]


def predict(inputs: list[dict]) -> list[dict]:
    program = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const inputs=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const outputs=inputs.map(({mass,age,rest,active,power,duration})=>{
      const e=D.makeEvent('ergometer',0,{amount:power,duration});
      function change(person){
        const d=D.plan(person,[e],duration).data;
        return d.breaths[duration]-d.breaths[0];
      }
      return {baseline:change({age,mass}),adjusted:change({age,mass,cycleReading:{rest,active}})};
    });
    console.log(JSON.stringify(outputs));
    """
    result = subprocess.run(
        ["node", "-e", program, str(ergometry.DYNAMICS)],
        input=json.dumps(inputs, allow_nan=False),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(result.stdout)


def paired(before: list[float], after: list[float]) -> dict:
    import numpy as np

    differences = np.array([abs(a) - abs(b) for b, a in zip(before, after, strict=True)])
    n = len(differences)
    rng = np.random.default_rng(90478)
    samples = differences[rng.integers(n, size=(10000, n))].mean(axis=1)
    return {
        "improved": int(sum(differences < 0)),
        "difference": round(float(differences.mean()), 4),
        "interval": np.quantile(samples, [0.025, 0.975]).round(4).tolist(),
    }


def score(records: list[dict], power: int, duration: int) -> dict:
    if power <= 50:
        raise ValueError("Independent target workload required")
    rows = [r for r in records if 50 in r["changes"] and power in r["changes"]]
    inputs = [
        {
            "mass": r["mass"],
            "age": r["age"],
            "rest": r["rest"],
            "active": r["rest"] + r["changes"][50],
            "duration": duration,
            "power": power,
        }
        for r in rows
    ]
    predicted = predict(inputs)
    observed = [r["changes"][power] for r in rows]
    initial = [r["baseline"] for r in predicted]
    adjusted = [r["adjusted"] for r in predicted]
    return {
        "power": power,
        "n": len(inputs),
        "baseline": ergometry.comparison(observed, initial),
        "adjusted": ergometry.comparison(observed, adjusted),
        **paired(
            [p - m for m, p in zip(observed, initial, strict=True)],
            [p - m for m, p in zip(observed, adjusted, strict=True)],
        ),
    }


def evaluate(canada: Path, usa: Path) -> dict:
    ca = toronto(canada)
    us = knoxville(usa)
    return {"toronto": score(ca, 100, 5), "knoxville": [score(us, w, 6) for w in (100, 150, 200)]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("canada", type=Path)
    parser.add_argument("usa", type=Path)
    args = parser.parse_args()
    print(json.dumps(evaluate(args.canada, args.usa), allow_nan=False, indent=2))
