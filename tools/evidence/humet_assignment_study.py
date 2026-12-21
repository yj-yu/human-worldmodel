"""Apply frozen plasma forecasts to independent pairs of glucose challenges."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_assignment as stats
    from . import humet_observer_study as reference
    from . import humet_transfer as h
    from . import humet_visits as visits
else:
    import humet_assignment as stats
    import humet_observer_study as reference
    import humet_transfer as h
    import humet_visits as visits

PLAN = "9d15c401bdde3590c50a9d50b1b11d9050acfef5"
OUTPUT = Path(__file__).with_name("humet_assignment_results.json")
o = reference.o
gap = o.u.gap
LAC = 9.46
TERMS = ("glucose", "insulin")


def challenge(model, readings):
    """Time zero and one hour only. No transfer of state between visits."""
    if readings.shape[1:] != (2, 2, 2):
        raise ValueError("Expected two assays at two visits and two times")
    start = h.Model(model.weights, LAC, 0, 0)
    issued = h.forecast(start, readings, 0)
    surprise = (readings[:, :, 1] - issued.at_60[:, :, :2]) / o.m.SCALE[:2]
    pieces = {k: surprise[..., None] * model.policy(k) * o.m.SCALE for k in o.POLICIES}
    forecast = o.Forecast(issued.first_raw, issued.final_raw, pieces)
    direct = h.forecast(start, readings, 1)
    np.testing.assert_allclose(
        forecast.raw("replace"), direct.final_raw, rtol=0, atol=1e-9
    )
    return forecast


def summary(truth, predicted, *, primary=False):
    out = {}
    for j, name in enumerate(TERMS):
        matrix = stats.costs(gap(truth)[..., j], gap(predicted)[..., j])
        record = stats.summary(matrix, interval=primary)
        record["level_mae"] = np.abs(truth[..., j] - predicted[..., j]).mean(0)
        record["gap_mean"] = gap(predicted)[..., j].mean()
        out[name] = record
    return out


def decomposition(initial, new):
    a = initial["own"] - new["own"]
    distribution = initial["other"] - new["other"]
    matching = new["advantage"] - initial["advantage"]
    if abs(a - distribution - matching) > 1e-9:
        raise ArithmeticError("Lost assignment contribution")
    return {
        "mae_drop": a,
        "off_diagonal_drop": distribution,
        "alignment_change": matching,
    }


def evaluate(pair, models, *, meal=False, primary=False, diagnostic=False):
    if pair.shape[1:] != (2, 3, 2) or not np.isfinite(pair).all() or (pair < 0).any():
        raise ValueError("Invalid two-visit data")
    known = pair[:, :, :2].copy()
    truth = pair[:, :, 2].copy()
    controls = {
        "zero": np.zeros_like(truth),
        "start": known[:, :, 0],
        "hour": known[:, :, 1],
    }
    check = {}
    for label, values in controls.items():
        if label == "zero":
            check[label] = {
                k: np.abs(gap(truth)[:, j]).mean() for j, k in enumerate(TERMS)
            }
        else:
            check[label] = summary(truth, values)
    table = {}
    for key, model in models.items():
        f = model.issue(known) if meal else challenge(model, known)
        scores = {}
        for k in o.POLICIES:
            pred = f.final(k)[..., :2]
            row = summary(
                truth, pred, primary=primary and key == "trajectory" and k == "correct"
            )
            row["negative"] = (f.raw(k)[..., :2] < 0).sum((0, 1))
            for j, name in enumerate(TERMS):
                swapped = stats.correction_cost(
                    f.base[..., j], f.terms[k][..., j].sum(-1), gap(truth)[:, j]
                )
                if not np.allclose(
                    np.diag(swapped),
                    np.abs(gap(truth)[..., j] - gap(pred)[..., j]),
                    atol=1e-9,
                    rtol=0,
                ):
                    raise ArithmeticError("Correction swap changes its own pairing")
                row[name]["correction_only"] = stats.measure(swapped)[2]
            scores[k] = row
        focus = scores["correct"]
        if diagnostic and key == "trajectory":
            c = stats.costs(gap(truth)[:, 0], gap(f.final("correct"))[:, 0])
            focus["glucose"]["permutation"] = stats.reassign(c)
        table[key] = {
            "scores": scores,
            "from_replace": {
                name: decomposition(scores["replace"][name], focus[name])
                for name in TERMS
            },
            "first_negative": (f.first[..., :2] < 0).sum((0, 1)),
        }
    return {
        "n": len(pair),
        "mean_truth": gap(truth).mean(0),
        "controls": check,
        "models": table,
    }


def older(pair, models, *, meal=False):
    # In previously scored cohorts report only the reference estimator's
    # two policies and the attribution, for both outcomes.
    a = evaluate(pair, {"trajectory": models["trajectory"]}, meal=meal)
    v = a["models"]["trajectory"]
    return {
        "n": a["n"],
        "zero": a["controls"]["zero"],
        "from_replace": v["from_replace"],
        "replace": v["scores"]["replace"],
        "correct": v["scores"]["correct"],
    }


def fixed():
    if hashlib.sha256(o.OUTPUT.read_bytes()).hexdigest() != reference.DIGEST:
        raise ValueError("Changed training freeze")
    return o.load()


def study(folder, exercise, water):
    models = fixed()
    raw, unique, quality = visits.load(folder)
    pair = raw * [h.GLUCOSE, 1]
    report = evaluate(pair, models, primary=True, diagnostic=True)
    trajectory = {"trajectory": models["trajectory"]}
    checks = {}
    for key, v in [
        ("unique", pair[unique]),
        ("insulin_085", pair * [1, 0.85]),
        ("insulin_115", pair * [1, 1.15]),
    ]:
        extra = evaluate(v, trajectory, primary=True)
        checks[key] = {
            "n": len(v),
            "primary": extra["models"]["trajectory"]["scores"]["correct"]["glucose"],
        }
    previous = {}
    for group in reference.data.GROUPS:
        meals = reference.data.load(folder, group)
        for k, name in enumerate(("lunch_breakfast", "dinner_lunch"), 1):
            previous[f"{group}_{name}"] = older(
                reference.data.complete(meals, k), models, meal=True
            )
    br_be = [h.ARMS.index(k) for k in ("BR", "BE")]
    previous["BE-BR"] = older(h.convert(h.exercise(exercise)[:, br_be, :, :2]), models)
    previous["R-H"] = older(h.convert(h.water(water)), models)
    return reference.formatter.clean(
        {
            "plan": PLAN,
            "fit": reference.FREEZE,
            "source": visits.SOURCE,
            "convention": "follow-up minus first visit, glucose mg/dL, insulin assumed uIU/mL",
            "quality": quality,
            "primary": report["models"]["trajectory"]["scores"]["correct"]["glucose"],
            "sensitivity": checks,
            "visits": report,
            "earlier": previous,
        }
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("folder", "exercise", "water"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    answer = study(args.folder, args.exercise, args.water)
    if args.check:
        if answer != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("Participant assignment report changed")
    else:
        OUTPUT.write_text(reference.formatter.format_json(answer) + "\n")
    print(json.dumps(answer["primary"]))


if __name__ == "__main__":
    main()
