"""Tests for DICOM PS3.15 de-identification and HL7 FHIR R4 observation ingestion."""

import pytest

from human_worldmodel.ingestion.dicom_anonymizer import (
    anonymize_metadata_dict,
    audit_metadata_for_phi,
    make_pseudonym,
)
from human_worldmodel.ingestion.fhir_loader import load_fhir_observations


def test_pseudonym_is_deterministic_and_non_empty() -> None:
    salt = "local-secret-salt-0123456789"
    p1 = make_pseudonym("SNUH-MRN-12345", salt)
    p2 = make_pseudonym("SNUH-MRN-12345", salt)
    assert p1 == p2
    assert p1.startswith("SUBJ-")
    assert len(p1) == 17

    with pytest.raises(ValueError):
        make_pseudonym("id", "too-short")


def test_dicom_metadata_anonymization_and_audit() -> None:
    raw = {
        "PatientName": "Hong^GilDong",
        "PatientID": "99988877",
        "PatientBirthDate": "19900101",
        "InstitutionName": "Seoul National University Hospital",
        "ReferringPhysicianName": "Dr^Kim",
        "StudyDate": "20261218",
        "Modality": "MR",
        "SliceThickness": 1.0,
    }
    pseudonym = make_pseudonym("99988877", "local-secret-salt-0123456789")
    cleaned = anonymize_metadata_dict(raw, subject_pseudonym=pseudonym, date_shift_days=-30)

    assert audit_metadata_for_phi(cleaned) == []
    assert cleaned["PatientID"] == pseudonym
    assert cleaned["Modality"] == "MR"
    assert cleaned["StudyDate"] == "20261118"
    assert "InstitutionName" not in cleaned
    assert "PatientBirthDate" not in cleaned

    # Auditing raw metadata must report violations
    assert len(audit_metadata_for_phi(raw)) >= 4


def test_fhir_bundle_observation_parsing() -> None:
    bundle = {
        "resourceType": "Bundle",
        "type": "collection",
        "entry": [
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": "obs-hba1c-1",
                    "code": {
                        "coding": [
                            {
                                "system": "http://loinc.org",
                                "code": "4548-4",
                                "display": "Hemoglobin A1c/Hemoglobin.total in Blood",
                            }
                        ]
                    },
                    "effectiveDateTime": "2026-12-18T09:00:00Z",
                    "valueQuantity": {"value": 5.3, "unit": "%"},
                    "referenceRange": [{"low": {"value": 4.0}, "high": {"value": 5.6}}],
                }
            },
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": "obs-glucose-1",
                    "code": {
                        "coding": [
                            {
                                "system": "http://loinc.org",
                                "code": "2345-7",
                                "display": "Glucose [Mass/volume] in Serum or Plasma",
                            }
                        ]
                    },
                    "effectiveDateTime": "2026-12-10T08:30:00Z",
                    "valueQuantity": {"value": 89.0, "unit": "mg/dL"},
                }
            },
        ],
    }

    events = load_fhir_observations(bundle, subject_pseudonym="SUBJ-SYNTH000001")
    assert len(events) == 2
    # Sorted chronologically
    assert events[0].loinc_code == "2345-7"
    assert events[0].value == 89.0
    assert events[1].loinc_code == "4548-4"
    assert events[1].reference_high == 5.6
