"""Participant-balanced summaries. Never serialize the underlying panels."""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_sensor_model as m
else:
    import meal_sensor_model as m


def rounded(x):
    if isinstance(x, np.ndarray):
        return rounded(x.tolist())
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [rounded(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 10)
    if isinstance(x, np.integer):
        return int(x)
    return x


def dump(path: Path, report, check):
    text = (
        json.dumps(
            rounded(report),
            sort_keys=True,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
        )
        + "\n"
    )
    if check:
        if path.read_text(encoding="utf-8") != text:
            raise ValueError(f"Rebuild differs for {path.name}")
    else:
        path.write_text(text, encoding="utf-8")


def report(groups, target, point, bands):
    """Means by person, with equal weight over their meals and targets."""
    groups = np.asarray(groups)
    people, ix = np.unique(groups, return_inverse=True)
    n = len(people)
    if (
        n < 5
        or groups.ndim != 1
        or target.shape != (len(groups), 2)
        or not np.isfinite(target).all()
    ):
        raise ValueError("Need two targets for each visit and at least five people")
    if set(point) != set(m.METHODS) or set(bands) - set(point):
        raise ValueError("Incomplete comparisons")
    counts = np.bincount(ix)

    def personal(a):
        x = np.zeros((n, 2))
        np.add.at(x, ix, a)
        return x / counts[:, None]

    draw = np.random.default_rng(m.SEED).integers(n, size=(10000, n))

    def contrast(a, b):
        delta = a - b
        resampled = delta[draw].mean(axis=1)
        return {
            "delta": delta.mean(),
            "interval": np.quantile(resampled, (0.025, 0.975)),
            "improved": int((delta < 0).sum()),
            "tied": int((delta == 0).sum()),
        }

    outcome = {
        "people": n,
        "visits": len(groups),
        "observed": personal(target).mean(axis=0),
    }
    errors = {}
    methods = {}
    for key, forecast in point.items():
        if forecast.shape != target.shape or not np.isfinite(forecast).all():
            raise ValueError("Missing forecasts")
        deviation = forecast - target
        errors[key] = personal(np.abs(deviation))
        row = {
            "mae": errors[key].mean(),
            "bias": personal(deviation).mean(),
            "times": errors[key].mean(axis=0),
            "mean": personal(forecast).mean(axis=0),
        }
        if key in bands:
            half = bands[key]
            if half.shape != target.shape or not (np.isfinite(half) & (half > 0)).all():
                raise ValueError("Invalid bands")
            covered = personal(np.abs(deviation) <= half)
            row.update(
                coverage=covered.mean(),
                coverage_by_time=covered.mean(axis=0),
                width=2 * personal(half).mean(axis=0),
            )
        methods[key] = row
    outcome["methods"] = methods
    comparisons = [(m.MAIN, key) for key in m.METHODS if key != m.MAIN]
    comparisons.extend(
        ("signals_both", key)
        for key in ["decay", "latest", "signals_last", "signals_prior"]
    )
    outcome["contrasts"] = {
        f"{a}_vs_{b}": contrast(errors[a].mean(axis=1), errors[b].mean(axis=1))
        for a, b in comparisons
    }
    outcome["primary_by_time"] = [
        contrast(errors[m.MAIN][:, i], errors["decay"][:, i]) for i in range(2)
    ]
    return outcome


def targets(raw):
    # The prediction starts at minute 45. Both report times are later.
    return {k: v[:, [j - 2 for j in m.COLS]] for k, v in raw.items()}


def evaluate(model, ids, early, simulation, observed):
    points, bands = m.apply(model, early, simulation)
    return report(ids, observed, targets(points), targets(bands))
