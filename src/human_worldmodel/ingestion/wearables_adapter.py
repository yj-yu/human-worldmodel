"""Consumer wearables daily summary adapter (Apple Health, Garmin, Oura CSV & JSON).

Normalizes vendor fields to canonical BioPlugin metrics:
- `hrv_rmssd_ms` (ms, LOINC 80404-7)
- `resting_hr_bpm` (bpm, LOINC 40443-4)
- `sleep_efficiency` (ratio strictly in [0.0, 1.0])
- `vo2max_ml_kg_min` (mL/kg/min)
- `daily_steps` (steps, LOINC 55423-8)
- `spo2_pct` (%, LOINC 59408-5, strictly in [0.0, 100.0])
"""

from __future__ import annotations

import csv
from datetime import datetime, timezone
import math
from pathlib import Path
import re
from typing import Any, Mapping, Sequence

from human_worldmodel.ingestion.omop_adapter import (
    is_omop_measurement_headers,
    is_omop_measurement_payload,
)
from human_worldmodel.plugins.base import NormalizedObservation

_METRIC_SPECS: dict[str, tuple[str, str | None]] = {
    "hrv_rmssd_ms": ("ms", "80404-7"),
    "resting_hr_bpm": ("bpm", "40443-4"),
    "sleep_efficiency": ("ratio", None),
    "vo2max_ml_kg_min": ("mL/kg/min", None),
    "daily_steps": ("steps", "55423-8"),
    "spo2_pct": ("%", "59408-5"),
}

_DATE_KEYS: frozenset[str] = frozenset(
    {
        "date",
        "day",
        "calendar_date",
        "summary_date",
        "observed_at",
        "timestamp",
        "start_date",
        "bedtime_end",
    }
)

_HRV_KEYS: tuple[str, ...] = (
    "hrv_rmssd_ms",
    "hrv_rmssd",
    "rmssd",
    "overnight_hrv_ms",
    "hrv_ms",
    "average_hrv",
    "hrv_last_night_avg",
    "last_night_avg",
    "hrv",
    "heart_rate_variability",
    "hrv_sdnn_ms",
    "heart_rate_variability_sdnn",
    "hkquantitytypeidentifierheartratevariabilitysdnn",
)
_SDNN_KEYS: frozenset[str] = frozenset(
    {
        "hrv_sdnn_ms",
        "heart_rate_variability_sdnn",
        "hkquantitytypeidentifierheartratevariabilitysdnn",
    }
)

_RHR_KEYS: tuple[str, ...] = (
    "resting_hr_bpm",
    "resting_heart_rate_bpm",
    "resting_heart_rate",
    "resting_hr",
    "rhr",
    "lowest_heart_rate",
    "hkquantitytypeidentifierrestingheartrate",
)

_SLEEP_EFF_KEYS: tuple[str, ...] = (
    "sleep_efficiency",
    "sleep_efficiency_pct",
    "sleep_eff",
    "efficiency",
)

_VO2MAX_KEYS: tuple[str, ...] = (
    "vo2max_ml_kg_min",
    "vo2_max_ml_kg_min",
    "vo2_max_precise_value",
    "vo2max",
    "vo2_max",
    "hkquantitytypeidentifiervo2max",
)

_STEPS_KEYS: tuple[str, ...] = (
    "daily_steps",
    "total_steps",
    "step_count",
    "steps",
    "hkquantitytypeidentifierstepcount",
)

_SPO2_KEYS: tuple[str, ...] = (
    "spo2_pct",
    "spo2_percentage",
    "spo2_average",
    "average_spo2",
    "avg_spo2",
    "blood_oxygen_saturation",
    "oxygen_saturation",
    "blood_oxygen",
    "spo2",
    "hkquantitytypeidentifieroxygensaturation",
)

_ALL_WEARABLE_KEYS: frozenset[str] = frozenset(
    _HRV_KEYS + _RHR_KEYS + _SLEEP_EFF_KEYS + _VO2MAX_KEYS + _STEPS_KEYS + _SPO2_KEYS
)

