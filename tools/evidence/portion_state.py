"""Meal timing representations with the same context, state count and target.

The feature bank in this experiment uses a change from premeal CGM. It
does not predict blood concentrations, gastric retention or excretion.
"""

from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path

import numpy as np

if __package__:
    from . import intake_fit as fit
else:
    import intake_fit as fit

data = fit.data
m = fit.m
PLAN = "8abc965805945311a77b7cb1d9ca50f1f125f38e"
FIT = data.HERE / "portion_fit.json"
RESULT = data.HERE / "portion_results.json"
KINETIC = ("running", "planned", "plain")
MODELS = (*KINETIC, "delay", "context")
GRIND = 0.01
EMPTY = 0.06 * (0.7 + 0.6 * 0.65)
UPTAKE = 0.06


def inputs(e, *, reported=False):
    """One portion per exact start. Do not merge distinct times by rounding."""
    minutes = 15
    if reported:
        if e.reported is None or not 5 <= e.reported <= 60:
            raise ValueError("Missing common end")
        minutes = int(e.reported + 0.5)
    groups = {}
    for a in e.items:
        groups.setdefault(a.at, np.zeros(3))[:] += a.grams
    return tuple(
        m.Intake(int(t), minutes, tuple(grams)) for t, grams in sorted(groups.items())
    )


def flow(state, rate, multiplier):
    # Rows are intensive states, followed by an independent exit integral.
    solid, fast, gut, _ = state.transpose(1, 0, 2)
    out = np.empty_like(state)
    empty = EMPTY * fast / multiplier[:, None]
    out[:, 0] = 0.8 * rate - GRIND * solid
    out[:, 1] = 0.2 * rate + GRIND * solid - empty
    out[:, 2] = empty - UPTAKE * gut
    out[:, 3] = UPTAKE * gut
    return out


def response(x, u, duration):
    return np.exp(-GRIND * duration) * x + (-np.expm1(-GRIND * duration) / GRIND) * u


def advance(rates, kind, fixed=None, *, every=5, audit=None):
    """All three columns share the instantaneous exit factor within a row."""
    if kind not in KINETIC or every not in (1, 5):
        raise ValueError("Unknown transfer or resolution")
    count, length, channels = rates.shape
    if (
        channels != 3
        or length % every
        or not np.isfinite(rates).all()
        or rates.min() < 0
    ):
        raise ValueError("Need complete time by nutrient rates")
    outputs = np.empty((count, length // every, 9))
    carried = np.zeros(count)
    totals = np.zeros((count, 3))
    state = np.zeros((count, 4, 3))
    start = np.ones(count)
    if kind == "planned":
        if fixed is None or fixed.shape != (count,):
            raise ValueError("One planned modifier per start")
        start = fixed
    middle = end = start
    for t in range(length):
        rate = rates[:, t]
        if kind == "running":
            u = (9 * rate[:, 1] + 4 * rate[:, 2]) / 600
            start = 1 + np.minimum(2, carried)
            middle = 1 + np.minimum(2, response(carried, u, 0.5))
            carried = response(carried, u, 1)
            end = 1 + np.minimum(2, carried)
        a = flow(state, rate, start)
        b = flow(state + a / 2, rate, middle)
        c = flow(state + b / 2, rate, middle)
        d = flow(state + c, rate, end)
        state += (a + 2 * b + 2 * c + d) / 6
        totals += rate
        if audit is not None:
            audit(t + 1, state, totals, carried)
        if (t + 1) % every == 0:
            outputs[:, t // every] = (state[:, :3] / m.DOSE).reshape(count, -1)
    return outputs


def paths(schedules, kind, *, every=5, n=120, audit=None):
    """The planned comparison keeps separate tracts. The others superpose."""
    per_start = kind == "planned"
    count = sum(map(len, schedules)) if per_start else len(schedules)
    if not count or not n:
        raise ValueError("Need a nonempty batch")
    rates = np.zeros((count, n, 3))
    fixed = np.ones(count)
    origin = []
    for row, entries in enumerate(schedules):
        for a in entries:
            if int(a.at) != a.at or int(a.minutes) != a.minutes or not a.minutes:
                raise ValueError("Use positive whole minute periods")
            idx = len(origin) if per_start else row
            origin.append(row)
            rates[idx, int(a.at) : int(a.at + a.minutes)] += (
                np.asarray(a.grams) / a.minutes
            )
            if per_start:
                _, fat, protein = a.grams
                fixed[idx] += min(2, (9 * fat + 4 * protein) / 600)
    features = advance(rates, kind, fixed, every=every, audit=audit)
    if not per_start:
        return features
    out = np.zeros((len(schedules), *features.shape[1:]))
    np.add.at(out, origin, features)
    return out


def design(episodes, *, reported=False, audit=None):
    actions = [inputs(e, reported=reported) for e in episodes]
    context = np.stack(
        [np.column_stack(m.drift(e.history, e.minute)) for e in episodes]
    )
    features = {k: paths(actions, k, audit=audit) for k in KINETIC}
    features["delay"] = np.stack([m.drive(a) for a in actions])
    # Keep the 21-column layout for the shared normal equations. All nine
    # structural zeros give exactly the same fit as omitting these columns.
    features["context"] = np.zeros_like(features["delay"])
    return {k: np.concatenate((context, x), axis=2) for k, x in features.items()}


def training(episodes, designs):
    if not episodes or not all(e.single and e.quiet for e in episodes):
        raise ValueError("Train on isolated single starts only")
    size = Counter(e.person for e in episodes)
    people = np.array(sorted(size))
    address = {p: i for i, p in enumerate(people)}
    normals = {k: np.zeros((len(size), m.N, m.N + 1)) for k in MODELS}
    for i, e in enumerate(episodes):
        valid = np.isfinite(e.target)
        y = (e.target[valid] - e.history[-1]) / 25
        for k in MODELS:
            x = designs[k][i, valid]
            normals[k][address[e.person]] += (
                x.T @ np.column_stack((x, y)) / (valid.sum() * size[e.person])
            )
    return {k: fit.Training(people, X) for k, X in normals.items()}


def fit_record(episodes, train):
    return {
        "protocol": PLAN,
        "source_sha256sums": data.d.source.MANIFEST,
        "credit": "Šaclová et al., BUT CGM 1.0.0, PhysioNet, 10.13026/hv8f-3w60, CC BY 4.0. Ridge fits from isolated single starts.",
        "population": fit.coverage(episodes),
        "units": ["carbohydrate_g", "fat_g", "protein_g"],
        "scale": m.DOSE.tolist(),
        "offset": "last premeal CGM in mg/dL",
        "response_scale": 25.0,
        "penalty": m.PENALTY,
        "readout": {k: v.solve().tolist() for k, v in train.items()},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brno", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    cases = data.load(args.brno, "brno").single
    record = fit_record(cases, training(cases, design(cases)))
    print(record["population"])
    fit.write(FIT, record, args.check)
