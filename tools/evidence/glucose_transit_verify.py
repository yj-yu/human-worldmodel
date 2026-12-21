"""Compare every fold against an independent forward recurrence in Node.

Use the original public training workbook to reconstruct the held-person models.
Only parameters and artificial schedules are passed to Node via stdin.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_transit_model as model
    from . import glucose_transit_study as study
else:
    import glucose_transit_model as model
    import glucose_transit_study as study

JS = study.ASSET.with_name("hwm_transit.js")
SCRIPT = """
require(process.argv[1]);require(process.argv[2]);
const {Transit:T,TransitData:D}=globalThis.HWMStudio;
const request=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
const d=request.schedules.map(({carbs,watts})=>T.history(carbs,watts));
let massError=0;
function run(weights,i,scale){
  const out=T.predict(weights,d[i],scale);
  massError=Math.max(massError,out.error);
  return [Array.from(out.rate),Array.from(out.glucose),Array.from(out.appeared)];
}
const values=request.queries.map(([weights,i,scale])=>run(typeof weights==="string"?D.weights[weights]:weights,i,scale));
console.log(JSON.stringify({d,massError,values}));
"""


def schedules():
    # Include a non-study history so three hard-coded visit labels cannot
    # satisfy this check. It is never scored against a measured outcome.
    prior = []
    for g, w in [(65, 0), (0, 160), (65, 160), (0, 0), (34, 117)]:
        meal = np.zeros(180)
        cycle = np.zeros(180)
        if g == 34:
            meal[10:28] = g / 18
            cycle[98:136] = w
        else:
            meal[:10] = g / 10
            cycle[120:] = w
        prior.append({"carbs": meal.tolist(), "watts": cycle.tolist()})
    return prior


def compare(folds, fits):
    inputs = schedules()
    design = np.stack([model.history(**s) for s in inputs])
    np.testing.assert_allclose(design[:4], model.settings())
    queries = []
    expected = []

    def add(name, fit, arms, scale=1.0):
        vals = model.evaluate(fit.theta, design[:arms, : fit.width], scale=scale)
        for j, (rate, g) in enumerate(vals):
            queries.append([name if name else fit.encode(), j, scale])
            expected.append(np.stack([rate, g, np.r_[0.0, np.cumsum(rate[:-1])]]))

    for fold in folds:
        for fit in fold.values():
            add(None, fit, 3)
    split = len(queries)
    for name, fit in fits.items():
        add(name, fit, 5)
    add("glucose", fits["glucose"], 5, 0.75)
    reply = study.node(
        SCRIPT, [JS, study.ASSET], {"schedules": inputs, "queries": queries}
    )
    np.testing.assert_allclose(reply["d"], design, atol=1e-13, rtol=0)
    if not reply["massError"] < 1e-10:
        raise ValueError("Lost mass in browser")
    actual = np.asarray(reply["values"])
    truth = np.asarray(expected)
    if split:
        np.testing.assert_allclose(actual[:split], truth[:split], atol=1e-9, rtol=0)
    np.testing.assert_allclose(actual[split:], truth[split:], atol=1e-6, rtol=0)
    print("Max mass error", reply["massError"])
    for a, b in ((0, split), (split, len(queries))):
        if b > a:
            error = np.max(np.abs(actual[a:b] - truth[a:b]), axis=(0, 2))
            print(
                b - a,
                "curves per quantity,",
                121 * (b - a),
                "ticks, max deviations (g/min, mg/dL, g)",
                error,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bath", type=Path)
    args = parser.parse_args()
    obs, _ = study.measurements(args.bath)
    folds = [model.models(model.training(obs, i)) for i in range(len(obs))]
    fits = model.models(model.training(obs))
    compare(folds, fits)


if __name__ == "__main__":
    main()
