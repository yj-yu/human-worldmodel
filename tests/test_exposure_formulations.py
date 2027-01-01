"""Checks on clinical study aggregates, with no FDA download required."""

from dataclasses import replace

import numpy as np
import pytest

from tools.evidence import exposure_formulation_inputs as f


def test_each_raster_uses_its_own_clock_and_calibration():
    assert len(f.ARMS) == 7
    for arm in f.ARMS.values():
        arm.check_clock()
        assert arm.read()[24] > 0
        assert arm.read() == arm.read((0, 0, 0, 0))
        with pytest.raises(ValueError, match="registered time"):
            replace(arm, x=tuple(x + 3 for x in arm.x)).check_clock()
        with pytest.raises(ValueError, match="displacement"):
            arm.read((1, 2, 3, 6))
    assert 4 not in f.ARMS["three10R"].read()
    assert f.ARMS["xr10"].read()[2] == pytest.approx(452 / 2.315 * 0.45091)
    assert f.ARMS["xr25"].mg == 25
    assert f.ARMS["three10T"].mg == 10
    red = f.ARMS["lina"]
    assert red.read()[2] == pytest.approx((1041 - 883) / 0.349 * 0.45091)
    shifted = red.read((1, -2, 2, 1))
    assert shifted[3] == red.read()[3]
    assert shifted[2] > red.read()[2]
    assert shifted[1] < red.read()[1]
    assert shifted[6] < red.read()[6]


def test_white_pixels_cannot_pass_registration():
    image = np.full((48, 48, 3), 255.0)
    for arm in f.ARMS.values():
        assert not f.visible(image, arm, 23, 24)
    image[20:29, 20:29] = [193, 73, 73]
    assert f.visible(image, f.ARMS["lina"], 24, 24)
    assert not f.visible(image, f.ARMS["xr10"], 24, 24)
