"""Synthetic tests for transfer of glucose observations across actions."""

from __future__ import annotations

import shutil

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
pytest.importorskip("openpyxl")
from tools.evidence import glucose_transfer as m
from tools.evidence import glucose_transfer_study as s
from tools.evidence import glucose_transfer_verify as check


def synthetic():
    rng = np.random.default_rng(95024)
    signals = m.G.evaluate(np.zeros(14), m.update.HISTORY[:3])[..., m.TIMES]
    return (
        signals[None]
        + rng.normal(size=(5, 3, 2, 12)) * np.array([0.05, 12])[None, None, :, None]
    )


def parameters():
    return np.random.default_rng(723).normal(0, 0.15, (5, 14))


def test_crossing_changes_response_and_retains_original_diagonal():
    theta = parameters()
    curves = m.bank(theta)
    assert curves.shape == (4, 5, 5, 2, 121)
    assert np.all(curves[:, :, :, 0] == curves[:, :, :1, 0])
    assert np.max(np.ptp(curves[:, :, :, 1], axis=2)) > 1
    for i, p in enumerate(theta):
        np.testing.assert_allclose(curves[:, i, i], m.G.evaluate(p, m.update.HISTORY))
    for bad in [theta[0], theta[:, :13], theta * np.nan]:
        with pytest.raises(ValueError):
            m.crossed(bad)


@pytest.mark.parametrize("mix", [0, 0.5, 1])
def test_only_the_declared_marginal_is_held_fixed(mix):
    bank = m.bank(parameters())
    logs = m.evidence(bank[0], [30, 60], [[52, 40], [-60, 200], [999, -900]])
    assert logs.shape == (3, 5, 5)
    guesses = {k: m.apply(logs, k, mix) for k in m.MODES}
    for w in guesses.values():
        assert (w >= 0).all() and np.isfinite(w).all()
        np.testing.assert_allclose(w.sum(axis=(1, 2)), 1)
    np.testing.assert_allclose(guesses["response"].sum(axis=2), 0.2, atol=1e-12)
    np.testing.assert_allclose(guesses["transit"].sum(axis=1), 0.2, atol=1e-12)
    base = m.average(guesses["none"], bank)
    guarded = m.average(guesses["response"], bank)
    np.testing.assert_allclose(guarded[..., 0, :], base[..., 0, :], atol=1e-14)
    if mix != 1:
        assert np.max(np.abs(guarded[..., 1, :] - base[..., 1, :])) > 1
    else:
        np.testing.assert_allclose(guarded, base)
        np.testing.assert_allclose(guesses["transit"], guesses["none"])
    for bad in [-1, 1.1, np.nan]:
        with pytest.raises(ValueError):
            m.apply(logs, "both", bad)


def test_conditional_derivative_and_prefix():
    curves = m.bank(parameters())[0]
    plus, minus = 49.001, 48.999
    logs = m.evidence(curves, [30], [49])
    pair = m.evidence(curves, [30], [[plus], [minus]])
    for rule in m.MODES[1:]:
        w = m.apply(logs, rule, 0.5)
        derivative = m.gain(w, curves, rule)
        f = m.average(m.apply(pair, rule, 0.5), curves[None])
        difference = (f[0, 0] - f[1, 0]) / 0.002
        np.testing.assert_allclose(derivative, difference, rtol=1e-6, atol=1e-8)
    curves[..., 31:] = np.nan
    np.testing.assert_array_equal(m.evidence(curves, [30], [49]), logs)
    for times, y in [
        ([30, 20], [52, 61]),
        ([30, 30], [20, 11]),
        ([0], [68]),
        ([30], [np.nan]),
        ([40.5], [31]),
    ]:
        with pytest.raises(ValueError):
            m.evidence(curves, times, y)


def test_no_target_trajectory_or_donor_enters_the_reference():
    obs = synthetic()
    grid = m.bank(parameters())
    original, targets = s.transfer_data(obs, 0, grid)
    for k, (ref, pos, neg) in enumerate(m.ACTIONS.values()):
        np.testing.assert_equal(targets[k], obs[0, [pos, neg]])
        changed = obs.copy()
        changed[0, [pos, neg]] += 400
        changed[0, ref, 0, :] += 55
        changed[0, ref, 1, 6:] -= 42
        # Keep training people fixed. All that may enter this fit is
        # the chosen held-out reference at 30 and 60.
        new, _ = s.transfer_data(changed, 0, grid)
        for name, pred in new.items():
            np.testing.assert_array_equal(pred[k], original[name][k])
            assert pred[k].shape == (len(obs), 2, 2, 12)
    means = obs[1:].mean(axis=0)
    assert original["linear"].shape == (3, 5, 2, 2, 12)
    for k, (ref, pos, neg) in enumerate(m.ACTIONS.values()):
        np.testing.assert_allclose(original["mean"][k, 0], means[[pos, neg]])
        combined = original["common"][k, 0]
        np.testing.assert_allclose(
            combined[0] - combined[1], means[pos] - means[neg], atol=1e-12
        )
        # Evaluate the cross-visit regression by the dual ridge solution.
        residuals = obs[1:] - means
        features = residuals[:, ref, 1, :][:, s.INDEX]
        delta = (obs[0] - means)[ref, 1, s.INDEX]
        coef = np.linalg.solve(
            features @ features.T + 3 * 225 * np.eye(4), features @ delta
        )
        truth = means[[pos, neg]] + np.einsum(
            "n,nhct->hct", coef, residuals[:, [pos, neg]]
        )
        np.testing.assert_allclose(original["linear"][k, 0], truth, atol=1e-10)


def test_action_scoring_averages_people_after_differences():
    obs = synthetic()
    grid = m.bank(parameters())
    pred, y = zip(*(s.transfer_data(obs, i, grid) for i in range(5)), strict=True)
    scores = s.action_scores(s.stack(pred), np.stack(y), [0, 1])
    for j, ch in enumerate(s.CHANNELS):
        for name in pred[0]:
            pooled = []
            for i, part in enumerate(pred):
                diff = []
                for r, (_, plus, minus) in enumerate(list(m.ACTIONS.values())[:2]):
                    expected = obs[i, plus, j] - obs[i, minus, j]
                    a, b = part[name][r, 0, :, j]
                    diff.append(np.mean(np.abs(a - b - expected)))
                pooled.append(np.mean(diff))
            v = scores[ch]["contrast"]["scores"][name]["mae"]
            assert v == pytest.approx(np.mean(pooled))
    ties = s.paired(
        np.array([1.0, 1.0, 1.0]), np.array([1.0 - 1e-11, 1.0 + 1e-11, 2.0])
    )
    assert ties["improved"] == 1 and ties["delta"] == pytest.approx(-1 / 3)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_reconstruct_every_score_with_browser_recurrence():
    obs = synthetic()[:3]
    fits = [s.earlier.fit(obs, i) for i in range(3)]
    population = s.earlier.fit(obs)
    external = np.array([[45, 65], [21, 38], [92, 18], [89, 40]])
    result = s.study(obs, external, fits, population)
    assert "rate" not in result["stanford"]
    assert result["sensitivity"]["rate"]["product_response"]["flatEither"] == 3 * 3 * 9
    assert (
        check.verify(obs, external, fits, population, result, False)
        == (3 * (6 + 2 * 3 * 3) + 4) * 10
    )
