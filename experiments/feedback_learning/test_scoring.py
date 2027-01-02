# SPDX-License-Identifier: MIT
"""Independent, small examples of missing-data scoring and the testing order."""

import numpy as np

import aggregate
import development
import scoring
from features import History


def test_intervals():
    obs = np.column_stack((np.arange(1.0, 21.0), np.arange(20.0, 0.0, -1)))
    last = np.zeros_like(obs)
    obs[0, 1] = np.nan
    last[1, 1] = np.nan
    q = scoring.radii(last, np.zeros_like(last), obs)
    np.testing.assert_array_equal(q["rank"], [19, 18])
    np.testing.assert_array_equal(q["radius"], [19.0, 18.0])
    data = scoring.coverage(last, last, obs, q)
    np.testing.assert_array_equal(data["hits"], [19, 18])
    np.testing.assert_allclose(data["fraction"], [0.95, 1.0])
    assert data["all_covered"] == 17
    with np.testing.assert_raises(ValueError):
        scoring.radii(last[:8], last[:8], obs[:8])


def test_bootstrap():
    rng = np.random.default_rng(1)
    loss = rng.uniform(size=(80, 3, 2))
    mask = rng.random((80, 2)) < np.array([0.4, 0.8])
    loss = np.where(mask[:, None, :], loss, np.nan)
    y = scoring.resample_loss(loss, mask, repeats=125)
    manual = np.random.default_rng(scoring.SEED)
    expected = np.array(
        [
            np.nanmean(loss[manual.integers(0, len(loss), size=len(loss))], 0)
            for _ in range(125)
        ]
    )
    np.testing.assert_allclose(y, expected, rtol=0, atol=1e-14)
    np.testing.assert_array_equal(
        np.vstack(list(scoring.boot(11, block=7, repeats=23))),
        np.vstack(list(scoring.boot(11, block=11, repeats=23))),
    )


def test_contrast():
    last = np.array([[1.0, 20.0], [3.0, np.nan], [np.nan, np.nan], [1.0, 0.0]])
    y = np.array([[0.0, 10.0], [5.0, 200.0], [20.0, 30.0], [2.0, 10.0]])
    p = np.array([[1.0, 20.0], [4.0, np.nan], [np.nan, np.nan], [1.0, 20.0]])
    mask = scoring.observed_mask(last, y)
    s = np.array([1.0, 10.0])
    a = development.diagnostic(last, y, mask, s)
    b = development.diagnostic(p, y, mask, s)
    np.testing.assert_allclose(a["mae"], [4 / 3, 10.0])
    np.testing.assert_allclose(a["bias"], [-2 / 3, 0.0])
    np.testing.assert_allclose(b["loss"], 1.0)
    comp = scoring.paired(np.abs(p - y), np.abs(last - y), mask, s)
    np.testing.assert_array_equal(comp["lower_equal_higher"], [1, 2, 0])


def test_gate():
    names = ("last", "learned", "matched", "hybrid", "rule", "boost_change")
    n = 120
    h = History(np.ones((n, 4)), np.ones((n, 29, 12)))
    y = h.labs() + 1
    q = scoring.radii(h.labs(), h.labs(), y)
    predictions = {k: h.labs() for k in names}
    predictions["learned"] = h.labs() + 4

    def run():
        return scoring.evaluate(h, predictions, y, np.ones(8), q, repeats=100)

    tied = run()
    assert not tied["additional_rule_test_reached"]
    assert not tied["additional_rule_test_favors_hybrid"]
    assert tied["paired"]["hybrid-learned"]["ci95"][1] < 0
    predictions["hybrid"] = y
    different = run()
    assert different["additional_rule_test_favors_hybrid"]
    assert different["groups"]["complete"]["loss"]["hybrid"] == 0
    assert "icu_2" not in different["groups"]
    bad = predictions["hybrid"].copy()
    bad[8, 2] = np.nan
    predictions["hybrid"] = bad
    with np.testing.assert_raises(ValueError):
        run()


def test_fingerprint():
    x = np.array([[1.0, np.nan], [-0.0, np.pi]])
    a = aggregate.numeric(x)
    y = np.array(x, dtype=">f8", order="F")
    y[1, 0] = 0.0
    assert aggregate.numeric(y) == a
    assert aggregate.numeric(x.T) != a
    assert aggregate.numeric(x.ravel()) != a
    y[0, 0] += 0.001
    assert aggregate.numeric(y) != a
    with np.testing.assert_raises(ValueError):
        aggregate.encode({"inf": float("inf")})
