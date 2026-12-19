"""Counterfactual Multi-Objective Pareto Optimizer (Deterministic Pure-Python LHS + Constrained NSGA-II)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import random
from typing import Any

from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.coupling.assimilation import NON_DIAGNOSTIC_DISCLAIMER
from human_worldmodel.coupling.orchestrator import MultiRateConfig, MultiscaleOrchestrator
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.store import TwinStore

ALARA_SAFETY_NOTE = (
    "ALARA compliance: counterfactual protocol optimization uses zero ionizing radiation; "
    "never schedule CT/PET/X-ray imaging solely to refine simulation models."
)

DEFAULT_ANCHOR_TIMESTAMP = datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc)

DECISION_VARIABLE_NAMES: tuple[str, ...] = (
    "exercise_minutes",
    "exercise_intensity",
    "resistance_load_bw",
    "sleep_hours",
    "carbohydrate_grams",
    "protein_grams",
)

OBJECTIVE_NAMES: tuple[str, ...] = (
    "whole_body_resilience_score",
    "biological_aging_pace",
    "structural_injury_risk_index",
)

SAFETY_CONSTRAINT_KEYS: tuple[str, ...] = (
    "structural_injury_risk_index",
    "l4_l5_disc_von_mises_mpa",
    "knee_cartilage_peak_strain_pct",
    "lumbar_micro_damage_index",
    "glucose_nadir_mg_dl",
    "postprandial_peak_glucose_mg_dl",
    "fasting_glucose_mg_dl",
    "systolic_bp_mmhg",
    "cns_fatigue_index",
    "ood_warning_flag",
)

_MAX_EXPORT_CROWDING = 1e6


def _validate_finite(
    val: Any,
    name: str,
    *,
    min_val: float | None = None,
    max_val: float | None = None,
) -> float:
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        raise ValueError(f"{name} must be a finite real number, got {val!r}.")
    fval = float(val)
    if not math.isfinite(fval):
        raise ValueError(f"{name} must be finite, got {val!r}.")
    if min_val is not None and fval < min_val:
        raise ValueError(f"{name} must be >= {min_val}, got {fval}.")
    if max_val is not None and fval > max_val:
        raise ValueError(f"{name} must be <= {max_val}, got {fval}.")
    return fval


def _validate_positive_int(val: Any, name: str, *, min_val: int = 1) -> int:
    if isinstance(val, bool) or not isinstance(val, int) or val < min_val:
        raise ValueError(f"{name} must be an integer >= {min_val}, got {val!r}.")
    return int(val)


def _store_exists(store_dir: Path) -> bool:
    return (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists()


@dataclass(frozen=True)
class OptimizationBounds:
    """Decision-variable search box for daily lifestyle & training Intervention protocols."""

    exercise_minutes: tuple[float, float] = (0.0, 120.0)
    exercise_intensity: tuple[float, float] = (0.0, 0.95)
    resistance_load_bw: tuple[float, float] = (0.0, 1.5)
    sleep_hours: tuple[float, float] = (5.5, 9.5)
    carbohydrate_grams: tuple[float, float] = (80.0, 400.0)
    protein_grams: tuple[float, float] = (60.0, 220.0)
    stress_index: float = 0.30

    def __post_init__(self) -> None:
        for field_name in DECISION_VARIABLE_NAMES:
            raw = getattr(self, field_name)
            if not isinstance(raw, (tuple, list)) or len(raw) != 2:
                raise ValueError(f"{field_name} must be a (lo, hi) 2-tuple, got {raw!r}.")
            lo = _validate_finite(raw[0], f"{field_name}[0]", min_val=0.0)
            hi = _validate_finite(raw[1], f"{field_name}[1]", min_val=0.0)
            if lo > hi:
                raise ValueError(f"{field_name} lower bound ({lo}) must be <= upper bound ({hi}).")
            object.__setattr__(self, field_name, (lo, hi))
        stress = _validate_finite(self.stress_index, "stress_index", min_val=0.0, max_val=1.0)
        object.__setattr__(self, "stress_index", stress)

    def as_tuples(self) -> tuple[tuple[str, float, float], ...]:
        return tuple(
            (name, getattr(self, name)[0], getattr(self, name)[1])
            for name in DECISION_VARIABLE_NAMES
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "exercise_minutes": [self.exercise_minutes[0], self.exercise_minutes[1]],
            "exercise_intensity": [self.exercise_intensity[0], self.exercise_intensity[1]],
            "resistance_load_bw": [self.resistance_load_bw[0], self.resistance_load_bw[1]],
            "sleep_hours": [self.sleep_hours[0], self.sleep_hours[1]],
            "carbohydrate_grams": [self.carbohydrate_grams[0], self.carbohydrate_grams[1]],
            "protein_grams": [self.protein_grams[0], self.protein_grams[1]],
            "stress_index": self.stress_index,
        }


@dataclass(frozen=True)
class SafetyConstraints:
    """Hard physiological, FEM biomechanical, glycemic, cardiovascular, CNS, and OOD safety guards."""

    max_injury_risk: float = 0.45
    max_l4_l5_stress_mpa: float = 2.8
    max_knee_strain_pct: float = 22.0
    max_lumbar_micro_damage: float = 0.40
    min_glucose_nadir_mg_dl: float = 70.0
    max_postprandial_glucose_mg_dl: float = 165.0
    max_fasting_glucose_mg_dl: float = 115.0
    max_sbp_mmhg: float = 145.0
    max_cns_fatigue: float = 0.75
    reject_ood: bool = True

    def __post_init__(self) -> None:
        float_fields = (
            "max_injury_risk",
            "max_l4_l5_stress_mpa",
            "max_knee_strain_pct",
            "max_lumbar_micro_damage",
            "min_glucose_nadir_mg_dl",
            "max_postprandial_glucose_mg_dl",
            "max_fasting_glucose_mg_dl",
            "max_sbp_mmhg",
            "max_cns_fatigue",
        )
        for fname in float_fields:
            fval = _validate_finite(getattr(self, fname), fname, min_val=0.0)
            object.__setattr__(self, fname, fval)
        if not isinstance(self.reject_ood, bool):
            raise ValueError(f"reject_ood must be bool, got {self.reject_ood!r}.")

    def to_dict(self) -> dict[str, Any]:
        return {
            "max_injury_risk": self.max_injury_risk,
            "max_l4_l5_stress_mpa": self.max_l4_l5_stress_mpa,
            "max_knee_strain_pct": self.max_knee_strain_pct,
            "max_lumbar_micro_damage": self.max_lumbar_micro_damage,
            "min_glucose_nadir_mg_dl": self.min_glucose_nadir_mg_dl,
            "max_postprandial_glucose_mg_dl": self.max_postprandial_glucose_mg_dl,
            "max_fasting_glucose_mg_dl": self.max_fasting_glucose_mg_dl,
            "max_sbp_mmhg": self.max_sbp_mmhg,
            "max_cns_fatigue": self.max_cns_fatigue,
            "reject_ood": self.reject_ood,
        }


@dataclass(frozen=True)
class ParetoSolution:
    """One evaluated intervention protocol with objectives, safety margins, and uncertainty bounds."""

    rank: int
    crowding_distance: float
    protocol: dict[str, float]
    objectives: dict[str, float]
    safety_metrics: dict[str, float]
    safety_margins: dict[str, float]
    uncertainty: dict[str, dict[str, float]]
    feasible: bool
    ood_warning: bool
    constraint_violations: tuple[str, ...] = ()
    total_violation_score: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        cd = float(self.crowding_distance)
        if not math.isfinite(cd):
            cd = _MAX_EXPORT_CROWDING
        return {
            "rank": int(self.rank),
            "crowding_distance": round(cd, 6),
            "protocol": {k: round(float(v), 4) for k, v in self.protocol.items()},
            "objectives": {k: round(float(v), 6) for k, v in self.objectives.items()},
            "safety_metrics": {k: round(float(v), 6) for k, v in self.safety_metrics.items()},
            "safety_margins": {k: round(float(v), 6) for k, v in self.safety_margins.items()},
            "uncertainty": {
                k: {uk: round(float(uv), 6) for uk, uv in ub_dict.items()}
                for k, ub_dict in self.uncertainty.items()
            },
            "feasible": bool(self.feasible),
            "ood_warning": bool(self.ood_warning),
            "constraint_violations": list(self.constraint_violations),
            "total_violation_score": round(float(self.total_violation_score), 6),
        }


@dataclass(frozen=True)
class ParetoOptimizationReport:
    """Complete deterministic output of safety-constrained counterfactual Pareto optimization."""

    subject_pseudonym: str
    days: int
    budget: int
    evaluations_completed: int
    seed: int
    status: str  # "OPTIMAL_FRONT_FOUND" | "NO_FEASIBLE_SOLUTIONS"
    bounds: OptimizationBounds
    constraints: SafetyConstraints
    feasible_count: int
    infeasible_count: int
    pareto_front: tuple[ParetoSolution, ...]
    recommended_balanced: ParetoSolution | None
    infeasibility_summary: dict[str, int]
    disclaimer: str = NON_DIAGNOSTIC_DISCLAIMER
    alara_note: str = ALARA_SAFETY_NOTE
    reproducibility_hash: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "subject_pseudonym": self.subject_pseudonym,
            "days": int(self.days),
            "budget": int(self.budget),
            "evaluations_completed": int(self.evaluations_completed),
            "seed": int(self.seed),
            "status": self.status,
            "bounds": self.bounds.to_dict(),
            "constraints": self.constraints.to_dict(),
            "feasible_count": int(self.feasible_count),
            "infeasible_count": int(self.infeasible_count),
            "pareto_front": [sol.to_dict() for sol in self.pareto_front],
            "recommended_balanced": (
                self.recommended_balanced.to_dict() if self.recommended_balanced is not None else None
            ),
            "infeasibility_summary": {k: int(v) for k, v in self.infeasibility_summary.items()},
            "disclaimer": self.disclaimer,
            "alara_note": self.alara_note,
            "reproducibility_hash": self.reproducibility_hash,
        }


def _is_finite_real(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val))


def _extract_state_metric(
    state: WorldState,
    scale: ScaleLevel,
    key: str,
    default: float,
) -> tuple[float, bool]:
    """Read state metric without falsy-zero masking; returns (finite_value, is_valid_finite)."""
    scale_dict = state.scales.get(scale.value)
    if not isinstance(scale_dict, dict):
        scale_dict = state.scales.get(scale)
    if not isinstance(scale_dict, dict) or key not in scale_dict:
        return float(default), True
    raw = scale_dict[key]
    if raw is None:
        return float(default), True
    if not _is_finite_real(raw):
        return float(default), False
    return float(raw), True


def _aggregate_trajectory_metric(
    states: list[WorldState],
    scale: ScaleLevel,
    key: str,
    default: float,
    *,
    mode: str,
) -> tuple[float, bool]:
    """Aggregate max/min across all trajectory states while detecting any non-finite or bool value."""
    valid_vals: list[float] = []
    all_valid = True
    for s in states:
        val, ok = _extract_state_metric(s, scale, key, default)
        if not ok:
            all_valid = False
        else:
            valid_vals.append(val)
    if not valid_vals:
        return float(default), False
    agg = min(valid_vals) if mode == "min" else max(valid_vals)
    return float(agg), all_valid


def evaluate_trajectory_safety(
    states: list[WorldState],
    constraints: SafetyConstraints,
) -> tuple[dict[str, float], dict[str, float], tuple[str, ...], float, bool]:
    """Evaluate all 10 hard safety constraints across every day of a simulated trajectory."""
    if not states:
        raise ValueError("states must be non-empty")

    mx_inj, ok_inj = _aggregate_trajectory_metric(
        states, ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.0, mode="max"
    )
    mx_disc, ok_disc = _aggregate_trajectory_metric(
        states, ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa", 0.0, mode="max"
    )
    mx_knee, ok_knee = _aggregate_trajectory_metric(
        states, ScaleLevel.TISSUE_FEM, "knee_cartilage_peak_strain_pct", 0.0, mode="max"
    )
    mx_dmg, ok_dmg = _aggregate_trajectory_metric(
        states, ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index", 0.0, mode="max"
    )
    mn_nad, ok_nad = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl", 80.0, mode="min"
    )
    mx_pp, ok_pp = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 120.0, mode="max"
    )
    mx_fg, ok_fg = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 90.0, mode="max"
    )
    mx_sbp, ok_sbp = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0, mode="max"
    )
    mx_cns, ok_cns = _aggregate_trajectory_metric(
        states, ScaleLevel.NEURAL, "cns_fatigue_index", 0.0, mode="max"
    )
    mx_ood, ok_ood = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "ood_warning_flag", 0.0, mode="max"
    )
    mx_ood_dist, ok_ood_dist = _aggregate_trajectory_metric(
        states, ScaleLevel.PHYSIOLOGY, "ood_distance", 0.0, mode="max"
    )

    safety_metrics = {
        "structural_injury_risk_index": mx_inj,
        "l4_l5_disc_von_mises_mpa": mx_disc,
        "knee_cartilage_peak_strain_pct": mx_knee,
        "lumbar_micro_damage_index": mx_dmg,
        "glucose_nadir_mg_dl": mn_nad,
        "postprandial_peak_glucose_mg_dl": mx_pp,
        "fasting_glucose_mg_dl": mx_fg,
        "systolic_bp_mmhg": mx_sbp,
        "cns_fatigue_index": mx_cns,
        "ood_warning_flag": mx_ood if ok_ood else 1.0,
    }

    safety_margins = {
        "structural_injury_risk_index": (constraints.max_injury_risk - mx_inj) if ok_inj else -1.0,
        "l4_l5_disc_von_mises_mpa": (constraints.max_l4_l5_stress_mpa - mx_disc) if ok_disc else -1.0,
        "knee_cartilage_peak_strain_pct": (constraints.max_knee_strain_pct - mx_knee) if ok_knee else -1.0,
        "lumbar_micro_damage_index": (constraints.max_lumbar_micro_damage - mx_dmg) if ok_dmg else -1.0,
        "glucose_nadir_mg_dl": (mn_nad - constraints.min_glucose_nadir_mg_dl) if ok_nad else -1.0,
        "postprandial_peak_glucose_mg_dl": (
            (constraints.max_postprandial_glucose_mg_dl - mx_pp) if ok_pp else -1.0
        ),
        "fasting_glucose_mg_dl": (constraints.max_fasting_glucose_mg_dl - mx_fg) if ok_fg else -1.0,
        "systolic_bp_mmhg": (constraints.max_sbp_mmhg - mx_sbp) if ok_sbp else -1.0,
        "cns_fatigue_index": (constraints.max_cns_fatigue - mx_cns) if ok_cns else -1.0,
        "ood_warning_flag": 0.0 if (ok_ood and mx_ood == 0.0) else -1.0,
    }

    violations: list[str] = []
    norm_viol = 0.0
    nonfinite_penalty = 10.0

    if not ok_inj:
        violations.append("structural_injury_risk_index")
        norm_viol += nonfinite_penalty
    elif mx_inj > constraints.max_injury_risk:
        violations.append("structural_injury_risk_index")
        norm_viol += (mx_inj - constraints.max_injury_risk) / max(constraints.max_injury_risk, 0.1)

    if not ok_disc:
        violations.append("l4_l5_disc_von_mises_mpa")
        norm_viol += nonfinite_penalty
    elif mx_disc > constraints.max_l4_l5_stress_mpa:
        violations.append("l4_l5_disc_von_mises_mpa")
        norm_viol += (mx_disc - constraints.max_l4_l5_stress_mpa) / max(
            constraints.max_l4_l5_stress_mpa, 0.5
        )

    if not ok_knee:
        violations.append("knee_cartilage_peak_strain_pct")
        norm_viol += nonfinite_penalty
    elif mx_knee > constraints.max_knee_strain_pct:
        violations.append("knee_cartilage_peak_strain_pct")
        norm_viol += (mx_knee - constraints.max_knee_strain_pct) / max(
            constraints.max_knee_strain_pct, 5.0
        )

    if not ok_dmg:
        violations.append("lumbar_micro_damage_index")
        norm_viol += nonfinite_penalty
    elif mx_dmg > constraints.max_lumbar_micro_damage:
        violations.append("lumbar_micro_damage_index")
        norm_viol += (mx_dmg - constraints.max_lumbar_micro_damage) / max(
            constraints.max_lumbar_micro_damage, 0.1
        )

    if not ok_nad:
        violations.append("glucose_nadir_mg_dl")
        norm_viol += nonfinite_penalty
    elif mn_nad < constraints.min_glucose_nadir_mg_dl:
        violations.append("glucose_nadir_mg_dl")
        norm_viol += (constraints.min_glucose_nadir_mg_dl - mn_nad) / max(
            constraints.min_glucose_nadir_mg_dl, 20.0
        )

    if not ok_pp:
        violations.append("postprandial_peak_glucose_mg_dl")
        norm_viol += nonfinite_penalty
    elif mx_pp > constraints.max_postprandial_glucose_mg_dl:
        violations.append("postprandial_peak_glucose_mg_dl")
        norm_viol += (mx_pp - constraints.max_postprandial_glucose_mg_dl) / max(
            constraints.max_postprandial_glucose_mg_dl, 40.0
        )

    if not ok_fg:
        violations.append("fasting_glucose_mg_dl")
        norm_viol += nonfinite_penalty
    elif mx_fg > constraints.max_fasting_glucose_mg_dl:
        violations.append("fasting_glucose_mg_dl")
        norm_viol += (mx_fg - constraints.max_fasting_glucose_mg_dl) / max(
            constraints.max_fasting_glucose_mg_dl, 30.0
        )

    if not ok_sbp:
        violations.append("systolic_bp_mmhg")
        norm_viol += nonfinite_penalty
    elif mx_sbp > constraints.max_sbp_mmhg:
        violations.append("systolic_bp_mmhg")
        norm_viol += (mx_sbp - constraints.max_sbp_mmhg) / max(constraints.max_sbp_mmhg, 30.0)

    if not ok_cns:
        violations.append("cns_fatigue_index")
        norm_viol += nonfinite_penalty
    elif mx_cns > constraints.max_cns_fatigue:
        violations.append("cns_fatigue_index")
        norm_viol += (mx_cns - constraints.max_cns_fatigue) / max(constraints.max_cns_fatigue, 0.2)

    ood_warning = (not ok_ood) or (mx_ood > 0.0)
    if not ok_ood:
        violations.append("ood_warning_flag")
        norm_viol += nonfinite_penalty
    elif constraints.reject_ood and ood_warning:
        violations.append("ood_warning_flag")
        norm_viol += 1.0 + max(0.0, mx_ood_dist if ok_ood_dist else nonfinite_penalty)

    return safety_metrics, safety_margins, tuple(violations), norm_viol, ood_warning


@dataclass
class _EvaluatedCandidate:
    vector: tuple[float, ...]
    protocol: dict[str, float]
    objectives: dict[str, float]
    obj_min: tuple[float, float, float]  # (-resilience, aging_pace, max_injury_risk)
    safety_metrics: dict[str, float]
    safety_margins: dict[str, float]
    uncertainty: dict[str, dict[str, float]]
    feasible: bool
    ood_warning: bool
    constraint_violations: tuple[str, ...]
    total_violation_score: float
    rank: int = 1
    crowding: float = 0.0


def _constrained_dominates(a: _EvaluatedCandidate, b: _EvaluatedCandidate) -> bool:
    """Deb's constrained-domination principle with exact rounded comparison (acyclic strict partial order)."""
    if a.feasible and not b.feasible:
        return True
    if not a.feasible and b.feasible:
        return False
    if not a.feasible and not b.feasible:
        return round(a.total_violation_score, 12) < round(b.total_violation_score, 12)
    # Both feasible: exact Pareto dominance on 12-decimal-rounded minimization vector obj_min
    a_obj = tuple(round(x, 12) for x in a.obj_min)
    b_obj = tuple(round(y, 12) for y in b.obj_min)
    return all(x <= y for x, y in zip(a_obj, b_obj)) and any(x < y for x, y in zip(a_obj, b_obj))


