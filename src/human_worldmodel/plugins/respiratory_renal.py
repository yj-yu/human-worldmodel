"""Respiratory & Renal Physiology Plugin (Spirometry / eGFR / Fluid Balance)."""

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


class RespiratoryRenalPlugin(BioPlugin):
    """Tracks pulmonary reserve (FEV1/FVC, SpO2) and renal clearance (eGFR, hydration)."""

    metadata = BioPluginMetadata(
        plugin_id="bio.respiratory_renal",
        name="Respiratory & Renal Physiology (PFT / eGFR / Fluid Balance)",
        version="0.2.0",
        body_system_ids=("respiratory", "renal_urinary"),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=80,
        supported_modalities=("pft", "cpet", "blood_lab", "wearable", "mri"),
        native_python_packages=("pulse",),
        native_cli_tools=(),
        description=(
            "Models pulmonary ventilatory reserve (FEV1/FVC, SpO2) and renal glomerular filtration "
            "(eGFR, serum creatinine, hydration index) coupled with exercise sweat loss and blood pressure."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "fev1_fvc_ratio": 0.82,
            "spo2_baseline_pct": 98.5,
            "egfr_ml_min_173m2": 102.0,
            "creatinine_mg_dl": 0.88,
        }
        self._param_stds = {
            "fev1_fvc_ratio": 0.05,
            "spo2_baseline_pct": 0.8,
            "egfr_ml_min_173m2": 10.0,
            "creatinine_mg_dl": 0.12,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        mapping = {
            "fev1_fvc_ratio": ("fev1_fvc_ratio", 0.02, 0.35, 1.0, FidelityLevel.L2),
            "spo2_pct": ("spo2_baseline_pct", 0.5, 85.0, 100.0, FidelityLevel.L1),
            "egfr_ml_min_173m2": ("egfr_ml_min_173m2", 4.0, 15.0, 150.0, FidelityLevel.L2),
            "creatinine_mg_dl": ("creatinine_mg_dl", 0.05, 0.3, 8.0, FidelityLevel.L1),
        }
        for obs in observations:
            if obs.metric in mapping:
                param, std, lo, hi, level = mapping[obs.metric]
                updated[param] = self._update_param(param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(level)
        return {"updated_parameters": updated, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        sbp = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0)
        sweat_loss_l = (intervention.exercise_minutes / 60.0) * (0.4 + 0.9 * intervention.exercise_intensity)
        hydration_index = max(0.65, min(1.0, 0.98 - 0.08 * sweat_loss_l))
        bp_renal_factor = 1.0 - max(0.0, (sbp - 135.0) * 0.002)
        egfr_effective = self._params["egfr_ml_min_173m2"] * hydration_index * bp_renal_factor

        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "fev1_fvc_ratio", round(self._params["fev1_fvc_ratio"], 3))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "spo2_pct", round(self._params["spo2_baseline_pct"], 1))
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "egfr_ml_min_173m2",
            round(egfr_effective, 1),
            UncertaintyBounds(round(egfr_effective - 5.0, 1), round(egfr_effective + 5.0, 1)),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "hydration_index", round(hydration_index, 3))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        return EngineStepResult(state=next_state, emitted_boundaries=())
