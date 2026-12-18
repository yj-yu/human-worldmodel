"""Metabolic, Endocrine, Hepatic & Microbiome Plugin (CGM / Bergman-inspired state-space)."""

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


class MetabolicHepaticPlugin(BioPlugin):
    """Models glucose-insulin dynamics, HbA1c drift, glycogen, and hepatic/gut health."""

    metadata = BioPluginMetadata(
        plugin_id="bio.metabolic_hepatic",
        name="Endocrine, Metabolic, Hepatic & Microbiome Dynamics",
        version="0.2.0",
        body_system_ids=("endocrine_metabolic", "digestive_hepatic"),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=70,
        supported_modalities=("cgm", "blood_lab", "mri", "microbiome", "nutrition"),
        native_python_packages=("scipy",),
        native_cli_tools=(),
        description=(
            "Calibrates fasting/postprandial glucose, insulin sensitivity, HbA1c, liver enzymes "
            "(AST/ALT), hepatic fat PDFF, and microbiome metabolic modulation."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "baseline_fasting_glucose_mg_dl": 92.0,
            "hba1c_pct": 5.3,
            "insulin_sensitivity_index": 1.0,
            "alt_u_l": 22.0,
            "ast_u_l": 21.0,
            "microbiome_diversity_index": 1.0,
        }
        self._param_stds = {
            "baseline_fasting_glucose_mg_dl": 7.0,
            "hba1c_pct": 0.35,
            "insulin_sensitivity_index": 0.2,
            "alt_u_l": 8.0,
            "ast_u_l": 7.0,
            "microbiome_diversity_index": 0.2,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        mapping = {
            "fasting_glucose_mg_dl": ("baseline_fasting_glucose_mg_dl", 3.0, 55.0, 260.0, FidelityLevel.L1),
            "cgm_mean_glucose_mg_dl": ("baseline_fasting_glucose_mg_dl", 2.5, 55.0, 260.0, FidelityLevel.L3),
            "hba1c_pct": ("hba1c_pct", 0.12, 3.8, 14.0, FidelityLevel.L1),
            "insulin_sensitivity_index": ("insulin_sensitivity_index", 0.08, 0.3, 2.0, FidelityLevel.L3),
            "alt_u_l": ("alt_u_l", 3.0, 5.0, 300.0, FidelityLevel.L1),
            "ast_u_l": ("ast_u_l", 3.0, 5.0, 300.0, FidelityLevel.L1),
            "microbiome_diversity_index": ("microbiome_diversity_index", 0.08, 0.3, 1.8, FidelityLevel.L3),
        }
        for obs in observations:
            if obs.metric in mapping:
                param, std, lo, hi, level = mapping[obs.metric]
                updated[param] = self._update_param(param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(level)
        if "cgm" in self._evidence_modalities and "blood_lab" in self._evidence_modalities:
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

        exercise_kcal = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", 0.0)
        cellular_ins_mod = 1.0
        liver_fat_pct = state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5)

        for bc in incoming_boundaries:
            if bc.name == "muscular_metabolic_demand":
                exercise_kcal = bc.values.get("exercise_energy_kcal", exercise_kcal)
            elif bc.name == "cellular_metabolic_modifiers":
                cellular_ins_mod = bc.values.get("insulin_sensitivity_modifier", 1.0)
            elif bc.name == "hepatic_body_composition":
                liver_fat_pct = bc.values.get("liver_fat_pdff_pct", liver_fat_pct)

        prev_glucose = state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", self._params["baseline_fasting_glucose_mg_dl"])
        prev_glycogen = state.get_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", 0.8)

        glycogen_used = min(0.55, exercise_kcal / 1800.0)
        glycogen_repl = min(0.60, (intervention.carbohydrate_grams / 320.0) * 0.45)
        glycogen = min(1.0, max(0.2, prev_glycogen - glycogen_used + glycogen_repl))

        hepatic_penalty = max(0.0, liver_fat_pct - 5.0) * 0.015
        acute_exercise_boost = min(0.24, exercise_kcal / 1500.0)
        effective_si = max(
            0.35,
            self._params["insulin_sensitivity_index"]
            * cellular_ins_mod
            * (1.0 + acute_exercise_boost - hepatic_penalty)
            * (0.95 + 0.05 * self._params["microbiome_diversity_index"]),
        )

        sleep_penalty = max(0.0, 7.0 - intervention.sleep_hours) * 2.6
        carb_load = max(0.0, intervention.carbohydrate_grams - 210.0) * 0.032
        target_glucose = (self._params["baseline_fasting_glucose_mg_dl"] / effective_si) + sleep_penalty + carb_load
        fasting_glucose = 0.65 * prev_glucose + 0.35 * target_glucose
        est_postprandial_peak = fasting_glucose + (intervention.carbohydrate_grams * 0.22) / effective_si

        # Estimated 90-day moving HbA1c proxy (ADAG relationship)
        estimated_hba1c = 0.92 * self._params["hba1c_pct"] + 0.08 * ((fasting_glucose + 46.7) / 28.7)

        hrv_ms = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 65.0)
        muscle_fatigue = next_state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        recovery_score = min(
            100.0,
            max(0.0, 50.0 + 1.0 * (hrv_ms - 62.0) - 18.0 * muscle_fatigue + 8.0 * (intervention.sleep_hours - 7.0)),
        )

        g_u = max(3.0, self._param_stds["baseline_fasting_glucose_mg_dl"] * 0.8)
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "fasting_glucose_mg_dl",
            round(fasting_glucose, 2),
            UncertaintyBounds(round(fasting_glucose - g_u, 2), round(fasting_glucose + g_u, 2)),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", round(est_postprandial_peak, 1))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "estimated_hba1c_pct", round(estimated_hba1c, 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", round(glycogen, 4))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "recovery_score", round(recovery_score, 1))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        return EngineStepResult(state=next_state, emitted_boundaries=())
