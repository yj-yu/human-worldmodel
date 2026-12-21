"""The urine viewer recombines minute sources and both initial inventories."""

import shutil
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).parent


@pytest.mark.skipif(shutil.which("node") is None, reason="Node required")
def test_simulated_sample_composition_and_exact_one_minute_mixing():
    subprocess.run(["node", str(HERE / "world_specimen.cjs")], check=True, timeout=40)
