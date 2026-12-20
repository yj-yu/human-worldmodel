"""Estimate population-level meal responses using only the Stanford study.

CLI training has no test-set path. External evaluation loads the frozen JSON
with a separate command. No participant identifier or observation is written.
The estimator and endpoints were specified in MEAL_PROTOCOL.md at 0c03fe4.
"""

from __future__ import annotations

import argparse
import json
import subprocess
from hashlib import sha256
from itertools import product
from pathlib import Path

import numpy as np

if __package__:
    from . import transfer
else:
    import transfer

HERE = Path(__file__).resolve().parent
DYNAMICS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_dynamics.js"
FIT = HERE / "meal_fit.json"
TIMES = [15, 30, 60, 120]
GRID = [(a / 10, b / 10) for a, b in product(range(6, 15), repeat=2)]
REFERENCE = (1.0, 1.0)
NAMES = ("hold", "mean", "fixed", "ridge", "kinetic")
PROTOCOL = "0c03fe4e5d95151b1168087b941a67479579f7ee"
# Run the browser equations themselves. No external readings, IDs, labels,
# evaluation outcomes or individual characteristics enter Node.
NODE = """
const fs=require('node:fs')
require(process.argv[1])
const D=globalThis.HWMStudio.Dynamics
const {foods,grid}=JSON.parse(fs.readFileSync(0,'utf8'))
const items=foods.map(([amount,fat,protein,fiber])=>{
  const event=D.makeEvent('meal',0,{amount,fat,protein,fiber})
  const run={person:{mass:72,glucose:90},events:[event],start:480,n:120}
  const curves=grid.map(([emptying,sensitivity])=>{
    const ledger=D.metabolism(run,{emptying,sensitivity})
    const glucose=ledger.data.glucose
    const last=ledger.mass
    if(Math.abs(last.stomach[120]+last.intestine[120]+last.absorbed[120]-last.consumed[120])>1e-9)
      throw Error('unbalanced flux')
    return Array.from(glucose,g=>g-glucose[0])
  })
  return {curves,...D.mealKinetics(event)}
})
process.stdout.write(JSON.stringify(items))
"""


def dump(data):
    return json.dumps(data, indent=2, allow_nan=False, ensure_ascii=False) + "\n"


def save(path, data, check):
    content = dump(data)
    if check:
        if path.read_text(encoding="utf-8") != content:
            raise ValueError("The released aggregate does not reproduce")
        return
    path.write_text(content, encoding="utf-8")


def feature_grid(foods, grid, *, dynamics=DYNAMICS):
    """Compute one set of curves per distinct nutrient vector."""
    values, index = np.unique(
        np.asarray(foods, dtype=float), axis=0, return_inverse=True
    )
    args = json.dumps({"foods": values.tolist(), "grid": grid}, allow_nan=False)
    cmd = subprocess.run(
        ["node", "-e", NODE, str(dynamics)],
        input=args,
        text=True,
        capture_output=True,
        check=True,
    )
    output = json.loads(cmd.stdout)
    curves = np.array([e["curves"] for e in output])[index]
    fixed = curves[:, grid.index(REFERENCE), :][:, TIMES]
    ones = np.ones_like(fixed)
    available = np.array([e["available"] for e in output])[index, None]
    delay = np.array([e["factor"] for e in output])[index, None]
    x = np.stack(
        [ones, ones * ((available - 50) / 50), ones * np.log(delay), fixed / 40],
        axis=-1,
    )
    return x, curves


def person_weights(ids):
    if not len(ids):
        raise ValueError("no participants")
    people, index, count = np.unique(ids, return_inverse=True, return_counts=True)
    return 1 / (len(people) * count[index])


def fit(ids, targets, x, curves):
    w = person_weights(ids)
    last = np.asarray(targets)
    baseline = curves[:, GRID.index(REFERENCE), :][:, TIMES]
    grid_errors = curves[:, :, TIMES] - last[:, None, :]
    losses = w @ np.mean(grid_errors**2, axis=2)
    best = min(
        range(len(GRID)),
        key=lambda k: (losses[k], sum((v - 1) ** 2 for v in GRID[k]), GRID[k]),
    )
    coef = []
    penalty = np.diag([0, 0.1, 0.1, 0.1])
    for j in range(len(TIMES)):
        design = x[:, j]
        left = design.T * w
        beta = np.linalg.solve(
            left @ design + penalty, left @ (last[:, j] - baseline[:, j])
        )
        coef.append(beta)
    return {
        "mean": (w @ last).round(10).tolist(),
        "ridge": np.array(coef).round(10).tolist(),
        "kinetic": list(GRID[best]),
    }, losses


