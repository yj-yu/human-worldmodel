"""Cardiovascular, Hemodynamics (Pulse / SimVascular) & Autonomic Plugin."""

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


class CardiovascularHemodynamicsPlugin(BioPlugin):
    """Models cardiac output, HRV, resting HR, blood pressure, VO2max, and arterial WSS proxy."""

    metadata = BioPluginMetadata(
        plugin_id="bio.cardiovascular",
        name="Cardiovascular & Hemodynamics (Pulse / SimVascular CFD)",
        version="0.2.0",
        body_system_ids=("cardiovascular",),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=60,
        supported_modalities=("ecg", "echocardiography", "mra", "wearable", "cpet", "blood_lab"),
        native_python_packages=("pulse",),
        native_cli_tools=("svsolver", "simpleFoam"),
        description=(
            "Integrates HRV, resting HR, blood pressure, echocardiography, CPET VO2max, and "
            "MRA hemodynamics to track autonomic recovery and vascular stress."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "baseline_rhr_bpm": 58.0,
            "baseline_hrv_ms": 65.0,
            "systolic_bp_mmhg": 116.0,
            "diastolic_bp_mmhg": 74.0,
            "vo2max_ml_kg_min": 44.0,
            "ldl_mg_dl": 95.0,
        }
        self._param_stds = {
            "baseline_rhr_bpm": 5.0,
            "baseline_hrv_ms": 12.0,
            "systolic_bp_mmhg": 8.0,
            "diastolic_bp_mmhg": 6.0,
            "vo2max_ml_kg_min": 5.0,
            "ldl_mg_dl": 20.0,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        mapping = {
            "resting_hr_bpm": ("baseline_rhr_bpm", 2.0, 35.0, 110.0, FidelityLevel.L1),
            "hrv_rmssd_ms": ("baseline_hrv_ms", 4.0, 12.0, 180.0, FidelityLevel.L3),
            "systolic_bp_mmhg": ("systolic_bp_mmhg", 3.5, 80.0, 200.0, FidelityLevel.L1),
            "diastolic_bp_mmhg": ("diastolic_bp_mmhg", 3.0, 45.0, 130.0, FidelityLevel.L1),
            "vo2max_ml_kg_min": ("vo2max_ml_kg_min", 1.5, 18.0, 85.0, FidelityLevel.L3),
            "ldl_mg_dl": ("ldl_mg_dl", 6.0, 30.0, 300.0, FidelityLevel.L1),
        }
        for obs in observations:
            if obs.metric in mapping:
                param, std, lo, hi, level = mapping[obs.metric]
                updated[param] = self._update_param(param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi)
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(level)
            if obs.modality in ("mra", "echocardiography"):
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)
        if "mra" in self._evidence_modalities and "wearable" in self._evidence_modalities:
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

        muscle_fatigue = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        autonomic_tone = 0.65
        inflammation = 0.25

        for bc in incoming_boundaries:
            if bc.name == "muscular_metabolic_demand":
                muscle_fatigue = bc.values.get("muscle_fatigue", muscle_fatigue)
            elif bc.name == "autonomic_central_tone":
                autonomic_tone = bc.values.get("autonomic_tone_balance", autonomic_tone)
            elif bc.name == "cellular_metabolic_modifiers":
                inflammation = bc.values.get("systemic_inflammation_index", inflammation)

        prev_hrv = state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", self._params["baseline_hrv_ms"])
        prev_rhr = state.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", self._params["baseline_rhr_bpm"])
        prev_sbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", self._params["systolic_bp_mmhg"])

        sleep_delta = (intervention.sleep_hours - 7.5) * 4.2
        tone_delta = (autonomic_tone - 0.6) * 16.0
        fatigue_penalty = max(0.0, muscle_fatigue - 0.35) * 18.0
        infl_penalty = inflammation * 10.0

        target_hrv = max(18.0, self._params["baseline_hrv_ms"] + sleep_delta + tone_delta - fatigue_penalty - infl_penalty)
        hrv_ms = 0.55 * prev_hrv + 0.45 * target_hrv

        target_rhr = max(38.0, self._params["baseline_rhr_bpm"] - 0.18 * (hrv_ms - self._params["baseline_hrv_ms"]) + 4.5 * max(0.0, muscle_fatigue - 0.45))
        rhr_bpm = 0.6 * prev_rhr + 0.4 * target_rhr

        target_sbp = self._params["systolic_bp_mmhg"] + (intervention.stress_index - 0.3) * 10.0 + inflammation * 6.0 - min(4.0, intervention.exercise_minutes * 0.05)
        sbp = 0.7 * prev_sbp + 0.3 * target_sbp

        # Aortic Wall Shear Stress (Pa) proxy
        wss_pa = 1.45 + 0.65 * intervention.exercise_intensity * (self._params["vo2max_ml_kg_min"] / 44.0)

        hrv_u = max(3.5, self._param_stds["baseline_hrv_ms"] * 0.6)
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "hrv_rmssd_ms",
            round(hrv_ms, 2),
            UncertaintyBounds(round(max(10.0, hrv_ms - hrv_u), 2), round(hrv_ms + hrv_u, 2)),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "resting_hr_bpm",
            round(rhr_bpm, 2),
            UncertaintyBounds(round(max(35.0, rhr_bpm - 2.5), 2), round(rhr_bpm + 2.5, 2)),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", round(sbp, 1))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", round(self._params["vo2max_ml_kg_min"], 1))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "aortic_peak_wss_pa", round(wss_pa, 2))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        return EngineStepResult(state=next_state, emitted_boundaries=())
