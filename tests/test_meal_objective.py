"""No public meal records are required by these objective checks."""

import json
import shutil
from dataclasses import replace
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import dual_cgm_data as data
from tools.evidence import meal_objective as m


def panel():
    rng = np.random.default_rng(655)
    x = rng.normal(10, 30, (9, 4, 2, 8))
    x[:, :, 1] = 20 + 0.4 * x[:, :, 0] + rng.normal(0, 18, (9, 4, 8))
    x[0, :, 1] = np.nan
    x[2, 2:] = np.nan
    x[3, 0, 1] = np.nan
    return x


def devices():
    rng = np.random.default_rng(651)
    x, y = rng.normal(size=(2, 9, 4, 2, 8))
    start = np.broadcast_to([20000, 200000], (9, 4, 2)).copy()
    start[0, :, 1] = -1
    start[3, 1:3, 1] = -1
    return data.Panel(x, y, start)


def test_weighted_median_respects_bounds_equal_mass_and_flat_loss():
    for points, weights, expected in [
        ([0.25, 0.75], [1, 1], 0.25),
        ([0.25, 0.75], [1, 3], 0.75),
        ([-0.4, -0.5, 0.1], [2, 1, 2], 0),
        ([1.5, 2], [1, 1], 1),
    ]:
        y = np.array(points)
        w = np.array(weights)
        assert m.median(-y, np.ones_like(y), w) == expected
        assert m.median(y, -np.ones_like(y), w) == expected
    assert m.median(np.ones(5), np.zeros(5), np.ones(5)) == 0
    assert m.median(np.array([-1, -6]), np.array([2, 8]), np.array([2, 1])) == 0.75
    with pytest.raises(ValueError):
        m.median(np.zeros(2), np.ones(2), np.array([0, 1]))


def test_nested_training_and_references_have_no_own_outcome_path():
    x = panel()
    i = 3
    p = m.plain(x)
    old = m.prior(p)
    use = p.owner == i
    assert len(np.unique(p.owner)) == 8
    assert np.isclose(p.vote().sum(), 1)
    assert np.isclose(p.vote()[use].sum(), 1 / 8)
    y = x.copy()
    y[i, :, 1] += 1000
    q = m.plain(y)
    np.testing.assert_array_equal(old[use], m.prior(q)[use])
    # Other references can change when this person supplies different targets.
    assert not np.array_equal(old[~use], m.prior(q)[~use])
    for key in [0, 1]:

        def issue(table, idx=key):
            alpha = m.fit(table.exclude(i))[idx]
            return m.predict(m.prior(table)[use], table.history[use], alpha)

        np.testing.assert_array_equal(issue(p), issue(q))
    np.testing.assert_allclose(m.fit(p.exclude(0)), m.fit(m.plain(x[1:])))
    np.testing.assert_allclose(m.fit(p), m.fit(m.plain(x[::-1, ::-1])))
    np.testing.assert_allclose(
        m.fit(p.exclude(4)), m.fit(m.plain(np.delete(x, 4, axis=0)))
    )
    with pytest.raises(ValueError):
        p.crossed()
    with pytest.raises(ValueError):
        m.prior(replace(p, pool=p.pool * np.nan))
    bad = x.copy()
    bad[2, 0, 1, 1] = np.nan
    with pytest.raises(ValueError):
        m.plain(bad)
    with pytest.raises(ValueError):
        m.predict(m.prior(p), p.history, -0.01)
    with pytest.raises(ValueError):
        m.people(p, np.ones((len(p.owner), 2)))


def test_errors_have_two_exact_decompositions():
    vals = np.array([[3, 5], [-7, -2], [-4, 9], [0, 2], [0, 0]], dtype=float)
    e = vals[:, :, None, None]
    level, contrast, shared = m.errors(e).T
    np.testing.assert_allclose(level, contrast / 2 + shared)
    np.testing.assert_allclose(level, np.maximum(abs(vals.mean(axis=1)), contrast / 2))
    np.testing.assert_allclose(shared, [3, 2, 0, 0, 0])
    np.testing.assert_allclose(m.errors(e), m.errors(e[:, ::-1]))
    with pytest.raises(ValueError):
        m.errors(e[:, :1])
    with pytest.raises(ValueError):
        m.contrast(np.zeros((4, 3)))


