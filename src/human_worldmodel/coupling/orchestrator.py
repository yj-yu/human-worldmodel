"""Multi-rate co-simulation orchestrator routing boundary conditions across ScaleEngines."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from human_worldmodel.core.state import BoundaryCondition, Intervention, WorldState
from human_worldmodel.engines.base import ScaleEngine


@dataclass(frozen=True)
class SimulationStepRecord:
    """Recorded transition (s_t, a_t) -> s_{t+1} with exchanged cross-scale boundaries."""

    step_index: int
    intervention: Intervention
    state: WorldState
    boundaries_exchanged: tuple[BoundaryCondition, ...]


class MultiscaleOrchestrator:
    """Executes registered ScaleEngines in sequence and passes boundary conditions across scales."""

    def __init__(self, engines: list[ScaleEngine]) -> None:
        if not engines:
            raise ValueError("At least one ScaleEngine must be registered.")
        self.engines = engines

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        *,
        dt_seconds: float = 86400.0,
    ) -> tuple[WorldState, tuple[BoundaryCondition, ...]]:
        current = state.clone()
        current.timestamp = current.timestamp + timedelta(seconds=dt_seconds)
        current.provenance = []

        boundary_bus: list[BoundaryCondition] = []
        for engine in self.engines:
            relevant_inputs = [
                bc for bc in boundary_bus if bc.target_scale == engine.scale
            ]
            result = engine.step(
                state=current,
                intervention=intervention,
                incoming_boundaries=relevant_inputs,
                dt_seconds=dt_seconds,
            )
            current = result.state
            boundary_bus.extend(result.emitted_boundaries)

        return current, tuple(boundary_bus)

    def run_trajectory(
        self,
        initial_state: WorldState,
        interventions: list[Intervention],
        *,
        dt_seconds: float = 86400.0,
    ) -> list[SimulationStepRecord]:
        trajectory: list[SimulationStepRecord] = []
        state = initial_state.clone()
        for idx, intervention in enumerate(interventions, start=1):
            state, boundaries = self.step(state, intervention, dt_seconds=dt_seconds)
            trajectory.append(
                SimulationStepRecord(
                    step_index=idx,
                    intervention=intervention,
                    state=state,
                    boundaries_exchanged=boundaries,
                )
            )
        return trajectory

    def compare_scenarios(
        self,
        initial_state: WorldState,
        scenarios: dict[str, list[Intervention]],
        *,
        dt_seconds: float = 86400.0,
    ) -> dict[str, list[SimulationStepRecord]]:
        """Run counterfactual What-If scenarios from the exact same initial WorldState."""
        return {
            name: self.run_trajectory(initial_state, plan, dt_seconds=dt_seconds)
            for name, plan in scenarios.items()
        }
