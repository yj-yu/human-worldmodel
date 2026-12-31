"""Exploratory protocol and reforecast controls. See EXERCISE_STEP_FOLLOWUP.md."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import exercise_step_assets as lock
    from . import exercise_step_data as data
    from . import exercise_step_fit as fit
    from . import exercise_step_model as m
    from . import exercise_step_score as scoring
else:
    import exercise_step_assets as lock
    import exercise_step_data as data
    import exercise_step_fit as fit
    import exercise_step_model as m
    import exercise_step_score as scoring


FOLLOWUP = "536d3155f5f2a6efd4d09fc59f9acf4a7c276856"
OUTPUT = m.HOME / "exercise_step_controls.json"
METHODS = ("action", "stage", "single", "previous")
STAGES = {"minute": (2, m.ONSET), "long": (4, m.ONSET), "steady": (4, (180,))}


def fit_linear(w):
    if w.steps != 1 or w.power is None:
        raise ValueError("one-step workload required")
    y = (w.truth[:, 0] - w.history[:, -1]) / m.DELTA
    weights = m.masses(w.group)
    x = m.inputs(w.history, w.power, "action")
    return {
        "action": fit.linear(x, y, weights),
        "previous": fit.linear(x[:, :-1], y, weights),
        "single": [
            fit.linear(m.design(w.history, [j], w.power), y[:, j : j + 1], weights)
            for j in range(5)
        ],
    }


def predict(models, history, power, mode):
    steps = power.shape[1] - 4
    if mode == "action":
        return m.rollout(history, steps, models, mode, power)
    if mode not in ("previous", "single") or steps not in range(1, 5):
        raise ValueError("recursive control")
    h = history
    rows = []
    for i in range(steps):
        w = power[:, i : i + 5]
        if mode == "previous":
            # Remove precisely the final change. At step two the first
            # prescribed load is known but the second is still hidden.
            x = m.inputs(h, w, "action")[:, :-1]
            z = m.evaluate(x, models[mode])
        else:
            z = np.column_stack(
                [
                    m.evaluate(m.design(h, [j], w), model)
                    for j, model in enumerate(models[mode])
                ]
            )
        value = np.maximum(0, h[:, -1] + z * m.DELTA)
        rows.append(value)
        h = np.concatenate((h[:, 1:], value[:, None, :]), axis=1)
    return np.stack(rows, axis=1)


def update(w):
    """Admit only the first minute. Last 60 s remain sealed for scoring."""
    if w.steps != 4 or w.power is None:
        raise ValueError("two complete minutes required")
    return np.concatenate((w.history[:, 2:], w.truth[:, :2]), axis=1), w.power[:, 2:]


def average_changes(train, elapsed=0):
    h = train.history if not elapsed else update(train)[0]
    inc = train.truth[:, elapsed:] - h.mean(axis=1, keepdims=True)
    # One episode per stage per rider. Do not mix the two horizons.
    return {
        end: scoring.people(train.group[train.end == end], inc[train.end == end]).mean(
            0
        )
        for end in np.unique(train.end)
    }


def stage_reference(train, test, elapsed=0):
    if (
        set(train.group) & set(test.group)
        or train.steps != test.steps
        or elapsed not in (0, 2)
    ):
        raise ValueError("stage reference")
    h = test.history if not elapsed else update(test)[0]
    inc = average_changes(train, elapsed)
    if not set(test.end) <= set(inc):
        raise ValueError("no training episode at this stage")
    return h.mean(axis=1, keepdims=True) + np.stack([inc[e] for e in test.end])


def outside_fold(training, targets):
    out = {k: {} for k in targets}
    for j in range(5):
        keep = training.group % 5 != j
        if keep.all():
            continue
        models = fit_linear(training.keep(keep))
        for key, w in targets.items():
            mask = w.group % 5 == j
            if not mask.any():
                continue
            test = w.keep(mask)
            train = w.keep(~mask)
            if not set(test.group) <= set(training.group[~keep]):
                raise ValueError("unrecognized test group")
            work = {
                k: predict(models, test.history, test.power, k)
                for k in METHODS
                if k != "stage"
            }
            work["stage"] = stage_reference(train, test)
            if w.steps == 4:
                h, p = update(test)
                work["updated"] = predict(models, h, p, "action")
                work["updated_stage"] = stage_reference(train, test, 2)
            for name, pred in work.items():
                if name not in out[key]:
                    out[key][name] = np.full((len(mask), *pred.shape[1:]), np.nan)
                out[key][name][mask] = pred
    return out


def summary(group, truth, forecasts):
    n = len(np.unique(group))
    take = scoring.bootstrap(n)
    rows = {}
    ref = next(iter(forecasts))
    for j, name in enumerate(m.SIGNALS):
        stats = {}
        losses = {}
        for k, pred in forecasts.items():
            if pred.shape != truth.shape or not np.isfinite(pred).all():
                raise ValueError("incomplete estimate")
            error = pred[:, :, j] - truth[:, :, j]
            losses[k] = scoring.people(group, np.abs(error).mean(1))
            stats[k] = {
                "mae": scoring.rnd(losses[k].mean()),
                "bias": scoring.rnd(scoring.people(group, error.mean(1)).mean()),
            }
        pairs = {
            ref + "-" + k: scoring.paired(losses[ref] - v, take)
            for k, v in losses.items()
            if k != ref
        }
        rows[name] = {"models": stats, "paired": pairs}
    return {"people": n, "issues": len(group), "steps": truth.shape[1], "metrics": rows}


def summarize(w, truth, forecasts):
    combined = summary(w.group, truth, forecasts)
    by_load = {}
    for watts in np.unique(w.power[:, 4]):
        mask = w.power[:, 4] == watts
        if len(np.unique(w.group[mask])) < 5:  # omit small strata from grouped release
            continue
        by_load[str(int(watts))] = summary(
            w.group[mask], truth[mask], {k: v[mask] for k, v in forecasts.items()}
        )
    return {**combined, "load": by_load}


def condition(files, offset):
    groups, _ = data.summarize(files, True, offset)
    training = data.windows(groups)[0]
    targets = {k: data.windows(groups, *args)[0] for k, args in STAGES.items()}
    forecasts = outside_fold(training, targets)
    result = {}
    for key, w in targets.items():
        v = forecasts[key]
        result[key] = summarize(w, w.truth, {k: v[k] for k in METHODS})
        if key == "minute":
            result["first"] = summarize(
                w, w.truth[:, :1], {k: v[k][:, :1] for k in METHODS}
            )
        if w.steps == 4:
            result[key + "_second"] = summarize(
                w,
                w.truth[:, 2:],
                {
                    "updated": v["updated"],
                    "action": v["action"][:, 2:],
                    "updated_stage": v["updated_stage"],
                },
            )
    return result


def results(files):
    import json

    known = json.loads(lock.read("cv", lock.CV))
    result = {"followup": FOLLOWUP, "cv": lock.CV}
    for k, offset in (("nominal", 0), ("sensitivity", 5)):
        tasks = condition(files, offset)
        for name in ("minute",) if offset else STAGES:
            # The original recursive estimates and population must not change.
            before = known[k]["tasks"][name]
            current = tasks[name]
            if (
                before["issues"] != current["issues"]
                or before["people"] != current["people"]
            ):
                raise ValueError("changed evaluation population")
            for signal, values in before["metrics"].items():
                now = current["metrics"][signal]["models"]["action"]
                if any(values["models"]["action"][key] != x for key, x in now.items()):
                    raise ValueError("changed estimate")
        result[k] = tasks
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    m.save(results(data.brno(args.brno)), OUTPUT, args.check)


if __name__ == "__main__":
    main()
