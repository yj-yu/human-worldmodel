"""Times are in minutes in the reference quadrature, seconds in the browser."""

from pathlib import Path
import shutil
import subprocess

import numpy as np
import pytest

from tools.evidence.meal_continuous import integrate


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is required for the browser clock")
def test_browser_profile_inventory_and_fractional_cuts():
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_elapsed.cjs"))], check=True, timeout=60)


@pytest.mark.parametrize("extra", [0, 75, 375])
def test_irregular_boundaries_preserve_every_integral(extra):
    pool, flux, label, urine, n = 8600, 143 + extra, 17, 2.3, 45
    k = flux / pool
    intervals = [[1, pool, dt, flux, label, flux, urine] for _ in range(n) for dt in (0.124, 0.67, 0.206)]
    simple = [[1, pool, n, flux, label, flux, urine]]
    for age in (0.0, 0.051, 2, 11.433, 15, 41, 44.999, 45, 60):
        passed = np.maximum(0.0, np.arange(n + 1) - age)
        expected = (urine * label / flux) * np.exp(-k * age) * (passed + np.expm1(-k * passed) / k)
        for raw in (intervals, simple):
            np.testing.assert_allclose(integrate(raw, age, 16), np.diff(expected), rtol=1e-10, atol=2e-11)


def test_fill_pause_and_drain_with_prior_withdrawal():
    # Label enters uniformly over [0, 1]. Renal loss is uniform on
    # [2, 3] with 1/4 retained from the first 0.4 min and all thereafter.
    steps = [
        (0, 600, 1, 200, 200, 0, 0),
        (0, 600, 1, 0, 0, 0, 0),
        (0.25, 576, 0.4, 0, 0, 60, 15),
        (1, 540, 0.6, 0, 0, 60, 15),
    ]
    for lag in (0, 1, 1.3, 1.4, 1.8, 2, 2.3, 2.4, 2.85, 3, 4):
        # Antiderivative of clamp(t - lag, 0, 1).
        def cumulative(t):
            return 0.5 * (max(t - lag, 0) ** 2 - max(t - lag - 1, 0) ** 2)

        expected = 5 * ((cumulative(2.4) - cumulative(2)) / 4 + cumulative(3) - cumulative(2.4))
        np.testing.assert_allclose(integrate(steps, lag, 16), [0, 0, expected], atol=1e-10)
    for age in (-1, float("nan"), float("inf")):
        with pytest.raises(ValueError):
            integrate(steps, age, 1)
    with pytest.raises(ValueError):
        integrate(steps[:-1], 0, 8)
    with pytest.raises(ValueError):
        integrate(steps, 0, 0)
