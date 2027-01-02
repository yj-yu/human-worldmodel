# SPDX-License-Identifier: MIT
"""Two source-trained interfaces for the same two fixed test populations."""

from __future__ import annotations

import numpy as np

import aggregate
import combine
import development
import eicu
import features
import models
import prepare
import records
import rules
import scoring
import training

INTERFACES = ("masked", "refit")


def common(h):
    """Construct absent streams as absent in the raw reader, including zero counts."""
    empty_static, empty_series = features.encode({})
    a = np.tile(empty_static, (len(h), 1))
    b = np.tile(empty_series, (len(h), 1, 1))
    for key in ("Age", "Gender"):
        a[:, records.STATIC.index(key)] = h.get(key)
    b[:, : len(records.LABS)] = h.series[:, : len(records.LABS)]
    return features.History(a, b)


def accepted(train, y, other):
    """Run the exact frozen path without new selection on feedback."""
    p, q = train.labs(), other.labs()
    kept = []
    for edit in rules.EDITS:
        name = edit.__name__
        if not training.DECISIONS[name]["kept"]:
            continue
        kept.append(name)
        updated = edit(train, y, p, other, q)
        new = edit(train, y, p, train, p)
        p = models.project(new, train.labs())
        q = models.project(updated, other.labs())
    if kept != ["levels", "renal", "ward", "previous_test"]:
        raise ValueError("Expected frozen path")
    return {"rule": (p, q)}


def refit(dev, histories):
    """Preserve the training specification while representing the same inputs throughout."""
    train = common(dev.train)
    both = training.join([common(dev.feedback), *histories])
    components = accepted(train, dev.target, both)
    forecasts = models.predict(train, dev.target, both, components)
    n = len(dev.feedback)
    mixture = combine.Mixture.fit(
        combine.ARMS["hybrid"],
        training.section(forecasts, 0, n),
        dev.observed,
        dev.scales,
    )
    fitted = mixture.predict(forecasts)
    out = []
    for h in histories:
        out.append(fitted[n : n + len(h)])
        n += len(h)
    return out, mixture.weights


def comparisons(dev, histories):
    check, actual = training.fit(dev, *histories)
    aggregate.emit("development", check)
    print("Verified original training, fitting common inputs", flush=True)
    restricted, weights = refit(dev, histories)
    outputs = []
    for h, a, b in zip(histories, actual, restricted, strict=True):
        group = {"last": h.labs(), "masked": a["hybrid"], "refit": b}
        for item in group.values():
            if (
                not np.array_equal(np.isfinite(item), np.isfinite(h.labs()))
                or (item < 0).any()
            ):
                raise ValueError("Different eligibility")
        outputs.append(group)
    return outputs, weights


def prediction_lock(source, folder, output=None):
    return with_calibration(source, folder, output)[:4]


def with_calibration(source, folder, output=None):
    """No calibration or C target is passed to a prediction function."""
    a = records.identifiers(source, "a")
    b = records.identifiers(source, "b")
    c = records.identifiers(source, "c")
    prepare.disjoint(a, b, c)
    cal = np.array(sorted(records.b_split(b)[1]))
    ids, external, skip = eicu.observe(folder)
    np.testing.assert_array_equal(external.matrix(), common(external).matrix())
    dev = development.read(source)
    hc = common(features.observe(source, "c", c))
    histories = [common(features.observe(source, "b", cal)), hc, external]
    print("Estimating both interfaces from 2012 training inputs", flush=True)
    (p0, pc, pe), weights = comparisons(dev, histories)
    y0 = records.outcomes(source, "b", cal)
    intervals = {k: scoring.radii(p0["last"], p0[k], y0) for k in INTERFACES}

    def record(keys, h, p):
        return {
            "keys": aggregate.numeric(keys),
            "inputs": aggregate.numeric(h.matrix()),
            "panel": prepare.history_counts(h),
            "predictions": {k: aggregate.numeric(v) for k, v in p.items()},
        }

    report = {
        "eicu_archives": {k: t[1] for k, t in eicu.SOURCE.items()},
        "challenge_archives": {
            k: records.verify(records.source(source, k), k) for k in records.CATALOG
        },
        "eicu": record(ids, external, pe),
        "c": record(c, hc, pc),
        "calibration": record(cal, histories[0], p0),
        "intervals": intervals,
        "refit_order": combine.ARMS["hybrid"],
        "refit_weights": weights,
        "eicu_first_day_unit_conflicts": skip,
    }
    aggregate.emit("transfer_forecast", report, output)
    return (c, hc, pc), (ids, pe), dev.scales, intervals, p0, y0
