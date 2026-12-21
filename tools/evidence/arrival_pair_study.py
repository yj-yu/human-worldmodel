"""Equal-person errors on recipe means and on their within-person difference."""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from human_worldmodel.learning.observer import PUBLIC_SHA256

if __package__:
    from . import arrival_pair as model
else:
    import arrival_pair as model

data = model.data
PROTOCOL = "284ebce4e5bf0590c0f1ba2da82622db796a0f53"
OUTPUT = Path(__file__).with_name("arrival_pair_results.json")
DEVICES = ("dexcom", "libre")
PATHS = {
    "same": ((0, 0), (1, 1)),
    "switch": ((0, 1), (1, 0)),
    "dd": ((0, 0),),
    "ll": ((1, 1),),
    "dl": ((0, 1),),
    "ld": ((1, 0),),
}
SCORES = ("difference", "meal")


def paired(x):
    vector = np.asarray(x)
    if vector.ndim != 1 or len(vector) < 10 or not np.isfinite(vector).all():
        raise ValueError("Check paired sample")
    rng = np.random.default_rng(60831)
    index = rng.integers(len(vector), size=(10000, len(vector)))
    lo, hi = np.percentile(vector[index].mean(axis=1), [2.5, 97.5])
    omitted = (vector.sum() - vector) / (len(vector) - 1)
    return {
        "change": float(vector.mean()),
        "lower": float(lo),
        "upper": float(hi),
        "improved": int((vector < 0).sum()),
        "tied": int((vector == 0).sum()),
        "omit_one": [float(omitted.min()), float(omitted.max())],
    }


@dataclass(frozen=True)
class Comparison:
    """For each quantity the array order is people × 2 recipes × 2 devices."""

    people: tuple[int, ...]
    counts: np.ndarray
    earlier: np.ndarray
    targets: np.ndarray
    forecasts: dict
    covered: np.ndarray
    widths: np.ndarray


def combine(records, answer, alt):
    items = {}
    for i, issue in enumerate(records.issues):
        if issue.recipe in (0, alt) and np.isfinite(records.outcomes[i]).all():
            items.setdefault(issue.owner, [[], []])[int(issue.recipe == alt)].append(i)
    people = tuple(sorted(pid for pid, rows in items.items() if all(rows)))
    groups = [items[i] for i in people]

    def means(values):
        return np.array(
            [[values[ids].mean(axis=0) for ids in group] for group in groups]
        )

    counts = np.array([[len(ids) for ids in group] for group in groups], dtype=int)
    first = np.array(
        [
            [min(records.issues[i].time for i in ids) for ids in group]
            for group in groups
        ]
    )
    y = records.outcomes
    p = answer.reported
    covered = np.abs(p.location - y) <= p.radius
    return Comparison(
        people,
        counts,
        first,
        means(y),
        {key: means(a) for key, a in answer.locations(alt).items()},
        means(covered),
        means(2 * p.radius),
    )


def diff(x):
    return x[:, 1] - x[:, 0]


def costs(pair, kind, path):
    u, v = zip(*PATHS[path], strict=True)
    target = pair.targets[:, :, v]
    results = {}
    for key, pred in pair.forecasts.items():
        x = pred[:, :, u]
        if kind == "difference":
            error = np.abs(diff(x) - diff(target))
        elif kind == "meal":
            error = np.abs(x - target).mean(axis=1)
        else:
            raise ValueError("Unknown score")
        results[key] = error.mean(axis=1)
    return results


def score(pair, kind, path):
    errors = costs(pair, kind, path)
    return {
        "mae": {k: float(v.mean()) for k, v in errors.items()},
        "reported_minus": {
            k: paired(errors["reported"] - v)
            for k, v in errors.items()
            if k != "reported"
        },
    }


def changes(pair):
    shifts = {k: diff(x) for k, x in pair.forecasts.items()}
    history = (shifts["reported"] + shifts["exchanged"]) / 2
    dose = (shifts["reported"] - shifts["exchanged"]) / 2
    if np.max(np.abs(shifts["reported"] - history - dose)) > 1e-10:
        raise ValueError("Antisymmetric component mismatch")
    shifts.update(
        observed=diff(pair.targets),
        history=history,
        controlled=dose,
        over_midpoint=shifts["reported"] - shifts["midpoint"],
    )

    def summary(values):
        return {
            "mean": float(values.mean()),
            "absolute": float(np.abs(values).mean()),
            "negative": int((values < 0).sum()),
            "positive": int((values > 0).sum()),
        }

    return {
        k: {
            "both": summary(y.mean(1)),
            "dexcom": summary(y[:, 0]),
            "libre": summary(y[:, 1]),
        }
        for k, y in shifts.items()
    }


def summarize(pair):
    n = len(pair.people)
    if n < 10:
        return {"people": n}
    return {
        "people": n,
        "occasions": pair.counts.sum(0).tolist(),
        "reference_first": int((pair.earlier[:, 0] < pair.earlier[:, 1]).sum()),
        "device": {
            path: {kind: score(pair, kind, path) for kind in SCORES} for path in PATHS
        },
        "differences": changes(pair),
        "nominal90": {
            name: {
                "coverage": float(pair.covered[:, :, i].mean()),
                "mean_width": float(pair.widths[:, :, i].mean()),
            }
            for i, name in enumerate(DEVICES)
        },
    }


def compare(records):
    estimates = {}
    for condition in model.CUT:
        answer = model.run(records.issues, condition)
        estimates[condition] = {
            data.NAMES[alt]: summarize(combine(records, answer, alt))
            for alt in (model.ALTS if condition == "guard" else [3])
        }
    return {
        "protocol": PROTOCOL,
        "model": PUBLIC_SHA256,
        "source": data.source.SHA,
        "counts": records.counts,
        "estimates": estimates,
    }


def pack(values):
    if isinstance(values, dict):
        return {k: pack(v) for k, v in values.items()}
    if isinstance(values, (tuple, list)):
        return [pack(v) for v in values]
    if isinstance(values, float):
        return round(values, 8)
    return values


def render(report):
    return json.dumps(pack(report), allow_nan=False, sort_keys=True, indent=2) + "\n"


def show(report):
    for key, values in report["estimates"].items():
        for recipe, trial in values.items():
            print(key, recipe, trial["people"])
            if trial["people"] < 10:
                continue
            print("first and episodes", trial["reference_first"], trial["occasions"])
            for kind, result in trial["device"]["same"].items():
                print(kind, {k: round(v, 3) for k, v in result["mae"].items()})
                effect = result["reported_minus"]["midpoint"]
                print(
                    "reported minus midpoint",
                    *[
                        round(effect[k], 3)
                        for k in ("change", "lower", "upper", "improved")
                    ],
                )
            print(
                "mean differences",
                {
                    k: round(z["both"]["mean"], 3)
                    for k, z in trial["differences"].items()
                },
            )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("archive", type=Path)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    args = p.parse_args()
    report = compare(data.dataset(args.archive))
    show(report)
    content = render(report)
    if args.check and OUTPUT.read_text() != content:
        raise ValueError("Paired breakfast analysis changed")
    if args.write:
        OUTPUT.write_text(content)
