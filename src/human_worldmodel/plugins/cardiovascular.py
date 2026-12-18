"""Cardiovascular, 3-Element Windkessel Hemodynamics (Pulse / SimVascular) & Baroreflex Plugin."""

from __future__ import annotations

import math
from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    WorldState,
)
from human_worldmodel.coupling.numerics import clamp, rk4_integrate
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class CardiovascularHemodynamicsPlugin(BioPlugin):
    """Models 3-element Windkessel arterial hemodynamics, cardiac output, baroreflex HRV, and WSS."""

    metadata = BioPluginMetadata(
        plugin_id="bio.cardiovascular",
        name="Cardiovascular & Hemodynamics (Pulse / SimVascular CFD)",
        version="0.3.0",
        body_system_ids=("cardiovascular",),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=60,
        supported_modalities=("ecg", "echocardiography", "mra", "wearable", "cpet", "blood_lab"),
        native_python_packages=("pulse",),
        native_cli_tools=("svsolver", "simpleFoam"),
        description=(
            "Integrates 3-element Windkessel (RCR) arterial compliance & blood pressure dynamics, "
            "cardiac output, autonomic baroreflex/HRV coupling, VO2max, and pulsatile aortic WSS."
        ),
        temporal_tier=3,
        substep_dt_seconds=900.0,
        fidelity_basis="calibrated_biophysical",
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
                updated[param] = self._update_param(
                    param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi
                )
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
        exercise_intensity = clamp(intervention.exercise_intensity, 0.0, 2.0)
        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        sleep_h = clamp(intervention.sleep_hours, 0.0, 24.0)
        stress = clamp(intervention.stress_index, 0.0, 1.0)
        autonomic_tone = 0.65
        inflammation = 0.25
        hydration_index = state.get_metric(ScaleLevel.PHYSIOLOGY, "hydration_index", 0.96)

        for bc in incoming_boundaries:
            if bc.name == "muscular_metabolic_demand":
                muscle_fatigue = bc.values.get("muscle_fatigue", muscle_fatigue)
                exercise_intensity = bc.values.get("exercise_intensity", exercise_intensity)
            elif bc.name == "autonomic_central_tone":
                autonomic_tone = bc.values.get("autonomic_tone_balance", autonomic_tone)
            elif bc.name == "cellular_metabolic_modifiers":
                inflammation = bc.values.get("systemic_inflammation_index", inflammation)

        muscle_fatigue = clamp(muscle_fatigue, 0.0, 1.0)
        exercise_intensity = clamp(exercise_intensity, 0.0, 2.0)
        autonomic_tone = clamp(autonomic_tone, 0.0, 1.0)
        inflammation = clamp(inflammation, 0.0, 1.0)

        sbp_0 = self._params["systolic_bp_mmhg"]
        dbp_0 = self._params["diastolic_bp_mmhg"]
        map_0 = dbp_0 + (sbp_0 - dbp_0) / 3.0
        baseline_hrv = self._params["baseline_hrv_ms"]
        baseline_rhr = self._params["baseline_rhr_bpm"]
        vo2max = self._params["vo2max_ml_kg_min"]
        ldl = self._params["ldl_mg_dl"]

        prev_hrv = state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", baseline_hrv)
        prev_rhr = state.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", baseline_rhr)
        prev_sbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", sbp_0)
        prev_dbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", dbp_0)
        prev_map = state.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg", map_0)

        # --- Autonomic Baroreflex & HRV Coupling ---
        map_err = prev_map - map_0
        vagal = clamp(
            0.55
            + 0.35 * (autonomic_tone - 0.6)
            + 0.055 * (sleep_h - 7.5)
            - 0.28 * max(0.0, muscle_fatigue - 0.30)
            - 0.18 * inflammation
            - 0.22 * (stress - 0.3)
            + 0.005 * map_err,
            0.12,
            0.95,
        )
        symp = clamp(
            0.35
            + 0.35 * (stress - 0.3)
            + 0.24 * max(0.0, muscle_fatigue - 0.30)
            + 0.18 * inflammation
            - 0.25 * (autonomic_tone - 0.6)
            - 0.05 * (sleep_h - 7.5)
            - 0.005 * map_err,
            0.10,
            0.95,
        )

        alpha = clamp(1.0 - math.exp(-max(0.05, dt_seconds / 86400.0) / 1.5), 0.15, 0.85)
        target_hrv = clamp(
            baseline_hrv * (0.58 + 0.82 * vagal - 0.25 * symp) + (sleep_h - 7.5) * 3.0,
            18.0,
            180.0,
        )
        hrv_ms = (1.0 - alpha) * prev_hrv + alpha * target_hrv

        target_rhr = clamp(
            baseline_rhr + 13.0 * (symp - 0.35) - 9.0 * (vagal - 0.55) + 4.0 * max(0.0, muscle_fatigue - 0.45),
            36.0,
            130.0,
        )
        rhr_bpm = (1.0 - alpha) * prev_rhr + alpha * target_rhr
        lf_hf_ratio = clamp(0.4 + 2.4 * (symp / max(0.15, vagal)), 0.25, 8.0)

        # --- Cardiac Output & Stroke Volume ---
        sv_base = clamp(65.0 + 0.75 * (vo2max - 44.0), 45.0, 115.0)
        sv_ml = clamp(sv_base * (0.85 + 0.15 * clamp(hydration_index, 0.5, 1.0)), 40.0, 125.0)
        co_l_min = clamp((rhr_bpm * sv_ml) / 1000.0, 2.5, 30.0)

        # --- 3-Element Windkessel (RCR) Arterial Hemodynamics ODE (RK4, 4 cardiac cycles) ---
        p_venous = 5.0
        t_cycle = 60.0 / max(32.0, rhr_bpm)
        t_systole = min(0.35, 0.36 * t_cycle)

        c_a0 = clamp(sv_base / (1.15 * max(20.0, sbp_0 - dbp_0)), 0.6, 3.2)
        c_a = clamp(
            c_a0
            * (
                1.0
                - 0.0012 * max(0.0, ldl - 100.0)
                - 0.14 * inflammation
                + 0.006 * (vo2max - 44.0)
            ),
            0.35,
            3.5,
        )
        z_0 = clamp(0.055 + 0.025 / c_a, 0.04, 0.15)
        q_bar_0 = sv_base * baseline_rhr / 60.0
        r_p0 = clamp((map_0 - p_venous) / max(25.0, q_bar_0) - z_0, 0.55, 2.6)
        r_p = clamp(
            r_p0
            * (
                1.0
                + 0.24 * (symp - 0.35)
                + 0.10 * inflammation
                - 0.08 * min(1.0, ex_min / 60.0)
            ),
            0.45,
            3.0,
        )

        q_peak_ml_s = (math.pi * sv_ml) / (2.0 * t_systole)

        def _q_in(t_val: float) -> float:
            tau = t_val % t_cycle
            if tau <= t_systole:
                return q_peak_ml_s * math.sin(math.pi * tau / t_systole)
            return 0.0

        def _wk_rhs(t_val: float, y: list[float]) -> list[float]:
            p_a = y[0]
            q_val = _q_in(t_val)
            return [(q_val - (p_a - p_venous) / r_p) / c_a]

        steps_per_cycle = 40
        n_cycles = 4
        dt_wk = t_cycle / steps_per_cycle
        ts_wk, ys_wk = rk4_integrate(
            _wk_rhs,
            0.0,
            [clamp(prev_map, 40.0, 200.0)],
            dt_wk,
            n_cycles * steps_per_cycle,
            bounds=[(25.0, 260.0)],
        )

        cycle_start = (n_cycles - 1) * steps_per_cycle
        p_aorta_cycle = [
            ys_wk[i][0] + z_0 * _q_in(ts_wk[i]) for i in range(cycle_start, len(ys_wk))
        ]
        sbp_target = max(p_aorta_cycle)
        dbp_target = min(p_aorta_cycle)
        map_target = sum(p_aorta_cycle) / len(p_aorta_cycle)

        alpha_bp = 0.45
        sbp_raw = (1.0 - alpha_bp) * prev_sbp + alpha_bp * sbp_target
        dbp_raw = (1.0 - alpha_bp) * prev_dbp + alpha_bp * dbp_target
        map_raw = (1.0 - alpha_bp) * prev_map + alpha_bp * map_target

        # Strictly enforce physiological ordering: SBP > MAP > DBP > 30 mmHg
        dbp = round(clamp(dbp_raw, 35.0, 150.0), 1)
        sbp = round(clamp(max(sbp_raw, dbp + 12.0), dbp + 12.0, 240.0), 1)
        map_mmhg = round(clamp(map_raw, dbp + 1.0, sbp - 1.0), 1)
        pulse_pressure = round(sbp - dbp, 1)

        # --- Pulsatile Aortic Peak Wall Shear Stress (Pa) ---
        q_peak_m3_s = (
            q_peak_ml_s * (1.0 + 1.1 * min(1.5, exercise_intensity) * (vo2max / 44.0)) * 1e-6
        )
        mu_blood = 0.0035  # Pa*s
        r_aorta = 0.0125  # m
        wss_pa = clamp(2.1 * (4.0 * mu_blood * q_peak_m3_s) / (math.pi * (r_aorta**3)), 0.5, 8.0)

        # --- 24-Point Intra-Day HR / SBP / DBP Waveforms ---
        raw_ex_hr = intervention.metadata.get("exercise_hour", 17.0)
        try:
            exercise_hour = clamp(
                float(raw_ex_hr) if not isinstance(raw_ex_hr, bool) else 17.0, 0.0, 23.99
            )
        except (TypeError, ValueError):
            exercise_hour = 17.0
        sigma_h = max(0.75, ex_min / 60.0)
        hr_24h: list[float] = []
        sbp_24h: list[float] = []
        dbp_24h: list[float] = []
        for h in range(24):
            circ = math.cos(2.0 * math.pi * (float(h) - 15.0) / 24.0)
            nocturnal_dip = -0.09 if 1 <= h <= 5 else (0.03 * circ)
            ex_bump = 0.0
            if ex_min > 0:
                dh = min(abs(h - exercise_hour), 24.0 - abs(h - exercise_hour))
                ex_bump = math.exp(-0.5 * (dh / sigma_h) ** 2)
            hr_h = clamp(rhr_bpm * (1.0 + 0.08 * circ) + ex_bump * (65.0 * min(1.2, exercise_intensity) + 12.0), 34.0, 210.0)
            sbp_h = clamp(sbp * (1.0 + nocturnal_dip) + ex_bump * (26.0 * min(1.2, exercise_intensity) + 5.0), 70.0, 240.0)
            dbp_h = clamp(dbp * (1.0 + 0.85 * nocturnal_dip) + ex_bump * (4.0 * min(1.2, exercise_intensity)), 34.0, sbp_h - 10.0)
            hr_24h.append(round(hr_h, 2))
            sbp_24h.append(round(sbp_h, 1))
            dbp_24h.append(round(dbp_h, 1))

        # --- Write State Metrics & Uncertainty Bounds ---
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "hrv_rmssd_ms",
            round(hrv_ms, 2),
            self.make_uncertainty_bounds(
                hrv_ms,
                epistemic_std=max(2.0, self._param_stds["baseline_hrv_ms"] * 0.45),
                aleatoric_std=4.5,
                min_val=10.0,
                max_val=200.0,
                decimals=2,
            ),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "resting_hr_bpm",
            round(rhr_bpm, 2),
            self.make_uncertainty_bounds(
                rhr_bpm,
                epistemic_std=max(1.0, self._param_stds["baseline_rhr_bpm"] * 0.4),
                aleatoric_std=2.0,
                min_val=32.0,
                max_val=160.0,
                decimals=2,
            ),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "systolic_bp_mmhg",
            sbp,
            self.make_uncertainty_bounds(
                sbp,
                epistemic_std=max(2.0, self._param_stds["systolic_bp_mmhg"] * 0.45),
                aleatoric_std=4.0,
                min_val=60.0,
                max_val=240.0,
                decimals=1,
            ),
        )
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "diastolic_bp_mmhg",
            dbp,
            self.make_uncertainty_bounds(
                dbp,
                epistemic_std=max(1.5, self._param_stds["diastolic_bp_mmhg"] * 0.45),
                aleatoric_std=3.0,
                min_val=32.0,
                max_val=160.0,
                decimals=1,
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg", map_mmhg)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "pulse_pressure_mmhg", pulse_pressure)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg", round(c_a, 3))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min", round(co_l_min, 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "lf_hf_ratio", round(lf_hf_ratio, 3))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", round(vo2max, 1))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "aortic_peak_wss_pa", round(wss_pa, 2))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "hours": list(range(24)),
                "heart_rate_bpm_24h": hr_24h,
                "systolic_bp_mmhg_24h": sbp_24h,
                "diastolic_bp_mmhg_24h": dbp_24h,
                "aortic_cycle_pressure_mmhg": [round(p, 2) for p in p_aorta_cycle[:steps_per_cycle]],
                "stroke_volume_ml": round(sv_ml, 2),
                "peripheral_resistance_mmhg_s_ml": round(r_p, 4),
                "characteristic_impedance_mmhg_s_ml": round(z_0, 4),
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="hemodynamic_perfusion",
                values={
                    "systolic_bp_mmhg": sbp,
                    "diastolic_bp_mmhg": dbp,
                    "mean_arterial_pressure_mmhg": map_mmhg,
                    "cardiac_output_l_min": co_l_min,
                },
                units={
                    "systolic_bp_mmhg": "mmHg",
                    "diastolic_bp_mmhg": "mmHg",
                    "mean_arterial_pressure_mmhg": "mmHg",
                    "cardiac_output_l_min": "L/min",
                },
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