_UNMISTAKABLE_JSON_KEYS: frozenset[str] = frozenset(
    {
        "average_hrv",
        "lowest_heart_rate",
        "calendar_date",
        "total_steps",
        "step_count",
        "daily_steps",
        "sleep_efficiency",
        "sleep_efficiency_pct",
        "resting_heart_rate",
        "resting_hr_bpm",
        "spo2_percentage",
        "spo2_average",
        "average_spo2",
        "hrv_rmssd",
        "hrv_rmssd_ms",
        "vo2_max",
        "vo2max",
        "vo2max_ml_kg_min",
        "asleep_minutes",
        "in_bed_minutes",
        "sleep_time_seconds",
    }
)

_LONG_LAB_METRIC_COLS = frozenset({"metric", "name", "test", "항목", "검사항목"})
_LONG_LAB_VALUE_COLS = frozenset({"value", "result", "값", "결과"})
_CGM_MARKER_COLS = frozenset(
    {
        "glucose value (mg/dl)",
        "glucose value (mmol/l)",
        "historic glucose mg/dl",
        "historic glucose mmol/l",
        "scan glucose mg/dl",
        "scan glucose mmol/l",
        "glucose_mg_dl",
        "glucose_mmol_l",
        "sgv",
    }
)
_WEARABLE_VENDORS = frozenset(
    {"apple_health", "apple", "garmin", "oura", "whoop", "fitbit", "wearable"}
)
_JSON_LIST_KEYS = (
    "data",
    "days",
    "summaries",
    "records",
    "sleep",
    "activity",
    "readiness",
    "daily_spo2",
)


def _norm_key(key: str) -> str:
    """Normalize camelCase, spaces, and hyphens to lowercase snake_case."""
    s = str(key).strip()
    if s.lower().startswith("hkquantitytypeidentifier"):
        return s.lower()
    # Handle vo2Max -> vo2_max, restingHeartRate -> resting_heart_rate
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s)
    s = re.sub(r"[\s\-]+", "_", s.lower())
    return s


def normalize_sleep_efficiency(raw_value: float) -> float:
    """Normalize sleep efficiency strictly into [0.0, 1.0] (converting percentages > 1.0)."""
    val = float(raw_value)
    if not math.isfinite(val):
        raise ValueError(f"Non-finite sleep efficiency: {raw_value}")
    if val > 1.0:
        val = val / 100.0
    return round(max(0.0, min(1.0, val)), 4)


def normalize_spo2_pct(raw_value: float) -> float:
    """Normalize SpO2 into [0.0, 100.0] (converting fractional ratios in (0, 1] to percent)."""
    val = float(raw_value)
    if not math.isfinite(val):
        raise ValueError(f"Non-finite SpO2 value: {raw_value}")
    if 0.0 < val <= 1.0:
        val = val * 100.0
    return round(max(0.0, min(100.0, val)), 2)


def _parse_float(raw: Any) -> float | None:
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


def _normalize_wearable_ts(raw: Any) -> str:
    if raw is None:
        return datetime.now(timezone.utc).isoformat()
    text = str(raw).strip()
    if not text:
        return datetime.now(timezone.utc).isoformat()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return f"{text}T00:00:00+00:00"
    iso = text.replace(" ", "T", 1) if " " in text and "T" not in text else text
    if iso.endswith(("Z", "z")):
        iso = iso[:-1] + "+00:00"
    # Handle Apple Health format "2026-12-01 07:00:00 +0900"
    m = re.match(r"^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})\s*([+-]\d{2})(\d{2})$", iso)
    if m:
        iso = f"{m.group(1)}T{m.group(2)}{m.group(3)}:{m.group(4)}"
    try:
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except ValueError:
        return text


