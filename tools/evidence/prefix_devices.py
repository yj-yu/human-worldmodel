"""Paired, guarded cross-sensor check of conditional sensor changes.

One frozen Brno model. No pulse or meal identity inputs. Select both
channels on the same windows and pass only a single masked prefix at a
time to the forecaster. Only aggregate diagnostics leave the process.
See PASSAGE_DEVICES_PROTOCOL.md for interpretation and data terms.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import numpy as np

if __package__:
    from . import arrival_pair_data as a
    from . import prefix_gaussian as g
else:
    import arrival_pair_data as a
    import prefix_gaussian as g

PLAN = "3781a076bb55c8b0712ddac03068aa3a70d038a0"
h = g.h
fit = h.fit
DEST = fit.HERE / "prefix_devices.json"
REPS = 10_000
SEED = 38131
METHODS = ("zero", "endpoint", "recent", "full")
VIEWS = {
    "DD": ((0, 0),),
    "DL": ((0, 1),),
    "LD": ((1, 0),),
    "LL": ((1, 1),),
    "same": ((0, 0), (1, 1)),
    "cross": ((0, 1), (1, 0)),
}
EXCLUDE = (
    "other_recipe",
    "not_complete",
    "prefix_grid",
    "other_food",
    "target_grid",
    "history",
    "prefix",
    "target",
    "included",
)


@dataclass(frozen=True, repr=False)
class Meal:
    person: int
    recipe: int
    minute: float
    history: np.ndarray
    prefix: np.ndarray
    change: np.ndarray


def windows(series, owner, counts):
    for i, food, pct in series.breakfasts:
        counts["breakfasts"] += 1
        if food not in a.source.RECIPES:
            counts["other_recipe"] += 1
            continue
        if pct != 100:
            counts["not_complete"] += 1
            continue
        onset = int(series.seconds[i])
        past = a.grid(series.seconds, onset - 120 * 60, 150)
        if past is None:
            counts["prefix_grid"] += 1
            continue
        if series.food[past].sum() != 1:
            counts["other_food"] += 1
            continue
        future = a.grid(series.seconds, onset + 30 * 60, 30)
        if future is None:
            counts["target_grid"] += 1
            continue
        # Slice out the 15-minute guard before binning. No guard values are
        # used for coverage, origin inputs, baseline, revisions or outcomes.
        early = a.bins(series.values[past][:-15])[:, :2]
        history = early[:24].T
        prefix = early[24:].T
        if (np.isfinite(history).sum(axis=1) < 18).any() or not np.isfinite(
            history[:, -1]
        ).all():
            counts["history"] += 1
            continue
        if not np.isfinite(prefix).all():
            counts["prefix"] += 1
            continue
        response = a.bins(series.values[future])[:, :2].T
        if not np.isfinite(response).all():
            counts["target"] += 1
            continue
        counts["included"] += 1
        yield Meal(
            owner,
            a.source.RECIPES.index(food),
            onset % a.CLOCK / 60,
            history,
            prefix,
            response - prefix[:, -1:],
        )


def data(path):
    if path.resolve().is_relative_to(fit.HERE.parents[1]):
        raise ValueError("Keep source archive outside the checkout")
    a.source.checked(path, a.source.SHA)
    counts = Counter(dict.fromkeys(EXCLUDE, 0))
    rows = []
    with ZipFile(path) as archive:
        names = sorted(n for n in archive.namelist() if a.source.PATH.fullmatch(n))
        for owner, name in enumerate(names):
            with archive.open(name) as stream:
                series = a.decode(stream, counts)
            if series is not None:
                rows.extend(windows(series, owner, counts))
    if not rows or counts["breakfasts"] != sum(counts[k] for k in EXCLUDE):
        raise ValueError("Check breakfast selection")
    return rows, dict(counts)


class Sensor:
    def __init__(self):
        params = fit.FIT.read_bytes()
        if sha256(params).hexdigest() != h.prior.DIGEST:
            raise ValueError("Unexpected Gaussian model")
        p = fit.Parameters.load(json.loads(params)["fit"])
        self.w = p.readout
        self.condition = {
            k: g.Conditional.build(p.second, g.EXPOSE[k], truncate=False)
            for k in METHODS[1:]
        }

    def predict(self, history, minute, grams, prefix):
        if (
            history.shape != (24,)
            or prefix.shape != (3,)
            or not np.isfinite(prefix).all()
        ):
            raise ValueError("One sensor prefix per forecast")
        action = fit.m.Intake(0, 15, tuple(grams))
        x = fit.m.features(history, minute, [action], at=fit.m.ENDPOINTS[:12])
        mean = history[-1] + 25 * (x @ self.w)
        result = {"zero": np.zeros(6)}
        for key, rule in self.condition.items():
            exact = list(rule.known)
            delta = rule.gain @ (prefix[exact] - mean[exact])
            # The first three remaining times (+20,+25,+30) are in the guard.
            result[key] = mean[6:] + delta[3:] - prefix[-1]
        return result


def forecasts(rows, sensor):
    by_meal = [
        [
            sensor.predict(m.history[i], m.minute, a.DOSES[m.recipe], m.prefix[i])
            for i in (0, 1)
        ]
        for m in rows
    ]
    return {
        key: np.asarray([[v[key] for v in pair] for pair in by_meal]) for key in METHODS
    }


def errors(pred, target):
    if any(v.shape != target.shape for v in pred.values()) or target.shape[1:] != (
        2,
        6,
    ):
        raise ValueError("Both devices required for every hour")
    absolute = {
        k: np.abs(v[:, :, None, :] - target[:, None, :, :]) for k, v in pred.items()
    }
    squared = {k: v * v for k, v in absolute.items()}
    d = squared["recent"] - squared["endpoint"]
    cross_minus_same = 0.5 * (d[:, 0, 1] + d[:, 1, 0] - d[:, 0, 0] - d[:, 1, 1])
    update = pred["recent"] - pred["endpoint"]
    product = (update[:, 0] - update[:, 1]) * (target[:, 0] - target[:, 1])
    residual = float(np.max(np.abs(product - cross_minus_same)))
    if not np.isfinite(residual) or residual > 1e-8:
        raise ValueError("Cross-device identity or dimensions failed")
    return absolute, squared, residual


def summarize(ids, absolute, squared, *, mask=None, last=6, primary_only=False):
    keep = mask if mask is not None else np.ones(len(ids), bool)
    people, inv, n = np.unique(ids[keep], return_inverse=True, return_counts=True)
    if len(people) < 2:
        raise ValueError("Need multiple participants for paired scoring")
    sample = np.random.default_rng(SEED).integers(len(n), size=(REPS, len(n)))

    def by_person(v, direction):
        x = np.mean([v[keep, j, k, -last:] for j, k in VIEWS[direction]], axis=(0, 2))
        return np.bincount(inv, weights=x) / n

    def compare(diff):
        omit = (diff.sum() - diff) / (len(n) - 1)
        return {
            "mean": float(diff.mean()),
            "interval95": np.quantile(
                diff[sample].mean(axis=1), [0.025, 0.975]
            ).tolist(),
            "lower": int((diff < 0).sum()),
            "omit_one": [float(omit.min()), float(omit.max())],
        }

    report = {"people": len(n), "starts": int(n.sum())}
    differences = {}
    for direction in ("cross",) if primary_only else VIEWS:
        mse = {k: by_person(v, direction) for k, v in squared.items()}
        mae = {k: by_person(v, direction) for k, v in absolute.items()}
        delta = mse["recent"] - mse["endpoint"]
        differences[direction] = delta
        report[direction] = {
            "loss": {
                k: {
                    "mse": float(v.mean()),
                    "rmse": float(np.sqrt(v.mean())),
                    "mae": float(mae[k].mean()),
                }
                for k, v in mse.items()
            },
            "increment": compare(delta),
            "mae_increment": compare(mae["recent"] - mae["endpoint"]),
            "add_5": compare(mse["full"] - mse["recent"]),
        }
    if not primary_only:
        report["interaction"] = compare(differences["cross"] - differences["same"])
    return report


def study(path):
    meals, counts = data(path)
    sensor = Sensor()
    pred = forecasts(meals, sensor)
    target = np.stack([m.change for m in meals])
    ids = np.array([m.person for m in meals])
    recipe = np.array([m.recipe for m in meals])
    absolute, squared, residual = errors(pred, target)

    def score(**kw):
        return summarize(ids, absolute, squared, **kw)

    report = {
        "protocol": PLAN,
        "input_sha256": a.source.SHA,
        "gaussian_fit": h.prior.DIGEST,
        "source": "CGMacros 1.0.0 · PhysioNet · CC BY-NC-SA 4.0 · doi:10.13026/3z8q-x658",
        "units": "CGM change in mg/dL, squared errors in (mg/dL)^2",
        "guard_min": 15,
        "endpoints": list(range(35, 61, 5)),
        "bootstrap": REPS,
        "seed": SEED,
        "counts": counts,
        "identity_abs_error": f"{residual:.3g}",
        "overall": score(),
        "sensitivity": {
            "last_three": score(last=3, primary_only=True),
            **{
                k: score(mask=recipe == idx, primary_only=True)
                for idx, k in enumerate(a.NAMES)
            },
        },
    }
    return h.prior.rounded(report)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("cgmacros", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = study(args.cgmacros)
    print(result["counts"])
    print(result["overall"]["people"], result["overall"]["cross"]["increment"])
    fit.base.write(DEST, result, args.check)
