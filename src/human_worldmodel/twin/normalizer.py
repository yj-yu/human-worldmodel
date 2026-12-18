"""Universal multimodal clinical/wearable/imaging/genomic normalizer.

Automatically recognizes Korean & English health checkup CSV/JSON, HL7 FHIR R4,
CGM/wearable exports, MRI/DEXA anatomical JSON, MoCap/sEMG summaries, and VCF files.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from human_worldmodel.ingestion.fhir_loader import load_fhir_observations
from human_worldmodel.plugins.base import NormalizedObservation

# Maps Korean/English lab names, wearable keys, and LOINC codes -> (canonical_metric, default_unit, default_modality)
METRIC_ALIASES: dict[str, tuple[str, str, str]] = {
    # Metabolic & Hepatic
    "fasting_glucose_mg_dl": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "fasting_glucose": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "glucose": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "공복혈당": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "2345-7": ("fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    "cgm_mean_glucose_mg_dl": ("cgm_mean_glucose_mg_dl", "mg/dL", "cgm"),
    "cgm_glucose": ("cgm_mean_glucose_mg_dl", "mg/dL", "cgm"),
    "hba1c_pct": ("hba1c_pct", "%", "blood_lab"),
    "hba1c": ("hba1c_pct", "%", "blood_lab"),
    "당화혈색소": ("hba1c_pct", "%", "blood_lab"),
    "4548-4": ("hba1c_pct", "%", "blood_lab"),
    "insulin_sensitivity_index": ("insulin_sensitivity_index", "ratio", "cgm"),
    "alt_u_l": ("alt_u_l", "U/L", "blood_lab"),
    "alt": ("alt_u_l", "U/L", "blood_lab"),
    "gpt": ("alt_u_l", "U/L", "blood_lab"),
    "ast_u_l": ("ast_u_l", "U/L", "blood_lab"),
    "ast": ("ast_u_l", "U/L", "blood_lab"),
    "got": ("ast_u_l", "U/L", "blood_lab"),
    "microbiome_diversity_index": ("microbiome_diversity_index", "index", "microbiome"),
    # Cardiovascular
    "resting_hr_bpm": ("resting_hr_bpm", "bpm", "wearable"),
    "rhr": ("resting_hr_bpm", "bpm", "wearable"),
    "안정시심박수": ("resting_hr_bpm", "bpm", "wearable"),
    "hrv_rmssd_ms": ("hrv_rmssd_ms", "ms", "wearable"),
    "hrv": ("hrv_rmssd_ms", "ms", "wearable"),
    "rmssd": ("hrv_rmssd_ms", "ms", "wearable"),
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
    "ldl_mg_dl": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "ldl": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "ldl콜레스테롤": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    "2089-1": ("ldl_mg_dl", "mg/dL", "blood_lab"),
    # Imaging, Anatomy & Body Composition
    "height_cm": ("height_cm", "cm", "dexa"),
    "신장": ("height_cm", "cm", "dexa"),
    "키": ("height_cm", "cm", "dexa"),
    "body_mass_kg": ("body_mass_kg", "kg", "dexa"),
    "weight_kg": ("body_mass_kg", "kg", "dexa"),
    "체중": ("body_mass_kg", "kg", "dexa"),
    "skeletal_muscle_mass_kg": ("skeletal_muscle_mass_kg", "kg", "dexa"),
    "골격근량": ("skeletal_muscle_mass_kg", "kg", "dexa"),
    "body_fat_pct": ("body_fat_pct", "%", "dexa"),
    "체지방률": ("body_fat_pct", "%", "dexa"),
    "bone_density_t_score": ("bone_density_t_score", "T-score", "dexa"),
    "골밀도": ("bone_density_t_score", "T-score", "dexa"),
    "liver_fat_pdff_pct": ("liver_fat_pdff_pct", "%", "mri"),
    "간지방": ("liver_fat_pdff_pct", "%", "mri"),
    "lumbar_l4_l5_disc_height_mm": ("lumbar_l4_l5_disc_height_mm", "mm", "mri"),
    "디스크높이": ("lumbar_l4_l5_disc_height_mm", "mm", "mri"),
    "disc_area_mm2": ("disc_area_mm2", "mm2", "mri"),
    "muscle_capacity_index": ("muscle_capacity_index", "ratio", "mri"),
    "gait_efficiency": ("gait_efficiency", "ratio", "mocap"),
    # Neural & Sleep
    "sleep_efficiency": ("sleep_efficiency", "ratio", "wearable"),
    "수면효율": ("sleep_efficiency", "ratio", "wearable"),
    "semg_bilateral_symmetry": ("semg_bilateral_symmetry", "ratio", "semg"),
    "connectome_efficiency_index": ("connectome_efficiency_index", "ratio", "dti"),
    # Respiratory & Renal
    "fev1_fvc_ratio": ("fev1_fvc_ratio", "ratio", "pft"),
    "spo2_pct": ("spo2_pct", "%", "wearable"),
    "egfr_ml_min_173m2": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "egfr": ("egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    "creatinine_mg_dl": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    "크레아티닌": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    "2160-0": ("creatinine_mg_dl", "mg/dL", "blood_lab"),
    # Immune, Genomics & Cellular
    "hs_crp_mg_l": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "hs-crp": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "crp": ("hs_crp_mg_l", "mg/L", "blood_lab"),
    "wbc_10e3_ul": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "wbc": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "백혈구": ("wbc_10e3_ul", "10^3/uL", "blood_lab"),
    "genetic_insulin_prior": ("genetic_insulin_prior", "ratio", "wgs"),
    "genetic_mps_prior": ("genetic_mps_prior", "ratio", "wgs"),
    "epigenetic_age_accel_yr": ("epigenetic_age_accel_yr", "yr", "epigenetics"),
    "oxidative_stress_sensitivity": ("oxidative_stress_sensitivity", "ratio", "multiomics"),
}

# Illustrative curated non-diagnostic rsID trait priors for WGS VCF demonstration
CURATED_WGS_RSID_PRIORS: dict[str, tuple[str, float]] = {
    "rs1815739": ("genetic_mps_prior", 1.08),  # ACTN3 R577X (illustrative fast-twitch/power prior)
    "rs7903146": ("genetic_insulin_prior", 0.94),  # TCF7L2 glycemic sensitivity prior
    "rs8192678": ("genetic_mps_prior", 1.05),  # PPARGC1A endurance/mitochondrial prior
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
        suffix = path.suffix.lower()
        if suffix == ".json":
            payload = json.loads(path.read_text(encoding="utf-8"))
            return self.normalize_json_payload(payload, subject_pseudonym=subject_pseudonym, source=path.name)
        if suffix == ".csv":
            return self._normalize_csv(path)
        if suffix == ".vcf":
            return self._normalize_vcf(path)
        raise ValueError(
            f"Unsupported file extension '{suffix}' for {path.name}. "
            "Supported formats: .json (FHIR/MRI/DEXA/Wearable/MoCap), .csv (labs/wearables/CGM), .vcf (WGS)."
        )

    def normalize_json_payload(
        self,
        payload: dict[str, Any],
        *,
        subject_pseudonym: str,
        source: str = "json_input",
    ) -> list[NormalizedObservation]:
        # 1. HL7 FHIR R4 Bundle or Observation
        if payload.get("resourceType") in ("Bundle", "Observation"):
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

        # 2. Structured domain JSON (MRI segmentation summary, DEXA, MoCap, CGM, Wearables, Labs)
        observed_at = str(payload.get("observed_at") or datetime.now(timezone.utc).isoformat())
        explicit_modality = payload.get("modality")
        metrics_dict = payload.get("metrics") if isinstance(payload.get("metrics"), dict) else payload

        observations = []
        for raw_key, raw_val in metrics_dict.items():
            if not isinstance(raw_val, (int, float)) or isinstance(raw_val, bool):
                continue
            resolved = resolve_metric_alias(str(raw_key))
            if not resolved:
                continue
            canonical, unit, default_modality = resolved
            observations.append(
                NormalizedObservation(
                    metric=canonical,
                    value=float(raw_val),
                    unit=unit,
                    modality=str(explicit_modality or default_modality),
                    observed_at=observed_at,
                    source=source,
                )
            )
        return observations

    def _normalize_csv(self, path: Path) -> list[NormalizedObservation]:
        now_iso = datetime.now(timezone.utc).isoformat()
        observations: list[NormalizedObservation] = []

        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            headers = [h.strip() for h in (reader.fieldnames or [])]
            lower_headers = {h.lower(): h for h in headers}

            # Format A: Long format (metric/name/항목, value/값, optional unit/date/modality)
            metric_col = next((lower_headers[k] for k in ("metric", "name", "test", "항목", "검사항목") if k in lower_headers), None)
            value_col = next((lower_headers[k] for k in ("value", "result", "값", "결과") if k in lower_headers), None)

            if metric_col and value_col:
                date_col = next((lower_headers[k] for k in ("observed_at", "date", "timestamp", "검사일") if k in lower_headers), None)
                mod_col = next((lower_headers[k] for k in ("modality", "source", "구분") if k in lower_headers), None)
                unit_col = next((lower_headers[k] for k in ("unit", "단위") if k in lower_headers), None)
                for row in reader:
                    raw_metric = (row.get(metric_col) or "").strip()
                    raw_val = (row.get(value_col) or "").strip()
                    if not raw_metric or not raw_val:
                        continue
                    resolved = resolve_metric_alias(raw_metric)
                    if not resolved:
                        continue
                    canonical, default_unit, default_modality = resolved
                    observations.append(
                        NormalizedObservation(
                            metric=canonical,
                            value=float(raw_val),
                            unit=(row.get(unit_col) or default_unit).strip() if unit_col else default_unit,
                            modality=(row.get(mod_col) or default_modality).strip() if mod_col else default_modality,
                            observed_at=(row.get(date_col) or now_iso).strip() if date_col else now_iso,
                            source=path.name,
                        )
                    )
                return observations

            # Format B: Wide time-series table (e.g. wearable/CGM export where each column is a metric)
            buckets: dict[str, list[float]] = {}
            latest_ts = now_iso
            ts_col = next((lower_headers[k] for k in ("timestamp", "date", "observed_at", "날짜") if k in lower_headers), None)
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
                        buckets.setdefault(col, []).append(float(raw_val))
                    except ValueError:
                        continue

            for col, values in buckets.items():
                resolved = resolve_metric_alias(col)
                if not resolved or not values:
                    continue
                canonical, default_unit, default_modality = resolved
                mean_val = sum(values) / len(values)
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
        """Extract only curated non-identifying trait priors from a local VCF file."""
        now_iso = datetime.now(timezone.utc).isoformat()
        observations: list[NormalizedObservation] = []
        with path.open("r", encoding="utf-8") as handle:
            for line in handle:
                if not line or line.startswith("#"):
                    continue
                cols = line.strip().split("\t")
                if len(cols) < 3:
                    continue
                rsid = cols[2].strip()
                if rsid in CURATED_WGS_RSID_PRIORS:
                    metric, prior_val = CURATED_WGS_RSID_PRIORS[rsid]
                    observations.append(
                        NormalizedObservation(
                            metric=metric,
                            value=prior_val,
                            unit="ratio",
                            modality="wgs",
                            observed_at=now_iso,
                            source=path.name,
                            metadata={"curated_marker": rsid},
                        )
                    )
        return observations
