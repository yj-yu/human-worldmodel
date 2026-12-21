"""Check display provenance and the standalone training/forecast implementation."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from tools.evidence import humet_assets as source


def test_population_statistics_separate_from_validation():
    assert source.ASSET.read_text() == source.render()
    obj = source.stored()
    aggregate = json.loads(source.TABLE.read_bytes())
    assert set(obj["population"]) == {"xx", "xy", "onset"}
    assert "fits" not in source.render() and "s_01_t_" not in source.render()
    assert obj["population"]["xx"][0][0] == obj["participants"] * obj["pairs"] == 300
    assert obj["validation"]["mae"] == aggregate["held_person"]["level"]["mae"]
    assert obj["validation"]["directions"] == aggregate["exploratory_direction"]
    for name in ("A", "B"):
        assert (
            obj["validation"]["observed"][name]
            == aggregate["held_person"]["episodes"][name]["observed"]
        )
        assert (
            obj["validation"]["transfer"][name]
            == aggregate["held_sequence"][name]["mae"]
        )
        assert (
            obj["population"]["onset"][name]
            == aggregate["all_person_demo_only"]["initial"][name]
        )


def test_fit_in_browser_and_enumerate_every_schedule():
    if not shutil.which("node"):
        pytest.skip("Node required")
    subprocess.run(
        ["node", str(Path(__file__).with_name("world_humet.cjs"))],
        check=True,
        timeout=40,
    )
