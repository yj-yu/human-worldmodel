"""Metabolic, Endocrine, Hepatic & Microbiome Plugin (Bergman Minimal Model Intra-Day ODE)."""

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


class MetabolicHepaticPlugin(BioPlugin):
    """Models intra-day Bergman glucose-insulin dynamics, meal Ra(t), exercise GLUT4, and hepatic PDFF."""

    metadata = BioPluginMetadata(
        plugin_id="bio.metabolic_hepatic",
        name="Endocrine, Metabolic, Hepatic & Microbiome Dynamics",
        version="0.3.0",
        body_system_ids=("endocrine_metabolic", "digestive_hepatic"),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=70,
        supported_modalities=("cgm", "blood_lab", "mri", "microbiome", "nutrition"),
        native_python_packages=("scipy",),
        native_cli_tools=(),
        description=(
            "Integrates an intra-day sub-stepped Bergman minimal glucose-insulin model with "
            "mass-conserving meal Ra(t) appearance, exercise GLUT4 uptake, hepatic PDFF insulin "
            "resistance, CGM TIR/CV/HOMA-IR metrics, and 24-hour glucose/insulin waveforms."
        ),
        temporal_tier=3,
        substep_dt_seconds=900.0,
        fidelity_basis="calibrated_biophysical",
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
                updated[param] = self._update_param(
                    param, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi
                )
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
        exercise_intensity = clamp(intervention.exercise_intensity, 0.0, 2.0)
        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        carbs = clamp(intervention.carbohydrate_grams, 0.0, 2000.0)
        sleep_h = clamp(intervention.sleep_hours, 0.0, 24.0)
        stress = clamp(intervention.stress_index, 0.0, 1.0)
        muscle_fatigue = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
        cellular_ins_mod = 1.0
        inflammation = state.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.25)
        liver_fat_pct = state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5)
        body_mass_kg = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg", 72.0)

        for bc in incoming_boundaries:
            if bc.name == "muscular_metabolic_demand":
                exercise_kcal = bc.values.get("exercise_energy_kcal", exercise_kcal)
                exercise_intensity = bc.values.get("exercise_intensity", exercise_intensity)
                muscle_fatigue = bc.values.get("muscle_fatigue", muscle_fatigue)
            elif bc.name == "cellular_metabolic_modifiers":
                cellular_ins_mod = bc.values.get("insulin_sensitivity_modifier", cellular_ins_mod)
                inflammation = bc.values.get("systemic_inflammation_index", inflammation)
            elif bc.name == "hepatic_body_composition":
                liver_fat_pct = bc.values.get("liver_fat_pdff_pct", liver_fat_pct)
                body_mass_kg = bc.values.get("body_mass_kg", body_mass_kg)

        exercise_kcal = clamp(exercise_kcal, 0.0, 20000.0)
        exercise_intensity = clamp(exercise_intensity, 0.0, 2.0)
        muscle_fatigue = clamp(muscle_fatigue, 0.0, 1.0)
        cellular_ins_mod = clamp(cellular_ins_mod, 0.1, 5.0)
        inflammation = clamp(inflammation, 0.0, 1.0)
        liver_fat_pct = clamp(liver_fat_pct, 0.0, 80.0)
        body_mass_kg = clamp(body_mass_kg, 25.0, 300.0)

        prev_glucose = state.get_metric(
            ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", self._params["baseline_fasting_glucose_mg_dl"]
        )
        prev_glycogen = state.get_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", 0.8)

        # --- Hepatic PDFF, Cellular, Sleep, Stress, Microbiome & Exercise Insulin Sensitivity ---
        delta_pdff = max(0.0, liver_fat_pct - 5.0)
        hepatic_ir_factor = 1.0 / (1.0 + 0.035 * delta_pdff)
        infl_ir_factor = 1.0 / (1.0 + 0.35 * max(0.0, inflammation - 0.2))
        sleep_ir_factor = 1.0 - min(0.28, max(0.0, 7.0 - sleep_h) * 0.075)
        stress_ir_factor = 1.0 - min(0.20, max(0.0, stress - 0.3) * 0.25)
        microbiome_factor = 0.92 + 0.08 * self._params["microbiome_diversity_index"]

        acute_ex_si_boost = min(
            0.28,
            (max(0.0, exercise_kcal) / 1200.0) * 0.22
            + 0.06 * min(1.5, exercise_intensity) * min(1.0, ex_min / 45.0),
        )
        effective_si = clamp(
            self._params["insulin_sensitivity_index"]
            * cellular_ins_mod
            * hepatic_ir_factor
            * infl_ir_factor
            * sleep_ir_factor
            * stress_ir_factor
            * microbiome_factor
            * (1.0 + acute_ex_si_boost),
            0.30,
            2.20,
        )

        # --- Mass-Conserving Gamma-2 Meal Glucose Appearance Kernel R_a(t) ---
        v_g_dl = 1.8 * max(40.0, body_mass_kg)  # Glucose distribution volume (dL)
        f_bioavail = 0.85
        tau_m = 35.0 * (0.85 + 0.15 * self._params["microbiome_diversity_index"])  # min

        raw_meals = intervention.metadata.get("meals")
        meals: list[tuple[float, float]] = []
        if isinstance(raw_meals, list) and raw_meals:
            for item in raw_meals:
                if isinstance(item, dict) and "time_min" in item and "carbs_g" in item:
                    try:
                        tm = clamp(float(item["time_min"]), 0.0, 1440.0)
                        cg = clamp(float(item["carbs_g"]), 0.0, 2000.0)
                    except (TypeError, ValueError):
                        continue
                    meals.append((tm, cg))
        if not meals:
            meals = [
                (450.0, 0.28 * carbs),   # 07:30 Breakfast
                (750.0, 0.36 * carbs),   # 12:30 Lunch
                (1110.0, 0.36 * carbs),  # 18:30 Dinner
            ]

        meal_masses: list[tuple[float, float]] = [
            (t_k, (f_bioavail * d_k * 1000.0) / v_g_dl) for t_k, d_k in meals
        ]
        expected_ra_integral = sum(m_k for _, m_k in meal_masses)

        inv_tau_m_sq = 1.0 / (tau_m * tau_m)

        def _ra(t_min: float) -> float:
            total = 0.0
            for t_k, m_k in meal_masses:
                dt_m = t_min - t_k
                if dt_m > 0.0:
                    total += m_k * dt_m * inv_tau_m_sq * math.exp(-dt_m / tau_m)
            return total

        # --- Exercise GLUT4 Non-Insulin Uptake & 18-Hour Post-Exercise Sensitivity Tail ---
        if "exercise_start_min" in intervention.metadata:
            try:
                raw_start = intervention.metadata["exercise_start_min"]
                t_ex_start = clamp(float(raw_start), 0.0, 1440.0) if not isinstance(raw_start, bool) else 1020.0
            except (TypeError, ValueError):
                t_ex_start = 1020.0
        elif "exercise_hour" in intervention.metadata:
            try:
                raw_hr = intervention.metadata["exercise_hour"]
                t_ex_start = clamp(float(raw_hr) * 60.0, 0.0, 1440.0) if not isinstance(raw_hr, bool) else 1020.0
            except (TypeError, ValueError):
                t_ex_start = 1020.0
        else:
            t_ex_start = 1020.0  # 17:00
        t_ex_end = t_ex_start + ex_min
        ex_intensity_clamped = min(1.5, exercise_intensity)

        def _u_glut4(t_min: float, g_val: float) -> float:
            if ex_min > 0.0 and t_ex_start <= t_min <= t_ex_end:
                return 0.72 * ex_intensity_clamped * (1.0 + max(0.0, exercise_kcal) / 600.0) * (g_val / 90.0)
            return 0.0

        def _si_at(t_min: float) -> float:
            if ex_min > 0.0 and t_min > t_ex_start:
                tail = 0.16 * min(1.0, ex_min / 60.0) * ex_intensity_clamped * math.exp(-(t_min - t_ex_start) / 1080.0)
                return effective_si * (1.0 + tail)
            return effective_si

        # --- Bergman Minimal Model ODE (96 RK4 sub-steps at dt = 15.0 min over 24h) ---
        p1 = 0.028       # min^-1 (glucose effectiveness S_G)
        p2 = 0.025       # min^-1 (remote insulin action decay)
        si_nom = 5.0e-4  # min^-1 / (uU/mL)
        n_ins = 0.0926   # min^-1 (plasma insulin clearance)
        gamma_beta = 0.055  # (uU/mL)/(mg/dL*min)

        g_base = clamp(
            self._params["baseline_fasting_glucose_mg_dl"] / (0.45 + 0.55 * effective_si)
            + 1.8 * max(0.0, 7.0 - sleep_h)
            + 5.5 * max(0.0, stress - 0.3)
            + 0.35 * delta_pdff,
            62.0,
            240.0,
        )
        i_base = clamp(7.2 / (effective_si**0.75), 3.0, 28.0)
        h_thresh = g_base - 2.0

        egp_excess = (
            0.028 * delta_pdff
            + 0.06 * max(0.0, 7.0 - sleep_h)
            + 0.12 * max(0.0, stress - 0.3)
        )

        def _bergman_rhs(t_min: float, y: list[float]) -> list[float]:
            g_val, x_val, i_val = y
            ra_t = _ra(t_min)
            u_ex = _u_glut4(t_min, g_val)
            egp_counter = 0.08 * max(0.0, 72.0 - g_val)
            p3_t = p2 * si_nom * _si_at(t_min)

            dg = -p1 * (g_val - g_base) - x_val * g_val + ra_t - u_ex + egp_excess + egp_counter
            dx = -p2 * x_val + p3_t * (i_val - i_base)
            incretin = 1.0 + 0.45 * min(1.0, ra_t / 1.5)
            di = gamma_beta * max(0.0, g_val - h_thresh) * incretin - n_ins * (i_val - i_base)
            return [dg, dx, di]

        g_init = clamp(0.65 * prev_glucose + 0.35 * g_base, 50.0, 350.0)
        raw_physio = intervention.metadata.get("physio_substeps_per_day")
        if raw_physio is not None and not isinstance(raw_physio, bool):
            try:
                f_val = float(raw_physio)
                req_sub = int(round(f_val)) if math.isfinite(f_val) else 96
            except (TypeError, ValueError, OverflowError):
                req_sub = 96
            req_clamped = max(1, min(288, req_sub))
            if req_clamped < 72:
                # Subdivide each macro physiological tick to guarantee Bergman RK4 stability (dt_min <= 20 min)
                sub_per_tick = max(1, math.ceil((1440.0 / req_clamped) / 20.0))
                n_steps = req_clamped * sub_per_tick
            else:
                n_steps = req_clamped
        else:
            n_steps = 96
        dt_min = 1440.0 / n_steps
        ts, ys = rk4_integrate(
            _bergman_rhs,
            0.0,
            [g_init, 0.0, i_base],
            dt_min,
            n_steps,
            bounds=[(40.0, 450.0), (0.0, 0.08), (1.0, 250.0)],
        )

        # Trapezoidal verification integral of R_a(t) over [0, 1440] min
        ra_vals = [_ra(t_v) for t_v in ts]
        ra_integral = 0.5 * dt_min * sum(ra_vals[k] + ra_vals[k + 1] for k in range(n_steps))

        g_series = [y[0] for y in ys[:n_steps]]
        i_series = [y[2] for y in ys[:n_steps]]

        # Morning pre-breakfast fasting window (06:00-07:00 => 360 <= t < 420 min)
        fasting_indices = [k for k in range(n_steps) if 360.0 <= ts[k] < 420.0]
        if not fasting_indices:
            fasting_indices = [min(n_steps - 1, int(round(6.0 * n_steps / 24.0)))]
        fasting_raw = sum(g_series[k] for k in fasting_indices) / len(fasting_indices)
        fasting_glucose = clamp(0.55 * prev_glucose + 0.45 * fasting_raw, 40.0, 450.0)
        fasting_insulin = sum(i_series[k] for k in fasting_indices) / len(fasting_indices)

        postprandial_peak = max(g_series)
        glucose_nadir = min(g_series)
        cgm_mean = sum(g_series) / len(g_series)
        tir_70_180 = 100.0 * sum(1 for g in g_series if 70.0 <= g <= 180.0) / len(g_series)
        g_var = sum((g - cgm_mean) ** 2 for g in g_series) / len(g_series)
        glucose_cv_pct = 100.0 * math.sqrt(g_var) / max(cgm_mean, 1.0)
        homa_ir_proxy = (fasting_glucose * fasting_insulin) / 405.0

        # Glycogen dynamics & ADAG HbA1c moving proxy
        glycogen_used = min(0.55, max(0.0, exercise_kcal) / 1800.0)
        glycogen_repl = min(0.60, (carbs / 320.0) * 0.45)
        glycogen = clamp(prev_glycogen - glycogen_used + glycogen_repl, 0.05, 1.0)

        estimated_hba1c = 0.92 * self._params["hba1c_pct"] + 0.08 * ((cgm_mean + 46.7) / 28.7)

        hrv_ms = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 65.0)
        recovery_score = clamp(
            50.0 + 1.0 * (hrv_ms - 62.0) - 18.0 * muscle_fatigue + 8.0 * (sleep_h - 7.0),
            0.0,
            100.0,
        )

        # Round consistently preserving nadir <= mean <= peak
        nadir_r = round(glucose_nadir, 2)
        mean_r = round(cgm_mean, 2)
        peak_r = round(max(postprandial_peak, mean_r), 2)
        nadir_r = min(nadir_r, mean_r)

        g_epi = max(1.5, self._param_stds["baseline_fasting_glucose_mg_dl"] * 0.5)
        g_ale = max(2.0, 0.035 * fasting_glucose)
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "fasting_glucose_mg_dl",
            round(fasting_glucose, 2),
            self.make_uncertainty_bounds(
                fasting_glucose, epistemic_std=g_epi, aleatoric_std=g_ale, min_val=40.0, max_val=450.0, decimals=2
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", peak_r)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "estimated_hba1c_pct", round(estimated_hba1c, 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio", round(glycogen, 4))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "recovery_score", round(recovery_score, 1))
        # Canonical Pillar 2 metabolic metrics
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "cgm_mean_glucose_mg_dl",
            mean_r,
            self.make_uncertainty_bounds(
                mean_r, epistemic_std=g_epi, aleatoric_std=max(2.5, 0.04 * mean_r), min_val=40.0, max_val=450.0, decimals=2
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "glucose_tir_70_180_pct", round(tir_70_180, 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "glucose_cv_pct", round(glucose_cv_pct, 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl", nadir_r)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "homa_ir_proxy", round(homa_ir_proxy, 3))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si", round(effective_si, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        glucose_24h = [
            round(g_series[min(n_steps - 1, int(round(h * n_steps / 24.0)))], 2)
            for h in range(24)
        ]
        insulin_24h = [
            round(i_series[min(n_steps - 1, int(round(h * n_steps / 24.0)))], 2)
            for h in range(24)
        ]
        self._set_step_telemetry(
            {
                "hours": list(range(24)),
                "glucose_mg_dl_24h": glucose_24h,
                "insulin_uu_ml_24h": insulin_24h,
                "ra_integral_mg_dl": round(ra_integral, 3),
                "expected_ra_integral_mg_dl": round(expected_ra_integral, 3),
                "bergman_si_per_min_uu_ml": round(si_nom * effective_si, 7),
                "fasting_insulin_uu_ml": round(fasting_insulin, 2),
                "rk4_substeps_used": n_steps,
                "rk4_dt_min": round(dt_min, 3),
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        return EngineStepResult(state=next_state, emitted_boundaries=())
