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


def test_all_browser_trajectory_weights_match_python_without_individual_records():
    np = pytest.importorskip("numpy")
    if not shutil.which("node"):
        pytest.skip("Node required")
    from tools.evidence import humet_trajectory as r

    db = source.stored()
    moments = db["trajectory"]["moments"]
    assert set(moments) == {"xx", "xy", "yy"}
    assert (
        db["trajectory"]["validation"]["paired"]["mae"]["hourly"]
        == db["validation"]["mae"]["memory"]
    )
    hourly = db["population"]
    pop = r.Episodes(
        r.m.Sums(np.array(hourly["xx"]), np.array(hourly["xy"])),
        np.repeat(np.array(moments["xx"]), 2, axis=0),
        np.array(moments["xy"]),
        np.array(moments["yy"]),
    )
    assert pop.xx[:, 0, 0].tolist() == [90, 90, 60, 60]
    script = """
    for(const suffix of ["humet_data","humet_fit","humet"]){
      require("./hwm_"+suffix+".js");
    }
    const r=globalThis.HWMStudio.Humet;
    const results=[];
    for(const memory of [true,false])for(const penalty of r.penalties){
       results.push(r.train(memory,penalty,"trajectory"));
    }
    process.stdout.write(JSON.stringify(results));
    """
    run = subprocess.run(
        ["node", "-e", script],
        cwd=source.ASSET.parent,
        capture_output=True,
        check=True,
        timeout=15,
    )
    results = json.loads(run.stdout)
    assert len(results) == 8
    for actual in results:
        expected = r.fit(pop.problem(actual["memory"], actual["penalty"]))
        assert expected.converged
        np.testing.assert_allclose(
            actual["weights"], expected.weights, rtol=0, atol=2e-6
        )
        assert actual["training"]["losses"][-1] == pytest.approx(expected.end, abs=1e-6)
