"""SNUH OMOP CDM v5.4 measurement table adapter (CSV & JSON -> canonical observations).

Strict Zero-PHI Guard: never reads into output, persists in metadata, or logs any
direct/visit identifier such as `person_id`, `provider_id`, `visit_occurrence_id`,
`visit_detail_id`, `patient_id`, `mrn`, or `subject_id`.
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import math
from pathlib import Path
import re
from typing import Any, Callable, Iterable, Mapping, Sequence

from human_worldmodel.plugins.base import NormalizedObservation

# Strict Zero-PHI denylist — these keys must NEVER appear in emitted observations or metadata
OMOP_PHI_FIELDS: frozenset[str] = frozenset(
    {
        "person_id",
        "provider_id",
        "visit_occurrence_id",
        "visit_detail_id",
        "patient_id",
        "mrn",
        "subject_id",
    }
)

# Curated OHDSI Athena / SNUH OMOP CDM v5.4 measurement_concept_id -> (loinc, canonical_metric, unit, modality)
OMOP_CONCEPT_MAP: dict[int, tuple[str, str, str, str]] = {
    # Glycemic & Metabolic
    3004501: ("2345-7", "fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    3037110: ("1558-6", "fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    3000483: ("2339-0", "fasting_glucose_mg_dl", "mg/dL", "blood_lab"),
    3004410: ("4548-4", "hba1c_pct", "%", "blood_lab"),
    3005673: ("17856-6", "hba1c_pct", "%", "blood_lab"),
    3016244: ("20448-7", "fasting_insulin_uu_ml", "uU/mL", "blood_lab"),
    # Lipids
    3028288: ("2089-1", "ldl_mg_dl", "mg/dL", "blood_lab"),
    3028437: ("13457-7", "ldl_mg_dl", "mg/dL", "blood_lab"),
    3007070: ("2085-9", "hdl_mg_dl", "mg/dL", "blood_lab"),
    3022192: ("2571-8", "triglycerides_mg_dl", "mg/dL", "blood_lab"),
    3027114: ("2093-3", "total_cholesterol_mg_dl", "mg/dL", "blood_lab"),
    # Hepatic
    3013721: ("1920-8", "ast_u_l", "U/L", "blood_lab"),
    3006923: ("1742-6", "alt_u_l", "U/L", "blood_lab"),
    # Renal
    3016723: ("2160-0", "creatinine_mg_dl", "mg/dL", "blood_lab"),
    3049187: ("62238-1", "egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    3053283: ("33914-3", "egfr_ml_min_173m2", "mL/min/1.73m2", "blood_lab"),
    # Immune & Hematologic
    3020460: ("30522-7", "hs_crp_mg_l", "mg/L", "blood_lab"),
    3010156: ("1988-5", "hs_crp_mg_l", "mg/L", "blood_lab"),
    3000905: ("6690-2", "wbc_10e3_ul", "10^3/uL", "blood_lab"),
    3000963: ("718-7", "hemoglobin_g_dl", "g/dL", "blood_lab"),
    3024929: ("777-3", "platelets_10e3_ul", "10^3/uL", "blood_lab"),
    # Clinical Hospital Vitals (modality="blood_lab" to avoid falsely simulating 24/7 wearable telemetry)
    3004249: ("8480-6", "systolic_bp_mmhg", "mmHg", "blood_lab"),
    3012888: ("8462-4", "diastolic_bp_mmhg", "mmHg", "blood_lab"),
    3027018: ("8867-4", "resting_hr_bpm", "bpm", "blood_lab"),
    3016502: ("59408-5", "spo2_pct", "%", "blood_lab"),
    # Anthropometrics
    3025315: ("29463-7", "body_mass_kg", "kg", "dexa"),
    3036277: ("8302-2", "height_cm", "cm", "dexa"),
    3038553: ("39156-5", "bmi_kg_m2", "kg/m2", "dexa"),
    3015736: ("41982-0", "body_fat_pct", "%", "dexa"),
}

# Standard OHDSI UCUM unit_concept_id -> unit string
OMOP_UNIT_CONCEPT_MAP: dict[int, str] = {
    8840: "mg/dL",
    8753: "mmol/L",
    8554: "%",
    8876: "mmHg",
    8645: "U/L",
    8751: "mg/L",
    8749: "umol/L",
    8848: "10^3/uL",
    9529: "kg",
    8582: "cm",
    9546: "m",
    8739: "lb",
    8504: "g",
    8541: "bpm",
    9579: "mmol/mol",
    8729: "mL/min/1.73m2",
    8713: "g/dL",
}

_LOINC_RE = re.compile(r"^\d{3,6}-\d$")
_OMOP_WRAPPER_KEYS = ("measurements", "measurement", "records", "rows", "data")
_OMOP_SUPPORTING_COLS = frozenset(
    {
        "measurement_date",
        "measurement_datetime",
        "person_id",
        "measurement_id",
        "unit_concept_id",
        "unit_source_value",
    }
)


def is_omop_measurement_headers(headers: Sequence[str]) -> bool:
    """Return True if CSV/dict field names match OMOP CDM v5.4 measurement columns."""
    lower = {str(h).strip().lower() for h in headers if h}
    if "measurement_concept_id" in lower and (
        "value_as_number" in lower or "measurement_source_value" in lower
    ):
        return True
    if (
        "measurement_source_value" in lower
        and "value_as_number" in lower
        and bool(lower & _OMOP_SUPPORTING_COLS)
    ):
        return True
    return False


def is_omop_measurement_csv(path: Path) -> bool:
    """Inspect the CSV header row and return True if it matches OMOP CDM v5.4 measurements."""
    try:
        with Path(path).open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.reader(handle)
            headers = next(reader, None)
            if not headers:
                return False
            return is_omop_measurement_headers(headers)
    except (OSError, UnicodeDecodeError, csv.Error):
        return False


def _is_omop_record(item: Any) -> bool:
    if not isinstance(item, Mapping):
        return False
    if item.get("resourceType") in ("Bundle", "Observation"):
        return False
    return is_omop_measurement_headers(list(item.keys()))


def is_omop_measurement_payload(payload: Any) -> bool:
    """Return True if a parsed JSON payload is an OMOP CDM v5.4 measurement export."""
    if isinstance(payload, list):
        if not payload:
            return False
        sample = payload[:5]
        if any(
            isinstance(item, Mapping) and item.get("resourceType") in ("Bundle", "Observation")
            for item in sample
        ):
            return False
        return any(_is_omop_record(item) for item in sample)

    if isinstance(payload, Mapping):
        if payload.get("resourceType") in ("Bundle", "Observation"):
            return False
        if _is_omop_record(payload):
            return True
        for key in _OMOP_WRAPPER_KEYS:
            val = payload.get(key)
            if isinstance(val, list) and val and _is_omop_record(val[0]):
                return True
    return False


def _parse_optional_int(raw: Any) -> int | None:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw
    if isinstance(raw, float):
        return int(raw) if math.isfinite(raw) else None
    text = str(raw).strip()
    if not text or text.lower() in ("null", "none", "na", "n/a", "nan"):
        return None
    try:
        return int(float(text))
    except (ValueError, OverflowError):
        return None


def _parse_optional_float(raw: Any) -> float | None:
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        val = float(raw)
        return val if math.isfinite(val) else None
    text = str(raw).strip()
    if not text or text.lower() in ("null", "none", "na", "n/a", "nan"):
        return None
    try:
        val = float(text)
    except ValueError:
        return None
    return val if math.isfinite(val) else None


def _normalize_timestamp(dt_raw: Any, date_raw: Any) -> str:
    for candidate in (dt_raw, date_raw):
        if candidate is None:
            continue
        text = str(candidate).strip()
        if not text or text.lower() in ("null", "none", "na", "n/a"):
            continue
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
            return f"{text}T00:00:00+00:00"
        iso = text.replace(" ", "T", 1) if " " in text and "T" not in text else text
        if iso.endswith(("Z", "z")):
            iso = iso[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(iso)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.isoformat()
        except ValueError:
            continue
    return datetime.now(timezone.utc).isoformat()


def _normalize_omop_unit(
    metric: str,
    val: float,
    raw_unit: str,
    canonical_unit: str,
) -> tuple[float, str, bool]:
    u = raw_unit.strip().lower().replace("µ", "u").replace("μ", "u")
    converted = False
    out_val = val
    out_unit = canonical_unit

    if metric in ("fasting_glucose_mg_dl", "cgm_mean_glucose_mg_dl") and u in ("mmol/l", "mmol"):
        out_val = val * 18.0182
        converted = True
    elif metric in ("ldl_mg_dl", "hdl_mg_dl", "total_cholesterol_mg_dl") and u in ("mmol/l", "mmol"):
        out_val = val * 38.67
        converted = True
    elif metric == "triglycerides_mg_dl" and u in ("mmol/l", "mmol"):
        out_val = val * 88.57
        converted = True
    elif metric == "creatinine_mg_dl" and u in ("umol/l", "umol"):
        out_val = val / 88.42
        converted = True
    elif metric == "hs_crp_mg_l" and u == "mg/dl":
        out_val = val * 10.0
        converted = True
    elif metric == "hba1c_pct" and u == "mmol/mol":
        out_val = (0.09148 * val) + 2.152
        converted = True
    elif metric == "height_cm" and u in ("m", "meter", "meters"):
        out_val = val * 100.0
        converted = True
    elif metric == "body_mass_kg":
        if u in ("lb", "lbs", "[lb_av]"):
            out_val = val * 0.45359237
            converted = True
        elif u == "g":
            out_val = val / 1000.0
            converted = True
    elif metric == "spo2_pct" and 0.0 < val <= 1.0 and u in ("ratio", "fraction", "1", ""):
        out_val = val * 100.0
        converted = True

    if converted and math.isfinite(out_val):
        out_val = round(out_val, 4)
    return out_val, out_unit, converted


def parse_omop_measurement_rows(
    rows: Iterable[Mapping[str, Any]],
    *,
    subject_pseudonym: str,
    source: str = "omop_cdm",
    alias_resolver: Callable[[str], tuple[str, str, str] | None] | None = None,
) -> list[NormalizedObservation]:
    """Parse an iterable of OMOP CDM v5.4 measurement row mappings into canonical observations."""
    observations: list[NormalizedObservation] = []

    for raw_row in rows:
        if not isinstance(raw_row, Mapping):
            continue
        # Normalize keys to lowercase while actively dropping all PHI identifier columns
        row = {
            str(k).strip().lower(): v
            for k, v in raw_row.items()
            if k is not None and str(k).strip().lower() not in OMOP_PHI_FIELDS
        }

        val = _parse_optional_float(row.get("value_as_number"))
        if val is None:
            continue

        concept_id = _parse_optional_int(row.get("measurement_concept_id"))
        loinc_code: str | None = None
        canonical_metric: str | None = None
        canonical_unit: str | None = None
        modality: str | None = None

        if concept_id is not None and concept_id in OMOP_CONCEPT_MAP:
            loinc_code, canonical_metric, canonical_unit, modality = OMOP_CONCEPT_MAP[concept_id]
        else:
            src_val = str(row.get("measurement_source_value") or "").strip()
            if src_val:
                resolver = alias_resolver
                if resolver is None:
                    # Lazy local import prevents circular dependency with twin/normalizer.py
                    from human_worldmodel.twin.normalizer import resolve_metric_alias

                    resolver = resolve_metric_alias
                resolved = resolver(src_val)
                if resolved is not None:
                    canonical_metric, canonical_unit, modality = resolved
                    if _LOINC_RE.match(src_val):
                        loinc_code = src_val

        if canonical_metric is None or canonical_unit is None or modality is None:
            continue

        # Resolve raw unit
        unit_src = str(row.get("unit_source_value") or "").strip()
        if unit_src and unit_src.lower() not in ("null", "none"):
            raw_unit = unit_src
        else:
            unit_cid = _parse_optional_int(row.get("unit_concept_id"))
            raw_unit = OMOP_UNIT_CONCEPT_MAP.get(unit_cid, "") if unit_cid is not None else ""

        norm_val, norm_unit, unit_converted = _normalize_omop_unit(
            canonical_metric, val, raw_unit, canonical_unit
        )
        if not math.isfinite(norm_val):
            continue

        observed_at = _normalize_timestamp(
            row.get("measurement_datetime"), row.get("measurement_date")
        )

        metadata: dict[str, Any] = {
            "adapter": "omop_cdm_v54",
            "subject_pseudonym": subject_pseudonym,
            "unit_converted": unit_converted,
        }
        if concept_id is not None and concept_id > 0:
            metadata["omop_concept_id"] = concept_id

        ref_low = _parse_optional_float(row.get("range_low"))
        ref_high = _parse_optional_float(row.get("range_high"))
        if ref_low is not None:
            metadata["reference_low"] = ref_low
        if ref_high is not None:
            metadata["reference_high"] = ref_high

        observations.append(
            NormalizedObservation(
                metric=canonical_metric,
                value=float(norm_val),
                unit=norm_unit,
                modality=modality,
                observed_at=observed_at,
                source=source,
                loinc_code=loinc_code,
                metadata=metadata,
            )
        )

    observations.sort(key=lambda obs: obs.observed_at)
    return observations


def parse_omop_measurement_csv(
    path: Path,
    *,
    subject_pseudonym: str,
    source: str | None = None,
    alias_resolver: Callable[[str], tuple[str, str, str] | None] | None = None,
) -> list[NormalizedObservation]:
    """Read an OMOP CDM v5.4 measurement CSV file into canonical observations."""
    csv_path = Path(path)
    src_name = source if source is not None else csv_path.name
    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        return parse_omop_measurement_rows(
            reader,
            subject_pseudonym=subject_pseudonym,
            source=src_name,
            alias_resolver=alias_resolver,
        )


def parse_omop_measurement_json(
    payload: Any,
    *,
    subject_pseudonym: str,
    source: str = "omop_cdm",
    alias_resolver: Callable[[str], tuple[str, str, str] | None] | None = None,
) -> list[NormalizedObservation]:
    """Parse an OMOP CDM v5.4 JSON export (list, wrapper dict, or single record)."""
    rows: list[Mapping[str, Any]] = []
    if isinstance(payload, list):
        rows = [item for item in payload if isinstance(item, Mapping)]
    elif isinstance(payload, Mapping):
        if _is_omop_record(payload):
            rows = [payload]
        else:
            for key in _OMOP_WRAPPER_KEYS:
                val = payload.get(key)
                if isinstance(val, list):
                    rows = [item for item in val if isinstance(item, Mapping)]
                    break
    return parse_omop_measurement_rows(
        rows,
        subject_pseudonym=subject_pseudonym,
        source=source,
        alias_resolver=alias_resolver,
    )


def load_omop_measurements(
    source_input: Path | Mapping[str, Any] | Sequence[Mapping[str, Any]],
    *,
    subject_pseudonym: str,
    source: str = "omop_cdm",
    alias_resolver: Callable[[str], tuple[str, str, str] | None] | None = None,
) -> list[NormalizedObservation]:
    """Unified entry point accepting a CSV/JSON file path or pre-parsed JSON payload."""
    if isinstance(source_input, Path):
        if source_input.suffix.lower() == ".json":
            import json

            payload = json.loads(source_input.read_text(encoding="utf-8"))
            return parse_omop_measurement_json(
                payload,
                subject_pseudonym=subject_pseudonym,
                source=source_input.name,
                alias_resolver=alias_resolver,
            )
        return parse_omop_measurement_csv(
            source_input,
            subject_pseudonym=subject_pseudonym,
            source=source_input.name,
            alias_resolver=alias_resolver,
        )
    return parse_omop_measurement_json(
        source_input,
        subject_pseudonym=subject_pseudonym,
        source=source,
        alias_resolver=alias_resolver,
    )