def _fast_non_dominated_sort(
    candidates: list[_EvaluatedCandidate],
) -> list[list[int]]:
    n = len(candidates)
    if n == 0:
        return []
    dom_sets: list[list[int]] = [[] for _ in range(n)]
    dom_counts = [0] * n
    fronts: list[list[int]] = [[]]

    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            if _constrained_dominates(candidates[i], candidates[j]):
                dom_sets[i].append(j)
            elif _constrained_dominates(candidates[j], candidates[i]):
                dom_counts[i] += 1
        if dom_counts[i] == 0:
            candidates[i].rank = 1
            fronts[0].append(i)

    rank_idx = 0
    while rank_idx < len(fronts) and fronts[rank_idx]:
        next_front: list[int] = []
        for i in fronts[rank_idx]:
            for j in dom_sets[i]:
                dom_counts[j] -= 1
                if dom_counts[j] == 0:
                    candidates[j].rank = rank_idx + 2
                    next_front.append(j)
        if next_front:
            fronts.append(next_front)
        rank_idx += 1

    return [f for f in fronts if f]


def _assign_crowding_distance(
    candidates: list[_EvaluatedCandidate],
    front_indices: list[int],
) -> None:
    m = len(front_indices)
    if m == 0:
        return
    if m <= 2:
        for idx in front_indices:
            candidates[idx].crowding = math.inf
        return

    for idx in front_indices:
        candidates[idx].crowding = 0.0

    for obj_i in range(3):
        ordered = sorted(front_indices, key=lambda idx: candidates[idx].obj_min[obj_i])
        candidates[ordered[0]].crowding = math.inf
        candidates[ordered[-1]].crowding = math.inf
        f_min = candidates[ordered[0]].obj_min[obj_i]
        f_max = candidates[ordered[-1]].obj_min[obj_i]
        span = f_max - f_min
        if span <= 1e-12:
            continue
        for pos in range(1, m - 1):
            if math.isinf(candidates[ordered[pos]].crowding):
                continue
            prev_val = candidates[ordered[pos - 1]].obj_min[obj_i]
            next_val = candidates[ordered[pos + 1]].obj_min[obj_i]
            candidates[ordered[pos]].crowding += (next_val - prev_val) / span


