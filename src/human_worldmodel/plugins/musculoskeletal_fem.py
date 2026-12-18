"""Musculoskeletal Biomechanics (Banister/Hill/OpenSim) & Continuum Tissue FEM (Miner/Wolff/FEBio) Plugins."""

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
from human_worldmodel.coupling.numerics import clamp, ensure_finite
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation

MUSCLE_GROUPS: tuple[str, ...] = (
    "quadriceps",
    "hamstrings",
    "glutes",
    "erector_spinae",
    "core",
    "pectorals",
    "deltoids",
)

# (aerobic_weight, resistance_weight, postural_baseline)
_MUSCLE_GROUP_WEIGHTS: dict[str, tuple[float, float, float]] = {
    "quadriceps": (0.85, 0.92, 0.12),
    "hamstrings": (0.78, 0.80, 0.10),
    "glutes": (0.80, 0.90, 0.12),
    "erector_spinae": (0.35, 0.85, 0.22),
    "core": (0.45, 0.75, 0.20),
    "pectorals": (0.22, 0.65, 0.08),
    "deltoids": (0.28, 0.70, 0.10),
}


class MusculoskeletalBiomechanicsPlugin(BioPlugin):
    """Full-body musculoskeletal inverse dynamics, Banister fitness-fatigue & Hill force-capacity plugin."""

    metadata = BioPluginMetadata(
        plugin_id="bio.musculoskeletal",
        name="Musculoskeletal Biomechanics (OpenSim / MyoSuite / OpenCap)",
        version="0.3.0",
        body_system_ids=("musculoskeletal",),
        scale=ScaleLevel.MUSCULOSKELETAL,
        execution_order=40,
        supported_modalities=("mri", "dexa", "mocap", "semg", "wearable"),
        native_python_packages=("opensim", "myosuite", "mujoco"),
        native_cli_tools=("opensim-cmd",),
        description=(
            "Computes joint reaction forces (knee, lumbar L4-L5), Banister fitness-fatigue dynamics, "
            "Hill-type muscle force capacity, regional fatigue maps, and muscular metabolic demand."
        ),
        temporal_tier=2,
        substep_dt_seconds=None,
        fidelity_basis="calibrated_biophysical",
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
                updated[obs.metric] = self._update_param(
                    "body_mass_kg", obs.value, obs.measurement_std or 0.4, min_val=30.0, max_val=200.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L1)
            elif obs.metric == "muscle_capacity_index":
                updated[obs.metric] = self._update_param(
                    "muscle_capacity_index", obs.value, obs.measurement_std or 0.05, min_val=0.4, max_val=2.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)
            elif obs.metric == "gait_efficiency":
                updated[obs.metric] = self._update_param(
                    "gait_efficiency", obs.value, obs.measurement_std or 0.04, min_val=0.6, max_val=1.4
                )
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
        fem_lumbar_dmg = 0.0
        fem_knee_dmg = 0.0
        fem_injury_risk = 0.0

        for bc in incoming_boundaries:
            if bc.name == "anatomical_geometry_priors":
                mass = ensure_finite(bc.values.get("body_mass_kg", mass), mass)
                bc_mcap = ensure_finite(bc.values.get("muscle_capacity_index", muscle_cap), muscle_cap)
                muscle_cap = 0.5 * muscle_cap + 0.5 * bc_mcap
            elif bc.name == "neural_motor_drive":
                neural_drive = ensure_finite(bc.values.get("neural_drive_efficiency", neural_drive), neural_drive)
                asymmetry = ensure_finite(bc.values.get("semg_bilateral_symmetry", asymmetry), asymmetry)
            elif bc.name == "cellular_anabolic_modifiers":
                mps_mod = ensure_finite(bc.values.get("mps_rate_modifier", mps_mod), mps_mod)
            elif bc.name == "structural_remodeling_feedback":
                fem_lumbar_dmg = ensure_finite(
                    bc.values.get("lumbar_micro_damage_index", fem_lumbar_dmg), fem_lumbar_dmg
                )
                fem_knee_dmg = ensure_finite(
                    bc.values.get("knee_cartilage_damage_index", fem_knee_dmg), fem_knee_dmg
                )
                fem_injury_risk = ensure_finite(
                    bc.values.get("structural_injury_risk_index", fem_injury_risk), fem_injury_risk
                )

        mass = clamp(mass, 25.0, 300.0)
        muscle_cap = clamp(muscle_cap, 0.3, 2.5)
        neural_drive = clamp(neural_drive, 0.3, 1.5)
        asymmetry = clamp(asymmetry, 0.2, 1.0)
        mps_mod = clamp(mps_mod, 0.4, 2.0)
        fem_lumbar_dmg = clamp(fem_lumbar_dmg, 0.0, 1.0)
        fem_knee_dmg = clamp(fem_knee_dmg, 0.0, 1.0)
        fem_injury_risk = clamp(fem_injury_risk, 0.0, 1.0)

        max_tissue_dmg = max(fem_lumbar_dmg, fem_knee_dmg)
        damage_guard = clamp(1.0 - 0.25 * max_tissue_dmg - 0.08 * max(0.0, fem_injury_risk - 0.5), 0.70, 1.0)

        prev_fatigue = clamp(
            ensure_finite(state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15), 0.15),
            0.0,
            1.0,
        )
        prev_cum_load = max(
            0.0,
            ensure_finite(state.get_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", 0.0), 0.0),
        )
        prev_fitness = clamp(
            ensure_finite(state.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index", 0.35), 0.35),
            0.0,
            2.0,
        )
        prev_ban_fatigue = clamp(
            ensure_finite(state.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index", 0.12), 0.12),
            0.0,
            2.0,
        )

        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int = clamp(intervention.exercise_intensity, 0.0, 2.0)
        res_bw = clamp(intervention.resistance_load_bw, 0.0, 10.0)
        sleep_h = clamp(intervention.sleep_hours, 0.0, 24.0)
        protein = clamp(intervention.protein_grams, 0.0, 500.0)

        # Mechanical joint reaction forces & metabolic demand
        asymmetry_load_factor = 1.0 + max(0.0, 1.0 - asymmetry) * 1.4
        peak_knee_jrf_bw = (1.2 + 2.4 * ex_int + 1.8 * res_bw) * asymmetry_load_factor
        peak_lumbar_comp_n = mass * 9.81 * (0.65 + 1.9 * res_bw + 0.9 * ex_int)

        met_equiv = (1.5 + 9.5 * ex_int + 2.5 * res_bw) / max(0.4, self._params["gait_efficiency"])
        exercise_kcal = met_equiv * mass * (ex_min / 60.0)

        # Acute muscle fatigue & cumulative load
        sleep_rec = clamp(sleep_h / 7.5, 0.4, 1.2)
        protein_rec = clamp(protein / max(1.0, 1.4 * mass), 0.7, 1.2)
        damage_fatigue_mult = 1.0 + 0.35 * max_tissue_dmg
        fatigue_gain = (
            (ex_min / 60.0)
            * (0.28 * ex_int + 0.22 * res_bw)
            * damage_fatigue_mult
            / max(0.3, muscle_cap * neural_drive)
        )
        fatigue_decay = 0.35 * sleep_rec * protein_rec * mps_mod * days
        muscle_fatigue = clamp(prev_fatigue + fatigue_gain - fatigue_decay, 0.0, 1.0)
        cumulative_load = prev_cum_load + peak_knee_jrf_bw * ex_min

        # Banister Fitness-Fatigue Impulse-Response ODE (exact exponential integration)
        tau1_days = 42.0
        tau2_days = clamp(7.0 / max(0.45, sleep_rec * protein_rec * mps_mod), 4.5, 12.0)
        k1_eff = 0.035 * protein_rec * mps_mod
        k2_eff = 0.16 * damage_fatigue_mult / max(0.5, muscle_cap)

        w_step = (ex_min / 60.0) * (0.65 * ex_int + 0.55 * res_bw)
        w_rate = w_step / days

        decay1 = math.exp(-days / tau1_days)
        decay2 = math.exp(-days / tau2_days)
        banister_fitness = clamp(
            prev_fitness * decay1 + k1_eff * tau1_days * w_rate * (1.0 - decay1),
            0.0,
            2.0,
        )
        banister_fatigue = clamp(
            prev_ban_fatigue * decay2 + k2_eff * tau2_days * w_rate * (1.0 - decay2),
            0.0,
            2.0,
        )
        neuromuscular_readiness = clamp(
            0.58
            + 0.45 * banister_fitness
            - 0.42 * banister_fatigue
            + 0.18 * (neural_drive - 0.85)
            + 0.08 * (sleep_rec - 1.0)
            - 0.12 * max_tissue_dmg,
            0.05,
            1.0,
        )

        # Hill-Type Muscle Force-Capacity Scaling
        l_tilde = 1.0 - 0.06 * muscle_fatigue
        f_l = math.exp(-((l_tilde - 1.0) ** 2) / (2.0 * (0.45**2)))
        v_tilde = clamp(0.18 * ex_int * (1.0 - 0.40 * min(1.0, res_bw)), 0.0, 0.35)
        a_hill = 0.25
        f_v = (1.0 - v_tilde) / (1.0 + v_tilde / a_hill)
        a_neural = clamp(neural_drive, 0.50, 1.15)
        alpha_fat = 0.40
        hill_force_capacity_ratio = clamp(
            muscle_cap * f_l * f_v * a_neural * (1.0 - alpha_fat * muscle_fatigue) * damage_guard,
            0.20,
            1.60,
        )

        # 7-Muscle-Group Activation/Fatigue Map & 24-pt muscle_activation waveform
        raw_ep_sub = intervention.metadata.get("episode_substep_count", 1)
        try:
            episode_substeps = clamp(
                float(raw_ep_sub) if not isinstance(raw_ep_sub, bool) else 1.0, 1.0, 100.0
            )
        except (TypeError, ValueError):
            episode_substeps = 1.0
        episode_ex_min = min(1440.0, ex_min * episode_substeps)
        group_activation: dict[str, float] = {}
        group_fatigue: dict[str, float] = {}
        exercise_scale = min(1.0, episode_ex_min / 45.0) if episode_ex_min > 0 else 0.0
        for grp, (w_aero, w_res, w_post) in _MUSCLE_GROUP_WEIGHTS.items():
            active_drive = exercise_scale * (w_aero * min(1.5, ex_int) + w_res * min(1.5, res_bw) * 0.65)
            act = clamp((w_post + active_drive) * min(1.05, a_neural), 0.04, 1.0)
            fat = clamp(muscle_fatigue * (0.55 + 0.65 * act) * asymmetry_load_factor, 0.0, 1.0)
            group_activation[grp] = round(act, 4)
            group_fatigue[grp] = round(fat, 4)

        mean_active = sum(group_activation.values()) / len(group_activation)
        raw_ex_hr = intervention.metadata.get("exercise_hour", 17.0)
        try:
            exercise_hour = clamp(
                float(raw_ex_hr) if not isinstance(raw_ex_hr, bool) else 17.0, 0.0, 23.99
            )
        except (TypeError, ValueError):
            exercise_hour = 17.0
        sigma_h = max(0.65, episode_ex_min / 60.0)
        wake_hour = 7.0
        sleep_dur = clamp(sleep_h, 1.0, 14.0)
        activation_24h: list[float] = []
        for h in range(24):
            dist_to_wake = (wake_hour - float(h)) % 24.0
            is_sleep = dist_to_wake > 0.0 and dist_to_wake <= sleep_dur
            base = 0.06 if is_sleep else (0.14 + 0.04 * math.sin(math.pi * max(0.0, float(h) - 7.0) / 16.0))
            burst = 0.0
            if episode_ex_min > 0:
                dh = min(abs(h - exercise_hour), 24.0 - abs(h - exercise_hour))
                burst = max(0.0, mean_active - base) * math.exp(-0.5 * (dh / sigma_h) ** 2)
            activation_24h.append(round(clamp(base + burst, 0.04, 1.0), 4))

        self._set_step_telemetry(
            {
                "muscle_group_activation": group_activation,
                "muscle_group_fatigue": group_fatigue,
                "muscle_activation_24h": activation_24h,
                "hill_factors": {
                    "f_L": round(f_l, 4),
                    "f_V": round(f_v, 4),
                    "a_neural": round(a_neural, 4),
                    "damage_guard": round(damage_guard, 4),
                },
                "banister_tau_days": {"tau1": tau1_days, "tau2": round(tau2_days, 3)},
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        rel_epi = 0.035 if self.fidelity.rank >= 3 else 0.07
        rel_ale = 0.025
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_knee_jrf_bw",
            round(peak_knee_jrf_bw, 3),
            self.make_uncertainty_bounds(
                peak_knee_jrf_bw,
                epistemic_std=peak_knee_jrf_bw * rel_epi,
                aleatoric_std=peak_knee_jrf_bw * rel_ale,
                min_val=0.0,
                decimals=3,
            ),
        )
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_lumbar_l4_l5_compression_n",
            round(peak_lumbar_comp_n, 1),
            self.make_uncertainty_bounds(
                peak_lumbar_comp_n,
                epistemic_std=peak_lumbar_comp_n * rel_epi,
                aleatoric_std=peak_lumbar_comp_n * rel_ale,
                min_val=0.0,
                decimals=1,
            ),
        )
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", round(muscle_fatigue, 4))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", round(exercise_kcal, 1))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", round(cumulative_load, 2))
        # Canonical Pillar 2 musculoskeletal metrics
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index", round(banister_fitness, 4))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index", round(banister_fatigue, 4))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness", round(neuromuscular_readiness, 4))
        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL, "hill_force_capacity_ratio", round(hill_force_capacity_ratio, 4)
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
                    "exercise_minutes": ex_min,
                    "resistance_load_bw": res_bw,
                    "hill_force_capacity_ratio": hill_force_capacity_ratio,
                },
                units={
                    "peak_knee_jrf_bw": "BW",
                    "peak_lumbar_l4_l5_compression_n": "N",
                    "exercise_minutes": "min",
                    "resistance_load_bw": "BW",
                    "hill_force_capacity_ratio": "ratio",
                },
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="muscular_metabolic_demand",
                values={
                    "exercise_energy_kcal": exercise_kcal,
                    "muscle_fatigue": muscle_fatigue,
                    "exercise_intensity": ex_int,
                },
                units={"exercise_energy_kcal": "kcal", "muscle_fatigue": "ratio", "exercise_intensity": "0-1"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)


