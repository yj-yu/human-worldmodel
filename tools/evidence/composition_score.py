"""Time-aligned comparisons for overlapping activity and food logs.

The four trajectories keep known-empty channels distinct from unavailable
diaries. They are scored against the single recorded path. No labels for
unrealised schedules exist.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import composition_train as train
    from . import history_score as study
    from . import rollout_score as scores
else:
    import composition_train as train
    import history_score as study
    import rollout_score as scores

d, m = train.d, train.m
SEED = 21872
F = slice(d.HISTORY, None)
TRAJECTORIES = ("Z", "M", "A", "J")
SIGNALS = ("glucose", "pulse", "normalized")
END = np.subtract(d.ENDPOINTS, 1)


def edit(x, key):
    if key not in TRAJECTORIES or x.shape[1:] != (d.HISTORY + d.STEPS, len(d.INPUTS)):
        raise ValueError("Unknown branch or input geometry")
    if not (x[:, F, [12, 14]] == 1).all():
        raise ValueError("Meal and activity logs required")
    y = x.copy()
    if key in ("Z", "A"):
        y[:, F, 2:6] = 0
        y[:, F, 13] = 1
    if key in ("Z", "M"):
        y[:, F, 6:11] = 0
    return y


def first(flags):
    """Use the length as a sentinel so absent actions never trigger a test."""
    return np.where(flags.any(1), flags.argmax(1), flags.shape[1])


def gates(w):
    future = w.logs[:, F]
    food, motion = train.actions(future)
    meal, move = first(food), first(motion)
    last = np.maximum(meal, move)
    age = np.arange(d.STEPS)[None, :] - last[:, None]
    before = train.actions(w.logs[:, d.HISTORY - 1 : d.HISTORY])[1].ravel()
    joint = age >= 0
    main = {
        "joint": joint,
        "meal_first": joint & (meal < move)[:, None],
        "movement_first": joint & (move < meal)[:, None],
        "same_bin": joint & (meal == move)[:, None],
        "walking": joint & (future[:, :, 6] > 0).any(1)[:, None],
        "no_previous_motion": joint & ~before[:, None],
        "delayed": age >= 3,
    }
    return main


def additive(tracks):
    return tracks["M"] + tracks["A"] - tracks["Z"]


def predict(w, net, ridge):
    x = m.assemble(w)
    erased = w.readings.copy()
    erased[:, F] = np.nan
    if not np.array_equal(x, m.assemble(d.Windows(w.people, w.logs, erased))):
        raise ValueError("Future outcomes entered the model")
    single, direct = {}, {}
    for key in TRAJECTORIES:
        u = edit(x, key)
        single[key] = np.stack([m.predict([model], u) for model in net])
        direct[key] = m.linear_predict(ridge["F"], u)
    single["D"] = additive(single)
    if not np.allclose(direct["J"], additive(direct), atol=1e-9, rtol=0):
        raise ValueError("Linear comparator was not additive")
    prefix = ~gates(w)["joint"]
    gap = np.abs(single["J"] - single["D"])
    if np.max(gap[:, prefix], initial=0) > 1e-8:
        raise ValueError("Joint prediction changed before both inputs arrived")
    out = {k: v.mean(0) for k, v in single.items()}
    out["unknown"] = m.predict(net, x * m.policy("H"))
    out["hold"] = np.repeat(
        w.readings[:, d.HISTORY - 1 : d.HISTORY].astype(float), d.STEPS, axis=1
    )
    out["ridge"] = direct["J"]
    for j, seed in enumerate(m.SEEDS):
        for key in ("J", "D"):
            out[key + str(seed)] = single[key][j]
    return out


def grouped(w, root, baseline, arm):
    outputs = {}
    visited = np.zeros(len(w.people), dtype=int)
    for fold in range(7):
        net, ridge = train.load(w, root, baseline, arm, fold)
        test = m.split(w.people, fold)[2]
        visited[test] += 1
        for key, result in predict(w.subset(test), net, ridge).items():
            if key not in outputs:
                outputs[key] = np.full((len(w.people), *result.shape[1:]), np.nan)
            outputs[key][test] = result
    if (visited != 1).any() or any(not np.isfinite(y).all() for y in outputs.values()):
        raise ValueError("Incomplete predictions or overlap")
    return outputs


def paired(values):
    return {
        axis: study.contrast(column, seed=SEED)
        for axis, column in zip(SIGNALS, values.T, strict=True)
    }


def cell(w, output, gate, *, endpoint=None, main=False, context=False):
    """Count each origin equally *within* a person, irrespective of its duration."""
    observed = np.isfinite(w.future).all(-1)
    chosen = gate & observed
    if endpoint is not None:
        if endpoint not in END:
            raise ValueError("Ridge comparison available at three leads only")
        chosen = chosen & (np.arange(d.STEPS) == endpoint)
    use = chosen.any(1)
    people = w.people[use]
    summary = {
        "people": len(np.unique(people)),
        "origins": int(use.sum()),
        "pairs": int(chosen.sum()),
    }
    if summary["people"] < 5:
        return summary, None
    i, j = np.where(chosen)
    counts = chosen.sum(axis=1)[use]
    start = np.cumsum(counts) - counts

    def average(values):
        if values.shape != (len(i), 2) or not np.isfinite(values).all():
            raise ValueError("Invalid paired readings")
        by_origin = np.add.reduceat(values, start, axis=0) / counts[:, None]
        z = scores.person_mean(people, by_origin)
        return np.column_stack([z, np.mean(z / d.SCALE, axis=1)])

    target = w.future[i, j].astype(float)
    keys = ["J"]
    if main:
        keys += ["D", "M", "A", "Z", "hold", "unknown"]
    elif endpoint is not None:
        keys += ["hold", "unknown", "ridge"]
        if not context:
            keys += ["D", "M", "A", "Z"]
    else:
        keys += ["D"]

    def loss(key):
        idx = np.flatnonzero(END == endpoint)[0] if key == "ridge" else j
        return average(np.abs(output[key][i, idx] - target))

    error = {k: loss(k) for k in keys}
    summary["mae"] = {k: row.mean(0) for k, row in error.items()}
    if not context:
        summary["interaction"] = average(
            np.abs(output["J"][i, j] - output["D"][i, j])
        ).mean(0)
        summary["joint_minus"] = {k: paired(error["J"] - error[k]) for k in keys[1:]}
    if main:
        summary["by_seed"] = {
            str(seed): paired(loss("J" + str(seed)) - loss("D" + str(seed)))
            for seed in m.SEEDS
        }
    return summary, error


def report(w, output):
    rows = {}
    primary = None
    for name, gate in gates(w).items():
        rows[name], cost = cell(w, output, gate, main=name == "joint")
        if name == "joint":
            primary = cost
    endpoints = {}
    for minute in END:
        cats = train.categories(w.logs[:, d.HISTORY : d.HISTORY + minute + 1])
        table = {}
        for k, label in enumerate(("neither", "meal", "movement", "both")):
            mask = (cats == k)[:, None]
            table[label] = cell(w, output, mask, endpoint=minute, context=k != 3)[0]
        if sum(el["origins"] for el in table.values()) != len(w.people):
            raise ValueError("Endpoint denominator")
        endpoints[str((minute + 1) * 5)] = table
    rows["endpoints"] = endpoints
    return rows, primary


def compare(costs):
    apart = costs[train.APART]
    full = costs[train.ALL]
    diff = {
        arm: paired(apart["J"] - costs[arm]["J"])
        for arm in train.ARMS
        if arm != train.APART
    }
    diff["interaction_cost_apart_minus_all"] = paired(
        (apart["J"] - apart["D"]) - (full["J"] - full["D"])
    )
    return diff
