"""Numerical checks for tilted sampling weights and one-parameter fits."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.optimize import minimize_scalar

if __package__:
    from . import meal_objective as m
else:
    import meal_objective as m

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_meal_repeats.js"
)


def refit(p):
    """Cross-check median optimum against a direct bounded minimization."""
    mu = m.prior(p)
    weights = m.fit(p)
    for j, a in enumerate(weights):

        def value(x, task=j):
            pred = (1 - x) * mu + x * p.history
            return m.people(p, m.errors(pred - p.outcome)).mean(axis=0)[task]

        opt = minimize_scalar(
            value, method="bounded", bounds=(0, 1), options={"xatol": 1e-13}
        )
        if not opt.success or abs(value(a) - min(value(0), value(1), opt.fun)) > 1e-6:
            raise ArithmeticError("Independent optimizer")
    return weights


def slow(p, w):
    """Build each reference and loss from scratch, holding out one person."""

    def score(x, y):
        a, b = x - y
        shared = np.where(a * b > 0, np.minimum(abs(a), abs(b)), 0)
        return np.array([np.abs(x - y).mean(), np.abs(b - a).mean(), shared.mean()])

    people = np.unique(p.owner)
    rows = []
    for i in people:
        costs = []
        for k in np.flatnonzero(p.owner == i):
            means = []
            for f in p.foods[k]:
                use = (np.arange(len(p.pool)) != i) & np.isfinite(p.pool[:, f]).all(
                    axis=-1
                )
                means.append(np.average(p.pool[use, f], weights=w[use], axis=0))
            y = p.outcome[k]
            costs.append(score(p.history[k], y) - score(np.stack(means)[:, None, :], y))
        rows.append(np.mean(costs, axis=0))
    return np.average(rows, axis=0, weights=w[people])


def verify_draws(p):
    rng = np.random.default_rng(89)
    w = np.vstack((np.ones(len(p.pool)), rng.exponential(size=(3, len(p.pool)))))
    baseline = m.reweighted(p, w)
    if not np.allclose(
        baseline, np.stack([slow(p, row) for row in w]), atol=1e-10, rtol=0
    ) or not np.allclose(baseline, m.reweighted(p, 100 * w), atol=1e-10, rtol=0):
        raise ArithmeticError("Refitted references or scores differ")


JS = """
require(process.argv[1])
const {MealRepeats}=globalThis.HWMStudio
const {weights,rows}=JSON.parse(require("node:fs").readFileSync(0,"utf8"))
let n=0
for(const {prior,x,expected} of rows){
  const m=MealRepeats.create()
  for(let i=0;i<2;i++)m.add(i,prior[i],x[i])
  for(const [j,w] of weights.entries()){
    const got=m.pair(0,1,[w,w])
    for(const [i,arr] of [got.a,got.b].entries()){
      if(!arr.every((v,t)=>Math.abs(v-expected[j][i][t])<1e-9))throw Error("browser parity")
    }
    n++
  }
}
console.log(n)
"""


def browser(p, weights):
    mu = m.prior(p)
    rows = []
    expected = np.stack([m.predict(mu, p.history, a) for a in weights])
    for i, x in enumerate(p.history):
        for j in range(x.shape[1]):
            rows.append(
                {
                    "prior": mu[i, :, j].tolist(),
                    "x": x[:, j].tolist(),
                    "expected": expected[:, i, :, j].tolist(),
                }
            )
    check = subprocess.run(
        ["node", "-e", JS, str(ASSET)],
        capture_output=True,
        check=True,
        text=True,
        input=json.dumps({"weights": weights.tolist(), "rows": rows}, allow_nan=False),
    )
    if int(check.stdout) != len(rows) * len(weights):
        raise ValueError("Incomplete forecast checks")
    return int(check.stdout)
