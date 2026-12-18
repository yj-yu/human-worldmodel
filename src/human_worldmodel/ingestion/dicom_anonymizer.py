"""DICOM PS3.15 Basic Profile PHI de-identification and auditing utilities.

All clinical imaging acquired from SNUH or external hospitals MUST pass through
this de-identification boundary before entering the research workspace (Zone B).
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

# Core DICOM PS3.15 Basic Application Level Confidentiality Profile PHI keywords
PHI_TAGS_TO_REMOVE: tuple[str, ...] = (
    "PatientName",
    "PatientID",
    "IssuerOfPatientID",
    "PatientBirthDate",
    "PatientBirthTime",
    "PatientAddress",
    "PatientTelephoneNumbers",
    "OtherPatientIDs",
    "OtherPatientNames",
    "InstitutionName",
    "InstitutionAddress",
    "InstitutionalDepartmentName",
    "ReferringPhysicianName",
    "PerformingPhysicianName",
    "OperatorsName",
    "PhysiciansOfRecord",
    "AccessionNumber",
    "StudyID",
    "RequestingPhysician",
    "DeviceSerialNumber",
)

DATE_TAGS_TO_SHIFT: tuple[str, ...] = (
    "StudyDate",
    "SeriesDate",
    "AcquisitionDate",
    "ContentDate",
)


def make_pseudonym(raw_identifier: str, secret_salt: str) -> str:
    """Create a deterministic, non-reversible subject pseudonym (SUBJ-XXXXXXXXXXXX)."""
    if not secret_salt or len(secret_salt) < 16:
        raise ValueError("secret_salt must be at least 16 characters long (keep outside Git).")
    digest = hmac.new(
        secret_salt.encode("utf-8"),
        raw_identifier.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:12].upper()
    return f"SUBJ-{digest}"


def _shift_dicom_date(value: str, date_shift_days: int) -> str:
    """Shift a YYYYMMDD DICOM date string while preserving longitudinal intervals."""
    if len(value) != 8 or not value.isdigit():
        return "19700101"
    dt = datetime.strptime(value, "%Y%m%d") + timedelta(days=date_shift_days)
    return dt.strftime("%Y%m%d")


def anonymize_metadata_dict(
    metadata: dict[str, Any],
    *,
    subject_pseudonym: str,
    date_shift_days: int = 0,
) -> dict[str, Any]:
    """Return a de-identified copy of a DICOM metadata dictionary."""
    cleaned: dict[str, Any] = {}
    for key, val in metadata.items():
        if key in PHI_TAGS_TO_REMOVE:
            continue
        if key in DATE_TAGS_TO_SHIFT and isinstance(val, str):
            cleaned[key] = _shift_dicom_date(val, date_shift_days)
        else:
            cleaned[key] = val

    cleaned["PatientID"] = subject_pseudonym
    cleaned["PatientName"] = subject_pseudonym
    cleaned["PatientIdentityRemoved"] = "YES"
    cleaned["DeidentificationMethod"] = "human-worldmodel:DICOM-PS3.15-Basic"
    return cleaned


def audit_metadata_for_phi(metadata: dict[str, Any]) -> list[str]:
    """Return a list of PHI tag violations remaining in a metadata dict."""
    violations: list[str] = []
    for tag in PHI_TAGS_TO_REMOVE:
        if tag in ("PatientID", "PatientName"):
            val = str(metadata.get(tag, ""))
            if val and not val.startswith("SUBJ-"):
                violations.append(f"{tag} is not pseudonymized")
        elif tag in metadata and metadata[tag] not in ("", None):
            violations.append(f"{tag} still present")

    if metadata.get("PatientIdentityRemoved") != "YES":
        violations.append("PatientIdentityRemoved flag is not set to YES")
    return violations


def anonymize_dicom_file(
    src_path: Path,
    dst_path: Path,
    *,
    subject_pseudonym: str,
    date_shift_days: int = 0,
) -> Path:
    """Scrub PHI tags and private tags from a DICOM file using pydicom (optional extra)."""
    try:
        import pydicom
    except ImportError as exc:
        raise RuntimeError(
            "pydicom is required to process binary DICOM files. "
            "Install with: pip install -e '.[imaging]'"
        ) from exc

    ds = pydicom.dcmread(str(src_path))
    ds.remove_private_tags()

    for tag in PHI_TAGS_TO_REMOVE:
        if tag in ds:
            del ds[tag]

    for tag in DATE_TAGS_TO_SHIFT:
        if tag in ds and ds[tag].value:
            ds[tag].value = _shift_dicom_date(str(ds[tag].value), date_shift_days)

    ds.PatientID = subject_pseudonym
    ds.PatientName = subject_pseudonym
    ds.PatientIdentityRemoved = "YES"
    ds.DeidentificationMethod = "human-worldmodel:DICOM-PS3.15-Basic"

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    ds.save_as(str(dst_path))
    return dst_path
