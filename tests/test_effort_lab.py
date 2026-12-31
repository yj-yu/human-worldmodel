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


def test_effort_recorders_follow_breath_and_body():
    run_js("scene", timeout=120)


def test_effort_plots_respect_forecast_and_scoring_horizons():
    run_js("plot")


def test_deadlines_and_single_window_edits_keep_original_forecasts():
    run_js("clock")


def test_immediate_and_delayed_signal_probabilities():
    run_js("onset")
