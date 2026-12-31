"""Sensor replay, day links and study geometry, without personal data."""

import shutil
import subprocess
from pathlib import Path

import pytest


def run_js(name: str, *flags: str, timeout: int = 60):
    if not shutil.which("node"):
        pytest.skip("Node is required for the offline study checks")
    subprocess.run(
        ["node", Path(__file__).with_name(f"world_effort_{name}.cjs"), *flags],
        check=True,
        timeout=timeout,
    )


def test_effort_protocol_and_clock():
    run_js("run")


def test_effort_motion_continuity_and_contact():
    run_js("motion", timeout=150)


def test_effort_native_counterparts_and_signal_channels():
    run_js("limb", timeout=120)
