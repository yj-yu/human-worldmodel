"""Locked exercise and meal baselines run independently of the live world."""

from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace

import pytest

from tools.evidence import cycle_breath_model as cycle
from tools.evidence import cycle_breath_score as evaluate
from tools.evidence import frozen_meals as frozen
from tools.evidence import fruit_model as fruit
from tools.evidence import meal_ride_model as ride
from tools.evidence import meal_ride_world as replay
from tools.evidence import meal_sensor_model as sensor


def test_original_world_and_drivers_still_have_the_recorded_bytes():
    assert frozen.DYNAMICS == evaluate.PROGRAM == replay.DYNAMICS
    assert frozen.DYNAMICS.parent == frozen.HERE / "frozen"
    assert (
        sha256(frozen.DYNAMICS.read_bytes()).hexdigest()
        == cycle.DYNAMICS
        == ride.SHA
        == fruit.FILES["dynamics"]
    )
    for driver, expected in frozen.DRIVERS.items():
        assert sha256((frozen.HERE / driver).read_bytes()).hexdigest() == expected


@pytest.mark.parametrize("driver", list(frozen.DRIVERS))
def test_frozen_dependencies_are_staged_before_node_and_removed_after(
    monkeypatch, driver
):
    files = sensor.FILES if driver == "meal_sensor_sim.cjs" else fruit.FILES
    temporary = []

    def check(command, *, input, **kwargs):
        runner = Path(command[1])
        scratch = runner.parents[2]
        temporary.append(scratch)
        assert command[0] == "node" and kwargs["check"]
        assert runner.read_bytes() == (frozen.HERE / driver).read_bytes()
        assert runner.parent != frozen.HERE
        for name, expected in files.items():
            artifact = scratch / frozen.RELATIVE / f"hwm_{name}.js"
            assert sha256(artifact.read_bytes()).hexdigest() == expected
        assert input == "[]"
        return SimpleNamespace(stdout="[]")

    monkeypatch.setattr(frozen.subprocess, "run", check)
    assert frozen.simulate(driver, files, "test", []) == []
    assert len(temporary) == 1 and not temporary[0].exists()


def test_frozen_meal_reader_rejects_changed_modules_before_running(
    monkeypatch, tmp_path
):
    changed = tmp_path / "clock.js"
    changed.write_text("changed")
    monkeypatch.setattr(frozen, "DYNAMICS", changed)
    monkeypatch.setattr(
        frozen.subprocess,
        "run",
        lambda *a, **kw: pytest.fail("executed a modified solver"),
    )
    with pytest.raises(ValueError, match="clock.js"):
        fruit.reference()
    with pytest.raises(ValueError, match="clock.js"):
        sensor.simulator([])
    with pytest.raises(ValueError, match="Unknown frozen simulation"):
        frozen.simulate("other.cjs", fruit.FILES, "test", [])
