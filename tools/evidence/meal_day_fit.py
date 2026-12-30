"""Estimate a one-hour predictor and calibrate on unseen people within Brno."""

from __future__ import annotations

import argparse
from itertools import combinations
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_day_data as data
    from . import meal_day_model as model
    from . import meal_day_score as score
    from . import meal_hour_fit as prior
    from .meal_hour_score import dump
else:
    import meal_day_data as data
    import meal_day_model as model
    import meal_day_score as score
    import meal_hour_fit as prior
    from meal_hour_score import dump


def crossfit(cases, values):
    """Deduplicate training across ordered pairs of calibration/test folds."""
    groups = cases.ids
    people = np.unique(groups)
    n = len(groups)
    if len(people) < 5:
        raise ValueError("Too few people")
    body = cases.reference
    early = cases.received
    target = cases.truth
    masks = [groups == person for person in people]

    def train(mask):
        return model.train(
            early[mask], body[mask], values[mask], target[mask], groups[mask]
        )

    def issue(fit, mask, source):
        return model.predict(fit, source[mask], body[mask], values[mask])

    point = {k: np.full(n, np.nan) for k in model.RULES}
    bands = {k: np.full(n, np.nan) for k in model.RULES}
    late = {k: np.full(n, np.nan) for k in model.RULES}
    inner = {k: np.full((len(masks), n), np.nan) for k in model.RULES}
    for test in masks:
        fit = train(~test)
        for k, v in issue(fit, test, early).items():
            point[k][test] = v
        keep = test & cases.available
        if keep.any():
            for k, v in issue(fit, keep, cases.delayed).items():
                late[k][keep] = v
    for i, j in combinations(range(len(masks)), 2):
        fit = train(~(masks[i] | masks[j]))
        for outer, cal in ((i, masks[j]), (j, masks[i])):
            for k, v in issue(fit, cal, early).items():
                inner[k][outer, cal] = v
    for i, test in enumerate(masks):
        held = {k: r[i, ~test] for k, r in inner.items()}
        scale = model.calibrate(held, values[~test], target[~test], groups[~test])
        for k, v in model.intervals(scale, values[test]).items():
            bands[k][test] = v
    return point, bands, score.take(late, cases.available)


def run(directory, download=False):
    panel = data.brno(directory, download)
    cases = panel.matched
    values = panel.values
    current = crossfit(cases, values)
    reference = prior.crossfit(panel.all_meals)
    settings = {
        **model.SPEC,
        "manifest": prior.data.source.MANIFEST,
        "files": prior.data.sim.FILES,
        "meals": len(cases.ids),
        "people": len(np.unique(cases.ids)),
    }
    fit = {
        **settings,
        "weights": model.train(
            cases.received, cases.reference, values, cases.truth, cases.ids
        ),
        "radius": model.calibrate(current[0], values, cases.truth, cases.ids),
    }
    result = {**settings, **score.reports(panel, reference, current)}
    return fit, result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("--download", action="store_true")
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    fit, report = run(args.brno, args.download)
    dump(model.FIT, fit, args.check)
    dump(model.DEV, report, args.check)
    print(
        f"Brno training and held-out replay: {fit['people']} people, {fit['meals']} meals"
    )


if __name__ == "__main__":
    main()
