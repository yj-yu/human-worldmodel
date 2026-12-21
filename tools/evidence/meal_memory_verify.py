"""Numerical replay in Node and independent checks of the matched comparison.

Use only relative glucose changes and nutrients within this process and
its local child process. Never send dates or IDs to the browser code.
"""

from __future__ import annotations

import json
import subprocess
from collections import Counter
from dataclasses import replace

import numpy as np

if __package__:
    from . import meal_memory_study as study
else:
    import meal_memory_study as study

m = study.m

NODE = """
const fs=require('node:fs')
for(const path of process.argv.slice(1))require(path)
const M=globalThis.HWMStudio.MealMemory
const inputs=JSON.parse(fs.readFileSync(0,'utf8'))
const outputs=inputs.map(log=>{
  // Only order and nonoverlap matter in this immediate feedback test.
  const events=log.map(([[amount,fat,protein,fiber],changes],j)=>({
     meal:{amount,fat,protein,fiber},changes,start:j*240,available:j*240+120
  }))
  const snapshots=M.replay(events)
  // Independent incremental use, entirely without future labels
  let fit=M.initial()
  for(let i=0;i<log.length;i++){
    const row=events[i], prev=snapshots[i+1]
    const issued=M.forecast(fit,M.design(row.meal))
    if(JSON.stringify(issued)!==JSON.stringify(prev.guess))throw new Error('issue')
    fit=M.observe(fit,row.meal,row.changes)
    if(JSON.stringify(M.weights(fit))!==JSON.stringify(prev.weights))throw new Error('update')
  }
  return snapshots
})
process.stdout.write(JSON.stringify(outputs))
"""


def browser(logs):
    inputs = [list(zip(log.food.tolist(), log.y.tolist(), strict=True)) for log in logs]
    paths = [
        m.f.ASSETS / ("hwm_" + name + ".js")
        for name in ("dynamics", "food_filter_data", "food_filter", "meal_memory")
    ]
    child = subprocess.run(
        ["node", "-e", NODE, *map(str, paths)],
        text=True,
        input=json.dumps(inputs, allow_nan=False),
        capture_output=True,
        check=False,
    )
    if child.returncode:
        raise ValueError(child.stderr[:500])
    return json.loads(child.stdout)


def gap(a, b):
    a, b = np.asarray(a), np.asarray(b)
    if a.shape != b.shape:
        raise ValueError("Shape")
    delta = float(np.max(np.abs(a - b)))
    if not np.isfinite(delta) or delta > 1e-8:
        raise ValueError("Numerical mismatch")
    return delta


def verify_record(log, snapshots, w):
    error = 0.0
    count = 0
    if len(snapshots) != len(log) + 1:
        raise ValueError("Incomplete replay")
    for j, point in enumerate(snapshots):
        for name in m.PARAMS:
            p = m.refit(log.x[:j], log.y[:j], w, name)
            q = m.refit(log.x[:j][::-1], log.y[:j][::-1], w, name)
            error = max(error, gap(point["weights"][name], p), gap(q, p))
            if not j:
                error = max(error, gap(p, w))
        if j == len(log):
            continue
        if snapshots[j + 1]["history"] != j:
            raise ValueError("Wrong training count")
        if not j:
            for name in (*m.PARAMS, "population"):
                error = max(error, gap(log.x[0] @ w, snapshots[1]["guess"][name]))
            continue
        # Any future targets can change. Both forecasts use this one prefix.
        y = log.y.copy()
        y[j:] = 500 - y[j:] * 19
        other = replace(log, y=y)
        is_pair = j + 1 < len(log)
        proposed = m.predict(log, j, w, pair=is_pair)
        altered = m.predict(other, j, w, pair=is_pair)
        for key, pred in proposed.items():
            error = max(error, gap(pred[0], snapshots[j + 1]["guess"][key]))
            if not np.array_equal(pred, altered[key]):
                raise ValueError("Future label leak")
        count += 1
    return error, count


