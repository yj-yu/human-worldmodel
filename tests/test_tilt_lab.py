"""Parity between the aggregate Python model and the local 3D lab."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import tilt_response_assets as assets
from tools.evidence import tilt_response_model as model


def test_assets_match_analysis():
    assert assets.render() == assets.TARGET.read_text()


@pytest.mark.skipif(shutil.which("node") is None, reason="Requires Node")
def test_replay_matches_python_and_landmarks_stay_attached():
    js = Path(__file__).with_name("tilt_model.cjs")
    output = json.loads(subprocess.check_output(["node", str(js)], timeout=30))
    fit = assets.read("tilt_response_fit")
    for name in ["up", "down"]:
        row = output[name]
        params = {k: np.array(v) for k, v in fit[name].items()}
        before = model.predict(params, [row["base"]])[0]
        np.testing.assert_allclose(row["before"][1:], before, rtol=1e-10)
        after = before[:, :-1].copy()
        after[6:, :2] = row["update"] + (params["mean"][6:, :2] - params["mean"][5, :2])
        expected = model.flow(after)
        np.testing.assert_allclose(row["after"][1:], expected, rtol=1e-10)
        np.testing.assert_allclose(
            np.array(row["summary"][10:17], float), expected[-1], atol=1e-7
        )
