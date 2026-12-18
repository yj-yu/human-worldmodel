"""Multi-rate 4-tier co-simulation orchestrator routing boundary conditions across ScaleEngines."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import timedelta
import math
from typing import Any, Sequence

from human_worldmodel.core.state import (
    BoundaryCondition,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling.numerics import clamp, ensure_finite
from human_worldmodel.engines.base import ScaleEngine


@dataclass(frozen=True)
class SimulationStepRecord:
    """Recorded transition (s_t, a_t) -> s_{t+1} with exchanged cross-scale boundaries."""

    step_index: int
    intervention: Intervention
    state: WorldState
    boundaries_exchanged: tuple[BoundaryCondition, ...]


@dataclass(frozen=True)
class MultiRateConfig:
    """4-tier multi-rate temporal hierarchy configuration (docs/04)."""

    macro_dt_seconds: float = 86400.0
    physio_substeps_per_day: int = 24
    episode_substeps: int = 6
    remodeling_interval_days: int = 7
    enable_cross_step_feedback: bool = True

    def __post_init__(self) -> None:
        if (
            isinstance(self.macro_dt_seconds, bool)
            or not isinstance(self.macro_dt_seconds, (int, float))
            or not math.isfinite(float(self.macro_dt_seconds))
            or float(self.macro_dt_seconds) <= 0.0
        ):
            raise ValueError(
                f"macro_dt_seconds must be a finite number > 0, got {self.macro_dt_seconds!r}"
            )
        for field_name in (
            "physio_substeps_per_day",
            "episode_substeps",
            "remodeling_interval_days",
        ):
            val = getattr(self, field_name)
            if (
                isinstance(val, bool)
                or not isinstance(val, (int, float))
                or not math.isfinite(float(val))
                or float(val) < 1.0
            ):
                raise ValueError(
                    f"{field_name} must be a finite number >= 1, got {val!r}"
                )


@dataclass(frozen=True)
class IntraDayTelemetry:
    """24-point hourly intra-day physiological, neural, biomechanical, and cellular waveforms."""

    hours: tuple[float, ...]
    glucose_mg_dl: tuple[float, ...]
    insulin_uu_ml: tuple[float, ...]
    heart_rate_bpm: tuple[float, ...]
    systolic_bp_mmhg: tuple[float, ...]
    diastolic_bp_mmhg: tuple[float, ...]
    sleep_process_s: tuple[float, ...]
    circadian_process_c: tuple[float, ...]
    muscle_activation: tuple[float, ...]
    atp_flux: tuple[float, ...]

    def to_dict(self) -> dict[str, list[float]]:
        return {
            "hours": list(self.hours),
            "glucose_mg_dl": list(self.glucose_mg_dl),
            "insulin_uu_ml": list(self.insulin_uu_ml),
            "heart_rate_bpm": list(self.heart_rate_bpm),
            "systolic_bp_mmhg": list(self.systolic_bp_mmhg),
            "diastolic_bp_mmhg": list(self.diastolic_bp_mmhg),
            "sleep_process_s": list(self.sleep_process_s),
            "circadian_process_c": list(self.circadian_process_c),
            "muscle_activation": list(self.muscle_activation),
            "atp_flux": list(self.atp_flux),
        }


@dataclass(frozen=True)
class DetailedStepRecord:
    """Full multi-rate transition record with 24-pt intra-day waveforms and Tier 4 feedback."""

    step_index: int
    intervention: Intervention
    state: WorldState
    boundaries_exchanged: tuple[BoundaryCondition, ...]
    intraday_telemetry: IntraDayTelemetry
    feedback_boundaries: tuple[BoundaryCondition, ...] = field(default_factory=tuple)
    plugin_telemetry: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_simulation_record(self) -> SimulationStepRecord:
        return SimulationStepRecord(
            step_index=self.step_index,
            intervention=self.intervention,
            state=self.state,
            boundaries_exchanged=self.boundaries_exchanged,
        )


def _engine_temporal_tier(engine: ScaleEngine) -> int:
    meta = getattr(engine, "metadata", None)
    if meta is not None and hasattr(meta, "temporal_tier"):
        return int(meta.temporal_tier)
    scale = getattr(engine, "scale", ScaleLevel.PHYSIOLOGY)
    if scale == ScaleLevel.NEURAL:
        return 1
    if scale in (ScaleLevel.MUSCULOSKELETAL, ScaleLevel.TISSUE_FEM):
        return 2
    if scale == ScaleLevel.CELLULAR:
        return 4
    return 3


def _ensure_24pt(values: Sequence[float] | None, default_val: float) -> tuple[float, ...]:
    """Normalize/resample a numeric sequence to an exact 24-point finite float tuple."""
    if not values:
        v = ensure_finite(default_val, 0.0)
        return tuple(v for _ in range(24))
    cleaned = [ensure_finite(float(x), default_val) for x in values]
    n = len(cleaned)
    if n == 24:
        return tuple(cleaned)
    if n == 1:
        return tuple(cleaned[0] for _ in range(24))
    out: list[float] = []
    for h in range(24):
        pos = h * (n - 1) / 23.0
        lo = int(math.floor(pos))
        hi = min(n - 1, lo + 1)
        frac = pos - lo
        val = cleaned[lo] * (1.0 - frac) + cleaned[hi] * frac
        out.append(round(ensure_finite(val, default_val), 4))
    return tuple(out)


def _extract_series(
    plugin_telemetry: dict[str, dict[str, Any]],
    plugin_id: str,
    keys: tuple[str, ...],
) -> Sequence[float] | None:
    tdata = plugin_telemetry.get(plugin_id)
    if not isinstance(tdata, dict):
        return None
    for key in keys:
        seq = tdata.get(key)
        if isinstance(seq, (list, tuple)) and len(seq) > 0:
            return seq
    return None


class MultiscaleOrchestrator:
    """Executes registered ScaleEngines in sequence and passes boundary conditions across scales."""

    def __init__(self, engines: list[ScaleEngine]) -> None:
        if not engines:
            raise ValueError("At least one ScaleEngine must be registered.")
        self.engines = engines

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        *,
        dt_seconds: float = 86400.0,
    ) -> tuple[WorldState, tuple[BoundaryCondition, ...]]:
        if (
            isinstance(dt_seconds, bool)
            or not isinstance(dt_seconds, (int, float))
            or not math.isfinite(float(dt_seconds))
            or float(dt_seconds) <= 0.0
            or float(dt_seconds) > 3650.0 * 86400.0
        ):
            raise ValueError(
                f"dt_seconds must be a finite number in (0, {3650 * 86400}], got {dt_seconds!r}"
            )
        dt_f = float(dt_seconds)
        current = state.clone()
        current.timestamp = current.timestamp + timedelta(seconds=dt_f)
        current.provenance = []

        boundary_bus: list[BoundaryCondition] = []
        for engine in self.engines:
            relevant_inputs = [
                bc for bc in boundary_bus if bc.target_scale == engine.scale
            ]
            result = engine.step(
                state=current,
                intervention=intervention,
                incoming_boundaries=relevant_inputs,
                dt_seconds=dt_f,
            )
            current = result.state
            boundary_bus.extend(result.emitted_boundaries)

        return current, tuple(boundary_bus)

    def _step_tier2_episode(
        self,
        engine: ScaleEngine,
        current: WorldState,
        intervention: Intervention,
        relevant_inputs: list[BoundaryCondition],
        cfg: MultiRateConfig,
    ) -> tuple[WorldState, tuple[BoundaryCondition, ...], dict[str, Any]]:
        """Run Tier 2 fast exercise-episode sub-steps followed by rest-of-day recovery."""
        n_sub = max(1, int(round(cfg.episode_substeps)))
        ex_min_clean = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int_clean = clamp(intervention.exercise_intensity, 0.0, 2.0)
        res_bw_clean = clamp(intervention.resistance_load_bw, 0.0, 10.0)
        episode_seconds = min(ex_min_clean * 60.0, cfg.macro_dt_seconds * 0.5)
        dt_sub = episode_seconds / n_sub
        dt_rest = max(1.0, cfg.macro_dt_seconds - episode_seconds)

        raw_envs = [0.70 + 0.30 * math.sin(math.pi * (k + 0.5) / n_sub) for k in range(n_sub)]
        max_env = max(raw_envs) if raw_envs else 1.0
        norm_envs = [e / max_env for e in raw_envs]

        sub_state = current.clone()
        base_prov_len = len(sub_state.provenance)

        peak_knee = 0.0
        peak_lumbar = 0.0
        total_kcal = 0.0
        peak_knee_ub: UncertaintyBounds | None = None
        peak_lumbar_ub: UncertaintyBounds | None = None
        episode_telemetry: dict[str, Any] = {}
        peak_env_seen = -1.0

        for k in range(n_sub):
            env = norm_envs[k]
            sub_meta = dict(intervention.metadata)
            sub_meta["episode_substep_index"] = k
            sub_meta["episode_substep_count"] = n_sub
            sub_intervention = Intervention(
                exercise_minutes=ex_min_clean / n_sub,
                exercise_intensity=ex_int_clean * env,
                resistance_load_bw=res_bw_clean * env,
                sleep_hours=intervention.sleep_hours,
                carbohydrate_grams=intervention.carbohydrate_grams,
                protein_grams=intervention.protein_grams,
                stress_index=intervention.stress_index,
                metadata=sub_meta,
            )
            res = engine.step(
                state=sub_state,
                intervention=sub_intervention,
                incoming_boundaries=relevant_inputs,
                dt_seconds=dt_sub,
            )
            sub_state = res.state
            sub_knee = sub_state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 0.0)
            sub_lumbar = sub_state.get_metric(
                ScaleLevel.MUSCULOSKELETAL, "peak_lumbar_l4_l5_compression_n", 0.0
            )
            sub_kcal = sub_state.get_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", 0.0)

            if sub_knee >= peak_knee:
                peak_knee = sub_knee
                peak_knee_ub = sub_state.uncertainty.get("musculoskeletal.peak_knee_jrf_bw")
            if sub_lumbar >= peak_lumbar:
                peak_lumbar = sub_lumbar
                peak_lumbar_ub = sub_state.uncertainty.get("musculoskeletal.peak_lumbar_l4_l5_compression_n")
            total_kcal += sub_kcal

            if env >= peak_env_seen:
                peak_env_seen = env
                t_sub = getattr(engine, "last_step_telemetry", None)
                if isinstance(t_sub, dict) and t_sub:
                    episode_telemetry = dict(t_sub)

        # Rest-of-day recovery phase
        rest_intervention = Intervention(
            exercise_minutes=0.0,
            exercise_intensity=0.0,
            resistance_load_bw=0.0,
            sleep_hours=intervention.sleep_hours,
            carbohydrate_grams=intervention.carbohydrate_grams,
            protein_grams=intervention.protein_grams,
            stress_index=intervention.stress_index,
            metadata=dict(intervention.metadata),
        )
        rest_res = engine.step(
            state=sub_state,
            intervention=rest_intervention,
            incoming_boundaries=relevant_inputs,
            dt_seconds=dt_rest,
        )
        final_state = rest_res.state

        # Collapse duplicate provenance entries added during episode sub-stepping
        if len(final_state.provenance) > base_prov_len + 1:
            last_entry = final_state.provenance[-1]
            final_state.provenance = final_state.provenance[:base_prov_len] + [last_entry]

        # Restore episode-aggregated peak loads & total energy expenditure onto WorldState
        final_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_knee_jrf_bw",
            round(peak_knee, 3),
            peak_knee_ub,
        )
        final_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "peak_lumbar_l4_l5_compression_n",
            round(peak_lumbar, 1),
            peak_lumbar_ub,
        )
        final_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "exercise_energy_kcal",
            round(total_kcal, 1),
        )

        # Update emitted boundaries with episode peaks & total kcal
        updated_boundaries: list[BoundaryCondition] = []
        for bc in rest_res.emitted_boundaries:
            vals = dict(bc.values)
            if bc.name == "joint_reaction_peak_loads":
                vals["peak_knee_jrf_bw"] = peak_knee
                vals["peak_lumbar_l4_l5_compression_n"] = peak_lumbar
                vals["exercise_minutes"] = ex_min_clean
                vals["resistance_load_bw"] = res_bw_clean
            elif bc.name == "muscular_metabolic_demand":
                vals["exercise_energy_kcal"] = total_kcal
                vals["exercise_intensity"] = ex_int_clean
            updated_boundaries.append(
                BoundaryCondition(
                    source_engine=bc.source_engine,
                    target_scale=bc.target_scale,
                    name=bc.name,
                    values=vals,
                    units=dict(bc.units),
                )
            )

        # Merge active-episode activation map/waveform & worked-muscle regional fatigue with end-of-day fatigue
        rest_telemetry = getattr(engine, "last_step_telemetry", None)
        merged_telemetry: dict[str, Any] = dict(rest_telemetry) if isinstance(rest_telemetry, dict) else {}
        if episode_telemetry:
            for k in ("muscle_group_activation", "muscle_activation_24h", "hill_factors"):
                if k in episode_telemetry:
                    merged_telemetry[k] = episode_telemetry[k]
            ep_act = episode_telemetry.get("muscle_group_activation")
            if isinstance(ep_act, dict) and ep_act:
                final_fatigue = final_state.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.15)
                asymmetry = 1.0
                for bc in relevant_inputs:
                    if bc.name == "neural_motor_drive":
                        asymmetry = bc.values.get("semg_bilateral_symmetry", asymmetry)
                asymmetry_load_factor = 1.0 + max(0.0, 1.0 - asymmetry) * 1.4
                merged_telemetry["muscle_group_fatigue"] = {
                    str(grp): round(
                        clamp(final_fatigue * (0.55 + 0.65 * float(act)) * asymmetry_load_factor, 0.0, 1.0),
                        4,
                    )
                    for grp, act in ep_act.items()
                }
            elif "muscle_group_fatigue" in episode_telemetry:
                merged_telemetry["muscle_group_fatigue"] = episode_telemetry["muscle_group_fatigue"]
        merged_telemetry["episode_substeps_run"] = n_sub

        return final_state, tuple(updated_boundaries), merged_telemetry

    def _assemble_intraday_telemetry(
        self,
        state: WorldState,
        intervention: Intervention,
        plugin_telemetry: dict[str, dict[str, Any]],
    ) -> IntraDayTelemetry:
        """Assemble the canonical 24-pt IntraDayTelemetry from plugin outputs or safe fallbacks."""
        hours = tuple(float(h) for h in range(24))

        # 1. Glucose & Insulin (bio.metabolic_hepatic)
        fasting_g = state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 92.0)
        peak_g = state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", fasting_g + 35.0)
        raw_g = _extract_series(
            plugin_telemetry,
            "bio.metabolic_hepatic",
            ("glucose_mg_dl_24h", "glucose_mg_dl", "glucose_24h"),
        )
        if raw_g is None:
            meal_hours = (8.5, 13.5, 19.5)
            amp = max(5.0, peak_g - fasting_g)
            raw_g = [
                round(
                    fasting_g
                    + amp * max(math.exp(-0.5 * ((float(h) - mh) / 1.3) ** 2) for mh in meal_hours),
                    2,
                )
                for h in range(24)
            ]
        glucose_24 = _ensure_24pt(raw_g, fasting_g)

        raw_ins = _extract_series(
            plugin_telemetry,
            "bio.metabolic_hepatic",
            ("insulin_uu_ml_24h", "insulin_uu_ml", "insulin_24h"),
        )
        if raw_ins is None:
            raw_ins = [round(clamp(7.0 + 0.45 * max(0.0, g - fasting_g), 2.0, 120.0), 2) for g in glucose_24]
        insulin_24 = _ensure_24pt(raw_ins, 7.5)

        # 2. Heart Rate, SBP & DBP (bio.cardiovascular)
        rhr = state.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", 58.0)
        sbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0)
        dbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", round(max(45.0, sbp * 0.64), 1))
        raw_ex_hr = intervention.metadata.get("exercise_hour", 17.0)
        try:
            ex_hour = clamp(
                float(raw_ex_hr) if not isinstance(raw_ex_hr, bool) else 17.0, 0.0, 23.99
            )
        except (TypeError, ValueError):
            ex_hour = 17.0
        ex_min_clean = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int_clean = clamp(intervention.exercise_intensity, 0.0, 2.0)
        res_bw_clean = clamp(intervention.resistance_load_bw, 0.0, 10.0)

        raw_hr = _extract_series(
            plugin_telemetry,
            "bio.cardiovascular",
            ("heart_rate_bpm_24h", "heart_rate_bpm", "heart_rate_24h"),
        )
        if raw_hr is None:
            raw_hr = [
                round(
                    clamp(
                        rhr * (1.0 + 0.08 * math.cos(2.0 * math.pi * (float(h) - 15.0) / 24.0))
                        + (
                            55.0 * ex_int_clean * math.exp(-0.5 * ((float(h) - ex_hour) / 1.0) ** 2)
                            if ex_min_clean > 0
                            else 0.0
                        ),
                        34.0,
                        210.0,
                    ),
                    2,
                )
                for h in range(24)
            ]
        hr_24 = _ensure_24pt(raw_hr, rhr)

        raw_sbp = _extract_series(
            plugin_telemetry,
            "bio.cardiovascular",
            ("systolic_bp_mmhg_24h", "systolic_bp_mmhg", "systolic_bp_24h"),
        )
        if raw_sbp is None:
            raw_sbp = [
                round(sbp * (0.91 if 1 <= h <= 5 else (1.0 + 0.03 * math.cos(2.0 * math.pi * (float(h) - 15.0) / 24.0))), 1)
                for h in range(24)
            ]
        sbp_24 = _ensure_24pt(raw_sbp, sbp)

        raw_dbp = _extract_series(
            plugin_telemetry,
            "bio.cardiovascular",
            ("diastolic_bp_mmhg_24h", "diastolic_bp_mmhg", "diastolic_bp_24h"),
        )
        if raw_dbp is None:
            raw_dbp = [
                round(min(sbp_24[h] - 10.0, dbp * (0.92 if 1 <= h <= 5 else 1.0)), 1)
                for h in range(24)
            ]
        dbp_24 = _ensure_24pt(raw_dbp, dbp)

        # 3. Sleep Process S & Circadian Process C (bio.neural_brain)
        raw_s = _extract_series(
            plugin_telemetry,
            "bio.neural_brain",
            ("sleep_process_s_24h", "sleep_process_s"),
        )
        if raw_s is None:
            s_cur = state.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s", 0.45)
            raw_s = []
            for h in range(24):
                if h < 7:
                    s_cur = 0.05 + (s_cur - 0.05) * math.exp(-1.0 / 4.2)
                else:
                    s_cur = 1.0 - (1.0 - s_cur) * math.exp(-1.0 / 18.2)
                raw_s.append(round(s_cur, 4))
        sleep_s_24 = _ensure_24pt(raw_s, 0.45)

        raw_c = _extract_series(
            plugin_telemetry,
            "bio.neural_brain",
            ("circadian_process_c_24h", "circadian_process_c"),
        )
        if raw_c is None:
            raw_c = [
                round(0.5 + 0.5 * math.cos(2.0 * math.pi * (float(h) - 16.0) / 24.0), 4)
                for h in range(24)
            ]
        circ_c_24 = _ensure_24pt(raw_c, 0.5)

        # 4. Muscle Activation (bio.musculoskeletal)
        raw_act = _extract_series(
            plugin_telemetry,
            "bio.musculoskeletal",
            ("muscle_activation_24h", "muscle_activation"),
        )
        if raw_act is None:
            raw_act = [
                round(
                    clamp(
                        (0.06 if h < 7 else 0.14)
                        + (
                            0.55 * max(ex_int_clean, res_bw_clean * 0.5)
                            * math.exp(-0.5 * ((float(h) - ex_hour) / 0.9) ** 2)
                            if ex_min_clean > 0
                            else 0.0
                        ),
                        0.04,
                        1.0,
                    ),
                    4,
                )
                for h in range(24)
            ]
        muscle_act_24 = _ensure_24pt(raw_act, 0.14)

        # 5. Mitochondrial ATP Flux (bio.genomics_virtual_cell)
        base_atp = state.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", 0.65)
        raw_atp = _extract_series(
            plugin_telemetry,
            "bio.genomics_virtual_cell",
            ("atp_flux_24h", "atp_flux"),
        )
        if raw_atp is None:
            raw_atp = [
                round(
                    clamp(
                        base_atp * (0.92 + 0.08 * math.cos(2.0 * math.pi * (float(h) - 15.0) / 24.0)),
                        0.10,
                        1.0,
                    ),
                    4,
                )
                for h in range(24)
            ]
        atp_24 = _ensure_24pt(raw_atp, base_atp)

        return IntraDayTelemetry(
            hours=hours,
            glucose_mg_dl=glucose_24,
            insulin_uu_ml=insulin_24,
            heart_rate_bpm=hr_24,
            systolic_bp_mmhg=sbp_24,
            diastolic_bp_mmhg=dbp_24,
            sleep_process_s=sleep_s_24,
            circadian_process_c=circ_c_24,
            muscle_activation=muscle_act_24,
            atp_flux=atp_24,
        )

    def step_multirate(
        self,
        state: WorldState,
        intervention: Intervention,
        *,
        config: MultiRateConfig | None = None,
        step_index: int = 1,
        incoming_feedback: tuple[BoundaryCondition, ...] = (),
    ) -> DetailedStepRecord:
        """Execute a true 4-tier multi-rate step returning 24-pt waveforms and Tier 4 feedback."""
        cfg = config or MultiRateConfig()
        current = state.clone()
        current.timestamp = current.timestamp + timedelta(seconds=cfg.macro_dt_seconds)
        current.provenance = []

        boundary_bus: list[BoundaryCondition] = (
            list(incoming_feedback) if cfg.enable_cross_step_feedback else []
        )

        step_meta = dict(intervention.metadata)
        step_meta["physio_substeps_per_day"] = cfg.physio_substeps_per_day
        step_intervention = Intervention(
            exercise_minutes=intervention.exercise_minutes,
            exercise_intensity=intervention.exercise_intensity,
            resistance_load_bw=intervention.resistance_load_bw,
            sleep_hours=intervention.sleep_hours,
            carbohydrate_grams=intervention.carbohydrate_grams,
            protein_grams=intervention.protein_grams,
            stress_index=intervention.stress_index,
            metadata=step_meta,
        )

        seen_scales: set[ScaleLevel] = set()
        reverse_feedback: list[BoundaryCondition] = []
        plugin_telemetry: dict[str, dict[str, Any]] = {}
        episode_substeps_run = 0

        ex_min_clean = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        for idx, engine in enumerate(self.engines):
            relevant_inputs = [bc for bc in boundary_bus if bc.target_scale == engine.scale]
            use_tier2_episode = (
                engine.scale == ScaleLevel.MUSCULOSKELETAL
                and engine.name != "bio.imaging_anatomy"
                and ex_min_clean > 0.0
                and cfg.episode_substeps > 1
                and cfg.macro_dt_seconds > ex_min_clean * 60.0
            )
            if use_tier2_episode:
                current, emitted, ep_telemetry = self._step_tier2_episode(
                    engine=engine,
                    current=current,
                    intervention=step_intervention,
                    relevant_inputs=relevant_inputs,
                    cfg=cfg,
                )
                episode_substeps_run = max(1, int(round(cfg.episode_substeps)))
                if ep_telemetry:
                    plugin_telemetry[engine.name] = ep_telemetry
            else:
                result = engine.step(
                    state=current,
                    intervention=step_intervention,
                    incoming_boundaries=relevant_inputs,
                    dt_seconds=cfg.macro_dt_seconds,
                )
                current = result.state
                emitted = result.emitted_boundaries
                telemetry = getattr(engine, "last_step_telemetry", None)
                if isinstance(telemetry, dict) and telemetry:
                    plugin_telemetry[engine.name] = dict(telemetry)

            boundary_bus.extend(emitted)
            for bc in emitted:
                has_downstream_target = any(
                    later.scale == bc.target_scale for later in self.engines[idx + 1 :]
                )
                if bc.name == "structural_remodeling_feedback" or (
                    bc.target_scale in seen_scales
                    and bc.target_scale != engine.scale
                    and not has_downstream_target
                ):
                    reverse_feedback.append(bc)
            seen_scales.add(engine.scale)

        # Tier 4 slow remodeling feedback cadence & cross-step latching
        rem_interval = max(1, int(round(cfg.remodeling_interval_days)))
        remodeling_tick = (step_index == 1) or (step_index % rem_interval == 0)
        if cfg.enable_cross_step_feedback:
            if remodeling_tick or not incoming_feedback:
                next_feedback = tuple(reverse_feedback)
            else:
                next_feedback = tuple(incoming_feedback)
        else:
            next_feedback = ()

        intraday = self._assemble_intraday_telemetry(current, step_intervention, plugin_telemetry)

        plugin_telemetry["orchestrator_multirate"] = {
            "step_index": step_index,
            "macro_dt_seconds": cfg.macro_dt_seconds,
            "physio_substeps_per_day": cfg.physio_substeps_per_day,
            "episode_substeps_run": episode_substeps_run,
            "remodeling_interval_days": cfg.remodeling_interval_days,
            "remodeling_cadence_tick": remodeling_tick,
            "feedback_boundaries_count": len(next_feedback),
            "engine_tiers": {eng.name: _engine_temporal_tier(eng) for eng in self.engines},
        }

        return DetailedStepRecord(
            step_index=step_index,
            intervention=intervention,
            state=current,
            boundaries_exchanged=tuple(boundary_bus),
            intraday_telemetry=intraday,
            feedback_boundaries=next_feedback,
            plugin_telemetry=plugin_telemetry,
        )

    def run_trajectory(
        self,
        initial_state: WorldState,
        interventions: list[Intervention],
        *,
        dt_seconds: float = 86400.0,
    ) -> list[SimulationStepRecord]:
        trajectory: list[SimulationStepRecord] = []
        state = initial_state.clone()
        for idx, intervention in enumerate(interventions, start=1):
            state, boundaries = self.step(state, intervention, dt_seconds=dt_seconds)
            trajectory.append(
                SimulationStepRecord(
                    step_index=idx,
                    intervention=intervention,
                    state=state,
                    boundaries_exchanged=boundaries,
                )
            )
        return trajectory

    def run_multirate_trajectory(
        self,
        initial_state: WorldState,
        interventions: list[Intervention],
        *,
        config: MultiRateConfig | None = None,
    ) -> list[DetailedStepRecord]:
        """Run a multi-day 4-tier co-simulation carrying Tier 4 slow remodeling feedback across days."""
        cfg = config or MultiRateConfig()
        records: list[DetailedStepRecord] = []
        state = initial_state.clone()
        feedback_bus: tuple[BoundaryCondition, ...] = ()
        for idx, intervention in enumerate(interventions, start=1):
            rec = self.step_multirate(
                state,
                intervention,
                config=cfg,
                step_index=idx,
                incoming_feedback=feedback_bus,
            )
            state = rec.state
            feedback_bus = rec.feedback_boundaries
            records.append(rec)
        return records

    def compare_scenarios(
        self,
        initial_state: WorldState,
        scenarios: dict[str, list[Intervention]],
        *,
        dt_seconds: float = 86400.0,
    ) -> dict[str, list[SimulationStepRecord]]:
        """Run counterfactual What-If scenarios from the exact same initial WorldState."""
        return {
            name: self.run_trajectory(initial_state, plan, dt_seconds=dt_seconds)
            for name, plan in scenarios.items()
        }
