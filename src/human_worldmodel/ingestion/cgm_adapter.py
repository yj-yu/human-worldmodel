"""CGM time-series adapter (Dexcom Clarity, FreeStyle Libre, generic CGM CSV -> summary metrics).

Extracts clinical glycemic control metrics (mean glucose, ATTD TIR 70-180%, CV%,
postprandial peak excursion, and Bergenstal GMI) while discarding any vendor metadata
preamble or patient/device identifiers (Zero-PHI).
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import datetime, timezone
import math
from pathlib import Path
from typing import Sequence

from human_worldmodel.plugins.base import NormalizedObservation

MMOL_L_TO_MG_DL: float = 18.0182
DEXCOM_LOW_MG_DL: float = 40.0
DEXCOM_HIGH_MG_DL: float = 400.0

_UNAMBIGUOUS_GENERIC_CGM_COLS: frozenset[str] = frozenset(
    {
        "glucose_mg_dl",
        "glucose_mmol_l",
        "cgm_glucose_mg_dl",
        "cgm_glucose_mmol_l",
        "cgm_glucose",
        "sgv",
        "sensor_glucose",
        "sensor_glucose_mg_dl",
        "sensor_glucose_mmol_l",
        "glucose (mg/dl)",
        "glucose (mmol/l)",
        "bg_mg_dl",
        "bg_mmol_l",
        "glucose_value",
    }
)

_TIMESTAMP_COLS: frozenset[str] = frozenset(
    {"timestamp", "datetime", "time", "date_time", "observed_at", "date"}
)

_NON_CGM_MULTI_COLS: frozenset[str] = frozenset(
    {
        "hrv",
        "hrv_rmssd_ms",
        "rhr",
        "resting_hr_bpm",
        "resting_heart_rate",
        "sbp",
        "systolic_bp_mmhg",
        "dbp",
        "sleep_efficiency",
        "steps",
        "daily_steps",
        "vo2max",
        "ldl",
        "alt",
        "ast",
        "egfr",
        "metric",
        "value",
        "값",
        "검사항목",
        "measurement_concept_id",
    }
)

_TS_FORMATS: tuple[str, ...] = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%m-%d-%Y %H:%M:%S",
    "%m-%d-%Y %H:%M",
    "%d-%m-%Y %H:%M:%S",
    "%d-%m-%Y %H:%M",
    "%m/%d/%Y %H:%M:%S",
    "%m/%d/%Y %H:%M",
    "%Y/%m/%d %H:%M:%S",
    "%Y/%m/%d %H:%M",
)


@dataclass(frozen=True)
class CGMReading:
    """Single parsed interstitial glucose sample normalized to mg/dL."""

    observed_at: str
    glucose_mg_dl: float
    was_clamped: str | None = None  # "low" | "high" | None


@dataclass(frozen=True)
class CGMSummary:
    """Aggregated ATTD-aligned CGM glycemic summary."""

    vendor: str  # "dexcom" | "libre" | "generic"
    n_samples: int
    mean_glucose_mg_dl: float
    tir_70_180_pct: float
    tbr_below_70_pct: float
    tbr_below_54_pct: float
    tar_above_180_pct: float
    tar_above_250_pct: float
    cv_pct: float
    std_glucose_mg_dl: float
    postprandial_peak_glucose_mg_dl: float
    gmi_pct: float
    min_glucose_mg_dl: float
    max_glucose_mg_dl: float
    window_start: str
    window_end: str
    converted_from_mmol_l: bool
    clamped_high_count: int
    clamped_low_count: int


def _normalize_cgm_timestamp(raw: str) -> str:
    text = raw.strip()
    if not text:
        return datetime.now(timezone.utc).isoformat()
    iso = text[:-1] + "+00:00" if text.endswith(("Z", "z")) else text
    try:
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.isoformat()
    except ValueError:
        pass
    for fmt in _TS_FORMATS:
        try:
            dt = datetime.strptime(text, fmt).replace(tzinfo=timezone.utc)
            return dt.isoformat()
        except ValueError:
            continue
    return text


def _detect_cgm_header(rows: list[list[str]]) -> tuple[str, int, list[str]] | None:
    """Scan up to the first 10 non-empty CSV rows to identify Dexcom, Libre, or generic CGM headers."""
    non_empty_seen = 0
    for idx, row in enumerate(rows):
        if not any(cell.strip() for cell in row):
            continue
        non_empty_seen += 1
        if non_empty_seen > 10:
            break

        headers = [cell.strip() for cell in row]
        lower = [h.lower() for h in headers]
        lower_set = set(lower)

        # Skip OMOP tables immediately
        if "measurement_concept_id" in lower_set:
            return None

        # 1. Dexcom Clarity
        has_dexcom_gluc = any(
            h in ("glucose value (mg/dl)", "glucose value (mmol/l)") for h in lower
        ) or ("event type" in lower_set and any(h.startswith("glucose value") for h in lower))
        if has_dexcom_gluc:
            return ("dexcom", idx, headers)

        # 2. FreeStyle Libre / LibreView
        has_libre_gluc = any(
            ("historic glucose" in h or "scan glucose" in h) for h in lower
        ) or ("device timestamp" in lower_set and "record type" in lower_set)
        if has_libre_gluc:
            return ("libre", idx, headers)

        # 3. Generic CGM CSV (collision-safe)
        if lower_set & _UNAMBIGUOUS_GENERIC_CGM_COLS:
            return ("generic", idx, headers)
        if (
            "glucose" in lower_set
            and bool(lower_set & _TIMESTAMP_COLS)
            and not bool(lower_set & _NON_CGM_MULTI_COLS)
        ):
            return ("generic", idx, headers)

    return None


def is_cgm_csv(path: Path) -> bool:
    """Return True if the CSV file matches Dexcom Clarity, FreeStyle Libre, or generic CGM layout."""
    try:
        preview: list[list[str]] = []
        with Path(path).open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.reader(handle)
            for _ in range(15):
                row = next(reader, None)
                if row is None:
                    break
                preview.append(row)
        return _detect_cgm_header(preview) is not None
    except (OSError, UnicodeDecodeError, csv.Error):
        return False


def _parse_glucose_token(raw: str, *, is_mmol: bool) -> tuple[float | None, str | None]:
    text = raw.strip()
    if not text:
        return (None, None)
    low = text.lower()
    if low in ("high", "hi", ">400", ">22.2") or low.startswith(">400") or low.startswith(">22.2"):
        return (DEXCOM_HIGH_MG_DL, "high")
    if low in ("low", "lo", "<40", "<2.2") or low.startswith("<40") or low.startswith("<2.2"):
        return (DEXCOM_LOW_MG_DL, "low")
    try:
        val = float(text)
    except ValueError:
        return (None, None)
    if not math.isfinite(val) or val <= 0.0:
        return (None, None)
    if is_mmol:
        val = val * MMOL_L_TO_MG_DL
        if not math.isfinite(val):
            return (None, None)
    return (val, None)


def summarize_cgm_readings(
    readings: Sequence[CGMReading],
    *,
    vendor: str = "generic",
    converted_from_mmol_l: bool = False,
) -> CGMSummary | None:
    """Compute ATTD-aligned CGM summary statistics from parsed glucose readings."""
    if not readings:
        return None

    ordered = sorted(
        (
            r
            for r in readings
            if not isinstance(r.glucose_mg_dl, bool)
            and math.isfinite(float(r.glucose_mg_dl))
        ),
        key=lambda r: r.observed_at,
    )
    if not ordered:
        return None
    values = [float(r.glucose_mg_dl) for r in ordered]
    n = len(values)

    mean_g = sum(values) / n
    if not math.isfinite(mean_g):
        mean_g = sum(v / n for v in values)
    tir_pct = (sum(1 for v in values if 70.0 <= v <= 180.0) / n) * 100.0
    tbr_70 = (sum(1 for v in values if v < 70.0) / n) * 100.0
    tbr_54 = (sum(1 for v in values if v < 54.0) / n) * 100.0
    tar_180 = (sum(1 for v in values if v > 180.0) / n) * 100.0
    tar_250 = (sum(1 for v in values if v > 250.0) / n) * 100.0

    if n < 2 or mean_g <= 0.0 or not math.isfinite(mean_g):
        std_g = 0.0
        cv_pct = 0.0
    else:
        diffs = [v - mean_g for v in values]
        max_abs = max((abs(d) for d in diffs), default=0.0)
        if max_abs == 0.0 or not math.isfinite(max_abs):
            std_g = 0.0
            cv_pct = 0.0
        else:
            scaled_var = sum((d / max_abs) ** 2 for d in diffs) / (n - 1)
            std_g = max_abs * math.sqrt(max(0.0, scaled_var))
            cv_pct = (std_g / mean_g) * 100.0 if math.isfinite(std_g) else 0.0

    sorted_vals = sorted(values)
    p25 = sorted_vals[int(0.25 * (n - 1))]
    threshold = max(p25 + 20.0, mean_g + 10.0)
    if n >= 3:
        peaks = [
            values[i]
            for i in range(1, n - 1)
            if values[i] >= values[i - 1]
            and values[i] >= values[i + 1]
            and (values[i] > values[i - 1] or values[i] > values[i + 1])
            and values[i] >= threshold
        ]
    else:
        peaks = []
    if peaks:
        postprandial_peak = sum(peaks) / len(peaks)
        if not math.isfinite(postprandial_peak):
            postprandial_peak = sum(p / len(peaks) for p in peaks)
    else:
        postprandial_peak = max(values)

    # Bergenstal et al. 2018 Glucose Management Indicator
    gmi_pct = 3.31 + 0.02392 * mean_g

    clamped_high = sum(1 for r in ordered if r.was_clamped == "high")
    clamped_low = sum(1 for r in ordered if r.was_clamped == "low")

    return CGMSummary(
        vendor=vendor,
        n_samples=n,
        mean_glucose_mg_dl=mean_g,
        tir_70_180_pct=tir_pct,
        tbr_below_70_pct=tbr_70,
        tbr_below_54_pct=tbr_54,
        tar_above_180_pct=tar_180,
        tar_above_250_pct=tar_250,
        cv_pct=cv_pct,
        std_glucose_mg_dl=std_g,
        postprandial_peak_glucose_mg_dl=postprandial_peak,
        gmi_pct=gmi_pct,
        min_glucose_mg_dl=min(values),
        max_glucose_mg_dl=max(values),
        window_start=ordered[0].observed_at,
        window_end=ordered[-1].observed_at,
        converted_from_mmol_l=converted_from_mmol_l,
        clamped_high_count=clamped_high,
        clamped_low_count=clamped_low,
    )


def load_cgm_csv(
    path: Path,
    *,
    source: str | None = None,
    unit: str | None = None,
) -> list[NormalizedObservation]:
    """Parse a Dexcom, FreeStyle Libre, or generic CGM CSV into 5 canonical observations."""
    csv_path = Path(path)
    src_name = source if source is not None else csv_path.name

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        all_rows = list(csv.reader(handle))

    if not all_rows:
        return []

    detected = _detect_cgm_header(all_rows[:15])
    if detected is None:
        return []

    vendor, header_idx, headers = detected
    lower_headers = [h.lower() for h in headers]
    data_rows = all_rows[header_idx + 1 :]

    explicit_mmol = bool(unit and "mmol" in unit.lower())
    converted_from_mmol = explicit_mmol
    readings: list[CGMReading] = []

    if vendor == "dexcom":
        ts_idx = next((i for i, h in enumerate(lower_headers) if h.startswith("timestamp")), None)
        ev_idx = next((i for i, h in enumerate(lower_headers) if h == "event type"), None)
        gluc_idx = next(
            (i for i, h in enumerate(lower_headers) if h.startswith("glucose value")),
            None,
        )
        if gluc_idx is None:
            return []
        header_mmol = "mmol" in lower_headers[gluc_idx]
        is_mmol = explicit_mmol or header_mmol
        converted_from_mmol = is_mmol

        for row in data_rows:
            if not row or gluc_idx >= len(row):
                continue
            if ev_idx is not None:
                if ev_idx >= len(row) or row[ev_idx].strip().upper() != "EGV":
                    continue
            val, clamped = _parse_glucose_token(row[gluc_idx], is_mmol=is_mmol)
            if val is None:
                continue
            ts_raw = row[ts_idx] if (ts_idx is not None and ts_idx < len(row)) else ""
            readings.append(
                CGMReading(
                    observed_at=_normalize_cgm_timestamp(ts_raw),
                    glucose_mg_dl=val,
                    was_clamped=clamped,
                )
            )

    elif vendor == "libre":
        ts_idx = next(
            (
                i
                for i, h in enumerate(lower_headers)
                if "device timestamp" in h or h.startswith("timestamp")
            ),
            None,
        )
        hist_idx = next((i for i, h in enumerate(lower_headers) if "historic glucose" in h), None)
        scan_idx = next((i for i, h in enumerate(lower_headers) if "scan glucose" in h), None)
        rec_idx = next((i for i, h in enumerate(lower_headers) if h == "record type"), None)
        if hist_idx is None and scan_idx is None:
            return []
        hist_mmol = hist_idx is not None and "mmol" in lower_headers[hist_idx]
        scan_mmol = scan_idx is not None and "mmol" in lower_headers[scan_idx]
        converted_from_mmol = explicit_mmol or hist_mmol or scan_mmol

        for row in data_rows:
            if not row:
                continue
            raw_token = ""
            is_mmol = explicit_mmol
            if hist_idx is not None and hist_idx < len(row) and row[hist_idx].strip():
                raw_token = row[hist_idx]
                is_mmol = explicit_mmol or hist_mmol
            elif scan_idx is not None and scan_idx < len(row) and row[scan_idx].strip():
                raw_token = row[scan_idx]
                is_mmol = explicit_mmol or scan_mmol
            else:
                if rec_idx is not None and rec_idx < len(row):
                    continue
                continue

            val, clamped = _parse_glucose_token(raw_token, is_mmol=is_mmol)
            if val is None:
                continue
            ts_raw = row[ts_idx] if (ts_idx is not None and ts_idx < len(row)) else ""
            readings.append(
                CGMReading(
                    observed_at=_normalize_cgm_timestamp(ts_raw),
                    glucose_mg_dl=val,
                    was_clamped=clamped,
                )
            )

    else:  # generic
        ts_idx = next((i for i, h in enumerate(lower_headers) if h in _TIMESTAMP_COLS), None)
        gluc_idx = next(
            (
                i
                for i, h in enumerate(lower_headers)
                if h in _UNAMBIGUOUS_GENERIC_CGM_COLS or h == "glucose"
            ),
            None,
        )
        unit_idx = next(
            (i for i, h in enumerate(lower_headers) if h in ("unit", "units", "glucose_unit")),
            None,
        )
        if gluc_idx is None:
            return []
        header_mmol = "mmol" in lower_headers[gluc_idx]
        if header_mmol:
            converted_from_mmol = True

        for row in data_rows:
            if not row or gluc_idx >= len(row):
                continue
            row_mmol = explicit_mmol or header_mmol
            if not row_mmol and unit_idx is not None and unit_idx < len(row):
                if "mmol" in row[unit_idx].strip().lower():
                    row_mmol = True
                    converted_from_mmol = True
            val, clamped = _parse_glucose_token(row[gluc_idx], is_mmol=row_mmol)
            if val is None:
                continue
            ts_raw = row[ts_idx] if (ts_idx is not None and ts_idx < len(row)) else ""
            readings.append(
                CGMReading(
                    observed_at=_normalize_cgm_timestamp(ts_raw),
                    glucose_mg_dl=val,
                    was_clamped=clamped,
                )
            )

    summary = summarize_cgm_readings(
        readings,
        vendor=vendor,
        converted_from_mmol_l=converted_from_mmol,
    )
    if summary is None:
        return []

    shared_meta = {
        "adapter": "cgm_timeseries",
        "cgm_vendor": summary.vendor,
        "n_samples": summary.n_samples,
        "tbr_below_70_pct": round(summary.tbr_below_70_pct, 2),
        "tbr_below_54_pct": round(summary.tbr_below_54_pct, 2),
        "tar_above_180_pct": round(summary.tar_above_180_pct, 2),
        "tar_above_250_pct": round(summary.tar_above_250_pct, 2),
        "min_glucose_mg_dl": round(summary.min_glucose_mg_dl, 2),
        "max_glucose_mg_dl": round(summary.max_glucose_mg_dl, 2),
        "std_glucose_mg_dl": round(summary.std_glucose_mg_dl, 2),
        "converted_from_mmol_l": summary.converted_from_mmol_l,
        "clamped_high_count": summary.clamped_high_count,
        "clamped_low_count": summary.clamped_low_count,
        "window_start": summary.window_start,
        "window_end": summary.window_end,
    }

    return [
        NormalizedObservation(
            metric="cgm_mean_glucose_mg_dl",
            value=round(summary.mean_glucose_mg_dl, 2),
            unit="mg/dL",
            modality="cgm",
            observed_at=summary.window_end,
            source=src_name,
            loinc_code="97507-8",
            metadata=dict(shared_meta),
        ),
        NormalizedObservation(
            metric="cgm_tir_70_180_pct",
            value=round(summary.tir_70_180_pct, 2),
            unit="%",
            modality="cgm",
            observed_at=summary.window_end,
            source=src_name,
            loinc_code="97510-2",
            metadata=dict(shared_meta),
        ),
        NormalizedObservation(
            metric="cgm_cv_pct",
            value=round(summary.cv_pct, 2),
            unit="%",
            modality="cgm",
            observed_at=summary.window_end,
            source=src_name,
            metadata=dict(shared_meta),
        ),
        NormalizedObservation(
            metric="postprandial_peak_glucose_mg_dl",
            value=round(summary.postprandial_peak_glucose_mg_dl, 2),
            unit="mg/dL",
            modality="cgm",
            observed_at=summary.window_end,
            source=src_name,
            metadata=dict(shared_meta),
        ),
        NormalizedObservation(
            metric="cgm_gmi_pct",
            value=round(summary.gmi_pct, 2),
            unit="%",
            modality="cgm",
            observed_at=summary.window_end,
            source=src_name,
            loinc_code="97506-0",
            metadata=dict(shared_meta),
        ),
    ]
