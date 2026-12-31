"""Synthetic checks for constrained inlet timing and SI-unit replay."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import renal_inlet as fit
from tools.evidence import renal_inlet_verify as replay
from tools.evidence.renal_wave import Data


def test_same_person_cannot_select_either_renal_waveform():
    # Three synthetic people, one with no left curve. Identical candidates
    # exercise the choice rule and leave-one-volunteer-out access.
    side = np.array([0, 1, 0, 0, 1])
    person = np.array([0, 0, 1, 2, 2])
    time = np.arange(5)
    y = np.array([1, 2, 8, 6, 5], float)[:, None] + time
    data = Data(time, person, side, y * 5, y.copy(), np.ones_like(y))
    curves = np.array([[[v] * 5, [v + 1] * 5] for v in range(10)], float)
    params = np.ones((len(curves), 7))
    grid = fit.Grid(params, curves, {"example": np.arange(len(curves))})
    before, _, _ = fit.fit(data, grid)
    err = fit.losses(data, grid)
    np.testing.assert_allclose(err[1], ((curves[:, 0] - y[2]) ** 2).mean(axis=1))
    data.y[:2] += 100
    data.x[:] += 1000
    after, _, _ = fit.fit(data, grid)
    np.testing.assert_allclose(before["example"][:2], after["example"][:2])
    assert (before["example"][2:] != after["example"][2:]).any()
    assert fit.choose(np.array([[1, 2, 1]]), np.arange(3)) == 0


def test_saved_curves_satisfy_the_independent_circuit():
    report = json.loads(fit.RESULT.read_bytes())
    assert report["plan"] == fit.PLAN
    assert report["main"]["pairs"] == 19
    assert report["main"]["grid"]["constrained"]["choices"] == 6075
    assert report["main"]["grid"]["diagnostic"]["usesExtra"] == 10
    assert (
        report["main"]["models"]["constrained"]["mae"]
        > report["main"]["models"]["mean"]["mae"]
    )
    assert (
        report["main"]["models"]["shrink"]["mae"]
        < report["main"]["models"]["mean"]["mae"]
    )
    replay.verify_fixed({**report["fixed"], **report["pooled"]})


@pytest.mark.skipif(shutil.which("node") is None, reason="Requires Node")
def test_normalized_inlet_keeps_default_beat_and_preserves_volume():
    subprocess.run(
        ["node", str(Path(__file__).with_suffix(".cjs"))], check=True, timeout=45
    )
