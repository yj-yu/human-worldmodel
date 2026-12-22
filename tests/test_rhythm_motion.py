"""Reconstruction, timing controls and matched-channel cross-fitting."""

import json

import numpy as np
import pytest

from tools.evidence import rhythm_motion as m


def test_trailing_bins_signed_offsets_and_norm_order():
    rng = np.random.default_rng(42)
    a = rng.normal(size=(96813, 4))
    g = rng.normal(size=24277)
    all_bins = m.sensors(g, a)
    for i in (1, 572, 612, 1150, 1507, 2400):
        values = a[(i - 1) * 40 + 1 : i * 40 + 1]
        expect = [
            values[:, 0].mean(),
            g[(i - 1) * 10 + 1 : i * 10 + 1].mean(),
            *values[:, 1:].mean(axis=0),
            np.sqrt((values[:, 1:] ** 2).sum(1)).mean(),
        ]
        np.testing.assert_allclose(all_bins[i], expect)
    for shift in m.OFFSETS:
        y = m.bins(a[:, 0], 40, m.GRID, shift)
        assert y.shape == (5, 49)
        for j in (0, 3, 4):
            for k in (0, 48):
                end = 400 * (120 + 24 * j) + 200 * k + shift
                assert y[j, k] == pytest.approx(a[end - 39 : end + 1, 0].mean())
    with pytest.raises(ValueError, match="Incomplete"):
        m.bins(a[:, 0], 40, np.array([1]), -40)
    assert m.bout(g, a[:96001])[-1].shape == (5, 48, 5)


def test_control_history_and_nuisance_fit_cannot_see_later_samples():
    rng = np.random.default_rng(82)
    raw = rng.normal(size=(2401, 6))
    raw[:, 0] = 1.2 * raw[:, 2] - 0.3 * np.roll(raw[:, 4], 4) + 0.035 * raw[:, 0]
    coef, resid = m.adjust(raw, 5)
    assert np.std(resid) < 0.14 * np.std(raw[m.GRID, 0])
    assert np.std(m.adjust(raw, 1)[1]) > 0.8 * np.std(raw[m.GRID, 0])
    change = raw.copy()
    change[1151:] = rng.normal(size=change[1151:].shape)
    coef2, resid2 = m.adjust(change, 5)
    np.testing.assert_array_equal(coef2, coef)
    assert not np.allclose(resid2, resid)
    change = raw.copy()
    change[1501:] *= 2
    np.testing.assert_array_equal(m.adjust(change, 5)[1][0], resid[0])
    with pytest.raises(ValueError, match="Constant"):
        m.adjust(np.ones_like(change), 5)


def test_readout_is_blocked_by_both_person_and_cue():
    rng = np.random.default_rng(959)
    person = np.repeat(np.arange(5), 3 * 5)
    ratio = np.tile(np.repeat([1.5, 2.5, 3.5], 5), 5)
    bout = np.arange(len(person)) // 5
    f = (1.75 + 0.06 * rng.normal(size=len(person))) / (2 * ratio)
    phase = rng.uniform(-np.pi, np.pi, len(f))
    x = m.features(np.exp(1j * phase), f)
    target = np.diff(
        np.cos(phase[:, None] - 2 * np.pi * f[:, None] * m.drift.ENDS), axis=1
    )
    np.testing.assert_allclose(target, x[:, :, 0], rtol=0, atol=3e-14)
    y = np.stack(
        [target, -target, x[:, :, 1], -x[:, :, 1], x[:, :, 2], x[:, :, 3]], axis=-1
    )
    estimate = m.predict(person, ratio, bout, x, y)
    np.testing.assert_allclose(estimate[:, :, 0], -estimate[:, :, 1], atol=1e-13)
    assert np.mean(np.sign(estimate) == np.sign(y)) > 0.98
    for excluded in (person == 0, ratio == 1.5):
        alt = y.copy()
        alt[excluded] *= -5
        test = m.predict(person, ratio, bout, x, alt)
        np.testing.assert_array_equal(test[excluded], estimate[excluded])
        assert not np.allclose(test[~excluded], estimate[~excluded])
    # Independent augmented least squares, at unequal sequence counts.
    train = (person != 0) & (ratio != 1.5)
    train[-1] = False
    coef = m.coefficients(person, bout, x, y, train)
    w = []
    for p, b in zip(person[train], bout[train], strict=True):
        n = np.unique(bout[train & (person == p)]).size
        w.extend([1 / (4 * n * (train & (bout == b)).sum() * 48)] * 48)
    scale = np.sqrt(np.asarray(w)[:, None])
    reference = np.linalg.lstsq(
        np.vstack([x[train].reshape(-1, 4) * scale, np.sqrt(0.001) * np.eye(4)]),
        np.vstack([y[train].reshape(-1, 6) * scale, np.zeros((4, 6))]),
        rcond=None,
    )[0]
    np.testing.assert_allclose(reference, coef, atol=1e-10, rtol=0)


def test_secondary_motion_reports_preserve_population_and_previous_agreement():
    result = json.loads(m.OUT.read_text())
    assert result["protocol"] == m.PROTOCOL
    primary = result["all"]
    assert primary["participants"] == 14
    assert primary["increments"] == primary["offset_increments"] == 20160
    old = json.loads(m.drift.OUT.read_text())["all"]["blocks"]["0-24"]["direction"][
        "means"
    ]["current"]
    assert primary["offset_ms"]["current"]["0"]["agreement"] == old
    assert primary["adjustment"]["all"]["current"]["raw"] == old
    assert set(result["by_steps"]) == set("345678")
    for x in (primary, *result["by_steps"].values()):
        best = x["motion_best"]
        assert best >= max(
            r["agreement"] for k, r in x["sensors"].items() if k != "belt"
        )
        assert x["primary"]["change"] == pytest.approx(
            x["sensors"]["belt"]["agreement"] - best, abs=2e-8
        )
        assert x["primary"]["ci"][0] <= x["primary"]["change"] <= x["primary"]["ci"][1]
        assert set(x["sensors"]) == set(m.CHANNELS)
    assert primary["primary"]["improved"] == 14
    assert primary["primary"]["change"] == pytest.approx(0.23382937, abs=1e-8)
