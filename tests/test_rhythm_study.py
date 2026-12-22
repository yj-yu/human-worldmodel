"""Check measurement windows, exclusions and scoring with fabricated arrays."""

from __future__ import annotations

import json
from dataclasses import replace
from math import nan

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import rhythm_study as study

model = study.fit
data = study.data


def example():
    trials = []
    for i in range(5):
        baseline = data.Signals(20 + i, 19 + i, 11 + 0.2 * i, 86 + i)
        for j, r in enumerate(data.RATIOS):
            predicted = data.Signals((100.0 + i) / (2 * r), 29 - r + i, 11 + r, 94 + i)
            trials.append(
                data.Trial(
                    i,
                    r,
                    j + 1,
                    100.0 + i,
                    baseline,
                    replace(predicted, q=23.0 + i),
                    predicted,
                )
            )
    return model.batch(trials)


def test_no_partial_use_of_the_next_breath_and_matching_support():
    v = np.array([[t, 20.0, 20.0, 12.0, 88.0, 1.0] for t in range(58, 247, 4)])
    v[v[:, 0] == 62, 2] = 30
    v[v[:, 0] == 62, 5] = 1.5
    v[v[:, 0] == 122, 2] = 200
    v[v[:, 0] == 122, 5] = 10
    s, span, error = data.window(v, 60, 120)
    assert s.b == 20 and s.q == pytest.approx(20.0 + 20 / 58)
    assert error < 1e-12 and span.tolist() == [58.0] * 4
    assert data.window(v[v[:, 0] <= 120], 60, 120)[0] == s
    assert data.window(v, 120, 240)[0].q == pytest.approx(20.0 + 360 / 118)
    v[(v[:, 0] > 90) & (v[:, 0] < 120), 1] = nan
    incomplete = data.window(v, 60, 120)[0]
    assert np.isnan(incomplete.b) and np.isnan(incomplete.q)
    assert incomplete.h == 88 and incomplete.o == 12


def test_nonpositive_and_overlong_intervals_cannot_supply_coverage():
    v = np.array(
        [[t, 21.0, 23.0, 12.0, 91.0, 1.0] for t in [60, 80, 80, 103, 110, 120]]
    )
    s, coverage, _ = data.window(v, 60, 120)
    assert np.isnan(s.array()).all()
    assert coverage.tolist() == [37.0] * 4


def test_joint_training_masks_exclude_every_target_person_and_ratio():
    d = example()
    for kind, expected in [("joint", 20), ("person", 24), ("ends", 16)]:
        for train, test in model.folds(d, kind):
            assert train.sum() == expected
            assert not np.intersect1d(d.person[train], d.person[test]).size
            if kind != "person":
                assert not np.intersect1d(d.ratio[train], d.ratio[test]).size
    old = model.forecast(d, verify=True)
    changed = d.outcome.copy()
    changed[(d.person == 0) | (d.ratio == 1.5), 1] *= 1.8
    changed[:, 4] = changed[:, 1] / changed[:, 0]
    other = model.forecast(replace(d, outcome=changed))
    for k in model.METHODS:
        np.testing.assert_array_equal(old[k][0], other[k][0])
    assert not np.allclose(old["command"][-1], other["command"][-1])
    np.testing.assert_allclose(old["target"][:, 0], d.cadence / (2 * d.ratio))
    np.testing.assert_allclose(old["target"][:, 4], d.baseline[:, 4])
    np.testing.assert_allclose(old["constant"][:, 1], d.baseline[:, 1])


def test_earlier_facts_change_only_eligible_updates():
    d = example()
    prev = model.forecast(d)
    other = d.early.copy()
    other[0, 1] += 5
    other[0, 4] = other[0, 1] / other[0, 0]
    now = model.forecast(replace(d, early=other))
    for k in study.OPEN:
        np.testing.assert_array_equal(prev[k], now[k])
    assert prev["update"][0, 1] != now["update"][0, 1]
    np.testing.assert_array_equal(
        prev["update"][:, [0, 2, 3]], now["update"][:, [0, 2, 3]]
    )
    np.testing.assert_allclose(
        now["update"][:, 0] * now["update"][:, 4], now["update"][:, 1]
    )


def test_scoring_pairs_first_and_gives_each_person_one_vote():
    ids = np.r_[np.arange(10), np.zeros(9, dtype=int), 10]
    a = (ids == 0) * 4.0
    b = np.where(ids == 10, np.nan, 1.0)
    actual = np.zeros(len(ids))
    p = study.assess(ids, actual, {"a": a, "b": b}, [("a", "b")])
    assert p["people"] == 10 and p["trials"] == 19
    assert p["models"]["a"]["mae"] == pytest.approx(0.4)
    assert p["changes"]["a-b"]["change"] == pytest.approx(-0.6)
    assert p["changes"]["a-b"]["improved"] == 9
    assert study.assess(ids[:9], actual[:9], {"a": a[:9]}, []) is None


def test_published_summary_preserves_primary_and_transfer_failures():
    report = json.loads(study.FILE.read_text(encoding="utf-8"))
    assert report["source"] == data.EXPECTED
    assert report["protocol"] == study.PROTOCOL
    q = report["joint"]["q"]
    assert q["initial"]["trials"] == 84
    assert report["joint"]["h"]["initial"]["trials"] == 78
    primary = q["initial"]["changes"]["command-context"]
    assert primary["ci"][0] < 0 < primary["ci"][1]
    assert primary["change"] == pytest.approx(-0.1989759)
    assert q["feedback"]["changes"]["update-hold"]["change"] > 0
    assert report["audit"]["ascending"] == 12
    assert report["joint"]["b"]["initial"]["changes"]["command-target"]["change"] > 0
    assert set(report["joint_by_ratio"]) == set(map(str, data.RATIOS))
    assert "S01_" not in str(report)
