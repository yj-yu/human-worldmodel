"""Fit and nested calibration in Brno only. No external directory accepted."""

from __future__ import annotations

import argparse
from itertools import combinations
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_hour_data as data
    from . import meal_hour_model as m
    from . import meal_hour_score as score
else:
    import meal_hour_data as data
    import meal_hour_model as m
    import meal_hour_score as score


def learn(cases, mask):
    groups = cases.ids[mask]
    y = cases.received[mask]
    b = cases.reference[mask]
    goal = cases.truth[mask]
    return {
        "30": m.fit_issue(y[:, :2], b, goal, groups),
        "60": m.fit_issue(y, b, goal, groups),
    }


def radii(groups, truth, points):
    w = m.weights(groups)
    return {name: m.quantile(np.abs(truth - y), w) for name, y in points.items()}


def crossfit(cases):
    """Each unordered pair of participants requires only one inner fit.

    For outer holdout i, predict every other person j from a fit excluding
    both i and j. Calibrate i against these residuals. The same fit also
    supplies predictions for i when j is the *outer* test participant.
    """
    people = np.unique(cases.ids)
    if len(people) < 5:
        raise ValueError("Too few people")
    n = len(cases.ids)
    masks = [cases.ids == u for u in people]
    single = {k: np.full(n, np.nan) for k in m.RULES}
    delayed = {k: np.full(n, np.nan) for k in m.RULES}
    inner = {k: np.full((len(people), n), np.nan) for k in m.RULES}
    radius = {k: np.full(n, np.nan) for k in m.RULES}
    b = cases.reference
    for mask in masks:
        fits = learn(cases, ~mask)
        preds = m.both(fits, cases.received[mask], b[mask])
        for k, v in preds.items():
            single[k][mask] = v
        use = mask & cases.available
        if use.any():
            for k, v in m.both(fits, cases.delayed[use], b[use]).items():
                delayed[k][use] = v
    for i, j in combinations(range(len(people)), 2):
        fits = learn(cases, ~(masks[i] | masks[j]))
        for outer, test in ((i, masks[j]), (j, masks[i])):
            for k, v in m.both(fits, cases.received[test], b[test]).items():
                inner[k][outer, test] = v
    for i, test in enumerate(masks):
        points = {k: v[i, ~test] for k, v in inner.items()}
        half = radii(cases.ids[~test], cases.truth[~test], points)
        for k, v in half.items():
            radius[k][test] = v
    return single, radius, {k: v[cases.available] for k, v in delayed.items()}


def run(directory, download=False):
    cases, flow = data.brno(directory, download)
    single, radius, late = crossfit(cases)
    metadata = {
        **m.SPEC,
        "manifest": data.source.MANIFEST,
        "files": data.sim.FILES,
        "people": len(set(cases.ids)),
        "meals": len(cases.ids),
    }
    fitted = {
        **metadata,
        "weights": learn(cases, np.ones(len(cases.ids), dtype=bool)),
        "radius": radii(cases.ids, cases.truth, single),
    }
    single["bath_30"], radius["bath_30"], late["bath_30"] = data.bath_baseline(cases)
    internal = {
        **metadata,
        "flow": flow,
        **score.reports(cases, single, radius, late),
    }
    return fitted, internal


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("brno", type=Path)
    p.add_argument("--check", action="store_true")
    p.add_argument("--download", action="store_true")
    args = p.parse_args()
    fit, internal = run(args.brno, args.download)
    score.dump(m.FIT, fit, args.check)
    score.dump(m.DEV, internal, args.check)
    print(
        "Cross-validated",
        internal["people"],
        internal["meals"],
        score.rounded(internal["all"]["paired"]["residual_60_vs_residual_30"]),
    )


if __name__ == "__main__":
    main()
