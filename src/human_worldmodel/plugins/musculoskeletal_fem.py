"""Musculoskeletal Biomechanics (OpenSim/MyoSuite) & Continuum Tissue FEM (FEBio) Plugins."""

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


class MusculoskeletalBiomechanicsPlugin(BioPlugin):
    """Full-body musculoskeletal inverse dynamics & muscle fatigue plugin (OpenSim / MyoSuite)."""

    metadata = BioPluginMetadata(
        plugin_id="bio.musculoskeletal",
        name="Musculoskeletal Biomechanics (OpenSim / MyoSuite / OpenCap)",
        version="0.2.0",
        body_system_ids=("musculoskeletal",),
        scale=ScaleLevel.MUSCULOSKELETAL,
        execution_order=40,
        supported_modalities=("mri", "dexa", "mocap", "semg", "wearable"),
        native_python_packages=("opensim", "myosuite", "mujoco"),
        native_cli_tools=("opensim-cmd",),
        description=(
            "Computes joint reaction forces (knee, lumbar L4-L5), skeletal muscle fatigue, and "
            "muscular metabolic energy demand, coupled to Anatomical, Neural, Cellular, and FEM layers."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "body_mass_kg": 72.0,
            "muscle_capacity_index": 1.0,
            "gait_efficiency": 1.0,
        }
        self._param_stds = {
            "body_mass_kg": 3.0,
            "muscle_capacity_index": 0.15,
            "gait_efficiency": 0.10,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        for obs in observations:
            if obs.metric == "body_mass_kg":
                updated[obs.metric] = self._update_param("body_mass_kg", obs.value, obs.measurement_std or 0.4, min_val=30.0, max_val=200.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif obs.metric == "muscle_capacity_index":
                updated[obs.metric] = self._update_param("muscle_capacity_index", obs.value, obs.measurement_std or 0.05, min_val=0.4, max_val=2.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)
            elif obs.metric == "gait_efficiency":
                updated[obs.metric] = self._update_param("gait_efficiency", obs.value, obs.measurement_std or 0.04, min_val=0.6, max_val=1.4)
                self._evidence_modalities.add("mocap")
                self._upgrade_fidelity(FidelityLevel.L3)
        return {"updated_parameters": updated, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        days = max(dt_seconds / 86400.0, 1e-6)

        mass = self._params["body_mass_kg"]
        muscle_cap = self._params["muscle_capacity_index"]
        neural_drive = 1.0
        mps_mod = 1.0
        asymmetry = 1.0

        for bc in incoming_boundaries:
            if bc.name == "anatomical_geometry_priors":
                mass = bc.values.get("body_mass_kg", mass)
                muscle_cap = 0.5 * muscle_cap + 0.5 * bc.values.get("muscle_capacity_index", muscle_cap)
            elif bc.name == "neural_motor_drive":
                neural_drive = bc.values.get("neural_drive_efficiency", 1.0)
                asymmetry = bc.values.get("semg_bilateral_symmetry", 1.0)
            elif bc.name == "cellular_anabolic_modifiers":
                mps_mod = bc.values.get("mps_rate_modifier", 1.0)

        prev_fatigue = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        prev_cum_load = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", 0.0)

        # Asymmetry increases unilateral peak joint stress
        asymmetry_load_factor = 1.0 + max(0.0, 1.0 - asymmetry) * 1.4
        peak_knee_jrf_bw = (1.2 + 2.4 * intervention.exercise_intensity + 1.8 * intervention.resistance_load_bw) * asymmetry_load_factor
        peak_lumbar_comp_n = mass * 9.81 * (0.65 + 1.9 * intervention.resistance_load_bw + 0.9 * intervention.exercise_intensity)

        met_equiv = (1.5 + 9.5 * intervention.exercise_intensity + 2.5 * intervention.resistance_load_bw) / self._params["gait_efficiency"]
        exercise_kcal = met_equiv * mass * (intervention.exercise_minutes / 60.0)

        sleep_rec = min(1.2, max(0.4, intervention.sleep_hours / 7.5))
        protein_rec = min(1.2, max(0.7, intervention.protein_grams / (1.4 * mass)))
        fatigue_gain = (
            (intervention.exercise_minutes / 60.0)
            * (0.28 * intervention.exercise_intensity + 0.22 * intervention.resistance_load_bw)
            / max(0.3, muscle_cap * neural_drive)
        )
        fatigue_decay = 0.35 * sleep_rec * protein_rec * mps_mod * days
        muscle_fatigue = min(1.0, max(0.0, prev_fatigue + fatigue_gain - fatigue_decay))
        cumulative_load = prev_cum_load + peak_knee_jrf_bw * intervention.exercise_minutes

        rel_unc = 0.06 if self.fidelity.rank >= 3 else 0.12
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_knee_jrf_bw",
            round(peak_knee_jrf_bw, 3),
            UncertaintyBounds(round(peak_knee_jrf_bw * (1 - rel_unc), 3), round(peak_knee_jrf_bw * (1 + rel_unc), 3)),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_lumbar_l4_l5_compression_n",
            round(peak_lumbar_comp_n, 1),
            UncertaintyBounds(round(peak_lumbar_comp_n * (1 - rel_unc), 1), round(peak_lumbar_comp_n * (1 + rel_unc), 1)),
        )
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", round(muscle_fatigue, 4))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", round(exercise_kcal, 1))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", round(cumulative_load, 2))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.TISSUE_FEM,
                name="joint_reaction_peak_loads",
                values={
                    "peak_knee_jrf_bw": peak_knee_jrf_bw,
                    "peak_lumbar_l4_l5_compression_n": peak_lumbar_comp_n,
                    "exercise_minutes": intervention.exercise_minutes,
                },
                units={"peak_knee_jrf_bw": "BW", "peak_lumbar_l4_l5_compression_n": "N", "exercise_minutes": "min"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="muscular_metabolic_demand",
                values={
                    "exercise_energy_kcal": exercise_kcal,
                    "muscle_fatigue": muscle_fatigue,
                    "exercise_intensity": intervention.exercise_intensity,
                },
                units={"exercise_energy_kcal": "kcal", "muscle_fatigue": "ratio", "exercise_intensity": "0-1"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)


class TissueFEMPlugin(BioPlugin):
    """Continuum tissue stress-strain & remodeling plugin (FEBio finite-element bridge)."""

    metadata = BioPluginMetadata(
        plugin_id="bio.tissue_fem",
        name="Continuum Tissue Mechanics & Remodeling (FEBio FEM)",
        version="0.2.0",
        body_system_ids=("musculoskeletal",),
        scale=ScaleLevel.TISSUE_FEM,
        execution_order=50,
        supported_modalities=("mri", "dexa"),
        native_python_packages=("febio",),
        native_cli_tools=("febio4", "febio3"),
        description=(
            "Consumes musculoskeletal joint loads and MRI/DEXA geometry to compute L4-L5 disc "
            "von Mises stress, knee articular cartilage strain, and bone remodeling stimulus."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "disc_area_mm2": 1450.0,
            "cartilage_modulus_mpa": 12.0,
            "bone_density_t_score": 0.2,
        }
        self._param_stds = {
            "disc_area_mm2": 180.0,
            "cartilage_modulus_mpa": 2.5,
            "bone_density_t_score": 0.6,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        for obs in observations:
            if obs.metric == "bone_density_t_score":
                updated[obs.metric] = self._update_param("bone_density_t_score", obs.value, obs.measurement_std or 0.15, min_val=-4.5, max_val=4.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)
            elif obs.metric == "disc_area_mm2":
                updated[obs.metric] = self._update_param("disc_area_mm2", obs.value, obs.measurement_std or 45.0, min_val=700.0, max_val=2600.0)
                self._evidence_modalities.add("mri")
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
        lumbar_n = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_lumbar_l4_l5_compression_n", 650.0)
        knee_bw = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 1.5)
        t_score = self._params["bone_density_t_score"]
        disc_height_mm = 10.5

        for bc in incoming_boundaries:
            if bc.name == "joint_reaction_peak_loads":
                lumbar_n = bc.values.get("peak_lumbar_l4_l5_compression_n", lumbar_n)
                knee_bw = bc.values.get("peak_knee_jrf_bw", knee_bw)
            elif bc.name == "anatomical_tissue_geometry":
                t_score = bc.values.get("bone_density_t_score", t_score)
                disc_height_mm = bc.values.get("lumbar_l4_l5_disc_height_mm", disc_height_mm)

        # Reduced-order FEBio stress/strain proxy (MPa = N / mm^2)
        height_stress_factor = max(0.8, 10.5 / max(disc_height_mm, 4.0))
        l4_l5_stress_mpa = (lumbar_n / self._params["disc_area_mm2"]) * 1.45 * height_stress_factor
        knee_cartilage_strain_pct = min(35.0, (knee_bw * 3.8) / (self._params["cartilage_modulus_mpa"] / 12.0))

        # Injury risk rises when stress approaches structural tolerance or bone density is low
        bone_safety_factor = max(0.5, 1.0 + 0.15 * t_score)
        injury_risk = min(1.0, max(0.02, ((l4_l5_stress_mpa / 3.8) + (knee_cartilage_strain_pct / 30.0)) / (2.0 * bone_safety_factor)))

        next_state.set_metric(
            ScaleLevel.TISSUE_FEM,
            "l4_l5_disc_von_mises_mpa",
            round(l4_l5_stress_mpa, 3),
            UncertaintyBounds(round(l4_l5_stress_mpa * 0.85, 3), round(l4_l5_stress_mpa * 1.15, 3)),
        )
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_peak_strain_pct", round(knee_cartilage_strain_pct, 2))
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", round(injury_risk, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        return EngineStepResult(state=next_state, emitted_boundaries=())
