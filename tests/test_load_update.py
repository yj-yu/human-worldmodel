"""Forecast updates are functions only of the assays revealed so far."""

import json

import numpy as np
import pytest

from tools.evidence import load_update as u


def synthetic():
    rng = np.random.default_rng(273)
    x = rng.uniform(80, 120, (33, 2))
    z = rng.normal(size=(33, 4)) @ np.tril(np.ones((4, 4))).T
    y = x.mean(axis=1)[:, None] + [32.0, 69.0, 42.0, 12.0] + z * 12
    return x, y


def test_updates_match_sequential_observations_in_either_order():
    x, y = synthetic()
    model = u.train(x, y)
    forecast = model.predict(x, {})
    for key, times in u.MASKS.items():
        known = u.reveal(y, times)
        post = model.predict(x, known)
        np.testing.assert_array_equal(
            post.point, model.predict(x, dict(reversed(known.items()))).point
        )
        mean, cov = forecast.point.copy(), forecast.covariance.copy()
        for t in reversed(times):
            j = u.CLOCK.index(t)
            gain = cov[:, j] / cov[j, j]
            mean += np.outer(known[t] - mean[:, j], gain)
            cov -= np.outer(gain, cov[j, :])
            np.testing.assert_array_equal(post.point[:, j], known[t])
        np.testing.assert_allclose(post.point, mean, atol=1e-10)
        np.testing.assert_allclose(post.covariance, cov, atol=1e-10)
        assert post.hidden[-1] == 3 and 120 not in times
        assert np.linalg.eigvalsh(cov).min() > -1e-10
        assert key == "base" or cov[-1, -1] < forecast.covariance[-1, -1]


def test_endpoint_and_unobserved_draw_never_change_inference():
    x, y = synthetic()
    fit = u.train(x, y)
    reference = fit.predict(x, {60: y[:, 1]})
    fake = y.copy()
    fake[:, [0, 2, 3]] = 1e5
    np.testing.assert_array_equal(
        fit.predict(x, u.reveal(fake, [60])).point, reference.point
    )
    for known in (
        {120: y[:, 3]},
        {0: x[:, 0]},
        {61: y[:, 1]},
        {60: [123.0]},
        {90: -y[:, 2]},
        {60: y[:, 2] * np.nan},
    ):
        with pytest.raises(ValueError):
            fit.predict(x, known)
    for bad in (x[:, :1], y, x[:0], -x):
        with pytest.raises(ValueError):
            fit.predict(bad, {})
    with pytest.raises(ValueError):
        reference.interval([1, 1])


def test_calibration_refits_and_keeps_observed_draws_fixed():
    x, y = synthetic()
    f = u.frozen(x, y)
    t = u.Joint.read(f["joint"])
    z = []
    for j, row in enumerate(x):
        m = u.train(np.delete(x, j, 0), np.delete(y, j, 0))
        h = m.predict([row], {60: [y[j, 1]]})
        z.append(abs(h.point[0, 3] - y[j, 3]) / np.sqrt(h.covariance[3, 3]))
    assert sorted(z)[26] == pytest.approx(f["factors"]["60"][-1])
    for name, ts in u.MASKS.items():
        p = t.predict(x, u.reveal(y, ts))
        a, b = p.interval(f["factors"][name])
        assert (a >= 0).all() and (a <= p.point).all() and (p.point <= b).all()
        for j in ts:
            i = u.CLOCK.index(j)
            np.testing.assert_array_equal(a[:, i], y[:, i])
            np.testing.assert_array_equal(b[:, i], y[:, i])


def test_constant_input_covariance_floor_and_frozen_structure():
    f = u.train(np.ones((6, 1)), np.ones((6, 4)) * 100)
    assert np.isfinite(f.sd).all() and f.sd[0] == 1
    np.testing.assert_allclose(f.covariance, np.eye(4) * 0.01)
    assert u.survey()["n"] == 3
    disk = json.loads(u.FIT.read_text())
    assert disk["plan"] == u.PLAN and disk["sha256"] == u.SURVEY
    for key, n in (("norway", 53), ("sugar", 94), ("norwayAll", 57)):
        for name, model in disk["sources"][key].items():
            assert model["n"] == n and set(model["factors"]) == set(u.MASKS)
            q = u.Joint.read(model["joint"])
            assert q.beta.shape == (len(name), 4)
            assert np.linalg.eigvalsh(q.covariance).min() > 0


def test_independent_loo_precision_intervals_and_direct_cutoff():
    from tools.evidence import load_update_study as study
    from tools.evidence import load_update_verify as verify

    x, y = synthetic()
    for xx in (x[:, :1], x):
        f = u.frozen(xx, y)
        verify.check_fit(f, xx, y)
    folds = (x[5:], y[5:])
    xin = x[:5, 0]
    with pytest.raises(ValueError):
        study.direct(folds, (120,), xin, {120: y[:5, -1]})
    with pytest.raises(ValueError):
        study.direct(folds, (), xin, {120: y[:5, -1]})
    for obs in ((), (30,), (30, 60, 90)):
        z = study.direct(folds, obs, xin, u.reveal(y[:5], obs))
        assert len(z) == 5 and np.all(z > 0)
    # Tied errors contribute to the interval but never to better.
    v = study.paired(np.array([1, 2, 5]), np.array([3, 3, 3]), np.array([5, 4, 4]))
    assert (v["delta"], v["better"], v["same"]) == (1.0, 0, 1)
    assert v["omitTarget"] == [0.5, 1.5]


def test_directional_criteria_and_independent_path_summary():
    from hashlib import sha256

    from tools.evidence import load_update_study as study
    from tools.evidence import load_update_verify as verify

    saved = json.loads(study.OUTPUT.read_text())
    diag = json.loads(verify.SUMMARY.read_text())
    assert saved["sha256"] == study.DIGEST == sha256(u.FIT.read_bytes()).hexdigest()
    assert saved["primary"] and not saved["feature"]
    for key, n in [("sugar", 94), ("norway", 53)]:
        v = saved[key]
        assert v["n"] == n
        assert v["pairs"]["GP-survey"]["delta"] == pytest.approx(
            v["masks"]["60"]["GP"]["mae"] - v["survey"]["mae"]
        )
        assert v["pairs"]["GP-midpoint"]["delta"] > 0
        for name, obs in u.MASKS.items():
            for mode in ("G", "GP"):
                row = v["masks"][name][mode]
                view = diag[key][mode]["times"][name]
                assert view["hidden"] == [t for t in u.CLOCK if t not in obs]
                assert view["mae"][-1] == pytest.approx(row["mae"])
                assert view["simultaneous"] <= min(view["coverage"])
                assert row["coverage"] == pytest.approx(
                    1 - (row["above"] + row["below"]) / n
                )
    assert saved["sugar"]["pairs"]["GP-survey"]["bothCI"][1] < 0
    for site in saved["other"].values():
        one = site["masks"]["60"]
        assert one["midpoint"]["mae"] < one["G"]["mae"]
