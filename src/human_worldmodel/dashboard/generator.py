"""Live Twin Dashboard Generator (`hwm dashboard --mode 2d|3d|hybrid`).

Generates zero-CDN, XSS-safe, standalone interactive HTML digital twin reports
directly from a subject's local TwinStore (strictly read-only), multiscale
counterfactual trajectories with 90% CI uncertainty ribbons, VVUQ scorecards &
drift alerts, AI Evolution Arena benchmarks, Pareto frontiers, and — in ``3d``
or ``hybrid`` modes — the full Pillar 5 5-Scale WebGL2 3D Multiscale Studio.
"""

from __future__ import annotations

import copy
from datetime import datetime, timezone
import html
import importlib.resources
import json
import math
import os
from pathlib import Path
import re
from typing import Any

from human_worldmodel.core.state import (
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling.assimilation import (
    CANONICAL_PARAMETER_SPECS,
    RECALIBRATION_CHECKLIST,
    KalmanBayesianAssimilator,
)
from human_worldmodel.coupling.orchestrator import SimulationStepRecord
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.studio3d.bundle import (
    build_studio_html,
    serialize_embedded_json,
    verify_zero_cdn_html,
)
from human_worldmodel.studio3d.payload import (
    build_studio_payload,
    safe_basename,
    sanitize_json_value,
    sanitize_provenance_entry,
)
from human_worldmodel.twin.store import TwinStore

DASHBOARD_ASSET_PACKAGE = "human_worldmodel.dashboard"
DASHBOARD_ASSET_SUBDIR = "assets"
DASHBOARD_HTML_ASSET = "dashboard.html"
DASHBOARD_CSS_ASSET = "dashboard.css"
DASHBOARD_JS_ASSET = "dashboard.js"
DASHBOARD_ASSET_FILES: frozenset[str] = frozenset(
    {DASHBOARD_HTML_ASSET, DASHBOARD_CSS_ASSET, DASHBOARD_JS_ASSET}
)
VALID_DASHBOARD_MODES: frozenset[str] = frozenset({"2d", "3d", "hybrid"})
DEFAULT_DASHBOARD_TITLE = "human-worldmodel — Live Multiscale Digital Twin Dashboard"

_DASHBOARD_PLACEHOLDERS: tuple[str, ...] = (
    "<!-- HWM_DASHBOARD_TITLE -->",
    "<!-- HWM_DASHBOARD_CSS -->",
    "<!-- HWM_DASHBOARD_BOOTSTRAP -->",
    "<!-- HWM_DASHBOARD_SCRIPTS -->",
)

_INTERVENTION_RANGES: dict[str, tuple[float, float]] = {
    "exercise_minutes": (0.0, 1440.0),
    "exercise_intensity": (0.0, 2.0),
    "resistance_load_bw": (0.0, 10.0),
    "sleep_hours": (0.0, 24.0),
    "carbohydrate_grams": (0.0, 2000.0),
    "protein_grams": (0.0, 500.0),
    "stress_index": (0.0, 1.0),
}

_TRAJECTORY_METRIC_KEYS: frozenset[str] = frozenset(
    {
        "whole_body_resilience_score",
        "biological_aging_pace",
        "fasting_glucose_mg_dl",
        "postprandial_peak_glucose_mg_dl",
        "hrv_rmssd_ms",
        "resting_hr_bpm",
        "systolic_bp_mmhg",
        "l4_l5_disc_von_mises_mpa",
        "peak_knee_jrf_bw",
        "structural_injury_risk_index",
        "muscle_fatigue",
        "cns_fatigue_index",
        "systemic_inflammation_index",
        "mitochondrial_atp_flux_index",
    }
)


def _reject_non_finite(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant not permitted: {token}")


def _is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(float(val))


def _store_has_data(store_dir: Path) -> bool:
    return (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists()


def _validate_out_html_path(out_path: Path | str) -> Path:
    raw = str(out_path)
    if not raw.strip():
        raise ValueError("Output HTML path must be a non-empty file path.")
    if "\x00" in raw:
        raise ValueError("Output HTML path contains an invalid NUL byte.")
    seps = (os.sep,) if os.altsep is None else (os.sep, os.altsep)
    if raw in (".", "..") or any(
        raw.endswith(s) or raw.endswith(f"{s}.") or raw.endswith(f"{s}..") for s in seps
    ):
        raise ValueError(f"Output HTML path '{raw}' refers to a directory; specify a file path.")
    dest = Path(raw)
    if dest.is_symlink() and not dest.exists():
        raise ValueError(f"Output HTML path '{dest}' is a broken symlink.")
    if dest.exists() and dest.is_dir():
        raise ValueError(f"Output HTML path '{dest}' is an existing directory; specify a file path.")
    for ancestor in dest.parents:
        if ancestor.exists() and not ancestor.is_dir():
            raise ValueError(
                f"Invalid output path '{dest}': ancestor '{ancestor}' exists and is not a directory."
            )
        if ancestor.is_symlink() and not ancestor.exists():
            raise ValueError(
                f"Invalid output path '{dest}': ancestor '{ancestor}' is a broken symlink."
            )
    return dest


def _read_strict_json_file(path: Path | str, *, label: str) -> Any:
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"{label} file not found: {p}")
    if p.is_dir():
        raise ValueError(f"{label} path is a directory, expected a JSON file: {p}")
    text = p.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError(f"{label} JSON file is empty: {p}")
    try:
        return json.loads(text, parse_constant=_reject_non_finite)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Invalid JSON in {label} file '{p}': {exc}") from exc


def read_dashboard_asset(filename: str) -> str:
    """Read a packaged dashboard asset via importlib.resources using a strict allowlist."""
    if not isinstance(filename, str) or not filename:
        raise ValueError("Dashboard asset filename must be a non-empty string.")
    if any(bad in filename for bad in ("/", "\\", "..", "\x00")):
        raise ValueError(f"Forbidden path characters in dashboard asset filename: {filename!r}")
    if filename not in DASHBOARD_ASSET_FILES:
        raise ValueError(f"Unknown dashboard asset filename: {filename!r}")
    return (
        importlib.resources.files(DASHBOARD_ASSET_PACKAGE) / DASHBOARD_ASSET_SUBDIR / filename
    ).read_text(encoding="utf-8")


def _sanitize_inline_js(js_text: str) -> str:
    return re.sub(r"</script", "<\\/script", js_text, flags=re.I)


def _serialize_dashboard_json(payload: Any) -> str:
    """Serialize strict RFC 8259 JSON safe for <script data-hwm-bootstrap='1'>, including U+0085."""
    return serialize_embedded_json(payload)


def _coerce_intervention_dict(raw: dict[str, Any], *, context: str) -> Intervention:
    if not isinstance(raw, dict):
        raise ValueError(f"{context} must be a JSON object of intervention fields.")
    if not raw or not any(k in _INTERVENTION_RANGES for k in raw):
        raise ValueError(
            f"{context}: intervention object must specify at least one valid intervention field "
            f"({', '.join(sorted(_INTERVENTION_RANGES))})."
        )
    defaults = Intervention()
    kwargs: dict[str, float] = {}
    for field_name, (lo, hi) in _INTERVENTION_RANGES.items():
        if field_name not in raw:
            kwargs[field_name] = float(getattr(defaults, field_name))
            continue
        val = raw[field_name]
        if not _is_finite_number(val):
            raise ValueError(f"{context}.{field_name} must be a finite number, got {val!r}")
        fval = float(val)
        if fval < lo or fval > hi:
            raise ValueError(
                f"{context}.{field_name}={fval} out of allowed physiological range [{lo}, {hi}]"
            )
        kwargs[field_name] = fval
    return Intervention(**kwargs)


def _is_precomputed_trajectory_list(items: list[Any]) -> bool:
    if not items or not all(isinstance(x, dict) for x in items):
        return False
    first = items[0]
    has_traj_metric = any(k in _TRAJECTORY_METRIC_KEYS for k in first)
    has_intervention_key = any(k in _INTERVENTION_RANGES for k in first)
    return has_traj_metric and not has_intervention_key


def _validate_precomputed_trajectory(name: str, items: list[Any]) -> list[dict[str, Any]]:
    if not items:
        raise ValueError(f"Pre-computed scenario '{name}' must contain at least 1 step.")
    cleaned: list[dict[str, Any]] = []
    for idx, row in enumerate(items):
        if not isinstance(row, dict):
            raise ValueError(f"Pre-computed scenario '{name}' step {idx} must be a JSON object.")
        if not any(k in _TRAJECTORY_METRIC_KEYS for k in row):
            raise ValueError(
                f"Pre-computed scenario '{name}' step {idx} has no recognized trajectory metrics."
            )
        out_row: dict[str, Any] = {
            "step_index": int(row["step_index"])
            if isinstance(row.get("step_index"), int) and not isinstance(row.get("step_index"), bool)
            else idx + 1,
            "timestamp": str(row.get("timestamp", "")),
        }
        for k, v in row.items():
            if k in ("step_index", "timestamp"):
                continue
            if k.endswith("_ci90"):
                if v is None:
                    out_row[k] = None
                elif isinstance(v, list) and len(v) == 2 and all(_is_finite_number(x) for x in v):
                    lo, hi = float(v[0]), float(v[1])
                    out_row[k] = [round(min(lo, hi), 4), round(max(lo, hi), 4)]
                else:
                    raise ValueError(
                        f"Pre-computed scenario '{name}' step {idx} field '{k}' must be [lo, hi] or null."
                    )
            elif _is_finite_number(v):
                out_row[k] = round(float(v), 4)
            elif v is None:
                out_row[k] = None
            else:
                raise ValueError(
                    f"Pre-computed scenario '{name}' step {idx} field '{k}' has invalid value {v!r}."
                )
        cleaned.append(out_row)
    return cleaned


def load_scenarios_json(
    path: Path | str,
    *,
    days: int,
) -> tuple[dict[str, list[Intervention]], dict[str, list[dict[str, Any]]]]:
    """Load and validate custom scenarios JSON (intervention specs and/or pre-computed trajectories)."""
    if isinstance(days, bool) or not isinstance(days, int) or days < 1 or days > 90:
        raise ValueError(f"days must be an integer in [1, 90], got {days!r}")

    data = _read_strict_json_file(path, label="scenarios")
    intervention_plans: dict[str, list[Intervention]] = {}
    precomputed: dict[str, list[dict[str, Any]]] = {}

    entries: list[tuple[str, Any]] = []
    if isinstance(data, dict):
        if "scenarios" in data and isinstance(data["scenarios"], (dict, list)):
            inner = data["scenarios"]
            if isinstance(inner, dict):
                entries = [(str(k), v) for k, v in inner.items()]
            else:
                for idx, item in enumerate(inner):
                    if not isinstance(item, dict):
                        raise ValueError(f"scenarios[{idx}] must be an object.")
                    name = str(item.get("name") or item.get("arm_id") or "").strip()
                    if not name:
                        raise ValueError(f"scenarios[{idx}] is missing non-empty 'name'/'arm_id'.")
                    entries.append((name, item))
        elif "arms" in data and isinstance(data["arms"], list):
            for idx, item in enumerate(data["arms"]):
                if not isinstance(item, dict):
                    raise ValueError(f"arms[{idx}] must be an object.")
                name = str(item.get("arm_id") or item.get("name") or "").strip()
                if not name:
                    raise ValueError(f"arms[{idx}] is missing non-empty 'arm_id'/'name'.")
                entries.append((name, item))
        else:
            entries = [(str(k), v) for k, v in data.items()]
    elif isinstance(data, list):
        for idx, item in enumerate(data):
            if not isinstance(item, dict):
                raise ValueError(f"scenarios[{idx}] must be an object.")
            name = str(item.get("name") or item.get("arm_id") or "").strip()
            if not name:
                raise ValueError(f"scenarios[{idx}] is missing non-empty 'name'/'arm_id'.")
            entries.append((name, item))
    else:
        raise ValueError("scenarios JSON root must be a JSON object or list of scenario specs.")

    if not entries:
        raise ValueError("scenarios JSON contains zero scenarios.")

    for raw_name, spec in entries:
        name = raw_name.strip()
        if not name:
            raise ValueError("Scenario name must be a non-empty string.")
        if isinstance(spec, list):
            if not spec:
                raise ValueError(f"Scenario '{name}' list must not be empty.")
            if _is_precomputed_trajectory_list(spec):
                precomputed[name] = _validate_precomputed_trajectory(name, spec)
            else:
                schedule = [
                    _coerce_intervention_dict(step, context=f"scenario '{name}'[{i}]")
                    for i, step in enumerate(spec)
                ]
                intervention_plans[name] = [schedule[i % len(schedule)] for i in range(days)]
        elif isinstance(spec, dict):
            if "trajectory" in spec and isinstance(spec["trajectory"], list):
                precomputed[name] = _validate_precomputed_trajectory(name, spec["trajectory"])
            elif "schedule" in spec and isinstance(spec["schedule"], list) and spec["schedule"]:
                schedule = [
                    _coerce_intervention_dict(step, context=f"scenario '{name}'.schedule[{i}]")
                    for i, step in enumerate(spec["schedule"])
                ]
                intervention_plans[name] = [schedule[i % len(schedule)] for i in range(days)]
            elif "intervention" in spec and isinstance(spec["intervention"], dict):
                iv = _coerce_intervention_dict(spec["intervention"], context=f"scenario '{name}'.intervention")
                intervention_plans[name] = [iv] * days
            else:
                iv = _coerce_intervention_dict(spec, context=f"scenario '{name}'")
                intervention_plans[name] = [iv] * days
        else:
            raise ValueError(f"Scenario '{name}' must be an object or list, got {type(spec).__name__}.")

    return intervention_plans, precomputed


def load_pareto_json(path: Path | str) -> dict[str, Any]:
    """Load and validate a Pareto optimization report or solution list JSON."""
    data = _read_strict_json_file(path, label="pareto")
    is_list_input = isinstance(data, list)
    if is_list_input:
        if not data:
            raise ValueError("pareto JSON list must contain at least one solution.")
        raw_solutions = data
        report: dict[str, Any] = {
            "status": "CUSTOM_PARETO_LOADED",
            "pareto_front": [],
            "evaluations_completed": len(raw_solutions),
        }
    elif isinstance(data, dict) and isinstance(data.get("pareto_front"), list):
        raw_solutions = data["pareto_front"]
        report = copy.deepcopy(data)
    else:
        raise ValueError(
            "pareto JSON must be a ParetoOptimizationReport object with 'pareto_front' list "
            "or a list of Pareto solution objects."
        )

    normalized_front: list[dict[str, Any]] = []
    feasible_cnt = 0
    infeasible_cnt = 0
    for idx, sol in enumerate(raw_solutions):
        if not isinstance(sol, dict):
            raise ValueError(f"pareto_front[{idx}] must be a JSON object.")
        raw_obj = sol.get("objectives")
        if raw_obj is not None:
            if not isinstance(raw_obj, dict):
                raise ValueError(f"pareto_front[{idx}].objectives must be a JSON object.")
            obj = raw_obj
        else:
            obj = sol
        res_val = obj.get("whole_body_resilience_score")
        aging_val = obj.get("biological_aging_pace")
        if not _is_finite_number(res_val) or not _is_finite_number(aging_val):
            raise ValueError(
                f"pareto_front[{idx}] requires finite numeric 'whole_body_resilience_score' "
                "and 'biological_aging_pace'."
            )
        raw_sm = sol.get("safety_metrics")
        if raw_sm is not None:
            if not isinstance(raw_sm, dict):
                raise ValueError(f"pareto_front[{idx}].safety_metrics must be a JSON object.")
            safety_metrics = raw_sm
        else:
            safety_metrics = {}
        injury_raw = obj.get(
            "structural_injury_risk_index",
            safety_metrics.get("structural_injury_risk_index", 0.0),
        )
        if not _is_finite_number(injury_raw):
            raise ValueError(f"pareto_front[{idx}] has invalid 'structural_injury_risk_index'.")
        feasible = bool(sol.get("feasible", True))
        if feasible:
            feasible_cnt += 1
        else:
            infeasible_cnt += 1

        raw_proto = sol.get("protocol")
        if raw_proto is not None:
            if not isinstance(raw_proto, dict):
                raise ValueError(f"pareto_front[{idx}].protocol must be a JSON object.")
            protocol = raw_proto
        else:
            protocol = {}
        for pk, pv in protocol.items():
            if not _is_finite_number(pv):
                raise ValueError(f"pareto_front[{idx}].protocol.{pk} must be a finite number.")
            if pk in _INTERVENTION_RANGES:
                lo, hi = _INTERVENTION_RANGES[pk]
                fval = float(pv)
                if fval < lo or fval > hi:
                    raise ValueError(
                        f"pareto_front[{idx}].protocol.{pk}={fval} out of allowed "
                        f"physiological range [{lo}, {hi}]"
                    )

        norm_sol = copy.deepcopy(sol)
        norm_sol["objectives"] = {
            **{k: float(v) for k, v in obj.items() if _is_finite_number(v)},
            "whole_body_resilience_score": round(float(res_val), 4),
            "biological_aging_pace": round(float(aging_val), 5),
            "structural_injury_risk_index": round(float(injury_raw), 4),
        }
        norm_sol["feasible"] = feasible
        if "rank" not in norm_sol:
            norm_sol["rank"] = 1
        normalized_front.append(norm_sol)

    report["pareto_front"] = normalized_front
    if is_list_input:
        report["feasible_count"] = feasible_cnt
        report["infeasible_count"] = infeasible_cnt
    else:
        report.setdefault("feasible_count", feasible_cnt)
        report.setdefault("infeasible_count", infeasible_cnt)
    return sanitize_json_value(report)


def load_benchmark_json(path: Path | str) -> dict[str, Any]:
    """Load and validate an AI Evolution Arena benchmark JSON report."""
    data = _read_strict_json_file(path, label="benchmark")
    if not isinstance(data, dict):
        raise ValueError("benchmark JSON root must be a JSON object.")

    raw_slots = data.get("slots")
    raw_decisions = data.get("decisions")
    if raw_slots is not None and not isinstance(raw_slots, list):
        raise ValueError("benchmark.slots must be a JSON list.")
    if raw_decisions is not None and not isinstance(raw_decisions, list):
        raise ValueError("benchmark.decisions must be a JSON list.")
    if not isinstance(raw_slots, list) and not isinstance(raw_decisions, list):
        raise ValueError("benchmark JSON must contain a 'slots' list and/or 'decisions' list.")

    if isinstance(raw_decisions, list):
        for idx, dec in enumerate(raw_decisions):
            if not isinstance(dec, dict) or not str(dec.get("slot_id", "")).strip():
                raise ValueError(
                    f"benchmark.decisions[{idx}] must be an object with non-empty 'slot_id'."
                )
            for side in ("champion", "challenger"):
                side_val = dec.get(side)
                if side_val is not None and not isinstance(side_val, dict):
                    raise ValueError(
                        f"benchmark.decisions[{idx}].{side} must be a JSON object."
                    )

    normalized = copy.deepcopy(data)
    slots_list: list[dict[str, Any]] = []
    if isinstance(raw_slots, list) and raw_slots:
        for idx, row in enumerate(raw_slots):
            if not isinstance(row, dict) or not str(row.get("slot_id", "")).strip():
                raise ValueError(f"benchmark.slots[{idx}] must be an object with non-empty 'slot_id'.")
            row_copy = copy.deepcopy(row)
            if "safety_veto" not in row_copy or row_copy["safety_veto"] is None:
                row_copy["safety_veto"] = not bool(row_copy.get("challenger_passed_safety", True))
            elif row_copy.get("challenger_passed_safety") is False:
                row_copy["safety_veto"] = True
            else:
                row_copy["safety_veto"] = bool(row_copy["safety_veto"])
            slots_list.append(row_copy)
    elif isinstance(raw_decisions, list):
        for idx, dec in enumerate(raw_decisions):
            champ_dict = dec.get("champion") or {}
            chall_dict = dec.get("challenger") or {}
            champ_val = (
                champ_dict.get("slot_metric_value")
                if "slot_metric_value" in champ_dict
                else dec.get("champion_value")
            )
            chall_val = (
                chall_dict.get("slot_metric_value")
                if "slot_metric_value" in chall_dict
                else dec.get("challenger_value")
            )
            if "passed_safety" in chall_dict:
                chall_passed_safety = bool(chall_dict["passed_safety"])
            elif "challenger_passed_safety" in dec:
                chall_passed_safety = bool(dec["challenger_passed_safety"])
            else:
                chall_passed_safety = not bool(dec.get("safety_veto", False))
            safety_veto = bool(dec.get("safety_veto", False)) or (not chall_passed_safety)
            promoted = bool(dec.get("promoted", False))
            winner_dict = chall_dict if promoted else champ_dict
            if "meets_slot_target" in chall_dict or "meets_slot_target" in champ_dict:
                meets_target = bool(
                    winner_dict.get("meets_slot_target", chall_dict.get("meets_slot_target", False))
                )
            else:
                meets_target = bool(dec.get("meets_target", False))
            bench_metric = str(
                dec.get("benchmark_metric")
                or champ_dict.get("slot_metric_name")
                or chall_dict.get("slot_metric_name")
                or ""
            )
            target_thresh = dec.get("target_threshold")
            if target_thresh is None:
                target_thresh = champ_dict.get(
                    "target_threshold", chall_dict.get("target_threshold", "")
                )
            slots_list.append(
                {
                    "slot_id": str(dec["slot_id"]),
                    "plugin_id": str(dec.get("plugin_id", "")),
                    "benchmark_metric": bench_metric,
                    "target_threshold": str(target_thresh) if target_thresh is not None else "",
                    "promoted": promoted,
                    "challenger_passed_safety": chall_passed_safety,
                    "safety_veto": safety_veto,
                    "champion_value": champ_val,
                    "challenger_value": chall_val,
                    "meets_target": meets_target,
                    "decision_reason": str(dec.get("decision_reason", "")),
                }
            )

    for row in slots_list:
        for num_key in ("champion_value", "challenger_value"):
            if num_key in row and row[num_key] is not None and not _is_finite_number(row[num_key]):
                raise ValueError(
                    f"benchmark slot '{row['slot_id']}' field '{num_key}' must be a finite number."
                )

    normalized["slots"] = slots_list
    if not isinstance(normalized.get("summary"), dict):
        retained = sum(1 for s in slots_list if not s.get("promoted"))
        meeting = sum(1 for s in slots_list if s.get("meets_target"))
        normalized["summary"] = {
            "total_slots": len(slots_list),
            "promoted_count": sum(1 for s in slots_list if s.get("promoted")),
            "rejected_count": retained,
            "retained_count": retained,
            "safety_veto_count": sum(1 for s in slots_list if s.get("safety_veto")),
            "slots_meeting_target": meeting,
            "meeting_target_count": meeting,
        }
    return sanitize_json_value(normalized)


def _extract_ci90(ws: WorldState, key: str) -> list[float] | None:
    u = ws.uncertainty.get(key)
    if u is None:
        return None
    if _is_finite_number(u.ci90_low) and _is_finite_number(u.ci90_high):
        lo, hi = float(u.ci90_low), float(u.ci90_high)
        return [round(min(lo, hi), 4), round(max(lo, hi), 4)]
    return None


def _serialize_dashboard_trajectory(records: list[SimulationStepRecord]) -> list[dict[str, Any]]:
    """Serialize all 10 dashboard trajectory metrics + CI90 ribbons (studio3d-compatible superset)."""
    out: list[dict[str, Any]] = []
    for rec in records:
        ws = rec.state
        pp_val = ws.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 132.0)
        pp_ci = _extract_ci90(ws, "physiology.postprandial_peak_glucose_mg_dl")
        if pp_ci is None:
            ref_u = ws.uncertainty.get("physiology.cgm_mean_glucose_mg_dl") or ws.uncertainty.get(
                "physiology.fasting_glucose_mg_dl"
            )
            if ref_u is not None and _is_finite_number(ref_u.ci90_low) and _is_finite_number(ref_u.ci90_high):
                half_w = max(2.0, abs(float(ref_u.ci90_high) - float(ref_u.ci90_low)) * 0.5 * 1.25)
                pp_ci = [
                    round(max(55.0, pp_val - half_w), 4),
                    round(min(450.0, pp_val + half_w), 4),
                ]

        out.append(
            {
                "step_index": int(rec.step_index),
                "timestamp": ws.timestamp.isoformat(),
                "whole_body_resilience_score": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score", 70.0), 3
                ),
                "resilience_ci90": _extract_ci90(ws, "physiology.whole_body_resilience_score"),
                "biological_aging_pace": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "biological_aging_pace", 0.98), 4
                ),
                "aging_pace_ci90": _extract_ci90(ws, "physiology.biological_aging_pace"),
                "fasting_glucose_mg_dl": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 92.0), 2
                ),
                "glucose_ci90": _extract_ci90(ws, "physiology.fasting_glucose_mg_dl"),
                "postprandial_peak_glucose_mg_dl": round(pp_val, 2),
                "postprandial_ci90": pp_ci,
                "hrv_rmssd_ms": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 62.0), 2),
                "hrv_ci90": _extract_ci90(ws, "physiology.hrv_rmssd_ms"),
                "resting_hr_bpm": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", 58.0), 2),
                "resting_hr_ci90": _extract_ci90(ws, "physiology.resting_hr_bpm"),
                "systolic_bp_mmhg": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0), 2),
                "l4_l5_disc_von_mises_mpa": round(
                    ws.get_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa", 0.9), 4
                ),
                "l4_l5_ci90": _extract_ci90(ws, "tissue_fem.l4_l5_disc_von_mises_mpa"),
                "peak_knee_jrf_bw": round(
                    ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 2.5), 3
                ),
                "knee_jrf_ci90": _extract_ci90(ws, "musculoskeletal.peak_knee_jrf_bw"),
                "structural_injury_risk_index": round(
                    ws.get_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.15), 4
                ),
                "muscle_fatigue": round(
                    ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.12), 4
                ),
                "cns_fatigue_index": round(
                    ws.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.25), 4
                ),
                "cns_fatigue_ci90": _extract_ci90(ws, "neural.cns_fatigue_index"),
                "systemic_inflammation_index": round(
                    ws.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.22), 4
                ),
                "inflammation_ci90": _extract_ci90(ws, "cellular.systemic_inflammation_index"),
                "mitochondrial_atp_flux_index": round(
                    ws.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", 0.72), 4
                ),
            }
        )
    return out


