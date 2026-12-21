"""Independent synthetic checks for measuring the effect of a new blood draw."""

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import humet_observer as o

m = o.m


def test_held_person_never_supplies_their_own_transition():
    a = m.CENTER + np.random.default_rng(761).normal(size=(5, 56, 3)) * [13, 3, 1.5]
    other = a.copy()
    other[2] += [5, 1, 2]
    original = o.cross_fit(a)
    altered = o.cross_fit(other)
    for key, w in original.items():
        np.testing.assert_allclose(w[2], altered[key][2], atol=1e-10, rtol=0)
        assert not np.allclose(w[1], altered[key][1])
        x, y = o.residuals(a, w)
        assert x.shape == (30, 2) and y.shape == (30, 3)
        k = o.solve(x, y)
        np.testing.assert_allclose(x.T @ (x @ k - y) + k, np.zeros_like(k), atol=1e-9)


def test_identity_after_floor_and_strict_measurement_cutoff():
    rng = np.random.default_rng(339)
    x = np.zeros((m.DIM, 3))
    x[0] = [-5, -3, 2]
    x[1:4] = rng.normal(size=(3, 3))
    observer = o.Observer(x, rng.normal(size=(2, 3)), 10)
    samples = np.array([[90, 10], [116, 21], [98, 11]])
    original = observer.issue(samples[:2])
    assert (original.first[:2] < 0).all()
    np.testing.assert_allclose(
        original.raw("replace"), observer.advance(np.array([116, 21, 22]), 1)
    )
    np.testing.assert_allclose(original.base, original.raw("preserve"))
    samples[2] = 0
    assert np.array_equal(
        original.raw("correct"), observer.issue(samples[:2]).raw("correct")
    )
    for bad in [samples, samples[:1], samples[:2] * np.nan, -samples[:2]]:
        with pytest.raises(ValueError, match="only the measured"):
            observer.issue(bad)


def test_frozen_observer_agrees_with_direct_computation():
    for obs in o.load().values():
        assert obs.correction.shape == (2, 3)
        known = np.array([[[85, 9], [120, 37]], [[91, 13], [118, 29]]])
        issue = obs.issue(known)
        first = obs.advance(
            np.column_stack([known[:, 0], np.full(2, obs.lactate)]), 0
        ).clip(min=0)
        expected = (
            obs.advance(first, 1)
            + (((known[:, 1] - first[:, :2]) / m.SCALE[:2]) @ obs.correction) * m.SCALE
        )
        np.testing.assert_allclose(issue.raw("correct"), expected)
        # If the observation confirms the forecast exactly, every intervention vanishes.
        known = known.astype(float)
        known[:, 1] = first[:, :2]
        updated = obs.issue(known)
        for key in o.POLICIES:
            np.testing.assert_allclose(updated.raw(key), updated.base)
        with pytest.raises(ValueError):
            obs.policy("invalid")