def predict(params, x, curves, grid):
    base = curves[:, grid.index(REFERENCE), :][:, TIMES]
    correction = np.einsum("ntc,tc->nt", x, np.asarray(params["ridge"]))
    selected = curves[:, grid.index(tuple(params["kinetic"])), :]
    return {
        "hold": np.zeros_like(base),
        "mean": np.broadcast_to(params["mean"], base.shape),
        "fixed": base,
        "ridge": base + np.clip(correction, -20, 20),
        "kinetic": selected[:, TIMES],
    }, selected


def contrast(ids, targets, predictions, reference="fixed"):
    """Paired resampling of participants. A person may contribute many meals."""
    n = len(ids)
    people, index, count = np.unique(ids, return_inverse=True, return_counts=True)
    if len(people) < 2:
        raise ValueError("insufficient people for a contrast")
    w = person_weights(ids)
    rng = np.random.default_rng(1729)
    draws = rng.integers(len(people), size=(10_000, len(people)))

    def mae(person_abs):
        return np.bincount(index, weights=np.mean(person_abs, axis=1)) / count

    ref = mae(np.abs(predictions[reference] - targets))
    stats = {}
    for name, values in predictions.items():
        if values.shape != targets.shape or not np.isfinite(values).all():
            raise ValueError("missing or invalid prediction")
        err = values - targets
        if not np.isfinite(err).all():
            raise ValueError("missing outcome")
        per_person = mae(np.abs(err))
        difference = per_person - ref
        lo, hi = np.percentile(difference[draws].mean(axis=1), [2.5, 97.5])
        stats[name] = {
            "mae": round(float(per_person.mean()), 4),
            "bias": round(float((w @ err).mean()), 4),
            "by_time": (w @ np.abs(err)).round(4).tolist(),
            "equal_meals": round(float(np.abs(err).mean()), 4),
            "difference": round(float(difference.mean()), 4),
            "interval": [round(float(lo), 4), round(float(hi), 4)],
        }
    return {"people": len(people), "meals": n, "reference": reference, "scores": stats}


def leave_people_out(ids, targets, x, curves):
    predictions = {k: np.full_like(targets, np.nan, dtype=float) for k in NAMES}
    for who in np.unique(ids):
        keep = ids != who
        params, _ = fit(ids[keep], targets[keep], x[keep], curves[keep])
        forecasts, _ = predict(params, x[~keep], curves[~keep], GRID)
        for name, predicted in predictions.items():
            predicted[~keep] = forecasts[name]
    return predictions


def train(source):
    meals = list(transfer.windows(source))
    ids = np.asarray([row[0] for row in meals])
    foods = [transfer.RECIPES[k] for _, k, _ in meals]
    targets = np.asarray([deltas for _, _, deltas in meals])[
        :, [transfer.TIMES.index(i) for i in TIMES]
    ]
    if len(meals) != 120 or len(np.unique(ids)) != 29 or not np.isfinite(targets).all():
        raise ValueError("unexpected Stanford cohort")
    x, curves = feature_grid(foods, GRID)
    estimates = leave_people_out(ids, targets, x, curves)
    params, losses = fit(ids, targets, x, curves)
    return {
        "protocol": PROTOCOL,
        "credit": "Hall et al., PLOS Biology 2018, S5 Table & S6 Data. Derived estimates, CC BY 4.0.",
        "source_sha256": transfer.S6,
        "horizons": TIMES,
        "columns": ["carbohydrate_g", "fat_g", "protein_g", "fiber_g"],
        "inputs": {"mass_kg": 72, "baseline_mg_dl": 90, "gi": 65, "start_min": 480},
        "weights": params,
        "grid": {
            "axis": [i / 10 for i in range(6, 15)],
            "rows": "emptying",
            "columns": "sensitivity",
            "mse": losses.reshape(9, 9).round(5).tolist(),
            "near": [
                list(GRID[i]) for i, q in enumerate(losses) if q <= losses.min() * 1.01
            ],
        },
        "internal": contrast(ids, targets, estimates),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("hall", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    model = train(args.hall)
    save(FIT, model, args.check)
    print(f"Model SHA-256 {sha256(FIT.read_bytes()).hexdigest()}")
    print(
        "Coefficients, near ties",
        model["weights"]["kinetic"],
        len(model["grid"]["near"]),
    )
    print("Internal participant-held-out MAE")
    for name, item in model["internal"]["scores"].items():
        print(name, item["mae"], item["interval"])


if __name__ == "__main__":
    main()
