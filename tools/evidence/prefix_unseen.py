"""Guarded meal change prediction without training on the person or the drink.

No recipe or subject indicator enters a design matrix. Groups are used for
exclusion, weighting, and repeated-meal scores. See PASSAGE_UNSEEN_PROTOCOL.md.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import prefix_adapt as a
else:
    import prefix_adapt as a

d = a.d
DEST = d.fit.HERE / "prefix_unseen.json"
PLAN = "5b10d9da42a7552d2c1c1806be1b447643d8f1eb"
SEED = 38151
TERMS = {
    "average": (0,),
    "meal": (0, 1, 2, 3),
    "state": (0, 4, 5, 6),
    "level_meal": tuple(range(6)),
    "joint": tuple(range(7)),
}
CONTRASTS = (
    ("joint", "meal"),
    ("joint", "state"),
    ("joint", "level_meal"),
    ("joint", "average"),
    ("state", "average"),
    ("meal", "average"),
    ("level_meal", "meal"),
)


def features(sensor):
    # The order of the grams is carbohydrate, fat and protein.
    # Only the measured exposure and three sensor features enter the fit.
    return np.column_stack(
        (
            np.ones(len(sensor.ids)),
            sensor.grams / d.fit.m.DOSE,
            (sensor.prefix[:, 2] - 110) / 25,
            (sensor.prefix[:, 2] - sensor.start) / 20,
            (sensor.prefix[:, 2] - sensor.prefix[:, 1]) / 10,
        )
    )


@dataclass(frozen=True, repr=False)
class Input:
    ids: np.ndarray
    group: np.ndarray
    grams: np.ndarray
    start: np.ndarray
    prefix: np.ndarray
    outcome: np.ndarray

    @classmethod
    def make(cls, rows, channel):
        return cls(
            np.array([m.person for m in rows]),
            np.array([m.recipe for m in rows]),
            np.array([d.a.DOSES[m.recipe] for m in rows]),
            np.array([m.history[channel, -1] for m in rows]),
            np.stack([m.prefix[channel] for m in rows]),
            np.stack([m.change[channel] for m in rows]),
        )


def folds(ids, group):
    cells = defaultdict(list)
    for j, key in enumerate(zip(ids, group, strict=True)):
        cells[key].append(j)
    for (person, held), indices in cells.items():
        take = (ids != person) & (group != held)
        if not take.any():
            raise ValueError("No independent training set")
        yield take, np.array(indices)


def ridge(x, y, people):
    vote = d.fit.equal_weight(people)
    penalty = 0.01 * np.eye(x.shape[1])
    penalty[0, 0] = 0
    w = np.linalg.solve((x.T * vote) @ x + penalty, (x.T * vote) @ (y / 25))
    if np.max(np.abs(vote @ (25 * (x @ w) - y))) > 1e-9:
        raise ArithmeticError("Unpenalized intercept check")
    # A constant nutrient can only enter the free intercept. Its penalized
    # coefficient must vanish even on a test drink with a different dose.
    fixed = np.ptp(x, axis=0) == 0
    fixed[0] = False
    if np.max(np.abs(w[fixed]), initial=0.0) > 1e-9:
        raise ArithmeticError("A constant term acquired a slope")
    return w


def predict(s):
    x = features(s)
    output = {k: np.full_like(s.outcome, np.nan, dtype=float) for k in TERMS}
    for take, test in folds(s.ids, s.group):
        for k, terms in TERMS.items():
            design = x[:, terms]
            w = ridge(design[take], s.outcome[take], s.ids[take])
            output[k][test] = 25 * (design[test] @ w)
    if not all(np.isfinite(v).all() for v in output.values()):
        raise ValueError("Missing prediction")
    return output


def pairs(ids, group):
    # data() retains the time-sorted breakfast stream within each person.
    # Minute of day alone would not order visits on different days.
    by_meal = defaultdict(list)
    for j, key in enumerate(zip(ids, group, strict=True)):
        by_meal[key].append(j)
    matches = [v for v in by_meal.values() if len(v) == 2]
    if not matches:
        raise ValueError("No double encounters")
    return np.asarray(matches).T


def score(pred, target, ids, *, stratum=False):
    people, inv, count = np.unique(ids, return_inverse=True, return_counts=True)
    samples = np.random.default_rng(SEED).integers(
        len(people), size=(d.REPS, len(people))
    )

    def person(values):
        return np.bincount(inv, weights=values.mean(axis=(0, 2))) / count

    def summarize(x):
        omit = (x.sum() - x) / (len(x) - 1)
        return {
            "delta": float(x.mean()),
            "lower": int(np.sum(x < 0)),
            "interval95": np.quantile(x[samples].mean(axis=1), [0.025, 0.975]).tolist(),
            "omit_one": [float(omit.min()), float(omit.max())],
        }

    result = {"people": len(count), "cases": len(ids)}
    for name in ("cross",) if stratum else d.VIEWS:
        mse = {}
        loss = {}
        for key, p in pred.items():
            diff = np.stack([p[:, i] - target[:, j] for i, j in d.VIEWS[name]])
            mse[key] = person(diff**2)
            avg = float(mse[key].mean())
            loss[key] = {
                "mse": avg,
                "rmse": float(np.sqrt(avg)),
                "mae": float(person(np.abs(diff)).mean()),
            }
        pairs_to_score = CONTRASTS[:1] if stratum else CONTRASTS
        result[name] = {
            "models": loss,
            "comparisons": {
                f"{u}_minus_{v}": summarize(mse[u] - mse[v]) for u, v in pairs_to_score
            },
        }
    return result


def study(path):
    raw = d.DEST.read_bytes()
    if sha256(raw).hexdigest() != a.PREVIOUS:
        raise ValueError("Expected original matched analysis")
    previous = json.loads(raw)
    rows, counts = d.data(path)
    if counts != previous["counts"]:
        raise ValueError("Changed set of breakfasts")
    left, right = (Input.make(rows, j) for j in (0, 1))
    ids = left.ids
    held = left.group
    dl, dr = predict(left), predict(right)
    pred = {k: np.stack((dl[k], dr[k]), axis=1) for k in TERMS}
    actual = np.stack((left.outcome, right.outcome), axis=1)
    first, second = pairs(ids, held)
    contrast = {k: v[second] - v[first] for k, v in pred.items()}
    if np.any(contrast["meal"] != 0) or np.any(contrast["average"] != 0):
        raise ArithmeticError("Identical inputs gave different predictions")

    def stratum(kind):
        keep = held == kind
        return score(
            {k: v[keep] for k, v in pred.items()}, actual[keep], ids[keep], stratum=True
        )

    return d.h.prior.rounded(
        {
            "protocol": PLAN,
            "windows": a.PREVIOUS,
            "source": previous["source"],
            "penalty": 0.01,
            "bootstrap": d.REPS,
            "seed": SEED,
            "units": previous["units"],
            "endpoints": previous["endpoints"],
            "starts": score(pred, actual, ids),
            "pairs": score(contrast, actual[second] - actual[first], ids[first]),
            "by_composition": {name: stratum(j) for j, name in enumerate(d.a.NAMES)},
            "repeats_by_composition": {
                name: int(np.sum(held[first] == j)) for j, name in enumerate(d.a.NAMES)
            },
        }
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cgmacros", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = study(args.cgmacros)
    for key in ["starts", "pairs"]:
        print(
            key,
            result[key]["cases"],
            result[key]["cross"]["comparisons"]["joint_minus_meal"],
        )
    d.fit.base.write(DEST, result, args.check)
