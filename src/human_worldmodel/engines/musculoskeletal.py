"""Phase 1 Musculoskeletal Engine (OpenSim / MyoSuite adapter scaffold).

Provides a deterministic surrogate interface today for end-to-end coupling tests
and defines the exact calibration & boundary condition contract for plugging in
patient-specific OpenSim/MyoSuite models from SNUH MRI + MoCap.
"""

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
from human_worldmodel.engines.base import EngineStepResult, ScaleEngine


class MusculoskeletalEngine(ScaleEngine):
    """Computes mechanical loading, joint reaction proxy, fatigue, and exercise energy cost."""

    name = "musculoskeletal_opensim_adapter"
    scale = ScaleLevel.MUSCULOSKELETAL
    fidelity = FidelityLevel.L1
    nominal_dt_seconds = 86400.0  # Daily summary coupling step (Tier 2 -> Tier 3)

    def __init__(self, body_mass_kg: float = 70.0, muscle_capacity_index: float = 1.0) -> None:
        self.body_mass_kg = body_mass_kg
        self.muscle_capacity_index = muscle_capacity_index

    def calibrate(self, observations: dict[str, Any]) -> None:
        if "body_mass_kg" in observations:
            self.body_mass_kg = float(observations["body_mass_kg"])
        if "muscle_capacity_index" in observations:
            self.muscle_capacity_index = max(0.3, float(observations["muscle_capacity_index"]))
        if observations.get("has_3d_mri_mesh"):
            self.fidelity = FidelityLevel.L2
        if observations.get("has_mocap_calibration"):
            self.fidelity = FidelityLevel.L3

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        days = max(dt_seconds / 86400.0, 1e-6)

        prev_fatigue = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        prev_cum_load = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", 0.0)

        # Mechanical load proxy (Newton / bodyweight multiples) for downstream FEM boundary conditions
        peak_knee_jrf_bw = 1.2 + (2.4 * intervention.exercise_intensity) + (1.8 * intervention.resistance_load_bw)
        peak_lumbar_comp_n = (
            self.body_mass_kg
            * 9.81
            * (0.65 + 1.9 * intervention.resistance_load_bw + 0.9 * intervention.exercise_intensity)
        )

        # Energy expenditure from skeletal muscle work (kcal)
        met_equiv = 1.5 + 9.5 * intervention.exercise_intensity + 2.5 * intervention.resistance_load_bw
        exercise_kcal = met_equiv * self.body_mass_kg * (intervention.exercise_minutes / 60.0)

        # Fatigue dynamics: rises with mechanical workload, recovers with sleep & protein
        sleep_recovery_factor = min(1.2, max(0.4, intervention.sleep_hours / 7.5))
        protein_factor = min(1.15, max(0.7, intervention.protein_grams / (1.4 * self.body_mass_kg)))
        fatigue_gain = (
            (intervention.exercise_minutes / 60.0)
            * (0.28 * intervention.exercise_intensity + 0.22 * intervention.resistance_load_bw)
            / self.muscle_capacity_index
        )
        fatigue_decay = 0.35 * sleep_recovery_factor * protein_factor * days
        muscle_fatigue = min(1.0, max(0.0, prev_fatigue + fatigue_gain - fatigue_decay))

        cumulative_load = prev_cum_load + (peak_knee_jrf_bw * intervention.exercise_minutes)

        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_knee_jrf_bw",
            round(peak_knee_jrf_bw, 3),
            UncertaintyBounds(round(peak_knee_jrf_bw * 0.88, 3), round(peak_knee_jrf_bw * 1.12, 3)),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_lumbar_l4_l5_compression_n",
            round(peak_lumbar_comp_n, 1),
            UncertaintyBounds(round(peak_lumbar_comp_n * 0.85, 1), round(peak_lumbar_comp_n * 1.15, 1)),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "muscle_fatigue",
            round(muscle_fatigue, 4),
            UncertaintyBounds(round(max(0.0, muscle_fatigue - 0.08), 4), round(min(1.0, muscle_fatigue + 0.08), 4)),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "exercise_energy_kcal",
            round(exercise_kcal, 1),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "cumulative_joint_load_bw_min",
            round(cumulative_load, 2),
        )
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.TISSUE_FEM,
                name="joint_reaction_peak_loads",
                values={
                    "peak_knee_jrf_bw": peak_knee_jrf_bw,
                    "peak_lumbar_l4_l5_compression_n": peak_lumbar_comp_n,
                },
                units={"peak_knee_jrf_bw": "BW", "peak_lumbar_l4_l5_compression_n": "N"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="muscular_metabolic_demand",
                values={
                    "exercise_energy_kcal": exercise_kcal,
                    "muscle_fatigue": muscle_fatigue,
                },
                units={"exercise_energy_kcal": "kcal", "muscle_fatigue": "ratio"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
