"""Verification of the after-day analysis and its two time boundaries."""

import json

import numpy as np
import pytest

from tools.evidence import exposure_reference_late_score as x


def test_late_outcomes(tmp_path):
    target = tmp_path / "changed.json"
    target.write_bytes(x.late.OUT.read_bytes() + b" ")
    with pytest.raises(ValueError, match="archive"):
        x.locked(target)
    raw = x.observations(None)
    result = x.evaluate(raw)
    assert result == json.loads(x.OUT.read_bytes())
    pool = result["pooled"][x.s.STARTS[0]]
    assert min(pool, key=lambda k: pool[k]["mae"]) == "ratio24"
    assert min(pool, key=lambda k: pool[k]["factor"]) == "ratio24"
    assert result["stress"]["valid"] == 81
    assert result["stress"]["wins"]["ratio24"]["ratio24"] == 63
    assert result["decision"][x.s.STARTS[0]]["copy"] == "split"
    assert result["cases"]["chen"]["excluded_below_two"] == [72.0]
    assert not result["cases"]["jiang"]["jiang_range_flags"]
    for k, trial in result["cases"].items():
        assert not trial["zero"]
        assert trial["hours"] == list(x.late.HOURS[k])
        assert min(trial["residual"]["closest"]) > 0
        assert max(trial["residual"]["fixed"]) < 0
        assert trial["score"][x.s.STARTS[0]]["learned"]["mae"] == pytest.approx(
            np.mean(np.abs(trial["residual"]["learned"]))
        )
    with pytest.raises(ValueError):
        x.evaluate({"jiang": raw["jiang"]})
    for bad in (np.full(3, np.nan), np.full(3, -1), np.ones(2), np.zeros(3)):
        with pytest.raises(ValueError):
            x.evaluate({**raw, "chen": bad})


def test_reading_offsets_and_log_domain():
    data = x.locked()
    row = data["cases"]["chen"]
    key = x.s.STARTS[0]
    base = x.forecasts(row, data["weight"], key)
    alt = x.forecasts(row, data["weight"], key, 0.5)
    for k in ("fixed", "closest", "exp12", "empirical"):
        np.testing.assert_array_equal(alt[k], base[k])
    np.testing.assert_allclose(alt["copy"] - base["copy"], 0.5)
    np.testing.assert_allclose(
        alt["ratio24"] / base["ratio24"], alt["copy"] / base["copy"]
    )
    with pytest.raises(ValueError):
        x.forecasts(row, data["weight"], key, -1)
    y = np.array([3.0, 2.0, 0.0])
    sc = x.score({"copy": np.array([6.0, 2.0, 1.0])}, y, y >= 0)["copy"]
    assert sc["factor"] == pytest.approx(np.sqrt(2))
    assert sc["mae"] == pytest.approx(4 / 3)
    assert x.score(base, y, y < 0) is None
