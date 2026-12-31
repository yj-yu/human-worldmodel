"""Folds, prefix isolation, uncertainty bands and tests across sites."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_innovation_fit as m
from tools.evidence import meal_innovation_score as s
from tools.evidence.meal_heart_model import weights


def dataset():
    rng = np.random.default_rng(789)
    who = np.repeat(np.arange(7), np.arange(2, 9))
    q = rng.normal(size=(len(who), 7))
    y = 2 * q[:, :4] + rng.normal(size=(len(q), 4)) + rng.normal(size=(7, 1))[who]
    return m.Batch(who, q, y)


def test_direct_fit_and_stabilized_innovation_are_scale_invariant():
    d = dataset()
    w = weights(d.person)
    for k in [1, 2, 3]:
        coef = m.gains(d.person, d.y, k)
        observed = d.y[:, :k]
        # Weighted least squares with independent pseudo-observations.
        x = np.sqrt(w[:, None]) * observed
        penalty = np.sqrt(0.1) * np.diag(np.linalg.norm(x, axis=0))
        a = np.vstack([x, penalty])
        b = np.vstack([np.sqrt(w[:, None]) * d.y[:, k:], np.zeros((k, 4 - k))])
        assert np.allclose(np.linalg.lstsq(a, b, rcond=None)[0], coef)
        assert np.allclose(m.gains(d.person, d.y * 60, k), coef)
        assert not m.gains(d.person, np.zeros_like(d.y), k).any()
        # Duplicating every row from one participant leaves total person weight unchanged.
        replica = d.subset(np.r_[np.arange(len(d.person)), np.where(d.person == 0)[0]])
        assert np.allclose(m.gains(replica.person, replica.y, k), coef)
        for data in [d, replica]:
            assert data.prefix(k).x.shape[1] == 7 + k
            assert np.array_equal(data.prefix(k).y, data.y[:, k:])
        a = m.learner.ridge(replica.prefix(k)).predict(d.prefix(k).x)
        b = m.learner.ridge(d.prefix(k)).predict(d.prefix(k).x)
        assert np.allclose(a, b)


def test_corrupting_every_later_value_cannot_change_a_held_out_prediction():
    d = dataset()
    held = d.person == 5
    old, _ = s.cross(d, m.fit, net=False)
    for k in (1, 2, 3):
        y = d.y.copy()
        y[held, k:] += np.arange(1, 5 - k) * 100
        new, _ = s.cross(m.Batch(d.person, d.x, y), m.fit, net=False)
        for label, v in old[k].items():
            assert np.array_equal(v[held], new[k][label][held]), label
        if k < 3:
            assert not np.array_equal(
                old[k + 1]["updated"][held], new[k + 1]["updated"][held]
            )


def test_record_order_does_not_change_person_weighted_bands_or_primary_result():
    d = dataset()
    v = m.fit(d, net=False)[0]
    other = m.fit(d.subset(np.arange(len(d.person))[::-1]), net=False)[0]
    for key in v["bands"]:
        assert np.allclose(v["bands"][key], other["bands"][key])
    # One frequent recorder must have no more weight than the other participant.
    who = np.r_[np.zeros(10), 1]
    assert np.array_equal(m.radius(who, np.r_[np.arange(10), 55][:, None]), [55])
    assert np.all(m.radius(d.person, np.zeros_like(d.y)) == 0)
    for k in (1, 2, 3):
        obs = d.y[:, :k]
        early = m.predict(v, d.x, obs)
        later = m.predict(other, d.x, obs)
        for name, a in early.items():
            assert np.allclose(a, later[name])
        assert np.allclose(early["average"] * 2, early["last"])
        assert np.allclose(early["last"], d.y[:, k - 1 : k])
    for obs in (d.y, d.y[:, :0], d.y[:-1, :1], d.y[:, :1] * np.nan):
        with pytest.raises(ValueError):
            m.predict(v, d.x, obs)


def test_pairing_control_compares_predictions_even_with_opposite_errors():
    # Two bad alternatives cancelling would look perfect if averaged first.
    people = np.array([0, 0, 0, 0, 1, 1])
    sessions = np.array([0, 0, 0, 1, 0, 0])
    truth = np.zeros((6, 3))
    correction = np.repeat(np.array([0, 1, -1, 99, 0, 1])[:, None], 3, axis=1)
    records = {"ridge": truth, "updated": correction}
    r = s.pairing(people, sessions, truth, records)
    assert (r["meals"], r["orderedComparisons"]) == (5, 8)
    assert r["wrong"] == pytest.approx((2 / 3 + 1 / 2) / 2)
    assert r["correct"] == pytest.approx(r["wrong"])
    assert s.pairing(people, np.arange(6), truth, records) is None


def test_pooled_predictor_uses_the_measured_prefix_only():
    model = json.loads(Path("tools/evidence/meal_innovation_fit.json").read_text())
    assert model["plan"] == m.PLAN and "CC BY-NC-SA" in model["license"]
    x = np.array([[70, 0, 1, 448, 66, 22, 10.5]])
    obs = np.array([[7.0]])
    a = m.predict(model, x, obs)
    b = m.predict(model, x, obs + 1)
    assert np.array_equal(a["ridge"], b["ridge"])
    assert np.allclose(b["updated"] - a["updated"], model["updates"]["1"]["food"])
    assert np.allclose(b["half"] - a["half"], 0.5)
    assert len(model["neural"]["networks"]) == 5
    assert np.isfinite(a["neural"]).all()


def test_frozen_sensor_results_keep_baselines_and_transfer_failures_visible():
    report = json.loads(Path("tools/evidence/meal_innovation_results.json").read_text())
    assert report["plan"] == m.PLAN
    development = report["cgmacros"]
    training = development["training"]
    assert training["heldOut"]["converged"] == 170
    assert training["pooled"]["converged"] == 5
    for r, people, meals, coverage in [
        (development, 34, 228, 0.89245),
        (report["brno"]["main"], 50, 205, 0.71191),
        (report["duke"]["main"], 12, 36, 0.93089),
    ]:
        assert (r["participants"], r["meals"]) == (people, meals)
        for k in (1, 2, 3):
            future = r[str(30 * k)]
            models = future["models"]
            assert ("neural" in models) == (k == 1)
            for label, v in models.items():
                assert len(v["errorByTime"]) == 4 - k
                assert v["mae"] == pytest.approx(np.mean(v["errorByTime"]))
            for label, pair in future["primary"].items():
                assert pair["delta"] == pytest.approx(
                    models["updated"]["mae"] - models[label]["mae"], abs=2e-9
                )
        first = r["30"]
        assert first["primary"]["ridge"]["passes"]
        assert not first["primary"]["last"]["passes"]
        assert not first["passed"]
        assert first["models"]["half"]["mae"] < first["models"]["updated"]["mae"]
        band = first["bands"]["updated"]
        assert band["mean"] == pytest.approx(coverage, abs=0.00001)
        assert band["whole"] <= min(band["coverage"])
