"""The branch geometry and ray checks run without a network or WebGL."""

import json
from pathlib import Path
import shutil
import subprocess

import pytest

TESTS = Path(__file__).parent
ROOT = TESTS.parent


def test_airway_interior_keeps_the_camera_in_the_closed_atlas_derivative():
    report = json.loads((ROOT / "tools/atlas/airway_joint.json").read_text())
    for key in ("base", "batch"):
        mesh = report[key]
        assert mesh["degenerate"] == mesh["crossings"] == 0
        assert mesh["interior"] == 20100
        assert 0.55 < mesh["minClearanceMM"] < 1
        assert mesh["vertices"] * 2 == mesh["triangles"] + 4
        assert 0 < mesh["bridgeMM3"] < 100
    if not (node := shutil.which("node")):
        pytest.skip("Install Node for the interior camera geometry checks")
    result = subprocess.check_output([node, TESTS / "airway_interior.cjs"], timeout=100)
    assert b"91 paths and two walls verified" in result


def test_inside_controls_walk_every_fork_and_export_the_observed_wall():
    if not (node := shutil.which("node")):
        pytest.skip("Install Node for the route and export checks")
    output = subprocess.check_output([node, TESTS / "airway_navigation.cjs"], timeout=100)
    assert b"navigation and 61 model rows verified" in output


def test_daily_breath_balances_a_tag_at_every_fork_and_flow_reversal():
    if not (node := shutil.which("node")):
        pytest.skip("Install Node for analytical tag and reference parcel checks")
    result = subprocess.check_output([node, TESTS / "airway_tag.cjs"], timeout=120)
    assert b"Passive tag verified 91 paths 7035 states" in result
