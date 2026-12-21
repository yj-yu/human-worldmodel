"""Guarded meal replay on toy inputs and identities on frozen aggregate outputs."""

from __future__ import annotations

import json
from collections import Counter
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import arrival_pair_study as study

model, data = study.model, study.data


def sample(owner=0, recipe=3):
    # Four hours crossing midnight on a minute grid, with a single meal in the middle.
    times = np.arange(-120, 121, dtype=np.int64) * 60 + 86340
    x = np.column_stack(
        (
            np.arange(len(times)) % 21 + 87.0,
            np.full(len(times), 108.0),
            np.full(len(times), 74.0),
        )
    )
    food = np.zeros(len(times), dtype=bool)
    food[120] = True
    z = data.Series(times, x, food, [(120, data.source.RECIPES[recipe], 100)])
    event = data.eligible(z, owner, Counter())[0]
    return z, event


def test_no_glucose_from_last_fifteen_minutes_or_future_can_enter():
    z, a = sample()
    x = z.values.copy()
    x[135:, :2] = 222
    x[150:, 2] = 37
    food = z.food.copy()
    food[150:] = True
    mutated = replace(z, values=x, food=food)
    b = data.eligible(mutated, 0, Counter())[0]
    assert np.array_equal(a.values, b.values, equal_nan=True)
    assert np.isnan(a.values[-3:, :2]).all() and np.isfinite(a.values[-3:, 2]).all()
    assert not np.array_equal(
        data.score_bin(z, a, Counter()), data.score_bin(mutated, b, Counter())
    )
    rates = model.run([a, b])
    for x in rates.locations(3).values():
        np.testing.assert_array_equal(x[0], x[1])
    assert np.all(rates.reported.location != rates.exchanged[3].location)
    assert (
        data.eligible(replace(z, values=np.full_like(z.values, np.nan)), 0, Counter())
        == []
    )


def test_checks_on_completed_bouts_and_target_grid_are_separate():
    z, a = sample()
    for i in (0, 133, 149):
        q = z.seconds.copy()
        q[i] += 1
        assert data.eligible(replace(z, seconds=q), 0, Counter()) == []
    times = z.seconds.copy()
    times[177] = times[176]
    bad = replace(z, seconds=times)
    assert data.eligible(bad, 0, Counter())
    assert np.isnan(data.score_bin(bad, a, Counter())).all()
    food = z.food.copy()
    food[149] = True
    assert not data.eligible(replace(z, food=food), 0, Counter())
    partial = z.values.copy()
    partial[130:135, 1] = 450
    assert not data.eligible(replace(z, values=partial), 0, Counter())
    assert a.minute == 1439


def test_same_sensor_contrasts_do_not_mix_device_bias_or_average_before_loss():
    groups = np.tile([[[100.0, 108.0], [130.0, 125.0]]], (12, 1, 1))
    prediction = groups.copy()
    prediction[:, 1, 0] += 4
    prediction[:, 1, 1] -= 4
    p = study.Comparison(
        tuple(range(12)),
        np.zeros((12, 2)),
        np.zeros((12, 2)),
        groups,
        {"reported": prediction, "midpoint": groups},
        groups,
        groups,
    )
    for path, expected in (("same", 4), ("switch", 17), ("dd", 4), ("dl", 17)):
        q = study.costs(p, "difference", path)
        np.testing.assert_array_equal(q["reported"], np.full(12, expected))
    assert study.score(p, "meal", "same")["mae"] == {"reported": 2, "midpoint": 0}
    assert (
        study.score(p, "difference", "same")["reported_minus"]["midpoint"]["lower"] == 4
    )


def test_repeats_averaged_in_each_recipe_before_the_difference():
    items = [sample(0, k)[1] for k in (0, 3, 3)]
    y = np.array([[110, 90], [100, 90], [120, 100]], dtype=float)
    z = data.Breakfasts(tuple(items), y, {})
    forecasts = model.run(items)
    out = study.combine(z, forecasts, 3)
    assert out.counts.tolist() == [[1, 2]]
    assert out.targets[0].tolist() == [[110, 90], [110, 95]]
    assert study.summarize(out) == {"people": 1}


def test_transfer_archive_has_only_aggregate_scores_and_locked_contrasts():
    raw = study.OUTPUT.read_bytes()
    assert (
        sha256(raw).hexdigest()
        == "3902c9f668c18574271f9b5cac38b383795397cdf280b3f0d160e52c2141b225"
    )
    doc = json.loads(raw)
    assert set(doc) == {"model", "protocol", "source", "counts", "estimates"}
    assert doc["protocol"] == study.PROTOCOL
    assert doc["model"] == study.PUBLIC_SHA256
    assert doc["counts"]["issued"] == 233 and doc["counts"]["scored"] == 230
    for c, conditions in doc["estimates"].items():
        assert c in model.CUT
        for values in conditions.values():
            assert values["people"] == 32
            for k in ("difference", "meal"):
                for path, sub in (("same", ("dd", "ll")), ("switch", ("dl", "ld"))):
                    results = values["device"]
                    for arm in model.METHODS:
                        scores = [results[q][k]["mae"][arm] for q in sub]
                        assert results[path][k]["mae"][arm] == pytest.approx(
                            np.mean(scores), abs=1.2e-8
                        )
            r = values["differences"]
            assert r["reported"]["both"]["mean"] == pytest.approx(
                r["controlled"]["both"]["mean"] + r["history"]["both"]["mean"],
                abs=1.5e-8,
            )
    main = doc["estimates"]["guard"]["D"]
    scores = main["device"]["same"]
    assert scores["difference"]["reported_minus"]["midpoint"]["upper"] < 0
    assert scores["difference"]["reported_minus"]["hold"]["upper"] > 0
    assert scores["meal"]["reported_minus"]["hold"]["lower"] > 0
    assert all(v["coverage"] < 0.50 for v in main["nominal90"].values())
