"""AI Model Evolution Registry for hot-swapping foundation models over a 10-year horizon."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml


@dataclass(frozen=True)
class AIEvolutionSlot:
    """One swappable AI capability slot governed by personal VVUQ benchmarks."""

    slot_id: str
    capability: str
    active_model: str
    plugin_id: str
    benchmark_metric: str
    target_threshold: float
    future_candidates: tuple[str, ...]


class ModelEvolutionRegistry:
    """Manages versioned AI model slots so new foundation models can replace older baselines cleanly."""

    def __init__(self, policy: dict[str, Any], slots: list[AIEvolutionSlot]) -> None:
        self.policy = policy
        self._slots = {s.slot_id: s for s in slots}

    @classmethod
    def from_yaml(cls, path: Path) -> ModelEvolutionRegistry:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
        slots = [
            AIEvolutionSlot(
                slot_id=entry["slot_id"],
                capability=entry["capability"],
                active_model=entry["active_model"],
                plugin_id=entry["plugin_id"],
                benchmark_metric=entry["benchmark_metric"],
                target_threshold=float(entry["target_threshold"]),
                future_candidates=tuple(entry.get("future_candidates", [])),
            )
            for entry in raw.get("slots", [])
        ]
        return cls(policy=raw.get("evolution_policy", {}), slots=slots)

    @property
    def slots(self) -> list[AIEvolutionSlot]:
        return list(self._slots.values())

    def get(self, slot_id: str) -> AIEvolutionSlot:
        return self._slots[slot_id]
