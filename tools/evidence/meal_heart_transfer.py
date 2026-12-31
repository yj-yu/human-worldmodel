"""Use the locked sensor forecasts at two sites without fitting coefficients."""

from __future__ import annotations

import argparse
import json
from collections import Counter
from hashlib import sha256
from pathlib import Path

import numpy as np

from .meal_flow import sanitize
from .meal_heart import compare, describe, export, score
from .meal_heart_data import GAP, Panel, panel, read
from .meal_heart_model import ALPHA, folds, standard, weights
from .meal_heart_transfer_data import read_site

LOCK = "881a23daca9307ad8fb6b25853e8972279112426"
ROOT = Path(__file__).parent
FROZEN = {
    "meal_heart_fit.json": "5f34a1ad4852af09577d1c4d94eb973ee3f18dc5155fd42926ba7a068a582056",
    "meal_heart_memory_fit.json": "01914b8b41d491b5a0589d1688341feddd40960cf4ce96b1306bfe024da5f3d4",
}
OUTPUT = ROOT / "meal_heart_transfer.json"


def locked():
    records = []
    for name, digest in FROZEN.items():
        raw = (ROOT / name).read_bytes()
        if sha256(raw).hexdigest() != digest:
            raise ValueError("Locked parameters have changed")
        records.append(json.loads(raw))
    return records


def forecast_features(start, baseline, food):
    t = 2 * np.pi * (start % 1440) / 1440
    return np.column_stack((baseline, np.sin(t), np.cos(t), food))


def apply(x, model):
    z = (x[:, : len(model["center"])] - model["center"]) / model["scale"]
    return z @ model["slopes"] + model["mean"]


def predictions(d, session, food):
    fit, gains = locked()
    x = forecast_features(d.start, d.baseline, food)
    initial = {
        "carry": np.zeros_like(d.y),
        "context": apply(x, fit["context"]),
        "ridge": apply(x, fit["ridge"]),
    }
    b = initial["ridge"]
    y = d.y
    warm = {k: v.copy() for k, v in initial.items()}
    for k in ["history", "last", "absolute", "scaled", "contextHistory"]:
        warm[k] = np.zeros_like(b)
    sizes = np.zeros(len(d), int)
    gaps = np.zeros(len(d))
    for i in range(len(d)):
        past = np.flatnonzero(
            (d.person == d.person[i])
            & (session == session[i])
            & (d.start <= d.start[i] - GAP)
        )
        n = len(past)
        if not n:
            continue
        last = past[d.start[past].argmax()]
        sizes[i] = n
        gaps[i] = (d.start[i] - d.start[last]) / 60
        delta = (y[past] - b[past]).mean(axis=0)
        warm["history"][i] = b[i] + gains["all"]["mean"] * delta
        warm["last"][i] = b[i] + gains["all"]["last"] * (y[last] - b[last])
        warm["absolute"][i] = d.targets[past].mean(axis=0) - d.baseline[i]
        weight = n * fit["gain"] / (1 + (n - 1) * fit["gain"])
        warm["scaled"][i] = b[i] + weight * delta
        c = initial["context"]
        warm["contextHistory"][i] = c[i] + gains["all"]["mean"] * (
            y[past] - c[past]
        ).mean(axis=0)
    use = sizes > 0
    return initial, use, {k: v[use] for k, v in warm.items()}, sizes[use], gaps[use]


def eligible(samples, *, anytime=False, long=False, narrow=False, strict=False):
    c = Counter()
    rows = []
    for s in samples:
        if not anytime and not 300 <= s.time % 1440 < 660:
            continue
        if narrow and not 268 <= s.meal[0] <= 712:
            continue
        c["eligible"] += 1
        b = s.readings[int(strict)][int(long)]
        y = s.readings[int(strict)][2]
        if not np.isfinite(b):
            c["missingBefore"] += 1
        elif not np.isfinite(y).all():
            c["missingLater"] += 1
        else:
            rows.append((s.person, s.session, s.time, s.meal, b, y))
    return rows, dict(c)


