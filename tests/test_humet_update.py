"""Test nested calibration without actual labs."""

import json
from functools import cache

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import humet_update_study as s

u = s.u
m = s.m


def samples():
    return m.CENTER + np.random.default_rng(761).normal(size=(6, 56, 3)) * [13, 3, 1.5]


def test_breakpoint_optimality_and_tie_handling():
    assert u.estimate([1, 1], [0.25, 0.5]) == 0.25
    assert u.estimate([1, 1], [0, 2]) == 0
    assert u.estimate([3], [4]) == 1
    assert u.estimate([0], [2]) == 0
    with pytest.raises(ValueError):
        u.estimate([1.0], [np.nan])
    rng = np.random.default_rng(812)
    for _ in range(300):
        x, y = rng.normal(size=(2, 32))
        k = u.estimate(x, y)
        grid = np.r_[0, np.clip(y / x, 0, 1), 1]
        scores = np.abs(y[None] - x[None] * grid[:, None]).sum(-1)
        assert 0 <= k <= 1 and np.abs(y - k * x).sum() == pytest.approx(min(scores))


def test_measured_restart_sums_match_explicit_recurrent_predictions():
    a = samples()
    pop = u.restarts(a).weighted(np.ones(len(a)))
    assert pop.xx[:, 0, 0].sum() == pytest.approx(len(a) * 20)
    p = pop.problem()
    fit = u.engine.fit(p)
    assert fit.converged
    for weights in (p.hourly, fit.weights):
        loss = np.sum(weights[1:] ** 2)
        for key, episode in m.data.EPISODES.items():
            design, measurements = m.training(a, key)
            for time in range(episode.steps):
                y = design[:, time, 1:4]
                for h in range(time, episode.steps):
                    x = design[:, h].copy()
                    x[:, 1:4] = y
                    y = x @ weights
                    loss += np.sum((y - measurements[:, h]) ** 2) / (h + 1)
        assert 2 * p.value_grad(weights)[0] == pytest.approx(loss)


def test_hidden_person_cannot_change_transition_or_calibration():
    a = samples()
    other = a.copy()
    other[2] += 50
    check = []
    for z in (a, other):
        bank = u.Bank.from_data(z)
        seen = []

        def fit(ids, bank=bank, seen=seen):
            seen.append(ids)
            return bank.train(ids)

        result = u.outer(z, 2, fit)
        assert all(2 in row for row in seen)
        assert sorted(len(row) for row in seen) == [1, 2, 2, 2, 2, 2]
        check.append(result)
    assert check[0].gains == check[1].gains
    for key in u.METHODS:
        np.testing.assert_allclose(
            check[0].weights[key], check[1].weights[key], rtol=0, atol=1e-11
        )


def test_assay_is_preserved_and_future_points_remain_hidden():
    a = samples()
    fit = cache(u.Bank.from_data(a).train)
    w = np.stack([fit((i,))[0]["trajectory"] for i in range(len(a))])
    masked = a.copy()
    for name in u.LUNCHES:
        masked[:, np.asarray(m.data.EPISODES[name].points[2:]) - 1] = np.nan
    for k in (0, 0.5, 1):
        trial = u.reissue(a, w, k)
        blind = u.reissue(masked, w, k)
        np.testing.assert_allclose(blind.corrected, trial.corrected)
        np.testing.assert_allclose(
            trial.state, (1 - k) * trial.first + k * trial.reading
        )
        np.testing.assert_allclose(trial.reading[:, 0], a[:, 15])
    for invalid in [1.1, np.nan, -0.2, [0, 0, 1]]:
        with pytest.raises(ValueError):
            u.reissue(a, w, invalid)


def test_effects_sum_including_the_floor_and_match_the_previous_analysis():
    r = json.loads(s.OUTPUT.read_bytes())
    assert s.agreement(r["forecasts"])
    assert r["training"]["all"]["n"] == 120
    assert r["primary"]["difference"] == pytest.approx(0.73712944)
    assert r["primary"]["n"] == 15 and r["primary"]["wins"] == 7
    ch = r["trajectory_channels"]
    assert len(ch["masks"]) == 8
    assert ch["attribution"][-1]["floor"][0] != 0
    for i, h in enumerate(ch["attribution"]):
        actual = np.sum(h["from_channels"], axis=0) + h["floor"]
        np.testing.assert_allclose(
            actual, ch["masks"]["111"]["change"][i], rtol=0, atol=3e-8
        )
        np.testing.assert_allclose(actual, h["total"], rtol=0, atol=3e-8)
