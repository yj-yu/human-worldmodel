"""Schedule experiments read the public aggregates and the frozen model."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import dose_assets as a


def test_only_public_aggregates_attached_to_the_model():
    data = a.stored()
    assert a.ASSET.read_text() == a.render()
    table = json.loads(a.TABLE.read_bytes())["sites"]
    s = data["training"]
    assert sum(v["bins"] for v in s["bands"]) == s["rows"]["bins"] == 3582
    assert s["limits"]["carb"]["over"] == {"people": 25, "bins": 55}
    assert s["both"] == {"bins": 1, "people": 1}
    for name, groups in data["groups"].items():
        for key, row in groups.items():
            original = table[name]["evaluation"][key]
            assert row["people"] == original["people"]
            assert row["bins"] == original["bins"]
            if row["people"] < 10:
                assert set(row) == {"people", "bins"}
            else:
                assert set(row) == {"people", "bins", "mae", "change"}
                for k in a.STAGES:
                    assert row["mae"][k] == original["mae"][k]
                for k in a.CONTRASTS:
                    assert (
                        row["change"][k]["mean"]
                        == original["contrasts"][k]["error"]["mean"]
                    )


def test_synthetic_meal_sweep_and_frozen_forecast_agree():
    if not shutil.which("node"):
        pytest.skip("Node required")
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_dose.cjs"))],
        check=True,
        timeout=40,
    )
