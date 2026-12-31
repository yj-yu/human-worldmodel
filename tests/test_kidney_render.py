"""The published curve geometry is separate from hydraulic lengths and volumes."""

import json
from pathlib import Path
import shutil
import subprocess

import pytest


def test_arterial_scene_has_closed_surfaces_and_repeatable_pixel_selection():
    if not (node := shutil.which("node")):
        pytest.skip("Install Node for the vascular rendering checks")
    path = Path(__file__).with_name("kidney_render.cjs")
    report = json.loads(subprocess.check_output([node, path], timeout=100))
    assert report["paths"] == 59_520
    assert report["triangles"] == 37_184
    assert 0 < report["section"] < report["hits"]


def test_commands_preserve_existing_body_actions_and_use_published_stress_values():
    if not (node := shutil.which("node")):
        pytest.skip("Install Node for the public command checks")
    path = Path(__file__).with_name("kidney_controls.cjs")
    result = subprocess.check_output([node, path], timeout=100)
    assert b"study values verified" in result
