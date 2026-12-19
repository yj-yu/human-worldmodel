"""Numerical verification of the local studio. This is not clinical validation."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess

import pytest

from human_worldmodel.biology.pkpd import PharmacokineticsEngine
from human_worldmodel.simulation.physiology_ode import (
    DallaManGlucoseInsulinODE,
    ExerciseBout,
    GlucoseInsulinParameters,
    MealEvent,
)

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node is required for browser model tests")
ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def node_json(code: str) -> dict:
    proc = subprocess.run(
        ["node", "-e", "require('./hwm_dynamics.js');const D=HWMStudio.Dynamics;" + code],
        check=True,
        cwd=ASSETS,
        capture_output=True,
        text=True,
        timeout=15,
    )
    return json.loads(proc.stdout)


@pytest.mark.parametrize("exercise", [False, True])
def test_reference_trace_matches_rk45(exercise: bool) -> None:
    meals = [MealEvent(480, 55, 0.60), MealEvent(750, 75, 0.68), MealEvent(1140, 70, 0.65)]
    bouts = [ExerciseBout(510, 25, 0.5), ExerciseBout(1100, 45, 0.65)] if exercise else []
    params = GlucoseInsulinParameters(basal_glucose_mg_dl=87.8, body_mass_kg=75.2)
    baseline = DallaManGlucoseInsulinODE().simulate_day(
        params=params, meals=meals, exercise=bouts, sample_interval_min=1.0
    )
    args = [
        {"glucose": params.basal_glucose_mg_dl, "mass": params.body_mass_kg},
        [{"kind": "meal", "at": m.time_min, "amount": m.carbs_g, "gi": m.glycemic_index} for m in meals],
        [{"at": b.start_min, "duration": b.duration_min, "intensity": b.intensity} for b in bouts],
        1440,
    ]
    result = node_json(
        f"const t=D.referenceTrace(...{json.dumps(args)});"
        "console.log(JSON.stringify({g:[...t.glucose],i:[...t.insulin]}))"
    )
    for series, expected in [("g", baseline.glucose_mg_dl), ("i", baseline.insulin_uu_ml)]:
        errors = [abs(x - y) for x, y in zip(result[series], expected, strict=True)]
        assert sum(errors) / len(errors) < 0.01
        assert max(errors) < (0.1 if exercise else 0.05)


def test_caffeine_matches_reference_clearance() -> None:
    reference = PharmacokineticsEngine().simulate_dose(
        "caffeine", dose_mg=85, dose_hour=1.0, body_mass_kg=63
    )
    result = node_json(
        "console.log(JSON.stringify({points:Array.from({length:25},(_,i)=>D.caffeine(60*i,85,63))}))"
    )
    assert result["points"] == pytest.approx([p.plasma_conc_mg_l for p in reference.trajectory], abs=0.00001)


def test_scenarios() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_dynamics.cjs"))], check=True, timeout=30)
