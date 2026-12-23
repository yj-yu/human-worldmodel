"""Check the wake rule with real apartment travel, clocks, meals and replay."""

import shutil
import subprocess
from pathlib import Path

import pytest


def test_overnight_replans_each_leg_and_keeps_the_wake_deadline():
    if not shutil.which("node"):
        pytest.skip("Node checks the apartment controller")
    subprocess.run(
        ["node", str(Path(__file__).with_name("home_overnight.cjs"))],
        check=True,
        timeout=90,
    )
