"""Respiratory & Renal Physiology Plugin (Ventilatory Coupling / MAP Autoregulation eGFR / Fluid Balance)."""

from __future__ import annotations

from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    WorldState,
)
from human_worldmodel.coupling.numerics import clamp
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class RespiratoryRenalPlugin(BioPlugin):
    """Tracks pulmonary ventilatory reserve (FEV1/FVC, SpO2) and renal autoregulated eGFR & hydration."""

    metadata = BioPluginMetadata(
        plugin_id="bio.respiratory_renal",
        name="Respiratory & Renal Physiology (PFT / eGFR / Fluid Balance)",
        version="0.3.0",
        body_system_ids=("respiratory", "renal_urinary"),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=80,
        supported_modalities=("pft", "cpet", "blood_lab", "wearable", "mri"),
        native_python_packages=("pulse",),
        native_cli_tools=(),
        description=(
            "Models pulmonary ventilatory reserve (FEV1/FVC, SpO2, minute ventilation) and renal "
            "glomerular filtration (MAP autoregulation plateau 80-160 mmHg, cardiac output, hydration)."
        ),
        temporal_tier=3,
        substep_dt_seconds=900.0,
        fidelity_basis="calibrated_biophysical",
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
                updated[param] = self._update_param(
                    param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi
                )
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
        map_mmhg = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg", 88.0)
        co_l_min = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min", 5.0)

        for bc in incoming_boundaries:
            if bc.name == "hemodynamic_perfusion":
                sbp = bc.values.get("systolic_bp_mmhg", sbp)
                map_mmhg = bc.values.get("mean_arterial_pressure_mmhg", map_mmhg)
                co_l_min = bc.values.get("cardiac_output_l_min", co_l_min)

        sbp = clamp(sbp, 40.0, 300.0)
        map_mmhg = clamp(map_mmhg, 25.0, 250.0)
        co_l_min = clamp(co_l_min, 0.5, 40.0)

        # Renal MAP Autoregulation Curve (plateau on [80, 160] mmHg)
        if map_mmhg < 80.0:
            deficit = 80.0 - map_mmhg
            auto_factor = clamp(1.0 - 0.022 * deficit - 0.00025 * (deficit**2), 0.15, 1.0)
        elif map_mmhg <= 160.0:
            auto_factor = 1.0 - 0.0005 * max(0.0, map_mmhg - 110.0)
        else:
            auto_factor = clamp(0.975 - 0.006 * (map_mmhg - 160.0), 0.45, 0.975)

        co_factor = clamp(0.85 + 0.03 * min(5.0, max(0.0, co_l_min)), 0.70, 1.02)
        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int = clamp(intervention.exercise_intensity, 0.0, 2.0)
        sweat_loss_l = (ex_min / 60.0) * (0.4 + 0.9 * ex_int)
        hydration_index = clamp(0.98 - 0.08 * sweat_loss_l, 0.65, 1.0)
        egfr_effective = clamp(
            self._params["egfr_ml_min_173m2"] * hydration_index * auto_factor * co_factor,
            10.0,
            160.0,
        )

        # Ventilatory Oxygen Uptake Coupling
        vo2max = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", 44.0)
        body_mass_kg = next_state.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg", 72.0)
        fev1_fvc = self._params["fev1_fvc_ratio"]
        ve_l_min = 7.5 + (vo2max * body_mass_kg / 1000.0) * ex_int * 26.0 * (fev1_fvc / 0.82)
        spo2_eff = clamp(
            self._params["spo2_baseline_pct"]
            - max(0.0, ex_int - 0.80) * 3.5
            - max(0.0, 0.72 - fev1_fvc) * 14.0,
            82.0,
            100.0,
        )

        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "fev1_fvc_ratio", round(fev1_fvc, 3))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "spo2_pct", round(spo2_eff, 1))
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "egfr_ml_min_173m2",
            round(egfr_effective, 1),
            self.make_uncertainty_bounds(
                egfr_effective,
                epistemic_std=max(1.5, self._param_stds["egfr_ml_min_173m2"] * 0.5),
                aleatoric_std=2.5,
                min_val=5.0,
                max_val=165.0,
                decimals=1,
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "hydration_index", round(hydration_index, 3))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "minute_ventilation_l_min": round(ve_l_min, 2),
                "renal_autoregulation_factor": round(auto_factor, 4),
                "perfusion_map_mmhg": round(map_mmhg, 1),
                "perfusion_sbp_mmhg": round(sbp, 1),
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        return EngineStepResult(state=next_state, emitted_boundaries=())
