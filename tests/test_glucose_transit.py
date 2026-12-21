"""The oral study tests run without private visits or research downloads."""

from __future__ import annotations

import json
import shutil

import pytest

np = pytest.importorskip("numpy")
pytest.importorskip("scipy")
pytest.importorskip("openpyxl")
from tools.evidence import glucose_transit_model as M
from tools.evidence import glucose_transit_study as S
from tools.evidence import glucose_transit_verify as V


def test_delay_channels_conserve_arbitrary_grams_and_do_not_leak_future_inputs():
    intake = np.random.default_rng(87).uniform(0, 2, 230)
    intake[:21] = 0
    flows, mass = M.pathways(intake)
    np.testing.assert_array_equal(flows[:, :25], 0)
    assert np.all((flows >= 0) & (mass >= 0))
    expected = np.broadcast_to(np.cumsum(intake), (3, len(intake)))
    np.testing.assert_allclose(
        mass[:, 1:] + np.cumsum(flows[:, :-1], axis=1), expected, rtol=1e-12
    )
    other = intake.copy()
    other[110:] = 0
    for a, b in zip((flows, mass), M.pathways(other), strict=True):
        np.testing.assert_array_equal(a[:, :111], b[:, :111])
    for bad in ((-1,), (np.nan,), (np.inf,), [[1.0]]):
        with pytest.raises(ValueError):
            M.pathways(bad)
        with pytest.raises(ValueError):
            M.history(bad, bad)
    with pytest.raises(ValueError):
        M.history([0], [0, 1])


@pytest.mark.parametrize("width", [1, 3])
def test_forward_and_sensitivities_against_separate_steps(width):
    design = M.settings()[:, :width]
    theta = np.random.default_rng(97).normal(0, 0.25, 4 * width + 2)
    (y, derivative) = M.evaluate(theta, design, gradient=True)
    z = 0.0
    g = 0.0
    k, h = np.exp(theta[:-2].reshape(4, width)[2:] @ design[2]) * [0.03, 0.018]
    c = 1000 / (76 * 1.88 * np.exp(theta[-1]))
    for i, rate in enumerate(y[2, 0]):
        assert y[2, 1, i] == pytest.approx(g, abs=1e-9)
        g, z = g + c * rate - k * g - h * z, z + (g - z) / 25
    eps = 1e-4
    for i, delta in enumerate(eps * np.eye(len(theta))):
        fd = (M.evaluate(theta + delta, design) - M.evaluate(theta - delta, design)) / (
            2 * eps
        )
        np.testing.assert_allclose(fd, derivative[..., i], atol=2e-6, rtol=2e-7)
    if width == 1:
        np.testing.assert_array_equal(y[0], y[3])


def test_person_holdout_and_loss_selection():
    rng = np.random.default_rng(529)
    data = rng.random((6, 3, 2, 12)) * np.array([0.6, 55.0])[None, None, :, None]
    keep = M.training(data, 2)
    data[2] = np.nan
    np.testing.assert_array_equal(keep, M.training(data, 2))
    with pytest.raises(ValueError):
        M.training(data)
    one = M.fit(keep, "glucose")
    changed = keep.copy()
    changed[:, 0] += 0.2
    two = M.fit(changed, "glucose")
    np.testing.assert_array_equal(one.theta, two.theta)
    first = M.fit(keep, "first")
    changed = keep.copy()
    changed[:, 1] += 6
    again = M.fit(changed, "first")
    np.testing.assert_array_equal(first.theta[:6], again.theta[:6])
    assert first.theta[-2] == again.theta[-2]
    assert not np.allclose(first.theta[6:12], again.theta[6:12])
    assert one.theta[-2] == 0
    assert M.fit(keep, "joint").theta[-2] != 0


def population():
    data = json.loads(S.RESULT.read_text())
    assert data["protocol"] == S.PROTOCOL
    assert data["hashes"]["solver"] == S.SOLVER
    assert S.web(data) == S.ASSET.read_text()
    return {name: M.Fit(np.array(vals), ()) for name, vals in data["models"].items()}


def test_recorded_scores_and_equivalent_outputs():
    fits = population()
    report = json.loads(S.RESULT.read_text())
    assert len(fits) == 6
    f = fits["glucose"]
    a = f.predict(M.settings())
    b = M.evaluate(f.theta, M.settings(), scale=0.75)
    np.testing.assert_allclose(a[:, 1], b[:, 1], atol=1e-9)
    np.testing.assert_allclose(0.75 * a[:, 0], b[:, 0], atol=1e-11)
    amounts = np.sum(a[:, 0, :120], axis=1)
    np.testing.assert_allclose(amounts, report["scale"]["baseGrams"], atol=2e-6, rtol=0)
    assert np.all(amounts <= 60)
    for outcome in S.KEYS:
        row = report["bath"][outcome]
        base = row["scores"]["glucose"]["mae"]
        for k in ["first", "joint"]:
            delta = row["scores"][k]["mae"] - base
            assert row["vsGlucose"][k]["delta"] == pytest.approx(delta, abs=2e-10)
    assert report["stanford"]["complete"] == 51
    assert report["stanford"]["expanded"] == 54
    for row in report["stanford"]["paired"]["scores"].values():
        assert row["overall"]["mae"] == pytest.approx(
            np.mean([t["mae"] for t in row["minutes"].values()]), abs=2e-10
        )


@pytest.mark.skipif(
    not shutil.which("node"), reason="Node is required for independent minute steps"
)
def test_browser_exports_arbitrary_schedule_and_unchanged_simulator():
    fits = population()
    V.compare([], fits)
    series, grams = S.simulator()
    assert series.shape == (4, 2, 121)
    assert 45 < grams[0] < 55
    np.testing.assert_allclose(series[:, :, [0]], 0, atol=1e-9)