def _latin_hypercube(
    rng: random.Random,
    bounds_tuples: tuple[tuple[str, float, float], ...],
    n_samples: int,
) -> list[tuple[float, ...]]:
    dim = len(bounds_tuples)
    columns: list[list[float]] = []
    for _, lo, hi in bounds_tuples:
        span = hi - lo
        if span <= 0.0:
            columns.append([lo for _ in range(n_samples)])
        else:
            perm = list(range(n_samples))
            rng.shuffle(perm)
            col = [lo + ((perm[i] + rng.random()) / n_samples) * span for i in range(n_samples)]
            columns.append(col)
    return [tuple(columns[j][i] for j in range(dim)) for i in range(n_samples)]


def _binary_tournament(
    rng: random.Random,
    population: list[_EvaluatedCandidate],
) -> _EvaluatedCandidate:
    n = len(population)
    if n == 1:
        return population[0]
    i, j = rng.sample(range(n), 2)
    a, b = population[i], population[j]
    if a.rank != b.rank:
        return a if a.rank < b.rank else b
    if a.crowding != b.crowding:
        return a if a.crowding > b.crowding else b
    return a if i < j else b


def _sbx_and_polynomial_mutation(
    rng: random.Random,
    p1: tuple[float, ...],
    p2: tuple[float, ...],
    bounds_tuples: tuple[tuple[str, float, float], ...],
    *,
    p_c: float = 0.9,
    eta_c: float = 15.0,
    eta_m: float = 20.0,
) -> tuple[tuple[float, ...], tuple[float, ...]]:
    dim = len(bounds_tuples)
    p_m = 1.0 / max(dim, 1)
    c1 = list(p1)
    c2 = list(p2)

    if rng.random() <= p_c:
        for j, (_, lo, hi) in enumerate(bounds_tuples):
            if hi - lo <= 1e-12:
                c1[j] = lo
                c2[j] = lo
                continue
            if rng.random() <= 0.5 and abs(p1[j] - p2[j]) > 1e-12:
                y1, y2 = (p1[j], p2[j]) if p1[j] < p2[j] else (p2[j], p1[j])
                u = rng.random()
                beta = 1.0 + (2.0 * (y1 - lo) / (y2 - y1))
                alpha = 2.0 - beta ** (-(eta_c + 1.0))
                if u <= 1.0 / alpha:
                    betaq = (u * alpha) ** (1.0 / (eta_c + 1.0))
                else:
                    betaq = (1.0 / max(2.0 - u * alpha, 1e-12)) ** (1.0 / (eta_c + 1.0))
                child1 = 0.5 * ((y1 + y2) - betaq * (y2 - y1))

                beta = 1.0 + (2.0 * (hi - y2) / (y2 - y1))
                alpha = 2.0 - beta ** (-(eta_c + 1.0))
                if u <= 1.0 / alpha:
                    betaq = (u * alpha) ** (1.0 / (eta_c + 1.0))
                else:
                    betaq = (1.0 / max(2.0 - u * alpha, 1e-12)) ** (1.0 / (eta_c + 1.0))
                child2 = 0.5 * ((y1 + y2) + betaq * (y2 - y1))

                child1 = min(hi, max(lo, child1))
                child2 = min(hi, max(lo, child2))
                if rng.random() <= 0.5:
                    c1[j], c2[j] = child2, child1
                else:
                    c1[j], c2[j] = child1, child2

    # Polynomial mutation
    for child in (c1, c2):
        for j, (_, lo, hi) in enumerate(bounds_tuples):
            span = hi - lo
            if span <= 1e-12:
                child[j] = lo
                continue
            if rng.random() <= p_m:
                y = child[j]
                delta1 = (y - lo) / span
                delta2 = (hi - y) / span
                u = rng.random()
                mut_pow = 1.0 / (eta_m + 1.0)
                if u < 0.5:
                    xy = 1.0 - delta1
                    val = 2.0 * u + (1.0 - 2.0 * u) * (xy ** (eta_m + 1.0))
                    deltaq = (max(val, 0.0) ** mut_pow) - 1.0
                else:
                    xy = 1.0 - delta2
                    val = 2.0 * (1.0 - u) + 2.0 * (u - 0.5) * (xy ** (eta_m + 1.0))
                    deltaq = 1.0 - (max(val, 0.0) ** mut_pow)
                child[j] = min(hi, max(lo, y + deltaq * span))

    return tuple(c1), tuple(c2)


