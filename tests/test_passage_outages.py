"""Synthetic checks for the outage experiment and the inference engine."""

from dataclasses import replace

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy", minversion="1.11")

from human_worldmodel.learning.passage import MealWorld, Portion
from tools.evidence import passage_gaps as g


def test_interpolation_and_probabilities_preserve_original_clock():
    observed = np.array([[1.0, 7.0], [19.0, 19.0]])
    np.testing.assert_allclose(g.fill((0, 2), observed), [[1, 4, 7], [19, 19, 19]])
    np.testing.assert_allclose(
        g.fill((2,), observed[:, 1:]), observed[:, 1:] * np.arange(1, 4) / 3
    )
    np.testing.assert_allclose(g.fill((0, 1), observed), [[1, 7, 7], [19, 19, 19]])
    a = MealWorld([100] * 24, 480, [Portion(0, 40, 80)])
    mean, lower = a._conditional()
    out = g.predict(mean[None, :].repeat(2, axis=0) - 100, lower, (0, 2), observed)
    for label, masked in [("integrate", (119, None, 119)), ("fill", (119, 119, 119))]:
        now = replace(a, observed=masked)
        expected = now.forecast()
        mu, cdf = out[label]
        assert cdf[1] == pytest.approx(expected.by)
        assert mu[1, 3:] + 100 == pytest.approx(expected.expected)
        if label == "fill":
            assert cdf[1, 1] == 0
        else:
            assert cdf[1, 1] > 0.79


def test_hidden_outcome_and_future_are_never_exposed_to_the_masked_prediction():
    n = 6
    rng = np.random.default_rng(512)
    target = rng.normal(12, 4, (n, 12))
    design = g.origin.Design(
        np.repeat([1, 2, 3], 2), target, rng.normal(size=(n, 12, 1)), None
    )
    factors = {
        None: g.fit.Parameters(
            np.array([0.2]), 0.6 * np.ones((12, 12)) + np.eye(12), None, None, {}
        )
    }
    points = rng.normal(size=(128, 12))
    original = g.folds_for(design, factors, points)
    for key, visible in g.MASKS.items():
        hidden = target.copy()
        hidden[:, [i for i in range(12) if i not in visible]] = 222
        changed = g.folds_for(replace(design, target=hidden), factors, points)
        assert set(original[key]) == set(changed[key])
        for name, (estimate, probability) in original[key].items():
            mu, by = changed[key][name]
            if name == "recover":
                assert np.all(by[:, 2:] == 1) and not np.array_equal(mu, estimate)
            else:
                np.testing.assert_array_equal(estimate, mu)
                np.testing.assert_array_equal(probability, by)
    future = target.copy()
    future[:, 3:] = -80
    changed = g.folds_for(replace(design, target=future), factors, points)
    for key, results in original.items():
        for method, pair in results.items():
            np.testing.assert_array_equal(changed[key][method], pair)


def test_person_weighted_score_excludes_the_reconstructed_past():
    ids = np.array([1, 2, 2, 2])
    truth = np.zeros((4, 12))
    truth[0, 2:] = 25
    base = np.zeros_like(truth)
    cdf = base.copy()
    cdf[0, 3:] = 1
    table = {
        "origin": (base, base),
        "recover": (truth, cdf),
        "fill": (base, base),
        "integrate": (base, cdf),
    }
    record = g.summarize(ids, truth, {"last": table}, 107)
    assert record["observed"] == [0.5, 0.5, 0.5]
    entry = record["masks"]["last"]
    assert entry["integrate_minus_fill"]["delta"] == -0.5
    assert entry["models"]["integrate"]["brier"] == [0.5, 0, 0]
    assert entry["models"]["integrate"]["score"] == 0
    assert entry["models"]["fill"]["score"] == 0.5
