"""Recompute the meal transfer fits, interventions and aggregate results.

All held-out CGM data stay in the Python process. Only coefficients,
ingredient values and times are supplied to JavaScript over stdin.
"""

from __future__ import annotations

import json
import subprocess
from itertools import combinations

import numpy as np
from scipy.linalg import lstsq

if __package__:
    from . import food_transfer_study as study
    from . import meal_repeats_verify as reference
else:
    import food_transfer_study as study
    import meal_repeats_verify as reference

f = study.f
gap = reference.gap

NODE = """
const fs=require('node:fs')
for (const path of process.argv.slice(1)) require(path)
const F=globalThis.HWMStudio.FoodFilter
const data=JSON.parse(fs.readFileSync(0,'utf8'))
const results=data.map(({menu,params,n,times})=>{
 const meals=menu.map(([at,duration,amount,fat,protein,fiber,sugars,index])=>
   ({kind:'meal',at,duration,amount,fat,protein,fiber,sugars,index}))
 return Object.fromEntries(Object.entries(params).map(([kind,w])=>{
   const {values}=F.curve(kind,meals,n,w)
   return [kind,times?times.map(t=>values[t]):values]
 }))
})
process.stdout.write(JSON.stringify(results))
"""


def browser(requests):
    child = subprocess.run(
        [
            "node",
            "-e",
            NODE,
            str(f.ASSETS / "hwm_dynamics.js"),
            str(f.ASSETS / "hwm_food_filter.js"),
        ],
        text=True,
        capture_output=True,
        check=False,
        input=json.dumps(requests, allow_nan=False),
    )
    if child.returncode:
        raise ValueError(child.stderr[:500])
    return json.loads(child.stdout)


def fit(means, matrices, held=None, removed=()):
    """No sufficient statistics. One block per person with any food."""
    keep = np.isfinite(means).all(axis=-1)
    if held is not None:
        keep[held] = False
    keep[:, list(removed)] = False
    i, j = np.nonzero(keep)
    visits = keep.sum(axis=1)
    count = np.count_nonzero(visits)
    weights = np.repeat((1 / (count * visits[i] * 8)) ** 0.5, 8)
    obs = means[i, j].ravel() * weights
    result = {}
    for name, x in matrices.items():
        n = x.shape[-1]
        design = x[j].reshape(-1, n) * weights[:, None]
        ridge = np.diag(np.sqrt([0.01] * 3 + [0.05] * (n - 3)))
        value, _, rank, _ = lstsq(
            np.vstack([design, ridge]), np.r_[obs, np.zeros(n)], lapack_driver="gelsd"
        )
        if rank != n:
            raise ValueError("Rank")
        result[name] = value
    return result


def independent(panel, food, tests, familiar=False):
    means = reference.person_means(panel)
    matrices = f.grid(food)
    delta = 0.0
    for case in tests:
        hidden = () if familiar else case.foods
        params = fit(means, matrices, case.person, hidden)
        for k, values in params.items():
            delta = max(delta, gap(values, case.weights[k]))
        # Neither the held person nor either hidden food can train the model.
        for who in ("person", "foods"):
            if who == "foods" and not hidden:
                continue
            altered = panel.copy()
            if who == "person":
                altered[case.person] = 2000 - 13 * panel[case.person]
            else:
                altered[:, list(hidden)] = 1234 + 19 * panel[:, list(hidden)]
            other = f.fit(f.aggregate(altered, case.person, hidden), matrices)
            if any(not np.array_equal(v, case.weights[k]) for k, v in other.items()):
                raise ValueError("Held-out targets influenced the estimate")
    return delta


def direct(food, times, weights):
    return {
        "menu": [[0, 0, *food.tolist()]],
        "times": times,
        "n": max(times),
        "params": {
            k: v.tolist() for k, v in weights.items() if k != "index" or len(food) > 5
        },
    }


def audit_pairs(tests, food, record, *, reduced=False):
    requests = [
        direct(food[j], f.samples.TIMES, t.weights) for t in tests for j in t.foods
    ]
    predictions = browser(requests)
    delta = 0.0
    for k in predictions[0]:
        actual = np.array([p[k] for p in predictions]).reshape(-1, 2, 8)
        expected = np.stack([t.forecasts[k] for t in tests])
        delta = max(delta, gap(actual, expected))
        errors = {}
        for t, p in zip(tests, actual, strict=True):
            a, b = p - t.outcomes[:, 1]
            errors.setdefault(t.person, []).append(
                [np.abs(b - a).mean(), np.abs([a, b]).mean(), abs(np.mean(b - a))]
            )
        summary = np.mean([np.mean(v, axis=0) for v in errors.values()], axis=0)
        if reduced:
            delta = max(delta, gap(record["mae"][k], summary[0]))
        else:
            for m, value in zip(
                ("mae", "levelMAE", "meanGapMAE"), summary, strict=True
            ):
                delta = max(delta, gap(record["metrics"][k][m], value))
    return delta, len(requests) * len(predictions[0])