class CounterfactualParetoOptimizer:
    """Safety-constrained multi-objective Pareto optimizer over MultiscaleOrchestrator trajectories."""

    def __init__(
        self,
        registry: BioPluginRegistry | None = None,
        *,
        store_dir: Path | str | None = None,
        use_multirate: bool = False,
        multirate_config: MultiRateConfig | None = None,
    ) -> None:
        self._subject_pseudonym = "SUBJ-SYNTH000001"
        if registry is not None:
            self._registry = registry
        else:
            self._registry = BioPluginRegistry.with_builtin_pack(discover_external=True)

        if store_dir is not None:
            s_path = Path(store_dir)
            if _store_exists(s_path):
                store = TwinStore(s_path)
                store.hydrate_registry(self._registry)
                self._subject_pseudonym = store.subject_pseudonym

        self._use_multirate = bool(use_multirate)
        self._multirate_config = multirate_config
        self._orchestrator: MultiscaleOrchestrator = self._registry.build_orchestrator()

    def _evaluate_candidate(
        self,
        vector: tuple[float, ...],
        *,
        bounds: OptimizationBounds,
        constraints: SafetyConstraints,
        seed_state: WorldState,
        days: int,
    ) -> _EvaluatedCandidate:
        ex_min, ex_int, res_bw, sleep_h, carbs, prot = vector
        iv = Intervention(
            exercise_minutes=round(ex_min, 3),
            exercise_intensity=round(ex_int, 4),
            resistance_load_bw=round(res_bw, 4),
            sleep_hours=round(sleep_h, 3),
            carbohydrate_grams=round(carbs, 2),
            protein_grams=round(prot, 2),
            stress_index=round(bounds.stress_index, 4),
        )
        plan = [iv] * days
        if self._use_multirate:
            traj = self._orchestrator.run_multirate_trajectory(
                seed_state, plan, config=self._multirate_config
            )
            states = [rec.state for rec in traj]
        else:
            traj = self._orchestrator.run_trajectory(seed_state, plan)
            states = [rec.state for rec in traj]

        last = states[-1]
        resilience, ok_res = _extract_state_metric(
            last, ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score", 50.0
        )
        aging_pace, ok_age = _extract_state_metric(
            last, ScaleLevel.PHYSIOLOGY, "biological_aging_pace", 1.0
        )
        max_injury, ok_inj = _aggregate_trajectory_metric(
            states, ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.0, mode="max"
        )

        safety_metrics, safety_margins, violations_tuple, norm_viol, ood_warning = (
            evaluate_trajectory_safety(states, constraints)
        )
        violations_list = list(violations_tuple)
        if not ok_res:
            violations_list.append("whole_body_resilience_score")
            norm_viol += 10.0
            resilience = 0.0
        if not ok_age:
            violations_list.append("biological_aging_pace")
            norm_viol += 10.0
            aging_pace = 10.0
        if not ok_inj and "structural_injury_risk_index" not in violations_list:
            violations_list.append("structural_injury_risk_index")
            norm_viol += 10.0

        violations = tuple(violations_list)
        feasible = len(violations) == 0

        uncertainty_summary: dict[str, dict[str, float]] = {}
        for key in (
            "physiology.whole_body_resilience_score",
            "physiology.biological_aging_pace",
            "tissue_fem.structural_injury_risk_index",
            "tissue_fem.l4_l5_disc_von_mises_mpa",
            "physiology.fasting_glucose_mg_dl",
        ):
            ub = last.uncertainty.get(key)
            if ub is not None and _is_finite_real(ub.ci90_low) and _is_finite_real(ub.ci90_high):
                uncertainty_summary[key] = ub.to_dict()

        protocol = {
            "exercise_minutes": iv.exercise_minutes,
            "exercise_intensity": iv.exercise_intensity,
            "resistance_load_bw": iv.resistance_load_bw,
            "sleep_hours": iv.sleep_hours,
            "carbohydrate_grams": iv.carbohydrate_grams,
            "protein_grams": iv.protein_grams,
            "stress_index": iv.stress_index,
        }
        objectives = {
            "whole_body_resilience_score": resilience,
            "biological_aging_pace": aging_pace,
            "structural_injury_risk_index": max_injury,
        }

        return _EvaluatedCandidate(
            vector=vector,
            protocol=protocol,
            objectives=objectives,
            obj_min=(-resilience, aging_pace, max_injury),
            safety_metrics=safety_metrics,
            safety_margins=safety_margins,
            uncertainty=uncertainty_summary,
            feasible=feasible,
            ood_warning=ood_warning,
            constraint_violations=violations,
            total_violation_score=norm_viol,
        )

    def optimize(
        self,
        *,
        days: int = 28,
        budget: int = 48,
        seed: int = 42,
        bounds: OptimizationBounds | None = None,
        constraints: SafetyConstraints | None = None,
        initial_state: WorldState | None = None,
        subject_pseudonym: str | None = None,
    ) -> ParetoOptimizationReport:
        """Run deterministic LHS + Constrained NSGA-II search under all 10 hard safety constraints."""
        days_int = _validate_positive_int(days, "days", min_val=1)
        budget_int = _validate_positive_int(budget, "budget", min_val=1)
        if isinstance(seed, bool) or not isinstance(seed, int):
            raise ValueError(f"seed must be an integer, got {seed!r}.")

        opt_bounds = bounds or OptimizationBounds()
        opt_constraints = constraints or SafetyConstraints()
        subject = subject_pseudonym or (
            initial_state.subject_pseudonym if initial_state is not None else self._subject_pseudonym
        )
        seed_state = (
            initial_state.clone()
            if initial_state is not None
            else WorldState(subject_pseudonym=subject, timestamp=DEFAULT_ANCHOR_TIMESTAMP)
        )

        rng = random.Random(seed)
        bounds_tuples = opt_bounds.as_tuples()

        if budget_int <= 12:
            pop_size = budget_int
        else:
            pop_size = min(24, max(12, (budget_int // 2) & ~1))

        init_vectors = _latin_hypercube(rng, bounds_tuples, pop_size)
        population: list[_EvaluatedCandidate] = [
            self._evaluate_candidate(
                vec,
                bounds=opt_bounds,
                constraints=opt_constraints,
                seed_state=seed_state,
                days=days_int,
            )
            for vec in init_vectors
        ]
        all_evaluated: list[_EvaluatedCandidate] = list(population)

        # NSGA-II generations until exact evaluation budget is consumed
        while len(all_evaluated) < budget_int:
            fronts = _fast_non_dominated_sort(population)
            for front in fronts:
                _assign_crowding_distance(population, front)

            remaining = budget_int - len(all_evaluated)
            batch_size = min(pop_size, remaining)
            offspring_vecs: list[tuple[float, ...]] = []
            while len(offspring_vecs) < batch_size:
                p1 = _binary_tournament(rng, population)
                p2 = _binary_tournament(rng, population)
                c1, c2 = _sbx_and_polynomial_mutation(rng, p1.vector, p2.vector, bounds_tuples)
                offspring_vecs.append(c1)
                if len(offspring_vecs) < batch_size:
                    offspring_vecs.append(c2)

            offspring = [
                self._evaluate_candidate(
                    vec,
                    bounds=opt_bounds,
                    constraints=opt_constraints,
                    seed_state=seed_state,
                    days=days_int,
                )
                for vec in offspring_vecs
            ]
            all_evaluated.extend(offspring)

            combined = population + offspring
            comb_fronts = _fast_non_dominated_sort(combined)
            next_pop: list[_EvaluatedCandidate] = []
            for front in comb_fronts:
                _assign_crowding_distance(combined, front)
                if len(next_pop) + len(front) <= pop_size:
                    next_pop.extend(combined[idx] for idx in front)
                else:
                    need = pop_size - len(next_pop)
                    front_sorted = sorted(
                        front,
                        key=lambda idx: (-combined[idx].crowding, combined[idx].obj_min),
                    )
                    next_pop.extend(combined[idx] for idx in front_sorted[:need])
                    break
            population = next_pop

        # Aggregate constraint violation counts across all evaluated protocols
        infeasibility_summary: dict[str, int] = {k: 0 for k in SAFETY_CONSTRAINT_KEYS}
        feasible_all: list[_EvaluatedCandidate] = []
        for cand in all_evaluated:
            if cand.feasible:
                feasible_all.append(cand)
            else:
                for vkey in cand.constraint_violations:
                    infeasibility_summary[vkey] = infeasibility_summary.get(vkey, 0) + 1

        feasible_count = len(feasible_all)
        infeasible_count = len(all_evaluated) - feasible_count

        if not feasible_all:
            status = "NO_FEASIBLE_SOLUTIONS"
            pareto_solutions: tuple[ParetoSolution, ...] = ()
            recommended: ParetoSolution | None = None
        else:
            status = "OPTIMAL_FRONT_FOUND"
            # Deduplicate exact duplicate rounded protocols
            unique_feasible: list[_EvaluatedCandidate] = []
            seen_protocols: set[tuple[float, ...]] = set()
            for cand in feasible_all:
                key = tuple(cand.protocol[k] for k in DECISION_VARIABLE_NAMES)
                if key not in seen_protocols:
                    seen_protocols.add(key)
                    unique_feasible.append(cand)

            feas_fronts = _fast_non_dominated_sort(unique_feasible)
            front1_indices = feas_fronts[0] if feas_fronts else []
            _assign_crowding_distance(unique_feasible, front1_indices)

            front1_cands = [unique_feasible[idx] for idx in front1_indices]
            front1_cands.sort(key=lambda c: c.obj_min)

            pareto_list = [
                ParetoSolution(
                    rank=1,
                    crowding_distance=(
                        _MAX_EXPORT_CROWDING if not math.isfinite(c.crowding) else c.crowding
                    ),
                    protocol=dict(c.protocol),
                    objectives=dict(c.objectives),
                    safety_metrics=dict(c.safety_metrics),
                    safety_margins=dict(c.safety_margins),
                    uncertainty=dict(c.uncertainty),
                    feasible=True,
                    ood_warning=bool(c.ood_warning),
                    constraint_violations=(),
                    total_violation_score=0.0,
                )
                for c in front1_cands
            ]
            pareto_solutions = tuple(pareto_list)

            # Recommended balanced protocol: minimum Euclidean distance to normalized Utopia (0, 0, 0)
            obj_mins = [min(c.obj_min[m] for c in front1_cands) for m in range(3)]
            obj_maxs = [max(c.obj_min[m] for c in front1_cands) for m in range(3)]
            best_idx = 0
            best_key: tuple[float, float] = (math.inf, math.inf)
            for idx, cand in enumerate(front1_cands):
                dist_sq = 0.0
                for m in range(3):
                    span = obj_maxs[m] - obj_mins[m]
                    norm = (cand.obj_min[m] - obj_mins[m]) / span if span > 1e-12 else 0.0
                    dist_sq += norm * norm
                score_key = (math.sqrt(dist_sq), cand.obj_min[0])
                if score_key < best_key:
                    best_key = score_key
                    best_idx = idx
            recommended = pareto_solutions[best_idx]

        hash_payload = {
            "subject_pseudonym": subject,
            "days": days_int,
            "budget": budget_int,
            "seed": seed,
            "bounds": opt_bounds.to_dict(),
            "constraints": opt_constraints.to_dict(),
            "feasible_count": feasible_count,
            "infeasible_count": infeasible_count,
            "pareto_front": [sol.to_dict() for sol in pareto_solutions],
        }
        repro_hash = hashlib.sha256(
            json.dumps(hash_payload, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
        ).hexdigest()

        return ParetoOptimizationReport(
            subject_pseudonym=subject,
            days=days_int,
            budget=budget_int,
            evaluations_completed=len(all_evaluated),
            seed=seed,
            status=status,
            bounds=opt_bounds,
            constraints=opt_constraints,
            feasible_count=feasible_count,
            infeasible_count=infeasible_count,
            pareto_front=pareto_solutions,
            recommended_balanced=recommended,
            infeasibility_summary=infeasibility_summary,
            disclaimer=NON_DIAGNOSTIC_DISCLAIMER,
            alara_note=ALARA_SAFETY_NOTE,
            reproducibility_hash=repro_hash,
        )
