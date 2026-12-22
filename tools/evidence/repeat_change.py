"""Repeat the difference test on Hall and remove the shared +15 reference.

See REPEAT_CHANGE_PROTOCOL.md. Keep both input releases and all per-visit
values outside the checkout. No model fit to either cohort is exported.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from dataclasses import replace
from datetime import datetime
from hashlib import sha256
from math import isfinite
from pathlib import Path
from statistics import median

import numpy as np

from human_worldmodel.learning import repeat_training as rt

if __package__:
    from . import meal_repeats_data as sources
    from . import prefix_within as w
else:
    import meal_repeats_data as sources
    import prefix_within as w

PLAN = "c36f252a3f6a61695f2bab879f935f314690064f"
TRAINER = "da7363abbcf4e63f062cab36b45344766ee6b123"
PREVIOUS = "943c421e3fa64780f4f8f8647abfb95264fd5767c5b25fdf78eeb13f0074ba71"
REPS = 10000
SEED = 38171
DEST = Path(__file__).with_suffix(".json")
d = w.d
KEYS = (-5, 10, 15, *rt.HORIZONS)
SINGLE = (("joint", "nutrients"), ("joint", "state"))
PAIRS = (("direct", "zero"), ("subtracted", "zero"), ("direct", "subtracted"))


def extract(series):
    """Use all timestamps for span, valid values for medians only."""
    bins = defaultdict(list)
    for date, text in series:
        values = bins[date]
        try:
            g = float(text)
        except (ValueError, TypeError):
            continue
        if isfinite(g) and 40 <= g <= 400:
            values.append(g)
    if not bins or (max(bins) - min(bins)).total_seconds() != 10800:
        return "span", None
    start = min(bins)
    readings = {
        (ts - start).total_seconds() / 60 - 30: median(v) for ts, v in bins.items() if v
    }
    if any(t not in readings for t in KEYS[:3]):
        return "prefix", None
    if any(t not in readings for t in KEYS[3:]):
        return "outcome", None
    return "included", tuple(readings[t] for t in KEYS)


def select(groups):
    counts = Counter(
        dict.fromkeys(("span", "prefix", "outcome", "overlap", "included"), 0)
    )
    found = defaultdict(dict)
    for (owner, name, rep), series in sorted(groups.items()):
        label, values = extract(series)
        if label != "included":
            counts[label] += 1
        else:
            found[owner, name][rep] = values, {t for t, _ in series}
    visits = []
    for (owner, name), matches in found.items():
        if len(matches) == 2 and matches[1][1] & matches[2][1]:
            counts["overlap"] += 2
            continue
        grams = sources.transfer.RECIPES[name][:3]
        for rep in sorted(matches):
            v = matches[rep][0]
            state = rt.MealState(grams, *v[:3])
            # Only order within a fixed composition matters. Use an ordinal
            # index to avoid conveying a date or implying cross-food timing.
            visits.append(rt.Visit("local", owner, len(visits) * 100, state, v[3:]))
            counts["included"] += 1
    if sum(counts.values()) != len(groups):
        raise ValueError("Check Hall attrition")
    return visits, dict(counts)


def hall(path):
    source = sources.transfer
    if path.resolve().is_relative_to(DEST.parents[2]):
        raise ValueError("Keep input data outside this checkout")
    sources.checked(path, source.S6)
    groups = defaultdict(list)
    people = {}
    with path.open(encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            i = people.setdefault(r["userID"], len(people))
            name, rep = r["Meal"].split()
            if name not in source.RECIPES or rep not in ("1", "2"):
                raise ValueError("Unexpected Hall labels")
            groups[i, name, int(rep)].append(
                (datetime.fromisoformat(r["time"]), r["GlucoseValue"])
            )
    visits, counts = select(groups)
    return visits, dict(counts, groups=len(groups), source_people=len(people))


def cgmacros(rows, device):
    for j, row in enumerate(rows):
        ten, fifteen = row.prefix[device, 1:].tolist()
        g = tuple(float(q) for q in d.a.DOSES[row.recipe])
        state = rt.MealState(g, float(row.history[device, -1]), ten, fifteen)
        # data() orders starts within each participant. Use only that order.
        later = (row.change[device] + fifteen).tolist()
        yield rt.Visit("local", int(row.person), 100 * j, state, later)


def check_increments(panel, predictions):
    """Solve augmented least-squares problems for the shifted outcomes.

    This uses outcome levels relative to +35 and no normal equations.
    Rebuild the holdout masks and person weights from scratch.
    """

    def refit(x, y, idx, intercept):
        ids = panel.ids[idx]
        held = panel.group[idx]
        out = np.full((len(x), y.shape[1]), np.nan)
        ridge = np.eye(x.shape[1]) * 0.1
        if intercept:
            ridge = ridge[1:]
        for owner, dose in set(zip(ids, held, strict=True)):
            use = (ids != owner) & (held != dose)
            people, inv, n = np.unique(
                ids[use], return_inverse=True, return_counts=True
            )
            root = (len(people) * n[inv, None]) ** -0.5
            a = np.vstack((x[use] * root, ridge))
            b = np.vstack((y[use] * root, np.zeros((len(ridge), y.shape[1]))))
            beta = np.linalg.lstsq(a, b, rcond=None)[0]
            score = (ids == owner) & (held == dose)
            out[score] = x[score] @ beta
        return out

    target = panel.y[:, 1:] - panel.y[:, [0]]
    a, b = panel.first, panel.second
    for key, cols in rt.INPUTS.items():
        expected = refit(panel.x[:, cols], target, np.arange(len(panel.ids)), True)
        np.testing.assert_allclose(
            expected, rt._increments(predictions[0][key]), rtol=0, atol=1e-9
        )
    direct = refit(panel.x[b, 4:] - panel.x[a, 4:], target[b] - target[a], a, False)
    np.testing.assert_allclose(
        direct, rt._increments(predictions[1]["direct"]), rtol=0, atol=1e-9
    )


def compare_fit(p):
    """Verify the shifted target with a literal refit at every endpoint."""
    fit = rt._held_out(p)
    # y35 is an outcome. Remove it from each later outcome before training
    # this check only. No input for the held-out visit changes.
    ctrl = rt._held_out(replace(p, y=rt._increments(p.y)))
    diff = max(
        float(np.abs(rt._increments(o[k]) - counter[k]).max())
        for o, counter in zip(fit, ctrl, strict=True)
        for k in o
    )
    if diff > 1e-9:
        raise ValueError("Expected linearity in the outcomes")
    check_increments(p, fit)
    return fit, diff


def independent(rows, device, p, forecasts):
    """Earlier implementation on the same device, using unrelated row classes."""
    raw = w.u.Input.make(rows, device)
    a, b = w.u.pairs(raw.ids, raw.group)
    np.testing.assert_array_equal(p.first, a)
    np.testing.assert_array_equal(p.second, b)
    one, two = w.predict(raw, a, b)
    diffs = [np.max(np.abs(p.y - raw.outcome))]
    for source, target, names in (
        (
            forecasts[0],
            one,
            {
                "average": "average",
                "nutrients": "meal",
                "state": "state",
                "joint": "joint",
            },
        ),
        (forecasts[1], two, {"direct": "direct", "subtracted": "original"}),
    ):
        for key, old in names.items():
            diffs.append(np.max(np.abs(source[key] - target[old])))
    out = float(max(diffs))
    if out > 1e-9:
        raise ValueError("Check agreement with the other predictor")
    return out


def group(ids):
    _, inv, n = np.unique(ids, return_inverse=True, return_counts=True)
    if len(n) < 2:
        raise ValueError("Need multiple participants")
    samples = np.random.default_rng(SEED).integers(len(n), size=(REPS, len(n)))

    def people(v):
        # arrays have axes (directions, cases, horizons).
        return np.bincount(inv, weights=v.mean(axis=(0, 2))) / n

    def compare(delta):
        omit = (delta.sum() - delta) / (len(n) - 1)
        return {
            "delta": float(delta.mean()),
            "lower": int(np.sum(delta < 0)),
            "interval95": np.quantile(
                delta[samples].mean(axis=1), [0.025, 0.975]
            ).tolist(),
            "omit_one": [float(omit.min()), float(omit.max())],
        }

    return people, compare


def loss(ids, errors, comparisons):
    people, compare = group(ids)
    mse = {k: people(e * e) for k, e in errors.items()}
    return {
        "models": {
            k: {
                "rmse": float(np.sqrt(mse[k].mean())),
                "mae": float(people(np.abs(e)).mean()),
            }
            for k, e in errors.items()
        },
        "differences": {
            f"{a}_minus_{b}": compare(mse[a] - mse[b]) for a, b in comparisons
        },
    }


def summarize(panels, forecasts, order, increment):
    p = panels[0]
    paired = p.ids[p.first]

    def score(which):
        def get(i, j, key):
            panel = panels[j]
            target = panel.contrasts(panel.y) if which else panel.y
            e = forecasts[i][which][key] - target
            return rt._increments(e) if increment else e

        return {
            key: np.stack([get(i, j, key) for i, j in order])
            for key in forecasts[0][which]
        }

    single = score(0)
    pairs = score(1)

    def split(key):
        a, b = single[key][:, p.first], single[key][:, p.second]
        individual = (a * a + b * b) / 2
        mean = ((a + b) / 2) ** 2
        quarter = ((b - a) / 2) ** 2
        np.testing.assert_allclose(individual, mean + quarter, rtol=0, atol=1e-8)
        return {
            "individual": individual,
            "pair_mean": mean,
            "quarter_contrast": quarter,
        }

    joint, nutrients = split("joint"), split("nutrients")
    people, compare = group(paired)
    contributions = {k: compare(people(joint[k] - nutrients[k])) for k in joint}
    reported = loss(paired, pairs, PAIRS)
    if (
        abs(
            4 * contributions["quarter_contrast"]["delta"]
            - reported["differences"]["subtracted_minus_zero"]["delta"]
        )
        > 1e-8
    ):
        raise ValueError("Contrasts fail the matched check")
    return {
        "single": loss(p.ids, single, SINGLE),
        "pairs": reported,
        "matched_joint_minus_nutrients": contributions,
    }


def check_scores(results):
    raw = w.DEST.read_bytes()
    if sha256(raw).hexdigest() != PREVIOUS:
        raise ValueError("Check earlier repeat analysis")
    base = json.loads(raw)
    original = json.loads(w.u.DEST.read_bytes())
    for device, stats in results.items():
        for where, part, alias in [
            (
                "single",
                original["starts"][device]["models"],
                {
                    "nutrients": "meal",
                    "average": "average",
                    "state": "state",
                    "joint": "joint",
                },
            ),
            (
                "pairs",
                base["performance"][device]["loss"],
                {"subtracted": "original", "direct": "direct", "zero": "zero"},
            ),
        ]:
            for k, old in alias.items():
                for metric, value in stats[where]["models"][k].items():
                    if abs(value - part[old][metric]) > 1e-8:
                        raise ValueError("Baseline discrepancy")


def cohort(groups, source, counts, originals=None):
    panels = [rt._Panel.assemble(visits) for visits in groups]
    p = panels[0]
    comparison = d.VIEWS if originals is not None else {"single_sensor": ((0, 0),)}
    assembled = [compare_fit(panel) for panel in panels]
    preds = [item[0] for item in assembled]

    def result(increment):
        return {
            name: summarize(panels, preds, order, increment)
            for name, order in comparison.items()
        }

    summary = {
        "source": source,
        "counts": counts,
        "visits": len(p.ids),
        "people": len(np.unique(p.ids)),
        "pairs": len(p.first),
        "paired_people": len(np.unique(p.ids[p.first])),
        "folds": len(p.cells),
        "linearity_max_abs": max(item[1] for item in assembled),
        "from_15": result(False),
        "from_35": result(True),
    }
    if originals is not None:
        summary["earlier_code_max_abs"] = max(
            independent(originals, i, panel, preds[i]) for i, panel in enumerate(panels)
        )
        check_scores(summary["from_15"])
    return summary


def study(tsv, archive):
    visits, counts = hall(tsv)
    stanford = cohort(
        [visits],
        "Hall et al. 2018 · S5 Table and S6 Data · doi:10.1371/journal.pbio.2005143",
        counts,
    )
    meals, counts = d.data(archive)
    macro = cohort(
        [cgmacros(meals, i) for i in range(2)],
        "CGMacros 1.0.0 · PhysioNet · CC BY-NC-SA 4.0 · doi:10.13026/3z8q-x658",
        counts,
        meals,
    )
    for data in (stanford, macro):
        for key in ("linearity_max_abs", "earlier_code_max_abs"):
            if key in data:
                data[key] = format(data[key], ".2g")
    return d.h.prior.rounded(
        {
            "protocol": PLAN,
            "trainer": TRAINER,
            "previous": PREVIOUS,
            "bootstrap": REPS,
            "seed": SEED,
            "units": "CGM change in mg/dL and squared error differences in (mg/dL)^2",
            "hall": stanford,
            "cgmacros": macro,
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("s6", type=Path)
    cli.add_argument("cgmacros", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    stats = study(args.s6, args.cgmacros)
    for dataset, grouping in (("hall", "single_sensor"), ("cgmacros", "cross")):
        v = stats[dataset]
        print(dataset, v["visits"], v["paired_people"], v["pairs"])
        for key in ("from_15", "from_35"):
            print(key, v[key][grouping]["pairs"]["differences"]["direct_minus_zero"])
    d.fit.base.write(DEST, stats, args.check)
