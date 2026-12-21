"""Recompute every study issue and visit transfer with JavaScript.

Each subprocess receives an aggregate model and anonymous glucose inputs
for one fold, never donor IDs, individual tracer targets or future labels.
All records stay in memory, including predictions.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

if __package__:
    from . import glucose_transfer_study as s
    from . import glucose_transit_verify as base
else:
    import glucose_transfer_study as s
    import glucose_transit_verify as base

m = s.m
ASSETS = s.earlier.ASSET.parent
NAMES = ("transit", "glucose_update", "update_data", "glucose_transfer")

SCRIPT = """
const fs=require('node:fs')
for(const p of process.argv.slice(1))require(p)
const {Transit:T,GlucoseTransfer:M,UpdateData:D}=globalThis.HWMStudio;
const job=JSON.parse(fs.readFileSync(0,'utf8'))
const points=job.points||D.points.joint
const banks=job.design.map(({carbs,watts})=>M.crossed(points,T.history(carbs,watts)))
const record = values=>process.stdout.write(Buffer.from(Float64Array.from(values).buffer))
let largest=0, changed=0
const uniform=M.infer(banks[0],[],'none')
const saved=banks.map(b=>M.project(b,uniform))
for(const [ref,series,targets] of job.queries){
  for(const [mode,mix] of job.policies){
    const state=M.infer(banks[ref],series,mode,mix)
    if(!state.weights.every(v=>Number.isFinite(v)&&v>=0))throw Error('weights')
    record(state.weights)
    for(const h of targets){
      const f=M.project(banks[h],state)
      if(!f.appeared.every((v,i)=>!i||v>=f.appeared[i-1]))throw Error('negative appearance')
      largest=Math.max(largest,f.error)
      if(mode==='response')for(const key of ['rate','inTransit','unassigned','appeared'])
         for(let i=0;i<=120;i++)changed=Math.max(changed,Math.abs(f[key][i]-saved[h][key][i]))
      for(const key of ['rate','glucose','appeared'])record(f[key])
    }
  }
}
record([largest,changed])
"""


def cases(obs, held):
    queries = []
    indices = np.searchsorted(m.TIMES, [30, 60])
    for h in range(3):
        g = obs[held, h, 1, indices]
        queries.append((h, [[30, float(g[0])]], [h]))
        queries.append((h, [[30, float(g[0])], [60, float(g[1])]], [h]))
    for ref, pos, neg in m.ACTIONS.values():
        for donor in [held] + [j for j in range(len(obs)) if j != held]:
            y = obs[donor, ref, 1, indices]
            queries.append((ref, [[30, float(y[0])], [60, float(y[1])]], [pos, neg]))
    return queries


def validate(points, queries, rounded=False):
    policies = {"diagonal_none": ("none", 1.0), "diagonal": ("both", 1.0)}
    for prefix, proportion in (("product", 0.0), ("mixed", 0.5)):
        policies.update({prefix + "_" + key: (key, proportion) for key in m.MODES})
    inputs = base.schedules()
    values = {
        "policies": list(policies.values()),
        "queries": queries,
        "design": inputs,
        "points": None if rounded else points.tolist(),
    }
    job = subprocess.run(
        [
            "node",
            "-e",
            SCRIPT,
            *[str((ASSETS / f"hwm_{k}.js").resolve()) for k in NAMES],
        ],
        text=False,
        input=json.dumps(values, allow_nan=False).encode(),
        capture_output=True,
        check=True,
        timeout=90,
    )
    actual = np.frombuffer(job.stdout, dtype=np.float64)
    if not np.isfinite(actual).all() or actual[-2:].max() > 1e-8:
        raise ValueError("Conservation or marginal check")
    design = np.stack([m.G.history(**h) for h in inputs])
    np.testing.assert_allclose(design[:4], m.update.HISTORY, atol=1e-13)
    grid = m.bank(points, design)
    differences = np.zeros(4)
    offset = 0
    rows = []
    for ref, measure, targets in queries:
        times, y = zip(*measure, strict=True)
        candidates = m.choices(m.evidence(grid[ref], times, y))
        output = {}
        for name in policies:
            w = candidates[name]
            length = w.size
            d = actual[offset : offset + length] - w.ravel()
            differences[0] = max(differences[0], np.max(np.abs(d)))
            offset += length
            expected = m.average(w, grid[targets])
            grams = np.zeros_like(expected[:, :1])
            grams[:, :, 1:] = np.cumsum(expected[:, :1, :-1], axis=-1)
            all_fields = np.concatenate([expected, grams], axis=1)
            length = all_fields.size
            found = actual[offset : offset + length].reshape(all_fields.shape)
            differences[1:] = np.maximum(
                differences[1:], np.abs(found - all_fields).max(axis=(0, 2))
            )
            offset += length
            output[name] = found[:, :2, m.TIMES].copy()
        rows.append(output)
    if offset != len(actual) - 2 or differences.max() > (1e-6 if rounded else 1e-8):
        raise ValueError(f"Browser outputs differ {differences}")
    count = sum(len(targets) for _, _, targets in queries) * len(policies)
    return rows, count, np.r_[differences, actual[-2:]]


def recompute(result, obs, external, rows, other):
    """Independent loops over the actual JS samples without the fit tensors."""
    n = len(obs)
    if len(rows) != n or len(other) != len(external):
        raise ValueError("Expected one result per test person")
    methods = list(rows[0][0])

    def agree(values, record):
        errors = np.asarray(values)
        expected = [np.abs(errors).mean(), errors.mean()]
        np.testing.assert_allclose(
            expected, [record["mae"], record["bias"]], rtol=0, atol=1e-8
        )

    for method in methods:
        for stage, (key, skip) in enumerate([("after30", 3), ("after60", 6)]):
            for j, channel in enumerate(s.CHANNELS):
                residuals = []
                for i, group in enumerate(rows):
                    for history in range(3):
                        guess = group[2 * history + stage][method][0, j]
                        residuals.extend(guess[skip:] - obs[i, history, j, skip:])
                agree(residuals, result[key][channel]["scores"][method])
        agree(
            [out[method][0, 1, -1] - external[i, 1] for i, out in enumerate(other)],
            result["stanford"]["glucose"]["scores"][method],
        )
        for j, channel in enumerate(s.CHANNELS):
            for trial, selected in (
                ("cycling", [0]),
                ("breakfast", [1]),
                ("both", [2]),
                ("single", [0, 1]),
            ):
                stat = result["transfer"][trial][channel]
                for mismatch in (False, True):
                    group = "unpaired" if mismatch else "scores"
                    if mismatch and method.endswith("_none"):
                        continue
                    level, contrast = [], []
                    for i, sample in enumerate(rows):
                        for task in selected:
                            _, plus, minus = list(m.ACTIONS.values())[task]
                            for donor in range(1, n) if mismatch else [0]:
                                a, b = sample[6 + n * task + donor][method][:, j]
                                e1, e2 = a - obs[i, plus, j], b - obs[i, minus, j]
                                level.extend([e1, e2])
                                contrast.append(e1 - e2)
                    agree(level, stat["levels"][group][method])
                    agree(contrast, stat["contrast"][group][method])


def verify(obs, external, folds, full, result, check_export=True):
    if sys.byteorder != "little":
        raise ValueError("Use the same byte order for Node and Python")
    rows, checks = [], []
    total = 0
    for i, f in enumerate(folds):
        predictions, num, err = validate(f.joint.points, cases(obs, i))
        rows.append(predictions)
        checks.append(err)
        total += num
    series = [(3, [[30, float(g)]], [3]) for g in external[:, 0]]
    other, num, err = validate(full.joint.points, series)
    checks.append(err)
    total += num
    recompute(result, obs, external, rows, other)
    print(
        total,
        "forecasts, maximum error in weights, rate, glucose, grams, balance, marginal",
    )
    print(np.max(checks, axis=0))
    if check_export:
        extra = series + [
            (h, [[17, 31.5], [53, 89], [68, 42.1]], list(range(5))) for h in range(5)
        ]
        _, num, err = validate(full.joint.points, extra, rounded=True)
        print(num, "with browser population parameters", err)
    return total


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bath", type=Path)
    parser.add_argument("stanford", type=Path)
    args = parser.parse_args()
    verify(
        *s.earlier.prepare(args.bath, args.stanford), json.loads(s.OUTPUT.read_text())
    )


if __name__ == "__main__":
    main()
