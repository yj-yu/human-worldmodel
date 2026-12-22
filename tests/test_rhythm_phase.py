"""Check causal chest reconstruction, state dynamics and the published comparison."""

from __future__ import annotations

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import rhythm_phase as phase

fit = phase.fit
data = fit.source


def signals():
    # Known control quadrature at 0.4 Hz, raw belt exaggerated for easy checks.
    time = np.arange(24501) / 100
    angle = 2 * np.pi * 0.4 * time
    log = np.tile([2.0, 1, 1, 0, 0, 0], (len(time), 1))
    log[:, 4] = np.sin(angle)
    raw = np.arange(98001) / 400
    belt = data.bins(2 - 3 * np.sin(2 * np.pi * 0.4 * raw))
    return log, belt


def test_clock_boundaries_and_only_preceding_observations():
    log, belt = signals()
    assert np.isnan(data.bins(np.arange(41))[0])
    assert data.bins(np.arange(41))[1] == 20.5
    ends = np.array([1200])
    initial = data.history(log, belt, 2.5, ends)
    assert initial.eligible.all() and initial.calibrated.all()
    np.testing.assert_allclose(initial.cue[0], [0, 1], atol=1e-13)
    assert initial.frequency[0] == pytest.approx(0.4)
    assert initial.chest[0, 1] < -1 and initial.calibration[0, 0] < -1
    saved = data.targets(initial, belt)
    log[12001:, 4] *= -1
    belt[1201:] = 400
    replaced = data.history(log, belt, 2.5, ends)
    for k in data.Past.__dataclass_fields__:
        np.testing.assert_array_equal(getattr(initial, k), getattr(replaced, k))
    assert np.all(saved < data.targets(replaced, belt))
    for cut in (1200, 1230):
        name = data.history(log[:12001], belt[: cut + 1], 2.5, ends)
        np.testing.assert_array_equal(initial.chest, name.chest)
        assert np.isnan(data.targets(name, belt[: cut + 1])[0, -1])


def test_invalid_history_and_muted_cues_are_excluded():
    log, belt = signals()
    log[12000, 5] = 1.0
    log[40:11501, 5] = 1.0
    past = data.history(log, belt, 2.5)
    assert not past.eligible[0] and past.eligible[-1]
    assert not past.calibrated.any()
    _, _, ok = data.cue_state(log * 0, 2.5, data.ORIGINS)
    assert not ok.any()
    assert not data.history(log, belt * 0, 2.5).eligible.any()


def test_rotation_split_and_inphase_forcing():
    state = np.array([0.3, -0.4])
    cue = np.array([0.0, 1.0])
    model = fit.Estimate(0.8, (-0.96, -0.02, 0.03, 0.07))
    for f in [0.22, 0.41, 0.58]:
        for h in [0.04, 0.95, 4.0, 20.0]:
            z = fit.transition(state, cue, f, model, h)
            a = fit.transition(state, cue, f, model, h * 0.31)
            b = fit.transition(*a, f, model, h * 0.69)
            np.testing.assert_allclose(z, b, atol=1e-12)
            assert np.linalg.norm(z[1]) == pytest.approx(1.0)
    a = fit.transition(cue, cue, 0.25, fit.Estimate(0.3, (1, 0, 0, 0)), 1.0)
    np.testing.assert_allclose(a, [[1.0, 0.0], [1.0, 0.0]], atol=1e-14)


def test_training_mask_is_applied_to_decay_and_regression():
    log, belt = signals()
    history = data.history(log, belt, 2.5)
    target = data.targets(history, belt)
    series = data.join([(i, 2.5, history, target.copy()) for i in range(6)])
    x = fit.input_state(series.history)
    train = series.subject != 3
    mask = fit.available(series) & train[:, None]
    weights = fit.weights(series, mask)
    np.testing.assert_allclose(weights.sum(0), 0.25)
    assert weights[~train].sum() == 0
    models = [fit.learn(series, x, train, k, verify=True) for k in fit.MODES]
    series.target[~train] = 1e6
    assert models == [fit.learn(series, x, train, k, verify=True) for k in fit.MODES]
    training = series.subject == 1
    series.target[np.flatnonzero(training)[:15], 0] = np.nan
    allowed = fit.available(series)
    assert not allowed[training, 0].any() and allowed[training, 1:].all()


def test_public_timing_estimates_and_coverage():
    r = json.loads(phase.OUT.read_text())
    assert r["protocol"] == phase.PROTOCOL
    assert r["belt"] == data.EXPECTED_BELT
    assert r["possible"] == r["calibrated_eligible"] == 4956
    two = r["joint"]["all"]["base"]["2.0"]
    assert [two["issues"], two["bouts"], two["people"]] == [4956, 84, 14]
    assert two["changes"]["driven-damped"]["change"] == pytest.approx(-0.00459128)
    assert two["changes"]["driven-damped"]["improved"] == 11
    assert r["joint"]["all"]["base"]["4.0"]["changes"]["driven-damped"]["ci"][1] > 0
    assert "S01_" not in str(r)
