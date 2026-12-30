"""The one-hour checkpoint only handles synthetic records in CI."""

import json
from dataclasses import replace
from hashlib import sha256

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import meal_hour_data as data
from tools.evidence import meal_hour_fit as trainer
from tools.evidence import meal_hour_model as m
from tools.evidence import meal_hour_score as score


def panel():
    rng = np.random.default_rng(7171)
    ids = np.repeat(np.arange(7), [2, 5, 1, 3, 7, 1, 8])
    b = rng.normal(size=(len(ids), 8)) * 8 + 15
    early = b[:, [0, 1, 3]] + rng.normal(size=(len(ids), 3)) * 8
    goal = b[:, -1] + rng.normal(size=len(ids)) * 13
    goal[-2] += 75
    old = early + rng.normal(size=early.shape)
    old[[1, 2]] = np.nan
    return data.Meals(ids, b, early, goal, old)


def test_no_future_sample_can_enter_an_on_time_or_delayed_prefix():
    times = [5, 10, 10.1, 15, 15.1, 20, 25, 25.1, 29, 30.1, 50, 55, 55.5, 60.1, 120]
    obs = np.column_stack([times, np.array(times) * 2])
    np.testing.assert_allclose(data.prefix(obs), [30, 58, 111])
    np.testing.assert_allclose(data.prefix(obs, 5), [20, 50, 110])
    assert data.prefix(obs[obs[:, 0] != 55.5]) is None
    assert data.prefix(obs[obs[:, 0] != 55], 5) is None
    obs[obs[:, 0] > 60, 1] = 999
    np.testing.assert_allclose(data.prefix(obs), [30, 58, 111])
    with pytest.raises(ValueError):
        data.prefix(obs[::-1])
    with pytest.raises(ValueError):
        data.prefix(obs, -5)
    p = panel()
    bad = p.delayed.copy()
    bad[0, 0] = np.nan
    with pytest.raises(ValueError):
        replace(p, delayed=bad)


def test_equal_people_huber_solution_is_stationary_and_duplication_invariant():
    p = panel()
    wt = m.weights(p.ids)
    np.testing.assert_allclose(np.bincount(p.ids, wt), np.ones(7) / 7)
    assert m.quantile(np.arange(10), np.ones(10)) == 8
    assert m.quantile([0, 4, 1], [0.2, 0.1, 0.7]) == 1
    with pytest.raises(ValueError):
        m.quantile([0, 1], [0, 0])
    fit = trainer.learn(p, np.ones(len(p.ids), bool))
    duplicate = np.r_[np.arange(len(p.ids)), np.where(p.ids == 4)[0]]
    for key, t in (("30", 2), ("60", 3)):
        y = p.received[:, :t]
        param = m.fit_issue(
            y[duplicate], p.reference[duplicate], p.truth[duplicate], p.ids[duplicate]
        )
        for kind in m.MODELS:
            beta = fit[key][kind]
            np.testing.assert_allclose(param[kind], beta, atol=1e-9)
            b = p.reference if kind == "residual" else np.zeros_like(p.reference)
            delta = y - b[:, :t]
            X = np.column_stack((np.ones(len(y)), delta / 20, b[:, -1] / 20))
            anchor = b[:, -1] + np.exp((int(key) - 120) / 45) * delta[:, -1]
            err = X @ beta - (p.truth - anchor) / 20
            gradient = X.T @ (np.clip(err, -1, 1) * wt)
            gradient[1:] += 0.10 * beta[1:]
            np.testing.assert_allclose(gradient, 0, atol=3e-9)
            assert np.any(np.abs(err) > 1)
    with pytest.raises(ValueError):
        m.huber(np.zeros((2, 2)), [0, 1], [0.5, 0.5])


