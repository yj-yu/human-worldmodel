"""Virtual N-of-1 Clinical Trial Engine over Kalman Posterior Parameter Draws (Parallel & ABAB Crossover)."""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
import hashlib
import json
import math
from pathlib import Path
import random
from typing import Any, Sequence

from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.coupling.assimilation import (
    CANONICAL_PARAMETER_SPECS,
    NON_DIAGNOSTIC_DISCLAIMER,
    KalmanBayesianAssimilator,
)
from human_worldmodel.coupling.orchestrator import MultiRateConfig
from human_worldmodel.evolution.optimizer import (
    ALARA_SAFETY_NOTE,
    DEFAULT_ANCHOR_TIMESTAMP,
    SAFETY_CONSTRAINT_KEYS,
    SafetyConstraints,
    evaluate_trajectory_safety,
)
from human_worldmodel.plugins.base import BioPlugin
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.store import TwinStore

# Canonical 7 endpoints tracked in every Virtual N-of-1 trial: (metric, scale, higher_is_better)
TRIAL_ENDPOINTS: tuple[tuple[str, ScaleLevel, bool], ...] = (
    ("whole_body_resilience_score", ScaleLevel.PHYSIOLOGY, True),
    ("biological_aging_pace", ScaleLevel.PHYSIOLOGY, False),
    ("fasting_glucose_mg_dl", ScaleLevel.PHYSIOLOGY, False),
    ("postprandial_peak_glucose_mg_dl", ScaleLevel.PHYSIOLOGY, False),
    ("hrv_rmssd_ms", ScaleLevel.PHYSIOLOGY, True),
    ("l4_l5_disc_von_mises_mpa", ScaleLevel.TISSUE_FEM, False),
    ("structural_injury_risk_index", ScaleLevel.TISSUE_FEM, False),
)

_ENDPOINT_LOOKUP: dict[str, tuple[ScaleLevel, bool]] = {
    name: (scale, hib) for name, scale, hib in TRIAL_ENDPOINTS
}

_INTERVENTION_FIELDS: tuple[str, ...] = (
    "exercise_minutes",
    "exercise_intensity",
    "resistance_load_bw",
    "sleep_hours",
    "carbohydrate_grams",
    "protein_grams",
    "stress_index",
)


def _is_finite_real(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val))


