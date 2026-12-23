"""Participant-held-out development of the wrist pulse selector.

Raw files stay outside the checkout. Only aggregate scores and the single
full exercise fit are exported. See OPTICAL_PROTOCOL.md for the advance plan.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import optical_data as data
    from . import optical_model as model
else:
    import optical_data as data
    import optical_model as model

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "optical_exercise.json"
FIT = HERE / "optical_fit.json"
DRAWS = 10_000


def person_means(series, values):
    _, index = np.unique(series.subject, return_inverse=True)
    w = model.weights(series.subject, series.record)
    return np.bincount(index, weights=values * w) / np.bincount(index, weights=w)


def summary(series, estimates):
    if not len(series.y) or not np.isfinite(series.y).all():
        raise ValueError("Missing reference rates")
    weights = model.weights(series.subject, series.record)
    stats = {}
    person = {}
    for key in model.METHODS:
        predicted = estimates[key]
        if predicted.shape != series.y.shape or not np.isfinite(predicted).all():
            raise ValueError("Invalid pulse estimate")
        signed = predicted - series.y
        absolute = np.abs(signed)
        person[key] = person_means(series, absolute)
        changed = predicted != estimates["optical"]
        stats[key] = {
            "mae": float(person[key].mean()),
            "bias": float(weights @ signed),
            "above_10": float(weights @ (absolute > 10)),
            "changed": float(weights @ changed),
            "changed_n": int(changed.sum()),
        }
    return {
        "people": len(np.unique(series.subject)),
        "records": len(np.unique(series.record)),
        "windows": len(series.y),
        "methods": stats,
    }, person


def evaluate(series, estimates, seed):
    result, errors = summary(series, estimates)
    people = result["people"]
    rng = np.random.Generator(np.random.PCG64(seed))
    picks = rng.integers(0, people, size=(DRAWS, people))
    comparisons = {}
    for left, right in (
        ("learned", "optical"),
        ("learned", "discount"),
        ("discount", "optical"),
    ):
        delta = errors[left] - errors[right]
        draws = delta[picks].mean(axis=1)
        comparisons[left + "_minus_" + right] = {
            "difference": float(delta.mean()),
            "interval": np.quantile(draws, [0.025, 0.975]).tolist(),
            "improved": int(np.sum(delta < 0)),
            "tied": int(np.sum(delta == 0)),
            "min": float(delta.min()),
            "max": float(delta.max()),
        }
    result.update(
        {"seed": seed, "draws": DRAWS, "contrasts": comparisons, "activities": {}}
    )
    for activity in np.unique(series.activity):
        j = series.activity == activity
        sub = {k: v[j] for k, v in estimates.items()}
        result["activities"][str(activity)] = summary(series.select(j), sub)[0]
    return result


def exercise_series(path, shifts=(0, -1, 1)):
    counters = {i: Counter() for i in shifts}
    batches = {i: [] for i in counters}
    notes = 0
    peaks = 0
    for record, (name, signals, beats, skipped) in enumerate(data.read(path)):
        notes += skipped
        peaks += len(beats)
        person, activity = name.split("_", 1)
        x = data.windows(signals, data.RATE)
        for shift, items in batches.items():
            y, ok = data.references(len(signals), beats, shift)
            keep, c = data.valid(x, y, ok)
            counters[shift].update(c)
            n = int(keep.sum())
            items.append(
                model.Series(
                    y[keep],
                    np.full(n, int(person[1:])),
                    np.full(n, record),
                    np.full(n, activity),
                    model.extract(x[keep]),
                )
            )
    series = {i: model.Series.combine(items) for i, items in batches.items()}
    return series, counters, notes, peaks


def exercise(path):
    series, counters, notes, peaks = exercise_series(path)
    fit = model.fit(series[0])
    artifact = {
        "development": "10.13026/c2pq1x",
        "rate": model.FREQ,
        "seconds": data.SIZE,
        "bpm_range": [model.FIRST, model.LAST],
        "distance_gt": model.MIN_DISTANCE,
        "penalty": model.PENALTY,
        "features": list(model.FEATURES),
        "fit_windows": int(series[0].peaks.changes.sum()),
        "selector": fit.export(),
    }
    result = {
        "manifest_sha256": data.SHA,
        "beats": peaks,
        "ignored_notes": notes,
        "shifts": {},
    }
    for shift, x in series.items():
        estimates = model.holdout(x)
        result["shifts"][str(shift)] = {
            "selection": dict(counters[shift]),
            **evaluate(x, estimates, 84271),
        }
    return artifact, result


def compact(obj):
    if isinstance(obj, float):
        return round(obj, 10)
    if isinstance(obj, list):
        return [compact(v) for v in obj]
    if isinstance(obj, dict):
        return {k: compact(v) for k, v in obj.items()}
    return obj


def output(path, values, check):
    text = json.dumps(compact(values), indent=2, allow_nan=False) + "\n"
    if check:
        if path.read_text(encoding="utf-8") != text:
            raise ValueError("Different result for " + path.name)
    else:
        path.write_text(text, encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.download:
        data.download(args.directory)
    artifact, report = exercise(args.directory / "wrist.zip")
    output(FIT, artifact, args.check)
    output(OUTPUT, report, args.check)
    print("Change windows", artifact["fit_windows"])
    for shift, d in compact(report)["shifts"].items():
        print("ECG shift", shift, d["selection"])
        print({k: r["mae"] for k, r in d["methods"].items()})
        print(d["contrasts"]["learned_minus_optical"])


if __name__ == "__main__":
    main()