def _detect_vendor(keys: set[str], explicit_vendor: str | None = None) -> str:
    if explicit_vendor:
        v = explicit_vendor.strip().lower()
        if "apple" in v:
            return "apple_health"
        if "garmin" in v:
            return "garmin"
        if "oura" in v:
            return "oura"
    if any(k.startswith("hkquantitytypeidentifier") for k in keys) or (
        "asleep_minutes" in keys and "in_bed_minutes" in keys
    ) or "heart_rate_variability_sdnn" in keys:
        return "apple_health"
    if "calendar_date" in keys or "sleep_time_seconds" in keys or "vo2_max_precise_value" in keys:
        return "garmin"
    if "average_hrv" in keys or "lowest_heart_rate" in keys or "spo2_percentage" in keys or "bedtime_end" in keys:
        return "oura"
    return "generic"


def is_wearables_csv_headers(headers: Sequence[str]) -> bool:
    """Collision-safe check for Apple Health, Garmin, Oura, or generic wearable daily summary CSVs."""
    if not headers:
        return False
    if is_omop_measurement_headers(headers):
        return False
    raw_lower = {str(h).strip().lower() for h in headers if h}
    if (raw_lower & _LONG_LAB_METRIC_COLS) and (raw_lower & _LONG_LAB_VALUE_COLS):
        return False
    if raw_lower & _CGM_MARKER_COLS or any(
        ("historic glucose" in h or "scan glucose" in h) for h in raw_lower
    ):
        return False

    normed = {_norm_key(str(h)) for h in headers if h}
    matched_metrics = normed & _ALL_WEARABLE_KEYS
    if len(matched_metrics) >= 2:
        return True
    if len(matched_metrics) == 1 and bool(normed & _DATE_KEYS):
        if matched_metrics == {"efficiency"}:
            return False
        return True
    if ("asleep_minutes" in normed and "in_bed_minutes" in normed) or (
        "sleep_time_seconds" in normed and "awake_sleep_seconds" in normed
    ):
        return True
    return False


def is_wearables_csv(path: Path) -> bool:
    """Return True if the CSV file header matches a consumer wearables daily summary export."""
    try:
        with Path(path).open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.reader(handle)
            headers = next(reader, None)
            if not headers:
                return False
            return is_wearables_csv_headers(headers)
    except (OSError, UnicodeDecodeError, csv.Error):
        return False


def _dict_has_wearable_keys(obj: Any, *, strict_single: bool = False) -> bool:
    if not isinstance(obj, Mapping):
        return False
    normed = {_norm_key(str(k)) for k in obj.keys()}
    if any(k.startswith("hkquantitytypeidentifier") for k in normed):
        return True
    if strict_single:
        return bool(normed & _UNMISTAKABLE_JSON_KEYS)
    matched = normed & _ALL_WEARABLE_KEYS
    if matched and matched != {"efficiency"}:
        return True
    return ("asleep_minutes" in normed and "in_bed_minutes" in normed) or (
        "sleep_time_seconds" in normed and "awake_sleep_seconds" in normed
    )


def _has_non_wearable_clinical_keys(obj: Mapping[str, Any]) -> bool:
    """Return True if a single flat object contains non-wearable clinical/lab/imaging biomarker keys."""
    from human_worldmodel.twin.normalizer import resolve_metric_alias

    wearable_and_meta = _ALL_WEARABLE_KEYS | _DATE_KEYS | {
        "asleep_minutes",
        "in_bed_minutes",
        "sleep_time_seconds",
        "awake_sleep_seconds",
        "vendor",
        "source",
        "modality",
        "device",
        "unit",
        "units",
        "notes",
        "id",
    }
    for raw_key, raw_val in obj.items():
        if raw_key is None:
            continue
        nk = _norm_key(str(raw_key))
        if nk in wearable_and_meta or nk.startswith("hkquantitytypeidentifier"):
            continue
        if not isinstance(raw_val, (int, float)) or isinstance(raw_val, bool):
            continue
        resolved = resolve_metric_alias(str(raw_key))
        if resolved is not None:
            _canonical, _unit, mod = resolved
            if mod != "wearable":
                return True
    return False


