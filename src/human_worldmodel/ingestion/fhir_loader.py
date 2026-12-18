"""HL7 FHIR R4 Observation normalization into canonical LOINC biomarker events."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import math
from typing import Any


def _parse_finite_fhir_float(raw: Any) -> float | None:
    if isinstance(raw, bool) or raw is None:
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return None
    return val if math.isfinite(val) else None


@dataclass(frozen=True)
class BiomarkerEvent:
    """Canonical time-series clinical/wearable observation aligned with LOINC/UCUM."""

    event_id: str
    subject_pseudonym: str
    observed_at: datetime
    loinc_code: str
    name: str
    value: float
    unit: str
    source: str
    reference_low: float | None = None
    reference_high: float | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "event_id": self.event_id,
            "subject_pseudonym": self.subject_pseudonym,
            "observed_at": self.observed_at.isoformat(),
            "loinc_code": self.loinc_code,
            "name": self.name,
            "value": self.value,
            "unit": self.unit,
            "reference_low": self.reference_low,
            "reference_high": self.reference_high,
            "source": self.source,
        }


def load_fhir_observations(
    bundle: dict[str, Any],
    *,
    subject_pseudonym: str,
    source: str = "snuh_ehr",
) -> list[BiomarkerEvent]:
    """Parse an HL7 FHIR R4 Bundle (or single Observation) into BiomarkerEvents."""
    entries: list[dict[str, Any]]
    if bundle.get("resourceType") == "Bundle":
        entries = [
            e["resource"]
            for e in bundle.get("entry", [])
            if isinstance(e, dict) and e.get("resource", {}).get("resourceType") == "Observation"
        ]
    elif bundle.get("resourceType") == "Observation":
        entries = [bundle]
    else:
        raise ValueError(f"Unsupported FHIR resourceType: {bundle.get('resourceType')}")

    events: list[BiomarkerEvent] = []
    for obs in entries:
        value_qty = obs.get("valueQuantity")
        if not isinstance(value_qty, dict) or "value" not in value_qty:
            continue
        parsed_val = _parse_finite_fhir_float(value_qty.get("value"))
        if parsed_val is None:
            continue

        codings = obs.get("code", {}).get("coding", [])
        loinc_coding = next(
            (c for c in codings if "loinc" in str(c.get("system", "")).lower()),
            codings[0] if codings else {},
        )
        loinc_code = str(loinc_coding.get("code", "UNKNOWN"))
        name = str(
            loinc_coding.get("display")
            or obs.get("code", {}).get("text")
            or loinc_code
        )
        observed_raw = obs.get("effectiveDateTime") or obs.get("issued")
        if not observed_raw:
            raise ValueError(f"Observation {obs.get('id')} is missing effectiveDateTime")
        observed_at = datetime.fromisoformat(str(observed_raw).replace("Z", "+00:00"))
        if observed_at.tzinfo is None:
            observed_at = observed_at.replace(tzinfo=timezone.utc)

        ref_low: float | None = None
        ref_high: float | None = None
        ref_ranges = obs.get("referenceRange", [])
        if ref_ranges and isinstance(ref_ranges[0], dict):
            first_range = ref_ranges[0]
            if isinstance(first_range.get("low"), dict) and "value" in first_range["low"]:
                ref_low = _parse_finite_fhir_float(first_range["low"]["value"])
            if isinstance(first_range.get("high"), dict) and "value" in first_range["high"]:
                ref_high = _parse_finite_fhir_float(first_range["high"]["value"])

        events.append(
            BiomarkerEvent(
                event_id=str(obs.get("id", f"{loinc_code}-{observed_at.isoformat()}")),
                subject_pseudonym=subject_pseudonym,
                observed_at=observed_at,
                loinc_code=loinc_code,
                name=name,
                value=parsed_val,
                unit=str(value_qty.get("unit") or value_qty.get("code") or ""),
                source=source,
                reference_low=ref_low,
                reference_high=ref_high,
            )
        )

    events.sort(key=lambda e: e.observed_at.astimezone(timezone.utc))
    return events
