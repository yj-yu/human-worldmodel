"""Fit Brno-only five-minute models and calibrate individual issue intervals."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

if __package__:
    from . import cgm_resolution_data as data
    from . import cgm_resolution_model as m
    from . import cgm_resolution_score as score
    from . import meal_next_fit as old
else:
    import cgm_resolution_data as data
    import cgm_resolution_model as m
    import cgm_resolution_score as score
    import meal_next_fit as old


def learn(panel):
    return m.learn(panel.x, panel.target, panel.who, panel.unit)


def development(base, panel):
    saved = data.transfer.frozen()
    previous = old.train(base)
    if not np.array_equal(previous, saved["pooled"]):
        raise ValueError("The original Brno slopes changed")
    folds = []
    counts = []
    seen = np.zeros(len(panel.who), dtype=int)
    for train, cal, test in old.path.splits(base.ids):
        partial = old.train(base.take(train))
        groups = [panel.take(mask[panel.unit]) for mask in (train, cal, test)]
        fit, band, evaluation = groups
        people = [set(a.who) for a in groups]
        if any(p & q for i, p in enumerate(people) for q in people[:i]):
            raise ValueError("A participant crossed groups")
        shared = learn(fit)
        radius = score.evaluate(band, partial, shared).radii()
        folds.append(score.evaluate(evaluation, partial, shared, radius))
        seen[test[panel.unit]] += 1
        counts.append(
            [
                [len(np.unique(g.who)), len(np.unique(g.unit)), len(g.target)]
                for g in groups
            ]
        )
    if not (seen == 1).all():
        raise ValueError("Missing or repeated test observations")
    out = score.Scores.combine(folds)
    spec = {**m.SPEC, "source": saved["manifest"], "legacy": data.transfer.FIT}
    model = {
        **spec,
        "previous": previous,
        "shared": learn(panel),
        "factor": out.radii(),
    }
    return model, {**spec, "partitions": counts, **out.tables(True)}


def run(root, download=False):
    base, panel, selection = data.brno(root, download)
    model, report = development(base, panel)
    return model, {**report, "flow": selection}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("brno", type=Path)
    cli.add_argument("--check", action="store_true")
    cli.add_argument("--download", action="store_true")
    args = cli.parse_args()
    fit, report = run(args.brno, args.download)
    score.common.dump(m.FIT, fit, args.check)
    score.common.dump(m.DEV, report, args.check)
    print(report["flow"]["fine"])
    print("Brno population", fit["shared"], "radii", fit["factor"])
    print({k: round(float(z["mae"]), 3) for k, z in report["all"]["methods"].items()})
