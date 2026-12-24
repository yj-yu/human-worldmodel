"""Four-zone air, surface water, wet/dry transitions and independent integration."""

import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from tools.evidence import home_dew

pytestmark = pytest.mark.skipif(
    not shutil.which("node"), reason="Node runs the offline water solver"
)


def test_drying_condensation_mass_and_clock():
    result = subprocess.check_output(
        ["node", str(Path(__file__).with_name("home_moisture.cjs"))],
        timeout=30,
        text=True,
    )
    assert "max mass error" in result
    assert "window comparison and export passed" in result


def test_wiping_tracks_pane_motion_area_rewetting_and_a_separate_cloth_store():
    result = subprocess.check_output(
        ["node", str(Path(__file__).with_name("home_wipe.cjs"))],
        timeout=30,
        text=True,
    )
    assert "wet glass, cloth, replay and export passed" in result


def test_air_glass_and_exhaust_against_linear_reference():
    errors = home_dew.verify()
    assert np.all(errors[6] > 3.9 * errors[3])
    assert np.all(errors[3] > 8 * errors[1])
    assert np.all(errors[1] < [0.00062, 0.000043, 0.000069])
