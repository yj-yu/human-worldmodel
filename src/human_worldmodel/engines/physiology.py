"""Phase 2 Whole-Body Physiology & Metabolic Engine (Pulse / CGM state-space scaffold).

Consumes musculoskeletal energy demand & fatigue boundary conditions alongside
nutrition, sleep, and stress interventions to propagate autonomic (HRV, RHR)
and metabolic (fasting glucose proxy, muscle glycogen) state variables.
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


class PhysiologyEngine(ScaleEngine):
    """Propagates whole-body cardiovascular recovery and metabolic state."""

    name = "physiology_metabolic_adapter"
    scale = ScaleLevel.PHYSIOLOGY
    fidelity = FidelityLevel.L1
    nominal_dt_seconds = 86400.0

    def __init__(
        self,
        baseline_rhr_bpm: float = 58.0,
        baseline_hrv_ms: float = 65.0,
        baseline_fasting_glucose_mg_dl: float = 92.0,
        insulin_sensitivity_index: float = 1.0,
    ) -> None:
        self.baseline_rhr_bpm = baseline_rhr_bpm
        self.baseline_hrv_ms = baseline_hrv_ms
        self.baseline_fasting_glucose_mg_dl = baseline_fasting_glucose_mg_dl
        self.insulin_sensitivity_index = insulin_sensitivity_index

    def calibrate(self, observations: dict[str, Any]) -> None:
        if "baseline_rhr_bpm" in observations:
            self.baseline_rhr_bpm = float(observations["baseline_rhr_bpm"])
        if "baseline_hrv_ms" in observations:
            self.baseline_hrv_ms = float(observations["baseline_hrv_ms"])
        if "baseline_fasting_glucose_mg_dl" in observations:
            self.baseline_fasting_glucose_mg_dl = float(observations["baseline_fasting_glucose_mg_dl"])
        if "insulin_sensitivity_index" in observations:
            self.insulin_sensitivity_index = max(0.3, float(observations["insulin_sensitivity_index"]))
        if observations.get("has_cgm_calibration"):
            self.fidelity = FidelityLevel.L3

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()

        exercise_kcal = 0.0
        muscle_fatigue = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        for bc in incoming_boundaries:
            if bc.name == "muscular_metabolic_demand":
                exercise_kcal += bc.values.get("exercise_energy_kcal", 0.0)
                muscle_fatigue = bc.values.get("muscle_fatigue", muscle_fatigue)

        prev_hrv = state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", self.baseline_hrv_ms)
        prev_rhr = state.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", self.baseline_rhr_bpm)
        prev_glucose = state.get_metric(
            ScaleLevel.PHYSIOLOGY,
            "fasting_glucose_mg_dl",
            self.baseline_fasting_glucose_mg_dl,
        )
        prev_glycogen = state.get_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", 0.8)

        # Autonomic recovery response to sleep, stress, and muscular fatigue
        sleep_delta = (intervention.sleep_hours - 7.5) * 4.5
        stress_penalty = (intervention.stress_index - 0.3) * 18.0
        fatigue_penalty = max(0.0, muscle_fatigue - 0.35) * 20.0
        target_hrv = max(20.0, self.baseline_hrv_ms + sleep_delta - stress_penalty - fatigue_penalty)
        hrv_ms = 0.55 * prev_hrv + 0.45 * target_hrv

        target_rhr = max(
            38.0,
            self.baseline_rhr_bpm - 0.18 * (hrv_ms - self.baseline_hrv_ms) + 4.0 * max(0.0, muscle_fatigue - 0.5),
        )
        rhr_bpm = 0.6 * prev_rhr + 0.4 * target_rhr

        # Glycogen and glucose dynamics (exercise improves insulin sensitivity; poor sleep degrades it)
        glycogen_used = min(0.55, exercise_kcal / 1800.0)
        glycogen_replenished = min(0.6, (intervention.carbohydrate_grams / 320.0) * 0.45)
        glycogen_ratio = min(1.0, max(0.2, prev_glycogen - glycogen_used + glycogen_replenished))

        acute_insulin_boost = min(0.25, exercise_kcal / 1500.0)
        sleep_glucose_penalty = max(0.0, 7.0 - intervention.sleep_hours) * 2.8
        carb_load_effect = max(0.0, intervention.carbohydrate_grams - 220.0) * 0.03
        effective_sensitivity = self.insulin_sensitivity_index * (1.0 + acute_insulin_boost)

        target_glucose = (
            self.baseline_fasting_glucose_mg_dl / effective_sensitivity
            + sleep_glucose_penalty
            + carb_load_effect
        )
        fasting_glucose = 0.65 * prev_glucose + 0.35 * target_glucose

        recovery_score = min(
            100.0,
            max(
                0.0,
                50.0
                + 1.1 * (hrv_ms - self.baseline_hrv_ms)
                - 18.0 * muscle_fatigue
                + 8.0 * (intervention.sleep_hours - 7.0),
            ),
        )

        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "hrv_rmssd_ms",
            round(hrv_ms, 2),
            UncertaintyBounds(round(max(10.0, hrv_ms - 6.0), 2), round(hrv_ms + 6.0, 2)),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "resting_hr_bpm",
            round(rhr_bpm, 2),
            UncertaintyBounds(round(max(35.0, rhr_bpm - 2.5), 2), round(rhr_bpm + 2.5, 2)),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "fasting_glucose_mg_dl",
            round(fasting_glucose, 2),
            UncertaintyBounds(round(fasting_glucose - 5.5, 2), round(fasting_glucose + 5.5, 2)),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "glycogen_store_ratio",
            round(glycogen_ratio, 4),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "recovery_score",
            round(recovery_score, 1),
        )
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        return EngineStepResult(state=next_state, emitted_boundaries=())
