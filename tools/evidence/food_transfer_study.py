"""Training and nested participant/food exclusion for the meal response filter."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import food_transfer as f
    from . import food_transfer_fixed as fixed
    from . import food_transfer_plot as plot
    from . import meal_external as duke
    from . import meal_repeats as repeat
    from . import meal_repeats_study as previous
else:
    import food_transfer as f
    import food_transfer_fixed as fixed
    import food_transfer_plot as plot
    import meal_external as duke
    import meal_repeats as repeat
    import meal_repeats_study as previous

s = f.samples
OUT = Path(__file__).with_name("food_transfer_results.json")
ASSET = f.ASSETS / "hwm_food_filter_data.js"
DUKE_TIMES = (15, 30, 60, 120)


@dataclass(frozen=True)
class Test:
    person: int
    foods: tuple[int, int]
    forecasts: dict
    outcomes: np.ndarray
    weights: dict


def pairs(panel, food, baseline, *, familiar=False, weights=None):
    """Outcomes are kept separate. The only test input is composition."""
    repeat.validate(panel)
    matrices = f.grid(food)
    for i, person in enumerate(panel):
        prior = repeat.means(np.delete(panel, i, axis=0)) if weights is None else None
        for pair in repeat.contrasts(person):
            take = list(pair)
            forecast = {name: curves[take] for name, curves in baseline.items()}
            if weights is None:
                stats = f.aggregate(panel, i, () if familiar else pair)
                coef = f.fit(stats, matrices)
                forecast["mean"] = np.tile(stats.average, (2, 1))
                forecast["known"] = prior[take]
            else:
                # For transport the training data come from another panel.
                coef = weights
            forecast["zero"] = np.zeros_like(forecast["mean"])
            for k, matrix in matrices.items():
                forecast[k] = matrix[take] @ coef[k]
            yield Test(i, pair, forecast, person[take], coef)


def average_people(ids, x):
    people = np.unique(ids)
    return np.array([x[ids == i].mean(axis=0) for i in people])


def scores(tests, target=1):
    ids = np.array([case.person for case in tests])
    raw = np.stack([case.outcomes for case in tests])
    y = raw.mean(axis=2) if target == "average" else raw[:, :, target]
    diff = repeat.difference(y)
    stats, errors = {}, {}
    for k in tests[0].forecasts:
        pred = np.stack([case.forecasts[k] for case in tests])
        change = repeat.difference(pred)
        err = np.abs(change - diff)
        # Each pair has a single weight in both tasks.
        times = average_people(ids, err)
        errors[k] = times.mean(axis=1)
        sign_a, sign_b = change.mean(axis=1), diff.mean(axis=1)
        ties = (np.abs(sign_a) <= previous.EPS) | (np.abs(sign_b) <= previous.EPS)
        agreement = np.where(ties, 0.5, np.sign(sign_a) == np.sign(sign_b))
        stats[k] = {
            "mae": errors[k].mean(),
            "levelMAE": average_people(ids, np.abs(pred - y)).mean(),
            "meanGapMAE": average_people(ids, np.abs(sign_a - sign_b)).mean(),
            "directionAgreement": average_people(ids, agreement).mean(),
            "byMinute": times.mean(axis=0),
            "absoluteGap": average_people(ids, np.abs(change)).mean(),
        }
    changes = {
        k: previous.contrast(values, errors["available"])
        for k, values in errors.items()
        if k != "available"
    }
    return {
        "people": len(np.unique(ids)),
        "pairs": len(tests),
        "metrics": stats,
        "minusAvailable": changes,
        "observedAbsoluteGap": average_people(ids, np.abs(diff)).mean(),
    }


def remove_food(panel, food, base):
    reports = {}
    for j, name in enumerate(s.PLAIN):
        x = np.delete(panel, j, axis=1)
        p = np.delete(food, j, axis=0)
        r = {k: np.delete(v, j, axis=0) for k, v in base.items()}
        table = scores(list(pairs(x, p, r)))
        reports[name] = {
            "labelMinusAvailable": table["minusAvailable"]["label"],
            "pairs": table["pairs"],
            "mae": {k: d["mae"] for k, d in table["metrics"].items()},
        }
    return reports


def free_living(cases, weights, avg, base):
    ids, food, labels, _ = zip(*cases, strict=True)
    values = np.asarray(labels)
    inputs = np.asarray(food)
    if values.shape != (len(ids), 4):
        raise ValueError("Expected four times in Duke")
    indices = [s.TIMES.index(t) for t in DUKE_TIMES]
    forecasts = {
        k: matrix @ weights[k] for k, matrix in f.grid(inputs, DUKE_TIMES).items()
    }
    forecasts.update(base)
    forecasts["zero"] = np.zeros_like(values)
    forecasts["mean"] = np.tile(avg[indices], (len(ids), 1))
    stats, errors = {}, {}
    for name, estimate in forecasts.items():
        absolute = average_people(np.asarray(ids), np.abs(estimate - values))
        errors[name] = absolute.mean(axis=1)
        stats[name] = {
            "mae": absolute.mean(),
            "byMinute": absolute.mean(axis=0),
            "bias": average_people(np.asarray(ids), estimate - values).mean(),
        }
    return {
        "people": len(set(ids)),
        "meals": len(ids),
        "times": DUKE_TIMES,
        "metrics": stats,
        "macrosMinusAvailable": previous.contrast(
            errors["macros"], errors["available"]
        ),
    }


def matched(panel, food):
    """Post hoc. Fix the number of training foods, average losses over splits.

    For seven foods and each test pair there is 1 disjoint, 10 one-shared
    and 10 both-shared training subsets of size five. Never ensemble the
    predictions. The training selection is shared across methods.
    """
    from itertools import combinations

    methods = ("available", "label")
    grid = {k: f.design(food, k) for k in methods}
    versions = {n: [] for n in range(3)}
    subsets = list(combinations(range(len(food)), 2))
    counts = [
        sum(len(set(z).intersection(subsets[0])) == 2 - j for z in subsets)
        for j in range(3)
    ]
    if not all(counts):
        raise ValueError("Expected at least four foods")
    for i, person in enumerate(panel):
        pairs_i = repeat.contrasts(person)
        if not pairs_i:
            continue
        rows = {j: [] for j in versions}
        for omitted in subsets:
            fit = f.fit(f.aggregate(panel, i, omitted), grid)
            estimates = np.stack([grid[k] @ fit[k] for k in methods])
            for a, b in pairs_i:
                y = person[b, 1] - person[a, 1]
                err = estimates[:, b] - estimates[:, a] - y[None, :]
                shared = 2 - len(set(omitted).intersection((a, b)))
                rows[shared].append(np.abs(err).mean(axis=1))
        for j, records in versions.items():
            if len(rows[j]) != counts[j] * len(pairs_i):
                raise ValueError("Unbalanced training subsets")
            records.append(np.mean(rows[j], axis=0))

    scores, deltas = {}, {}
    for j, rows in versions.items():
        a, b = np.asarray(rows).T
        deltas[j] = b - a
        scores[str(j)] = {
            "subsets": counts[j],
            "available": a.mean(),
            "label": b.mean(),
            "labelMinusAvailable": previous.contrast(b, a),
        }
    return {
        "trainingFoods": len(food) - 2,
        "includedTestFoods": scores,
        "noSharedMinusBothShared": previous.contrast(deltas[0], deltas[2]),
    }


def browser(result):
    import hashlib

    # Only deploy population weights, input ranges and aggregate errors.
    names = ("available", "label", "macros", "index", "total")
    data = {k: result[k] for k in ("protocol", "weights", "support", "times", "peaks")}
    data["evaluation"] = {
        task: {
            k: {
                metric: result[task]["metrics"][k][metric]
                for metric in ("mae", "levelMAE")
            }
            for k in names
            if k in result[task]["metrics"]
        }
        for task in ("wu", "familiar", "hall")
    }
    data["sha256"] = hashlib.sha256(
        json.dumps(result, sort_keys=True, allow_nan=False).encode()
    ).hexdigest()
    return (
        "// Wu et al., Nature Medicine (2025), doi:10.1038/s41591-025-03719-2. Stanford CGM, Table S6.\n"
        "// Hall et al., PLOS Biology (2018), S5 and S6, CC BY 4.0. Aggregate test errors only.\n"
        "// Derived weights. Research only. Rebuild with tools/evidence/food_transfer_study.py.\n"
        "(function(S){'use strict';S.FoodFilterData=Object.freeze("
        + json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)
        + ");})(globalThis.HWMStudio ||= {});\n"
    )


def datasets(wu, book, hall, other):
    plain, *_ = s.wu(wu)
    x = f.recipes(book)
    h, _ = s.hall(hall)
    hx = f.breakfasts()
    return plain, x, h, hx, duke.release(other)[0]


def study(plain, x, h, hx, cases):
    base = fixed.frozen(x)
    blind = list(pairs(plain, x, base))
    familiar = list(pairs(plain, x, base, familiar=True))
    all_food = f.aggregate(plain)
    weights = f.fit(all_food, f.grid(x))
    transfer = fixed.frozen(hx)
    transfer["mean"] = np.tile(all_food.average, (len(hx), 1))
    external = list(pairs(h, hx, transfer, weights=weights))
    uncontrolled = fixed.frozen([case[1] for case in cases], DUKE_TIMES, gru=False)
    return {
        "protocol": f.PROTOCOL,
        "times": s.TIMES,
        "peaks": f.PEAKS,
        "weights": weights,
        "support": np.stack([x.min(axis=0), x.max(axis=0)], axis=1),
        "postHocMatched": matched(plain, x),
        "trainingMean": all_food.average,
        "wu": scores(blind),
        "first": scores(blind, 0),
        "average": scores(blind, "average"),
        "familiar": scores(familiar),
        "remove": remove_food(plain, x, base),
        "hall": scores(external),
        "duke": free_living(cases, weights, all_food.average, uncontrolled),
    }


def args(check=True):
    p = argparse.ArgumentParser(description=__doc__)
    for key in ("wu", "book", "hall", "duke"):
        p.add_argument(key, type=Path)
    if check:
        p.add_argument("--check", action="store_true")
    return p.parse_args()


def main():
    arg = args()
    result = previous.rounded(study(*datasets(arg.wu, arg.book, arg.hall, arg.duke)))
    previous.write(
        OUT,
        json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n",
        arg.check,
    )
    previous.write(ASSET, browser(result), arg.check)
    previous.write(plot.PLOT, plot.render(result), arg.check)
    for key in ("wu", "familiar", "hall", "duke"):
        print(key, {k: round(x["mae"], 4) for k, x in result[key]["metrics"].items()})
    print("Label minus available", result["wu"]["minusAvailable"]["label"])
    print(
        "Omit one food",
        {k: v["labelMinusAvailable"]["delta"] for k, v in result["remove"].items()},
    )


if __name__ == "__main__":
    main()
