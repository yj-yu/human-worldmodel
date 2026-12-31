"""Post hoc time-ordered histories and control assignments. No individual exports."""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import replace
from itertools import combinations
from pathlib import Path

import numpy as np

from .meal_flow import sanitize
from .meal_heart import compare, describe, export, score
from .meal_heart_data import ENERGY, GAP, panel, read
from .meal_heart_model import by_person, folds, memory, ridge, weights

LOCK = "f7f9457690615d4bb725aa7146be3d2593873e02"
RESULT = Path(__file__).with_name("meal_heart_memory_results.json")
FIT = Path(__file__).with_name("meal_heart_memory_fit.json")
SEED = 7453
N_PERM = 999
HISTORIES = ("same", "different", "mean")
ALTERNATE = ("last", "mean")


def held_ridge(d):
    out = np.empty_like(d.y)
    for train, held in folds(d):
        out[held] = ridge(train).predict(d.x[held])
    return out


def shuffle(d):
    people = [np.flatnonzero(d.person == k) for k in np.unique(d.person)]
    order = [Counter() for _ in range(max(map(len, people)))]
    for indices in people:
        for t, k in enumerate(indices[np.argsort(d.start[indices])]):
            order[t][int(d.kcal[k])] += 1
    w = weights(d.person)

    def error(data):
        return w @ abs(held_ridge(data) - data.y).mean(axis=1)

    actual = error(d)
    rng = np.random.default_rng(SEED)
    scores = []
    for _ in range(N_PERM):
        ids = d.recipe.copy()
        for indices in people:
            ids[indices] = rng.permutation(ids[indices])
        scores.append(error(replace(d, recipe=ids)))
    return {
        "actual": actual,
        "mean": np.mean(scores),
        "range95": np.quantile(scores, [0.025, 0.975]),
        "asGood": sum(y <= actual for y in scores),
        "countsByOrder": [[row[k] for k in ENERGY] for row in order],
    }


def earlier(d, *, matched):
    """Construct assignment matrices without reading outcomes."""
    names = HISTORIES if matched else ALTERNATE
    first, later = d.pairs()
    original = dict(zip(later, first, strict=True))
    indices = []
    rows = {k: [] for k in names}
    sizes = []
    seen = []
    for target in range(len(d)):
        prior = (d.person == d.person[target]) & (d.start <= d.start[target] - GAP)
        same = prior & (d.recipe == d.recipe[target])
        other = prior & ~same
        if not prior.any() or (matched and (target not in original or not other.any())):
            continue
        indices.append(target)
        sizes.append(int(prior.sum()))
        seen.append(same.any())
        rows["mean"].append(prior / prior.sum())
        sources = {"different": other} if matched else {"last": prior}
        for key, mask in sources.items():
            earlier_idx = np.flatnonzero(mask)
            latest = earlier_idx[np.argmax(d.start[earlier_idx])]
            rows[key].append(np.arange(len(d)) == latest)
        if matched:
            rows["same"].append(np.arange(len(d)) == original[target])
    return (
        np.array(indices, int),
        {k: np.array(v, float) for k, v in rows.items()},
        np.array(sizes),
        np.array(seen),
    )


def shrink(w, x, y):
    den = w @ np.sum(x * x, axis=1)
    num = w @ np.sum(x * y, axis=1)
    return float(np.clip(num / den, 0, 1)) if den > 0 else 0.0


def gains(d, residual, matched):
    j, history, _, _ = earlier(d, matched=matched)
    w = weights(d.person[j])
    return {k: shrink(w, m @ residual, residual[j]) for k, m in history.items()}


def forecast(d, base, residual, matched):
    """No outer participant, even as a historical neighbor, in inner fits."""
    j, history, sizes, seen = earlier(d, matched=matched)
    test = d.subset(j)
    correction = {k: m @ residual for k, m in history.items()}
    coefficients = {k: np.zeros(len(j)) for k in history}
    original = np.zeros(len(j))
    for train, mask in folds(d):
        selected = mask[j]
        if not selected.any():
            continue
        error = train.y - held_ridge(train)
        i, t = train.pairs()
        original[selected] = shrink(weights(train.person[t]), error[i], error[t])
        for k, v in gains(train, error, matched).items():
            coefficients[k][selected] = v
    estimates = {"none": base[j]}
    for k, value in correction.items():
        if matched:
            estimates[k] = base[j] + original[:, None] * value
        estimates[k + "Fit"] = base[j] + coefficients[k][:, None] * value
        estimates[k + "Full"] = base[j] + value
    if not matched:
        estimates["absolute"] = history["mean"] @ d.targets - d.baseline[j, None]
        # Exchangeable residuals. g is the single-history coefficient
        # under the original repeat rule. This is a sensitivity test.
        adapted = original * sizes / (1 + (sizes - 1) * original)
        estimates["scaled"] = base[j] + adapted[:, None] * correction["mean"]
    return (
        test,
        estimates,
        {
            "counts": sizes,
            "seen": seen,
            "gapHours": {
                k: (d.start[j] - m @ d.start) / 60 for k, m in history.items()
            },
            "folds": coefficients,
        },
    )


