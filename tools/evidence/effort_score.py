"""Person-paired comparisons. No raw inputs or individual predictions are exported."""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_model as m
else:
    import effort_model as m

d = m.d
SEED = 271004
N = 10000


def group_mean(x, who):
    return np.stack([x[who == k].mean(axis=0) for k in np.unique(who)])


def pair(x, y):
    delta = x - y
    count = len(delta)
    if count < 5:
        raise ValueError("Small group")
    random = np.random.Generator(np.random.PCG64(SEED))
    index = random.integers(count, size=(N, count))
    lo, hi = np.quantile(delta[index].mean(axis=1), [0.025, 0.975], axis=0)
    return {
        "delta": delta.mean(axis=0).tolist(),
        "improved": (delta < 0).sum(axis=0).tolist(),
        "tie": (delta == 0).sum(axis=0).tolist(),
        "low": lo.tolist(),
        "high": hi.tolist(),
    }


def describe(who, y, models, baseline, full=False):
    n = len(np.unique(who))
    if n < 5:
        raise ValueError("Too few people")
    details = {"n": len(who), "people": n, "baseline": baseline, "methods": {}}
    errors = {}
    for key, raw in models.items():
        if raw.shape != y.shape:
            raise ValueError("Mismatched horizon")
        diff = m.bound(raw) - y
        mae = group_mean(abs(diff), who)
        errors[key] = mae.mean(axis=1)
        base = {
            "mae": mae.mean(axis=(0, 1)).tolist(),
            "bias": group_mean(diff, who).mean(axis=(0, 1)).tolist(),
            "floored": (raw < 1).sum(axis=(0, 1)).tolist(),
        }
        if full:
            base["time"] = mae.mean(axis=0).tolist()
            base["p90"] = np.percentile(abs(diff), 90, axis=(0, 1)).tolist()
        details["methods"][key] = base
    for k, error in errors.items():
        if k != baseline:
            if full:
                details["methods"][k]["paired"] = pair(error, errors[baseline])
            else:
                delta = error - errors[baseline]
                details["methods"][k]["delta"] = delta.mean(axis=0).tolist()
                details["methods"][k]["improved"] = (delta < 0).sum(axis=0).tolist()
    if full:
        second = "network" if baseline == "lag" else "joint"
        first = "ridge" if baseline == "lag" else "pulse"
        details["extra"] = {
            second + "Minus" + first.capitalize(): pair(errors[second], errors[first])
        }
        if baseline == "lag":
            details["extra"]["ridgeMinusMasked"] = pair(
                errors["ridge"], errors["masked"]
            )
            details["extra"]["ridgeMinusScalar"] = pair(
                errors["ridge"], errors["scalar"]
            )
        else:
            details["extra"]["jointMinusShift"] = pair(errors["joint"], errors["shift"])
    return details


def summary(cases, models, feedback=False):
    y = cases.y[:, 2:] if feedback else cases.y
    baseline = "keep" if feedback else "lag"
    result = describe(cases.who, y, models, baseline, True)
    tasks = {}
    for i, label in enumerate(d.GROUPS):
        hit = cases.task == i
        if len(np.unique(cases.who[hit])) >= 5:
            tasks[label] = describe(
                cases.who[hit], y[hit], {k: x[hit] for k, x in models.items()}, baseline
            )
    result["byTask"] = tasks
    return result


def empty(cases, feedback=False):
    return {
        key: np.full_like(cases.y[:, 2:] if feedback else cases.y, np.nan)
        for key in (m.UPDATE if feedback else m.INITIAL)
    }


def fill(test, mask, predicted, revised, table, params):
    if not mask.any():
        return
    x = test.x[mask]
    old, new = table[test.before[mask]], table[test.after[mask]]
    # No labels are passed until every original forecast in this fold exists.
    for key, y in m.issue(params, x, old, new).items():
        predicted[key][mask] = y
    for key, y in m.revise(params, x, old, new, test.y[mask, :2]).items():
        revised[key][mask] = y


def evaluate(data):
    changes = data.switches
    controls = data.controls
    predicted = empty(changes)
    revised = empty(changes, True)
    transfer = empty(changes)
    second = empty(changes, True)
    steady = empty(controls)
    updates = empty(controls, True)
    for p in range(len(data.references)):
        table, params = m.train(data, held=p)
        fill(changes, changes.who == p, predicted, revised, table, params)
        fill(controls, controls.who == p, steady, updates, table, params)
        for task in range(len(d.GROUPS)):
            mask = (changes.who == p) & (changes.task == task)
            if mask.any():
                unseen, other = m.train(data, held=p, omit=task)
                fill(changes, mask, transfer, second, unseen, other)
    return {
        "switch": predicted,
        "feedback": revised,
        "steady": steady,
        "steadyFeedback": updates,
        "transfer": transfer,
        "transferFeedback": second,
    }


def report(data, forecasts, model_digest):
    return {
        "plan": d.PLAN,
        "digest": model_digest,
        "source": d.raw.DOI,
        "seed": SEED,
        "resamples": N,
        "channels": list(d.CHANNELS),
        "selection": data.selection,
        **{
            key: summary(
                data.controls if key.startswith("steady") else data.switches,
                views,
                "feedback" in key.lower(),
            )
            for key, views in forecasts.items()
        },
    }


def neat(x):
    if isinstance(x, dict):
        return {k: neat(v) for k, v in x.items()}
    if isinstance(x, list):
        return [neat(v) for v in x]
    return round(x, 6) if isinstance(x, float) else x


def save(path, data, write):
    if write:
        path.write_text(data, encoding="utf-8")
    elif data != path.read_text(encoding="utf-8"):
        raise SystemExit("Stale " + path.name)


def run(data, write):
    weights = m.encode(m.model(*m.train(data)))
    digest = hashlib.sha256(weights.encode()).hexdigest()
    views = evaluate(data)
    scores = neat(report(data, views, digest))
    save(m.DEPLOY, weights, write)
    save(m.RESULT, m.encode(scores), write)
    print("Weights", digest)
    print("Switches", scores["switch"]["n"], "steady", scores["steady"]["n"])
    a = scores["switch"]["methods"]
    diff = a["ridge"]["paired"]
    print("Oxygen, lag and ridge", a["lag"]["mae"][0], a["ridge"]["mae"][0])
    print(
        "Paired", diff["delta"][0], diff["low"][0], diff["high"][0], diff["improved"][0]
    )
    return views


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = parser.parse_args()
    run(d.collect(args.folder), args.write)
