"""Tests for the 10-year full-body system registry."""

from pathlib import Path

from human_worldmodel.core.registry import BodySystemRegistry
from human_worldmodel.core.state import FidelityLevel


REPO_ROOT = Path(__file__).resolve().parents[1]


def test_body_systems_yaml_loads_all_ten_systems() -> None:
    registry = BodySystemRegistry.from_yaml(REPO_ROOT / "configs" / "body_systems_10yr.yaml")
    assert len(registry.systems) == 10
    assert registry.metadata["horizon_years"] == 10
    assert "SNUH" in registry.metadata["clinical_partner"]

    msk = registry.get("musculoskeletal")
    assert msk.current_fidelity == FidelityLevel.L0
    assert msk.target_fidelity_y10 == FidelityLevel.L5
    assert "OpenSim" in msk.engines

    assert 0.0 <= registry.readiness_ratio("y10") <= 1.0