def is_wearables_json_payload(payload: Any) -> bool:
    """Collision-safe check for Apple Health, Garmin, Oura, or structured wearable JSON payloads."""
    if isinstance(payload, Mapping) and payload.get("resourceType") in ("Bundle", "Observation"):
        return False
    if is_omop_measurement_payload(payload):
        return False

    if isinstance(payload, Mapping):
        explicit_mod = payload.get("modality")
        if explicit_mod is not None and str(explicit_mod).strip():
            if str(explicit_mod).strip().lower() != "wearable":
                return False
            return True

        for tag_key in ("vendor", "source"):
            tag_val = payload.get(tag_key)
            if isinstance(tag_val, str) and tag_val.strip().lower() in _WEARABLE_VENDORS:
                return True

        # Apple Health Auto Export nested shape: {"data": {"metrics": [...]}}
        data_obj = payload.get("data")
        if isinstance(data_obj, Mapping) and isinstance(data_obj.get("metrics"), list):
            return True

        # Wrapper lists (Oura multi-section, Garmin days/summaries, generic data/records)
        for list_key in _JSON_LIST_KEYS:
            val = payload.get(list_key)
            if isinstance(val, list) and val and _dict_has_wearable_keys(val[0]):
                return True

        # Single daily summary object: do not hijack mixed flat clinical checkup dicts
        if _dict_has_wearable_keys(payload, strict_single=True):
            if _has_non_wearable_clinical_keys(payload):
                return False
            return True
        return False

    if isinstance(payload, list):
        if not payload:
            return False
        return _dict_has_wearable_keys(payload[0])

    return False


