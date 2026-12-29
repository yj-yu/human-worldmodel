"""Exploratory paired change models specified after the initial tuning results."""

from __future__ import annotations

import numpy as np

from .expiration_data import Sample, Traces
from .expiration_models import (
    Calibration,
    Moments,
    PENALTIES,
    average,
    constrain,
    errors,
    forecasts,
    linear_moments,
    score,
)
from .phenoage import interval

UPDATES = ("volume", "last", "two", "profile", "prior", "joint")
LANDMARKS = (0, 2, 4, 9, 19, 49)


def features(kind, x, x0, y0, reverse=False):
    dx = x - x0
    if dx.ndim != 2 or dx.shape[1] != 10 or x.shape != x0.shape or y0.shape != (len(dx), 50):
        raise ValueError("Expected a matched previous trial")
    if reverse:
        dx = -dx
    dv = dx.sum(axis=1, keepdims=True)
    end = dx[:, -1:]
    if kind == "volume":
        return dv
    if kind == "last":
        return end
    if kind == "two":
        return np.hstack((dv, end))
    if kind == "profile":
        return dx
    landmarks = y0[:, LANDMARKS]
    if kind == "prior":
        return landmarks
    if kind == "joint":
        return np.hstack((x0, landmarks, dx))
    raise ValueError("Unknown change model")


def training(a: Sample):
    p, o = a.current, a.previous
    return {k: linear_moments(features(k, p.x, o.x, o.y), p.y - o.y, p.weight, k) for k in UPDATES}


def predict(model, x, x0, y0, reverse=False):
    a = features(model.kind, x, x0, y0, reverse)
    return constrain(y0 + model.linear(a[:, model.indices]))


def tune_changes(stats: dict[str, Moments], b: Sample):
    p, o = b.current, b.previous
    grid, models = {}, {}
    for name, m in stats.items():
        candidates = [m.fit(t) for t in PENALTIES]
        values = [score(p.y, predict(f, p.x, o.x, o.y), p.weight) for f in candidates]
        grid[name] = values
        at = min(range(len(values)), key=lambda i: (values[i], -PENALTIES[i]))
        models[name] = candidates[at]
    return grid, models


def evaluate_changes(design: dict, p: Traces, o: Traces, base: Calibration, models: dict):
    import pandas as pd

    if not np.array_equal(p.subject, o.subject) or np.any(p.order <= o.order):
        raise ValueError("Effort order mismatch")
    estimators = forecasts(base, p.x, o.x, o.y)
    estimates = {name: estimators[name] for name in ("history", "memory", "replay", "blend")}
    estimates.update({k: predict(m, p.x, o.x, o.y) for k, m in models.items()})
    estimates["reverse"] = predict(models["profile"], p.x, o.x, o.y, reverse=True)
    outcome = {name: errors(p.y, y) for name, y in estimates.items()}
    pairs = [("blend", k) for k in UPDATES] + [("two", "profile"), ("profile", "joint")]
    differences = np.column_stack([outcome[a] - outcome[b] for a, b in pairs])
    strata = pd.DataFrame(
        [(s, u) for s, units in design.items() for u in units], columns=["SDMVSTRA", "SDMVPSU"]
    )
    frame = pd.DataFrame(dict(SDMVSTRA=p.stratum, SDMVPSU=p.psu, weight=p.weight))
    df, bounds = interval(
        frame, strata, average(differences, p.weight), lambda data, w: average(differences, w)
    )
    return dict(
        pairs=len(p),
        df=int(df),
        maeML={name: average(row, p.weight) for name, row in outcome.items()},
        horizons={name: average(1000 * np.abs(y - p.y), p.weight) for name, y in estimates.items()},
        contrast=[
            dict(first=a, second=b, gain=point, low=lo, high=hi)
            for (a, b), (point, lo, hi) in zip(pairs, bounds, strict=True)
        ],
    )


def results(c, fit, models):
    primary = c.sample
    wide = c.sensitivity
    return dict(
        main=evaluate_changes(primary.design, primary.current, primary.previous, fit, models),
        repeat=evaluate_changes(primary.design, primary.third, primary.second, fit, models),
        sensitivity=evaluate_changes(wide.design, wide.current, wide.previous, fit, models),
    )
