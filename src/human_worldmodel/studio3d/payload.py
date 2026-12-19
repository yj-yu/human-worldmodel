"""Unified Zero-PHI StudioStatePayload v1.0.0 telemetry builder for 3D Studio & Dashboard."""

from __future__ import annotations

import copy
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
from typing import Any

from human_worldmodel.core.registry import BodySystemRegistry
from human_worldmodel.core.state import (
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling.assimilation import (
    NON_DIAGNOSTIC_DISCLAIMER,
    DriftDetector,
    KalmanBayesianAssimilator,
)
from human_worldmodel.coupling.numerics import clamp
from human_worldmodel.coupling.orchestrator import DetailedStepRecord, IntraDayTelemetry, SimulationStepRecord
from human_worldmodel.evolution.optimizer import CounterfactualParetoOptimizer
from human_worldmodel.evolution.registry import ModelEvolutionRegistry
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.studio3d.atlas import (
    ATLAS_ATTRIBUTION_SUMMARY,
    ATLAS_DATASET_ID,
    ATLAS_LICENSE,
    ATLAS_VERSION,
    EXPECTED_CHUNK_COUNT,
    TOTALSEGMENTATOR_AND_SLOT_TO_FMA,
    inspect_atlas_status,
    resolve_organ_fma_and_slot,
)
from human_worldmodel.twin.store import TwinStore

STUDIO_PAYLOAD_SCHEMA_VERSION = "1.0.0"
HONEST_CALIBRATION_ABSTRACT = "Abstract / Surrogate"
HONEST_CALIBRATION_SUBJECT = "Subject-Calibrated"
ALARA_NOTICE = (
    "ALARA compliance: non-ionizing modalities (MRI, ultrasound, optical 3D scan, "
    "markerless MoCap, sEMG, wearables, CGM) are strictly prioritized; ionizing "
    "radiation (CT/PET/X-ray) is never recommended for digital twin calibration."
)
VALID_STUDIO_MODES = frozenset({"live_studio", "standalone_export", "hybrid", "2d", "3d"})

_SYSTEM_UPGRADE_HINTS: dict[str, str] = {
    "integumentary": (
        "Acquire non-ionizing 3D optical surface scan or whole-body Dixon MRI to upgrade "
        "dermal shell geometry from L0 to L2 Subject-Calibrated."
    ),
    "musculoskeletal": (
        "Load TotalSegmentator spine/pelvis/femur .stl/.glb meshes from 3T Dixon MRI and "
        "assimilate OpenCap markerless MoCap + sEMG to upgrade L0 -> L2/L3."
    ),
    "cardiovascular": (
        "Assimilate wearable HRV/resting HR, cuff blood pressure, echocardiography, or "
        "non-contrast MRA to upgrade cardiovascular hemodynamics to L2-L4."
    ),
    "respiratory": (
        "Assimilate spirometry (FEV1/FVC), wearable SpO2, or VO2max cardiopulmonary "
        "testing to upgrade respiratory coupling to L2-L3."
    ),
    "endocrine_metabolic": (
        "Assimilate CGM time-series, fasting blood labs (HbA1c/insulin), and abdominal "
        "MRI PDFF to calibrate Bergman glucose-insulin dynamics to L2-L3."
    ),
    "digestive_hepatic": (
        "Assimilate non-ionizing abdominal MRI-PDFF, liver ultrasound elastography, and "
        "serum hepatic panel to calibrate hepatic steatosis shading to L2."
    ),
    "renal_urinary": (
        "Assimilate serum creatinine/cystatin-C eGFR, hydration biomarkers, and non-ionizing "
        "renal ultrasound to calibrate renal autoregulation to L2."
    ),
    "nervous": (
        "Assimilate wearable sleep/HRV, 3T diffusion MRI (DTI tractography), and bilateral "
        "sEMG to upgrade macro-connectome to L3-L4; synaptic connectome remains Abstract / Surrogate."
    ),
    "immune_hematologic": (
        "Assimilate serial CBC/WBC and hs-CRP blood panels to calibrate systemic inflammation "
        "dynamics to L1-L2."
    ),
    "cellular_genomic": (
        "Assimilate local Zero-PHI 30x WGS VCF priors, DNA methylation clock, and blood "
        "multi-omics panels to upgrade L0 -> L4; intracellular molecular physics remains Abstract / Surrogate."
    ),
}

_PLUGIN_UPGRADE_HINTS: dict[str, str] = {
    "bio.genomics_virtual_cell": _SYSTEM_UPGRADE_HINTS["cellular_genomic"],
    "bio.imaging_anatomy": (
        "Import TotalSegmentator 3T Dixon MRI organ/bone volumes or drop .stl/.obj/.glb meshes "
        "client-side in Studio to upgrade geometry to L2 Subject MRI 3D Mesh."
    ),
    "bio.neural_brain": _SYSTEM_UPGRADE_HINTS["nervous"],
    "bio.musculoskeletal": _SYSTEM_UPGRADE_HINTS["musculoskeletal"],
    "bio.tissue_fem": (
        "Provide 3T lumbar/knee MRI morphometry (disc height, cartilage thickness) or drop "
        "L4-L5/knee .stl meshes to upgrade continuum tissue FEM stress calibration."
    ),
    "bio.cardiovascular": _SYSTEM_UPGRADE_HINTS["cardiovascular"],
    "bio.metabolic_hepatic": _SYSTEM_UPGRADE_HINTS["endocrine_metabolic"],
    "bio.respiratory_renal": (
        "Assimilate spirometry, SpO2, VO2max, and serum eGFR labs to calibrate cardiopulmonary "
        "and renal autoregulation."
    ),
    "bio.ai_worldmodel_surrogate": (
        "Assimilate multi-modal longitudinal observations across >=3 scales to narrow epistemic "
        "uncertainty and keep projections inside the calibrated domain."
    ),
}

_DEFAULT_MUSCLE_GROUPS: tuple[str, ...] = (
    "quadriceps",
    "hamstrings",
    "glutes",
    "erector_spinae",
    "core",
    "pectorals",
    "deltoids",
)

_DEFAULT_BRAIN_NETWORKS: tuple[str, ...] = (
    "DMN",
    "FPN",
    "Salience",
    "Sensorimotor",
    "Visual",
    "Limbic",
)

_PATHWAY_EDGES: tuple[dict[str, Any], ...] = (
    {"source": "insulin_receptor", "target": "glut4", "effect": "activate", "weight": 0.85},
    {"source": "ampk", "target": "glut4", "effect": "activate", "weight": 0.65},
    {"source": "insulin_receptor", "target": "mtor", "effect": "activate", "weight": 0.75},
    {"source": "ampk", "target": "mtor", "effect": "inhibit", "weight": 0.45},
    {"source": "ampk", "target": "nrf2", "effect": "activate", "weight": 0.65},
    {"source": "nfkb", "target": "insulin_receptor", "effect": "inhibit", "weight": 0.35},
    {"source": "nrf2", "target": "nfkb", "effect": "inhibit", "weight": 0.55},
)


def safe_basename(raw: Any, default: str = "inline_payload") -> str:
    """Extract a cross-platform Zero-PHI basename, stripping POSIX/Windows paths and rejecting control chars."""
    if raw is None:
        return default
    text = str(raw).strip()
    if not text or "\x00" in text or any(ord(ch) < 32 for ch in text):
        return default
    normalized = text.replace("\\", "/").rstrip("/")
    if not normalized:
        return default
    parts = [seg for seg in normalized.split("/") if seg]
    if not parts:
        return default
    base = re.sub(r"^[A-Za-z]:", "", parts[-1].strip()).strip()
    if not base or base in (".", ".."):
        return default
    if len(base) > 180:
        base = base[:180]
    return base


_PROVENANCE_TAG_PREFIX_RE = re.compile(r"^([A-Za-z0-9_.-]{2,}):(.+)$")


def sanitize_provenance_entry(entry: str) -> str:
    """Strip POSIX/Windows/UNC/file:// host path prefixes while preserving slash-free tags."""
    text = str(entry)
    if "/" not in text and "\\" not in text:
        return text
    match = _PROVENANCE_TAG_PREFIX_RE.match(text)
    if match:
        tag = match.group(1)
        rest = match.group(2)
        if rest.startswith("//"):
            return safe_basename(rest, default="file")
        if "/" in rest or "\\" in rest:
            return f"{tag}:{safe_basename(rest, default='file')}"
    return safe_basename(text, default="file")


def sanitize_json_value(value: Any) -> Any:
    """Recursively convert values into strict RFC 8259 JSON-safe primitives (no NaN/Inf, no raw paths)."""
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, int):
        return int(value)
    if isinstance(value, float):
        return float(value) if math.isfinite(value) else None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, Path):
        return safe_basename(str(value), default="file")
    if isinstance(value, dict):
        return {str(k): sanitize_json_value(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [sanitize_json_value(v) for v in value]
    return str(value)


def dumps_strict_json(
    obj: Any,
    *,
    indent: int | None = None,
    sort_keys: bool = False,
) -> str:
    """Serialize any structure to strict RFC 8259 JSON with ``allow_nan=False``."""
    return json.dumps(
        sanitize_json_value(obj),
        ensure_ascii=False,
        allow_nan=False,
        indent=indent,
        sort_keys=sort_keys,
    )


def _safe_float(value: Any, default: float = 0.0) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return float(default)
    fval = float(value)
    return fval if math.isfinite(fval) else float(default)


def _default_repo_root() -> Path:
    cwd = Path.cwd()
    if (cwd / "configs" / "body_systems_10yr.yaml").exists():
        return cwd
    candidate = Path(__file__).resolve().parents[3]
    if (candidate / "configs" / "body_systems_10yr.yaml").exists():
        return candidate
    return cwd


def _store_has_data(store_dir: Path) -> bool:
    return (store_dir / "twin_state.json").exists() or (store_dir / "twin_store.sqlite").exists()


def _parse_iso_ts(raw: str) -> datetime:
    if not raw:
        return datetime.now(timezone.utc)
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def _world_state_from_dict(raw: dict[str, Any], default_pseudonym: str) -> WorldState:
    ts = _parse_iso_ts(str(raw.get("timestamp") or ""))
    scales: dict[str, dict[str, float]] = {s.value: {} for s in ScaleLevel}
    raw_scales = raw.get("scales", {})
    if isinstance(raw_scales, dict):
        for sk, metrics in raw_scales.items():
            if isinstance(metrics, dict):
                cleaned: dict[str, float] = {}
                for mk, mv in metrics.items():
                    if not isinstance(mv, bool) and isinstance(mv, (int, float)) and math.isfinite(float(mv)):
                        cleaned[str(mk)] = float(mv)
                scales[str(sk)] = cleaned
    uncertainty: dict[str, UncertaintyBounds] = {}
    raw_uq = raw.get("uncertainty", {})
    if isinstance(raw_uq, dict):
        for uk, bounds in raw_uq.items():
            if isinstance(bounds, dict) and "ci90_low" in bounds and "ci90_high" in bounds:
                lo = _safe_float(bounds.get("ci90_low"), 0.0)
                hi = _safe_float(bounds.get("ci90_high"), lo)
                if hi < lo:
                    lo, hi = hi, lo
                opt = lambda k: (
                    _safe_float(bounds[k])
                    if bounds.get(k) is not None
                    and not isinstance(bounds.get(k), bool)
                    and isinstance(bounds.get(k), (int, float))
                    and math.isfinite(float(bounds[k]))
                    else None
                )
                uncertainty[str(uk)] = UncertaintyBounds(
                    ci90_low=lo,
                    ci90_high=hi,
                    ci50_low=opt("ci50_low"),
                    ci50_high=opt("ci50_high"),
                    ci95_low=opt("ci95_low"),
                    ci95_high=opt("ci95_high"),
                    epistemic_std=opt("epistemic_std"),
                    aleatoric_std=opt("aleatoric_std"),
                )
    prov = raw.get("provenance", [])
    provenance = [sanitize_provenance_entry(str(p)) for p in prov] if isinstance(prov, list) else []
    return WorldState(
        subject_pseudonym=str(raw.get("subject_pseudonym") or default_pseudonym),
        timestamp=ts,
        scales=scales,
        uncertainty=uncertainty,
        provenance=provenance,
    )


def _coerce_intervention(raw: Intervention | dict[str, Any] | None) -> Intervention:
    if raw is None:
        return Intervention(
            exercise_minutes=45.0,
            exercise_intensity=0.65,
            resistance_load_bw=0.5,
            sleep_hours=7.8,
            carbohydrate_grams=210.0,
            protein_grams=125.0,
            stress_index=0.25,
        )
    if isinstance(raw, Intervention):
        return raw
    if not isinstance(raw, dict):
        raise ValueError("intervention must be an Intervention instance, dict, or None")

    defaults = Intervention()
    field_specs: dict[str, tuple[float, float, float]] = {
        "exercise_minutes": (defaults.exercise_minutes, 0.0, 1440.0),
        "exercise_intensity": (defaults.exercise_intensity, 0.0, 2.0),
        "resistance_load_bw": (defaults.resistance_load_bw, 0.0, 10.0),
        "sleep_hours": (defaults.sleep_hours, 0.0, 24.0),
        "carbohydrate_grams": (defaults.carbohydrate_grams, 0.0, 2000.0),
        "protein_grams": (defaults.protein_grams, 0.0, 500.0),
        "stress_index": (defaults.stress_index, 0.0, 1.0),
    }
    kwargs: dict[str, Any] = {}
    for key, (default_val, lo, hi) in field_specs.items():
        if key in raw:
            val = raw[key]
            if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(float(val)):
                raise ValueError(f"intervention.{key} must be a finite number, got {val!r}")
            fval = float(val)
            if fval < lo or fval > hi:
                raise ValueError(f"intervention.{key} must be within [{lo}, {hi}], got {fval}")
            kwargs[key] = fval
        else:
            kwargs[key] = default_val
    meta = raw.get("metadata", {})
    if meta is not None and not isinstance(meta, dict):
        raise ValueError("intervention.metadata must be a JSON object")
    kwargs["metadata"] = dict(meta or {})
    return Intervention(**kwargs)


def _intervention_to_dict(iv: Intervention) -> dict[str, Any]:
    return {
        "exercise_minutes": round(float(iv.exercise_minutes), 3),
        "exercise_intensity": round(float(iv.exercise_intensity), 4),
        "resistance_load_bw": round(float(iv.resistance_load_bw), 4),
        "sleep_hours": round(float(iv.sleep_hours), 3),
        "carbohydrate_grams": round(float(iv.carbohydrate_grams), 2),
        "protein_grams": round(float(iv.protein_grams), 2),
        "stress_index": round(float(iv.stress_index), 4),
        "metadata": sanitize_json_value(dict(iv.metadata)),
    }


def _max_fidelity(*levels: str) -> str:
    best = FidelityLevel.L0
    for lv in levels:
        try:
            cand = FidelityLevel(str(lv))
        except ValueError:
            continue
        if cand.rank > best.rank:
            best = cand
    return best.value


def _lookup_fma_for_key(key: str) -> str | None:
    entry = TOTALSEGMENTATOR_AND_SLOT_TO_FMA.get(key)
    if isinstance(entry, str) and entry.strip():
        return entry.strip().upper()
    if isinstance(entry, dict) and isinstance(entry.get("fma_id"), str) and entry["fma_id"].strip():
        return entry["fma_id"].strip().upper()
    return None


def _has_mesh_for(
    meshes: list[dict[str, Any]],
    slot_ids: tuple[str, ...],
    fma_ids: tuple[str, ...] = (),
) -> bool:
    slot_set = {s.lower() for s in slot_ids}
    fma_set = {f.upper() for f in fma_ids if f}
    for s in slot_set:
        mapped = _lookup_fma_for_key(s)
        if mapped:
            fma_set.add(mapped)

    for item in meshes:
        item_fma = str(item.get("fma_id") or "").strip().upper()
        if item_fma and (item_fma in fma_set or item_fma.lower() in slot_set):
            return True
        item_slot = str(item.get("slot_id") or "").strip().lower()
        if item_slot and item_slot in slot_set:
            return True
        oid = str(item.get("organ_id", "")).strip().lower()
        if oid in slot_set or (oid and oid.upper() in fma_set):
            return True
        for s in slot_set:
            if s in oid or (oid and oid in s):
                return True
    return False


def _serialize_trajectory(records: list[SimulationStepRecord | DetailedStepRecord]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in records:
        ws = rec.state
        uq_res = ws.uncertainty.get("physiology.whole_body_resilience_score")
        uq_glu = ws.uncertainty.get("physiology.fasting_glucose_mg_dl")
        uq_l4 = ws.uncertainty.get("tissue_fem.l4_l5_disc_von_mises_mpa")
        rows.append(
            {
                "step_index": int(rec.step_index),
                "timestamp": ws.timestamp.isoformat(),
                "whole_body_resilience_score": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score", 72.0), 2
                ),
                "resilience_ci90": [round(uq_res.ci90_low, 2), round(uq_res.ci90_high, 2)] if uq_res else None,
                "biological_aging_pace": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "biological_aging_pace", 1.0), 4
                ),
                "fasting_glucose_mg_dl": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 92.0), 2
                ),
                "glucose_ci90": [round(uq_glu.ci90_low, 2), round(uq_glu.ci90_high, 2)] if uq_glu else None,
                "postprandial_peak_glucose_mg_dl": round(
                    ws.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 132.0), 2
                ),
                "hrv_rmssd_ms": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 58.0), 2),
                "resting_hr_bpm": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", 60.0), 2),
                "systolic_bp_mmhg": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 118.0), 2),
                "structural_injury_risk_index": round(
                    ws.get_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.22), 4
                ),
                "l4_l5_disc_von_mises_mpa": round(
                    ws.get_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa", 1.15), 3
                ),
                "l4_l5_ci90": [round(uq_l4.ci90_low, 3), round(uq_l4.ci90_high, 3)] if uq_l4 else None,
                "muscle_fatigue": round(
                    ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.18), 4
                ),
                "cns_fatigue_index": round(ws.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.20), 4),
                "mitochondrial_atp_flux_index": round(
                    ws.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", 0.65), 4
                ),
            }
        )
    return rows


