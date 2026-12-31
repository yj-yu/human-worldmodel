"""Evaluation for previously unseen people and measurement sites."""

from __future__ import annotations

import numpy as np

from . import meal_heart as metrics
from .meal_heart_model import by_person, weights
from .meal_innovation_fit import predict


def issue(model, group):
    """For each time, the predictor gets only then-observable columns."""
    results = {}
    for k in (1, 2, 3):
        records = predict(model, group.x, group.y[:, :k])
        if k == 1:
            for name, limits in model["bands"].items():
                records["radius_" + name] = np.broadcast_to(
                    limits, (len(group.person), 3)
                )
            for name, coef in model["updates"]["1"].items():
                if name in ("food", "context"):
                    records["gain_" + name] = np.broadcast_to(
                        coef, (len(group.person), 3)
                    )
        results[k] = records
    return results


def scoring_table(d, forecasts):
    w = weights(d.person)
    scores = {}
    for name, v in forecasts.items():
        if name.startswith(("radius_", "gain_")):
            continue
        if v.shape != d.y.shape or not np.isfinite(v).all():
            raise ArithmeticError(name)
        scores[name] = metrics.score(d, v)
    result = {"models": scores}
    rivals = ["ridge", "last", "average"]
    result["primary"] = {
        key: metrics.compare(d, forecasts["updated"], forecasts[key]) for key in rivals
    }
    result["passed"] = all(q["passes"] for q in result["primary"].values())
    pairs = [
        ("updated", "carry"),
        ("updated", "half"),
        ("updated", "noFood"),
        ("updated", "direct"),
        ("noFood", "context"),
    ]
    if "neural" in scores:
        pairs.extend([("neural", "updated"), ("neural", "direct"), ("neural", "ridge")])
    result["other"] = {
        a + "-" + b: metrics.compare(d, forecasts[a], forecasts[b]) for a, b in pairs
    }
    if "radius_updated" in forecasts:
        bands = {}
        for name in ("ridge", "updated"):
            radius = forecasts["radius_" + name]
            error = abs(forecasts[name] - d.y)
            inside = error <= radius
            bands[name] = {
                "radius": w @ radius,
                "coverage": w @ inside,
                "whole": w @ inside.all(axis=1),
                "mean": w @ inside.mean(axis=1),
            }
        result["bands"] = bands
        result["gains"] = {}
        for name in ["food", "context"]:
            coef = forecasts["gain_" + name]
            result["gains"][name] = {
                "min": coef.min(axis=0),
                "max": coef.max(axis=0),
                "mean": w @ coef,
            }
    return result


def pairing(person, session, y, forecasts):
    eligible = (person[:, None] == person) & (session[:, None] == session)
    np.fill_diagonal(eligible, False)
    idx = np.flatnonzero(eligible.any(axis=1))
    if not len(idx):
        return None
    err = forecasts["updated"] - forecasts["ridge"]
    same = abs(forecasts["updated"][idx] - y[idx])
    wrong = np.stack(
        [abs(forecasts["ridge"][i] + err[eligible[i]] - y[i]).mean(axis=0) for i in idx]
    )
    delta = by_person(person[idx], same - wrong)
    effect = delta.mean(axis=1)
    rng = np.random.default_rng(metrics.SEED)
    sample = rng.integers(0, len(effect), (metrics.RESAMPLES, len(effect)))
    w = weights(person[idx])
    return {
        "people": len(effect),
        "meals": len(idx),
        "orderedComparisons": eligible.sum(),
        "correct": w @ same.mean(axis=1),
        "wrong": w @ wrong.mean(axis=1),
        "time": delta.mean(axis=0),
        "delta": effect.mean(),
        "interval": np.quantile(effect[sample].mean(axis=1), [0.025, 0.975]),
        "improved": (effect < 0).sum(),
    }


def score(d, session, forecasts):
    person = d.person
    result = {"participants": len(np.unique(person)), "meals": len(person)}
    for k in (1, 2, 3):
        result[str(30 * k)] = scoring_table(d.prefix(k), forecasts[k])
    result["matching"] = pairing(person, session, d.y[:, 1:], forecasts[1])
    return result


def cross(data, fitter, *, net=True, progress=None):
    stats = []
    folds = {}
    seen = np.zeros(len(data.person), int)
    for j, who in enumerate(np.unique(data.person)):
        test = data.person == who
        model, run = fitter(data.subset(~test), net=net)
        current = issue(model, data.subset(test))
        stats.extend(run)
        if progress:
            progress(j + 1)
        for k, outputs in current.items():
            fold = folds.setdefault(k, {})
            for name, v in outputs.items():
                if name not in fold:
                    fold[name] = np.empty((len(data.person), v.shape[1]))
                fold[name][test] = v
        seen[test] += 1
    if np.any(seen != 1):
        raise ArithmeticError("Missing or duplicated participant forecasts")
    return folds, stats