def evaluate(d, base, residual, *, matched):
    test, estimates, details = forecast(d, base, residual, matched)

    def contrast(a, b):
        return compare(test, estimates[a], estimates[b])

    report = describe(test, estimates)
    report["histories"] = weights(test.person) @ details["counts"]
    report["hours"] = {
        k: weights(test.person) @ v for k, v in details["gapHours"].items()
    }
    report["gains"] = {
        k: by_person(test.person, v).mean() for k, v in details["folds"].items()
    }
    if matched:
        comparisons = [
            ("same", "different"),
            ("same", "none"),
            ("different", "none"),
            ("mean", "none"),
            ("same", "mean"),
            ("sameFit", "differentFit"),
        ]
    else:
        comparisons = [
            ("meanFit", "none"),
            ("lastFit", "none"),
            ("meanFit", "lastFit"),
            ("scaled", "meanFit"),
        ]
        groups = {
            "new": ~details["seen"],
            "repeat": details["seen"],
            "one": details["counts"] == 1,
            "many": details["counts"] > 1,
        }
        report["strata"] = {}
        for name, m in groups.items():
            part = test.subset(m)
            report["strata"][name] = {
                "episodes": len(part),
                "people": part.n,
                "mae": {k: score(part, v[m])["mae"] for k, v in estimates.items()},
                "memory": compare(part, estimates["meanFit"][m], estimates["none"][m]),
            }
    report["comparisons"] = {k + "-" + l: contrast(k, l) for k, l in comparisons}
    return report


def swap(d):
    i, j = d.pairs()
    pairs = {(d.person[t], d.recipe[t]): (s, t) for s, t in zip(i, j, strict=True)}
    errors = []
    count = 0
    for a, b in combinations(np.unique(d.person), 2):
        common = [k for k in range(len(ENERGY)) if (a, k) in pairs and (b, k) in pairs]
        if not common:
            continue
        training = d.subset(~np.isin(d.person, [a, b]))
        model = ridge(training)
        gain = memory(training)
        residual = d.y - model.predict(d.x)
        cost = []
        for k in common:
            source, target = np.array([pairs[a, k], pairs[b, k]]).T
            correct = residual[source] * gain
            truth = residual[target]
            cost.append(
                [abs(truth - correct).mean(), abs(truth - correct[::-1]).mean()]
            )
        errors.append(np.mean(cost, axis=0))
        count += len(common)
    answer = np.array(errors)
    gap = answer[:, 0] - answer[:, 1]
    return {
        "pairs": len(errors),
        "recipePairs": count,
        "matched": answer[:, 0].mean(),
        "swapped": answer[:, 1].mean(),
        "delta": gap.mean(),
        "better": (gap < 0).sum(),
        "tied": (gap == 0).sum(),
    }


def run(d):
    base = held_ridge(d)
    errors = d.y - base
    report = {
        "matched": evaluate(d, base, errors, matched=True),
        "online": evaluate(d, base, errors, matched=False),
        "swap": swap(d),
        "shuffle": shuffle(d),
    }
    model = {"all": gains(d, errors, False), "matched": gains(d, errors, True)}
    return report, model


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    episodes, _ = read(args.archive)
    first, fit = run(panel(episodes))
    for k, v in [("matched", "same-different"), ("online", "meanFit-none")]:
        print(k, first[k]["comparisons"][v], flush=True)
    print(first["swap"], first["shuffle"]["asGood"], flush=True)
    more, _ = run(panel(episodes, long=True))
    export(FIT, sanitize({"lock": LOCK, **fit}), args.check)
    export(
        RESULT,
        sanitize(
            {
                "lock": LOCK,
                "main": first,
                "long": more,
                "shuffles": N_PERM,
                "seed": SEED,
            }
        ),
        args.check,
    )


if __name__ == "__main__":
    main()
