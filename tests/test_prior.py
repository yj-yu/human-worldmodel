"""IV response summaries, paired clocks and refitting on synthetic visits."""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")

from tools.evidence import prior as p
from tools.evidence import prior_score as s


def subjects(n=37):
    rng = np.random.default_rng(9407)

    def pair(size):
        return rng.uniform([88, 3], [173, 104], (n, size, 2))

    return p.Visits(pair(18), pair(5), rng.uniform(30, 100, n))


def test_irregular_clock_and_transform_order():
    # A linear ramp on the reported time grid has the same interval
    # mean as on a dense grid. Naive sample weighting would bias it.
    after = np.maximum(np.asarray(p.IV), 0)
    values = np.column_stack((100 + after * 3, np.expm1(1 + after * 0.1)))
    np.testing.assert_allclose(p.iv_state(values), [100, 1, 18, 0.6, 60, 2])
    values[:3, 1] = [0, np.expm1(3), 0]
    np.testing.assert_allclose(p.iv_state(values), [100, 1, 18, 0.6, 60, 2])
    np.testing.assert_allclose(p.phase(p.transform(values[3:]), p.IV[3:]), [148, 2.6])
    with pytest.raises(ValueError):
        p.phase(values, [3] * 18)
    with pytest.raises(ValueError):
        p.iv_state(values[1:])
    for point in ([100, -1], [1000, 56], [np.nan, 20]):
        values[1] = point
        with pytest.raises(ValueError):
            p.iv_state(values)


def test_two_channels_arriving_in_steps_give_same_remaining_law():
    data = subjects()
    z = data.features()
    np.testing.assert_allclose(
        p.natural(z[:, 8:].reshape(-1, 4, 2) + z[:, :2, None].swapaxes(1, 2)),
        data.oral[:, 1:],
    )
    assert z.shape == (len(data), 16)
    for level in p.LEVELS:
        x, q = p.design(z, level, 0)
        mean, cov = p.moments(x[1:], np.ones(len(x) - 1))
        cov = p.regularize(cov)
        state, c = p.condition(mean, cov, x[0, :q])
        for cut in (0, 1, 2, 3):
            arr, width = p.design(z, level, cut)
            assert width == q + cut * 2
            np.testing.assert_array_equal(x, arr)
            full, uncertainty = p.condition(mean, cov, x[0, :width])
            if cut > 0:
                state, c = p.condition(state, c, x[0, width - 2 : width])
            np.testing.assert_allclose(state, full, atol=1e-9)
            np.testing.assert_allclose(c, uncertainty, atol=1e-9)
            assert np.all(np.linalg.eigvalsh(c) > 0)
            preds, radii = p.forward(z, level, cut)
            np.testing.assert_allclose(
                preds[0], p.natural(full.reshape(-1, 2) + z[0, :2])
            )
            np.testing.assert_allclose(radii[0], p.Z80 * np.sqrt(c.diagonal()[::2]))


def test_both_visits_leave_together_and_later_values_cannot_change_a_forecast():
    data = subjects()
    features = data.features()
    for cut in range(4):
        a, b = p.forward(features, "prior", cut)
        changed = features.copy()
        changed[5, 8 + 2 * cut :] = np.tile([180, -2], 4 - cut)
        altered, other = p.forward(changed, "prior", cut)
        np.testing.assert_array_equal(a[5], altered[5])
        np.testing.assert_array_equal(b[5], other[5])
        iv = features.copy()
        iv[:, 4:8] *= 0.35
        np.testing.assert_array_equal(
            p.forward(features, "fasting", cut)[0], p.forward(iv, "fasting", cut)[0]
        )
        held = features.copy()
        held[5, 4:8] *= 0.1
        predictions = p.forward(held, "prior", cut)[0]
        assert not np.allclose(a[5], predictions[5])


def test_weighted_bootstrap_excludes_every_copy_and_refits_scales():
    visits = subjects(15)
    x = visits.features()
    counts = np.array([2, 0, 1, 3, 0, 2, 0, 1, 1, 0, 0, 2, 1, 1, 1])
    assert counts.sum() == 15
    values = {}
    for view in ["prior", "fasting"]:
        row, width = p.design(x, view, 0)
        predictions = []
        for i in range(15):
            train = np.repeat(row, counts * (np.arange(15) != i), axis=0)
            u = train.mean(0)
            scale = train.std(0)
            z = (train - u) / scale
            reg = z.T @ z / len(train) + p.LAMBDA * np.eye(row.shape[1])
            # Standardized ridge regression, independent from the moment path.
            forecast = (
                (row[i, :width] - u[:width])
                / scale[:width]
                @ np.linalg.inv(reg[:width, :width])
                @ reg[:width, width:]
            )
            levels = u[width:] + scale[width:] * forecast
            predictions.append(p.natural(levels.reshape(-1, 2) + x[i, :2]))
        values[view] = np.array(predictions)
        np.testing.assert_allclose(
            p.forward(x, view, 0, counts=counts)[0], values[view], atol=1e-9
        )
    y = visits.oral[:, 1:]
    errors = {k: np.abs(v[..., 0] - y[..., 0]).mean(1) for k, v in values.items()}
    diff = np.average(errors["prior"] - errors["fasting"], weights=counts)
    np.testing.assert_allclose(s.weighted_primary(x, y, counts[None])[0], diff)
    with pytest.raises(ValueError):
        p.moments(x, np.zeros(len(x)))
    with pytest.raises(ValueError):
        p.forward(x, "prior", 0, ridge=0)
    with pytest.raises(ValueError):
        p.forward(x, "future", 0)
    with pytest.raises(ValueError):
        p.forward(x, "prior", 4)


def test_reports_are_aggregate_and_reproducible():
    data = subjects()
    q = s.report(data, draws=16)
    assert q == s.report(data, draws=16)
    assert q["primary"]["replicates"] == 16
    assert q["primary"]["change"] == pytest.approx(
        q["primary"]["prior_mae"] - q["primary"]["pair_mae"]
    )
    assert q["primary"]["change"] == q["secondary"]["penalties"]["0.2"]["change"][0]
    assert sum(s["n"] for s in q["secondary"]["pooled_strata"].values()) == len(data)
    assert len(q["by_cut"]["90"]["errors"]["prior"]["covered80"]) == 1
    summaries = s.training(data)
    assert np.asarray(summaries["cov"]).shape == (16, 16)
    assert np.asarray(summaries["marginal_medians"]["iv"]).shape == (18, 2)
    with pytest.raises(ValueError, match="Feasibility"):
        s.report(subjects(18), draws=12)