def _store_exists(store_dir: Path) -> bool:
    return (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists()


def _empirical_quantile(values: Sequence[float], q: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(float(v) for v in values)
    n = len(ordered)
    if n == 1:
        return ordered[0]
    pos = max(0.0, min(1.0, float(q))) * (n - 1)
    lo_idx = int(math.floor(pos))
    hi_idx = min(n - 1, lo_idx + 1)
    frac = pos - lo_idx
    return ordered[lo_idx] + frac * (ordered[hi_idx] - ordered[lo_idx])


def _mean(values: Sequence[float]) -> float:
    return (sum(values) / len(values)) if values else 0.0


def _std(values: Sequence[float]) -> float:
    n = len(values)
    if n <= 1:
        return 0.0
    mu = _mean(values)
    return math.sqrt(sum((v - mu) ** 2 for v in values) / (n - 1))


def _intervention_to_dict(iv: Intervention) -> dict[str, float]:
    return {
        "exercise_minutes": round(float(iv.exercise_minutes), 4),
        "exercise_intensity": round(float(iv.exercise_intensity), 4),
        "resistance_load_bw": round(float(iv.resistance_load_bw), 4),
        "sleep_hours": round(float(iv.sleep_hours), 4),
        "carbohydrate_grams": round(float(iv.carbohydrate_grams), 4),
        "protein_grams": round(float(iv.protein_grams), 4),
        "stress_index": round(float(iv.stress_index), 4),
    }


def _intervention_from_dict(raw: dict[str, Any]) -> Intervention:
    if not isinstance(raw, dict):
        raise ValueError(f"Intervention specification must be a dict, got {type(raw).__name__}.")
    kwargs: dict[str, float] = {}
    defaults = Intervention()
    for fname in _INTERVENTION_FIELDS:
        val = raw.get(fname, getattr(defaults, fname))
        if not _is_finite_real(val):
            raise ValueError(f"Intervention field '{fname}' must be a finite number, got {val!r}.")
        kwargs[fname] = float(val)
    return Intervention(**kwargs)


@dataclass(frozen=True)
class TrialArmSpec:
    """Declarative protocol arm for a Virtual N-of-1 clinical trial."""

    arm_id: str
    name: str
    description: str
    schedule: tuple[Intervention, ...]

    def __post_init__(self) -> None:
        if not isinstance(self.arm_id, str) or not self.arm_id.strip():
            raise ValueError("TrialArmSpec.arm_id must be a non-empty string.")
        if not isinstance(self.schedule, tuple):
            object.__setattr__(self, "schedule", tuple(self.schedule))
        if not self.schedule:
            raise ValueError(f"TrialArmSpec '{self.arm_id}' schedule must be non-empty.")
        for idx, iv in enumerate(self.schedule):
            if not isinstance(iv, Intervention):
                raise ValueError(
                    f"TrialArmSpec '{self.arm_id}' schedule[{idx}] must be Intervention."
                )
            for fname in _INTERVENTION_FIELDS:
                if not _is_finite_real(getattr(iv, fname)):
                    raise ValueError(
                        f"TrialArmSpec '{self.arm_id}' schedule[{idx}].{fname} must be finite."
                    )

    def build_plan(self, days: int) -> list[Intervention]:
        if isinstance(days, bool) or not isinstance(days, int) or days < 1:
            raise ValueError(f"days must be an integer >= 1, got {days!r}.")
        cycle_len = len(self.schedule)
        return [self.schedule[d % cycle_len] for d in range(days)]

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> TrialArmSpec:
        if not isinstance(data, dict):
            raise ValueError(f"Arm specification must be a dict, got {type(data).__name__}.")
        raw_id = data.get("arm_id")
        if not isinstance(raw_id, str) or not raw_id.strip():
            raise ValueError("TrialArmSpec requires a non-empty string 'arm_id'.")
        arm_id = raw_id.strip()
        name = str(data.get("name") or arm_id)
        description = str(data.get("description") or f"Custom trial arm '{arm_id}'.")

        if "schedule" in data and data["schedule"] is not None:
            raw_sched = data["schedule"]
            if not isinstance(raw_sched, list) or not raw_sched:
                raise ValueError(f"Arm '{arm_id}' 'schedule' must be a non-empty list.")
            schedule = tuple(_intervention_from_dict(item) for item in raw_sched)
        elif "intervention" in data and data["intervention"] is not None:
            schedule = (_intervention_from_dict(data["intervention"]),)
        else:
            raise ValueError(
                f"Arm '{arm_id}' must define either 'intervention' (dict) or 'schedule' (list[dict])."
            )
        return cls(arm_id=arm_id, name=name, description=description, schedule=schedule)

    def to_dict(self) -> dict[str, Any]:
        return {
            "arm_id": self.arm_id,
            "name": self.name,
            "description": self.description,
            "cycle_days": len(self.schedule),
            "schedule": [_intervention_to_dict(iv) for iv in self.schedule],
        }


BUILTIN_TRIAL_ARMS: dict[str, TrialArmSpec] = {
    "baseline": TrialArmSpec(
        arm_id="baseline",
        name="Baseline Habitual Lifestyle",
        description="Habitual light activity (20 min/day), 7.0h sleep, moderate carbohydrate intake.",
        schedule=(
            Intervention(
                exercise_minutes=20.0,
                exercise_intensity=0.35,
                resistance_load_bw=0.0,
                sleep_hours=7.0,
                carbohydrate_grams=230.0,
                protein_grams=95.0,
                stress_index=0.40,
            ),
        ),
    ),
    "sedentary_short_sleep": TrialArmSpec(
        arm_id="sedentary_short_sleep",
        name="Sedentary & Short Sleep Control",
        description="Low activity (10 min/day), 6.0h sleep, higher carbs and psychosocial stress.",
        schedule=(
            Intervention(
                exercise_minutes=10.0,
                exercise_intensity=0.20,
                resistance_load_bw=0.0,
                sleep_hours=6.0,
                carbohydrate_grams=280.0,
                protein_grams=75.0,
                stress_index=0.60,
            ),
        ),
    ),
    "structured_training_recovery": TrialArmSpec(
        arm_id="structured_training_recovery",
        name="Structured Training & Recovery",
        description="Alternating 50 min vigorous+0.6 BW resistance and 25 min aerobic recovery days with 8.0h sleep.",
        schedule=(
            Intervention(
                exercise_minutes=50.0,
                exercise_intensity=0.70,
                resistance_load_bw=0.60,
                sleep_hours=8.0,
                carbohydrate_grams=200.0,
                protein_grams=130.0,
                stress_index=0.25,
            ),
            Intervention(
                exercise_minutes=25.0,
                exercise_intensity=0.35,
                resistance_load_bw=0.0,
                sleep_hours=8.0,
                carbohydrate_grams=200.0,
                protein_grams=130.0,
                stress_index=0.25,
            ),
        ),
    ),
    "structured_hypertrophy": TrialArmSpec(
        arm_id="structured_hypertrophy",
        name="Structured Hypertrophy Protocol",
        description="Alternating heavy resistance (1.0 BW, 60 min, 160g protein) and active recovery with 8.0h sleep.",
        schedule=(
            Intervention(
                exercise_minutes=60.0,
                exercise_intensity=0.65,
                resistance_load_bw=1.00,
                sleep_hours=8.0,
                carbohydrate_grams=190.0,
                protein_grams=160.0,
                stress_index=0.28,
            ),
            Intervention(
                exercise_minutes=20.0,
                exercise_intensity=0.30,
                resistance_load_bw=0.0,
                sleep_hours=8.0,
                carbohydrate_grams=190.0,
                protein_grams=160.0,
                stress_index=0.28,
            ),
        ),
    ),
    "metabolic_zone2": TrialArmSpec(
        arm_id="metabolic_zone2",
        name="Metabolic Zone-2 Endurance",
        description="6d/wk Zone-2 aerobic (50 min, 0.48 intensity) + light resistance + lower glycemic load (150g carbs).",
        schedule=tuple(
            Intervention(
                exercise_minutes=50.0 if d < 6 else 15.0,
                exercise_intensity=0.48 if d < 6 else 0.25,
                resistance_load_bw=0.20 if (d < 6 and d % 3 == 0) else 0.0,
                sleep_hours=7.8,
                carbohydrate_grams=150.0,
                protein_grams=125.0,
                stress_index=0.25,
            )
            for d in range(7)
        ),
    ),
    "sleep_extension_recovery": TrialArmSpec(
        arm_id="sleep_extension_recovery",
        name="Sleep Extension & Autonomic Recovery",
        description="8.8h sleep extension, low stress (0.18), light alternating movement and balanced nutrition.",
        schedule=tuple(
            Intervention(
                exercise_minutes=30.0 if d % 2 == 0 else 15.0,
                exercise_intensity=0.40 if d % 2 == 0 else 0.20,
                resistance_load_bw=0.20 if d % 3 == 0 else 0.0,
                sleep_hours=8.8,
                carbohydrate_grams=175.0,
                protein_grams=115.0,
                stress_index=0.18,
            )
            for d in range(6)
        ),
    ),
}


def get_builtin_trial_arm(arm_id: str) -> TrialArmSpec:
    """Return a built-in TrialArmSpec by ID, raising KeyError with valid options if unknown."""
    key = arm_id.strip()
    if key not in BUILTIN_TRIAL_ARMS:
        valid = ", ".join(BUILTIN_TRIAL_ARMS.keys())
        raise KeyError(f"Unknown built-in trial arm '{arm_id}'. Valid arms: {valid}.")
    return BUILTIN_TRIAL_ARMS[key]


def load_custom_arms_json(path: Path | str) -> list[TrialArmSpec]:
    """Load custom trial arm specs from a JSON file (list of arm dicts or {'arms': [...]})."""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Custom arms JSON file not found: {p}")
    raw = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(raw, dict) and isinstance(raw.get("arms"), list):
        items = raw["arms"]
    elif isinstance(raw, list):
        items = raw
    else:
        raise ValueError("Custom arms JSON must be a list of arm objects or a dict containing 'arms'.")
    if not items:
        raise ValueError(f"Custom arms JSON '{p}' contains no arm definitions.")
    return [TrialArmSpec.from_dict(item) for item in items]


@dataclass(frozen=True)
class TrialEndpointSummary:
    """Posterior mean and 90% CI trajectory summary for one trial endpoint in one arm."""

    endpoint: str
    scale: str
    higher_is_better: bool
    mean_trajectory: tuple[float, ...]
    ci90_low_trajectory: tuple[float, ...]
    ci90_high_trajectory: tuple[float, ...]
    terminal_mean: float
    terminal_ci90: tuple[float, float]
    window_mean: float
    window_ci90: tuple[float, float]
    peak_mean: float
    min_mean: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "endpoint": self.endpoint,
            "scale": self.scale,
            "higher_is_better": bool(self.higher_is_better),
            "mean_trajectory": [round(float(v), 5) for v in self.mean_trajectory],
            "ci90_low_trajectory": [round(float(v), 5) for v in self.ci90_low_trajectory],
            "ci90_high_trajectory": [round(float(v), 5) for v in self.ci90_high_trajectory],
            "terminal_mean": round(float(self.terminal_mean), 5),
            "terminal_ci90": [round(float(self.terminal_ci90[0]), 5), round(float(self.terminal_ci90[1]), 5)],
            "window_mean": round(float(self.window_mean), 5),
            "window_ci90": [round(float(self.window_ci90[0]), 5), round(float(self.window_ci90[1]), 5)],
            "peak_mean": round(float(self.peak_mean), 5),
            "min_mean": round(float(self.min_mean), 5),
        }


@dataclass(frozen=True)
class ArmComparison:
    """Paired posterior comparison of one comparator arm against the reference arm."""

    arm_id: str
    reference_arm_id: str
    primary_endpoint: str
    higher_is_better: bool
    ate_mean: float
    ate_ci90: tuple[float, float]
    prob_superiority: float
    secondary_comparisons: dict[str, dict[str, Any]]
    crossover_periods: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "arm_id": self.arm_id,
            "reference_arm_id": self.reference_arm_id,
            "primary_endpoint": self.primary_endpoint,
            "higher_is_better": bool(self.higher_is_better),
            "ate_mean": round(float(self.ate_mean), 6),
            "ate_ci90": [round(float(self.ate_ci90[0]), 6), round(float(self.ate_ci90[1]), 6)],
            "prob_superiority": round(float(self.prob_superiority), 6),
            "secondary_comparisons": self.secondary_comparisons,
            "crossover_periods": self.crossover_periods,
        }