def _extract_row_observations(
    raw_row: Mapping[str, Any],
    *,
    source: str,
    explicit_vendor: str | None = None,
    fallback_ts: str | None = None,
) -> list[NormalizedObservation]:
    norm_row: dict[str, Any] = {_norm_key(str(k)): v for k, v in raw_row.items() if k is not None}
    keys = set(norm_row.keys())
    vendor = _detect_vendor(keys, explicit_vendor=explicit_vendor)

    raw_ts = None
    for dk in (
        "observed_at",
        "timestamp",
        "calendar_date",
        "summary_date",
        "date",
        "day",
        "start_date",
        "bedtime_end",
    ):
        if dk in norm_row and norm_row[dk] not in (None, ""):
            raw_ts = norm_row[dk]
            break
    observed_at = _normalize_wearable_ts(raw_ts if raw_ts is not None else fallback_ts)

    out: list[NormalizedObservation] = []

    def _emit(
        metric: str,
        value: float,
        *,
        measurement_std: float | None = None,
        extra_meta: dict[str, Any] | None = None,
    ) -> None:
        unit, loinc = _METRIC_SPECS[metric]
        meta: dict[str, Any] = {"adapter": "wearables_daily", "vendor": vendor}
        if extra_meta:
            meta.update(extra_meta)
        out.append(
            NormalizedObservation(
                metric=metric,
                value=float(value),
                unit=unit,
                modality="wearable",
                observed_at=observed_at,
                source=source,
                loinc_code=loinc,
                measurement_std=measurement_std,
                metadata=meta,
            )
        )

    # 1. HRV
    for k in _HRV_KEYS:
        if k in norm_row:
            val = _parse_float(norm_row[k])
            if val is not None and val > 0.0:
                if k in _SDNN_KEYS:
                    _emit("hrv_rmssd_ms", round(val, 2), measurement_std=6.0, extra_meta={"raw_hrv_metric": "sdnn"})
                else:
                    _emit("hrv_rmssd_ms", round(val, 2))
                break

    # 2. Resting HR
    for k in _RHR_KEYS:
        if k in norm_row:
            val = _parse_float(norm_row[k])
            if val is not None and val > 0.0:
                _emit("resting_hr_bpm", round(val, 2))
                break

    # 3. Sleep efficiency (explicit or ratio fallback)
    sleep_emitted = False
    for k in _SLEEP_EFF_KEYS:
        if k in norm_row:
            val = _parse_float(norm_row[k])
            if val is not None:
                _emit("sleep_efficiency", normalize_sleep_efficiency(val))
                sleep_emitted = True
                break
    if not sleep_emitted:
        asleep_min = _parse_float(norm_row.get("asleep_minutes"))
        in_bed_min = _parse_float(norm_row.get("in_bed_minutes"))
        if asleep_min is not None and in_bed_min is not None and in_bed_min > 0.0:
            ratio = round(max(0.0, min(1.0, asleep_min / in_bed_min)), 4)
            _emit("sleep_efficiency", ratio)
            sleep_emitted = True
    if not sleep_emitted:
        sleep_sec = _parse_float(norm_row.get("sleep_time_seconds"))
        awake_sec = _parse_float(norm_row.get("awake_sleep_seconds"))
        if sleep_sec is not None and awake_sec is not None and (sleep_sec + awake_sec) > 0.0:
            ratio = round(max(0.0, min(1.0, sleep_sec / (sleep_sec + awake_sec))), 4)
            _emit("sleep_efficiency", ratio)

    # 4. VO2max
    for k in _VO2MAX_KEYS:
        if k in norm_row:
            val = _parse_float(norm_row[k])
            if val is not None and val > 0.0:
                _emit("vo2max_ml_kg_min", round(val, 2))
                break

    # 5. Daily steps
    for k in _STEPS_KEYS:
        if k in norm_row:
            val = _parse_float(norm_row[k])
            if val is not None and val >= 0.0:
                _emit("daily_steps", round(val, 2))
                break

    # 6. SpO2 (including nested Oura v2 {"average": 98.2})
    for k in _SPO2_KEYS:
        if k in norm_row:
            raw_v = norm_row[k]
            if isinstance(raw_v, Mapping):
                raw_v = raw_v.get("average") or raw_v.get("avg") or raw_v.get("value")
            val = _parse_float(raw_v)
            if val is not None and val > 0.0:
                _emit("spo2_pct", normalize_spo2_pct(val))
                break

    return out


def _aggregate_observations(observations: list[NormalizedObservation]) -> list[NormalizedObservation]:
    if not observations:
        return []
    ordered = sorted(observations, key=lambda o: o.observed_at)
    grouped: dict[str, list[NormalizedObservation]] = {}
    for obs in ordered:
        grouped.setdefault(obs.metric, []).append(obs)

    aggregated: list[NormalizedObservation] = []
    for metric, items in grouped.items():
        vals = [o.value for o in items]
        mean_v = round(sum(vals) / len(vals), 4)
        if metric == "sleep_efficiency":
            mean_v = round(max(0.0, min(1.0, mean_v)), 4)
        elif metric == "spo2_pct":
            mean_v = normalize_spo2_pct(mean_v)
        latest = items[-1]
        meta = dict(latest.metadata)
        meta.update(
            {
                "aggregated": True,
                "n_days": len(vals),
                "window_start": items[0].observed_at,
                "window_end": latest.observed_at,
            }
        )
        aggregated.append(
            NormalizedObservation(
                metric=metric,
                value=mean_v,
                unit=latest.unit,
                modality="wearable",
                observed_at=latest.observed_at,
                source=latest.source,
                loinc_code=latest.loinc_code,
                measurement_std=latest.measurement_std,
                metadata=meta,
            )
        )
    return aggregated


def load_wearables_csv(
    path: Path,
    *,
    source: str | None = None,
    aggregate_summary: bool = False,
) -> list[NormalizedObservation]:
    """Parse an Apple Health, Garmin, Oura, or generic wearable daily summary CSV."""
    csv_path = Path(path)
    src_name = source if source is not None else csv_path.name
    observations: list[NormalizedObservation] = []

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            observations.extend(_extract_row_observations(row, source=src_name))

    observations.sort(key=lambda o: (o.observed_at, o.metric))
    return _aggregate_observations(observations) if aggregate_summary else observations