def _compute_vvuq_summary(residuals: list[dict[str, Any]]) -> dict[str, Any]:
    abs_errs: list[float] = []
    sq_errs: list[float] = []
    rel_errs: list[float] = []
    ci90_hits: list[bool] = []
    ci95_hits: list[bool] = []

    for row in residuals:
        pred = row.get("predicted")
        act = row.get("actual")
        if (
            not isinstance(pred, bool)
            and not isinstance(act, bool)
            and isinstance(pred, (int, float))
            and isinstance(act, (int, float))
            and math.isfinite(float(pred))
            and math.isfinite(float(act))
        ):
            err = abs(float(act) - float(pred))
            abs_errs.append(err)
            sq_errs.append(err * err)
            if abs(float(act)) > 1e-9:
                rel_errs.append(100.0 * err / abs(float(act)))
        w90 = row.get("within_ci90")
        if isinstance(w90, bool):
            ci90_hits.append(w90)
        w95 = row.get("within_ci95")
        if isinstance(w95, bool):
            ci95_hits.append(w95)

    n = len(abs_errs)
    return {
        "residuals_count": len(residuals),
        "mae": round(sum(abs_errs) / n, 4) if n else None,
        "rmse": round(math.sqrt(sum(sq_errs) / n), 4) if n else None,
        "mard_pct": round(sum(rel_errs) / len(rel_errs), 3) if rel_errs else None,
        "ci90_coverage_pct": round(100.0 * sum(1 for x in ci90_hits if x) / len(ci90_hits), 2)
        if ci90_hits
        else None,
        "ci95_coverage_pct": round(100.0 * sum(1 for x in ci95_hits if x) / len(ci95_hits), 2)
        if ci95_hits
        else None,
    }


