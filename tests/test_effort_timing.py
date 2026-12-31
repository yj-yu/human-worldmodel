"""Known cadence, harmonic ambiguity, missing signals and coverage."""

import json

import pytest

np = pytest.importorskip("numpy")
from tools.evidence import effort_timing as c
from tools.evidence import timing_verify as reference


def trace(rate=70, seconds=120):
    t = 2 * np.pi * np.arange(c.HZ * seconds) * rate / (60 * c.HZ)
    return np.stack(
        [
            np.sin(t),
            np.cos(t) + 0.45 * np.sin(2 * t),
            np.sin(t + 0.3) + 0.33 * np.sin(3 * t),
        ]
    )


@pytest.mark.parametrize("rpm", [21.2, 52.0, 70.0, 94.0, 100.0, 140.0])
def test_cycle_rate_is_unchanged_by_offsets_gains_and_sensor_coordinates(rpm):
    x = trace(rpm)
    rng = np.random.default_rng(3)
    rot, _ = np.linalg.qr(rng.normal(size=(3, 3)))
    rotated = rot @ x * 3 + np.array([[3], [4], [8]])
    for site in [x, rotated]:
        assert c.rate(site) == pytest.approx(rpm, abs=0.003)
        assert c.peak(site) == pytest.approx(rpm, abs=0.04)
    np.testing.assert_allclose(c.correlations(x), c.correlations(rotated), atol=1e-10)
    assert c.rate(rotated) == pytest.approx(reference.lag(rotated), abs=1e-7)


def test_signals_can_have_different_dominant_frequencies():
    x = trace(56)
    x[1] += 2.5 * trace(112)[0]
    assert c.peak(x) == pytest.approx(112, abs=0.04)
    assert c.rate(x) == pytest.approx(56, abs=0.01)
    assert np.isnan(c.rate(x * 0))
    assert np.isnan(c.peak(x * 0))
    assert np.isnan(c.rate(np.random.default_rng(480).normal(size=x.shape)))


def block():
    t = np.arange(341 * 128) / 128
    z = np.zeros((14, len(t)))
    z[0] = t + 16.8
    z[1] = 16
    z[8:11] = trace(70, 341)
    z[11:14] = -trace(70, 341)
    return z


def test_invalid_or_discordant_windows_are_not_imputed():
    x = block()
    assert c.block(x, 60).shape == (2, 3, 15360)
    assert c.estimate(x)[0][0] == pytest.approx(70, abs=0.001)
    x[8:11, 210 * 128 :] = trace(90, 131)
    for estimate, windows in c.estimate(x):
        assert windows == 1 and np.isnan(estimate)
    x[8, 80 * 128] = np.nan
    assert c.block(x, 60) is None
    assert c.block(x[:, : 300 * 128], 210) is None
    x = block()
    x[0, 100 * 128] += 0.001
    assert c.block(x, 60) is None
    x[11:14] = 2
    assert c.block(x, 210) is None


def test_all_cycling_attempts_remain_in_the_denominator():
    rows = [(i, 15, [[value, 2]]) for i, value in enumerate([70, 69, np.nan, 70, 72])]
    out = c.compare(rows, 0)
    assert out["cycling"]["all"]["fraction"] == 0.8
    assert out["codes"]["15"]["quartiles"] is None
    assert out["cycling"]["all"]["acceptedMAE"] is None
    assert not out["agrees"]


def test_clock_report():
    data = json.loads(c.RESULT.read_bytes())
    assert data["plan"] == c.PLAN and data["stages"] == 195
    assert data["people"] == 10
    for method, result in data["methods"].items():
        assert set(map(int, result["codes"])) == set(c.d.CODES)
        assert sum(v["stages"] for v in result["codes"].values()) == 195
        for row in result["codes"].values():
            assert (row["contributors"] >= 5) == (row["quartiles"] is not None)
            assert row["accepted"] * 2 <= row["concordantWindows"] <= 2 * row["stages"]
        cycle = result["cycling"]["all"]
        assert cycle["n"] == 40 and cycle["people"] == 10
        assert cycle["passed"] == (36 if method == "lag" else 35)
        assert result["agrees"] == (method == "lag")