def test_reweighting_rebuilds_each_reference_and_does_not_duplicate_owners():
    p = m.plain(panel())
    w = np.linspace(0.2, 1.5, len(p.pool))
    base = m.priors(p, w[None])[0, :, :, 0, :]
    for i in range(len(base)):
        for j, f in enumerate(p.foods[i]):
            use = (np.arange(len(w)) != p.owner[i]) & np.isfinite(p.pool[:, f, 0])
            np.testing.assert_allclose(
                base[i, j], np.average(p.pool[use, f], weights=w[use], axis=0)
            )
    np.testing.assert_allclose(m.reweighted(p, w[None]), m.reweighted(p, 5 * w[None]))
    for k, v in m.sensitivity(p, 100, 26).items():
        np.testing.assert_allclose(v, m.sensitivity(p, 100, 9)[k])
    with pytest.raises(ValueError):
        m.priors(p, np.zeros((1, len(p.pool))))


def test_dual_devices_swap_only_evaluation_and_weight_people():
    x = devices()
    a = m.devices(x)
    b = a.crossed()
    assert len(a.owner) == 22
    np.testing.assert_array_equal(a.outcome[:, :, ::-1], b.outcome)
    np.testing.assert_array_equal(m.prior(a), m.prior(b))
    w = m.fit(m.plain(panel()))
    folds = np.tile(w, (9, 1))
    scores = m.evaluate(b, folds, np.full(9, 0.2), draws=55)
    assert scores["participants"] == 8
    assert scores["pairs"] == 22
    expected = m.objective_delta(b, w)
    for j, task in enumerate(m.TASKS):
        assert scores["objective"][task]["change"] == pytest.approx(expected[j])
    for method, pred in m.forecasts(a, folds, folds[:, 0]).items():
        np.testing.assert_array_equal(pred, m.forecasts(b, folds, folds[:, 0])[method])
    assert np.isclose(b.vote()[b.owner == 3].sum(), 1 / 8)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_numerical_and_browser_checks():
    pytest.importorskip("scipy")
    from tools.evidence import meal_objective_verify as v

    a = m.plain(panel())
    b = m.devices(devices())
    for x in [a, b, b.crossed()]:
        np.testing.assert_allclose(v.refit(x), m.fit(x))
        v.verify_draws(x)
    assert v.browser(b, m.fit(a)) == 88


def test_published_aggregates_report_joint_and_marginal_counts():
    r = json.loads(
        Path(m.__file__).with_name("meal_objective_results.json").read_text()
    )
    assert r["forecastChecks"] == 360
    assert r["draws"] == 10000 and r["weightSeed"] == m.REWEIGHT
    assert r["weights"]["fitMeal"] == pytest.approx(0.50877304)
    assert r["weights"]["fitContrast"] == pytest.approx(0.23158299)
    assert set(r["panels"]) == {"wu", "rice", "hall", "switched", "same"}
    assert r["panels"]["switched"]["objectiveReversal"] == 11
    for entry in r["panels"].values():
        n = entry["participants"]
        for key in ("copy", "objective"):
            a, b = entry[key]["meal"], entry[key]["contrast"]
            assert entry[key + "Reversal"] <= min(
                a["improved"], n - b["improved"] - b["tied"]
            )
        for row in entry["mae"].values():
            assert row["meal"] == pytest.approx(
                row["sharedError"] + row["contrast"] / 2
            )
        assert entry["copy"]["meal"]["change"] < 0 < entry["copy"]["contrast"]["change"]
        assert set(entry["reweightedCopy"]) == set(m.TASKS)
    assert r["panels"]["hall"]["objective"]["contrast"]["change"] < 0