def _sanitize_meshes(
    live_store: TwinStore | None,
    imaging_plugin: Any,
) -> list[dict[str, Any]]:
    by_key: dict[tuple[str, str], dict[str, Any]] = {}
    if live_store is not None:
        for item in live_store.list_mesh_assets():
            organ_id = str(item.get("organ_id", "unknown"))
            raw_path = str(item.get("mesh_path") or item.get("filename") or "")
            filename = safe_basename(raw_path, default=f"{organ_id}.stl")
            sha = str(item.get("sha256", ""))
            fma_id, slot_id = resolve_organ_fma_and_slot(
                organ_id,
                fma_id=item.get("fma_id"),
                slot_id=item.get("slot_id"),
            )
            by_key[(organ_id, sha or filename)] = {
                "organ_id": organ_id,
                "filename": filename,
                "modality": str(item.get("modality", "mri")),
                "fmt": str(item.get("fmt") or item.get("format") or Path(filename).suffix.lstrip(".") or "stl"),
                "sha256": sha,
                "volume_ml": (
                    round(_safe_float(item.get("volume_ml")), 2)
                    if item.get("volume_ml") is not None
                    else None
                ),
                "fidelity": str(item.get("fidelity", "L2")),
                "fma_id": fma_id,
                "slot_id": slot_id,
                "registered_at": str(item.get("registered_at", "")),
                "coordinate_frame": "subject_ras_v1",
            }

    if imaging_plugin is not None and hasattr(imaging_plugin, "mesh_manifest"):
        for organ_id, rec in imaging_plugin.mesh_manifest.items():
            raw_path = str(rec.get("mesh_path") or rec.get("filename") or "")
            filename = safe_basename(raw_path, default=f"{organ_id}.stl")
            key = (str(organ_id), filename)
            if not any(k[0] == str(organ_id) for k in by_key):
                raw_fma = rec.get("fma_id")
                if raw_fma is None:
                    anat_id = rec.get("anatomical_id")
                    if isinstance(anat_id, str) and re.fullmatch(r"fma[_:\-\s]?[0-9]+", anat_id.strip(), re.IGNORECASE):
                        raw_fma = anat_id
                fma_id, slot_id = resolve_organ_fma_and_slot(
                    str(organ_id),
                    fma_id=raw_fma,
                    slot_id=rec.get("slot_id"),
                )
                by_key[key] = {
                    "organ_id": str(organ_id),
                    "filename": filename,
                    "modality": str(rec.get("modality", "mri")),
                    "fmt": str(rec.get("format") or rec.get("fmt") or "stl"),
                    "sha256": str(rec.get("sha256", "")),
                    "volume_ml": (
                        round(_safe_float(rec.get("volume_ml")), 2)
                        if rec.get("volume_ml") is not None
                        else None
                    ),
                    "fidelity": str(rec.get("fidelity", "L2")),
                    "fma_id": fma_id,
                    "slot_id": slot_id,
                    "registered_at": str(rec.get("registered_at", "")),
                    "coordinate_frame": str(rec.get("coordinate_frame", "subject_ras_v1")),
                }
    return list(by_key.values())


_URL_SCHEME_RE = re.compile(r"(?:https?|wss?)://", re.IGNORECASE)


def _sanitize_atlas_status(raw: dict[str, Any]) -> dict[str, Any]:
    """Ensure atlas status embedded in StudioStatePayload leaks zero host paths and zero URL schemes."""
    clean = dict(raw)
    clean["atlas_dir_name"] = safe_basename(clean.get("atlas_dir_name"), default="bodyparts3d")
    for key, val in list(clean.items()):
        if isinstance(val, str):
            sanitized = val
            while _URL_SCHEME_RE.search(sanitized):
                sanitized = _URL_SCHEME_RE.sub("", sanitized)
            clean[key] = sanitized
    return sanitize_json_value(clean)


def _safe_inspect_atlas_status(atlas_dir: Path | str | None) -> dict[str, Any]:
    """Inspect atlas status defensively so symlink-loop paths degrade cleanly to unavailable."""
    try:
        return inspect_atlas_status(atlas_dir)
    except (ValueError, OSError, RuntimeError):
        return {
            "available": False,
            "complete": False,
            "dataset_id": ATLAS_DATASET_ID,
            "atlas_dir_name": safe_basename(atlas_dir, default="bodyparts3d"),
            "manifest_exists": False,
            "chunks_present": 0,
            "chunks_expected": EXPECTED_CHUNK_COUNT,
            "total_bytes": 0,
            "mesh_count": 0,
            "concept_count": 0,
            "systems_count": 0,
            "version": ATLAS_VERSION,
            "license": ATLAS_LICENSE,
            "attribution_summary": ATLAS_ATTRIBUTION_SUMMARY,
        }