def schedules(weights):
    """Independent convolution on every minute including partial meals."""
    rng = np.random.default_rng(321741)
    jobs = []
    expected = []
    for i in range(50):
        n = 240
        menu = []
        rows = {k: np.zeros(n + 1) for k in weights}
        for _ in range(i % 6):
            start = int(rng.integers(0, 230))
            duration = int(rng.choice([0, 0, 1, 5, 37, 60, 95, 120]))
            c = float(rng.uniform(20, 70))
            nutrients = [
                c,
                *rng.uniform(0, 25, 2),
                rng.uniform(0, 14),
                rng.uniform(0, c - 14),
                rng.uniform(15, 100),
            ]
            menu.append([start, duration, *nutrients])
            pulse = np.ones(duration) / duration if duration else f.pulse()
            matrix = f.impulse(np.arange(n + 1) - start)
            response = np.stack(
                [np.convolve(v, pulse)[: n + 1] for v in matrix.T], axis=1
            )
            for k, w in weights.items():
                channels = f.features([nutrients], k)[0]
                rows[k] += response @ w.reshape(-1, 3).T @ channels
        jobs.append(
            {
                "menu": menu,
                "params": {k: v.tolist() for k, v in weights.items()},
                "n": n,
            }
        )
        expected.append(rows)
    out = browser(jobs)
    return max(
        gap(v, actual[k])
        for row, actual in zip(expected, out, strict=True)
        for k, v in row.items()
    )


def verify_matched(panel, food, expected):
    """Train on each allowed set. Score absolute errors before averaging."""
    means = reference.person_means(panel)
    grid = {k: f.design(food, k) for k in ("available", "label")}
    ids = set(range(len(food)))
    totals = [[], [], []]
    counts = [0, 0, 0]
    for p, person in enumerate(panel):
        kept = np.flatnonzero(np.isfinite(person).all(axis=(1, 2)))
        if len(kept) < 2:
            continue
        predictions = {}
        for training in combinations(range(len(food)), len(food) - 2):
            w = fit(means, grid, p, tuple(ids - set(training)))
            predictions[training] = np.stack([x @ w[k] for k, x in grid.items()])
        losses = [[], [], []]
        for a, b in combinations(kept, 2):
            trial = [[], [], []]
            for train, pred in predictions.items():
                err = pred - person[:, 1]
                group = int(a in train) + int(b in train)
                trial[group].append(np.abs(err[:, a] - err[:, b]).mean(axis=1))
            for j, block in enumerate(trial):
                counts[j] = len(block)
                losses[j].append(np.mean(block, axis=0))
        for j, block in enumerate(losses):
            totals[j].append(np.mean(block, axis=0))
    delta = 0.0
    values = []
    for j, z in enumerate(totals):
        entry = expected["includedTestFoods"][str(j)]
        if counts[j] != entry["subsets"]:
            raise ValueError("Subset count")
        a, b = np.asarray(z).T
        values.append(b - a)
        delta = max(
            delta, gap(a.mean(), entry["available"]), gap(b.mean(), entry["label"])
        )
    return max(
        delta,
        gap(
            np.mean(values[0] - values[2]), expected["noSharedMinusBothShared"]["delta"]
        ),
    )


def verify(data, expected):
    panel, x, other, hx, cases = data
    weights = fit(reference.person_means(panel), f.grid(x))
    diff = max(gap(v, expected["weights"][k]) for k, v in weights.items())
    error = max(
        schedules(weights), verify_matched(panel, x, expected["postHocMatched"])
    )
    refits, n = 1, 0
    for delete in [None, *range(len(x))]:
        y = panel if delete is None else np.delete(panel, delete, axis=1)
        z = x if delete is None else np.delete(x, delete, axis=0)
        for familiar in [False, True] if delete is None else [False]:
            runs = list(study.pairs(y, z, {}, familiar=familiar))
            diff = max(diff, independent(y, z, runs, familiar))
            refits += len(runs)
            section = (
                expected["familiar" if familiar else "wu"]
                if delete is None
                else expected["remove"][f.samples.PLAIN[delete]]
            )
            e, m = audit_pairs(runs, z, section, reduced=delete is not None)
            error = max(error, e)
            n += m
    # The fixed means and previous study are independent checks of the
    # pair selection, episode extraction, and within-person weighting.
    old = json.loads(study.previous.OUTPUT.read_text())["results"]
    for k in ("levelMAE", "mae", "meanGapMAE"):
        error = max(
            error,
            gap(expected["wu"]["metrics"]["known"][k], old["wu"]["metrics"]["mean"][k]),
        )
    for k in ("wu", "hall"):
        error = max(
            error,
            gap(
                expected[k]["metrics"]["zero"]["mae"], old[k]["metrics"]["zero"]["mae"]
            ),
        )
    tests = list(
        study.pairs(other, hx, {"mean": np.zeros((len(hx), 8))}, weights=weights)
    )
    e, m = audit_pairs(tests, hx, expected["hall"])
    error = max(error, e)
    n += m
    requests = [
        direct(
            np.asarray(c[1]),
            study.DUKE_TIMES,
            {k: weights[k] for k in ("available", "macros", "total")},
        )
        for c in cases
    ]
    results = browser(requests)
    for k in results[0]:
        by_id = {}
        for case, item in zip(cases, results, strict=True):
            by_id.setdefault(case[0], []).append(np.abs(np.array(item[k]) - case[2]))
        loss = np.mean([np.mean(v) for v in by_id.values()])
        error = max(error, gap(loss, expected["duke"]["metrics"][k]["mae"]))
        n += len(requests)
    return refits, n, diff, error


def main():
    a = study.args(False)
    data = study.datasets(a.wu, a.book, a.hall, a.duke)
    result = json.loads(study.OUT.read_text())
    report = verify(data, result)
    print(
        "Training comparisons including reused fits, browser curves, maximum coefficient and output discrepancies"
    )
    print(*report)


if __name__ == "__main__":
    main()