@dataclass(frozen=True)
class VirtualTrialReport:
    """Complete reproducible Virtual N-of-1 clinical trial report."""

    subject_pseudonym: str
    design: str
    days: int
    n_draws: int
    seed: int
    primary_endpoint: str
    reference_arm_id: str
    arm_ids: tuple[str, ...]
    arms: dict[str, dict[str, Any]]
    comparisons: tuple[ArmComparison, ...]
    posterior_parameter_summary: dict[str, dict[str, float]]
    adverse_event_thresholds: dict[str, Any]
    disclaimer: str = NON_DIAGNOSTIC_DISCLAIMER
    alara_note: str = ALARA_SAFETY_NOTE
    reproducibility_hash: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "subject_pseudonym": self.subject_pseudonym,
            "design": self.design,
            "days": int(self.days),
            "n_draws": int(self.n_draws),
            "seed": int(self.seed),
            "primary_endpoint": self.primary_endpoint,
            "reference_arm_id": self.reference_arm_id,
            "arm_ids": list(self.arm_ids),
            "arms": self.arms,
            "comparisons": [c.to_dict() for c in self.comparisons],
            "posterior_parameter_summary": self.posterior_parameter_summary,
            "adverse_event_thresholds": self.adverse_event_thresholds,
            "disclaimer": self.disclaimer,
            "alara_note": self.alara_note,
            "reproducibility_hash": self.reproducibility_hash,
        }