def evaluate(samples, *, anytime=False, long=False, narrow=False, strict=False):
    rows, counts = eligible(
        samples, anytime=anytime, long=long, narrow=narrow, strict=strict
    )
    out = {"screen": counts}
    if not rows:
        return out
    person, session, time, food, before, y = map(np.asarray, zip(*rows, strict=True))
    # For the common scoring functions, without mapping to a shake category.
    d = Panel(person, time, np.full(len(rows), -1), before, y)
    initial, use, warm, count, hours = predictions(d, session, food)

    def comparisons(data, models, names):
        deltas = {}
        for a, b in names:
            item = compare(data, models[a], models[b])
            changes = abs(models[a] - data.y) - abs(models[b] - data.y)
            if data.n > 1:
                person_differences = np.array(
                    [changes[data.person == p].mean() for p in np.unique(data.person)]
                )
                omitted = (person_differences.sum() - person_differences) / (data.n - 1)
                item["omitOneRange"] = [omitted.min(), omitted.max()]
            deltas[a + "-" + b] = item
        return deltas

    out["all"] = describe(d, initial)
    out["meanEnergy"] = weights(person) @ food[:, 0]
    out["insideMacros"] = np.all(
        (food >= [268, 24, 22, 10.5]) & (food <= [712, 66, 66, 42]), axis=1
    ).sum()
    out["initial"] = comparisons(
        d, initial, [("ridge", "context"), ("context", "carry"), ("ridge", "carry")]
    )
    if use.any():
        test = d.subset(use)
        out["warm"] = describe(test, warm)
        out["priorCount"] = weights(test.person) @ count
        out["priorHours"] = weights(test.person) @ hours
        out["tests"] = comparisons(
            test,
            warm,
            [
                ("history", "ridge"),
                ("history", "carry"),
                ("contextHistory", "context"),
                ("scaled", "ridge"),
                ("last", "ridge"),
                ("history", "contextHistory"),
                ("history", "absolute"),
            ],
        )
    return out


def site_report(root, site):
    samples, counts = read_site(root, site)
    return {
        "screen": counts,
        "main": evaluate(samples),
        "narrow": evaluate(samples, narrow=True),
        "long": evaluate(samples, long=True),
        "strict": evaluate(samples, strict=True),
        "anytime": evaluate(samples, anytime=True),
    }


def order_features(d):
    index = np.zeros(len(d), int)
    day = np.zeros(len(d), int)
    for who in np.unique(d.person):
        pos = np.flatnonzero(d.person == who)
        order = pos[np.argsort(d.start[pos])]
        index[order] = np.arange(len(order))
        day[order] = ((d.start[order] // 1440) - (d.start[order[0]] // 1440)) % 5
    return {"sequence": np.eye(8)[index], "day": np.eye(5)[day]}


def controls(d):
    features = order_features(d)
    features["plain"] = np.zeros((len(d), 0))

    def run(x):
        out = np.empty_like(d.y)
        for train, held in folds(d):
            w = weights(train.person)
            a = x[~held]
            mu, sd = standard(a, w)
            z = (a - mu) / sd
            mean = w @ train.y
            mat = z.T @ (w[:, None] * z) + ALPHA * np.eye(a.shape[1])
            b = np.linalg.solve(mat, z.T @ (w[:, None] * (train.y - mean)))
            out[held] = mean + ((x[held] - mu) / sd) @ b
        return out

    answer = {}
    for k, f in features.items():
        basic = run(np.column_stack((d.x[:, :3], f)))
        rich = run(np.column_stack((d.x, f)))
        group = np.argmax(f, axis=1) if f.shape[1] else np.zeros(len(d), int)
        correct = np.zeros(len(d), bool)
        for _, held in folds(d):
            for j in np.flatnonzero(held):
                match = (group == group[j]) & ~held
                if not match.any():
                    match = ~held
                best = np.argmax(np.bincount(d.recipe[match], minlength=4))
                correct[j] = best == d.recipe[j]
        answer[k] = {
            "contextMAE": score(d, basic)["mae"],
            "foodMAE": score(d, rich)["mae"],
            "mealEffect": compare(d, rich, basic),
            "recipeAccuracy": weights(d.person) @ correct,
            "correct": correct.sum(),
            "total": len(d),
        }
    return answer


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("brno", type=Path)
    parser.add_argument("duke", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    locked()
    result = {}
    for site in ("brno", "duke"):
        result[site] = site_report(getattr(args, site), site)
        print(
            site, result[site]["main"].get("tests", {}).get("history-ridge"), flush=True
        )
    episodes, _ = read(args.archive)
    result["order"] = {
        "main": controls(panel(episodes)),
        "long": controls(panel(episodes, long=True)),
    }
    result["lock"] = LOCK
    export(OUTPUT, sanitize(result), args.check)
    print("Order control finished.")


if __name__ == "__main__":
    main()
