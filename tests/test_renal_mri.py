"""Safeguards for the in-browser renal MRI experiment."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import renal_mri_assets as assets


def test_renal_mri_asset_preserves_both_refits_and_omits_individual_curves():
    assert assets.render() == assets.TARGET.read_text()
    data = json.loads(assets.render().split("Object.freeze(")[1].split(");")[0])
    assert data["n"] == 10 and data["pairs"] == 19
    assert data["ms"] == list(range(50, 651, 10))
    assert data["order"] == ["right", "left"]
    assert round(data["cross"]["shrink"]["mae"], 2) == 42.30
    assert round(data["network"]["constrained"]["mae"], 2) == 105.41
    assert data["comparison"]["better"] == 8
    assert data["weight"] == assets.read("wave_fit")["weight"]
    assert data["inletPlan"] != data["velocityPlan"]
    assert set(data) == {
        "format",
        "credit",
        "order",
        "sources",
        "n",
        "pairs",
        "ms",
        "comparison",
        "weight",
        "shape",
        "level",
        "sourceMean",
        "targetMean",
        "cross",
        "network",
        "fixed",
        "fitted",
        "inletPlan",
        "velocityPlan",
    }


@pytest.mark.skipif(shutil.which("node") is None, reason="Requires Node")
def test_input_isolation_laterality_arterial_timing_and_motion():
    subprocess.run(
        ["node", str(Path(__file__).with_suffix(".cjs"))], check=True, timeout=45
    )