class TissueFEMPlugin(BioPlugin):
    """Continuum tissue stress-strain, Miner/Weibull micro-damage & Wolff's law bone remodeling plugin."""

    metadata = BioPluginMetadata(
        plugin_id="bio.tissue_fem",
        name="Continuum Tissue Mechanics & Remodeling (FEBio FEM)",
        version="0.3.0",
        body_system_ids=("musculoskeletal",),
        scale=ScaleLevel.TISSUE_FEM,
        execution_order=50,
        supported_modalities=("mri", "dexa"),
        native_python_packages=("febio",),
        native_cli_tools=("febio4", "febio3"),
        description=(
            "Consumes musculoskeletal joint loads and MRI/DEXA geometry to compute L4-L5 disc "
            "von Mises stress, knee articular cartilage strain, Miner/Weibull cumulative tissue "
            "micro-damage, and Wolff's law bone remodeling stimulus."
        ),
        temporal_tier=2,
        substep_dt_seconds=None,
        fidelity_basis="calibrated_biophysical",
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
                updated[obs.metric] = self._update_param(
                    "bone_density_t_score", obs.value, obs.measurement_std or 0.15, min_val=-4.5, max_val=4.0
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)
            elif obs.metric == "disc_area_mm2":
                updated[obs.metric] = self._update_param(
                    "disc_area_mm2", obs.value, obs.measurement_std or 45.0, min_val=700.0, max_val=2600.0
                )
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
        days = max(dt_seconds / 86400.0, 1e-6)

        lumbar_n = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_lumbar_l4_l5_compression_n", 650.0)
        knee_bw = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 1.5)
        exercise_minutes = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        sleep_h = clamp(intervention.sleep_hours, 0.0, 24.0)
        protein = clamp(intervention.protein_grams, 0.0, 500.0)
        t_score = self._params["bone_density_t_score"]
        disc_height_mm = 10.5
        inflammation = state.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.25)

        for bc in incoming_boundaries:
            if bc.name == "joint_reaction_peak_loads":
                lumbar_n = bc.values.get("peak_lumbar_l4_l5_compression_n", lumbar_n)
                knee_bw = bc.values.get("peak_knee_jrf_bw", knee_bw)
                exercise_minutes = bc.values.get("exercise_minutes", exercise_minutes)
            elif bc.name == "anatomical_tissue_geometry":
                t_score = bc.values.get("bone_density_t_score", t_score)
                disc_height_mm = bc.values.get("lumbar_l4_l5_disc_height_mm", disc_height_mm)

        lumbar_n = clamp(lumbar_n, 0.0, 100000.0)
        knee_bw = clamp(knee_bw, 0.0, 100.0)
        exercise_minutes = clamp(exercise_minutes, 0.0, 1440.0)
        t_score = clamp(t_score, -6.0, 6.0)
        disc_height_mm = clamp(disc_height_mm, 3.0, 25.0)
        inflammation = clamp(inflammation, 0.0, 1.0)

        fem_scale = state.scales.get(ScaleLevel.TISSUE_FEM.value, {})
        prev_t_score = fem_scale["bone_density_t_score"] if "bone_density_t_score" in fem_scale else t_score
        prev_lumbar_dmg = state.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index", 0.02)
        prev_knee_dmg = state.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index", 0.02)

        # Reduced-order FEBio stress/strain proxy (MPa = N / mm^2)
        height_stress_factor = max(0.8, 10.5 / max(disc_height_mm, 4.0))
        l4_l5_stress_mpa = (lumbar_n / max(400.0, self._params["disc_area_mm2"])) * 1.45 * height_stress_factor
        knee_cartilage_strain_pct = min(35.0, (knee_bw * 3.8) / max(0.3, self._params["cartilage_modulus_mpa"] / 12.0))

        # Miner's Rule / Weibull cumulative micro-damage vs biological repair ODE (exact analytical update)
        n_cycles_daily = max(10.0, (exercise_minutes / days) * 45.0)
        sleep_rec = clamp(sleep_h / 7.5, 0.4, 1.2)
        repair_mod = sleep_rec * max(0.35, 1.0 - 0.40 * inflammation)

        a_lumbar = 0.055 * (n_cycles_daily / 1000.0) * ((max(0.0, l4_l5_stress_mpa) / 4.2) ** 3.0)
        b_lumbar = 0.14 * repair_mod
        denom_l = max(a_lumbar + b_lumbar, 1e-8)
        eq_l = a_lumbar / denom_l
        lumbar_dmg = clamp(eq_l + (prev_lumbar_dmg - eq_l) * math.exp(-denom_l * days), 0.0, 1.0)

        a_knee = 0.050 * (n_cycles_daily / 1000.0) * ((max(0.0, knee_cartilage_strain_pct) / 30.0) ** 2.8)
        b_knee = 0.12 * repair_mod
        denom_k = max(a_knee + b_knee, 1e-8)
        eq_k = a_knee / denom_k
        knee_dmg = clamp(eq_k + (prev_knee_dmg - eq_k) * math.exp(-denom_k * days), 0.0, 1.0)

        # Wolff's Law / Frost Mechanostat slow bone remodeling ODE
        ex_min_daily = exercise_minutes / days
        peak_strain_ue = 150.0 + 480.0 * max(0.0, knee_bw - 1.1) * min(1.2, 0.35 + ex_min_daily / 40.0)
        if peak_strain_ue < 200.0:
            phi_bone = -0.60 * (200.0 - peak_strain_ue) / 200.0
        elif peak_strain_ue <= 1500.0:
            phi_bone = 0.05 * (peak_strain_ue - 850.0) / 650.0
        elif peak_strain_ue <= 3000.0:
            protein_support = clamp(protein / 100.0, 0.7, 1.15)
            phi_bone = ((peak_strain_ue - 1500.0) / 1500.0) * protein_support
        else:
            phi_bone = 1.0 - 1.40 * min(1.5, (peak_strain_ue - 3000.0) / 1500.0)

        bone_remodeling_stimulus = clamp(phi_bone, -1.0, 1.0)
        k_bone_per_day = 0.0012
        next_t_score = clamp(prev_t_score + k_bone_per_day * bone_remodeling_stimulus * days, -4.5, 4.0)

        # Composite structural injury risk integrating acute load and cumulative micro-damage
        bone_safety_factor = max(0.5, 1.0 + 0.15 * next_t_score)
        acute_risk = ((l4_l5_stress_mpa / 3.8) + (knee_cartilage_strain_pct / 30.0)) / (2.0 * bone_safety_factor)
        damage_risk = 0.55 * lumbar_dmg + 0.45 * knee_dmg
        injury_risk = clamp(0.78 * acute_risk + 0.22 * damage_risk, 0.02, 1.0)

        stress_epi = l4_l5_stress_mpa * (0.06 if self.fidelity.rank >= 4 else 0.09)
        stress_ale = l4_l5_stress_mpa * 0.03
        next_state.set_metric(
            ScaleLevel.TISSUE_FEM,
            "l4_l5_disc_von_mises_mpa",
            round(l4_l5_stress_mpa, 3),
            self.make_uncertainty_bounds(
                l4_l5_stress_mpa, epistemic_std=stress_epi, aleatoric_std=stress_ale, min_val=0.0, decimals=3
            ),
        )
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_peak_strain_pct", round(knee_cartilage_strain_pct, 2))
        next_state.set_metric(
            ScaleLevel.TISSUE_FEM,
            "structural_injury_risk_index",
            round(injury_risk, 4),
            self.make_uncertainty_bounds(
                injury_risk, epistemic_std=0.04, aleatoric_std=0.02, min_val=0.0, max_val=1.0, decimals=4
            ),
        )
        # Canonical Pillar 2 tissue_fem metrics
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index", round(lumbar_dmg, 4))
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index", round(knee_dmg, 4))
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus", round(bone_remodeling_stimulus, 4))
        next_state.set_metric(ScaleLevel.TISSUE_FEM, "bone_density_t_score", round(next_t_score, 4))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", round(next_t_score, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "peak_bone_microstrain_ue": round(peak_strain_ue, 1),
                "lumbar_micro_damage_index": round(lumbar_dmg, 4),
                "knee_cartilage_damage_index": round(knee_dmg, 4),
                "bone_remodeling_stimulus": round(bone_remodeling_stimulus, 4),
                "bone_density_t_score": round(next_t_score, 4),
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        feedback = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="structural_remodeling_feedback",
                values={
                    "bone_density_t_score": next_t_score,
                    "structural_injury_risk_index": injury_risk,
                    "lumbar_micro_damage_index": lumbar_dmg,
                    "knee_cartilage_damage_index": knee_dmg,
                    "bone_remodeling_stimulus": bone_remodeling_stimulus,
                },
                units={
                    "bone_density_t_score": "T-score",
                    "structural_injury_risk_index": "0-1",
                    "lumbar_micro_damage_index": "0-1",
                    "knee_cartilage_damage_index": "0-1",
                    "bone_remodeling_stimulus": "-1..1",
                },
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=feedback)
