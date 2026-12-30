"""Sampling and evaluation shared by the isolated-meal sensor experiments."""

from __future__ import annotations

from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from datetime import timedelta
from hashlib import sha256
from statistics import median

import numpy as np

if __package__:
    from . import meal_external as duke
    from . import meal_learning as meal
    from . import sensor_model as model
else:
    import meal_external as duke
    import meal_learning as meal
    import sensor_model as model

PROTOCOL = "673be4deb9ac45dc32d3261f8022cf775f0a2dba"
DYNAMICS = "bb4774ff2b2ab1e6a519310b9088b0e02555d95b1482f39dcec6196c7478723f"
# Keep the original protocol hash in the training report. The airflow
# addition is separately pinned after bitwise agreement on every trajectory
# in the development and four external evaluations (sensor_replay.py).
RUN_REPLAY = "90796ff79d5a3be589510899f87f8ce850c9b24a38ffbe56573a630ecd21a0e4"
WIND_REPLAY = "a9a145689fa14a03adcc393947be051604dff888b08429fb9dcda293a543b0be"
FILE = meal.HERE / "sensor_fit.json"
MINUTE = timedelta(minutes=1)


@dataclass(frozen=True)
class Episode:
    person: str
    food: tuple[float, float, float, float]
    signal: np.ndarray
    target: tuple[float, float]

    def prefix(self, minute):
        return self.signal[self.signal[:, 0] <= minute]


def enough(times):
    """At least two distinct early readings including one in the last five minutes."""
    early = sorted({t for t in times if 0 < t <= 30})
    return len(early) >= 2 and early[-1] > 25


def aligned(person, food, at, keys, observed, horizons=model.HORIZONS):
    """Select a scoring window. Irregular sensor times are not shifted onto a grid."""
    before = keys[bisect_left(keys, at - 15 * MINUTE) : bisect_left(keys, at)]
    if len(before) < 2:
        return "baseline", None
    base = median(observed[t] for t in before)
    targets = {}
    for h in horizons:
        t = at + h * MINUTE
        candidate = keys[
            bisect_left(keys, t - 2.5 * MINUTE) : bisect_right(keys, t + 2.5 * MINUTE)
        ]
        if not candidate:
            return "endpoints", None
        k = min(candidate, key=lambda key: (abs(key - t), key))
        targets[h] = observed[k] - base
    through = keys[bisect_right(keys, at) : bisect_right(keys, at + 120 * MINUTE)]
    rows = [((t - at) / MINUTE, observed[t] - base) for t in through]
    if not enough(t for t, _ in rows):
        return "early", None
    target = (targets[60], targets[120])
    return "included", Episode(person, food, np.asarray(rows), target)


def isolated(person, events, observed, counts, horizons=model.HORIZONS, *, on_history=None):
    """Check isolation using ALL groups, including later-discarded ones."""
    keys = sorted(observed)
    for i, (at, items) in enumerate(events):
        counts["onsets"] += 1
        if (i and at - events[i - 1][0] <= 180 * MINUTE) or (
            i + 1 < len(events) and events[i + 1][0] - at <= 120 * MINUTE
        ):
            counts["neighbour"] += 1
            continue
        if not keys or keys[0] > at - 180 * MINUTE or keys[-1] < at + 120 * MINUTE:
            counts["coverage"] += 1
            continue
        food = duke.composition(items)
        if food is None:
            counts["composition"] += 1
            continue
        reason, case = aligned(person, food, at, keys, observed, horizons)
        counts[reason] += 1
        if case is not None:
            if on_history is not None:
                past = keys[bisect_left(keys, at - 1440 * MINUTE) : bisect_left(keys, at)]
                on_history([((t - at) / MINUTE, observed[t]) for t in past])
            yield case


