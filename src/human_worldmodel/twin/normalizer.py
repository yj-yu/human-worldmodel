"""Universal multimodal clinical/wearable/imaging/genomic normalizer.

Automatically recognizes Korean & English health checkup CSV/JSON, HL7 FHIR R4,
SNUH OMOP CDM v5.4, CGM (Dexcom/Libre/generic), Wearables (Apple Health/Garmin/Oura),
TotalSegmentator JSON & NIfTI-1 (.nii/.nii.gz), OpenCap (.mot/.trc/JSON/CSV),
C3D binary, sEMG CSV, and Zero-PHI PGx/PRS VCF (.vcf/.vcf.gz).
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import json
import math
from pathlib import Path
from typing import Any

from human_worldmodel.ingestion.cgm_adapter import is_cgm_csv, load_cgm_csv
from human_worldmodel.ingestion.fhir_loader import load_fhir_observations
from human_worldmodel.ingestion.genomics_adapter import normalize_vcf_file
from human_worldmodel.ingestion.imaging_adapter import (
    is_totalsegmentator_json,
    normalize_nifti_file,
    normalize_totalsegmentator_json,
)
from human_worldmodel.ingestion.mocap_adapter import (
    is_opencap_csv_headers,
    is_opencap_json,
    is_semg_csv_headers,
    normalize_c3d_file,
    normalize_opencap_csv,
    normalize_opencap_json,
    normalize_opencap_mot,
    normalize_opencap_trc,
    normalize_semg_csv,
)
from human_worldmodel.ingestion.omop_adapter import (
    is_omop_measurement_csv,
    is_omop_measurement_payload,
    parse_omop_measurement_csv,
    parse_omop_measurement_json,
)
from human_worldmodel.ingestion.wearables_adapter import (
    is_wearables_csv_headers,
    is_wearables_json_payload,
    load_wearables_csv,
    load_wearables_json,
)
from human_worldmodel.plugins.base import NormalizedObservation

# Maps Korean/English lab names, wearable keys, and LOINC codes -> (canonical_metric, default_unit, default_modality)
METRIC_ALIASES: dict[str, tuple[str, str, str]] = {
    # Metabolic & Hepatic
    "fasting_glucose_mg_dl": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "fasting_glucose": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "glucose": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "공복혈당": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "2345-7": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "1558-6": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "2339-0": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "cgm_mean_glucose_mg_dl": ("cgm_mean_glucose_mg_dl", "mg/dL", "cgm"),
    "cgm_glucose": ("cgm_mean_glucose_mg_dl", "mg/dL", "cgm"),
    "97507-8": ("cgm_mean_glucose_mg_dl", "mg/dL", "cgm"),
    "cgm_tir_70_180_pct": ("cgm_tir_70_180_pct", "%", "cgm"),
    "glucose_tir_70_180_pct": ("cgm_tir_70_180_pct", "%", "cgm"),
    "tir_70_180_pct": ("cgm_tir_70_180_pct", "%", "cgm"),
    "time_in_range_pct": ("cgm_tir_70_180_pct", "%", "cgm"),
    "97510-2": ("cgm_tir_70_180_pct", "%", "cgm"),
    "cgm_cv_pct": ("cgm_cv_pct", "%", "cgm"),
    "glucose_cv_pct": ("cgm_cv_pct", "%", "cgm"),
    "glycemic_cv_pct": ("cgm_cv_pct", "%", "cgm"),
    "postprandial_peak_glucose_mg_dl": ("postprandial_peak_glucose_mg_dl", "mg/dL", "cgm"),
    "postprandial_peak": ("postprandial_peak_glucose_mg_dl", "mg/dL", "cgm"),
    "cgm_gmi_pct": ("cgm_gmi_pct", "%", "cgm"),
    "gmi_pct": ("cgm_gmi_pct", "%", "cgm"),
    "97506-0": ("cgm_gmi_pct", "%", "cgm"),
    "hba1c_pct": ("hba1c_pct", "%", "blood_lab"),
    "hba1c": ("hba1c_pct", "%", "blood_lab"),
    "당화혈색소": ("hba1c_pct", "%", "blood_lab"),
    "4548-4": ("hba1c_pct", "%", "blood_lab"),
    "17856-6": ("hba1c_pct", "%", "blood_lab"),
    "fasting_insulin_uu_ml": ("fasting_insulin_uu_ml", "uU/mL", "blood_lab"),
    "공복인슐린": ("fasting_insulin_uu_ml", "uU/mL", "blood_lab"),
    "20448-7": ("fasting_insulin_uu_ml", "uU/mL", "blood_lab"),
    "insulin_sensitivity_index": ("insulin_sensitivity_index", "ratio", "cgm"),
    "alt_u_l": ("alt_u_l", "U/L", "blood_lab"),
    "alt": ("alt_u_l", "U/L", "blood_lab"),
    "gpt": ("alt_u_l", "U/L", "blood_lab"),
    "1742-6": ("alt_u_l", "U/L", "blood_lab"),
    "ast_u_l": ("ast_u_l", "U/L", "blood_lab"),
    "ast": ("ast_u_l", "U/L", "blood_lab"),
    "got": ("ast_u_l", "U/L", "blood_lab"),
    "1920-8": ("ast_u_l", "U/L", "blood_lab"),
    "microbiome_diversity_index": ("microbiome_diversity_index", "index", "microbiome"),
    # Cardiovascular, Lipids & Wearables
    "resting_hr_bpm": ("resting_hr_bpm", "bpm", "wearable"),
    "rhr": ("resting_hr_bpm", "bpm", "wearable"),
    "안정시심박수": ("resting_hr_bpm", "bpm", "wearable"),
    "resting_heart_rate_bpm": ("resting_hr_bpm", "bpm", "wearable"),
    "resting_heart_rate": ("resting_hr_bpm", "bpm", "wearable"),
    "lowest_heart_rate": ("resting_hr_bpm", "bpm", "wearable"),
    "8867-4": ("resting_hr_bpm", "bpm", "blood_lab"),
    "hrv_rmssd_ms": ("hrv_rmssd_ms", "ms", "wearable"),
    "hrv": ("hrv_rmssd_ms", "ms", "wearable"),
    "rmssd": ("hrv_rmssd_ms", "ms", "wearable"),
    "average_hrv": ("hrv_rmssd_ms", "ms", "wearable"),
    "hrv_rmssd": ("hrv_rmssd_ms", "ms", "wearable"),
    "systolic_bp_mmhg": ("systolic_bp_mmhg", "mmHg", "blood_lab"),
    "sbp": ("systolic_bp_mmhg", "mmHg", "blood_lab"),
    "수축기혈압": ("systolic_bp_mmhg", "mmHg", "blood_lab"),
    "8480-6": ("systolic_bp_mmhg", "mmHg", "blood_lab"),
    "diastolic_bp_mmhg": ("diastolic_bp_mmhg", "mmHg", "blood_lab"),
    "dbp": ("diastolic_bp_mmhg", "mmHg", "blood_lab"),
    "이완기혈압": ("diastolic_bp_mmhg", "mmHg", "blood_lab"),
    "8462-4": ("diastolic_bp_mmhg", "mmHg", "blood_lab"),
    "vo2max_ml_kg_min": ("vo2max_ml_kg_min", "mL/kg/min", "cpet"),
    "vo2max": ("vo2max_ml_kg_min", "mL/kg/min", "cpet"),
    "vo2_max_ml_kg_min": ("vo2max_ml_kg_min", "mL/kg/min", "wearable"),
    "vo2_max": ("vo2max_ml_kg_min", "mL/kg/min", "wearable"),
    "daily_steps": ("daily_steps", "steps", "wearable"),
    "steps": ("daily_steps", "steps", "wearable"),
    "total_steps": ("daily_steps", "steps", "wearable"),
    "step_count": ("daily_steps", "steps", "wearable"),
    "걸음수": ("daily_steps", "steps", "wearable"),
    "ldl_mg_dl": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "ldl": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "ldl콜레스테롤": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "2089-1": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "13457-7": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "hdl_mg_dl": ("hdl_mg_dl", "mg/dL", "blood_lab"),
    "hdl": ("hdl_mg_dl", "mg/dL", "blood_lab"),
    "hdl콜레스테롤": ("hdl_mg_dl", "mg/dL", "blood_lab"),
    "2085-9": ("hdl_mg_dl", "mg/dL", "blood_lab"),
    "triglycerides_mg_dl": ("triglycerides_mg_dl", "mg/dL", "blood_lab"),
    "triglycerides": ("triglycerides_mg_dl", "mg/dL", "blood_lab"),
    "중성지방": ("triglycerides_mg_dl", "mg/dL", "blood_lab"),
    "2571-8": ("triglycerides_mg_dl", "mg/dL", "blood_lab"),
    "total_cholesterol_mg_dl": ("total_cholesterol_mg_dl", "mg/dL", "blood_lab"),
    "총콜레스테롤": ("total_cholesterol_mg_dl", "mg/dL", "blood_lab"),
    "2093-3": ("total_cholesterol_mg_dl", "mg/dL", "blood_lab"),
    # Imaging, Anatomy & Body Composition
    "height_cm": ("height_cm", "cm", "dexa"),
    "신장": ("height_cm", "cm", "dexa"),
    "키": ("height_cm", "cm", "dexa"),
    "8302-2": ("height_cm", "cm", "dexa"),
    "body_mass_kg": ("body_mass_kg", "kg", "dexa"),
    "weight_kg": ("body_mass_kg", "kg", "dexa"),
    "체중": ("body_mass_kg", "kg", "dexa"),
    "29463-7": ("body_mass_kg", "kg", "dexa"),
    "bmi_kg_m2": ("bmi_kg_m2", "kg/m2", "dexa"),
    "bmi": ("bmi_kg_m2", "kg/m2", "dexa"),
    "39156-5": ("bmi_kg_m2", "kg/m2", "dexa"),
    "skeletal_muscle_mass_kg": ("skeletal_muscle_mass_kg", "kg", "dexa"),
    "골격근량": ("skeletal_muscle_mass_kg", "kg", "dexa"),
    "body_fat_pct": ("body_fat_pct", "%", "dexa"),
    "체지방률": ("body_fat_pct", "%", "dexa"),
    "41982-0": ("body_fat_pct", "%", "dexa"),
    "bone_density_t_score": ("bone_density_t_score", "T-score", "dexa"),
    "골밀도": ("bone_density_t_score", "T-score", "dexa"),
    "liver_fat_pdff_pct": ("liver_fat_pdff_pct", "%", "mri"),
    "간지방": ("liver_fat_pdff_pct", "%", "mri"),
    "lumbar_l4_l5_disc_height_mm": ("lumbar_l4_l5_disc_height_mm", "mm", "mri"),
    "디스크높이": ("lumbar_l4_l5_disc_height_mm", "mm", "mri"),
    "disc_area_mm2": ("disc_area_mm2", "mm2", "mri"),
    "muscle_capacity_index": ("muscle_capacity_index", "ratio", "mri"),
    "liver_volume_ml": ("liver_volume_ml", "mL", "mri"),
    "spleen_volume_ml": ("spleen_volume_ml", "mL", "mri"),
    "kidney_volume_total_ml": ("kidney_volume_total_ml", "mL", "mri"),
    "heart_volume_ml": ("heart_volume_ml", "mL", "mri"),
    "muscle_volume_total_ml": ("muscle_volume_total_ml", "mL", "mri"),
    # MoCap & sEMG
    "gait_efficiency": ("gait_efficiency", "ratio", "mocap"),
    "peak_knee_flexion_deg": ("peak_knee_flexion_deg", "deg", "mocap"),
    "knee_valgus_deg": ("knee_valgus_deg", "deg", "mocap"),
    "lumbar_flexion_deg": ("lumbar_flexion_deg", "deg", "mocap"),
    "muscle_fatigue": ("muscle_fatigue", "ratio", "semg"),
    # Neural & Sleep
    "sleep_efficiency": ("sleep_efficiency", "ratio", "wearable"),
    "sleep_efficiency_pct": ("sleep_efficiency", "ratio", "wearable"),
    "수면효율": ("sleep_efficiency", "ratio", "wearable"),
    "semg_bilateral_symmetry": ("semg_bilateral_symmetry", "ratio", "semg"),
    "connectome_efficiency_index": ("connectome_efficiency_index", "ratio", "dti"),
    # Respiratory & Renal
    "fev1_fvc_ratio": ("fev1_fvc_ratio", "ratio", "pft"),
    "spo2_pct": ("spo2_pct", "%", "wearable"),
    "spo2": ("spo2_pct", "%", "wearable"),
    "spo2_average": ("spo2_pct", "%", "wearable"),
    "average_spo2": ("spo2_pct", "%", "wearable"),
    "산소포화도": ("spo2_pct", "%", "wearable"),
    "59408-5": ("spo2_pct", "%", "wearable"),
    "egfr_ml_min_173m2": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "egfr": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "62238-1": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "33914-3": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "creatinine_mg_dl": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    "크레아티닌": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    "2160-0": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    # Immune, Hematologic, Genomics & Cellular
    "hs_crp_mg_l": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "hs-crp": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "crp": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "30522-7": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "1988-5": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "wbc_10e3_ul": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "wbc": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "백혈구": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "6690-2": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "hemoglobin_g_dl": ("hemoglobin_g_dl", "g/dL", "blood_lab"),
    "혈색소": ("hemoglobin_g_dl", "g/dL", "blood_lab"),
    "718-7": ("hemoglobin_g_dl", "g/dL", "blood_lab"),
    "platelets_10e3_ul": ("platelets_10e3_ul", "10^3/uL", "blood_lab"),
    "혈소판": ("platelets_10e3_ul", "10^3/uL", "blood_lab"),
    "777-3": ("platelets_10e3_ul", "10^3/uL", "blood_lab"),
    "genetic_insulin_prior": ("genetic_insulin_prior", "ratio", "wgs"),
    "genetic_mps_prior": ("genetic_mps_prior", "ratio", "wgs"),
    "epigenetic_age_accel_yr": ("epigenetic_age_accel_yr", "yr", "epigenetics"),
    "oxidative_stress_sensitivity": ("oxidative_stress_sensitivity", "ratio", "multiomics"),
    "pgx_cyp2c19_activity_score": ("pgx_cyp2c19_activity_score", "score", "wgs"),
    "pgx_cyp2d6_activity_score": ("pgx_cyp2d6_activity_score", "score", "wgs"),
    "pgx_slco1b1_activity_score": ("pgx_slco1b1_activity_score", "score", "wgs"),
    "pgx_caffeine_metabolism_prior": ("pgx_caffeine_metabolism_prior", "ratio", "wgs"),
    "pgx_vkorc1_sensitivity_prior": ("pgx_vkorc1_sensitivity_prior", "ratio", "wgs"),
    "prs_cardiometabolic_prior": ("prs_cardiometabolic_prior", "z-score", "wgs"),
    "prs_musculoskeletal_prior": ("prs_musculoskeletal_prior", "z-score", "wgs"),
    "prs_longevity_prior": ("prs_longevity_prior", "z-score", "wgs"),
}

# Illustrative curated non-diagnostic rsID trait priors preserved for backward compatibility
CURATED_WGS_RSID_PRIORS: dict[str, tuple[str, float]] = {
    "rs1815739": ("genetic_mps_prior", 1.08),
    "rs7903146": ("genetic_insulin_prior", 0.94),
    "rs8192678": ("genetic_mps_prior", 1.05),
}


def resolve_metric_alias(raw_key: str) -> tuple[str, str, str] | None:
    cleaned = raw_key.strip().lower().replace(" ", "_")
    if cleaned in METRIC_ALIASES:
        return METRIC_ALIASES[cleaned]
    no_sep = cleaned.replace("_", "").replace("-", "")
    for alias, spec in METRIC_ALIASES.items():
        if alias.replace("_", "").replace("-", "") == no_sep:
            return spec
    return None


class UniversalDataNormalizer:
    """Auto-detects and normalizes heterogeneous clinical/sensor/imaging/genomic inputs."""

    def normalize_file(self, path: Path, *, subject_pseudonym: str) -> list[NormalizedObservation]:
        file_path = Path(path)
        name_lower = file_path.name.lower()
        suffix = file_path.suffix.lower()

        if name_lower.endswith(".nii.gz") or suffix == ".nii":
            return normalize_nifti_file(file_path, source=file_path.name)
        if name_lower.endswith(".vcf.gz") or suffix == ".vcf":
            return self._normalize_vcf(file_path)
        if suffix == ".mot":
            return normalize_opencap_mot(file_path, source=file_path.name)
        if suffix == ".trc":
            return normalize_opencap_trc(file_path, source=file_path.name)
        if suffix == ".c3d":
            return normalize_c3d_file(file_path, source=file_path.name)
        if suffix == ".json":
            payload = json.loads(file_path.read_text(encoding="utf-8"))
            return self.normalize_json_payload(
                payload, subject_pseudonym=subject_pseudonym, source=file_path.name
            )
        if suffix == ".csv":
            return self._normalize_csv(file_path, subject_pseudonym=subject_pseudonym)

        raise ValueError(
            f"Unsupported file extension '{suffix}' for {file_path.name}. "
            "Supported formats: .json, .csv, .vcf, .vcf.gz, .nii, .nii.gz, .mot, .trc, .c3d."
        )

    def normalize_json_payload(
        self,
        payload: Any,
        *,
        subject_pseudonym: str,
        source: str = "json_input",
    ) -> list[NormalizedObservation]:
        # 1. HL7 FHIR R4 Bundle or Observation
        if isinstance(payload, dict) and payload.get("resourceType") in ("Bundle", "Observation"):
            events = load_fhir_observations(payload, subject_pseudonym=subject_pseudonym, source="snuh_ehr")
            observations: list[NormalizedObservation] = []
            for ev in events:
                resolved = resolve_metric_alias(ev.loinc_code) or resolve_metric_alias(ev.name)
                if not resolved:
                    continue
                canonical, unit, modality = resolved
                observations.append(
                    NormalizedObservation(
                        metric=canonical,
                        value=ev.value,
                        unit=ev.unit or unit,
                        modality=modality,
                        observed_at=ev.observed_at.isoformat(),
                        source=source,
                        loinc_code=ev.loinc_code,
                    )
                )
            return observations

        # 2. SNUH OMOP CDM v5.4 JSON (supports top-level list, wrapper dict, or single record)
        if is_omop_measurement_payload(payload):
            return parse_omop_measurement_json(
                payload,
                subject_pseudonym=subject_pseudonym,
                source=source,
                alias_resolver=resolve_metric_alias,
            )

        # 3. TotalSegmentator statistics.json / volumetric JSON
        if isinstance(payload, dict) and is_totalsegmentator_json(payload):
            return normalize_totalsegmentator_json(payload, source=source)

        # 4. OpenCap joint kinematics JSON
        if isinstance(payload, dict) and is_opencap_json(payload):
            return normalize_opencap_json(payload, source=source)

        # 5. Consumer Wearables Daily Summary JSON (Apple Health / Garmin / Oura / list-root)
        if is_wearables_json_payload(payload):
            return load_wearables_json(payload, source=source)

        # 6. Structured domain JSON (MRI segmentation summary, DEXA, Labs) — dict-guarded
        if not isinstance(payload, dict):
            return []

        raw_observed_at = payload.get("observed_at")
        if raw_observed_at is None:
            observed_at = datetime.now(timezone.utc).isoformat()
        elif not isinstance(raw_observed_at, str):
            raise ValueError(
                f"Payload 'observed_at' must be a string when provided, got {type(raw_observed_at).__name__}"
            )
        else:
            observed_at = raw_observed_at.strip() or datetime.now(timezone.utc).isoformat()

        raw_modality = payload.get("modality")
        if raw_modality is None:
            explicit_modality: str | None = None
        elif not isinstance(raw_modality, str):
            raise ValueError(
                f"Payload 'modality' must be a string when provided, got {type(raw_modality).__name__}"
            )
        else:
            explicit_modality = raw_modality.strip() or None

        metrics_dict = payload.get("metrics") if isinstance(payload.get("metrics"), dict) else payload

        observations = []
        for raw_key, raw_val in metrics_dict.items():
            if not isinstance(raw_val, (int, float)) or isinstance(raw_val, bool):
                continue
            val_f = float(raw_val)
            if not math.isfinite(val_f):
                continue
            resolved = resolve_metric_alias(str(raw_key))
            if not resolved:
                continue
            canonical, unit, default_modality = resolved
            observations.append(
                NormalizedObservation(
                    metric=canonical,
                    value=val_f,
                    unit=unit,
                    modality=explicit_modality or default_modality,
                    observed_at=observed_at,
                    source=source,
                )
            )
        return observations

    def _normalize_csv(
        self,
        path: Path,
        *,
        subject_pseudonym: str = "SUBJ-LOCAL000001",
    ) -> list[NormalizedObservation]:
        # 1. SNUH OMOP CDM v5.4 measurement CSV
        if is_omop_measurement_csv(path):
            return parse_omop_measurement_csv(
                path,
                subject_pseudonym=subject_pseudonym,
                source=path.name,
                alias_resolver=resolve_metric_alias,
            )

        # 2. CGM time-series CSV (Dexcom Clarity, FreeStyle Libre, generic CGM)
        if is_cgm_csv(path):
            return load_cgm_csv(path, source=path.name)

        now_iso = datetime.now(timezone.utc).isoformat()
        observations: list[NormalizedObservation] = []

        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            headers = [h.strip() for h in (reader.fieldnames or [])]
            lower_headers = {h.lower(): h for h in headers}

            # 3. Format A: Long format Korean/English clinical CSV (metric/name/항목, value/값)
            metric_col = next(
                (lower_headers[k] for k in ("metric", "name", "test", "항목", "검사항목") if k in lower_headers),
                None,
            )
            value_col = next(
                (lower_headers[k] for k in ("value", "result", "값", "결과") if k in lower_headers),
                None,
            )

            if metric_col and value_col:
                date_col = next(
                    (lower_headers[k] for k in ("observed_at", "date", "timestamp", "검사일") if k in lower_headers),
                    None,
                )
                mod_col = next(
                    (lower_headers[k] for k in ("modality", "source", "구분") if k in lower_headers),
                    None,
                )
                unit_col = next((lower_headers[k] for k in ("unit", "단위") if k in lower_headers), None)
                for row in reader:
                    raw_metric = (row.get(metric_col) or "").strip()
                    raw_val = (row.get(value_col) or "").strip()
                    if not raw_metric or not raw_val:
                        continue
                    resolved = resolve_metric_alias(raw_metric)
                    if not resolved:
                        continue
                    try:
                        val_f = float(raw_val)
                    except ValueError:
                        continue
                    if not math.isfinite(val_f):
                        continue
                    canonical, default_unit, default_modality = resolved
                    observations.append(
                        NormalizedObservation(
                            metric=canonical,
                            value=val_f,
                            unit=(row.get(unit_col) or default_unit).strip() if unit_col else default_unit,
                            modality=(row.get(mod_col) or default_modality).strip() if mod_col else default_modality,
                            observed_at=(row.get(date_col) or now_iso).strip() if date_col else now_iso,
                            source=path.name,
                        )
                    )
                return observations

        # 4. sEMG CSV (waveform or summary)
        if is_semg_csv_headers(headers):
            return normalize_semg_csv(path, source=path.name)

        # 5. OpenCap joint kinematics CSV
        if is_opencap_csv_headers(headers):
            return normalize_opencap_csv(path, source=path.name)

        # 6. Wearables daily summary CSV (Apple Health / Garmin / Oura / generic)
        if is_wearables_csv_headers(headers):
            return load_wearables_csv(path, source=path.name)

        # 7. Format B fallback: Generic wide time-series table
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            buckets: dict[str, list[float]] = {}
            latest_ts = now_iso
            ts_col = next(
                (lower_headers[k] for k in ("timestamp", "date", "observed_at", "날짜") if k in lower_headers),
                None,
            )
            for row in reader:
                if ts_col and row.get(ts_col):
                    latest_ts = str(row[ts_col]).strip()
                for col in headers:
                    if col == ts_col:
                        continue
                    raw_val = (row.get(col) or "").strip()
                    if not raw_val:
                        continue
                    try:
                        val_f = float(raw_val)
                    except ValueError:
                        continue
                    if not math.isfinite(val_f):
                        continue
                    buckets.setdefault(col, []).append(val_f)

            for col, values in buckets.items():
                resolved = resolve_metric_alias(col)
                if not resolved or not values:
                    continue
                canonical, default_unit, default_modality = resolved
                mean_val = sum(values) / len(values)
                if not math.isfinite(mean_val):
                    mean_val = sum(v / len(values) for v in values)
                if not math.isfinite(mean_val):
                    continue
                observations.append(
                    NormalizedObservation(
                        metric=canonical,
                        value=round(mean_val, 4),
                        unit=default_unit,
                        modality=default_modality,
                        observed_at=latest_ts,
                        source=path.name,
                        metadata={"n_samples": len(values)},
                    )
                )
        return observations

    def _normalize_vcf(self, path: Path) -> list[NormalizedObservation]:
        """Extract only curated non-identifying trait/PGx/PRS priors from a local VCF/VCF.GZ file."""
        return normalize_vcf_file(path, source=path.name)
