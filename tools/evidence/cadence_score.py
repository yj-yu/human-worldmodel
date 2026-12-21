"""Compare two history spans at a fixed budget and preserve device pairing."""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import cadence_train as fit
    from . import history_score as history
else:
    import cadence_train as fit
    import history_score as history

d, m = fit.d, fit.m
old = fit.history
SEED = 20261228
HORIZONS = (60, 120)
NAMES = (old.FULL, old.LAST, fit.SPACED, fit.RECENT)
MASK = "mask_at_test"
HOLD = "hold"
AT = np.array([h // 5 - 1 for h in HORIZONS])


def summary(cost):
    detail = history.contrast(cost, seed=SEED)
    return {
        "mean": detail["change"],
        "limits": detail["limits"],
        "omission": detail["omission"],
        "negative": detail["improved"],
        "tie": detail["tie"],
        "positive": len(cost) - detail["improved"] - detail["tie"],
    }


def load(root, hist, base, fold, cadence=True):
    models = {}
    for key in NAMES if cadence else NAMES[:2]:
        if key in fit.KEEP:
            manifest = fit.MANIFEST
            path = fit.path(root, key, fold)
        else:
            manifest = old.MANIFEST
            path = old.file(hist, base, key, fold)
        info = json.loads(manifest.read_text())
        if old.control.digest(path) != info["fits"][key]["sha256"][fold]:
            raise ValueError("Wrong frozen weights")
        models[key] = old.original.restore(json.loads(path.read_text()))[0]
    return models


def restrict(w, key):
    if key in fit.KEEP:
        return fit.restrict(w, key)
    return old.restrict(w, key)


def predict(models, w):
    forecasts = {}
    mask = m.policy("H")
    # Replace all future samples and all future action logs. The model must
    # have identical inputs, including active ages and carried levels.
    logs = w.logs.copy()
    logs[:, d.HISTORY :, 2:] = 0
    r = w.readings.copy()
    r[:, d.HISTORY :] = np.nan
    empty = d.Windows(w.people, logs, r)
    for key, weights in models.items():
        x = m.assemble(restrict(w, key)) * mask
        y = m.assemble(restrict(empty, key)) * mask
        if not np.array_equal(x, y):
            raise ArithmeticError("Future information in inputs")
        forecasts[key] = m.predict(weights, x)[:, AT, 0].astype(float)
        if key == fit.SPACED:
            forecasts[MASK] = m.predict(models[old.FULL], x)[:, AT, 0].astype(float)
    forecasts[HOLD] = np.repeat(r[:, d.HISTORY - 1, :1], len(AT), axis=1).astype(float)
    if not all(np.isfinite(a).all() for a in forecasts.values()):
        raise ValueError("Incomplete forecasts")
    return forecasts


def enough(people):
    return len(np.unique(people)) >= 5


def clock_scores(ids, y, truth):
    if not enough(ids):
        return {"omitted": "Fewer than five people"}
    errors = {
        k: history.scores.person_mean(ids, np.abs(x - truth)) for k, x in y.items()
    }
    ref = errors[fit.SPACED]
    results = []
    for i, h in enumerate(HORIZONS):
        results.append(
            {
                "minutes": h,
                "mae": {k: a[:, i].mean() for k, a in errors.items()},
                "spaced_minus": {
                    k: summary(ref[:, i] - a[:, i])
                    for k, a in errors.items()
                    if k != fit.SPACED
                },
                "full_minus_last": summary(
                    errors[old.FULL][:, i] - errors[old.LAST][:, i]
                ),
            }
        )
    return {"people": len(np.unique(ids)), "origins": len(ids), "scores": results}


def grouped(w, external, folders, reference):
    estimates = {}
    test_count = np.zeros(len(w.people), int)
    for fold in [7] if external else range(7):
        idx = np.flatnonzero(
            np.ones(len(w.people), bool) if external else m.split(w.people, fold)[2]
        )
        test_count[idx] += 1
        pred = predict(load(*folders, fold), w.subset(idx))
        for name, a in pred.items():
            if name not in estimates:
                estimates[name] = np.full((len(w.people), len(AT)), np.nan)
            estimates[name][idx] = a
    if (test_count != 1).any() or any(
        not np.isfinite(x).all() for x in estimates.values()
    ):
        raise ArithmeticError("Incomplete assignments")
    report = {}
    for key, keep in [
        ("all", np.ones(len(w.people), bool)),
        ("complete", np.isfinite(w.readings[:, : d.HISTORY, 0]).all(axis=1)),
    ]:
        report[key] = clock_scores(
            w.people[keep],
            {k: v[keep] for k, v in estimates.items()},
            w.future[keep][:, AT, 0],
        )
    if (
        report["all"]["origins"] != reference["origins"]
        or report["complete"]["origins"] != reference["complete_cgm"]
    ):
        raise ValueError("Coverage changed")
    for i, row in enumerate(report["all"]["scores"]):
        for name in (old.FULL, old.LAST, HOLD):
            if abs(row["mae"][name] - reference["mae"][name][i + 1][0]) > 1e-5:
                raise ValueError("Reference prediction changed")
    return report
