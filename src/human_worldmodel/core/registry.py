"""Full-body anatomical & physiological system registry for the 10-year roadmap."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

from human_worldmodel.core.state import FidelityLevel


@dataclass(frozen=True)
class BodySystemSpec:
    """Configuration and maturity state of one major human body system."""

    id: str
    name_ko: str
    name_en: str
    subsystems: tuple[str, ...]
    current_fidelity: FidelityLevel
    target_fidelity_y1: FidelityLevel
    target_fidelity_y4: FidelityLevel
    target_fidelity_y10: FidelityLevel
    primary_modalities: tuple[str, ...]
    engines: tuple[str, ...]


class BodySystemRegistry:
    """Tracks full-body coverage progress across all 10 major human systems."""

    def __init__(self, metadata: dict[str, Any], systems: list[BodySystemSpec]) -> None:
        self.metadata = metadata
        self._systems = {s.id: s for s in systems}

    @classmethod
    def from_yaml(cls, path: Path) -> BodySystemRegistry:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        systems: list[BodySystemSpec] = []
        for entry in raw.get("body_systems", []):
            systems.append(
                BodySystemSpec(
                    id=entry["id"],
                    name_ko=entry["name_ko"],
                    name_en=entry["name_en"],
                    subsystems=tuple(entry.get("subsystems", [])),
                    current_fidelity=FidelityLevel(entry["current_fidelity"]),
                    target_fidelity_y1=FidelityLevel(entry["target_fidelity_y1"]),
                    target_fidelity_y4=FidelityLevel(entry["target_fidelity_y4"]),
                    target_fidelity_y10=FidelityLevel(entry["target_fidelity_y10"]),
                    primary_modalities=tuple(entry.get("primary_modalities", [])),
                    engines=tuple(entry.get("engines", [])),
                )
            )
        return cls(metadata=raw.get("project", {}), systems=systems)

    @property
    def systems(self) -> list[BodySystemSpec]:
        return list(self._systems.values())

    def get(self, system_id: str) -> BodySystemSpec:
        return self._systems[system_id]

    def readiness_ratio(self, horizon: str = "y10") -> float:
        """Return current average fidelity divided by target fidelity for the chosen horizon."""
        if not self._systems:
            return 0.0
        attr = f"target_fidelity_{horizon}"
        total_current = sum(s.current_fidelity.rank for s in self._systems.values())
        total_target = sum(getattr(s, attr).rank for s in self._systems.values())
        if total_target == 0:
            return 1.0
        return round(total_current / total_target, 4)
