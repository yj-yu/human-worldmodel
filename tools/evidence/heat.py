"""Reproduce a two-visit chamber comparison with the production JS solver.

Aggregate derivative of Peel et al. (2022) S1 Data, CC BY 4.0,
doi:10.1371/journal.pone.0278652.s003. See the prospectively specified
protocol in README.md. No individual records go into the studio assets.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from io import BytesIO
from math import isfinite
from pathlib import Path
from statistics import fmean

PEEL = "36fc839d0bec7829b54caacc4138d29d9f217fa7c3bcec4bee306bce8f88d879"
DYNAMICS = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
)


def visits(row: tuple) -> list[tuple[dict, dict]]:
    """Skip both visits unless every required stage is present and in scope."""
    if not all(isinstance(w, (int, float)) and 50 <= w <= 200 for w in row[54:60]):
        return []
    if not (130 <= row[1] <= 220 and 40 <= row[2] <= 160):
        raise ValueError("Unsupported chamber profile")
    records = []
    for day in range(2):

        def series(col: int, n: int = 3, day: int = day) -> list[float]:
            values = list(row[col + day : col + 2 * n : 2])
            if len(values) != n or not all(
                isinstance(v, (float, int)) and isfinite(v) for v in values
            ):
                raise ValueError("Missing chamber observation")
            return values

        inputs = {
            "height": row[1],
            "mass": row[2],
            "temperature": series(4, 4),
            "humidity": series(13, 4),
            "power": series(54),
        }
        observed = {
            "oxygen": series(40),
            "generated": series(61),
            "required": series(75),
            "sweat": series(89, 4),
        }
        records.append((inputs, observed))
    return records


def predict(inputs: list[dict]) -> list[dict]:
    program = """
    require(process.argv[1]);
    const D = globalThis.HWMStudio.Dynamics;
    const rows = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const results = rows.map(({mass, height, temperature, humidity, power}) => {
      const events = [];
      for(let i=0;i<4;i++) {
        const t=30*i;
        events.push(D.makeEvent('heat',t,{amount:temperature[i],duration:30,humidity:humidity[i],air:1}));
        if(i) {
          events.push(D.makeEvent('ergometer',t,{amount:power[i-1],duration:30}));
          events.push(D.makeEvent('water',t,{amount:200}));
        }
      }
      const run=D.plan({mass,height,fitness:44}, events, 120);
      const adjusted=D.plan({mass,height,fitness:44,thermalSweat:true}, events, 120);
      const moments=[0,30,60,90];
      const stage=moments.slice(1).map(m=>D.thermalAt(run,m));
      if(stage.some(s=>s.capped))throw new Error("Oxygen demand capped");
      return {
        oxygen:stage.map(s=>s.metabolic*60/20500),
        generated:stage.map(s=>s.generated),
        required:stage.map(s=>s.required),
        capacity:stage.map(s=>s.capacity),
        balances:[D.thermalAt(run,0),...stage],
        response:moments.map(m=>adjusted.data.sweat[m+30]-adjusted.data.sweat[m]),
        sweat:moments.map(m=>run.data.sweat[m+30]-run.data.sweat[m])
      };
    });
    console.log(JSON.stringify(results));
    """
    return json.loads(
        subprocess.run(
            ["node", "-e", program, str(DYNAMICS)],
            input=json.dumps(inputs, allow_nan=False),
            text=True,
            capture_output=True,
            timeout=30,
            check=True,
        ).stdout
    )


def interval(paired: list[float]) -> list[float]:
    """Resample people, keeping all six correlated differences together."""
    import numpy as np

    values = np.asarray(paired)
    if values.ndim != 1 or len(values) < 2 or not np.isfinite(values).all():
        raise ValueError("Expected one finite paired difference per person")
    rng = np.random.default_rng(20261220)
    means = rng.choice(values, (10000, len(values))).mean(axis=1)
    return np.quantile(means, [0.025, 0.975]).round(4).tolist()


def read(path: Path) -> list[tuple[dict, dict]]:
    from ergometry import verify
    from openpyxl import load_workbook

    book = load_workbook(BytesIO(verify(path, PEEL)), data_only=True, read_only=True)
    try:
        header, columns, *rows = list(book["Sheet1"].values)
    finally:
        book.close()
    labels = {
        4: "Temp (°C)",
        13: "RH%",
        40: "VO2 (L)",
        54: "Wk (W)",
        61: "Hprod (W)",
        75: "Ereq (W)",
        89: "Whole-body sweat loss (g)",
    }
    for col, name in labels.items():
        stages = (
            ["Rest", "200", "250", "300"]
            if col in (4, 13, 89)
            else ["200", "250", "300"]
        )
        order = [f"{stage} T{day}" for stage in stages for day in (1, 2)]
        if header[col] != name or list(columns[col : col + len(order)]) != order:
            raise ValueError("Unexpected chamber study columns")
    if len({row[0] for row in rows[:12]}) != 12:
        raise ValueError("Unexpected chamber participant count")
    pairs = [pair for row in rows[:12] for pair in visits(row)]
    if len(pairs) != 18:
        raise ValueError("Recheck inclusion and paired visits")
    return pairs


def evaluate(path: Path) -> dict:
    from ergometry import comparison

    pairs = read(path)
    inputs, observed = zip(*pairs, strict=True)
    model = predict(list(inputs))

    def compare(key: str, stages, prediction: str | None = None) -> dict:
        actual = [row[key][i] for row in observed for i in stages]
        simulated = [row[prediction or key][i] for row in model for i in stages]
        return comparison(actual, simulated)

    def delta(day: int, stage: int) -> float:
        actual = observed[day]["required"][stage]
        est = model[day]
        return abs(est["required"][stage] - actual) - abs(
            est["generated"][stage] - actual
        )

    differences = [
        fmean(delta(day, j) for day in (i, i + 1) for j in range(3))
        for i in range(0, len(pairs), 2)
    ]
    stages = []
    for step in range(4):
        row = {
            "temperature": round(fmean(r["temperature"][step] for r in inputs), 2),
            "humidity": round(fmean(r["humidity"][step] for r in inputs), 2),
            "sweat": compare("sweat", [step]),
        }
        if step:
            row.update(
                power=round(fmean(r["power"][step - 1] for r in inputs), 2),
                required=compare("required", [step - 1]),
                capacity=round(fmean(r["capacity"][step - 1] for r in model), 2),
            )
        stages.append(row)
    return {
        "n": len(differences),
        "sessions": len(inputs),
        "stages": stages,
        "required": compare("required", range(3)),
        "unadjusted": compare("required", range(3), "generated"),
        "paired": round(fmean(differences), 4),
        "interval": interval(differences),
        "oxygen": compare("oxygen", range(3)),
        "generated": compare("generated", range(3)),
        "sweat": compare("sweat", range(4)),
        "exerciseSweat": compare("sweat", range(1, 4)),
        "totalSweat": comparison(
            [sum(r["sweat"]) for r in observed], [sum(r["sweat"]) for r in model]
        ),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    print(
        json.dumps(
            evaluate(parser.parse_args().workbook),
            ensure_ascii=False,
            allow_nan=False,
            indent=2,
        )
    )
