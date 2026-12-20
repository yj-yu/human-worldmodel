"""Check aggregate calculations with synthetic series. No study downloads in CI."""

from __future__ import annotations

from math import isnan, nan
from pathlib import Path
import runpy
import shutil

import pytest

gas = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/evidence/gas_exchange.py"))
ending_mean, predict, verify = gas["ending_mean"], gas["predict"], gas["verify"]


def test_irregular_observations_and_clipped_window() -> None:
    # Mean of y=2t+1 on [7,127], with t=7 between observations.
    time = [0, 13, 24, 29, 47, 64, 80, 97, 114, 127]
    assert ending_mean(time, [2 * t + 1 for t in time]) == pytest.approx(135)


def test_short_recordings_and_missing_intervals() -> None:
    time = list(range(0, 121, 10))
    readings = [12.0] * len(time)
    readings[1] = nan
    assert ending_mean(time, readings) == pytest.approx(12)
    readings[3] = nan
    assert isnan(ending_mean(time, readings))
    assert isnan(ending_mean([0, 10, 60, 80, 100, 120], [1.0] * 6))
    assert ending_mean([0, 10, 30, 50, 70, 90], [1.0] * 6) == 1.0
    for invalid in ([], [4, 3], [1, 1], [0, 1, nan]):
        with pytest.raises(ValueError):
            ending_mean(invalid, [1] * len(invalid))


def test_no_implicit_download_or_unverified_input(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        verify(tmp_path)


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is needed for simulation")
def test_gas_exchange_anchor_uses_only_resting_pulse() -> None:
    low, high = predict([[60, 4, 55], [60, 4, 85]])
    assert low["hr"] > high["hr"] > 0
    assert low["breaths"] == high["breaths"]
    assert low["oxygen"] == high["oxygen"]
    assert low["oxygen"] == pytest.approx(6.65, abs=0.03)