def _clone_registry(base_registry: BioPluginRegistry) -> BioPluginRegistry:
    cloned_plugins: list[BioPlugin] = []
    for plugin in base_registry.ordered_plugins():
        try:
            fresh = type(plugin)()
            fresh.load_state(plugin.export_state())
            cloned_plugins.append(fresh)
        except Exception:  # noqa: BLE001
            cloned_plugins.append(copy.deepcopy(plugin))
    return BioPluginRegistry(cloned_plugins)


def _inject_posterior_draw(
    registry: BioPluginRegistry,
    draw: dict[str, float],
) -> None:
    """Inject all 18 Kalman posterior draw parameters + secondary cross-plugin sync targets."""
    dbp_val = draw.get("diastolic_bp_mmhg")
    sbp_val = draw.get("systolic_bp_mmhg")
    adjusted_draw = dict(draw)
    if sbp_val is not None and dbp_val is not None:
        adjusted_draw["systolic_bp_mmhg"] = max(float(sbp_val), float(dbp_val) + 15.0)

    for spec in CANONICAL_PARAMETER_SPECS:
        if spec.metric not in adjusted_draw:
            continue
        val = float(adjusted_draw[spec.metric])
        try:
            plugin = registry.get(spec.plugin_id)
        except KeyError:
            continue
        if spec.plugin_param in plugin._params:
            plugin._params[spec.plugin_param] = val

    # Critical secondary sync targets so MSK & TissueFEM agree with ImagingAnatomy
    if "body_mass_kg" in adjusted_draw:
        try:
            msk = registry.get("bio.musculoskeletal")
            if "body_mass_kg" in msk._params:
                msk._params["body_mass_kg"] = float(adjusted_draw["body_mass_kg"])
        except KeyError:
            pass
    if "bone_density_t_score" in adjusted_draw:
        try:
            fem = registry.get("bio.tissue_fem")
            if "bone_density_t_score" in fem._params:
                fem._params["bone_density_t_score"] = float(adjusted_draw["bone_density_t_score"])
        except KeyError:
            pass


def _build_draw_initial_state(
    subject_pseudonym: str,
    draw: dict[str, float],
    initial_state: WorldState | None,
) -> WorldState:
    """Build identical per-draw initial state without stale-state bypass of posterior draws."""
    if initial_state is None:
        return WorldState(
            subject_pseudonym=subject_pseudonym,
            timestamp=DEFAULT_ANCHOR_TIMESTAMP,
        )

    cloned = initial_state.clone()
    dbp_val = draw.get("diastolic_bp_mmhg")
    sbp_val = draw.get("systolic_bp_mmhg")
    adjusted = dict(draw)
    if sbp_val is not None and dbp_val is not None:
        adjusted["systolic_bp_mmhg"] = max(float(sbp_val), float(dbp_val) + 15.0)

    for spec in CANONICAL_PARAMETER_SPECS:
        if spec.metric not in adjusted:
            continue
        scale_enum = ScaleLevel(spec.scale)
        scale_dict = cloned.scales.get(scale_enum, {})
        if spec.metric in scale_dict:
            scale_dict[spec.metric] = float(adjusted[spec.metric])
    if "bone_density_t_score" in adjusted:
        fem_dict = cloned.scales.get(ScaleLevel.TISSUE_FEM, {})
        if "bone_density_t_score" in fem_dict:
            fem_dict["bone_density_t_score"] = float(adjusted["bone_density_t_score"])

    phys_dict = cloned.scales.get(ScaleLevel.PHYSIOLOGY, {})
    if isinstance(phys_dict, dict) and (
        "systolic_bp_mmhg" in phys_dict or "diastolic_bp_mmhg" in phys_dict
    ):
        cur_sbp = phys_dict.get("systolic_bp_mmhg", adjusted.get("systolic_bp_mmhg"))
        cur_dbp = phys_dict.get("diastolic_bp_mmhg", adjusted.get("diastolic_bp_mmhg"))
        if cur_sbp is not None and cur_dbp is not None:
            sbp_f = float(cur_sbp)
            dbp_f = float(cur_dbp)
            if sbp_f < dbp_f + 15.0:
                sbp_f = dbp_f + 15.0
                if "systolic_bp_mmhg" in phys_dict:
                    phys_dict["systolic_bp_mmhg"] = sbp_f
            if "mean_arterial_pressure_mmhg" in phys_dict:
                phys_dict["mean_arterial_pressure_mmhg"] = dbp_f + (sbp_f - dbp_f) / 3.0
            if "pulse_pressure_mmhg" in phys_dict:
                phys_dict["pulse_pressure_mmhg"] = sbp_f - dbp_f

    return cloned