def _sanitize_ingested_sources(live_store: TwinStore | None) -> list[dict[str, Any]]:
    if live_store is None:
        return []
    out: list[dict[str, Any]] = []
    for item in live_store.list_ingested_sources():
        raw_src = str(item.get("source") or item.get("source_name") or "inline_payload")
        out.append(
            {
                "source": safe_basename(raw_src, default="inline_payload"),
                "sha256": str(item.get("sha256") or item.get("source_sha256") or ""),
                "adapter": str(item.get("adapter", "generic")),
                "modality": str(item.get("modality", "unknown")),
                "observations": int(item.get("observations") or item.get("observations_count") or 0),
                "ingested_at": str(item.get("ingested_at", "")),
            }
        )
    return out


def build_studio_payload(
    store_dir: Path | str | None = None,
    *,
    mode: str = "live_studio",
    days: int = 14,
    include_optimize: bool = False,
    optimize_budget: int = 24,
    optimize_seed: int = 42,
    intervention: Intervention | dict[str, Any] | None = None,
    store: TwinStore | None = None,
    registry: BioPluginRegistry | None = None,
    state: WorldState | dict[str, Any] | None = None,
    intraday: IntraDayTelemetry | dict[str, Any] | None = None,
    trajectories: dict[str, Any] | None = None,
    pareto_frontier: list[dict[str, Any]] | dict[str, Any] | None = None,
    plugin_telemetry: dict[str, dict[str, Any]] | None = None,
    evolution_benchmark: dict[str, Any] | None = None,
    body_systems_config: Path | str | None = None,
    evolution_config: Path | str | None = None,
    atlas_dir: Path | str | None = None,
) -> dict[str, Any]:
    """Assemble the Zero-PHI StudioStatePayload v1.0.0 without mutating persisted storage."""
    if mode not in VALID_STUDIO_MODES:
        raise ValueError(f"Invalid studio mode {mode!r}; expected one of {sorted(VALID_STUDIO_MODES)}")
    if isinstance(days, bool) or not isinstance(days, int) or days < 1 or days > 90:
        raise ValueError(f"days must be an integer in [1, 90], got {days!r}")

    # 1. Load TwinStore strictly read-only
    live_store: TwinStore | None = None
    if store is not None:
        live_store = store
    elif store_dir is not None:
        sd = Path(store_dir)
        if _store_has_data(sd):
            live_store = TwinStore(sd)

    # 2. Hydrate BioPluginRegistry
    if registry is not None:
        live_registry = registry
    else:
        live_registry = BioPluginRegistry.with_builtin_pack(discover_external=True)
        if live_store is not None:
            live_store.hydrate_registry(live_registry)

    # 3. Resolve subject pseudonym & intervention
    if live_store is not None:
        subject_pseudonym = str(live_store.subject_pseudonym)
    elif isinstance(state, WorldState):
        subject_pseudonym = str(state.subject_pseudonym)
    elif isinstance(state, dict) and state.get("subject_pseudonym"):
        subject_pseudonym = str(state["subject_pseudonym"])
    else:
        subject_pseudonym = "SUBJ-LOCAL000001"

    iv = _coerce_intervention(intervention)
    orchestrator = live_registry.build_orchestrator()

    # 4. Resolve WorldState, 24-pt IntraDayTelemetry, and plugin_telemetry
    intraday_dict: dict[str, list[float]] | None = None
    if isinstance(intraday, IntraDayTelemetry):
        intraday_dict = intraday.to_dict()
    elif isinstance(intraday, dict):
        intraday_dict = copy.deepcopy(intraday)

    live_plugin_telemetry: dict[str, dict[str, Any]] = (
        copy.deepcopy(plugin_telemetry) if isinstance(plugin_telemetry, dict) else {}
    )

    if state is not None:
        live_state = state.clone() if isinstance(state, WorldState) else _world_state_from_dict(state, subject_pseudonym)
        if intraday_dict is None or not live_plugin_telemetry:
            probe_rec = orchestrator.step_multirate(live_state.clone(), iv)
            if intraday_dict is None:
                intraday_dict = probe_rec.intraday_telemetry.to_dict()
            if not live_plugin_telemetry:
                live_plugin_telemetry = copy.deepcopy(probe_rec.plugin_telemetry)
    elif live_store is not None and isinstance(live_store.data.get("latest_world_state"), dict):
        persisted_ws = _world_state_from_dict(live_store.data["latest_world_state"], subject_pseudonym)
        if intervention is not None:
            rec = orchestrator.step_multirate(persisted_ws.clone(), iv)
            live_state = rec.state
            if intraday_dict is None:
                intraday_dict = rec.intraday_telemetry.to_dict()
            if not live_plugin_telemetry:
                live_plugin_telemetry = copy.deepcopy(rec.plugin_telemetry)
        else:
            live_state = persisted_ws
            if intraday_dict is None or not live_plugin_telemetry:
                probe_rec = orchestrator.step_multirate(persisted_ws.clone(), iv)
                if intraday_dict is None:
                    intraday_dict = probe_rec.intraday_telemetry.to_dict()
                if not live_plugin_telemetry:
                    live_plugin_telemetry = copy.deepcopy(probe_rec.plugin_telemetry)
    else:
        seed_state = WorldState(subject_pseudonym=subject_pseudonym, timestamp=datetime.now(timezone.utc))
        rec = orchestrator.step_multirate(seed_state, iv)
        live_state = rec.state
        if intraday_dict is None:
            intraday_dict = rec.intraday_telemetry.to_dict()
        if not live_plugin_telemetry:
            live_plugin_telemetry = copy.deepcopy(rec.plugin_telemetry)

    # 5. VVUQ, Drift Detection, OOD, Clinical Escalations & ALARA Recommendations
    residuals = live_store.query_vvuq_residuals() if live_store is not None else []
    vvuq_summary = _compute_vvuq_summary(residuals)

    fresh_drift = [a.to_dict() for a in DriftDetector().evaluate(residuals)]
    if fresh_drift:
        drift_alerts = fresh_drift
    elif live_store is not None and isinstance(live_store.data.get("drift_alerts"), list):
        drift_alerts = list(live_store.data.get("drift_alerts", []))
    else:
        drift_alerts = []
    drift_status = "RECALIBRATION_REQUIRED" if drift_alerts else "OK"

    clinical_escalations = (
        list(live_store.data.get("clinical_escalations", []))
        if live_store is not None and isinstance(live_store.data.get("clinical_escalations"), list)
        else []
    )

    ood_flag_num = live_state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag", 0.0)
    ood_distance = live_state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_distance", 0.0)
    surrogate_tel = live_plugin_telemetry.get("bio.ai_worldmodel_surrogate", {})
    raw_ood_reasons = surrogate_tel.get("ood_reasons", []) if isinstance(surrogate_tel, dict) else []
    extrapolation_warnings = [str(r) for r in raw_ood_reasons] if isinstance(raw_ood_reasons, list) else []
    if ood_flag_num > 0.0 and not extrapolation_warnings:
        extrapolation_warnings.append("out_of_distribution_extrapolation_detected")

    if live_store is not None and live_store.data.get("next_measurement_recommendations"):
        next_recs = list(live_store.data["next_measurement_recommendations"])
    else:
        assimilator = KalmanBayesianAssimilator.from_registry(live_registry)
        if live_store is not None and isinstance(live_store.data.get("kalman_state"), dict):
            assimilator.load_state(live_store.data["kalman_state"])
        next_recs = [r.to_dict() for r in assimilator.recommend_next_measurements(top_k=5)]

    # 6. Sanitize meshes & lineage (Zero-PHI basename-only)
    imaging_plugin = live_registry.get("bio.imaging_anatomy")
    msk_plugin = live_registry.get("bio.musculoskeletal")
    fem_plugin = live_registry.get("bio.tissue_fem")
    cardio_plugin = live_registry.get("bio.cardiovascular")
    metab_plugin = live_registry.get("bio.metabolic_hepatic")
    resp_plugin = live_registry.get("bio.respiratory_renal")
    neural_plugin = live_registry.get("bio.neural_brain")
    cell_plugin = live_registry.get("bio.genomics_virtual_cell")

    anatomical_meshes = _sanitize_meshes(live_store, imaging_plugin)
    ingested_sources = _sanitize_ingested_sources(live_store)

    # 7. Body Systems (10 systems from configs/body_systems_10yr.yaml)
    repo_root = _default_repo_root()
    bs_cfg_path = (
        Path(body_systems_config)
        if body_systems_config is not None
        else repo_root / "configs" / "body_systems_10yr.yaml"
    )
    bs_registry = BodySystemRegistry.from_yaml(bs_cfg_path)
    ordered_plugins = live_registry.ordered_plugins()
    store_sys_fids: dict[str, str] = (
        dict(live_store.data.get("system_fidelities", {}))
        if live_store is not None and isinstance(live_store.data.get("system_fidelities"), dict)
        else {}
    )

    body_systems_list: list[dict[str, Any]] = []
    resolved_sys_fids: dict[str, str] = {}
    for spec in bs_registry.systems:
        covering_plugins = [p for p in ordered_plugins if spec.id in p.metadata.body_system_ids]
        plugin_fids = [p.fidelity.value for p in covering_plugins]
        current_fid = _max_fidelity(
            spec.current_fidelity.value,
            store_sys_fids.get(spec.id, "L0"),
            *plugin_fids,
        )
        resolved_sys_fids[spec.id] = current_fid
        ev_mods = sorted({m for p in covering_plugins for m in p._evidence_modalities})

        if spec.id == "cellular_genomic":
            cal_status = (
                cell_plugin.calibration_status()
                if cell_plugin is not None
                else HONEST_CALIBRATION_ABSTRACT
            )
        elif spec.id == "nervous":
            cal_status = (
                neural_plugin.calibration_status()
                if neural_plugin is not None
                else HONEST_CALIBRATION_ABSTRACT
            )
        else:
            rank = FidelityLevel(current_fid).rank
            cal_status = (
                HONEST_CALIBRATION_SUBJECT
                if (rank >= 1 and (bool(ev_mods) or rank >= 2))
                else HONEST_CALIBRATION_ABSTRACT
            )

        body_systems_list.append(
            {
                "id": spec.id,
                "name_ko": spec.name_ko,
                "name_en": spec.name_en,
                "subsystems": list(spec.subsystems),
                "current_fidelity": current_fid,
                "target_fidelity_y1": spec.target_fidelity_y1.value,
                "target_fidelity_y4": spec.target_fidelity_y4.value,
                "target_fidelity_y10": spec.target_fidelity_y10.value,
                "primary_modalities": list(spec.primary_modalities),
                "engines": list(spec.engines),
                "evidence_modalities": ev_mods,
                "calibration_status": cal_status,
                "upgrade_hint": _SYSTEM_UPGRADE_HINTS.get(spec.id, ALARA_NOTICE),
            }
        )

    # 8. Plugins Catalog
    plugins_list: list[dict[str, Any]] = []
    plugin_by_id: dict[str, dict[str, Any]] = {}
    for p in ordered_plugins:
        pid = p.metadata.plugin_id
        entry = {
            "plugin_id": pid,
            "name": p.metadata.name,
            "version": p.metadata.version,
            "scale": p.metadata.scale.value,
            "execution_order": int(p.metadata.execution_order),
            "temporal_tier": int(p.metadata.temporal_tier),
            "body_system_ids": list(p.metadata.body_system_ids),
            "fidelity": p.fidelity.value,
            "fidelity_basis": p.effective_fidelity_basis(),
            "calibration_status": p.calibration_status(),
            "backend_mode": p.active_backend_mode(),
            "params": sanitize_json_value(dict(p._params)),
            "param_stds": sanitize_json_value(dict(p._param_stds)),
            "evidence_modalities": sorted(p._evidence_modalities),
            "upgrade_hint": _PLUGIN_UPGRADE_HINTS.get(pid, ALARA_NOTICE),
        }
        plugins_list.append(entry)
        plugin_by_id[pid] = entry

    # 9. Build 5 Scale Views with Explicit Honest Abstraction Contract
    ws = live_state
    height_cm = _safe_float(
        imaging_plugin._params.get("height_cm", 175.0) if imaging_plugin is not None else 175.0,
        175.0,
    )
    if live_store is not None and isinstance(live_store.data.get("anthropometrics"), dict):
        anth = live_store.data["anthropometrics"]
        if "height_cm" in anth:
            height_cm = _safe_float(anth["height_cm"], height_cm)
    body_mass_kg = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg", 72.0)
    body_fat_pct = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_fat_pct", 18.0)
    smm_kg = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg", 33.0)
    resilience_score = ws.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score", 72.0)
    aging_pace = ws.get_metric(ScaleLevel.PHYSIOLOGY, "biological_aging_pace", 1.0)

    # L1 Surface
    has_dermal_mesh = _has_mesh_for(
        anatomical_meshes,
        ("dermal_shell", "skin", "body_surface"),
        fma_ids=("FMA7163",),
    )
    l1_fidelity = _max_fidelity(
        resolved_sys_fids.get("integumentary", "L0"),
        imaging_plugin.fidelity.value if imaging_plugin is not None else "L0",
        "L2" if has_dermal_mesh else "L0",
    )
    l1_cal_status = (
        HONEST_CALIBRATION_SUBJECT
        if (
            (imaging_plugin is not None and imaging_plugin.calibration_status() == HONEST_CALIBRATION_SUBJECT)
            or has_dermal_mesh
        )
        else HONEST_CALIBRATION_ABSTRACT
    )

    # L2 Musculoskeletal
    msk_tel = live_plugin_telemetry.get("bio.musculoskeletal", {})
    raw_grp_act = msk_tel.get("muscle_group_activation") if isinstance(msk_tel, dict) else None
    raw_grp_fat = msk_tel.get("muscle_group_fatigue") if isinstance(msk_tel, dict) else None
    muscle_fatigue = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "muscle_fatigue", 0.18)
    if isinstance(raw_grp_act, dict) and raw_grp_act:
        muscle_group_activation = {str(k): round(_safe_float(v, 0.2), 4) for k, v in raw_grp_act.items()}
    else:
        base_act = clamp(0.14 + 0.65 * iv.exercise_intensity, 0.04, 1.0)
        muscle_group_activation = {grp: round(base_act, 4) for grp in _DEFAULT_MUSCLE_GROUPS}
    if isinstance(raw_grp_fat, dict) and raw_grp_fat:
        muscle_group_fatigue = {str(k): round(_safe_float(v, muscle_fatigue), 4) for k, v in raw_grp_fat.items()}
    else:
        muscle_group_fatigue = {
            grp: round(clamp(muscle_fatigue * (0.65 + 0.45 * muscle_group_activation.get(grp, 0.2)), 0.0, 1.0), 4)
            for grp in _DEFAULT_MUSCLE_GROUPS
        }
    mean_muscle_activation = round(
        sum(muscle_group_activation.values()) / max(1, len(muscle_group_activation)),
        4,
    )
    peak_knee_jrf_bw = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 2.8)
    lumbar_comp_n = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_lumbar_l4_l5_compression_n", 1450.0)
    semg_sym = ws.get_metric(ScaleLevel.NEURAL, "semg_bilateral_symmetry", 0.96)

    has_msk_mesh = _has_mesh_for(
        anatomical_meshes,
        (
            "skeleton_spine",
            "skeleton_femur_knee",
            "skeleton_pelvis",
            "muscles_lower_limb",
            "muscles_trunk",
            "femur",
            "spine",
            "pelvis",
        ),
        fma_ids=(
            "FMA13478",
            "FMA16203",
            "FMA9611",
            "FMA24474",
            "FMA24475",
            "FMA9578",
            "FMA9622",
            "FMA22428",
            "FMA22429",
            "FMA58274",
            "FMA77177",
        ),
    )
    l2_fidelity = _max_fidelity(
        resolved_sys_fids.get("musculoskeletal", "L0"),
        msk_plugin.fidelity.value if msk_plugin is not None else "L0",
        imaging_plugin.fidelity.value if imaging_plugin is not None else "L0",
        "L2" if has_msk_mesh else "L0",
    )
    l2_cal_status = (
        HONEST_CALIBRATION_SUBJECT
        if (
            (msk_plugin is not None and msk_plugin.calibration_status() == HONEST_CALIBRATION_SUBJECT)
            or (imaging_plugin is not None and imaging_plugin.calibration_status() == HONEST_CALIBRATION_SUBJECT)
            or has_msk_mesh
        )
        else HONEST_CALIBRATION_ABSTRACT
    )

    # L3 Organs, Hemodynamics & Tissue FEM
    has_organ_mesh = _has_mesh_for(
        anatomical_meshes,
        (
            "organ_heart",
            "organ_lungs",
            "organ_liver",
            "organ_kidneys",
            "fem_l4_l5_disc",
            "fem_knee_cartilage",
            "heart",
            "liver",
            "lung",
            "kidney",
        ),
        fma_ids=(
            "FMA7088",
            "FMA7195",
            "FMA7309",
            "FMA7310",
            "FMA7197",
            "FMA7203",
            "FMA7204",
            "FMA7205",
            "FMA13075",
            "FMA16036",
            "FMA10446",
            "FMA24485",
            "FMA24974",
            "FMA3734",
            "FMA7148",
            "FMA7196",
            "FMA7198",
        ),
    )
    l3_plugins = [p for p in (fem_plugin, cardio_plugin, metab_plugin, resp_plugin) if p is not None]
    l3_fidelity = _max_fidelity(
        *(p.fidelity.value for p in l3_plugins),
        "L2" if has_organ_mesh else "L0",
    )
    l3_cal_status = (
        HONEST_CALIBRATION_SUBJECT
        if (
            any(p.calibration_status() == HONEST_CALIBRATION_SUBJECT for p in l3_plugins)
            or has_organ_mesh
        )
        else HONEST_CALIBRATION_ABSTRACT
    )
    resp_rate_bpm = round(clamp(12.0 + 12.0 * iv.exercise_intensity, 10.0, 42.0), 2)
    l4_l5_disc_height_mm = _safe_float(
        imaging_plugin._params.get("lumbar_l4_l5_disc_height_mm", 10.5) if imaging_plugin is not None else 10.5,
        10.5,
    )

    # L4 Neural & Macro-Connectome
    neural_tel = live_plugin_telemetry.get("bio.neural_brain", {})
    raw_net_act = neural_tel.get("brain_network_activity") if isinstance(neural_tel, dict) else None
    if isinstance(raw_net_act, dict) and raw_net_act:
        brain_net_activity = {str(k): round(_safe_float(v, 0.5), 4) for k, v in raw_net_act.items()}
    else:
        sync_r = ws.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r", 0.72)
        brain_net_activity = {net: round(clamp(0.42 + 0.35 * sync_r, 0.1, 1.0), 4) for net in _DEFAULT_BRAIN_NETWORKS}

    has_brain_mesh = _has_mesh_for(
        anatomical_meshes,
        ("brain_cortex", "dti_tracts", "brain"),
        fma_ids=("FMA50801", "FMA241998", "FMA67943"),
    )
    l4_fidelity = _max_fidelity(
        neural_plugin.fidelity.value if neural_plugin is not None else "L0",
        "L2" if has_brain_mesh else "L0",
    )
    l4_cal_status = (
        HONEST_CALIBRATION_SUBJECT
        if (
            (neural_plugin is not None and neural_plugin.calibration_status() == HONEST_CALIBRATION_SUBJECT)
            or has_brain_mesh
        )
        else HONEST_CALIBRATION_ABSTRACT
    )

    # L5 Cellular & Metabolic Micro-World
    cell_tel = live_plugin_telemetry.get("bio.genomics_virtual_cell", {})
    pathway_graph = cell_tel.get("pathway_graph", {}) if isinstance(cell_tel, dict) else {}
    cell_evidence = set(cell_plugin._evidence_modalities) if cell_plugin is not None else set()
    metab_evidence = set(metab_plugin._evidence_modalities) if metab_plugin is not None else set()
    has_multiomics = "multiomics" in cell_evidence or (
        cell_plugin is not None and cell_plugin.fidelity.rank >= FidelityLevel.L4.rank
    )
    has_wgs = "wgs" in cell_evidence
    has_glycemic_ev = bool({"cgm", "blood_lab"} & (cell_evidence | metab_evidence))
    has_blood_lab = "blood_lab" in cell_evidence

    cell_fidelity = cell_plugin.fidelity.value if cell_plugin is not None else "L0"
    cell_cal_status = (
        cell_plugin.calibration_status() if cell_plugin is not None else HONEST_CALIBRATION_ABSTRACT
    )

    ins_mod = ws.get_metric(ScaleLevel.CELLULAR, "insulin_sensitivity_modifier", 1.0)
    mps_mod = ws.get_metric(ScaleLevel.CELLULAR, "mps_rate_modifier", 1.0)
    mtor_act = ws.get_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity", 0.52)
    ampk_act = ws.get_metric(ScaleLevel.CELLULAR, "pathway_ampk_activity", 0.48)
    nfkb_act = ws.get_metric(ScaleLevel.CELLULAR, "pathway_nfkb_activity", 0.24)
    nrf2_act = ws.get_metric(ScaleLevel.CELLULAR, "pathway_nrf2_activity", 0.52)
    atp_flux = ws.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index", 0.65)
    ros_flux = ws.get_metric(ScaleLevel.CELLULAR, "cellular_ros_index", 0.22)
    insr_act = _safe_float(
        pathway_graph.get("insulin_receptor") if isinstance(pathway_graph, dict) else None,
        clamp(0.65 * ins_mod, 0.10, 1.0),
    )
    glut4_uptake = round(
        clamp(0.45 * ins_mod + 0.35 * ampk_act + 0.20 * min(1.0, iv.exercise_intensity + 0.3), 0.10, 1.0),
        4,
    )

    l5_pathways = [
        {
            "id": "insulin_receptor",
            "label": "Insulin Receptor (INSR)",
            "activity": round(clamp(insr_act, 0.0, 1.0), 4),
            "polarity": "anabolic",
            "fidelity_tier": "L4" if has_multiomics else ("L2" if has_wgs else ("L1" if has_glycemic_ev else "L0")),
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate CGM, fasting insulin/glucose labs, 30x WGS priors, or blood proteomics "
                "to calibrate insulin receptor signaling; intracellular phosphorylation remains Abstract / Surrogate."
            ),
        },
        {
            "id": "glut4",
            "label": "GLUT4 Glucose Transporter",
            "activity": glut4_uptake,
            "polarity": "metabolic_transport",
            "fidelity_tier": "L4" if has_multiomics else ("L1" if has_glycemic_ev else "L0"),
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate continuous glucose monitor (CGM) post-exercise response and multi-omics "
                "to tighten GLUT4 translocation estimates; vesicle kinetics remain Abstract / Surrogate."
            ),
        },
        {
            "id": "ampk",
            "label": "AMPK Energy Sensor",
            "activity": round(clamp(ampk_act, 0.0, 1.0), 4),
            "polarity": "catabolic_adaptive",
            "fidelity_tier": "L4" if has_multiomics else "L0",
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate exercise metabolomics and wearable VO2/HRV load trajectories to refine "
                "AMPK activation; intracellular kinase dynamics remain Abstract / Surrogate."
            ),
        },
        {
            "id": "mtor",
            "label": "mTORC1 Anabolic Axis",
            "activity": round(clamp(mtor_act, 0.0, 1.0), 4),
            "polarity": "anabolic",
            "fidelity_tier": "L4" if has_multiomics else ("L2" if has_wgs else "L0"),
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate 30x WGS anabolic priors, dietary protein logs, and blood multi-omics to "
                "refine mTORC1 signaling; ribosomal translation physics remains Abstract / Surrogate."
            ),
        },
        {
            "id": "nfkb",
            "label": "NF-κB Inflammatory Axis",
            "activity": round(clamp(nfkb_act, 0.0, 1.0), 4),
            "polarity": "inflammatory",
            "fidelity_tier": "L4" if has_multiomics else ("L1" if has_blood_lab else "L0"),
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate serial hs-CRP/cytokine blood panels (non-ionizing venipuncture) and "
                "multi-omics to anchor systemic inflammatory tone; intracellular NF-κB signaling "
                "kinetics remain Abstract / Surrogate until multi-omics calibration."
            ),
        },
        {
            "id": "nrf2",
            "label": "NRF2 Antioxidant Defense",
            "activity": round(clamp(nrf2_act, 0.0, 1.0), 4),
            "polarity": "protective",
            "fidelity_tier": "L4" if has_multiomics else "L0",
            "calibration_status": HONEST_CALIBRATION_SUBJECT if has_multiomics else HONEST_CALIBRATION_ABSTRACT,
            "upgrade_hint": (
                "Assimilate oxidative-stress metabolomics panels to calibrate NRF2 antioxidant "
                "defense; intracellular redox dynamics remain Abstract / Surrogate."
            ),
        },
    ]

    scale_views: dict[str, Any] = {
        "L1_surface": {
            "scale_number": 1,
            "label": "Full-Body Surface & Anatomical Shell",
            "height_cm": round(height_cm, 2),
            "body_mass_kg": round(body_mass_kg, 2),
            "body_fat_pct": round(body_fat_pct, 2),
            "skeletal_muscle_mass_kg": round(smm_kg, 2),
            "whole_body_resilience_score": round(resilience_score, 2),
            "biological_aging_pace": round(aging_pace, 4),
            "fidelity_tier": l1_fidelity,
            "calibration_status": l1_cal_status,
            "upgrade_hint": (
                "Acquire non-ionizing 3D optical body scan or whole-body Dixon MRI to upgrade "
                "dermal shell to L2 Subject-Calibrated geometry."
            ),
            "mesh_slots": ["dermal_shell"],
        },
        "L2_musculoskeletal": {
            "scale_number": 2,
            "label": "Detailed Musculoskeletal System",
            "body_mass_kg": round(body_mass_kg, 2),
            "skeletal_muscle_mass_kg": round(smm_kg, 2),
            "muscle_fatigue": round(muscle_fatigue, 4),
            "muscle_activation": mean_muscle_activation,
            "bone_density_t_score": round(ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", 0.2), 3),
            "peak_knee_jrf_bw": round(peak_knee_jrf_bw, 3),
            "knee_jrf_vector_bw": [
                round(0.05 * peak_knee_jrf_bw, 3),
                round(-peak_knee_jrf_bw, 3),
                round(0.10 * peak_knee_jrf_bw, 3),
            ],
            "lumbar_l4_l5_compression_n": round(lumbar_comp_n, 1),
            "semg_bilateral_symmetry": round(semg_sym, 3),
            "banister_fitness_index": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index", 0.35), 4
            ),
            "banister_fatigue_index": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index", 0.12), 4
            ),
            "neuromuscular_readiness": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness", 0.72), 4
            ),
            "hill_force_capacity_ratio": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "hill_force_capacity_ratio", 0.95), 4
            ),
            "exercise_energy_kcal": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", 260.0), 1
            ),
            "cumulative_joint_load_bw_min": round(
                ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "cumulative_joint_load_bw_min", 120.0), 2
            ),
            "muscle_group_activation": muscle_group_activation,
            "muscle_group_fatigue": muscle_group_fatigue,
            "fidelity_tier": l2_fidelity,
            "calibration_status": l2_cal_status,
            "upgrade_hint": (
                "Load TotalSegmentator spine/femur/pelvis .stl/.glb meshes from 3T Dixon MRI or "
                "assimilate OpenCap markerless MoCap + sEMG to upgrade L0 -> L2/L3."
            ),
            "mesh_slots": [
                "dermal_shell",
                "skeleton_spine",
                "skeleton_femur_knee",
                "skeleton_pelvis",
                "muscles_lower_limb",
                "muscles_trunk",
            ],
        },
        "L3_organs_fem": {
            "scale_number": 3,
            "label": "Organs, Vascular Hemodynamics & Tissue FEM",
            "heart_rate_bpm": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm", 60.0), 2),
            "hrv_rmssd_ms": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 58.0), 2),
            "systolic_bp_mmhg": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 118.0), 2),
            "diastolic_bp_mmhg": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", 76.0), 2),
            "mean_arterial_pressure_mmhg": round(
                ws.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg", 90.0), 2
            ),
            "pulse_pressure_mmhg": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "pulse_pressure_mmhg", 42.0), 2),
            "arterial_compliance_ml_mmhg": round(
                ws.get_metric(ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg", 1.55), 3
            ),
            "cardiac_output_l_min": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min", 5.2), 2),
            "lf_hf_ratio": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "lf_hf_ratio", 1.25), 3),
            "vo2max_ml_kg_min": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", 45.0), 2),
            "aortic_peak_wss_pa": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "aortic_peak_wss_pa", 1.8), 3),
            "respiratory_rate_bpm": resp_rate_bpm,
            "fev1_fvc_ratio": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "fev1_fvc_ratio", 0.81), 3),
            "spo2_pct": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "spo2_pct", 98.5), 2),
            "liver_fat_pdff_pct": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5), 2),
            "fasting_glucose_mg_dl": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 92.0), 2),
            "postprandial_peak_glucose_mg_dl": round(
                ws.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 132.0), 2
            ),
            "cgm_mean_glucose_mg_dl": round(
                ws.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl", 102.0), 2
            ),
            "glucose_tir_70_180_pct": round(
                ws.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_tir_70_180_pct", 96.0), 2
            ),
            "glucose_cv_pct": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_cv_pct", 16.0), 2),
            "egfr_ml_min_173m2": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2", 98.0), 2),
            "hydration_index": round(ws.get_metric(ScaleLevel.PHYSIOLOGY, "hydration_index", 0.92), 3),
            "l4_l5_disc_von_mises_mpa": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa", 1.15), 3
            ),
            "l4_l5_disc_height_mm": round(l4_l5_disc_height_mm, 2),
            "knee_cartilage_peak_strain_pct": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_peak_strain_pct", 11.5), 2
            ),
            "structural_injury_risk_index": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.22), 4
            ),
            "lumbar_micro_damage_index": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index", 0.05), 4
            ),
            "knee_cartilage_damage_index": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index", 0.04), 4
            ),
            "bone_remodeling_stimulus": round(
                ws.get_metric(ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus", 0.02), 4
            ),
            "fidelity_tier": l3_fidelity,
            "calibration_status": l3_cal_status,
            "upgrade_hint": (
                "Assimilate non-ionizing abdominal MRI PDFF, echocardiography/MRA, CGM, or "
                "TotalSegmentator organ & L4-L5 disc .stl meshes to upgrade to L2-L4."
            ),
            "mesh_slots": [
                "organ_heart",
                "organ_lungs",
                "organ_liver",
                "organ_kidneys",
                "fem_l4_l5_disc",
                "fem_knee_cartilage",
            ],
        },
        "L4_neural": {
            "scale_number": 4,
            "label": "Neural & Brain Macro-Connectome",
            "connectome_efficiency_index": round(
                _safe_float(
                    neural_plugin._params.get("connectome_efficiency_index", 1.0)
                    if neural_plugin is not None
                    else 1.0,
                    1.0,
                ),
                4,
            ),
            "cns_fatigue_index": round(ws.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.20), 4),
            "neural_drive_efficiency": round(ws.get_metric(ScaleLevel.NEURAL, "neural_drive_efficiency", 0.94), 4),
            "autonomic_tone_balance": round(ws.get_metric(ScaleLevel.NEURAL, "autonomic_tone_balance", 0.72), 4),
            "semg_bilateral_symmetry": round(semg_sym, 3),
            "process_s_sleep_pressure": round(
                ws.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s", 0.48), 4
            ),
            "process_c_circadian_phase": round(
                ws.get_metric(ScaleLevel.NEURAL, "circadian_alignment_index", 0.88), 4
            ),
            "circadian_alignment_index": round(
                ws.get_metric(ScaleLevel.NEURAL, "circadian_alignment_index", 0.88), 4
            ),
            "cognitive_alertness_index": round(
                ws.get_metric(ScaleLevel.NEURAL, "cognitive_alertness_index", 0.78), 4
            ),
            "brain_network_synchrony_r": round(
                ws.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r", 0.72), 4
            ),
            "ei_balance_ratio": round(ws.get_metric(ScaleLevel.NEURAL, "ei_balance_ratio", 1.02), 4),
            "brain_network_activity": brain_net_activity,
            "fidelity_tier": l4_fidelity,
            "calibration_status": l4_cal_status,
            "abstract_subdomains": ["individual_synaptic_connectome", "microcircuit_spiking_dynamics"],
            "upgrade_hint": (
                "Assimilate non-ionizing 3T structural/diffusion MRI (DTI tractography) and bilateral "
                "sEMG to upgrade macro-connectome to L3-L4; individual synaptic connectome remains "
                "Abstract / Surrogate."
            ),
            "mesh_slots": ["brain_cortex", "dti_tracts"],
        },
        "L5_cellular": {
            "scale_number": 5,
            "label": "Cellular & Metabolic Micro-World",
            "fidelity_tier": cell_fidelity,
            "calibration_status": cell_cal_status,
            "abstract_subdomains": ["intracellular_molecular_dynamics", "single_cell_spatial_proteomics"],
            "upgrade_hint": (
                "Assimilate local Zero-PHI 30x WGS VCF priors, DNA methylation clock, and blood "
                "multi-omics panels to upgrade L0 -> L4; intracellular molecular physics remains "
                "Abstract / Surrogate."
            ),
            "mesh_slots": ["custom_micro_mesh"],
            "epigenetic_age_accel_yr": round(ws.get_metric(ScaleLevel.CELLULAR, "epigenetic_age_accel_yr", 0.0), 2),
            "systemic_inflammation_index": round(
                ws.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.22), 4
            ),
            "insulin_sensitivity_modifier": round(ins_mod, 4),
            "mps_rate_modifier": round(mps_mod, 4),
            "fluxes": {
                "atp_synthesis_rate": round(atp_flux, 4),
                "glut4_glucose_uptake": glut4_uptake,
                "ros_oxidative_flux": round(ros_flux, 4),
            },
            "pathways": l5_pathways,
            "pathway_edges": [dict(e) for e in _PATHWAY_EDGES],
        },
    }

    # 10. Counterfactual trajectories
    if trajectories is not None:
        trajectories_payload = sanitize_json_value(trajectories)
    else:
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
        raw_comp = orchestrator.compare_scenarios(
            live_state.clone(),
            {
                "sedentary_short_sleep": [sedentary_iv] * days,
                "structured_training_recovery": [structured_iv] * days,
            },
        )
        trajectories_payload = {
            name: _serialize_trajectory(recs) for name, recs in raw_comp.items()
        }

    # 11. AI Evolution Slots
    evo_cfg_path = (
        Path(evolution_config)
        if evolution_config is not None
        else repo_root / "configs" / "ai_evolution_slots.yaml"
    )
    evo_registry = ModelEvolutionRegistry.from_yaml(evo_cfg_path)
    bench_by_slot: dict[str, Any] = {}
    if isinstance(evolution_benchmark, dict):
        for s_row in evolution_benchmark.get("slots", []):
            if isinstance(s_row, dict) and s_row.get("slot_id"):
                bench_by_slot[str(s_row["slot_id"])] = s_row

    evolution_slots_list: list[dict[str, Any]] = []
    for slot in evo_registry.slots:
        p_info = plugin_by_id.get(slot.plugin_id, {})
        slot_dict: dict[str, Any] = {
            "slot_id": slot.slot_id,
            "plugin_id": slot.plugin_id,
            "capability": slot.capability,
            "active_model": slot.active_model,
            "benchmark_metric": slot.benchmark_metric,
            "target_threshold": slot.target_threshold,
            "future_candidates": list(slot.future_candidates),
            "fidelity": p_info.get("fidelity", "L0"),
            "backend_mode": p_info.get("backend_mode", "calibrated_biophysical_surrogate"),
            "calibration_status": p_info.get("calibration_status", HONEST_CALIBRATION_ABSTRACT),
        }
        if slot.slot_id in bench_by_slot:
            slot_dict["benchmark"] = bench_by_slot[slot.slot_id]
        evolution_slots_list.append(slot_dict)

    # 12. Pareto Frontier
    pareto_list: list[dict[str, Any]] = []
    pareto_report: dict[str, Any] | None = None
    if isinstance(pareto_frontier, dict):
        pareto_report = pareto_frontier
        pf = pareto_frontier.get("pareto_front", [])
        pareto_list = list(pf) if isinstance(pf, list) else []
    elif isinstance(pareto_frontier, list):
        pareto_list = list(pareto_frontier)
    elif include_optimize:
        opt = CounterfactualParetoOptimizer(registry=copy.deepcopy(live_registry))
        rep = opt.optimize(
            days=days,
            budget=int(optimize_budget),
            seed=int(optimize_seed),
            initial_state=live_state.clone(),
        )
        pareto_report = rep.to_dict()
        pareto_list = list(pareto_report.get("pareto_front", []))

    observations_count = (
        int(live_store.data.get("observations_count", 0)) if live_store is not None else 0
    )

    ws_dict = live_state.to_dict()
    raw_ws_prov = ws_dict.get("provenance", [])
    ws_dict["provenance"] = (
        [sanitize_provenance_entry(str(p)) for p in raw_ws_prov]
        if isinstance(raw_ws_prov, list)
        else []
    )

    from human_worldmodel.biology.world_model import BiologicalWorldModel

    bio_model = BiologicalWorldModel(registry=live_registry)
    bio_snapshot = bio_model.evaluate(
        subject_pseudonym=subject_pseudonym,
        intervention=iv,
        existing_world_state=ws,
    )

    payload: dict[str, Any] = {
        "schema_version": STUDIO_PAYLOAD_SCHEMA_VERSION,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": mode,
        "subject": {
            "subject_pseudonym": subject_pseudonym,
            "coordinate_frame": (
                str(live_store.data.get("coordinate_frame", "subject_ras_v1"))
                if live_store is not None
                else "subject_ras_v1"
            ),
            "clinical_partner": (
                str(live_store.data.get("clinical_partner", "SNUH"))
                if live_store is not None
                else "SNUH"
            ),
            "has_store": live_store is not None,
            "observations_count": observations_count,
            "height_cm": round(height_cm, 2),
            "body_mass_kg": round(body_mass_kg, 2),
        },
        "safety": {
            "non_diagnostic_notice": NON_DIAGNOSTIC_DISCLAIMER,
            "alara_notice": ALARA_NOTICE,
            "drift_status": drift_status,
            "drift_alerts": drift_alerts,
            "extrapolation_warnings": extrapolation_warnings,
            "ood_warning_flag": bool(ood_flag_num > 0.0),
            "ood_distance": round(ood_distance, 4),
            "clinical_escalations": clinical_escalations,
            "next_measurement_recommendations": next_recs,
        },
        "intervention": _intervention_to_dict(iv),
        "world_state": ws_dict,
        "intraday_waveforms": intraday_dict,
        "scale_views": scale_views,
        "body_systems": body_systems_list,
        "plugins": plugins_list,
        "trajectories": trajectories_payload,
        "vvuq": vvuq_summary,
        "evolution_slots": evolution_slots_list,
        "pareto_frontier": pareto_list,
        "pareto_report": pareto_report,
        "lineage": {
            "observations_count": observations_count,
            "ingested_sources_count": len(ingested_sources),
            "ingested_sources": ingested_sources,
        },
        "anatomical_meshes": anatomical_meshes,
        "atlas": _sanitize_atlas_status(_safe_inspect_atlas_status(atlas_dir)),
        "biological_telemetry": bio_snapshot.export_for_3d_studio(),
    }
    return sanitize_json_value(payload)


__all__ = [
    "ALARA_NOTICE",
    "HONEST_CALIBRATION_ABSTRACT",
    "HONEST_CALIBRATION_SUBJECT",
    "STUDIO_PAYLOAD_SCHEMA_VERSION",
    "VALID_STUDIO_MODES",
    "build_studio_payload",
    "dumps_strict_json",
    "safe_basename",
    "sanitize_json_value",
    "sanitize_provenance_entry",
]
