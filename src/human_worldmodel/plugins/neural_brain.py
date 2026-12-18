"""Neural Network (TVB Macro-Brain) & Peripheral Motor-Unit (sEMG) Plugin."""

from __future__ import annotations

from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class NeuralBrainPlugin(BioPlugin):
    """Simulates macro brain connectivity efficiency, CNS fatigue, and neuromuscular drive."""

    metadata = BioPluginMetadata(
        plugin_id="bio.neural_brain",
        name="Macro Brain Network (TVB) & Neuromuscular Drive (sEMG)",
        version="0.2.0",
        body_system_ids=("nervous",),
        scale=ScaleLevel.NEURAL,
        execution_order=30,
        supported_modalities=("mri", "dti", "fmri", "eeg", "semg", "wearable"),
        native_python_packages=("tvb", "mne", "brian2"),
        native_cli_tools=(),
        description=(
            "Models macro-scale structural/functional brain connectome efficiency (The Virtual Brain), "
            "sleep-driven CNS restoration, and peripheral motor-unit neural drive (sEMG)."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "connectome_efficiency_index": 1.0,
            "baseline_sleep_efficiency": 0.88,
            "semg_bilateral_symmetry": 0.96,
            "cns_resilience_factor": 1.0,
        }
        self._param_stds = {
            "connectome_efficiency_index": 0.15,
            "baseline_sleep_efficiency": 0.08,
            "semg_bilateral_symmetry": 0.06,
            "cns_resilience_factor": 0.15,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        for obs in observations:
            if obs.metric == "sleep_efficiency":
                updated[obs.metric] = self._update_param("baseline_sleep_efficiency", obs.value, obs.measurement_std or 0.04, min_val=0.5, max_val=1.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif obs.metric == "semg_bilateral_symmetry":
                updated[obs.metric] = self._update_param("semg_bilateral_symmetry", obs.value, obs.measurement_std or 0.02, min_val=0.5, max_val=1.0)
                self._evidence_modalities.add("semg")
                self._upgrade_fidelity(FidelityLevel.L3)
            elif obs.metric == "connectome_efficiency_index":
                updated[obs.metric] = self._update_param("connectome_efficiency_index", obs.value, obs.measurement_std or 0.04, min_val=0.5, max_val=1.5)
                self._evidence_modalities.add("dti")
                self._upgrade_fidelity(FidelityLevel.L3)
        if "dti" in self._evidence_modalities and "semg" in self._evidence_modalities:
            self._upgrade_fidelity(FidelityLevel.L4)
        return {"updated_parameters": updated, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        prev_cns_fatigue = state.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.2)

        effective_sleep = intervention.sleep_hours * self._params["baseline_sleep_efficiency"]
        sleep_recovery = max(0.05, (effective_sleep / 6.6) * 0.35 * self._params["cns_resilience_factor"])
        cns_load = 0.25 * intervention.stress_index + 0.18 * intervention.exercise_intensity * (intervention.exercise_minutes / 60.0)
        cns_fatigue = min(1.0, max(0.0, prev_cns_fatigue + cns_load - sleep_recovery))

        neural_drive_eff = max(0.55, min(1.15, self._params["connectome_efficiency_index"] * (1.0 - 0.30 * cns_fatigue)))
        autonomic_balance = max(0.0, min(1.0, 0.85 - 0.55 * cns_fatigue - 0.25 * intervention.stress_index))

        next_state.set_metric(
            ScaleLevel.NEURAL,
            "cns_fatigue_index",
            round(cns_fatigue, 4),
            UncertaintyBounds(round(max(0.0, cns_fatigue - 0.08), 4), round(min(1.0, cns_fatigue + 0.08), 4)),
        )
        next_state.set_metric(ScaleLevel.NEURAL, "neural_drive_efficiency", round(neural_drive_eff, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "autonomic_tone_balance", round(autonomic_balance, 4))
        next_state.set_metric(ScaleLevel.NEURAL, "semg_bilateral_symmetry", round(self._params["semg_bilateral_symmetry"], 3))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="neural_motor_drive",
                values={
                    "neural_drive_efficiency": neural_drive_eff,
                    "semg_bilateral_symmetry": self._params["semg_bilateral_symmetry"],
                },
                units={"neural_drive_efficiency": "ratio", "semg_bilateral_symmetry": "ratio"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="autonomic_central_tone",
                values={"autonomic_tone_balance": autonomic_balance, "cns_fatigue_index": cns_fatigue},
                units={"autonomic_tone_balance": "0-1", "cns_fatigue_index": "0-1"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
