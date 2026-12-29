"""The offline implementation must reproduce the frozen comparisons."""

from pathlib import Path
import shutil
import subprocess

import pytest

from tools.evidence import occipital_browser as inputs


def test_only_readings_and_coefficients_ship_to_the_browser():
    assert inputs.render() == inputs.DEST.read_text(encoding="utf8")
    body = inputs.data()
    assert all(set(p) == {"minutes", "gain"} for k in body["fit"].values() for p in k.values())
    assert 60 not in body["groups"]["t2d"]["times"]
    assert 70 not in body["groups"]["t2d"]["times"]
    assert all(len(body["groups"][v]["observed"]) == 13 for v in ("week0", "week12"))


def test_browser_curve_and_all_error_summaries():
    node = shutil.which("node")
    if not node:
        pytest.skip("Install Node for browser transfer checks")
    subprocess.run([node, str(Path(__file__).with_name("world_occipital.cjs"))], check=True, timeout=30)
