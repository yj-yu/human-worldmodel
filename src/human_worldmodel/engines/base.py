"""Abstract ScaleEngine contract implemented by every domain simulator."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    WorldState,
)


@dataclass(frozen=True)
class EngineStepResult:
    """Output of a single simulation step from a ScaleEngine."""

    state: WorldState
    emitted_boundaries: tuple[BoundaryCondition, ...] = field(default_factory=tuple)


class ScaleEngine(ABC):
    """Standard plug-in interface for OpenSim, FEBio, Pulse, TVB, and Virtual Cell adapters."""

    name: str
    scale: ScaleLevel
    fidelity: FidelityLevel
    nominal_dt_seconds: float

    @abstractmethod
    def calibrate(self, observations: dict[str, Any]) -> None:
        """Update subject-specific parameters from clinical, imaging, or sensor observations."""

    @abstractmethod
    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        """Advance state s_t -> s_{t+1} for this scale and emit cross-scale boundary conditions."""
