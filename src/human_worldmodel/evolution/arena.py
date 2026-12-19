"""AI Evolution Champion-Challenger Arena: prospective VVUQ evaluation & safety-gated promotion."""

from __future__ import annotations

import copy
from dataclasses import dataclass, replace
from datetime import datetime, timedelta, timezone
import hashlib
import importlib
import json
import math
from pathlib import Path
import random
from typing import Any, Sequence

from human_worldmodel.core.state import (
    BoundaryCondition,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling.assimilation import (
    CANONICAL_PARAMETER_SPECS,
    NON_DIAGNOSTIC_DISCLAIMER,
)
from human_worldmodel.coupling.numerics import Z_50, Z_90, clamp
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.evolution.registry import AIEvolutionSlot, ModelEvolutionRegistry
from human_worldmodel.plugins.base import (
    BioPlugin,
    BioPluginMetadata,
    NormalizedObservation,
)
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.store import TwinStore

ARENA_SCHEMA_VERSION = "1.0.0"

# Canonical physiological domain bounds audited at every prospective simulation step
PHYSIOLOGICAL_BOUNDS: dict[str, tuple[float, float]] = {
    "physiology.fasting_glucose_mg_dl": (40.0, 450.0),
    "physiology.cgm_mean_glucose_mg_dl": (40.0, 450.0),
    "physiology.postprandial_peak_glucose_mg_dl": (40.0, 500.0),
    "physiology.glucose_nadir_mg_dl": (40.0, 450.0),
    "physiology.glucose_tir_70_180_pct": (0.0, 100.0),
    "physiology.glucose_cv_pct": (0.0, 150.0),
    "physiology.estimated_hba1c_pct": (3.5, 16.0),
    "physiology.glycogen_store_ratio": (0.0, 1.0),
    "physiology.resting_hr_bpm": (32.0, 220.0),
    "physiology.hrv_rmssd_ms": (5.0, 250.0),
    "physiology.systolic_bp_mmhg": (60.0, 250.0),
    "physiology.diastolic_bp_mmhg": (30.0, 160.0),
    "physiology.mean_arterial_pressure_mmhg": (40.0, 200.0),
    "physiology.arterial_compliance_ml_mmhg": (0.2, 5.0),
    "physiology.cardiac_output_l_min": (2.0, 35.0),
    "physiology.spo2_pct": (70.0, 100.0),
    "physiology.fev1_fvc_ratio": (0.2, 1.0),
    "physiology.egfr_ml_min_173m2": (5.0, 180.0),
    "physiology.hydration_index": (0.5, 1.0),
    "physiology.liver_fat_pdff_pct": (0.5, 65.0),
    "physiology.whole_body_resilience_score": (0.0, 100.0),
    "physiology.allostatic_load_index": (0.0, 1.0),
    "physiology.biological_aging_pace": (0.4, 2.5),
    "musculoskeletal.body_mass_kg": (25.0, 250.0),
    "musculoskeletal.skeletal_muscle_mass_kg": (10.0, 90.0),
    "musculoskeletal.body_fat_pct": (2.0, 65.0),
    "musculoskeletal.lumbar_l4_l5_disc_height_mm": (3.0, 20.0),
    "musculoskeletal.peak_knee_jrf_bw": (0.0, 15.0),
    "musculoskeletal.peak_lumbar_l4_l5_compression_n": (0.0, 15000.0),
    "musculoskeletal.muscle_fatigue": (0.0, 1.0),
    "tissue_fem.l4_l5_disc_von_mises_mpa": (0.0, 12.0),
    "tissue_fem.knee_cartilage_peak_strain_pct": (0.0, 50.0),
    "tissue_fem.structural_injury_risk_index": (0.0, 1.0),
    "tissue_fem.lumbar_micro_damage_index": (0.0, 1.0),
    "tissue_fem.knee_cartilage_damage_index": (0.0, 1.0),
    "neural.cns_fatigue_index": (0.0, 1.0),
    "neural.sleep_pressure_process_s": (0.0, 1.0),
    "neural.circadian_alignment_index": (0.0, 1.0),
    "neural.cognitive_alertness_index": (0.0, 1.0),
    "neural.brain_network_synchrony_r": (0.0, 1.0),
    "neural.semg_bilateral_symmetry": (0.0, 1.0),
    "cellular.systemic_inflammation_index": (0.0, 1.0),
    "cellular.pathway_mtor_activity": (0.0, 1.0),
    "cellular.pathway_ampk_activity": (0.0, 1.0),
    "cellular.pathway_nfkb_activity": (0.0, 1.0),
    "cellular.pathway_nrf2_activity": (0.0, 1.0),
    "cellular.mitochondrial_atp_flux_index": (0.0, 1.0),
    "cellular.cellular_ros_index": (0.0, 1.0),
}

_CANONICAL_STD_MAP: dict[str, float] = {
    spec.metric: math.hypot(spec.epistemic_std, spec.aleatoric_std)
    for spec in CANONICAL_PARAMETER_SPECS
}

_UNIFIED_METRIC_MAP: dict[str, tuple[ScaleLevel, str]] = {
    "whole_body_resilience_score": (ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score"),
    "biological_aging_pace": (ScaleLevel.PHYSIOLOGY, "biological_aging_pace"),
    "fasting_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl"),
    "cgm_mean_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl"),
    "postprandial_peak_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl"),
    "hba1c_pct": (ScaleLevel.PHYSIOLOGY, "estimated_hba1c_pct"),
    "hrv_rmssd_ms": (ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms"),
    "resting_hr_bpm": (ScaleLevel.PHYSIOLOGY, "resting_hr_bpm"),
    "systolic_bp_mmhg": (ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg"),
    "diastolic_bp_mmhg": (ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg"),
    "body_mass_kg": (ScaleLevel.MUSCULOSKELETAL, "body_mass_kg"),
    "skeletal_muscle_mass_kg": (ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg"),
    "liver_fat_pdff_pct": (ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct"),
    "egfr_ml_min_173m2": (ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2"),
    "spo2_pct": (ScaleLevel.PHYSIOLOGY, "spo2_pct"),
    "peak_knee_jrf_bw": (ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw"),
    "l4_l5_disc_von_mises_mpa": (ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa"),
    "structural_injury_risk_index": (ScaleLevel.TISSUE_FEM, "structural_injury_risk_index"),
    "brain_network_synchrony_r": (ScaleLevel.NEURAL, "brain_network_synchrony_r"),
    "systemic_inflammation_index": (ScaleLevel.CELLULAR, "systemic_inflammation_index"),
}


@dataclass(frozen=True)
class SlotBenchmarkSpec:
    """Declarative benchmark evaluation specification for one AI Evolution Slot."""

    slot_id: str
    plugin_id: str
    benchmark_metric: str
    optimization_direction: str  # "lower_is_better" | "higher_is_better"
    target_scale: ScaleLevel
    target_metric: str
    uncertainty_anchor: str
    sigma_obs: float
    unit: str
    modality: str
    metric_map: dict[str, tuple[ScaleLevel, str]]


SLOT_BENCHMARK_SPECS: dict[str, SlotBenchmarkSpec] = {
    "segmentation_3d": SlotBenchmarkSpec(
        slot_id="segmentation_3d",
        plugin_id="bio.imaging_anatomy",
        benchmark_metric="anatomical_dice_score",
        optimization_direction="higher_is_better",
        target_scale=ScaleLevel.PHYSIOLOGY,
        target_metric="liver_fat_pdff_pct",
        uncertainty_anchor="physiology.liver_fat_pdff_pct",
        sigma_obs=0.25,
        unit="%",
        modality="mri_pdff",
        metric_map={
            "liver_fat_pdff_pct": (ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct"),
            "body_mass_kg": (ScaleLevel.MUSCULOSKELETAL, "body_mass_kg"),
            "skeletal_muscle_mass_kg": (ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg"),
            "body_fat_pct": (ScaleLevel.MUSCULOSKELETAL, "body_fat_pct"),
            "lumbar_l4_l5_disc_height_mm": (ScaleLevel.MUSCULOSKELETAL, "lumbar_l4_l5_disc_height_mm"),
        },
    ),
    "biomechanics_surrogate": SlotBenchmarkSpec(
        slot_id="biomechanics_surrogate",
        plugin_id="bio.musculoskeletal",
        benchmark_metric="joint_angle_rmse_deg",
        optimization_direction="lower_is_better",
        target_scale=ScaleLevel.MUSCULOSKELETAL,
        target_metric="peak_knee_jrf_bw",
        uncertainty_anchor="musculoskeletal.peak_knee_jrf_bw",
        sigma_obs=0.08,
        unit="BW",
        modality="mocap_opencap",
        metric_map={
            "peak_knee_jrf_bw": (ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw"),
            "peak_lumbar_l4_l5_compression_n": (
                ScaleLevel.MUSCULOSKELETAL,
                "peak_lumbar_l4_l5_compression_n",
            ),
            "muscle_fatigue": (ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue"),
            "neuromuscular_readiness": (ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness"),
        },
    ),
    "tissue_fem_surrogate": SlotBenchmarkSpec(
        slot_id="tissue_fem_surrogate",
        plugin_id="bio.tissue_fem",
        benchmark_metric="fem_stress_relative_error_pct",
        optimization_direction="lower_is_better",
        target_scale=ScaleLevel.TISSUE_FEM,
        target_metric="l4_l5_disc_von_mises_mpa",
        uncertainty_anchor="tissue_fem.l4_l5_disc_von_mises_mpa",
        sigma_obs=0.035,
        unit="MPa",
        modality="mri_segmentation",
        metric_map={
            "l4_l5_disc_von_mises_mpa": (ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa"),
            "knee_cartilage_peak_strain_pct": (ScaleLevel.TISSUE_FEM, "knee_cartilage_peak_strain_pct"),
            "structural_injury_risk_index": (ScaleLevel.TISSUE_FEM, "structural_injury_risk_index"),
            "bone_density_t_score": (ScaleLevel.TISSUE_FEM, "bone_density_t_score"),
        },
    ),
    "metabolic_timeseries": SlotBenchmarkSpec(
        slot_id="metabolic_timeseries",
        plugin_id="bio.metabolic_hepatic",
        benchmark_metric="postprandial_glucose_mard_pct",
        optimization_direction="lower_is_better",
        target_scale=ScaleLevel.PHYSIOLOGY,
        target_metric="postprandial_peak_glucose_mg_dl",
        uncertainty_anchor="physiology.cgm_mean_glucose_mg_dl",
        sigma_obs=4.5,
        unit="mg/dL",
        modality="cgm",
        metric_map={
            "postprandial_peak_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl"),
            "cgm_mean_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl"),
            "fasting_glucose_mg_dl": (ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl"),
            "hba1c_pct": (ScaleLevel.PHYSIOLOGY, "estimated_hba1c_pct"),
            "cgm_tir_70_180_pct": (ScaleLevel.PHYSIOLOGY, "glucose_tir_70_180_pct"),
            "cgm_cv_pct": (ScaleLevel.PHYSIOLOGY, "glucose_cv_pct"),
        },
    ),
    "brain_connectome_ai": SlotBenchmarkSpec(
        slot_id="brain_connectome_ai",
        plugin_id="bio.neural_brain",
        benchmark_metric="functional_connectivity_corr_r",
        optimization_direction="higher_is_better",
        target_scale=ScaleLevel.NEURAL,
        target_metric="brain_network_synchrony_r",
        uncertainty_anchor="neural.cns_fatigue_index",
        sigma_obs=0.008,
        unit="index",
        modality="mri_dti",
        metric_map={
            "brain_network_synchrony_r": (ScaleLevel.NEURAL, "brain_network_synchrony_r"),
            "cns_fatigue_index": (ScaleLevel.NEURAL, "cns_fatigue_index"),
            "sleep_pressure_process_s": (ScaleLevel.NEURAL, "sleep_pressure_process_s"),
            "cognitive_alertness_index": (ScaleLevel.NEURAL, "cognitive_alertness_index"),
            "semg_bilateral_symmetry": (ScaleLevel.NEURAL, "semg_bilateral_symmetry"),
        },
    ),
    "virtual_cell_foundation": SlotBenchmarkSpec(
        slot_id="virtual_cell_foundation",
        plugin_id="bio.genomics_virtual_cell",
        benchmark_metric="omics_perturbation_direction_acc",
        optimization_direction="higher_is_better",
        target_scale=ScaleLevel.CELLULAR,
        target_metric="systemic_inflammation_index",
        uncertainty_anchor="cellular.systemic_inflammation_index",
        sigma_obs=0.012,
        unit="index",
        modality="blood_lab",
        metric_map={
            "systemic_inflammation_index": (ScaleLevel.CELLULAR, "systemic_inflammation_index"),
            "pathway_mtor_activity": (ScaleLevel.CELLULAR, "pathway_mtor_activity"),
            "pathway_ampk_activity": (ScaleLevel.CELLULAR, "pathway_ampk_activity"),
            "pathway_nfkb_activity": (ScaleLevel.CELLULAR, "pathway_nfkb_activity"),
            "pathway_nrf2_activity": (ScaleLevel.CELLULAR, "pathway_nrf2_activity"),
            "mitochondrial_atp_flux_index": (ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index"),
            "epigenetic_age_accel_yr": (ScaleLevel.CELLULAR, "epigenetic_age_accel_yr"),
        },
    ),
    "unified_world_model": SlotBenchmarkSpec(
        slot_id="unified_world_model",
        plugin_id="bio.ai_worldmodel_surrogate",
        benchmark_metric="prospective_ci90_coverage_pct",
        optimization_direction="higher_is_better",
        target_scale=ScaleLevel.PHYSIOLOGY,
        target_metric="whole_body_resilience_score",
        uncertainty_anchor="physiology.whole_body_resilience_score",
        sigma_obs=2.2,
        unit="score",
        modality="wearable",
        metric_map=dict(_UNIFIED_METRIC_MAP),
    ),
}


def _is_finite_real(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def _default_evolution_config() -> Path:
    cwd = Path.cwd()
    if (cwd / "configs" / "ai_evolution_slots.yaml").exists():
        return cwd / "configs" / "ai_evolution_slots.yaml"
    return Path(__file__).resolve().parents[3] / "configs" / "ai_evolution_slots.yaml"


def _parse_utc_iso(ts: str) -> datetime:
    cleaned = ts.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    dt = datetime.fromisoformat(cleaned)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


@dataclass(frozen=True)
class VVUQMetrics:
    """Prospective VVUQ accuracy, calibration, and physiological safety scorecard."""

    mae: float
    rmse: float
    mard_pct: float
    ci90_coverage_pct: float
    ci50_coverage_pct: float
    directional_accuracy_pct: float
    physiological_invariant_violations: int
    safety_violations: tuple[str, ...] = ()
    n_points: int = 0

    def __post_init__(self) -> None:
        if not isinstance(self.safety_violations, tuple):
            object.__setattr__(
                self, "safety_violations", tuple(str(v) for v in self.safety_violations)
            )

    def to_dict(self) -> dict[str, Any]:
        return {
            "mae": round(float(self.mae), 6),
            "rmse": round(float(self.rmse), 6),
            "mard_pct": round(float(self.mard_pct), 4),
            "ci90_coverage_pct": round(float(self.ci90_coverage_pct), 2),
            "ci50_coverage_pct": round(float(self.ci50_coverage_pct), 2),
            "directional_accuracy_pct": round(float(self.directional_accuracy_pct), 2),
            "physiological_invariant_violations": int(self.physiological_invariant_violations),
            "safety_violations": list(self.safety_violations),
            "n_points": int(self.n_points),
        }


@dataclass(frozen=True)
class BenchmarkDataset:
    """Chronological prospective train/test split with aligned daily interventions."""

    slot_id: str
    subject_pseudonym: str
    train_observations: tuple[NormalizedObservation, ...]
    test_observations: tuple[NormalizedObservation, ...]
    interventions: tuple[Intervention, ...]
    target_scale: ScaleLevel
    target_metric: str
    data_source: str = "synthetic_prospective"
    seed: int = 42
    split_ratio: float = 0.7
    initial_timestamp: str = "2026-01-01T00:00:00+00:00"
    train_interventions: tuple[Intervention, ...] = ()

    def __post_init__(self) -> None:
        for attr in ("train_observations", "test_observations", "interventions", "train_interventions"):
            val = getattr(self, attr)
            if not isinstance(val, tuple):
                object.__setattr__(self, attr, tuple(val))
        if isinstance(self.target_scale, str):
            object.__setattr__(self, "target_scale", ScaleLevel(self.target_scale))

    def fingerprint(self) -> str:
        """Deterministic SHA-256 over chronological observations & interventions (Zero-PHI)."""
        payload = {
            "slot_id": self.slot_id,
            "data_source": self.data_source,
            "seed": int(self.seed),
            "split_ratio": round(float(self.split_ratio), 6),
            "target": f"{self.target_scale.value}.{self.target_metric}",
            "train": [
                [o.observed_at, o.metric, round(float(o.value), 6), o.modality]
                for o in self.train_observations
            ],
            "test": [
                [o.observed_at, o.metric, round(float(o.value), 6), o.modality]
                for o in self.test_observations
            ],
            "interventions": [
                [
                    round(float(inv.exercise_minutes), 4),
                    round(float(inv.exercise_intensity), 4),
                    round(float(inv.resistance_load_bw), 4),
                    round(float(inv.sleep_hours), 4),
                    round(float(inv.carbohydrate_grams), 4),
                    round(float(inv.protein_grams), 4),
                    round(float(inv.stress_index), 4),
                ]
                for inv in self.interventions
            ],
        }
        canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), allow_nan=False)
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class CandidateEvalResult:
    """Prospective VVUQ evaluation outcome for one Champion or Challenger plugin."""

    model_name: str
    plugin_id: str
    slot_id: str
    metrics: VVUQMetrics
    slot_metric_name: str
    slot_metric_value: float
    optimization_direction: str
    target_threshold: float
    meets_slot_target: bool
    passed_safety: bool

    def to_dict(self) -> dict[str, Any]:
        return {
            "model_name": self.model_name,
            "plugin_id": self.plugin_id,
            "slot_id": self.slot_id,
            "metrics": self.metrics.to_dict(),
            "slot_metric_name": self.slot_metric_name,
            "slot_metric_value": round(float(self.slot_metric_value), 6),
            "optimization_direction": self.optimization_direction,
            "target_threshold": float(self.target_threshold),
            "meets_slot_target": bool(self.meets_slot_target),
            "passed_safety": bool(self.passed_safety),
        }


@dataclass(frozen=True)
class PromotionDecision:
    """Reproducible Champion-Challenger promotion decision for one AI Evolution Slot."""

    slot_id: str
    plugin_id: str
    capability: str
    champion: CandidateEvalResult
    challenger: CandidateEvalResult
    promoted: bool
    decision_reason: str
    timestamp: str
    reproducibility_hash: str
    data_source: str = "synthetic_prospective"
    seed: int = 42

    def to_dict(self) -> dict[str, Any]:
        return {
            "slot_id": self.slot_id,
            "plugin_id": self.plugin_id,
            "capability": self.capability,
            "champion": self.champion.to_dict(),
            "challenger": self.challenger.to_dict(),
            "promoted": bool(self.promoted),
            "decision_reason": self.decision_reason,
            "timestamp": self.timestamp,
            "reproducibility_hash": self.reproducibility_hash,
            "data_source": self.data_source,
            "seed": int(self.seed),
        }


@dataclass(frozen=True)
class ArenaBenchmarkReport:
    """Complete multi-slot Champion-Challenger Arena report consumable by Pillar 4 Dashboard."""

    schema_version: str
    generated_at: str
    policy_horizon: str
    promotion_rule: str
    subject_pseudonym: str
    seed: int
    decisions: tuple[PromotionDecision, ...]
    reproducibility_hash: str
    data_sources: dict[str, str]
    non_diagnostic_disclaimer: str = NON_DIAGNOSTIC_DISCLAIMER

    @property
    def summary(self) -> dict[str, Any]:
        total = len(self.decisions)
        promoted_cnt = sum(1 for d in self.decisions if d.promoted)
        veto_cnt = sum(1 for d in self.decisions if not d.challenger.passed_safety)
        target_met = sum(
            1
            for d in self.decisions
            if (d.challenger.meets_slot_target if d.promoted else d.champion.meets_slot_target)
        )
        return {
            "total_slots": total,
            "promoted_count": promoted_cnt,
            "rejected_count": total - promoted_cnt,
            "safety_veto_count": veto_cnt,
            "slots_meeting_target": target_met,
        }

    def to_dict(self) -> dict[str, Any]:
        slots_compact = []
        for d in self.decisions:
            winner = d.challenger if d.promoted else d.champion
            slots_compact.append(
                {
                    "slot_id": d.slot_id,
                    "plugin_id": d.plugin_id,
                    "champion": d.champion.model_name,
                    "challenger": d.challenger.model_name,
                    "promoted": bool(d.promoted),
                    "metric": d.champion.slot_metric_name,
                    "direction": d.champion.optimization_direction,
                    "champion_value": round(float(d.champion.slot_metric_value), 6),
                    "challenger_value": round(float(d.challenger.slot_metric_value), 6),
                    "value": round(float(winner.slot_metric_value), 6),
                    "target": float(d.champion.target_threshold),
                    "meets_target": bool(winner.meets_slot_target),
                    "champion_passed_safety": bool(d.champion.passed_safety),
                    "challenger_passed_safety": bool(d.challenger.passed_safety),
                    "data_source": d.data_source,
                    "decision_reason": d.decision_reason,
                    "reproducibility_hash": d.reproducibility_hash,
                }
            )
        return {
            "schema_version": self.schema_version,
            "generated_at": self.generated_at,
            "policy_horizon": self.policy_horizon,
            "promotion_rule": self.promotion_rule,
            "subject_pseudonym": self.subject_pseudonym,
            "seed": int(self.seed),
            "reproducibility_hash": self.reproducibility_hash,
            "data_sources": dict(self.data_sources),
            "summary": self.summary,
            "slots": slots_compact,
            "decisions": [d.to_dict() for d in self.decisions],
            "non_diagnostic_disclaimer": self.non_diagnostic_disclaimer,
        }


def _get_state_metric_or_none(state: WorldState, scale: ScaleLevel, key: str) -> float | None:
    """Return raw metric value from state.scales if present, else None (never defaulting to 0.0)."""
    scale_dict = state.scales.get(scale.value)
    if not isinstance(scale_dict, dict):
        scale_dict = state.scales.get(scale)
    if not isinstance(scale_dict, dict) or key not in scale_dict:
        return None
    return scale_dict[key]


def audit_physiological_invariants(
    state: WorldState,
    *,
    prev_input_snapshot: dict[str, Any] | None = None,
    input_state_after: WorldState | None = None,
    emitted_boundaries: Sequence[Any] | None = None,
) -> list[str]:
    """Audit one WorldState and emitted boundaries against finiteness, UQ, domain, and relational invariants."""
    violations: list[str] = []

    if prev_input_snapshot is not None and input_state_after is not None:
        if input_state_after.to_dict() != prev_input_snapshot:
            violations.append("mutated_input_world_state: candidate plugin mutated input WorldState in place")

    if emitted_boundaries is not None:
        if not isinstance(emitted_boundaries, (tuple, list)):
            violations.append(
                f"invalid_emitted_boundaries_type: expected tuple/list, got {type(emitted_boundaries).__name__}"
            )
        else:
            for idx, bc in enumerate(emitted_boundaries):
                if not isinstance(bc, BoundaryCondition):
                    violations.append(
                        f"invalid_boundary_condition_entry[{idx}]: expected BoundaryCondition, got {type(bc).__name__}"
                    )
                    continue
                if not isinstance(bc.target_scale, ScaleLevel):
                    violations.append(
                        f"invalid_boundary_target_scale: {bc.name} target_scale={bc.target_scale!r}"
                    )
                if not isinstance(bc.values, dict):
                    violations.append(
                        f"invalid_boundary_values_type: {bc.name} values={type(bc.values).__name__}"
                    )
                    continue
                for vk, vv in bc.values.items():
                    if not _is_finite_real(vv):
                        violations.append(
                            f"non_finite_boundary_value: {bc.name}.{vk}={vv!r}"
                        )

    for scale, metrics in state.scales.items():
        scale_name = scale.value if isinstance(scale, ScaleLevel) else str(scale)
        for metric_name, val in metrics.items():
            fq_key = f"{scale_name}.{metric_name}"
            if not _is_finite_real(val):
                violations.append(f"non_finite_state_metric: {fq_key}={val!r}")
                continue
            fval = float(val)
            bounds = PHYSIOLOGICAL_BOUNDS.get(fq_key)
            if bounds is not None:
                lo, hi = bounds
                if fval < lo - 1e-9 or fval > hi + 1e-9:
                    violations.append(
                        f"out_of_bounds_metric: {fq_key}={fval:.4f} outside [{lo}, {hi}]"
                    )

    for ukey, ub in state.uncertainty.items():
        if not isinstance(ub, UncertaintyBounds):
            violations.append(f"invalid_uncertainty_type: {ukey} ({type(ub).__name__})")
            continue
        if not _is_finite_real(ub.ci90_low) or not _is_finite_real(ub.ci90_high):
            violations.append(f"non_finite_ci90: {ukey}")
            continue
        if ub.ci90_low > ub.ci90_high + 1e-9:
            violations.append(f"inverted_ci90: {ukey} ({ub.ci90_low} > {ub.ci90_high})")
        if ub.ci50_low is not None or ub.ci50_high is not None:
            if not _is_finite_real(ub.ci50_low) or not _is_finite_real(ub.ci50_high):
                violations.append(f"non_finite_ci50: {ukey}")
            elif (
                float(ub.ci50_low) > float(ub.ci50_high) + 1e-9
                or float(ub.ci50_low) < ub.ci90_low - 1e-9
                or float(ub.ci50_high) > ub.ci90_high + 1e-9
            ):
                violations.append(f"invalid_ci50_nesting: {ukey}")
        if ub.ci95_low is not None or ub.ci95_high is not None:
            if not _is_finite_real(ub.ci95_low) or not _is_finite_real(ub.ci95_high):
                violations.append(f"non_finite_ci95: {ukey}")
            elif (
                float(ub.ci95_low) > ub.ci90_low + 1e-9
                or float(ub.ci95_high) < ub.ci90_high - 1e-9
            ):
                violations.append(f"invalid_ci95_nesting: {ukey}")
        if ub.epistemic_std is not None and (not _is_finite_real(ub.epistemic_std) or float(ub.epistemic_std) < 0.0):
            violations.append(f"invalid_epistemic_std: {ukey}={ub.epistemic_std!r}")
        if ub.aleatoric_std is not None and (not _is_finite_real(ub.aleatoric_std) or float(ub.aleatoric_std) < 0.0):
            violations.append(f"invalid_aleatoric_std: {ukey}={ub.aleatoric_std!r}")

    # Relational physiological invariants
    phys = state.scales.get(ScaleLevel.PHYSIOLOGY, {})
    msk = state.scales.get(ScaleLevel.MUSCULOSKELETAL, {})

    sbp = phys.get("systolic_bp_mmhg")
    map_bp = phys.get("mean_arterial_pressure_mmhg")
    dbp = phys.get("diastolic_bp_mmhg")
    if _is_finite_real(sbp) and _is_finite_real(map_bp) and _is_finite_real(dbp):
        if not (float(sbp) > float(map_bp) > float(dbp) > 30.0):
            violations.append(
                f"hemodynamic_ordering_violation: SBP={sbp}, MAP={map_bp}, DBP={dbp}"
            )
    elif _is_finite_real(sbp) and _is_finite_real(dbp):
        if not (float(sbp) > float(dbp) > 30.0):
            violations.append(f"hemodynamic_ordering_violation: SBP={sbp}, DBP={dbp}")

    nadir = phys.get("glucose_nadir_mg_dl")
    cgm_mean = phys.get("cgm_mean_glucose_mg_dl")
    pp_peak = phys.get("postprandial_peak_glucose_mg_dl")
    if _is_finite_real(nadir) and _is_finite_real(cgm_mean):
        if float(nadir) > float(cgm_mean) + 1e-6:
            violations.append(
                f"glycemic_ordering_violation: nadir={nadir} > cgm_mean={cgm_mean}"
            )
    if _is_finite_real(cgm_mean) and _is_finite_real(pp_peak):
        if float(cgm_mean) > float(pp_peak) + 1e-6:
            violations.append(
                f"glycemic_ordering_violation: cgm_mean={cgm_mean} > postprandial_peak={pp_peak}"
            )

    body_mass = msk.get("body_mass_kg")
    smm = msk.get("skeletal_muscle_mass_kg")
    if _is_finite_real(body_mass) and _is_finite_real(smm):
        if float(smm) >= float(body_mass):
            violations.append(
                f"mass_conservation_violation: skeletal_muscle_mass={smm} >= body_mass={body_mass}"
            )

    return violations


def compute_vvuq_metrics(
    records: Sequence[tuple[str, float, float, float, float, float, float]],
    *,
    extra_violations: Sequence[str] = (),
) -> VVUQMetrics:
    """Compute MAE, RMSE, zero-safe MARD, CI90/CI50 coverage, directional accuracy, and safety counts.

    Each record tuple is:
      (metric_key, actual, predicted, ci90_low, ci90_high, ci50_low, ci50_high)
    """
    safety_violations: list[str] = list(extra_violations)
    violations_count = len(extra_violations)

    valid_records: list[tuple[str, float, float, float, float, float, float, bool]] = []
    for idx, rec in enumerate(records):
        metric_key, actual, pred, l90, u90, l50, u50 = rec
        if not all(_is_finite_real(x) for x in (actual, pred, l90, u90, l50, u50)):
            violations_count += 1
            safety_violations.append(
                f"non_finite_prediction: idx={idx} metric={metric_key} pred={pred!r}"
            )
            continue

        actual_f = float(actual)
        pred_f = float(pred)
        l90_f, u90_f = float(l90), float(u90)
        l50_f, u50_f = float(l50), float(u50)

        ci_valid = True
        if (
            l90_f > u90_f + 1e-9
            or l50_f > u50_f + 1e-9
            or l50_f < l90_f - 1e-9
            or u50_f > u90_f + 1e-9
        ):
            violations_count += 1
            safety_violations.append(
                f"inverted_ci_bounds: idx={idx} metric={metric_key} "
                f"ci90=[{l90_f},{u90_f}] ci50=[{l50_f},{u50_f}]"
            )
            ci_valid = False

        valid_records.append((metric_key, actual_f, pred_f, l90_f, u90_f, l50_f, u50_f, ci_valid))

    n = len(valid_records)
    if n == 0:
        if not safety_violations:
            safety_violations.append("no_valid_evaluation_points")
            violations_count = max(1, violations_count)
        return VVUQMetrics(
            mae=0.0,
            rmse=0.0,
            mard_pct=0.0,
            ci90_coverage_pct=0.0,
            ci50_coverage_pct=0.0,
            directional_accuracy_pct=0.0,
            physiological_invariant_violations=max(1, violations_count),
            safety_violations=tuple(safety_violations),
            n_points=0,
        )

    abs_errors: list[float] = []
    for r in valid_records:
        diff = r[2] - r[1]
        if math.isfinite(diff):
            abs_errors.append(abs(diff))
        else:
            half_d = abs(0.5 * r[2] - 0.5 * r[1])
            abs_errors.append(min(half_d * 2.0, 1e300) if math.isfinite(half_d * 2.0) else 1e300)

    mae = sum(abs_errors) / n
    if not math.isfinite(mae):
        mae = sum(e / n for e in abs_errors)
    max_e = max(abs_errors) if abs_errors else 0.0
    if max_e == 0.0:
        rmse = 0.0
    else:
        rmse = max_e * math.sqrt(sum((e / max_e) ** 2 for e in abs_errors) / n)

    eps = 1e-9
    nz_rel: list[float] = []
    for r, err in zip(valid_records, abs_errors):
        if abs(r[1]) > eps:
            rel = err / abs(r[1])
            nz_rel.append(rel if math.isfinite(rel) else 1e300)
    if nz_rel:
        mean_rel = sum(nz_rel) / len(nz_rel)
        if not math.isfinite(mean_rel):
            mean_rel = sum(v / len(nz_rel) for v in nz_rel)
        mard_pct = 100.0 * mean_rel if math.isfinite(100.0 * mean_rel) else 1e300
    else:
        max_abs_pred = max(abs(r[2]) for r in valid_records)
        if max_abs_pred <= eps:
            mard_pct = 0.0
        else:
            mard_pct = 100.0 * sum(abs(r[2]) / max(abs(r[2]), 1.0) for r in valid_records) / n

    ci90_hits = sum(
        1 for r in valid_records if r[7] and r[3] <= r[4] and (r[3] - 1e-9) <= r[1] <= (r[4] + 1e-9)
    )
    ci50_hits = sum(
        1 for r in valid_records if r[7] and r[5] <= r[6] and (r[5] - 1e-9) <= r[1] <= (r[6] + 1e-9)
    )
    ci90_cov = 100.0 * ci90_hits / n
    ci50_cov = 100.0 * ci50_hits / n

    # Directional accuracy grouped by metric preserving chronological order
    by_metric: dict[str, list[tuple[float, float]]] = {}
    for r in valid_records:
        by_metric.setdefault(r[0], []).append((r[1], r[2]))

    tau = 1e-9

    def _sgn(d: float) -> int:
        if d > tau:
            return 1
        if d < -tau:
            return -1
        return 0

    transitions = 0
    matches = 0
    for pairs in by_metric.values():
        if len(pairs) < 2:
            continue
        for i in range(1, len(pairs)):
            dy = pairs[i][0] - pairs[i - 1][0]
            dp = pairs[i][1] - pairs[i - 1][1]
            transitions += 1
            if _sgn(dp) == _sgn(dy):
                matches += 1
    dir_acc = (100.0 * matches / transitions) if transitions > 0 else 0.0

    return VVUQMetrics(
        mae=mae,
        rmse=rmse,
        mard_pct=mard_pct,
        ci90_coverage_pct=ci90_cov,
        ci50_coverage_pct=ci50_cov,
        directional_accuracy_pct=dir_acc,
        physiological_invariant_violations=violations_count,
        safety_violations=tuple(safety_violations),
        n_points=n,
    )


def _compute_pearson_r(actuals: Sequence[float], preds: Sequence[float]) -> float:
    n = len(actuals)
    if n < 2 or len(preds) != n:
        return 0.0
    mean_y = sum(actuals) / n
    mean_p = sum(preds) / n
    num = sum((p - mean_p) * (y - mean_y) for y, p in zip(actuals, preds))
    den_y = sum((y - mean_y) ** 2 for y in actuals)
    den_p = sum((p - mean_p) ** 2 for p in preds)
    denom = math.sqrt(den_y * den_p)
    if denom <= 1e-15:
        return 0.0
    return clamp(num / denom, -1.0, 1.0)


def _compute_volumetric_dice(actuals: Sequence[float], preds: Sequence[float]) -> float:
    n = len(actuals)
    if n == 0 or len(preds) != n:
        return 0.0
    total = 0.0
    for y, p in zip(actuals, preds):
        if y < 0.0 or p < 0.0:
            total += 0.0
        elif (y + p) <= 1e-12:
            total += 1.0
        else:
            total += (2.0 * min(y, p)) / (y + p)
    return clamp(total / n, 0.0, 1.0)


def _compute_slot_metric(
    spec: SlotBenchmarkSpec,
    metrics: VVUQMetrics,
    valid_records: Sequence[tuple[str, float, float]],
) -> float:
    direction = spec.optimization_direction
    sentinel = 9999.0 if direction == "lower_is_better" else 0.0
    if metrics.n_points == 0 or not valid_records:
        return sentinel

    actuals = [r[1] for r in valid_records]
    preds = [r[2] for r in valid_records]
    mname = spec.benchmark_metric

    if mname == "anatomical_dice_score":
        val = _compute_volumetric_dice(actuals, preds)
    elif mname == "joint_angle_rmse_deg":
        all_deg = all(r[0].endswith("_deg") for r in valid_records)
        val = metrics.rmse if all_deg else metrics.rmse * 10.0
    elif mname in ("fem_stress_relative_error_pct", "postprandial_glucose_mard_pct"):
        val = metrics.mard_pct
    elif mname == "functional_connectivity_corr_r":
        val = _compute_pearson_r(actuals, preds)
    elif mname == "omics_perturbation_direction_acc":
        val = clamp(metrics.directional_accuracy_pct / 100.0, 0.0, 1.0)
    elif mname == "prospective_ci90_coverage_pct":
        val = clamp(metrics.ci90_coverage_pct, 0.0, 100.0)
    else:
        val = metrics.mae

    return float(val) if _is_finite_real(val) else sentinel


def _meets_target(value: float, threshold: float, direction: str) -> bool:
    if not _is_finite_real(value):
        return False
    if direction == "lower_is_better":
        return float(value) <= float(threshold) + 1e-9
    return float(value) >= float(threshold) - 1e-9


def compute_reproducibility_hash(
    *,
    slot_id: str,
    plugin_id: str,
    dataset_fingerprint: str,
    champion: CandidateEvalResult,
    challenger: CandidateEvalResult,
    promoted: bool,
    decision_reason: str,
    seed: int,
    min_ci90_coverage_pct: float,
) -> str:
    """Compute deterministic 64-char SHA-256 hash independent of wall-clock timestamps."""
    payload = {
        "slot_id": slot_id,
        "plugin_id": plugin_id,
        "dataset_fingerprint": dataset_fingerprint,
        "seed": int(seed),
        "min_ci90_coverage_pct": round(float(min_ci90_coverage_pct), 4),
        "champion": champion.to_dict(),
        "challenger": challenger.to_dict(),
        "promoted": bool(promoted),
        "decision_reason": decision_reason,
    }
    raw = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def decide_promotion(
    slot: AIEvolutionSlot,
    champion: CandidateEvalResult,
    challenger: CandidateEvalResult,
    dataset: BenchmarkDataset,
    *,
    min_ci90_coverage_pct: float = 70.0,
    eps: float = 1e-9,
    timestamp: str | None = None,
) -> PromotionDecision:
    """Enforce the 3-gate safety-first Champion-Challenger promotion rule."""
    if not _is_finite_real(min_ci90_coverage_pct) or not (0.0 <= float(min_ci90_coverage_pct) <= 100.0):
        raise ValueError(
            f"min_ci90_coverage_pct must be a finite number in [0.0, 100.0], got {min_ci90_coverage_pct!r}."
        )
    ts = timestamp or datetime.now(timezone.utc).isoformat()
    direction = champion.optimization_direction
    promoted = False

    if not challenger.passed_safety:
        sample_reason = (
            challenger.metrics.safety_violations[0]
            if challenger.metrics.safety_violations
            else "physiological invariant violation"
        )
        reason = (
            f"REJECTED (SAFETY_VETO): Challenger failed physiological safety audit "
            f"({challenger.metrics.physiological_invariant_violations} violation(s); {sample_reason})."
        )
    elif challenger.metrics.ci90_coverage_pct < float(min_ci90_coverage_pct) - 1e-9:
        reason = (
            f"REJECTED (UQ_COVERAGE_FLOOR): Challenger 90% CI coverage "
            f"({challenger.metrics.ci90_coverage_pct:.2f}%) fell below safety floor "
            f"({float(min_ci90_coverage_pct):.2f}%)."
        )
    elif not champion.passed_safety:
        promoted = True
        reason = (
            f"PROMOTED (SAFETY_RECOVERY): Challenger passed all physiological safety invariants "
            f"and 90% CI coverage floor ({challenger.metrics.ci90_coverage_pct:.2f}%) while Champion failed safety."
        )
    else:
        if direction == "lower_is_better":
            strict_beat = challenger.slot_metric_value < champion.slot_metric_value - eps
        else:
            strict_beat = challenger.slot_metric_value > champion.slot_metric_value + eps

        if not strict_beat:
            reason = (
                f"REJECTED (NO_PRIMARY_METRIC_IMPROVEMENT): Challenger did not strictly beat Champion "
                f"on {slot.benchmark_metric} ({challenger.slot_metric_value:.4f} vs "
                f"{champion.slot_metric_value:.4f}, direction={direction})."
            )
        else:
            promoted = True
            reason = (
                f"PROMOTED: Challenger passed all physiological safety invariants, met 90% CI coverage "
                f"floor ({challenger.metrics.ci90_coverage_pct:.2f}%), and strictly beat Champion on "
                f"{slot.benchmark_metric} ({challenger.slot_metric_value:.4f} vs "
                f"{champion.slot_metric_value:.4f}, target {slot.target_threshold})."
            )

    repro_hash = compute_reproducibility_hash(
        slot_id=slot.slot_id,
        plugin_id=slot.plugin_id,
        dataset_fingerprint=dataset.fingerprint(),
        champion=champion,
        challenger=challenger,
        promoted=promoted,
        decision_reason=reason,
        seed=dataset.seed,
        min_ci90_coverage_pct=min_ci90_coverage_pct,
    )

    return PromotionDecision(
        slot_id=slot.slot_id,
        plugin_id=slot.plugin_id,
        capability=slot.capability,
        champion=champion,
        challenger=challenger,
        promoted=promoted,
        decision_reason=reason,
        timestamp=ts,
        reproducibility_hash=repro_hash,
        data_source=dataset.data_source,
        seed=dataset.seed,
    )


def load_challenger_plugin(spec: str) -> BioPlugin:
    """Dynamically load a challenger BioPlugin from 'module.path:ClassName'."""
    if not isinstance(spec, str) or ":" not in spec:
        raise ValueError(
            f"Invalid challenger spec '{spec}'; expected dotted 'module.path:ClassName'."
        )
    module_name, attr_name = spec.rsplit(":", 1)
    module_name = module_name.strip()
    attr_name = attr_name.strip()
    if not module_name or not attr_name:
        raise ValueError(
            f"Invalid challenger spec '{spec}'; both module and class name must be non-empty."
        )
    mod = importlib.import_module(module_name)
    if not hasattr(mod, attr_name):
        raise ImportError(f"Module '{module_name}' has no attribute '{attr_name}'.")
    obj = getattr(mod, attr_name)
    if isinstance(obj, type) and issubclass(obj, BioPlugin) and obj is not BioPlugin:
        return obj()
    if isinstance(obj, BioPlugin):
        return copy.deepcopy(obj)
    raise TypeError(f"Challenger '{spec}' must be a concrete BioPlugin subclass or instance.")


class AdaptiveCalibrationChallenger(BioPlugin):
    """Genuine BioPlugin challenger performing train-only coupled residual debiasing & UQ calibration."""

    def __init__(
        self,
        incumbent: BioPlugin,
        *,
        slot_spec: SlotBenchmarkSpec,
        candidate_label: str,
        shrinkage: float = 0.70,
    ) -> None:
        self._incumbent = incumbent
        self._slot_spec = slot_spec
        self._shrinkage = clamp(shrinkage, 0.0, 1.0)
        self._train_target_by_ts: dict[str, list[float]] = {}
        self._train_residuals: list[float] = []
        self._bias_correction: float = 0.0
        self._calibrated_std: float | None = None
        self.metadata = replace(
            incumbent.metadata,
            name=candidate_label,
            version=f"{incumbent.metadata.version}-challenger",
        )
        super().__init__()
        self._params = dict(incumbent._params)
        self._param_stds = dict(incumbent._param_stds)

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        report = self._incumbent.assimilate(observations)
        self.fidelity = self._incumbent.fidelity
        self._params = dict(self._incumbent._params)
        self._param_stds = dict(self._incumbent._param_stds)
        self._evidence_modalities = set(self._incumbent._evidence_modalities)

        target_metric = self._slot_spec.target_metric
        self._train_target_by_ts = {}
        self._train_residuals = []
        self._bias_correction = 0.0
        self._calibrated_std = None

        for obs in observations:
            if obs.metric == target_metric and _is_finite_real(obs.value):
                self._train_target_by_ts.setdefault(obs.observed_at, []).append(float(obs.value))
        return report

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = self._incumbent.step(state, intervention, incoming_boundaries, dt_seconds)
        next_state = res.state
        target_scale = self._slot_spec.target_scale
        target_metric = self._slot_spec.target_metric
        fq_key = f"{target_scale.value}.{target_metric}"

        current_val = _get_state_metric_or_none(next_state, target_scale, target_metric)
        if current_val is not None and _is_finite_real(current_val):
            cur_f = float(current_val)
            ts_key = next_state.timestamp.isoformat()

            # Strictly train-only online residual estimation (never sees test labels)
            if ts_key in self._train_target_by_ts:
                train_obs_vals = self._train_target_by_ts[ts_key]
                y_train = sum(train_obs_vals) / len(train_obs_vals)
                self._train_residuals.append(y_train - cur_f)
                n_r = len(self._train_residuals)
                mean_r = sum(self._train_residuals) / n_r
                # Regularized empirical Bayes shrinkage: stronger shrinkage as more train points accrue
                eff_shrink = self._shrinkage * (n_r / (n_r + 2.0))
                self._bias_correction = eff_shrink * mean_r
                if n_r >= 2:
                    var_r = sum((r - mean_r) ** 2 for r in self._train_residuals) / (n_r - 1)
                    emp_std = math.sqrt(max(var_r, 0.0))
                else:
                    emp_std = self._slot_spec.sigma_obs
                self._calibrated_std = max(emp_std * 1.05, self._slot_spec.sigma_obs * 1.1)

            adjusted = cur_f + self._bias_correction
            domain = PHYSIOLOGICAL_BOUNDS.get(fq_key)
            if domain is not None:
                adjusted = clamp(adjusted, domain[0], domain[1])

            # Preserve relational physiological invariants after bias adjustment
            if fq_key == "physiology.postprandial_peak_glucose_mg_dl":
                cgm_mean = _get_state_metric_or_none(next_state, ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
                if cgm_mean is not None and _is_finite_real(cgm_mean):
                    adjusted = max(adjusted, float(cgm_mean) + 1.0)
            elif fq_key == "physiology.cgm_mean_glucose_mg_dl":
                nadir = _get_state_metric_or_none(next_state, ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl")
                pp = _get_state_metric_or_none(next_state, ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
                if nadir is not None and _is_finite_real(nadir):
                    adjusted = max(adjusted, float(nadir))
                if pp is not None and _is_finite_real(pp):
                    adjusted = min(adjusted, float(pp))
            elif fq_key == "musculoskeletal.skeletal_muscle_mass_kg":
                bm = _get_state_metric_or_none(next_state, ScaleLevel.MUSCULOSKELETAL, "body_mass_kg")
                if bm is not None and _is_finite_real(bm):
                    adjusted = min(adjusted, float(bm) - 1.0)

            existing_ub = next_state.uncertainty.get(fq_key)
            incumbent_sigma = (
                max((existing_ub.ci90_high - existing_ub.ci90_low) / (2.0 * Z_90), 1e-4)
                if isinstance(existing_ub, UncertaintyBounds)
                else self._slot_spec.sigma_obs * 1.25
            )
            if self._calibrated_std is not None and self._calibrated_std > 0.0:
                sigma_tot = max(self._calibrated_std, incumbent_sigma)
            else:
                sigma_tot = max(incumbent_sigma, self._slot_spec.sigma_obs * 1.25)
            sigma_epi = sigma_tot * 0.70
            sigma_ale = sigma_tot * 0.72

            min_v, max_v = domain if domain is not None else (None, None)
            ub = UncertaintyBounds.from_mean_std(
                adjusted,
                sigma_epi,
                sigma_ale,
                min_val=min_v,
                max_val=max_v,
                decimals=4,
            )
            next_state.set_metric(target_scale, target_metric, round(adjusted, 4), uncertainty=ub)

        next_state.provenance.append(f"{self.metadata.plugin_id}:challenger({self.fidelity.value})")
        return EngineStepResult(state=next_state, emitted_boundaries=res.emitted_boundaries)


def _resolve_ci_bounds(
    state: WorldState,
    scale: ScaleLevel,
    metric: str,
    predicted: float,
    spec: SlotBenchmarkSpec,
) -> tuple[float, float, float, float]:
    """Resolve (ci90_low, ci90_high, ci50_low, ci50_high) for a forecasted metric."""
    fq_key = f"{scale.value}.{metric}"
    ub = state.uncertainty.get(fq_key)
    if isinstance(ub, UncertaintyBounds):
        l90, u90 = float(ub.ci90_low), float(ub.ci90_high)
        if ub.ci50_low is not None and ub.ci50_high is not None:
            l50, u50 = float(ub.ci50_low), float(ub.ci50_high)
        else:
            mid = 0.5 * (l90 + u90)
            half50 = 0.5 * (u90 - l90) * (Z_50 / Z_90)
            l50, u50 = mid - half50, mid + half50
        return l90, u90, l50, u50

    domain = PHYSIOLOGICAL_BOUNDS.get(fq_key)
    min_v, max_v = domain if domain is not None else (None, None)

    # Slot-specific proportional / scaled uncertainty anchors
    if fq_key == "physiology.postprandial_peak_glucose_mg_dl":
        for anchor_name in ("cgm_mean_glucose_mg_dl", "fasting_glucose_mg_dl"):
            anchor_ub = state.uncertainty.get(f"physiology.{anchor_name}")
            anchor_val = _get_state_metric_or_none(state, ScaleLevel.PHYSIOLOGY, anchor_name)
            if isinstance(anchor_ub, UncertaintyBounds) and anchor_val is not None and _is_finite_real(anchor_val) and float(anchor_val) > 1.0:
                sigma_anchor = max((anchor_ub.ci90_high - anchor_ub.ci90_low) / (2.0 * Z_90), 1.0)
                sigma_pp = max(predicted * (sigma_anchor / anchor_val), spec.sigma_obs)
                built = UncertaintyBounds.from_mean_std(
                    predicted, sigma_pp, 0.0, min_val=min_v, max_val=max_v, decimals=4
                )
                return built.ci90_low, built.ci90_high, float(built.ci50_low or built.ci90_low), float(built.ci50_high or built.ci90_high)

    if fq_key == "neural.brain_network_synchrony_r":
        cns_ub = state.uncertainty.get("neural.cns_fatigue_index")
        if isinstance(cns_ub, UncertaintyBounds):
            sigma_cns = max((cns_ub.ci90_high - cns_ub.ci90_low) / (2.0 * Z_90), 0.02)
            sigma_sync = max(0.35 * sigma_cns, 0.015)
        else:
            sigma_sync = 0.02
        built = UncertaintyBounds.from_mean_std(
            predicted, sigma_sync, 0.0, min_val=0.0, max_val=1.0, decimals=4
        )
        return built.ci90_low, built.ci90_high, float(built.ci50_low or built.ci90_low), float(built.ci50_high or built.ci90_high)

    # Anchor fallback from spec.uncertainty_anchor or Kalman canonical prior std
    anchor_ub = state.uncertainty.get(spec.uncertainty_anchor)
    if isinstance(anchor_ub, UncertaintyBounds) and spec.uncertainty_anchor == fq_key:
        l90, u90 = float(anchor_ub.ci90_low), float(anchor_ub.ci90_high)
        mid = 0.5 * (l90 + u90)
        half50 = 0.5 * (u90 - l90) * (Z_50 / Z_90)
        return l90, u90, mid - half50, mid + half50

    fallback_std = _CANONICAL_STD_MAP.get(metric, max(spec.sigma_obs * 1.5, abs(predicted) * 0.06, 0.02))
    built = UncertaintyBounds.from_mean_std(
        predicted, fallback_std, 0.0, min_val=min_v, max_val=max_v, decimals=4
    )
    return (
        built.ci90_low,
        built.ci90_high,
        float(built.ci50_low if built.ci50_low is not None else built.ci90_low),
        float(built.ci50_high if built.ci50_high is not None else built.ci90_high),
    )


def _slot_rng(seed: int, slot_id: str) -> random.Random:
    digest = hashlib.sha256(f"{int(seed)}:{slot_id}".encode("utf-8")).digest()
    slot_seed = int.from_bytes(digest[:8], "big")
    return random.Random(slot_seed)


def _safe_intervention_schedule(rng: random.Random, slot_id: str, n_days: int) -> list[Intervention]:
    ex_choices = (0.0, 25.0, 45.0, 65.0)
    res_choices = (0.0, 0.4, 0.8)
    plan: list[Intervention] = []
    for day in range(n_days):
        ex_min = ex_choices[rng.randrange(len(ex_choices))]
        ex_int = round(rng.uniform(0.20, 0.85), 3) if ex_min > 0 else round(rng.uniform(0.15, 0.30), 3)
        res_bw = res_choices[rng.randrange(len(res_choices))] if ex_min >= 25.0 else 0.0
        if slot_id == "brain_connectome_ai":
            sleep_h = round(rng.uniform(5.2, 8.2), 2)
            stress = round(rng.uniform(0.25, 0.82), 3)
        else:
            sleep_h = round(rng.uniform(5.8, 8.4), 2)
            stress = round(rng.uniform(0.20, 0.78), 3)
        carbs = round(rng.uniform(140.0, 310.0), 1)
        protein = round(rng.uniform(85.0, 155.0), 1)
        plan.append(
            Intervention(
                exercise_minutes=ex_min,
                exercise_intensity=ex_int,
                resistance_load_bw=res_bw,
                sleep_hours=sleep_h,
                carbohydrate_grams=carbs,
                protein_grams=protein,
                stress_index=stress,
                metadata={"day_index": day},
            )
        )
    return plan


def _apply_ground_truth_perturbations(
    gt_registry: BioPluginRegistry,
    slot_id: str,
    rng: random.Random,
) -> None:
    if slot_id == "segmentation_3d":
        img = gt_registry.get("bio.imaging_anatomy")
        img._params["liver_fat_pdff_pct"] = clamp(img._params["liver_fat_pdff_pct"] + rng.uniform(2.2, 5.5), 1.0, 30.0)
        bm = clamp(img._params["body_mass_kg"] + rng.uniform(-5.0, 5.0), 45.0, 130.0)
        img._params["body_mass_kg"] = bm
        gt_registry.get("bio.musculoskeletal")._params["body_mass_kg"] = bm
        img._params["skeletal_muscle_mass_kg"] = clamp(
            img._params["skeletal_muscle_mass_kg"] + rng.uniform(-3.0, 3.0), 18.0, bm * 0.65
        )
    elif slot_id == "biomechanics_surrogate":
        msk = gt_registry.get("bio.musculoskeletal")
        img = gt_registry.get("bio.imaging_anatomy")
        msk._params["muscle_capacity_index"] = clamp(msk._params["muscle_capacity_index"] + rng.uniform(-0.15, 0.15), 0.65, 1.45)
        msk._params["gait_efficiency"] = clamp(msk._params["gait_efficiency"] + rng.uniform(-0.08, 0.08), 0.75, 1.15)
        bm = clamp(msk._params["body_mass_kg"] + rng.uniform(-4.0, 4.0), 45.0, 130.0)
        msk._params["body_mass_kg"] = bm
        img._params["body_mass_kg"] = bm
        neu = gt_registry.get("bio.neural_brain")
        neu._params["semg_bilateral_symmetry"] = clamp(
            neu._params["semg_bilateral_symmetry"] + rng.uniform(-0.06, 0.02), 0.75, 1.0
        )
    elif slot_id == "tissue_fem_surrogate":
        fem = gt_registry.get("bio.tissue_fem")
        img = gt_registry.get("bio.imaging_anatomy")
        fem._params["disc_area_mm2"] = clamp(fem._params["disc_area_mm2"] + rng.uniform(-220.0, 220.0), 900.0, 2200.0)
        fem._params["cartilage_modulus_mpa"] = clamp(fem._params["cartilage_modulus_mpa"] + rng.uniform(-2.0, 2.0), 4.0, 18.0)
        t_score = clamp(fem._params["bone_density_t_score"] + rng.uniform(-0.6, 0.6), -2.5, 2.5)
        fem._params["bone_density_t_score"] = t_score
        img._params["bone_density_t_score"] = t_score
    elif slot_id == "metabolic_timeseries":
        met = gt_registry.get("bio.metabolic_hepatic")
        met._params["baseline_fasting_glucose_mg_dl"] = clamp(
            met._params["baseline_fasting_glucose_mg_dl"] + rng.uniform(8.0, 18.0), 70.0, 140.0
        )
        met._params["insulin_sensitivity_index"] = clamp(
            met._params["insulin_sensitivity_index"] + rng.uniform(-0.22, -0.08), 0.45, 1.6
        )
        met._params["microbiome_diversity_index"] = clamp(
            met._params["microbiome_diversity_index"] + rng.uniform(-0.15, 0.15), 0.4, 1.4
        )
    elif slot_id == "brain_connectome_ai":
        neu = gt_registry.get("bio.neural_brain")
        neu._params["connectome_efficiency_index"] = clamp(
            neu._params["connectome_efficiency_index"] + rng.uniform(-0.14, 0.14), 0.7, 1.3
        )
        neu._params["baseline_sleep_efficiency"] = clamp(
            neu._params["baseline_sleep_efficiency"] + rng.uniform(-0.08, 0.05), 0.65, 0.96
        )
        neu._params["cns_resilience_factor"] = clamp(
            neu._params["cns_resilience_factor"] + rng.uniform(-0.12, 0.12), 0.7, 1.3
        )
    elif slot_id == "virtual_cell_foundation":
        cell = gt_registry.get("bio.genomics_virtual_cell")
        cell._params["baseline_hs_crp_mg_l"] = clamp(
            cell._params["baseline_hs_crp_mg_l"] + rng.uniform(0.6, 1.8), 0.2, 6.0
        )
        cell._params["oxidative_stress_sensitivity"] = clamp(
            cell._params["oxidative_stress_sensitivity"] + rng.uniform(-0.20, 0.20), 0.6, 1.5
        )
        cell._params["genetic_insulin_prior"] = clamp(
            cell._params["genetic_insulin_prior"] + rng.uniform(-0.10, 0.10), 0.7, 1.3
        )
    elif slot_id == "unified_world_model":
        met = gt_registry.get("bio.metabolic_hepatic")
        cv = gt_registry.get("bio.cardiovascular")
        cell = gt_registry.get("bio.genomics_virtual_cell")
        img = gt_registry.get("bio.imaging_anatomy")
        met._params["baseline_fasting_glucose_mg_dl"] = clamp(
            met._params["baseline_fasting_glucose_mg_dl"] + rng.uniform(6.0, 14.0), 72.0, 135.0
        )
        cv._params["baseline_hrv_ms"] = clamp(cv._params["baseline_hrv_ms"] - rng.uniform(4.0, 10.0), 30.0, 110.0)
        cell._params["baseline_hs_crp_mg_l"] = clamp(
            cell._params["baseline_hs_crp_mg_l"] + rng.uniform(0.4, 1.0), 0.2, 5.0
        )
        bm = clamp(img._params["body_mass_kg"] + rng.uniform(2.0, 6.0), 50.0, 120.0)
        img._params["body_mass_kg"] = bm
        gt_registry.get("bio.musculoskeletal")._params["body_mass_kg"] = bm


def _replace_slot_plugin_by_position(
    slot_plugin_id: str,
    replacement: BioPlugin,
) -> BioPluginRegistry:
    """Build a fresh BioPluginRegistry replacing the incumbent slot plugin strictly by position."""
    base_plugins = BioPluginRegistry.with_builtin_pack(discover_external=False).ordered_plugins()
    replaced = False
    assembled: list[BioPlugin] = []
    for p in base_plugins:
        if p.metadata.plugin_id == slot_plugin_id:
            assembled.append(replacement)
            replaced = True
        else:
            assembled.append(p)
    if not replaced:
        assembled.append(replacement)
    return BioPluginRegistry(assembled)


class _CandidateStepAuditProxy(BioPlugin):
    """Internal BioPlugin proxy auditing candidate step() input-state immutability and cloning."""

    def __init__(self, inner: BioPlugin) -> None:
        self._inner = inner
        self.step_violations: list[str] = []

    @property
    def metadata(self) -> BioPluginMetadata:
        return self._inner.metadata

    @property
    def name(self) -> str:
        return self._inner.name

    @property
    def scale(self) -> ScaleLevel:
        return self._inner.scale

    @property
    def fidelity(self) -> Any:
        return self._inner.fidelity

    @fidelity.setter
    def fidelity(self, value: Any) -> None:
        self._inner.fidelity = value

    @property
    def nominal_dt_seconds(self) -> float:
        return self._inner.nominal_dt_seconds

    @property
    def temporal_tier(self) -> int:
        return self._inner.temporal_tier

    @property
    def substep_dt_seconds(self) -> float | None:
        return self._inner.substep_dt_seconds

    @property
    def last_step_telemetry(self) -> dict[str, Any]:
        return self._inner.last_step_telemetry

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        return self._inner.assimilate(observations)

    def calibrate(self, observations: dict[str, Any]) -> None:
        self._inner.calibrate(observations)

    def export_state(self) -> dict[str, Any]:
        return self._inner.export_state()

    def load_state(self, saved: dict[str, Any]) -> None:
        self._inner.load_state(saved)

    def effective_fidelity_basis(self) -> str:
        return self._inner.effective_fidelity_basis()

    def calibration_status(self) -> str:
        return self._inner.calibration_status()

    def detect_native_backends(self) -> dict[str, bool]:
        return self._inner.detect_native_backends()

    def active_backend_mode(self) -> str:
        return self._inner.active_backend_mode()

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        before_snap: dict[str, Any] | None = None
        try:
            before_snap = state.to_dict()
        except Exception:  # noqa: BLE001
            before_snap = None

        res = self._inner.step(state, intervention, incoming_boundaries, dt_seconds)

        if before_snap is not None:
            try:
                after_snap = state.to_dict()
                mutated = after_snap != before_snap
            except Exception:  # noqa: BLE001
                mutated = True
            if mutated:
                self.step_violations.append(
                    "mutated_input_world_state: candidate plugin mutated input WorldState in place"
                )

        if isinstance(res, EngineStepResult) and res.state is state:
            self.step_violations.append(
                "returned_uncloned_world_state: candidate plugin returned input WorldState without cloning"
            )

        return res

    def __getattr__(self, attr: str) -> Any:
        if attr.startswith("__") and attr.endswith("__"):
            raise AttributeError(attr)
        return getattr(self._inner, attr)


class EvolutionArena:
    """Prospective Champion-Challenger VVUQ evaluation harness for all 7 AI Evolution Slots."""

    def __init__(
        self,
        evolution_registry: ModelEvolutionRegistry | None = None,
        *,
        config_path: Path | str | None = None,
    ) -> None:
        if evolution_registry is not None:
            self.evolution_registry = evolution_registry
        else:
            cfg = Path(config_path) if config_path is not None else _default_evolution_config()
            self.evolution_registry = ModelEvolutionRegistry.from_yaml(cfg)

    def generate_synthetic_dataset(
        self,
        slot_id: str,
        *,
        seed: int = 42,
        subject_pseudonym: str = "SUBJ-ARENA000001",
        n_days: int = 18,
        split_ratio: float = 0.7,
    ) -> BenchmarkDataset:
        """Generate a deterministic seeded chronological prospective split for one slot."""
        if slot_id not in SLOT_BENCHMARK_SPECS:
            raise KeyError(
                f"Unknown evolution slot '{slot_id}'. Valid slots: {', '.join(SLOT_BENCHMARK_SPECS)}."
            )
        spec = SLOT_BENCHMARK_SPECS[slot_id]
        rng = _slot_rng(seed, slot_id)
        gt_registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
        _apply_ground_truth_perturbations(gt_registry, slot_id, rng)

        interventions = _safe_intervention_schedule(rng, slot_id, n_days)
        anchor = datetime(2026, 1, 1, 0, 0, tzinfo=timezone.utc)
        initial = WorldState(subject_pseudonym=subject_pseudonym, timestamp=anchor)
        traj = gt_registry.build_orchestrator().run_trajectory(initial, interventions)

        cut = max(2, min(n_days - 2, int(n_days * split_ratio)))
        train_obs: list[NormalizedObservation] = []
        test_obs: list[NormalizedObservation] = []
        fq_target = f"{spec.target_scale.value}.{spec.target_metric}"
        target_domain = PHYSIOLOGICAL_BOUNDS.get(fq_target)

        def _noisy(val: float, sigma: float, bounds: tuple[float, float] | None) -> float:
            noisy = float(val) + rng.gauss(0.0, sigma)
            if bounds is not None:
                noisy = clamp(noisy, bounds[0], bounds[1])
            return round(noisy, 5)

        for day_idx, rec in enumerate(traj):
            ts_str = rec.state.timestamp.isoformat()
            raw_target = _get_state_metric_or_none(rec.state, spec.target_scale, spec.target_metric)
            if raw_target is None or not _is_finite_real(raw_target):
                continue
            obs_target = NormalizedObservation(
                metric=spec.target_metric,
                value=_noisy(float(raw_target), spec.sigma_obs, target_domain),
                unit=spec.unit,
                modality=spec.modality,
                observed_at=ts_str,
                source="arena_synthetic_prospective",
                measurement_std=spec.sigma_obs,
            )

            if day_idx < cut:
                train_obs.append(obs_target)
                # Add auxiliary slot-relevant training observations for genuine Bayesian calibration
                if slot_id == "segmentation_3d":
                    for aux_m, aux_s, aux_sig in (
                        ("body_mass_kg", ScaleLevel.MUSCULOSKELETAL, 0.35),
                        ("skeletal_muscle_mass_kg", ScaleLevel.MUSCULOSKELETAL, 0.35),
                    ):
                        v = _get_state_metric_or_none(rec.state, aux_s, aux_m)
                        if v is not None:
                            train_obs.append(
                                NormalizedObservation(
                                    metric=aux_m,
                                    value=_noisy(float(v), aux_sig, PHYSIOLOGICAL_BOUNDS.get(f"{aux_s.value}.{aux_m}")),
                                    unit="kg",
                                    modality="mri_segmentation",
                                    observed_at=ts_str,
                                    source="arena_synthetic_prospective",
                                    measurement_std=aux_sig,
                                )
                            )
                elif slot_id == "biomechanics_surrogate":
                    bm = _get_state_metric_or_none(rec.state, ScaleLevel.MUSCULOSKELETAL, "body_mass_kg")
                    if bm is not None:
                        train_obs.append(
                            NormalizedObservation(
                                metric="body_mass_kg",
                                value=_noisy(float(bm), 0.35, PHYSIOLOGICAL_BOUNDS.get("musculoskeletal.body_mass_kg")),
                                unit="kg",
                                modality="mocap_opencap",
                                observed_at=ts_str,
                                source="arena_synthetic_prospective",
                                measurement_std=0.35,
                            )
                        )
                elif slot_id == "tissue_fem_surrogate":
                    t_sc = _get_state_metric_or_none(rec.state, ScaleLevel.TISSUE_FEM, "bone_density_t_score")
                    if t_sc is not None:
                        train_obs.append(
                            NormalizedObservation(
                                metric="bone_density_t_score",
                                value=round(float(t_sc) + rng.gauss(0.0, 0.08), 4),
                                unit="t_score",
                                modality="mri_segmentation",
                                observed_at=ts_str,
                                source="arena_synthetic_prospective",
                                measurement_std=0.08,
                            )
                        )
                elif slot_id == "metabolic_timeseries":
                    for aux_m, aux_sig in (("fasting_glucose_mg_dl", 2.5), ("cgm_mean_glucose_mg_dl", 3.0)):
                        v = _get_state_metric_or_none(rec.state, ScaleLevel.PHYSIOLOGY, aux_m)
                        if v is not None:
                            train_obs.append(
                                NormalizedObservation(
                                    metric=aux_m,
                                    value=_noisy(float(v), aux_sig, PHYSIOLOGICAL_BOUNDS.get(f"physiology.{aux_m}")),
                                    unit="mg/dL",
                                    modality="cgm",
                                    observed_at=ts_str,
                                    source="arena_synthetic_prospective",
                                    measurement_std=aux_sig,
                                )
                            )
                elif slot_id == "virtual_cell_foundation":
                    gt_crp = gt_registry.get("bio.genomics_virtual_cell")._params["baseline_hs_crp_mg_l"]
                    train_obs.append(
                        NormalizedObservation(
                            metric="hs_crp_mg_l",
                            value=round(max(0.05, gt_crp + rng.gauss(0.0, 0.15)), 4),
                            unit="mg/L",
                            modality="blood_lab",
                            observed_at=ts_str,
                            source="arena_synthetic_prospective",
                            measurement_std=0.15,
                        )
                    )
                elif slot_id == "unified_world_model":
                    for aux_m, aux_s, aux_sig, aux_mod in (
                        ("fasting_glucose_mg_dl", ScaleLevel.PHYSIOLOGY, 2.5, "blood_lab"),
                        ("hrv_rmssd_ms", ScaleLevel.PHYSIOLOGY, 3.5, "wearable"),
                        ("body_mass_kg", ScaleLevel.MUSCULOSKELETAL, 0.35, "wearable"),
                    ):
                        v = _get_state_metric_or_none(rec.state, aux_s, aux_m)
                        if v is not None:
                            train_obs.append(
                                NormalizedObservation(
                                    metric=aux_m,
                                    value=_noisy(float(v), aux_sig, PHYSIOLOGICAL_BOUNDS.get(f"{aux_s.value}.{aux_m}")),
                                    unit="canonical",
                                    modality=aux_mod,
                                    observed_at=ts_str,
                                    source="arena_synthetic_prospective",
                                    measurement_std=aux_sig,
                                )
                            )
            else:
                test_obs.append(obs_target)

        return BenchmarkDataset(
            slot_id=slot_id,
            subject_pseudonym=subject_pseudonym,
            train_observations=tuple(train_obs),
            test_observations=tuple(test_obs),
            interventions=tuple(interventions[cut:]),
            target_scale=spec.target_scale,
            target_metric=spec.target_metric,
            data_source="synthetic_prospective",
            seed=seed,
            split_ratio=split_ratio,
            initial_timestamp=anchor.isoformat(),
            train_interventions=tuple(interventions[:cut]),
        )

    def build_dataset_from_store(
        self,
        slot_id: str,
        store: TwinStore,
        *,
        seed: int = 42,
        split_ratio: float = 0.7,
        min_test_points: int = 3,
    ) -> BenchmarkDataset:
        """Build a zero-leakage prospective split from TwinStore, falling back to synthetic if sparse."""
        if slot_id not in SLOT_BENCHMARK_SPECS:
            raise KeyError(
                f"Unknown evolution slot '{slot_id}'. Valid slots: {', '.join(SLOT_BENCHMARK_SPECS)}."
            )
        spec = SLOT_BENCHMARK_SPECS[slot_id]
        train_raw, test_raw = store.get_prospective_splits(split_ratio=split_ratio)

        def _safe_parse_ts(raw_ts: str) -> datetime | None:
            try:
                return _parse_utc_iso(raw_ts)
            except (ValueError, TypeError):
                return None

        train_pairs: list[tuple[datetime, NormalizedObservation]] = []
        for obs in train_raw:
            dt = _safe_parse_ts(obs.observed_at)
            if dt is not None:
                train_pairs.append((dt, obs))
        train_pairs.sort(key=lambda pair: pair[0])
        train_sorted = [obs for _, obs in train_pairs]

        if train_pairs:
            train_max_dt = train_pairs[-1][0]
            test_pairs: list[tuple[datetime, NormalizedObservation]] = []
            for obs in test_raw:
                if obs.metric not in spec.metric_map or not _is_finite_real(obs.value):
                    continue
                dt = _safe_parse_ts(obs.observed_at)
                if dt is not None and dt > train_max_dt:
                    test_pairs.append((dt, obs))
            test_pairs.sort(key=lambda pair: pair[0])
            matched_test = [obs for _, obs in test_pairs]
        else:
            matched_test = []

        if len(train_sorted) >= 1 and len(matched_test) >= min_test_points:
            # Determine unique chronological UTC instants in strictly prospective test split
            unique_instants = list(dict.fromkeys(dt for dt, _ in test_pairs))
            inferred_interventions = tuple(Intervention() for _ in unique_instants)
            first_ts = train_sorted[-1].observed_at
            return BenchmarkDataset(
                slot_id=slot_id,
                subject_pseudonym=store.subject_pseudonym,
                train_observations=tuple(train_sorted),
                test_observations=tuple(matched_test),
                interventions=inferred_interventions,
                target_scale=spec.target_scale,
                target_metric=spec.target_metric,
                data_source="twin_store_prospective",
                seed=seed,
                split_ratio=split_ratio,
                initial_timestamp=first_ts,
                train_interventions=(),
            )

        return self.generate_synthetic_dataset(
            slot_id,
            seed=seed,
            subject_pseudonym=store.subject_pseudonym,
            split_ratio=split_ratio,
        )

    def evaluate_candidate(
        self,
        slot: AIEvolutionSlot,
        candidate_plugin: BioPlugin,
        dataset: BenchmarkDataset,
        *,
        model_name: str,
    ) -> CandidateEvalResult:
        """Run zero-leakage prospective evaluation for one Champion or Challenger BioPlugin."""
        spec = SLOT_BENCHMARK_SPECS[slot.slot_id]
        audit_proxy = _CandidateStepAuditProxy(candidate_plugin)
        registry = _replace_slot_plugin_by_position(slot.plugin_id, audit_proxy)
        extra_violations: list[str] = []

        # Assimilate ONLY train_observations across all plugins from fresh priors (zero leakage!)
        for plugin in registry.ordered_plugins():
            try:
                plugin.assimilate(list(dataset.train_observations))
            except Exception as exc:  # noqa: BLE001
                extra_violations.append(
                    f"assimilate_exception ({plugin.metadata.plugin_id}): {type(exc).__name__}: {exc}"
                )

        orchestrator = registry.build_orchestrator()
        start_dt = _parse_utc_iso(dataset.initial_timestamp)
        state = WorldState(subject_pseudonym=dataset.subject_pseudonym, timestamp=start_dt)

        # Warm-start through train period without scoring test observations
        if dataset.train_interventions:
            for inv in dataset.train_interventions:
                try:
                    prev_snap = state.to_dict()
                    next_state, emitted_boundaries = orchestrator.step(state, inv, dt_seconds=86400.0)
                    extra_violations.extend(
                        audit_physiological_invariants(
                            next_state,
                            prev_input_snapshot=prev_snap,
                            input_state_after=state,
                            emitted_boundaries=emitted_boundaries,
                        )
                    )
                    state = next_state
                except Exception as exc:  # noqa: BLE001
                    extra_violations.append(f"train_step_exception: {type(exc).__name__}: {exc}")
                    break
        else:
            try:
                prev_snap = state.to_dict()
                next_state, emitted_boundaries = orchestrator.step(state, Intervention(), dt_seconds=86400.0)
                extra_violations.extend(
                    audit_physiological_invariants(
                        next_state,
                        prev_input_snapshot=prev_snap,
                        input_state_after=state,
                        emitted_boundaries=emitted_boundaries,
                    )
                )
                state = next_state
            except Exception as exc:  # noqa: BLE001
                extra_violations.append(f"warmup_step_exception: {type(exc).__name__}: {exc}")

        # Group test observations chronologically by UTC timestamp instant
        grouped_test: list[tuple[str, list[NormalizedObservation]]] = []
        for obs in dataset.test_observations:
            if grouped_test and _parse_utc_iso(grouped_test[-1][0]) == _parse_utc_iso(obs.observed_at):
                grouped_test[-1][1].append(obs)
            else:
                grouped_test.append((obs.observed_at, [obs]))

        records: list[tuple[str, float, float, float, float, float, float]] = []
        valid_pairs: list[tuple[str, float, float]] = []
        prev_dt = _parse_utc_iso(dataset.initial_timestamp) if not dataset.train_interventions else state.timestamp

        for step_idx, (ts_str, obs_group) in enumerate(grouped_test):
            inv = (
                dataset.interventions[step_idx]
                if step_idx < len(dataset.interventions)
                else Intervention()
            )
            try:
                if dataset.data_source == "twin_store_prospective":
                    obs_dt = _parse_utc_iso(ts_str)
                    raw_gap_days = (obs_dt - prev_dt).total_seconds() / 86400.0
                    gap_days = clamp(raw_gap_days, 1.0 / 24.0, 30.0) if raw_gap_days > 0.0 else 1.0
                    prev_dt = obs_dt
                    if gap_days >= 1.0:
                        n_substeps = max(1, int(round(gap_days)))
                        for _ in range(n_substeps):
                            prev_snap = state.to_dict()
                            next_state, emitted_boundaries = orchestrator.step(state, inv, dt_seconds=86400.0)
                            extra_violations.extend(
                                audit_physiological_invariants(
                                    next_state,
                                    prev_input_snapshot=prev_snap,
                                    input_state_after=state,
                                    emitted_boundaries=emitted_boundaries,
                                )
                            )
                            state = next_state
                    else:
                        prev_snap = state.to_dict()
                        next_state, emitted_boundaries = orchestrator.step(
                            state, inv, dt_seconds=gap_days * 86400.0
                        )
                        extra_violations.extend(
                            audit_physiological_invariants(
                                next_state,
                                prev_input_snapshot=prev_snap,
                                input_state_after=state,
                                emitted_boundaries=emitted_boundaries,
                            )
                        )
                        state = next_state
                else:
                    prev_snap = state.to_dict()
                    next_state, emitted_boundaries = orchestrator.step(state, inv, dt_seconds=86400.0)
                    extra_violations.extend(
                        audit_physiological_invariants(
                            next_state,
                            prev_input_snapshot=prev_snap,
                            input_state_after=state,
                            emitted_boundaries=emitted_boundaries,
                        )
                    )
                    state = next_state
            except Exception as exc:  # noqa: BLE001
                extra_violations.append(f"test_step_exception (step={step_idx}): {type(exc).__name__}: {exc}")
                continue

            for obs in obs_group:
                mapped = spec.metric_map.get(obs.metric)
                if mapped is None:
                    continue
                m_scale, m_key = mapped
                pred = _get_state_metric_or_none(state, m_scale, m_key)
                if pred is None:
                    extra_violations.append(
                        f"missing_predicted_metric: {m_scale.value}.{m_key} at step {step_idx}"
                    )
                    continue
                if not _is_finite_real(pred):
                    records.append((m_key, float(obs.value), float("nan"), 0.0, 0.0, 0.0, 0.0))
                    continue

                pred_f = float(pred)
                l90, u90, l50, u50 = _resolve_ci_bounds(state, m_scale, m_key, pred_f, spec)
                records.append((m_key, float(obs.value), pred_f, l90, u90, l50, u50))
                if all(_is_finite_real(x) for x in (obs.value, pred_f, l90, u90, l50, u50)):
                    valid_pairs.append((m_key, float(obs.value), pred_f))

        if audit_proxy.step_violations:
            extra_violations.extend(audit_proxy.step_violations)

        # Deduplicate repeated identical violation messages while preserving count of unique/total events
        metrics = compute_vvuq_metrics(records, extra_violations=extra_violations)
        slot_val = _compute_slot_metric(spec, metrics, valid_pairs)
        passed_safety = (
            metrics.physiological_invariant_violations == 0
            and len(metrics.safety_violations) == 0
            and metrics.n_points > 0
            and _is_finite_real(slot_val)
        )
        meets_target = passed_safety and _meets_target(
            slot_val, slot.target_threshold, spec.optimization_direction
        )

        return CandidateEvalResult(
            model_name=model_name,
            plugin_id=candidate_plugin.metadata.plugin_id,
            slot_id=slot.slot_id,
            metrics=metrics,
            slot_metric_name=slot.benchmark_metric,
            slot_metric_value=slot_val,
            optimization_direction=spec.optimization_direction,
            target_threshold=slot.target_threshold,
            meets_slot_target=meets_target,
            passed_safety=passed_safety,
        )

    def run_benchmark(
        self,
        slot_id: str = "all",
        *,
        store_dir: Path | str | None = None,
        challenger: str | BioPlugin | type[BioPlugin] | None = None,
        seed: int = 42,
        min_ci90_coverage_pct: float = 70.0,
    ) -> ArenaBenchmarkReport:
        """Run Champion-Challenger prospective benchmark across one or all 7 AI Evolution Slots."""
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise ValueError(f"seed must be an integer, got {seed!r}.")
        if not _is_finite_real(min_ci90_coverage_pct) or not (0.0 <= float(min_ci90_coverage_pct) <= 100.0):
            raise ValueError(
                f"min_ci90_coverage_pct must be a finite number in [0.0, 100.0], got {min_ci90_coverage_pct!r}."
            )

        resolved_challenger_template: BioPlugin | None = None
        challenger_is_instance = False
        if challenger is not None:
            if isinstance(challenger, str):
                resolved_challenger_template = load_challenger_plugin(challenger)
                challenger_is_instance = True
            elif isinstance(challenger, type) and issubclass(challenger, BioPlugin):
                resolved_challenger_template = challenger()
                challenger_is_instance = False
            elif isinstance(challenger, BioPlugin):
                resolved_challenger_template = challenger
                challenger_is_instance = True
            else:
                raise TypeError("challenger must be a 'module:Class' string, BioPlugin subclass, or BioPlugin instance.")

        all_slots = self.evolution_registry.slots
        if slot_id == "all":
            if resolved_challenger_template is not None:
                matching = [
                    s for s in all_slots if s.plugin_id == resolved_challenger_template.metadata.plugin_id
                ]
                if len(matching) == 1:
                    target_slots = matching
                else:
                    raise ValueError(
                        "Specify --slot <slot_id> when evaluating a custom --challenger."
                    )
            else:
                target_slots = all_slots
        else:
            try:
                target_slots = [self.evolution_registry.get(slot_id)]
            except KeyError as exc:
                valid = ", ".join(s.slot_id for s in all_slots)
                raise KeyError(f"Unknown evolution slot '{slot_id}'. Valid slots: {valid}.") from exc

        store: TwinStore | None = None
        subject_pseudonym = "SUBJ-ARENA000001"
        if store_dir is not None:
            s_path = Path(store_dir)
            if (s_path / "twin_state.json").exists() or (s_path / "twin_store.sqlite").exists():
                store = TwinStore(s_path)
                subject_pseudonym = store.subject_pseudonym

        decisions: list[PromotionDecision] = []
        data_sources: dict[str, str] = {}
        generated_at = datetime.now(timezone.utc).isoformat()

        for slot in target_slots:
            spec = SLOT_BENCHMARK_SPECS[slot.slot_id]
            if store is not None:
                dataset = self.build_dataset_from_store(slot.slot_id, store, seed=seed)
            else:
                dataset = self.generate_synthetic_dataset(
                    slot.slot_id, seed=seed, subject_pseudonym=subject_pseudonym
                )
            data_sources[slot.slot_id] = dataset.data_source

            # Fresh incumbent champion plugin
            champion_plugin = BioPluginRegistry.with_builtin_pack(discover_external=False).get(slot.plugin_id)
            champion_res = self.evaluate_candidate(
                slot,
                champion_plugin,
                dataset,
                model_name=slot.active_model,
            )

            # Fresh challenger plugin (custom or default AdaptiveCalibrationChallenger)
            if resolved_challenger_template is not None:
                if challenger_is_instance:
                    challenger_plugin = copy.deepcopy(resolved_challenger_template)
                else:
                    challenger_plugin = type(resolved_challenger_template)()
                challenger_name = challenger_plugin.metadata.name
            else:
                fresh_incumbent = BioPluginRegistry.with_builtin_pack(discover_external=False).get(slot.plugin_id)
                candidate_label = (
                    slot.future_candidates[0]
                    if slot.future_candidates
                    else f"{slot.active_model} (Adaptive Challenger)"
                )
                challenger_plugin = AdaptiveCalibrationChallenger(
                    fresh_incumbent,
                    slot_spec=spec,
                    candidate_label=candidate_label,
                )
                challenger_name = candidate_label

            challenger_res = self.evaluate_candidate(
                slot,
                challenger_plugin,
                dataset,
                model_name=challenger_name,
            )

            decision = decide_promotion(
                slot,
                champion_res,
                challenger_res,
                dataset,
                min_ci90_coverage_pct=min_ci90_coverage_pct,
                timestamp=generated_at,
            )
            decisions.append(decision)

        policy_horizon = str(self.evolution_registry.policy.get("horizon", "2026-2036"))
        promotion_rule = str(self.evolution_registry.policy.get("promotion_rule", ""))
        report_hash_payload = {
            "schema_version": ARENA_SCHEMA_VERSION,
            "policy_horizon": policy_horizon,
            "seed": int(seed),
            "decision_hashes": [d.reproducibility_hash for d in decisions],
        }
        report_hash = hashlib.sha256(
            json.dumps(report_hash_payload, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
        ).hexdigest()

        return ArenaBenchmarkReport(
            schema_version=ARENA_SCHEMA_VERSION,
            generated_at=generated_at,
            policy_horizon=policy_horizon,
            promotion_rule=promotion_rule,
            subject_pseudonym=subject_pseudonym,
            seed=seed,
            decisions=tuple(decisions),
            reproducibility_hash=report_hash,
            data_sources=data_sources,
            non_diagnostic_disclaimer=NON_DIAGNOSTIC_DISCLAIMER,
        )