def _sanitize_residual_row(row: dict[str, Any]) -> dict[str, Any]:
    pred = float(row["predicted"]) if _is_finite_number(row.get("predicted")) else None
    act = float(row["actual"]) if _is_finite_number(row.get("actual")) else None
    abs_err = (
        float(row["abs_error"])
        if _is_finite_number(row.get("abs_error"))
        else (abs(act - pred) if pred is not None and act is not None else None)
    )
    ci90_lo = float(row["ci90_low"]) if _is_finite_number(row.get("ci90_low")) else None
    ci90_hi = float(row["ci90_high"]) if _is_finite_number(row.get("ci90_high")) else None
    ci95_lo = float(row["ci95_low"]) if _is_finite_number(row.get("ci95_low")) else None
    ci95_hi = float(row["ci95_high"]) if _is_finite_number(row.get("ci95_high")) else None
    within_ci90 = (
        (ci90_lo <= act <= ci90_hi)
        if (act is not None and ci90_lo is not None and ci90_hi is not None)
        else None
    )
    within_ci95 = (
        (ci95_lo <= act <= ci95_hi)
        if (act is not None and ci95_lo is not None and ci95_hi is not None)
        else None
    )
    sha = str(row.get("source_sha256", "") or "")
    return {
        "observed_at": str(row.get("observed_at", "")),
        "metric": str(row.get("metric", "")),
        "predicted": round(pred, 4) if pred is not None else None,
        "actual": round(act, 4) if act is not None else None,
        "abs_error": round(abs_err, 4) if abs_err is not None else None,
        "ci90_low": round(ci90_lo, 4) if ci90_lo is not None else None,
        "ci90_high": round(ci90_hi, 4) if ci90_hi is not None else None,
        "within_ci90": within_ci90,
        "ci95_low": round(ci95_lo, 4) if ci95_lo is not None else None,
        "ci95_high": round(ci95_hi, 4) if ci95_hi is not None else None,
        "within_ci95": within_ci95,
        "epistemic_std": round(float(row["epistemic_std"]), 4)
        if _is_finite_number(row.get("epistemic_std"))
        else None,
        "aleatoric_std": round(float(row["aleatoric_std"]), 4)
        if _is_finite_number(row.get("aleatoric_std"))
        else None,
        "source_sha256": sha[:64] if sha else "",
    }