def inputs(cases):
    """These are population curves under the logged inputs. No labels enter Node."""
    frozen = meal.HERE / "frozen/hwm_dynamics.js"
    if sha256(frozen.read_bytes()).hexdigest() not in (
        DYNAMICS,
        WIND_REPLAY,
        RUN_REPLAY,
    ):
        raise ValueError("Reproduction requires the glucose dynamics at 673be4d")
    grid = [meal.REFERENCE, tuple(duke.frozen()["kinetic"])]
    return meal.feature_grid([c.food for c in cases], grid, dynamics=frozen)[1]


def predictions(fits, cases, curves):
    """Keep scoring targets out of the causal filters, including their clock."""
    results, scales = [], []
    for params, case, c in zip(fits, cases, curves, strict=True):
        out, scale = model.predict(params, c, case.prefix(30))
        early, _ = model.predict(params, c, case.prefix(15), 15)
        out.update({m + "_15": early[m] for m in model.MODES})
        results.append(out)
        scales.append(scale)
    names = list(results[0])
    if any(set(r) != set(names) for r in results):
        raise ValueError("mismatched predictors")
    return {m: np.stack([v[m] for v in results]) for m in names}, np.stack(scales)


def people(ids, rows):
    """Collapse episodes to people without treating repeated records as new people."""
    distinct, index, count = np.unique(ids, return_inverse=True, return_counts=True)
    arr = np.asarray(rows, dtype=float)
    out = np.zeros((len(distinct), *arr.shape[1:]))
    np.add.at(out, index, arr)
    return out / count.reshape((-1,) + (1,) * (arr.ndim - 1))


def summary(x):
    """Columns correspond to the first and second forecast time, then their mean."""
    v = x.mean(axis=0)
    return np.r_[v, v.mean()].round(4).tolist()


def draw_ids(n):
    return np.random.default_rng(73145).integers(0, n, size=(10_000, n))


def contrast(ids, difference):
    """Per-episode paired differences of errors, with whole-person resampling."""
    x = people(ids, difference)
    x = np.column_stack([x, x.mean(axis=1)])
    draws = x[draw_ids(len(x))].mean(axis=1)
    interval = np.quantile(draws, [0.025, 0.975], axis=0)
    return {
        "difference": x.mean(axis=0).round(4).tolist(),
        "lower": interval[0].round(4).tolist(),
        "upper": interval[1].round(4).tolist(),
        "lower_mae_people": (x < 0).sum(axis=0).tolist(),
        "equal_meal_difference": summary(np.asarray(difference)),
    }


PAIRS = [
    ("action", "timing"),
    ("action_open", "timing_open"),
    ("action_15", "timing_15"),
    ("action", "action_open"),
    ("timing", "timing_open"),
    ("action", "fixed_update"),
    ("action", "kinetic_update"),
    ("action", "last"),
    ("action", "damped"),
    ("fixed_update", "fixed"),
    ("kinetic_update", "kinetic"),
]


def report(ids, outcomes, forecasts, scales=None, factors=None):
    actual = model.checked(outcomes, (len(ids), 2))
    absolute = {}
    methods = {}
    for name, yhat in forecasts.items():
        diff = model.checked(yhat, actual.shape) - actual
        absolute[name] = np.abs(diff)
        mse = people(ids, diff**2).mean(axis=0)
        methods[name] = {
            "mae": summary(people(ids, absolute[name])),
            "bias": summary(people(ids, diff)),
            "rmse": np.sqrt(np.r_[mse, mse.mean()]).round(4).tolist(),
        }
        if name in model.MODES and factors is not None:
            radius = scales * np.asarray(factors[name])
            methods[name].update(
                coverage=summary(people(ids, absolute[name] <= radius)),
                width=summary(people(ids, radius * 2)),
            )
    return {
        "people": len(set(ids)),
        "episodes": len(ids),
        "scores": methods,
        "pairs": {
            a + "-" + b: contrast(ids, absolute[a] - absolute[b]) for a, b in PAIRS
        },
    }