def _summarize_endpoint(
    endpoint: str,
    scale: ScaleLevel,
    higher_is_better: bool,
    draw_trajs: list[list[float]],
    window_len: int,
) -> TrialEndpointSummary:
    days = len(draw_trajs[0]) if draw_trajs else 0
    mean_traj = tuple(_mean([traj[d] for traj in draw_trajs]) for d in range(days))
    ci90_lo_traj = tuple(_empirical_quantile([traj[d] for traj in draw_trajs], 0.05) for d in range(days))
    ci90_hi_traj = tuple(_empirical_quantile([traj[d] for traj in draw_trajs], 0.95) for d in range(days))

    term_vals = [traj[-1] for traj in draw_trajs]
    win_vals = [_mean(traj[-window_len:]) for traj in draw_trajs]
    peak_vals = [max(traj) for traj in draw_trajs]
    min_vals = [min(traj) for traj in draw_trajs]

    return TrialEndpointSummary(
        endpoint=endpoint,
        scale=scale.value,
        higher_is_better=higher_is_better,
        mean_trajectory=mean_traj,
        ci90_low_trajectory=ci90_lo_traj,
        ci90_high_trajectory=ci90_hi_traj,
        terminal_mean=_mean(term_vals),
        terminal_ci90=(
            _empirical_quantile(term_vals, 0.05),
            _empirical_quantile(term_vals, 0.95),
        ),
        window_mean=_mean(win_vals),
        window_ci90=(
            _empirical_quantile(win_vals, 0.05),
            _empirical_quantile(win_vals, 0.95),
        ),
        peak_mean=_mean(peak_vals),
        min_mean=_mean(min_vals),
    )


def _compute_comparison_stats(
    paired_deltas: list[float],
    *,
    higher_is_better: bool,
) -> tuple[float, tuple[float, float], float]:
    n = len(paired_deltas)
    ate_mean = _mean(paired_deltas)
    ate_ci90 = (
        _empirical_quantile(paired_deltas, 0.05),
        _empirical_quantile(paired_deltas, 0.95),
    )
    if higher_is_better:
        wins = sum(1 for d in paired_deltas if d > 1e-12)
    else:
        wins = sum(1 for d in paired_deltas if d < -1e-12)
    prob_sup = wins / n if n > 0 else 0.0
    return ate_mean, ate_ci90, max(0.0, min(1.0, prob_sup))