def _compute_vvuq_by_metric(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    grouped: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        m = str(r.get("metric", "")).strip()
        if m:
            grouped.setdefault(m, []).append(r)

    summary: dict[str, dict[str, Any]] = {}
    for metric, items in sorted(grouped.items()):
        abs_errs: list[float] = []
        sq_errs: list[float] = []
        rel_errs: list[float] = []
        ci90_hits = 0
        ci90_tot = 0
        ci95_hits = 0
        ci95_tot = 0
        for item in items:
            ae = item.get("abs_error")
            act = item.get("actual")
            if _is_finite_number(ae):
                aef = float(ae)
                abs_errs.append(aef)
                sq_errs.append(aef * aef)
                if _is_finite_number(act) and abs(float(act)) > 1e-9:
                    rel_errs.append(100.0 * aef / abs(float(act)))
            if item.get("within_ci90") is not None:
                ci90_tot += 1
                if item["within_ci90"]:
                    ci90_hits += 1
            if item.get("within_ci95") is not None:
                ci95_tot += 1
                if item["within_ci95"]:
                    ci95_hits += 1
        summary[metric] = {
            "count": len(items),
            "mae": round(sum(abs_errs) / len(abs_errs), 4) if abs_errs else None,
            "rmse": round(math.sqrt(sum(sq_errs) / len(sq_errs)), 4) if sq_errs else None,
            "mard_pct": round(sum(rel_errs) / len(rel_errs), 2) if rel_errs else None,
            "ci90_coverage_pct": round(100.0 * ci90_hits / ci90_tot, 2) if ci90_tot else None,
            "ci95_coverage_pct": round(100.0 * ci95_hits / ci95_tot, 2) if ci95_tot else None,
        }
    return summary


def _build_posterior_parameters(
    registry: BioPluginRegistry,
    store: TwinStore | None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    assimilator = KalmanBayesianAssimilator.from_registry(registry)
    if store is not None and isinstance(store.data.get("kalman_state"), dict):
        assimilator.load_state(store.data["kalman_state"])

    rows: list[dict[str, Any]] = []
    for spec in CANONICAL_PARAMETER_SPECS:
        bd = assimilator.uncertainty_breakdown(spec.metric)
        rows.append(
            {
                "metric": spec.metric,
                "scale": spec.scale,
                "plugin_id": spec.plugin_id,
                "plugin_param": spec.plugin_param,
                "mean": round(float(bd.mean), 4),
                "epistemic_std": round(float(bd.epistemic_std), 4),
                "aleatoric_std": round(float(bd.aleatoric_std), 4),
                "total_std": round(float(bd.total_std), 4),
                "ci50": [round(float(bd.ci50[0]), 4), round(float(bd.ci50[1]), 4)],
                "ci90": [round(float(bd.ci90[0]), 4), round(float(bd.ci90[1]), 4)],
                "ci95": [round(float(bd.ci95[0]), 4), round(float(bd.ci95[1]), 4)],
                "epistemic_fraction": round(float(bd.epistemic_fraction), 4),
            }
        )
    summary = {
        "update_count": int(getattr(assimilator, "_update_count", 0)),
        "last_observed_at": assimilator.last_observed_at,
        "parameter_count": len(rows),
    }
    return rows, summary


_sanitize_provenance_entry = sanitize_provenance_entry


def _validate_store_json_if_present(sd: Path) -> None:
    """Strictly pre-validate ``twin_state.json`` (read-only) before opening TwinStore."""
    state_path = sd / "twin_state.json"
    if state_path.is_symlink() and not state_path.exists():
        raise ValueError(f"Corrupt twin_state.json: '{state_path}' is a broken symlink.")
    if not state_path.exists():
        return
    if state_path.is_dir():
        raise ValueError(f"Corrupt twin_state.json: '{state_path}' is a directory.")
    text = state_path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError("Corrupt twin_state.json: file is empty.")
    try:
        parsed = json.loads(text, parse_constant=_reject_non_finite)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Corrupt twin_state.json: invalid JSON ({exc})") from exc
    if not isinstance(parsed, dict):
        raise ValueError("Corrupt twin_state.json: root must be a JSON object")

    for dict_key in (
        "plugin_states",
        "system_fidelities",
        "anthropometrics",
        "kalman_state",
        "latest_world_state",
    ):
        val = parsed.get(dict_key)
        if val is not None and not isinstance(val, dict):
            raise ValueError(f"Corrupt twin_state.json: '{dict_key}' must be a JSON object.")

    plugin_states = parsed.get("plugin_states")
    if isinstance(plugin_states, dict):
        for pk, pv in plugin_states.items():
            if not isinstance(pv, dict):
                raise ValueError(
                    f"Corrupt twin_state.json: plugin_states[{pk!r}] must be a JSON object."
                )

    lws = parsed.get("latest_world_state")
    if isinstance(lws, dict):
        lws_scales = lws.get("scales")
        if lws_scales is not None and not isinstance(lws_scales, dict):
            raise ValueError(
                "Corrupt twin_state.json: latest_world_state.scales must be a JSON object."
            )
        if isinstance(lws_scales, dict):
            for sk, sb in lws_scales.items():
                if sb is not None and not isinstance(sb, dict):
                    raise ValueError(
                        f"Corrupt twin_state.json: latest_world_state.scales[{sk!r}] must be a JSON object."
                    )
        lws_uq = lws.get("uncertainty")
        if lws_uq is not None and not isinstance(lws_uq, dict):
            raise ValueError(
                "Corrupt twin_state.json: latest_world_state.uncertainty must be a JSON object."
            )
        lws_prov = lws.get("provenance")
        if lws_prov is not None and not isinstance(lws_prov, list):
            raise ValueError(
                "Corrupt twin_state.json: latest_world_state.provenance must be a JSON list."
            )

    for list_key in (
        "ingested_sources",
        "vvuq_residuals",
        "anatomical_meshes",
        "drift_alerts",
        "clinical_escalations",
    ):
        val = parsed.get(list_key)
        if val is not None:
            if not isinstance(val, list):
                raise ValueError(f"Corrupt twin_state.json: '{list_key}' must be a JSON list.")
            for idx, elem in enumerate(val):
                if not isinstance(elem, dict):
                    raise ValueError(
                        f"Corrupt twin_state.json: '{list_key}[{idx}]' must be a JSON object."
                    )


def _world_state_from_store_dict(raw: dict[str, Any], subject_pseudonym: str) -> WorldState:
    ts_raw = raw.get("timestamp")
    ts = datetime.now(timezone.utc)
    if isinstance(ts_raw, str) and ts_raw.strip():
        try:
            parsed = datetime.fromisoformat(ts_raw.replace("Z", "+00:00"))
            ts = parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    scales_raw = raw.get("scales", {})
    scales: dict[str, dict[str, float]] = {scale.value: {} for scale in ScaleLevel}
    if isinstance(scales_raw, dict):
        for scale in ScaleLevel:
            bucket = scales_raw.get(scale.value, {})
            if isinstance(bucket, dict):
                scales[scale.value] = {
                    str(k): float(v) for k, v in bucket.items() if _is_finite_number(v)
                }

    uncertainty: dict[str, UncertaintyBounds] = {}
    raw_uq = raw.get("uncertainty", {})
    if isinstance(raw_uq, dict):
        for uk, bounds in raw_uq.items():
            if (
                isinstance(bounds, dict)
                and _is_finite_number(bounds.get("ci90_low"))
                and _is_finite_number(bounds.get("ci90_high"))
            ):
                c90_lo = float(bounds["ci90_low"])
                c90_hi = float(bounds["ci90_high"])
                lo, hi = (c90_lo, c90_hi) if c90_lo <= c90_hi else (c90_hi, c90_lo)

                raw_c50_lo = bounds.get("ci50_low")
                raw_c50_hi = bounds.get("ci50_high")
                ci50_low: float | None = None
                ci50_high: float | None = None
                if _is_finite_number(raw_c50_lo) and _is_finite_number(raw_c50_hi):
                    c50_lo_f = float(raw_c50_lo)
                    c50_hi_f = float(raw_c50_hi)
                    if lo <= c50_lo_f <= c50_hi_f <= hi:
                        ci50_low = c50_lo_f
                        ci50_high = c50_hi_f

                raw_c95_lo = bounds.get("ci95_low")
                raw_c95_hi = bounds.get("ci95_high")
                ci95_low: float | None = None
                ci95_high: float | None = None
                if _is_finite_number(raw_c95_lo) and _is_finite_number(raw_c95_hi):
                    c95_lo_f = float(raw_c95_lo)
                    c95_hi_f = float(raw_c95_hi)
                    if c95_lo_f <= lo and hi <= c95_hi_f:
                        ci95_low = c95_lo_f
                        ci95_high = c95_hi_f

                raw_ep = bounds.get("epistemic_std")
                epistemic_std = (
                    float(raw_ep) if _is_finite_number(raw_ep) and float(raw_ep) >= 0.0 else None
                )
                raw_al = bounds.get("aleatoric_std")
                aleatoric_std = (
                    float(raw_al) if _is_finite_number(raw_al) and float(raw_al) >= 0.0 else None
                )

                try:
                    uncertainty[str(uk)] = UncertaintyBounds(
                        ci90_low=lo,
                        ci90_high=hi,
                        ci50_low=ci50_low,
                        ci50_high=ci50_high,
                        ci95_low=ci95_low,
                        ci95_high=ci95_high,
                        epistemic_std=epistemic_std,
                        aleatoric_std=aleatoric_std,
                    )
                except ValueError:
                    uncertainty[str(uk)] = UncertaintyBounds(ci90_low=lo, ci90_high=hi)

    raw_prov = raw.get("provenance", [])
    provenance = (
        [_sanitize_provenance_entry(p) for p in raw_prov if isinstance(p, str)]
        if isinstance(raw_prov, list)
        else []
    )

    return WorldState(
        subject_pseudonym=subject_pseudonym,
        timestamp=ts,
        scales=scales,
        uncertainty=uncertainty,
        provenance=provenance,
    )


def build_dashboard_payload(
    store_dir: Path | str | None = None,
    *,
    mode: str = "hybrid",
    days: int = 14,
    optimize: bool = False,
    optimize_budget: int = 24,
    optimize_seed: int = 42,
    scenarios_json: Path | str | None = None,
    pareto_json: Path | str | None = None,
    benchmark_json: Path | str | None = None,
    store: TwinStore | None = None,
    body_systems_config: Path | str | None = None,
    evolution_config: Path | str | None = None,
) -> dict[str, Any]:
    """Build the unified Zero-PHI dashboard payload (superset of StudioStatePayload v1.0.0).

    Strictly read-only with respect to ``store_dir``: never creates missing
    directories/files and never mutates an existing TwinStore.
    """
    if mode not in VALID_DASHBOARD_MODES:
        raise ValueError(
            f"Invalid dashboard mode {mode!r}; expected one of {sorted(VALID_DASHBOARD_MODES)}"
        )
    if isinstance(days, bool) or not isinstance(days, int) or days < 1 or days > 90:
        raise ValueError(f"days must be an integer in [1, 90], got {days!r}")

    # Validate optional input JSONs upfront (fail fast before heavy simulation)
    custom_plans: dict[str, list[Intervention]] = {}
    precomputed_trajectories: dict[str, list[dict[str, Any]]] = {}
    if scenarios_json is not None:
        custom_plans, precomputed_trajectories = load_scenarios_json(scenarios_json, days=days)

    loaded_pareto: dict[str, Any] | None = (
        load_pareto_json(pareto_json) if pareto_json is not None else None
    )
    loaded_benchmark: dict[str, Any] | None = (
        load_benchmark_json(benchmark_json) if benchmark_json is not None else None
    )

    # Strictly read-only TwinStore load
    live_store: TwinStore | None = store
    opened_store = False
    if live_store is None and store_dir is not None:
        sd = Path(store_dir)
        if sd.exists() and not sd.is_dir():
            raise ValueError(f"TwinStore path exists and is not a directory: {sd}")
        if _store_has_data(sd) or (sd / "twin_state.json").is_symlink():
            _validate_store_json_if_present(sd)
            try:
                live_store = TwinStore(sd)
            except AttributeError as exc:
                raise ValueError(f"Corrupt TwinStore state: {exc}") from exc
            opened_store = True

    try:
        live_registry = BioPluginRegistry.with_builtin_pack(discover_external=True)
        if live_store is not None:
            try:
                live_store.hydrate_registry(live_registry)
            except AttributeError as exc:
                raise ValueError(f"Corrupt TwinStore state: {exc}") from exc

        subject_pseudonym = (
            str(live_store.subject_pseudonym) if live_store is not None else "SUBJ-LOCAL000001"
        )
        orchestrator = live_registry.build_orchestrator()

        # Single explicit baseline Intervention shared by probe_rec and build_studio_payload
        baseline_iv = Intervention(
            exercise_minutes=45.0,
            exercise_intensity=0.65,
            resistance_load_bw=0.5,
            sleep_hours=7.8,
            carbohydrate_grams=210.0,
            protein_grams=125.0,
            stress_index=0.25,
        )

        # Resolve baseline WorldState once (without mutating store)
        if live_store is not None and isinstance(live_store.data.get("latest_world_state"), dict):
            base_state = _world_state_from_store_dict(
                live_store.data["latest_world_state"], subject_pseudonym
            )
            probe_rec = orchestrator.step_multirate(base_state.clone(), baseline_iv)
            if not base_state.uncertainty:
                base_state.uncertainty = copy.deepcopy(probe_rec.state.uncertainty)
        else:
            seed_state = WorldState(
                subject_pseudonym=subject_pseudonym, timestamp=datetime.now(timezone.utc)
            )
            probe_rec = orchestrator.step_multirate(seed_state, baseline_iv)
            base_state = probe_rec.state

        # Build default + custom counterfactual trajectories with full CI90 ribbons in one pass
        sedentary_iv = Intervention(
            exercise_minutes=10.0,
            exercise_intensity=0.25,
            resistance_load_bw=0.0,
            sleep_hours=5.8,
            carbohydrate_grams=290.0,
            protein_grams=75.0,
            stress_index=0.65,
        )
        structured_iv = Intervention(
            exercise_minutes=55.0,
            exercise_intensity=0.68,
            resistance_load_bw=0.65,
            sleep_hours=8.0,
            carbohydrate_grams=205.0,
            protein_grams=135.0,
            stress_index=0.22,
        )
        scenario_plans: dict[str, list[Intervention]] = {
            "sedentary_short_sleep": [sedentary_iv] * days,
            "structured_training_recovery": [structured_iv] * days,
        }
        for cname, cplan in custom_plans.items():
            scenario_plans[cname] = cplan

        raw_comp = orchestrator.compare_scenarios(base_state.clone(), scenario_plans)
        merged_trajectories: dict[str, list[dict[str, Any]]] = {
            sname: _serialize_dashboard_trajectory(recs) for sname, recs in raw_comp.items()
        }
        for pname, prows in precomputed_trajectories.items():
            merged_trajectories[pname] = prows

        # Delegate core payload assembly to Pillar 5 StudioStatePayload v1.0.0
        payload = build_studio_payload(
            store_dir=None,
            store=live_store,
            registry=live_registry,
            state=base_state,
            intervention=baseline_iv,
            intraday=probe_rec.intraday_telemetry,
            plugin_telemetry=probe_rec.plugin_telemetry,
            mode=mode,
            days=days,
            include_optimize=bool(optimize and loaded_pareto is None),
            optimize_budget=optimize_budget,
            optimize_seed=optimize_seed,
            trajectories=merged_trajectories,
            pareto_frontier=loaded_pareto,
            evolution_benchmark=loaded_benchmark,
            body_systems_config=body_systems_config,
            evolution_config=evolution_config,
        )

        # Enrich safety with explicit 4-step recalibration checklist
        checklist = list(RECALIBRATION_CHECKLIST)
        payload["safety"]["recalibration_checklist"] = checklist
        for alert in payload["safety"].get("drift_alerts", []):
            if isinstance(alert, dict) and not alert.get("recalibration_checklist"):
                alert["recalibration_checklist"] = list(checklist)

        # Enrich VVUQ with recent sanitized residual history & per-metric breakdown
        raw_residuals = live_store.query_vvuq_residuals(limit=100) if live_store is not None else []
        sanitized_residuals = [_sanitize_residual_row(r) for r in raw_residuals]
        payload["vvuq"]["drift_flag"] = payload["safety"]["drift_status"]
        payload["vvuq"]["recalibration_checklist"] = list(checklist)
        payload["vvuq"]["residuals"] = sanitized_residuals
        payload["vvuq"]["by_metric"] = _compute_vvuq_by_metric(sanitized_residuals)

        # Enrich Kalman posterior parameters (18 tracked parameters + summary)
        posterior_rows, kalman_summary = _build_posterior_parameters(live_registry, live_store)
        payload["posterior_parameters"] = posterior_rows
        payload["kalman_summary"] = kalman_summary

        # Enrich Evolution Arena top-level summary/metadata when benchmark_json provided
        if loaded_benchmark is not None:
            payload["evolution_benchmark"] = {
                "summary": loaded_benchmark.get("summary"),
                "reproducibility_hash": loaded_benchmark.get("reproducibility_hash", ""),
                "generated_at": loaded_benchmark.get("generated_at", ""),
                "policy_horizon": loaded_benchmark.get("policy_horizon", ""),
                "promotion_rule": loaded_benchmark.get("promotion_rule", ""),
                "seed": loaded_benchmark.get("seed"),
            }
        else:
            payload["evolution_benchmark"] = None

        # Dashboard metadata
        payload["dashboard_meta"] = {
            "mode": mode,
            "days": days,
            "scenario_names": list(merged_trajectories.keys()),
            "has_custom_scenarios": scenarios_json is not None,
            "has_pareto": bool(payload.get("pareto_frontier")),
            "has_benchmark": loaded_benchmark is not None,
        }

        # Ensure lineage sources always have safe basenames only
        for src_row in payload.get("lineage", {}).get("ingested_sources", []):
            if isinstance(src_row, dict) and "source" in src_row:
                src_row["source"] = safe_basename(src_row["source"])

        return sanitize_json_value(payload)
    finally:
        if opened_store and live_store is not None:
            live_store.close()


def build_dashboard_html(
    payload: dict[str, Any],
    *,
    mode: str | None = None,
    title: str = DEFAULT_DASHBOARD_TITLE,
) -> str:
    """Assemble zero-CDN standalone HTML for ``2d``, ``3d``, or ``hybrid`` dashboard modes."""
    effective_mode = str(mode if mode is not None else payload.get("mode", "hybrid"))
    if effective_mode not in VALID_DASHBOARD_MODES:
        raise ValueError(
            f"Invalid dashboard mode {effective_mode!r}; expected one of {sorted(VALID_DASHBOARD_MODES)}"
        )

    if effective_mode == "3d":
        studio_payload = copy.deepcopy(payload)
        studio_payload["mode"] = "3d"
        return build_studio_html(studio_payload, standalone=True, title=title)

    template = read_dashboard_asset(DASHBOARD_HTML_ASSET)
    safe_title = html.escape(str(title), quote=True)

    config_obj: dict[str, Any] = {
        "mode": effective_mode,
        "standalone": True,
        "apiBase": "",
        "hasStudio3d": effective_mode == "hybrid",
    }
    if effective_mode == "hybrid":
        studio_payload = copy.deepcopy(payload)
        studio_payload["mode"] = "hybrid"
        studio_html = build_studio_html(
            studio_payload,
            standalone=True,
            title=f"{title} — 3D Studio",
        )
        config_obj["studio3dHtml"] = studio_html

    state_copy = copy.deepcopy(payload)
    state_copy["mode"] = effective_mode

    config_json = _serialize_dashboard_json(config_obj)
    state_json = _serialize_dashboard_json(state_copy)
    bootstrap_block = (
        '<script data-hwm-bootstrap="1">\n'
        f"window.__HWM_STUDIO_CONFIG__ = {config_json};\n"
        f"window.__HWM_INITIAL_STATE__ = {state_json};\n"
        "</script>"
    )

    css_text = read_dashboard_asset(DASHBOARD_CSS_ASSET).replace("</style", "<\\/style")
    css_block = f"<style>\n{css_text}\n</style>"

    js_text = _sanitize_inline_js(read_dashboard_asset(DASHBOARD_JS_ASSET))
    scripts_block = f'<script data-hwm-asset="{DASHBOARD_JS_ASSET}">\n{js_text}\n</script>'

    rendered = (
        template.replace("<!-- HWM_DASHBOARD_TITLE -->", safe_title)
        .replace("<!-- HWM_DASHBOARD_CSS -->", css_block)
        .replace("<!-- HWM_DASHBOARD_BOOTSTRAP -->", bootstrap_block)
        .replace("<!-- HWM_DASHBOARD_SCRIPTS -->", scripts_block)
    )

    for marker in _DASHBOARD_PLACEHOLDERS:
        if marker in rendered:
            raise RuntimeError(f"Unreplaced dashboard template placeholder remaining: {marker}")

    violations = verify_zero_cdn_html(rendered)
    if violations:
        raise RuntimeError(f"Zero-CDN verification failed: {violations}")
    return rendered


def write_dashboard_html(
    out_path: Path | str,
    *,
    store_dir: Path | str | None = None,
    mode: str = "hybrid",
    days: int = 14,
    optimize: bool = False,
    optimize_budget: int = 24,
    optimize_seed: int = 42,
    scenarios_json: Path | str | None = None,
    pareto_json: Path | str | None = None,
    benchmark_json: Path | str | None = None,
    payload: dict[str, Any] | None = None,
    title: str = DEFAULT_DASHBOARD_TITLE,
) -> tuple[Path, dict[str, Any]]:
    """Build and atomically write a standalone Zero-CDN dashboard HTML file."""
    dest = _validate_out_html_path(out_path)
    if mode not in VALID_DASHBOARD_MODES:
        raise ValueError(
            f"Invalid dashboard mode {mode!r}; expected one of {sorted(VALID_DASHBOARD_MODES)}"
        )

    effective_payload = (
        payload
        if payload is not None
        else build_dashboard_payload(
            store_dir=store_dir,
            mode=mode,
            days=days,
            optimize=optimize,
            optimize_budget=optimize_budget,
            optimize_seed=optimize_seed,
            scenarios_json=scenarios_json,
            pareto_json=pareto_json,
            benchmark_json=benchmark_json,
        )
    )
    html_text = build_dashboard_html(effective_payload, mode=mode, title=title)

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_name(f".{dest.name}.tmp.{os.getpid()}")
    try:
        tmp_path.write_text(html_text, encoding="utf-8")
        tmp_path.replace(dest)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
    return dest, effective_payload


__all__ = [
    "DASHBOARD_ASSET_FILES",
    "DASHBOARD_ASSET_PACKAGE",
    "DASHBOARD_ASSET_SUBDIR",
    "DASHBOARD_CSS_ASSET",
    "DASHBOARD_HTML_ASSET",
    "DASHBOARD_JS_ASSET",
    "DEFAULT_DASHBOARD_TITLE",
    "VALID_DASHBOARD_MODES",
    "build_dashboard_html",
    "build_dashboard_payload",
    "load_benchmark_json",
    "load_pareto_json",
    "load_scenarios_json",
    "read_dashboard_asset",
    "write_dashboard_html",
]
