"""Cross-check the meal-stepper in the offline Studio bundle."""

import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import meal_flow_assets


def test_group_results_and_curve_weights_are_current():
    assert (
        meal_flow_assets.TARGET.read_text(encoding="utf-8") == meal_flow_assets.render()
    )


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_post_meal_atlas_schedules_harmonics_and_boundaries():
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_meal_flow.cjs"))],
        check=True,
        timeout=80,
    )


@pytest.mark.skipif(not shutil.which("node"), reason="Node required")
def test_post_meal_outlet_solution_against_prescribed_sinks():
    pytest.importorskip("numpy")
    from tools.evidence import meal_flow_link

    result = meal_flow_link.check(meal_flow_link.replay(quick=True))
    assert result["cases"] == 64
    assert result["maxAbsoluteError"]["ratio"] < 1e-8
    assert result["maxAbsoluteError"]["flow"] < 1e-5
