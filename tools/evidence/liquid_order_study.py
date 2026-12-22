"""Liquid stage ambiguity, using the locked LIQUID_ORDER_PLAN.md.

Run from the repository root with PYTHONPATH=.:src:tools/evidence.
The source data stay outside the repository. Only group summaries leave
this process. The JavaScript cross-check receives no observed values.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

from human_worldmodel.learning import liquid as liq
from tools.evidence.liquid_parity import discrepancy


def grids():
    fixed = tuple(map(liq.Rates.scaled, liq.SCALES))
    free = tuple(
        liq.Rates(a / 1000, b / 1000)
        for a in range(15, 101, 5)
        for b in range(15, a + 1, 5)
    )
    return {"fixed": fixed, "free": free}


def pair_curves(rates, profile, amount, age):
    both = rates + tuple(r.swap() for r in rates)
    h = liq.simulate(liq.feed(amount), both, profile)
    diff = discrepancy(h, [(0, amount, 2)], age=age)
    return h, diff


def max_gap(curves):
    first, second = np.split(curves, 2)
    return float(np.max(np.abs(first - second)))


def diagnostics(h, diff):
    return {
        "jsMax": diff,
        "balanceMax": float(
            np.max(np.abs(h.consumed - h.stomach - h.intestine - h.absorbed))
        ),
        "gastricGap": max_gap(h.stomach),
        "glucoseGap": max_gap(h.glucose),
        "insulinGap": max_gap(h.insulin),
        "appearanceGap": max_gap(h.appearance),
    }


def changes(h, ins=False):
    return np.stack(np.split(h.changes(insulin=ins), 2))


def experiment(rates, profile, age):
    audit = {}
    curves = {}
    for dose in (10, 25, 75):
        h, diff = pair_curves(rates, profile, dose, age)
        check = diagnostics(h, diff)
        if dose == 10 and any(
            check[k] > 1e-8 for k in ("glucoseGap", "insulinGap", "appearanceGap")
        ):
            raise ArithmeticError("10 g symmetry")
        audit[str(dose)] = check
        curves[dose] = changes(h)
        if dose == 75:
            curves["insulin"] = changes(h, True)
    return curves, audit


def abs_loss(prediction, target):
    return float(np.mean(np.abs(prediction - target)))


def paired(delta):
    if not len(delta):
        raise ValueError("No eligible test people")
    d = np.array(delta)
    boot = (
        np.random.default_rng(714)
        .choice(d, size=(10000, len(d)), replace=True)
        .mean(axis=1)
    )
    return {
        "people": len(d),
        "selectedMinusBlend": float(d.mean()),
        "conditional95": np.percentile(boot, [2.5, 97.5]).tolist(),
        "better": int(np.count_nonzero(d < -1e-9)),
        "same": int(np.count_nonzero(abs(d) <= 1e-9)),
        "worse": int(np.count_nonzero(d > 1e-9)),
    }


def summarize(rows):
    if not rows:
        return {"people": 0}
    out = paired([r["selected"] - r["blend"] for r in rows])
    out["mae"] = {k: float(np.mean([r[k] for r in rows])) for k in rows[0]}
    return out


def errors(pair, target, personal, population, standard):
    return {
        name: abs_loss(liq.predict_order(pair, order), target)
        for name, order in [
            ("selected", personal),
            ("others", population),
            ("blend", "tie"),
            ("fast", "F"),
            ("slow", "S"),
        ]
    } | {"noChange": abs_loss(0, target), "default": abs_loss(standard, target)}


def train_matrix(data, dose, exclude=None):
    # Filtering at other visits would use information unavailable at fit.
    return np.stack(
        [
            row
            for (person, load), row in data.items()
            if load == dose and person != exclude
        ]
    )


def forecast_fold(curves, glucose, person):
    # Only these two visits are available to the forecaster.
    train = train_matrix(glucose, 10, person)
    ix = liq.fit_index(curves[10][0], train)
    challenge = curves[25][:, ix]
    personal = liq.order_by_mae(challenge, glucose[person, 25])
    population = liq.order_by_mae(challenge, train_matrix(glucose, 25, person))
    return ix, personal, population, len(train)


def evaluate(kind, rates, curves, standard, glucose, insulin):
    primary, paired_change, hormone = [], [], []
    choices = {k: 0 for k in ("F", "S", "tie")}
    other_choices = choices.copy()
    fitted = []
    counts = []
    # Remove the entire held-load table before entering the fit loop.
    available = {k: v for k, v in glucose.items() if k[1] in (10, 25)}
    eligibility = sorted(p for (p, d) in glucose if d == 25 and (p, 75) in glucose)
    if len(eligibility) < 5:
        raise ValueError("Insufficient complete visits for aggregate output")
    for person in eligibility:
        ix, choice, other, n = forecast_fold(curves, available, person)
        counts.append(n)
        fitted.append(ix)
        choices[choice] += 1
        other_choices[other] += 1
        pair = curves[75][:, ix]
        held = glucose[person, 75]
        losses = errors(pair, held, choice, other, standard[75])
        losses["hindsight"] = min(losses["fast"], losses["slow"])
        primary.append(losses)
        paired_change.append(
            errors(
                pair - curves[25][:, ix],
                held - glucose[person, 25],
                choice,
                other,
                standard[75] - standard[25],
            )
        )
        if (person, 75) in insulin:
            hormone.append(
                errors(
                    curves["insulin"][:, ix],
                    insulin[person, 75],
                    choice,
                    other,
                    standard["insulin"],
                )
            )
    if 0 < len(hormone) < 5:
        raise ValueError("Insufficient complete insulin visits")
    info = {
        "candidates": len(rates),
        "trainingRange": [min(counts), max(counts)],
        "choices": choices,
        "othersChoices": other_choices,
        "diagonal": sum(rates[i].gastric == rates[i].intestinal for i in fitted),
        "fastRange": [
            min(rates[i].gastric for i in fitted),
            max(rates[i].gastric for i in fitted),
        ],
        "slowRange": [
            min(rates[i].intestinal for i in fitted),
            max(rates[i].intestinal for i in fitted),
        ],
        "glucose": summarize(primary),
        "glucoseDifference": summarize(paired_change),
        "insulin": summarize(hormone),
    }
    if kind == "fixed":
        info["scaleRange"] = [liq.SCALES[min(fitted)], liq.SCALES[max(fitted)]]
    return info


def half_time(retained, completion=2):
    half = retained[completion] / 2
    for i in range(completion, len(retained) - 1):
        if retained[i] >= half >= retained[i + 1] and retained[i] > retained[i + 1]:
            return float(
                i - completion + (retained[i] - half) / (retained[i] - retained[i + 1])
            )
    raise ValueError("No descending crossing")


def control(fit):
    h = fit.forecast(liq.feed(50))
    return {
        "participants": 17,
        "meanMinutes": 76.5,
        "seMinutes": 4.8,
        "massHalfTime": dict(zip(["F", "S"], map(half_time, h.stomach), strict=True)),
        "jsMax": discrepancy(h, [(0, 50, 2)]),
    }


def aggregate(changes):
    result = {}
    for dose in (10, 25, 75):
        matrix = train_matrix(changes, dose)
        if len(matrix) < 5:
            raise ValueError("Insufficient complete curves")
        result[str(dose)] = {
            "visits": len(matrix),
            "change": matrix.mean(axis=0).tolist(),
        }
    return result


def cohort(values, start, bmi, age):
    profile = liq.Profile(round(1.7**2 * bmi, 4))

    def visit_data(key):
        return {
            (p, d): np.asarray(v[1:])
            for (marker, p, d), v in values.items()
            if marker == key and start <= p < start + 12 and d in (10, 25, 75)
        }

    glucose = visit_data("glucose")
    insulin = visit_data("insulin")
    fixed = grids()["fixed"]
    ordinary = replace(profile, capacity=2.5)
    default = {}
    check = {}
    for load in (10, 25, 75):
        rates = fixed if load == 10 else (liq.Rates.scaled(1),)
        h, diff = pair_curves(rates, ordinary, load, age)
        check[str(load)] = diagnostics(h, diff)
        default[load] = h.changes()[liq.SCALES.index(1) if load == 10 else 0]
        if load == 75:
            default["insulin"] = h.changes(insulin=True)[0]

    model = liq.fit_10g(train_matrix(glucose, 10), profile)
    info = {
        "profile": {
            "age": age,
            "height": 170,
            "mass": profile.mass_kg,
            "bmi": bmi,
            "enrolled": 12,
        },
        "glucose": aggregate(glucose),
        "insulin": aggregate(insulin),
        "fullFit": {"scale": model.scale, "visits": model.visits, "rmse": model.rmse},
        "defaultCheck": check,
    }
    if start == 1:
        info["control"] = control(model)
    for kind, rates in grids().items():
        curves, audit = experiment(rates, profile, age)
        info[kind] = evaluate(kind, rates, curves, default, glucose, insulin) | {
            "audit": audit
        }
    return info


def results(directory):
    from drinks import TIMES, participants

    if tuple(TIMES[1:]) != liq.MINUTES:
        raise ValueError("Visit protocol")
    values = participants(directory)
    return {
        "protocol": "liquid-order-v1",
        "minutes": list(liq.MINUTES),
        "first": cohort(values, 1, 22, 24.3),
        "second": cohort(values, 13, 38.8, 29),
    }


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("directory", type=Path)
    group = arg.add_mutually_exclusive_group()
    group.add_argument(
        "--check", action="store_true", help="Compare the stored summary within 1e-8."
    )
    group.add_argument(
        "--write", action="store_true", help="Replace the stored aggregate summary."
    )
    a = arg.parse_args()
    path = Path(__file__).with_name("liquid_order_results.json")
    report = results(a.directory)
    data = json.dumps(report, allow_nan=False, ensure_ascii=False, indent=2) + "\n"
    if a.check:
        check_results(json.loads(path.read_text(encoding="utf8")), report)
        print("Reproduced both cohorts and all sensitivity analyses.")
    elif a.write:
        path.write_text(data, encoding="utf8")
    else:
        print(data, end="")


def check_results(expected, actual):
    if isinstance(expected, dict):
        if expected.keys() != actual.keys():
            raise ValueError("Report fields")
        for key, val in expected.items():
            check_results(val, actual[key])
    elif isinstance(expected, list):
        for item, other in zip(expected, actual, strict=True):
            check_results(item, other)
    elif isinstance(expected, float):
        if not abs(expected - actual) <= 1e-8:
            raise ValueError(f"Report drift {expected} vs {actual}")
    elif expected != actual:
        raise ValueError(f"Report mismatch {expected} vs {actual}")


if __name__ == "__main__":
    main()
