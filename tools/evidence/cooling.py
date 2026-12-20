"""Compare two heat-based sweat estimates against a fixed exercise heuristic.

The chamber and walking endpoints were known before writing this comparison.
See README.md for scope, units, license notices and limitations.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from math import exp
from pathlib import Path
from statistics import fmean


def rates(required: float, capacity: float, area: float) -> tuple[float, float]:
    """Whole-body g/h using watts and Du Bois area in square metres."""
    if area <= 0 or required < 0 or capacity < 0:
        raise ValueError("heat or area")
    if required == 0:
        return 0.0, 0.0
    # A heat dissipation proxy using the sweating submodel of predicted
    # heat strain. No core or skin temperature, acclimation or exposure model.
    w = required / capacity if capacity else float("inf")
    if w >= 1.7:
        power = 400 * area
    else:
        efficiency = 1 - w**2 / 2 if w <= 1 else (2 - w) ** 2 / 2
        power = min(required / efficiency, 400 * area)
    # Coefficients published in Gonzalez et al. 2009. Ereq and Emax here
    # are from our own simplified heat balance, normalized to W/m².
    linear = max(0.0, 147 * area + 1.527 * required - 0.87 * capacity)
    return power * 3600 / 2426, linear


def stages(balances: list[dict], durations: list[int]) -> dict[str, list[float]]:
    lagged, linear = [], []
    response = 0.0
    tau = 10.0  # minutes
    for b, dt in zip(balances, durations, strict=True):
        target, regression = rates(b["required"], b["capacity"], b["area"])
        # Exact integral over the entire stage. Transfer the final rate
        # across boundaries. There is no reset between rest and exercise.
        end = target + (response - target) * exp(-dt / tau)
        lagged.append((target * dt + (response - end) * tau) / 60)
        response = end
        linear.append(regression * dt / 60)
    return {"lagged": lagged, "linear": linear}


def verify(predicted: list[float], reference: list[float]) -> None:
    for value, expected in zip(predicted, reference, strict=True):
        if not abs(value - expected) < 1e-7:
            raise ValueError("Production and reference sweat estimates differ")


def chamber(path: Path) -> dict:
    import heat
    from ergometry import comparison

    pairs = heat.read(path)
    inputs, measured = zip(*pairs, strict=True)
    runs = heat.predict(list(inputs))
    actual = [r["sweat"] for r in measured]
    predictions = [{"base": r["sweat"], **stages(r["balances"], [30] * 4)} for r in runs]

    for row, prediction in zip(runs, predictions, strict=True):
        verify(row["response"], prediction["lagged"])

    def error(i: int, method: str) -> float:
        return abs(sum(predictions[i][method]) - sum(actual[i]))

    def score(method: str) -> dict:
        def visit(index: int) -> float:
            return error(index, method) - error(index, "base")

        people = [(visit(i) + visit(i + 1)) / 2 for i in range(0, len(runs), 2)]
        return {
            "total": comparison([sum(a) for a in actual], [sum(p[method]) for p in predictions]),
            "difference": round(fmean(people), 4),
            "interval": heat.interval(people),
            "improved": sum(d < 0 for d in people),
            "n": len(people),
            "intervals": [
                comparison([a[j] for a in actual], [p[method][j] for p in predictions])
                for j in range(4)
            ],
        }

    return {method: score(method) for method in ("base", "lagged", "linear")}


def walking() -> list[dict]:
    """Bartman et al. (2024), doi:10.1080/23328940.2024.2384185."""
    from heat import DYNAMICS

    script = """
    require(process.argv[1]);
    const D=globalThis.HWMStudio.Dynamics;
    const climates=JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const trials=climates.map(([amount, humidity, mass, air])=>{
        const env=D.makeEvent('heat',0,{amount,humidity,air,duration:122});
        const walk=D.makeEvent('walk',32,{amount:5.4,grade:4.8,duration:90});
        const run=D.plan({age:22,height:167.4,mass,fitness:44},[env,walk],122);
        const response=D.plan({...run.person,thermalSweat:true},[env,walk],122).data.sweat;
        const balances=[0,32].map(m=>D.thermalAt(run,m));
        if(balances.some(s=>s.capped))throw new Error('capacity');
        return {response:[response[32],response[122]-response[32]],
                base:[run.data.sweat[32],run.data.sweat[122]-run.data.sweat[32]],
                balances};
    });
    console.log(JSON.stringify(trials));
    """
    # Equivalent chamber air speed gives the paper's treadmill convection
    # coefficient of 6.5*v^0.39 at 5.4 km/h. Do not infer measured room wind.
    equivalent = (6.5 * (5.4 / 3.6) ** 0.39 / 8.3) ** (1 / 0.6)
    data = [
        (39.6, 18.7, 63.56, equivalent, 1360, 400),
        (30.3, 77.4, 63.22, equivalent, 900, 370),
    ]
    runs = json.loads(
        subprocess.run(
            ["node", "-e", script, str(DYNAMICS)],
            input=json.dumps([row[:4] for row in data]),
            check=True,
            capture_output=True,
            text=True,
        ).stdout
    )
    out = []
    for row, run in zip(data, runs, strict=True):
        trials = {"base": run["base"], **stages(run["balances"], [32, 90])}
        verify(run["response"], trials["lagged"])
        out.append(
            {
                "temperature": row[0],
                "humidity": row[1],
                "air": round(equivalent, 4),
                "observed": row[4],
                "sd": row[5],
                "visit": {k: round(sum(t), 4) for k, t in trials.items()},
                "walking": {k: round(t[-1], 4) for k, t in trials.items()},
            }
        )
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    print(json.dumps({"chamber": chamber(args.workbook), "walking": walking()}, indent=2))
