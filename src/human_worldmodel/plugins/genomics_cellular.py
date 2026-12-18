"""Genomics (30x WGS / PGx), Blood Multi-Omics & AI Virtual Cell Foundation Plugin."""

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


class GenomicsVirtualCellPlugin(BioPlugin):
    """Provides bottom-up genomic priors, systemic inflammation & AI Virtual Cell modifiers."""

    metadata = BioPluginMetadata(
        plugin_id="bio.genomics_virtual_cell",
        name="Genomics, Multi-Omics & AI Virtual Cell Foundation",
        version="0.2.0",
        body_system_ids=("cellular_genomic", "immune_hematologic"),
        scale=ScaleLevel.CELLULAR,
        execution_order=10,
        supported_modalities=("wgs", "blood_lab", "multiomics", "epigenetics"),
        native_python_packages=("torch", "anndata", "cyvcf2"),
        native_cli_tools=("bcftools",),
        description=(
            "Integrates 30x WGS variants, DNA methylation age, blood inflammatory/omics markers, "
            "and AI Virtual Cell perturbation models (Arc State / Evo 2 / Biohub) to emit cellular "
            "pathway modifiers to higher physiological scales."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "genetic_insulin_prior": 1.0,
            "genetic_mps_prior": 1.0,  # Muscle protein synthesis responsiveness
            "baseline_hs_crp_mg_l": 0.9,
            "epigenetic_age_accel_yr": 0.0,
            "oxidative_stress_sensitivity": 1.0,
            "wbc_10e3_ul": 6.0,
        }
        self._param_stds = {
            "genetic_insulin_prior": 0.18,
            "genetic_mps_prior": 0.15,
            "baseline_hs_crp_mg_l": 0.6,
            "epigenetic_age_accel_yr": 2.5,
            "oxidative_stress_sensitivity": 0.2,
            "wbc_10e3_ul": 1.2,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        for obs in observations:
            m = obs.metric
            if m == "hs_crp_mg_l":
                updated[m] = self._update_param("baseline_hs_crp_mg_l", obs.value, obs.measurement_std or 0.25, min_val=0.05, max_val=30.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif m == "wbc_10e3_ul":
                updated[m] = self._update_param("wbc_10e3_ul", obs.value, obs.measurement_std or 0.4, min_val=1.5, max_val=25.0)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif m == "genetic_insulin_prior":
                updated[m] = self._update_param("genetic_insulin_prior", obs.value, obs.measurement_std or 0.05, min_val=0.6, max_val=1.4)
                self._evidence_modalities.add("wgs")
                self._upgrade_fidelity(FidelityLevel.L2)
            elif m == "genetic_mps_prior":
                updated[m] = self._update_param("genetic_mps_prior", obs.value, obs.measurement_std or 0.05, min_val=0.7, max_val=1.4)
                self._evidence_modalities.add("wgs")
                self._upgrade_fidelity(FidelityLevel.L2)
            elif m == "epigenetic_age_accel_yr":
                updated[m] = self._update_param("epigenetic_age_accel_yr", obs.value, obs.measurement_std or 0.6, min_val=-12.0, max_val=15.0)
                self._evidence_modalities.add("epigenetics")
                self._upgrade_fidelity(FidelityLevel.L3)
            elif m == "oxidative_stress_sensitivity":
                updated[m] = self._update_param("oxidative_stress_sensitivity", obs.value, obs.measurement_std or 0.08, min_val=0.5, max_val=2.0)
                self._evidence_modalities.add("multiomics")
                self._upgrade_fidelity(FidelityLevel.L4)

        if "wgs" in self._evidence_modalities and ("multiomics" in self._evidence_modalities or "epigenetics" in self._evidence_modalities):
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

        prev_infl = state.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.25)
        sleep_penalty = max(0.0, 7.2 - intervention.sleep_hours) * 0.07
        stress_load = max(0.0, intervention.stress_index - 0.3) * 0.18
        exercise_anti_infl = min(0.10, (intervention.exercise_minutes / 60.0) * 0.08)

        baseline_infl = min(1.0, self._params["baseline_hs_crp_mg_l"] / 4.0)
        target_infl = min(
            1.0,
            max(0.05, baseline_infl + (sleep_penalty + stress_load) * self._params["oxidative_stress_sensitivity"] - exercise_anti_infl),
        )
        inflammation = 0.7 * prev_infl + 0.3 * target_infl

        insulin_mod = max(0.6, min(1.35, self._params["genetic_insulin_prior"] * (1.0 - 0.25 * inflammation)))
        mps_mod = max(0.65, min(1.35, self._params["genetic_mps_prior"] * (1.0 - 0.15 * inflammation)))
        infl_std = self._param_stds["baseline_hs_crp_mg_l"] * 0.15

        next_state.set_metric(
            ScaleLevel.CELLULAR,
            "systemic_inflammation_index",
            round(inflammation, 4),
            UncertaintyBounds(round(max(0.0, inflammation - infl_std), 4), round(min(1.0, inflammation + infl_std), 4)),
        )
        next_state.set_metric(ScaleLevel.CELLULAR, "insulin_sensitivity_modifier", round(insulin_mod, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "mps_rate_modifier", round(mps_mod, 4))
        next_state.set_metric(ScaleLevel.CELLULAR, "epigenetic_age_accel_yr", round(self._params["epigenetic_age_accel_yr"], 2))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="cellular_metabolic_modifiers",
                values={
                    "insulin_sensitivity_modifier": insulin_mod,
                    "systemic_inflammation_index": inflammation,
                },
                units={"insulin_sensitivity_modifier": "ratio", "systemic_inflammation_index": "0-1"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="cellular_anabolic_modifiers",
                values={
                    "mps_rate_modifier": mps_mod,
                    "systemic_inflammation_index": inflammation,
                },
                units={"mps_rate_modifier": "ratio", "systemic_inflammation_index": "0-1"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
