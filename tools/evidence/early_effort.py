"""Does early leg EMG improve second-minute forecasts? See EMG_EARLY_PLAN.md."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import early_data as e
    from . import effort_score as s
else:
    import early_data as e
    import effort_score as s

m = s.m
d = e.d
FIT = d.HERE / "early_fit.json"
RESULT = d.HERE / "early_results.json"
CORE = ("ridge", "emg", "motion", "fusion", "shared")
DEVICES = (*CORE, "placebo", "emg5", "emg30")
HIDDEN = tuple("blind" + k.capitalize() for k in CORE)
RULES = (*DEVICES, *HIDDEN)
PAIRS = (
    ("emg", "lag"),
    ("emg", "motion"),
    ("emg", "shared"),
    ("emg", "placebo"),
    ("fusion", "motion"),
    *((k, "blindRidge") for k in HIDDEN[1:]),
)


def inputs(history, old, new, channels, rule):
    """All model terms are formed before passing any label to a learner."""
    if rule not in RULES:
        raise ValueError("Unknown sensor model")
    hidden = rule in HIDDEN
    key = rule[5:].lower() if hidden else rule
    prior, z = m.response(history, old, old if hidden else new)
    if key == "ridge":
        return prior, z
    if key == "fusion":
        extra = np.column_stack((channels["emg"], channels["motion"]))
    elif key == "shared":
        extra = channels["emg"].mean(axis=1, keepdims=True)
    else:
        extra = channels[key]
    if not np.isfinite(extra).all() or (np.abs(extra) > 3).any():
        raise ValueError("Invalid sensor input")
    return prior, np.column_stack((z, extra))


def fit(readings, anchors, rules=RULES):
    c = readings.cases
    w = d.weights(c.who)
    models = {}
    for key in rules:
        prior, z = inputs(c.x, *anchors, readings.channels, key)
        models[key] = m.ridge(z, (c.y - prior) / m.SCALE, w)
    return models


def predict(history, old, new, channels, models):
    forecasts = {"lag": m.response(history, old, new)[0][:, 2:]}
    for key, weights in models.items():
        prior, z = inputs(history, old, new, channels, key)
        # The downloadable weights retain the scored minute only.
        # The in-memory fit has four predictions. Both end at 120 s.
        correction = m.adjust(z, weights)
        if correction.shape[1] not in (2, 4):
            raise ValueError("Expected two or four forecast bins")
        forecasts[key] = prior[:, 2:] + correction[:, -2:]
    return forecasts


def train(data, main, held=None, omit=None, rules=RULES):
    people = np.arange(len(data.references))
    if held is not None:
        if held not in people:
            raise ValueError("Missing test person")
        people = people[people != held]
    mask = np.isin(main.cases.who, people)
    if omit is not None:
        mask &= main.cases.task != omit
    sub = main.select(mask)
    table = d.means(data.references, people)
    anchors = d.anchored(data.references, sub.cases, people)
    weights = fit(sub, anchors, rules)
    if "ridge" in weights:
        # A change of cohort, reference leakage or feature scaling would
        # invalidate the pre-specified comparison.
        old_table, original = m.train(data, held, omit, with_net=False)
        np.testing.assert_array_equal(table, old_table)
        np.testing.assert_array_equal(weights["ridge"], original["ridge"])
    return table, weights


def evaluate(data, main, steady):
    ordinary = ("lag", *RULES)
    fields = ("lag", *CORE)

    def empty(rows, keys):
        return {k: np.full_like(rows.cases.y[:, 2:], np.nan) for k in keys}

    result = {
        "switch": empty(main, ordinary),
        "transfer": empty(main, fields),
        "steady": empty(steady, fields),
    }

    def put(which, readings, mask, table, models):
        rows = readings.select(mask)
        if not len(rows.cases):
            return
        c = rows.cases
        keep = {k: w for k, w in models.items() if k in result[which]}
        y = predict(c.x, table[c.before], table[c.after], rows.channels, keep)
        for key, values in y.items():
            result[which][key][mask] = values

    for person in range(len(data.references)):
        table, models = train(data, main, person)
        held = main.cases.who == person
        put("switch", main, held, table, models)
        put("steady", steady, steady.cases.who == person, table, models)
        for task in np.unique(main.cases.task[held]):
            tab, other = train(data, main, person, task, rules=CORE)
            put("transfer", main, held & (main.cases.task == task), tab, other)
    return result


def describe(who, y, forecasts):
    result = s.describe(who, y, forecasts, "ridge", False)
    err = {}
    for key, raw in forecasts.items():
        diff = np.abs(m.bound(raw) - y)
        by_person = s.group_mean(diff, who)
        err[key] = by_person.mean(axis=1)
        record = result["methods"][key]
        record["time"] = by_person.mean(axis=0).tolist()
    for key, record in result["methods"].items():
        if key != "ridge":
            record.pop("delta")
            record.pop("improved")
            record["paired"] = s.pair(err[key], err["ridge"])
    result["extra"] = {
        u + "Minus" + v[0].upper() + v[1:]: s.pair(err[u], err[v])
        for u, v in PAIRS
        if u in err and v in err
    }
    return result


def summary(cases, forecasts):
    y = cases.y[:, 2:]
    result = describe(cases.who, y, forecasts)
    subsets = {}
    for j, label in enumerate(d.GROUPS):
        mask = cases.task == j
        if len(np.unique(cases.who[mask])) >= 5:
            subsets[label] = s.describe(
                cases.who[mask],
                y[mask],
                {k: a[mask] for k, a in forecasts.items()},
                "ridge",
                False,
            )
    result["byTask"] = subsets
    return result


def export(data, main):
    table, params = train(data, main)
    return {
        "format": "hwm.early.v1",
        "source": d.raw.DOI,
        "plan": e.PLAN,
        "channels": list(d.CHANNELS),
        "muscles": list(e.MUSCLES),
        "sites": list(e.SITES),
        "lag": m.GAIN.tolist(),
        "scale": m.SCALE.tolist(),
        "center": m.CENTER.tolist(),
        "actions": {str(k): table[k].tolist() for k in d.CODES},
        "window": [-60, 0, 15],
        "targets": [[60, 90], [90, 120]],
        "weights": {
            k: np.array(w)[:, 10:].tolist()
            for k, w in params.items()
            if k in (*CORE, *HIDDEN)
        },
    }


def report(data, audit, scores, digest):
    original = json.loads((d.HERE / "effort_results.json").read_text())
    result = {
        "source": d.raw.DOI,
        "plan": e.PLAN,
        "digest": digest,
        "channels": list(d.CHANNELS),
        "seed": s.SEED,
        "resamples": s.N,
        "audit": audit,
    }
    for key, v in scores.items():
        cases = data.controls if key == "steady" else data.switches
        section = summary(cases, v)
        result[key] = section
        published = "feedback" if key == "switch" else key + "Feedback"
        gold = original[published]["methods"]["keep"]
        np.testing.assert_allclose(
            section["methods"]["ridge"]["mae"], gold["mae"], atol=5.1e-7, rtol=0
        )
    primary = result["switch"]["methods"]["emg"]["paired"]
    result["consistent"] = bool(primary["high"][0] < 0 and primary["improved"][0] >= 8)
    return s.neat(result)


def calculate(data, main, steady, audit):
    fits = m.encode(export(data, main))
    scores = evaluate(data, main, steady)
    digest = hashlib.sha256(fits.encode()).hexdigest()
    stats = report(data, audit, scores, digest)
    return fits, stats, scores


def run(folder, write):
    fits, stats, _ = calculate(*e.collect(folder))
    for path, content in ((FIT, fits), (RESULT, m.encode(stats))):
        if write:
            path.write_text(content, encoding="utf-8")
        elif path.read_text(encoding="utf-8") != content:
            raise SystemExit("Stale " + path.name)
    print(
        "EMG oxygen MAE",
        stats["switch"]["methods"]["emg"]["mae"][0],
        "consistent",
        stats["consistent"],
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    run(args.cache, args.write)