def _parse_apple_health_auto_export(
    metrics_list: list[Any],
    *,
    source: str,
) -> list[NormalizedObservation]:
    """Parse Apple Health Auto Export JSON: `{"data": {"metrics": [{"name": ..., "data": [{"date": ..., "qty": ...}]}]}}`."""
    observations: list[NormalizedObservation] = []
    for metric_entry in metrics_list:
        if not isinstance(metric_entry, Mapping):
            continue
        raw_name = str(metric_entry.get("name") or "")
        norm_name = _norm_key(raw_name)
        samples = metric_entry.get("data")
        if not isinstance(samples, list):
            continue
        for sample in samples:
            if not isinstance(sample, Mapping):
                continue
            val = sample.get("qty") if "qty" in sample else sample.get("value")
            if val is None:
                val = sample.get("Avg") or sample.get("avg")
            if val is None:
                continue
            row = {
                "date": sample.get("date") or sample.get("startDate") or sample.get("timestamp"),
                norm_name: val,
            }
            observations.extend(
                _extract_row_observations(row, source=source, explicit_vendor="apple_health")
            )
    return observations


def load_wearables_json(
    payload: Any,
    *,
    source: str = "wearable",
    aggregate_summary: bool = False,
) -> list[NormalizedObservation]:
    """Parse Apple Health, Garmin, Oura, or structured wearable JSON into canonical observations."""
    observations: list[NormalizedObservation] = []

    if isinstance(payload, list):
        for item in payload:
            if isinstance(item, Mapping):
                observations.extend(_extract_row_observations(item, source=source))

    elif isinstance(payload, Mapping):
        explicit_vendor = payload.get("vendor") if isinstance(payload.get("vendor"), str) else None
        fallback_ts = (
            str(payload.get("observed_at"))
            if payload.get("observed_at") is not None
            else None
        )

        # Shape 1: Apple Health Auto Export nested JSON
        data_obj = payload.get("data")
        if isinstance(data_obj, Mapping) and isinstance(data_obj.get("metrics"), list):
            observations.extend(
                _parse_apple_health_auto_export(data_obj["metrics"], source=source)
            )
        # Shape 2: Structured wearable JSON with nested `metrics` dict
        elif isinstance(payload.get("metrics"), Mapping):
            merged = dict(payload["metrics"])
            if fallback_ts is not None and "observed_at" not in merged:
                merged["observed_at"] = fallback_ts
            observations.extend(
                _extract_row_observations(
                    merged,
                    source=source,
                    explicit_vendor=explicit_vendor,
                    fallback_ts=fallback_ts,
                )
            )
        else:
            # Shape 3: Multi-section Oura / Garmin / generic list wrappers
            found_list = False
            for section_key in _JSON_LIST_KEYS:
                section_val = payload.get(section_key)
                if isinstance(section_val, list):
                    found_list = True
                    sec_vendor = explicit_vendor or (
                        "oura" if section_key in ("sleep", "activity", "daily_spo2", "readiness") else None
                    )
                    for item in section_val:
                        if isinstance(item, Mapping):
                            observations.extend(
                                _extract_row_observations(
                                    item,
                                    source=source,
                                    explicit_vendor=sec_vendor,
                                    fallback_ts=fallback_ts,
                                )
                            )
            # Shape 4: Single daily summary dict
            if not found_list:
                observations.extend(
                    _extract_row_observations(
                        payload,
                        source=source,
                        explicit_vendor=explicit_vendor,
                        fallback_ts=fallback_ts,
                    )
                )

    observations.sort(key=lambda o: (o.observed_at, o.metric))
    return _aggregate_observations(observations) if aggregate_summary else observations