def test_issued_center_never_uses_the_60_minute_observation_early():
    p = panel()
    fit = trainer.learn(p, p.ids != 0)
    both = m.both(fit, p.received, p.reference)
    changed = p.received.copy()
    changed[:, 2] += 150
    latest = m.both(fit, changed, p.reference)
    no_body = m.both(fit, p.received, p.reference * 1.3)
    early = m.issue(fit["30"], p.received[:, :2], p.reference)
    assert set(both) == set(m.RULES)
    for k in early:
        np.testing.assert_array_equal(early[k], latest[k])
    assert not np.allclose(both["residual_60"], latest["residual_60"])
    for k in ["signals_60", "signals_30"]:
        np.testing.assert_array_equal(no_body[k], both[k])
    with pytest.raises(ValueError):
        m.issue(fit["60"], p.received[:, :2], p.reference)
    with pytest.raises(ValueError):
        m.issue(fit["60"], np.column_stack((p.received, p.truth)), p.reference)


def test_the_outer_person_cannot_move_their_center_or_band():
    p = panel()
    points, radii, late = trainer.crossfit(p)
    unseen = p.ids == 4
    modified = replace(p, truth=p.truth + np.where(unseen, 80, 0))
    other, width, old = trainer.crossfit(modified)
    for k in m.RULES:
        np.testing.assert_array_equal(points[k][unseen], other[k][unseen])
        np.testing.assert_array_equal(radii[k][unseen], width[k][unseen])
        u = unseen[p.available]
        np.testing.assert_array_equal(late[k][u], old[k][u])
    # Independently train each inner fold for one outer person.
    keep = ~unseen
    errors = []
    ids = []
    for j in np.unique(p.ids[keep]):
        group = p.ids == j
        theta = trainer.learn(p, keep & ~group)
        pred = m.both(theta, p.received[group], p.reference[group])["residual_60"]
        errors.extend(np.abs(pred - p.truth[group]))
        ids.extend(p.ids[group])
    expected = m.quantile(errors, m.weights(ids))
    np.testing.assert_allclose(radii["residual_60"][unseen], expected)
    report = score.reports(p, points, radii, late)
    assert report["all"]["meals"] == len(p.ids)
    assert report["matched"]["meals"] == report["delayed"]["meals"] == len(p.ids) - 2
    stats = report["all"]["methods"]["residual_60"]
    a = np.abs(points["residual_60"] - p.truth)
    r = radii["residual_60"]
    w = m.weights(p.ids)
    assert stats["mae"] == pytest.approx(w @ a)
    assert stats["coverage"] == pytest.approx(w @ (a <= r))
    assert stats["interval_score"] == pytest.approx(
        w @ (2 * r + 20 * np.maximum(a - r, 0))
    )


def test_only_aggregate_brno_parameters_and_nested_results_are_exported():
    assert (
        sha256(m.FIT.read_bytes()).hexdigest()
        == "ae30f14bc8ed42e783c34909e1b97ac4239c6070416e7fb4df724a4a84c82935"
    )
    assert (
        sha256(m.DEV.read_bytes()).hexdigest()
        == "672264da50ba26b80da5bc167a4a1f27d447f44bc20e1cedf4f5e2952ddb6d5a"
    )
    fit = json.loads(m.FIT.read_text())
    dev = json.loads(m.DEV.read_text())
    assert fit["plan"] == dev["plan"] == m.PLAN
    assert fit["files"] == dev["files"] == data.sim.FILES
    assert set(fit) == set(m.SPEC) | {
        "manifest",
        "files",
        "people",
        "meals",
        "weights",
        "radius",
    }
    assert fit["people"] == 58 and fit["meals"] == 642
    assert set(fit["weights"]) == {"30", "60"} and set(fit["radius"]) == set(m.RULES)
    assert dev["all"]["paired"]["residual_60_vs_residual_30"]["mae"]["improved"] == 41
    assert "bath_30" in dev["all"]["methods"]
    assert dev["matched"]["meals"] == dev["delayed"]["meals"]
