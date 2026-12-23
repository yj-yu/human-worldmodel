"""Post hoc lower bounds for any selector restricted to the two published peaks.

Reference-aware minima describe the current samples. They cannot be used as
predictions and never enter training, the primary analysis or the simulator.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import optical_archive as archive
    from . import optical_dalia as daily
    from . import optical_fit as fit
    from . import optical_model as model
else:
    import optical_archive as archive
    import optical_dalia as daily
    import optical_fit as fit
    import optical_model as model

OUTPUT = fit.FIT.with_name("optical_limits.json")


def bounds(series, estimates):
    summary, errors = fit.summary(series, estimates)
    first, second = (np.abs(estimates[k] - series.y) for k in ("optical", "discount"))
    best = np.minimum(first, second)
    restricted = np.where(series.peaks.changes, best, first)
    p = series.peaks
    legal = (estimates["learned"] == p.optical) | (
        p.changes & (estimates["learned"] == p.discount)
    )
    if not (
        legal.all()
        and np.array_equal(estimates["optical"], p.optical)
        and np.array_equal(estimates["discount"], p.discount)
    ):
        raise ValueError("Prediction outside the assumed class")

    def weighted(values):
        return float(fit.person_means(series, values).mean())

    minima = fit.person_means(series, best)
    gap = minima - errors["constant"]
    cost = weighted(restricted)
    return {
        "people": summary["people"],
        "windows": summary["windows"],
        "minimum_mae": float(minima.mean()),
        "threshold_minimum_mae": cost,
        "learned_excess_mae": summary["methods"]["learned"]["mae"] - cost,
        "minimum_minus_constant": float(gap.mean()),
        "people_constant_beats_minimum": int((gap > 0).sum()),
        "people_constant_ties_minimum": int((gap == 0).sum()),
        "both_miss": int((best > 10).sum()),
        "both_miss_rate": weighted(best > 10),
        "both_hit_rate": weighted(np.maximum(first, second) <= 10),
        "only_optical_hit_rate": weighted((first <= 10) & (second > 10)),
        "only_discount_hit_rate": weighted((second <= 10) & (first > 10)),
    }


def describe(series, estimates, report):
    if fit.compact(fit.summary(series, estimates)[0]) != {
        k: report[k] for k in ("people", "records", "windows", "methods")
    }:
        raise ValueError("Analysis no longer reproduces the published methods")
    activities = {}
    for activity in np.unique(series.activity):
        indices = series.activity == activity
        subset = series.select(indices)
        sub = {k: v[indices] for k, v in estimates.items()}
        if (
            fit.compact(fit.summary(subset, sub)[0])
            != report["activities"][str(activity)]
        ):
            raise ValueError("Activity no longer reproduces the published methods")
        activities[str(activity)] = bounds(subset, sub)
    return {"overall": bounds(series, estimates), "activities": activities}


def evaluate(path, records):
    exercise = fit.exercise_series(path, shifts=(0,))[0][0]
    result = describe(
        exercise,
        model.holdout(exercise),
        json.loads(fit.OUTPUT.read_text())["shifts"]["0"],
    )
    parts = {}
    for person, r in records:
        if person in parts:
            raise ValueError("Duplicate participant")
        parts[person] = daily.prepare(person, r)[0]
    if set(parts) != set(archive.PEOPLE):
        raise ValueError("Expected 15 unique participants")
    series = model.Series.combine([parts[k] for k in sorted(parts)])
    application = describe(
        series,
        daily.frozen().predict(series.peaks),
        json.loads(daily.OUTPUT.read_text()),
    )
    return {"exercise": result, "daily": application}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exercise", type=Path, help="PhysioNet wrist.zip")
    parser.add_argument("daily", type=Path, help="PPG-DaLiA archive or - for stdin")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = evaluate(args.exercise, archive.read(args.daily))
    fit.output(OUTPUT, result, args.check)
    for key, study in result.items():
        print(key, fit.compact(study["overall"]))