def aggregate(y, predictions):
    err = predictions - y
    a = predictions[..., 1, :].mean(-1) - predictions[..., 0, :].mean(-1)
    b = y[:, 1, :].mean(-1) - y[:, 0, :].mean(-1)
    same = np.where(np.minimum(abs(a), abs(b)) <= 1e-10, 0.5, np.sign(a) == np.sign(b))
    de = err[..., 1, :] - err[..., 0, :]
    level = np.abs(err).mean(-2)
    change = np.abs(de)
    return np.stack(
        [
            change.mean(-1),
            change[..., 0],
            change[..., 1],
            level.mean(-1),
            level[..., 0],
            level[..., 1],
            abs(de.mean(-1)),
            same,
        ],
        axis=-1,
    )


def donors(logs, replays, table, k):
    selected = [
        (log, snap[k])
        for log, snap in zip(logs, replays, strict=True)
        if len(log) >= k + 2
    ]
    people = [r.person for r, _ in selected]
    n = Counter(people)
    if len(n) < 5 or len(n) != table["people"] or len(people) != table["trials"]:
        raise ValueError("Donor sample")
    # Rows specify donors. Each recipient column has zero mass for all
    # entries of the same individual. Within participant split equally.
    matrix = np.asarray(
        [[float(a != b) / (len(n) - 1) / n[a] for b in people] for a in people]
    )
    individuals = np.asarray(
        [[float(a == b) / n[a] for a in people] for b in sorted(n)]
    )
    error = gap(matrix.sum(axis=0), np.ones(len(people)))
    x = np.stack([r.x[k : k + 2] for r, _ in selected])
    y = np.stack([r.y[k : k + 2] for r, _ in selected])
    index = np.arange(len(people))
    for rule in m.PARAMS:
        weights = np.stack([p["weights"][rule] for _, p in selected])
        preds = np.einsum("ijth,dh->dijt", x, weights)
        losses = aggregate(y, preds)
        own = individuals @ losses[index, index]
        other = individuals @ np.einsum("di,dih->ih", matrix, losses)
        pooled = individuals @ aggregate(y, np.einsum("di,dijt->ijt", matrix, preds))
        for name, values in [
            (rule, own),
            ("other_" + rule, other),
            ("postHocEnsemble_" + rule, pooled),
        ]:
            summary = table["metrics"][name]
            error = max(
                error, gap(values.mean(axis=0), [summary[key] for key in study.PAIRS])
            )
        advantage = (own - other)[:, 0]
        reported = table["minus"][rule]["other_" + rule]["mae"]
        if np.count_nonzero(advantage < -1e-10) != reported["improved"]:
            raise ValueError("Improved count")
        error = max(error, gap(advantage.mean(), reported["delta"]))
        if (pooled[:, 0] > other[:, 0] + 1e-9).any():
            raise ValueError("Convexity")
    return error


def verify(logs, report):
    w = m.frozen()
    replays = browser(logs)
    error = 0.0
    trained = 0
    for log, run in zip(logs, replays, strict=True):
        delta, count = verify_record(log, run, w)
        error = max(error, delta)
        trained += count
    for key in ("pairs", "levels"):
        data = report[key]
        by_id = Counter()
        n = 0
        scores = {}
        for log, run in zip(logs, replays, strict=True):
            row = run[-1][key]
            count = row["count"]
            if count != max(0, len(log) - (2 if key == "pairs" else 1)):
                raise ValueError("Scored count")
            if not count:
                continue
            n += count
            by_id[log.person] += count
            for name, value in row["errors"].items():
                if name not in scores:
                    scores[name] = Counter()
                scores[name][log.person] += count * value
        if n != data["trials"] or len(by_id) != data["people"]:
            raise ValueError("Missing outcomes")
        for name, values in scores.items():
            actual = np.mean([values[p] / c for p, c in by_id.items()])
            error = max(error, gap(actual, data["metrics"][name]["mae"]))
    for k in (3, 6):
        if "after" + str(k) in report:
            error = max(error, donors(logs, replays, report["after" + str(k)], k))
    return trained, error


def main():
    arg = study.args(False)
    result = json.loads(study.OUTPUT.read_text())
    for name, data in [("brno", m.brno(arg.brno)), ("duke", m.big_ideas(arg.duke))]:
        n, d = verify(data, result[name])
        print(name, "nonempty training prefixes", n, "max discrepancy", d)


if __name__ == "__main__":
    main()