class VirtualNof1TrialEngine:
    """Monte Carlo Virtual N-of-1 clinical trial engine over Kalman posterior parameter draws."""

    def __init__(
        self,
        registry: BioPluginRegistry | None = None,
        *,
        store_dir: Path | str | None = None,
        assimilator: KalmanBayesianAssimilator | None = None,
        safety_constraints: SafetyConstraints | None = None,
        use_multirate: bool = False,
        multirate_config: MultiRateConfig | None = None,
    ) -> None:
        self._subject_pseudonym = "SUBJ-SYNTH000001"
        if registry is not None:
            self._base_registry = registry
        else:
            self._base_registry = BioPluginRegistry.with_builtin_pack(discover_external=True)

        saved_kalman: dict[str, Any] | None = None
        if store_dir is not None:
            s_path = Path(store_dir)
            if _store_exists(s_path):
                store = TwinStore(s_path)
                store.hydrate_registry(self._base_registry)
                self._subject_pseudonym = store.subject_pseudonym
                if isinstance(store.data.get("kalman_state"), dict):
                    saved_kalman = store.data["kalman_state"]

        if assimilator is not None:
            self.assimilator = assimilator
        else:
            self.assimilator = KalmanBayesianAssimilator.from_registry(self._base_registry)
            if saved_kalman is not None:
                self.assimilator.load_state(saved_kalman)

        self.safety_constraints = safety_constraints or SafetyConstraints(
            max_postprandial_glucose_mg_dl=180.0
        )
        self._use_multirate = bool(use_multirate)
        self._multirate_config = multirate_config

    def _resolve_arms(
        self,
        arms: Sequence[str | TrialArmSpec | dict[str, Any]],
    ) -> list[TrialArmSpec]:
        resolved: list[TrialArmSpec] = []
        seen_ids: set[str] = set()
        for item in arms:
            if isinstance(item, TrialArmSpec):
                spec = item
            elif isinstance(item, str):
                spec = get_builtin_trial_arm(item)
            elif isinstance(item, dict):
                spec = TrialArmSpec.from_dict(item)
            else:
                raise TypeError(
                    f"Trial arm must be arm_id str, TrialArmSpec, or dict, got {type(item).__name__}."
                )
            if spec.arm_id in seen_ids:
                raise ValueError(f"Duplicate arm_id '{spec.arm_id}' in virtual trial arms.")
            seen_ids.add(spec.arm_id)
            resolved.append(spec)
        if len(resolved) < 2:
            raise ValueError("Virtual N-of-1 trial requires at least 2 distinct arms.")
        return resolved

    def _run_plan(
        self,
        draw_registry: BioPluginRegistry,
        draw_init: WorldState,
        plan: list[Intervention],
    ) -> list[WorldState]:
        orch = draw_registry.build_orchestrator()
        if self._use_multirate:
            traj = orch.run_multirate_trajectory(draw_init, plan, config=self._multirate_config)
            return [rec.state for rec in traj]
        traj = orch.run_trajectory(draw_init, plan)
        return [rec.state for rec in traj]

    def run_trial(
        self,
        arms: Sequence[str | TrialArmSpec | dict[str, Any]],
        *,
        days: int = 28,
        n_draws: int = 25,
        design: str = "parallel",
        seed: int = 42,
        primary_endpoint: str = "whole_body_resilience_score",
        reference_arm_id: str | None = None,
        washout_days: int | None = None,
        initial_state: WorldState | None = None,
        subject_pseudonym: str | None = None,
    ) -> VirtualTrialReport:
        """Execute a parallel or ABAB crossover virtual N-of-1 trial across Kalman posterior draws."""
        if design not in ("parallel", "abab"):
            raise ValueError(f"design must be 'parallel' or 'abab', got {design!r}.")
        if isinstance(days, bool) or not isinstance(days, int) or days < 1:
            raise ValueError(f"days must be an integer >= 1, got {days!r}.")
        if design == "abab" and days < 4:
            raise ValueError(f"ABAB crossover design requires days >= 4, got {days}.")
        if isinstance(n_draws, bool) or not isinstance(n_draws, int) or n_draws < 1:
            raise ValueError(f"n_draws must be an integer >= 1, got {n_draws!r}.")
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise ValueError(f"seed must be an integer, got {seed!r}.")
        if washout_days is not None:
            if isinstance(washout_days, bool) or not isinstance(washout_days, int) or washout_days < 0:
                raise ValueError(
                    f"washout_days must be None or a non-negative integer, got {washout_days!r}."
                )
        if primary_endpoint not in _ENDPOINT_LOOKUP:
            valid_ep = ", ".join(_ENDPOINT_LOOKUP.keys())
            raise ValueError(
                f"Unknown primary_endpoint '{primary_endpoint}'. Valid endpoints: {valid_ep}."
            )

        resolved_arms = self._resolve_arms(arms)
        arm_map = {a.arm_id: a for a in resolved_arms}
        ref_id = reference_arm_id if reference_arm_id is not None else resolved_arms[0].arm_id
        if ref_id not in arm_map:
            raise ValueError(f"reference_arm_id '{ref_id}' is not among the trial arms.")

        subject = subject_pseudonym or (
            initial_state.subject_pseudonym if initial_state is not None else self._subject_pseudonym
        )

        rng = random.Random(seed)
        draws = self.assimilator.sample_posterior_params(rng, n_draws)

        # Posterior parameter summary across draws
        param_summary: dict[str, dict[str, float]] = {}
        for spec in CANONICAL_PARAMETER_SPECS:
            vals = [float(d[spec.metric]) for d in draws if spec.metric in d]
            if vals:
                param_summary[spec.metric] = {
                    "mean": round(_mean(vals), 5),
                    "std": round(_std(vals), 5),
                    "ci90_low": round(_empirical_quantile(vals, 0.05), 5),
                    "ci90_high": round(_empirical_quantile(vals, 0.95), 5),
                }

        window_len = min(7, days)
        # Storage: per arm -> per endpoint -> list[list[float]] (n_draws x days)
        arm_endpoint_trajs: dict[str, dict[str, list[list[float]]]] = {
            arm.arm_id: {ep: [] for ep, _, _ in TRIAL_ENDPOINTS} for arm in resolved_arms
        }
        arm_ae_any: dict[str, int] = {arm.arm_id: 0 for arm in resolved_arms}
        arm_ae_breakdown: dict[str, dict[str, int]] = {
            arm.arm_id: {k: 0 for k in SAFETY_CONSTRAINT_KEYS} for arm in resolved_arms
        }

        # Crossover storage (only used when design == "abab")
        p_lens = [days // 4 + (1 if i < days % 4 else 0) for i in range(4)]
        period_bounds: list[tuple[str, int, int]] = []
        cursor = 0
        for pname, plen in zip(("A1", "B1", "A2", "B2"), p_lens):
            period_bounds.append((pname, cursor, cursor + plen))
            cursor += plen
        eff_washout = (
            (1 if min(p_lens) >= 3 else 0)
            if washout_days is None
            else max(0, min(int(washout_days), min(p_lens) - 1))
        )
        # comparator arm_id -> endpoint -> list of paired deltas across draws
        abab_deltas: dict[str, dict[str, list[float]]] = {
            arm.arm_id: {ep: [] for ep, _, _ in TRIAL_ENDPOINTS}
            for arm in resolved_arms
            if arm.arm_id != ref_id
        }
        # comparator arm_id -> period_name -> list of primary endpoint post-washout means across draws
        abab_period_primary: dict[str, dict[str, list[float]]] = {
            arm.arm_id: {pname: [] for pname in ("A1", "B1", "A2", "B2")}
            for arm in resolved_arms
            if arm.arm_id != ref_id
        }

        ref_arm = arm_map[ref_id]

        for draw in draws:
            draw_reg = _clone_registry(self._base_registry)
            _inject_posterior_draw(draw_reg, draw)
            draw_init = _build_draw_initial_state(subject, draw, initial_state)

            if design == "parallel":
                for arm in resolved_arms:
                    states = self._run_plan(draw_reg, draw_init, arm.build_plan(days))
                    for ep_name, ep_scale, _ in TRIAL_ENDPOINTS:
                        series = [
                            float(s.get_metric(ep_scale, ep_name, 0.0) or 0.0) for s in states
                        ]
                        arm_endpoint_trajs[arm.arm_id][ep_name].append(series)

                    _, _, violations, _, _ = evaluate_trajectory_safety(
                        states, self.safety_constraints
                    )
                    if violations:
                        arm_ae_any[arm.arm_id] += 1
                        for vkey in violations:
                            arm_ae_breakdown[arm.arm_id][vkey] = (
                                arm_ae_breakdown[arm.arm_id].get(vkey, 0) + 1
                            )
            else:
                # Pure reference arm A trajectory for clean reference endpoint summary & AE rate
                ref_states = self._run_plan(draw_reg, draw_init, ref_arm.build_plan(days))
                for ep_name, ep_scale, _ in TRIAL_ENDPOINTS:
                    series = [
                        float(s.get_metric(ep_scale, ep_name, 0.0) or 0.0) for s in ref_states
                    ]
                    arm_endpoint_trajs[ref_id][ep_name].append(series)
                _, _, ref_viol, _, _ = evaluate_trajectory_safety(
                    ref_states, self.safety_constraints
                )
                if ref_viol:
                    arm_ae_any[ref_id] += 1
                    for vkey in ref_viol:
                        arm_ae_breakdown[ref_id][vkey] = arm_ae_breakdown[ref_id].get(vkey, 0) + 1

                # Continuous ABAB crossover trajectory for each comparator arm B != A
                for arm in resolved_arms:
                    if arm.arm_id == ref_id:
                        continue
                    abab_plan = (
                        ref_arm.build_plan(p_lens[0])
                        + arm.build_plan(p_lens[1])
                        + ref_arm.build_plan(p_lens[2])
                        + arm.build_plan(p_lens[3])
                    )
                    states = self._run_plan(draw_reg, draw_init, abab_plan)
                    for ep_name, ep_scale, _ in TRIAL_ENDPOINTS:
                        series = [
                            float(s.get_metric(ep_scale, ep_name, 0.0) or 0.0) for s in states
                        ]
                        arm_endpoint_trajs[arm.arm_id][ep_name].append(series)

                        period_means: dict[str, float] = {}
                        for pname, start_i, end_i in period_bounds:
                            eval_slice = series[start_i + eff_washout : end_i]
                            if not eval_slice:
                                eval_slice = series[start_i:end_i]
                            period_means[pname] = _mean(eval_slice)
                        delta_m = 0.5 * (period_means["B1"] + period_means["B2"]) - 0.5 * (
                            period_means["A1"] + period_means["A2"]
                        )
                        abab_deltas[arm.arm_id][ep_name].append(delta_m)
                        if ep_name == primary_endpoint:
                            for pname in ("A1", "B1", "A2", "B2"):
                                abab_period_primary[arm.arm_id][pname].append(period_means[pname])

                    # Evaluate adverse events strictly during active comparator periods B1 + B2
                    b_states = (
                        states[period_bounds[1][1] : period_bounds[1][2]]
                        + states[period_bounds[3][1] : period_bounds[3][2]]
                    )
                    _, _, b_viol, _, _ = evaluate_trajectory_safety(
                        b_states, self.safety_constraints
                    )
                    if b_viol:
                        arm_ae_any[arm.arm_id] += 1
                        for vkey in b_viol:
                            arm_ae_breakdown[arm.arm_id][vkey] = (
                                arm_ae_breakdown[arm.arm_id].get(vkey, 0) + 1
                            )

        # Build per-arm summaries
        arms_output: dict[str, dict[str, Any]] = {}
        for arm in resolved_arms:
            ep_summaries: dict[str, dict[str, Any]] = {}
            for ep_name, ep_scale, hib in TRIAL_ENDPOINTS:
                summary = _summarize_endpoint(
                    ep_name,
                    ep_scale,
                    hib,
                    arm_endpoint_trajs[arm.arm_id][ep_name],
                    window_len,
                )
                ep_summaries[ep_name] = summary.to_dict()

            ae_rate = arm_ae_any[arm.arm_id] / n_draws
            ae_breakdown_rates = {
                k: round(cnt / n_draws, 6) for k, cnt in arm_ae_breakdown[arm.arm_id].items()
            }
            arms_output[arm.arm_id] = {
                "spec": arm.to_dict(),
                "endpoints": ep_summaries,
                "adverse_event_rate": round(ae_rate, 6),
                "adverse_event_draws": int(arm_ae_any[arm.arm_id]),
                "adverse_event_breakdown": ae_breakdown_rates,
            }

        # Build paired comparisons for every comparator arm against reference_arm_id
        primary_scale, primary_hib = _ENDPOINT_LOOKUP[primary_endpoint]
        _ = primary_scale  # explicit clarity
        comparisons: list[ArmComparison] = []

        for arm in resolved_arms:
            if arm.arm_id == ref_id:
                continue

            secondary_comps: dict[str, dict[str, Any]] = {}
            primary_ate = 0.0
            primary_ci90 = (0.0, 0.0)
            primary_prob = 0.0

            for ep_name, _, hib in TRIAL_ENDPOINTS:
                if design == "parallel":
                    arm_win = [_mean(tr[-window_len:]) for tr in arm_endpoint_trajs[arm.arm_id][ep_name]]
                    ref_win = [_mean(tr[-window_len:]) for tr in arm_endpoint_trajs[ref_id][ep_name]]
                    paired_deltas = [a - r for a, r in zip(arm_win, ref_win)]
                else:
                    paired_deltas = abab_deltas[arm.arm_id][ep_name]

                ate_mean, ate_ci90, prob_sup = _compute_comparison_stats(
                    paired_deltas, higher_is_better=hib
                )
                if ep_name == primary_endpoint:
                    primary_ate = ate_mean
                    primary_ci90 = ate_ci90
                    primary_prob = prob_sup
                else:
                    secondary_comps[ep_name] = {
                        "higher_is_better": bool(hib),
                        "ate_mean": round(ate_mean, 6),
                        "ate_ci90": [round(ate_ci90[0], 6), round(ate_ci90[1], 6)],
                        "prob_superiority": round(prob_sup, 6),
                    }

            crossover_info: dict[str, dict[str, Any]] = {}
            if design == "abab":
                for pname, start_i, end_i in period_bounds:
                    p_arm_id = ref_id if pname.startswith("A") else arm.arm_id
                    p_vals = abab_period_primary[arm.arm_id][pname]
                    crossover_info[pname] = {
                        "arm_id": p_arm_id,
                        "start_day": int(start_i + 1),
                        "end_day": int(end_i),
                        "days": int(end_i - start_i),
                        "washout_days": int(eff_washout),
                        "post_washout_mean": round(_mean(p_vals), 5),
                        "post_washout_ci90": [
                            round(_empirical_quantile(p_vals, 0.05), 5),
                            round(_empirical_quantile(p_vals, 0.95), 5),
                        ],
                    }

            comparisons.append(
                ArmComparison(
                    arm_id=arm.arm_id,
                    reference_arm_id=ref_id,
                    primary_endpoint=primary_endpoint,
                    higher_is_better=primary_hib,
                    ate_mean=primary_ate,
                    ate_ci90=primary_ci90,
                    prob_superiority=primary_prob,
                    secondary_comparisons=secondary_comps,
                    crossover_periods=crossover_info,
                )
            )

        arm_ids_tuple = tuple(a.arm_id for a in resolved_arms)
        comparisons_tuple = tuple(comparisons)
        hash_payload = {
            "subject_pseudonym": subject,
            "design": design,
            "days": days,
            "n_draws": n_draws,
            "seed": seed,
            "primary_endpoint": primary_endpoint,
            "reference_arm_id": ref_id,
            "arm_ids": list(arm_ids_tuple),
            "arms": arms_output,
            "comparisons": [c.to_dict() for c in comparisons_tuple],
        }
        repro_hash = hashlib.sha256(
            json.dumps(hash_payload, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
        ).hexdigest()

        return VirtualTrialReport(
            subject_pseudonym=subject,
            design=design,
            days=days,
            n_draws=n_draws,
            seed=seed,
            primary_endpoint=primary_endpoint,
            reference_arm_id=ref_id,
            arm_ids=arm_ids_tuple,
            arms=arms_output,
            comparisons=comparisons_tuple,
            posterior_parameter_summary=param_summary,
            adverse_event_thresholds=self.safety_constraints.to_dict(),
            disclaimer=NON_DIAGNOSTIC_DISCLAIMER,
            alara_note=ALARA_SAFETY_NOTE,
            reproducibility_hash=repro_hash,
        )
