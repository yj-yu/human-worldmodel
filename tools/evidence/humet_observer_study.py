"""Score previously frozen HuMet estimators on paired Warwick meal records."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import humet_observer as o
    from . import humet_repeated_meals as data
    from . import humet_study as formatter
else:
    import humet_observer as o
    import humet_repeated_meals as data
    import humet_study as formatter

FREEZE = "da2ff0fce3ad4cdcec4da4fdd80c079cc1b262ad"
DIGEST = "b3417d361f3006f2198788b5a9d730e78b31320f4fe6d724005fd50fd3697b38"
OUTPUT = Path(__file__).with_name("humet_observer_results.json")
SEED = 122121
N = 10_000
gap = o.u.gap


def paired(errors):
    """Learned minus replacement. One row per participant, two assay columns."""
    if errors.shape != (len(errors), 2) or len(errors) < 5:
        raise ValueError("Insufficient pairs")
    rng = np.random.default_rng(SEED)
    indexes = rng.integers(len(errors), size=(N, len(errors)))
    distribution = errors[indexes].mean(axis=1)
    leave_one = (errors.sum(axis=0) - errors) / (len(errors) - 1)
    return {
        "change": errors.mean(axis=0),
        "interval": np.quantile(distribution, [0.025, 0.975], axis=0).T,
        "omit_one": np.stack((leave_one.min(0), leave_one.max(0)), axis=1),
        "wins": (errors < 0).sum(axis=0),
        "ties": (errors == 0).sum(axis=0),
        "losses": (errors > 0).sum(axis=0),
    }


def errors(predicted, target):
    return np.abs(gap(predicted) - gap(target))


def check_terms(model, issue, known, key):
    """An exact signed decomposition in assay units, before and after clipping."""
    scale = o.m.SCALE
    a = model.weights[1:4]
    k = model.policy(key)
    start = np.column_stack((gap(known[:, :, 0]), np.zeros(len(known)))) / scale
    first = gap(np.maximum(issue.first, 0))
    from_start = start @ a * scale
    np.testing.assert_allclose(gap(issue.first), from_start, rtol=0, atol=1e-9)
    np.testing.assert_allclose(
        gap(issue.base), first / scale @ a * scale, rtol=0, atol=1e-9
    )
    mapped = (gap(known[:, :, 1]) - first[:, :2]) / scale[:2]
    components = gap(issue.terms[key])
    np.testing.assert_allclose(
        components.sum(axis=1), mapped @ k * scale, rtol=0, atol=1e-9
    )
    floor = gap(issue.final(key) - issue.raw(key))
    reconstructed = gap(issue.base) + components.sum(axis=1) + floor
    np.testing.assert_allclose(reconstructed, gap(issue.final(key)), rtol=0, atol=1e-9)
    return {"by_input": components[..., :2].mean(0), "floor": floor[..., :2].mean(0)}


def describe(model, known, target):
    issue = model.issue(known)
    methods = {}
    ae = {}
    for key in o.POLICIES:
        pred = issue.final(key)[..., :2]
        ae[key] = errors(pred, target)
        summary = check_terms(model, issue, known, key)
        methods[key] = {
            "gap_mae": ae[key].mean(0),
            "level_mae": np.abs(pred - target).mean(axis=(0, 1)),
            "gap_mean": gap(pred).mean(0),
            "bias": (gap(pred) - gap(target)).mean(0),
            "negatives": (issue.raw(key) < 0).sum(axis=(0, 1)),
        }
        if key in ("correct", "replace"):
            methods[key].update(summary)
    return {
        "paired": paired(ae["correct"] - ae["replace"]),
        "first_negative": (issue.first < 0).sum(axis=(0, 1)),
        "policies": methods,
    }


def summarize(models, records):
    if len(records) < 5:
        return {"people": len(records)}
    known = records[:, :, :2].copy()
    target = records[:, :, 2]
    return {
        "people": len(records),
        "mean_gap": gap(target).mean(0),
        "zero": np.abs(gap(target)).mean(0),
        "start": errors(known[:, :, 0], target).mean(0),
        "hour": errors(known[:, :, 1], target).mean(0),
        "methods": {
            key: describe(model, known, target) for key, model in models.items()
        },
    }


def table(root):
    if hashlib.sha256(o.OUTPUT.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Please restore the frozen fit before external evaluation")
    models = o.load()
    groups = {}
    for name in data.GROUPS:
        a = data.load(root, name)
        groups[name] = {
            "available": len(a),
            "dinner_lunch": summarize(models, data.complete(a, 2)),
            "lunch_breakfast": summarize(models, data.complete(a, 1)),
        }
    primary = groups["High Pro"]["dinner_lunch"]
    records = data.complete(data.load(root, "High Pro"), 2)
    sensitivity = {}
    if len(records) >= 5:
        for factor in (0.85, 1.15):
            comparison = summarize(
                {"trajectory": models["trajectory"]}, records * [1, factor]
            )
            sensitivity[str(factor)] = comparison["methods"]["trajectory"]["paired"]
    return formatter.clean(
        {
            "plan": o.PLAN,
            "freeze": FREEZE,
            "source": data.SOURCE,
            "columns": ["glucose", "insulin"],
            "negatives_columns": ["glucose", "insulin", "lactate"],
            "primary": primary.get("methods", {})
            .get("trajectory", {})
            .get("paired", {}),
            "insulin_scale": sensitivity,
            "diets": groups,
        }
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    stats = table(args.folder)
    if args.check:
        if stats != json.loads(OUTPUT.read_bytes()):
            raise SystemExit("Repeated-meal results changed")
    else:
        OUTPUT.write_text(formatter.format_json(stats) + "\n")
    print(json.dumps(stats["primary"]))


if __name__ == "__main__":
    main()
