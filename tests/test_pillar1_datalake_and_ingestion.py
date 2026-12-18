"""Comprehensive unit & integration tests for Milestone M1 (Pillar 1: Data Lake v2 & Multimodal Ingestion v2).

Covers F1.1–F1.9:
- F1.1: .gitignore, pyproject.toml package-data, audit-repo .agents skip via relative_to
- F1.2: TwinStore v2 SQLite WAL + JSON dual-write, subject_pseudonym reload fix, queries, VVUQ, state history, meshes, prospective splits, replay, export
- F1.3: SHA-256 lineage & two-level deduplication (source-level + observation-level) with force=True
- F1.4: Pure-Python Draft 2020-12 JSON Schema validator (strict bool/int/NaN/const/date-time) & 3-schema invariant
- F1.5: SNUH OMOP CDM v5.4 CSV/JSON adapter + unit normalization + strict Zero-PHI guard
- F1.6: CGM time-series adapter (Dexcom Clarity, FreeStyle Libre, generic mmol/L & mg/dL, ATTD metrics, single-sample guard)
- F1.7: Wearables daily summary adapter (Apple Health, Garmin, Oura CSV/JSON, sleep_efficiency [0,1], SpO2, per-day & aggregated)
- F1.8: Imaging (TotalSegmentator CLI/JSON, pure-Python NIfTI-1 .nii/.nii.gz endian/dtype/scaling, mesh discovery) & MoCap/sEMG (.mot deg/rad, .trc 3D angles, .c3d float32/int16, sEMG FFT MDF fatigue)
- F1.9: Expanded PGx & PRS VCF genomics engine (.vcf/.vcf.gz, GT dosage, 2-row backward compat, strict Zero-PHI non-logging)
- CLI: hwm store inspect|export|validate & hwm ingest --force
"""

from __future__ import annotations

import gzip
import json
import logging
import math
import os
from pathlib import Path
import sqlite3
import struct
import subprocess
import sys

import pytest

from human_worldmodel.cli import main
from human_worldmodel.core.state import FidelityLevel, ScaleLevel, WorldState
from human_worldmodel.ingestion import (
    audit_genomics_payload_privacy,
    build_totalsegmentator_command,
    discover_anatomical_meshes,
    is_cgm_csv,
    is_omop_measurement_csv,
    is_omop_measurement_payload,
    is_opencap_json,
    is_totalsegmentator_json,
    is_wearables_csv,
    is_wearables_json_payload,
    load_cgm_csv,
    load_wearables_csv,
    load_wearables_json,
    normalize_nifti_file,
    normalize_opencap_mot,
    normalize_opencap_trc,
    normalize_semg_csv,
    normalize_sleep_efficiency,
    normalize_spo2_pct,
    normalize_totalsegmentator_json,
    normalize_vcf_file,
    parse_c3d_file,
    parse_omop_measurement_csv,
    parse_omop_measurement_json,
    read_nifti_label_volumes,
    register_discovered_meshes,
    run_totalsegmentator,
    summarize_cgm_readings,
)
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.twin.normalizer import UniversalDataNormalizer
from human_worldmodel.twin.schema_validator import validate_against_schema, validate_instance
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

REPO_ROOT = Path(__file__).resolve().parents[1]


# ==============================================================================
# Binary Fixture Builders (strictly inside pytest tmp_path, Zero-PHI)
# ==============================================================================


def _write_synthetic_nifti1(
    path: Path,
    *,
    shape: tuple[int, int, int] = (10, 10, 10),
    pixdim: tuple[float, float, float] = (2.0, 2.0, 2.5),
    datatype: int = 2,
    endian: str = "<",
    scl_slope: float = 1.0,
    scl_inter: float = 0.0,
    xyzt_units: int = 2,
    gzipped: bool = False,
    voxels: list[int | float] | None = None,
    sizeof_hdr: int = 348,
) -> Path:
    fmt_map = {2: ("B", 8), 4: ("h", 16), 8: ("i", 32), 16: ("f", 32), 512: ("H", 16)}
    fmt_char, bitpix = fmt_map[datatype]
    n_vox = math.prod(shape)
    vox_data = voxels if voxels is not None else [0] * n_vox
    assert len(vox_data) == n_vox

    hdr = bytearray(352)
    struct.pack_into(f"{endian}i", hdr, 0, sizeof_hdr)
    struct.pack_into(f"{endian}8h", hdr, 40, 3, shape[0], shape[1], shape[2], 1, 1, 1, 1)
    struct.pack_into(f"{endian}h", hdr, 70, datatype)
    struct.pack_into(f"{endian}h", hdr, 72, bitpix)
    struct.pack_into(f"{endian}8f", hdr, 76, 1.0, pixdim[0], pixdim[1], pixdim[2], 0.0, 0.0, 0.0, 0.0)
    struct.pack_into(f"{endian}f", hdr, 108, 352.0)
    struct.pack_into(f"{endian}f", hdr, 112, scl_slope)
    struct.pack_into(f"{endian}f", hdr, 116, scl_inter)
    struct.pack_into("B", hdr, 123, xyzt_units)
    hdr[344:348] = b"n+1\x00"

    payload = struct.pack(f"{endian}{n_vox}{fmt_char}", *vox_data)
    raw = bytes(hdr) + payload
    if gzipped:
        with gzip.open(path, "wb") as gz:
            gz.write(raw)
    else:
        path.write_bytes(raw)
    return path


def _write_synthetic_c3d(
    path: Path,
    labels: list[str],
    frames: list[list[tuple[float, float, float] | None]],
    *,
    float_mode: bool = True,
    scale_factor: float | None = None,
    frame_rate: float = 100.0,
    processor_type: int = 84,
    key: int = 0x50,
) -> Path:
    n_points = len(labels)
    n_frames = len(frames)
    sf = scale_factor if scale_factor is not None else (-1.0 if float_mode else 0.01)

    # Block 1: Header (512 bytes)
    header = bytearray(512)
    struct.pack_into("<BB", header, 0, 2, key)
    struct.pack_into(
        "<HHHHHfHHf",
        header,
        2,
        n_points,
        0,          # analog_per_frame
        1,          # first_frame
        n_frames,   # last_frame
        0,          # max_interp_gap
        sf,
        3,          # data_start_block (block 3 -> byte 1024)
        0,          # analog_samples_per_frame
        frame_rate,
    )

    # Block 2: Parameter block (512 bytes)
    param = bytearray(512)
    param[0] = 1
    param[1] = 0x50
    param[2] = 1               # 1 parameter block
    param[3] = processor_type  # 84 = Intel IEEE-754

    pos = 4
    # Group record: POINT (group_id = -1)
    gname = b"POINT"
    struct.pack_into("<bb", param, pos, len(gname), -1)
    param[pos + 2 : pos + 2 + len(gname)] = gname
    g_next_pos = pos + 2 + len(gname)
    # next_offset = 2 (next_offset field) + 1 (desc len 0) = 3
    struct.pack_into("<h", param, g_next_pos, 3)
    param[g_next_pos + 2] = 0
    pos = g_next_pos + 3

    # Parameter record: LABELS under group_id = 1
    pname = b"LABELS"
    char_len = max(max((len(lb) for lb in labels), default=4), 4)
    padded_labels = b"".join(lb.encode("ascii").ljust(char_len, b" ") for lb in labels)
    struct.pack_into("<bb", param, pos, len(pname), 1)
    param[pos + 2 : pos + 2 + len(pname)] = pname
    p_next_pos = pos + 2 + len(pname)
    # Last parameter: next_offset = 0
    struct.pack_into("<h", param, p_next_pos, 0)
    p = p_next_pos + 2
    struct.pack_into("<b", param, p, -1)  # char data type
    param[p + 1] = 2                      # 2D char array [char_len, n_points]
    param[p + 2] = char_len
    param[p + 3] = n_points
    param[p + 4 : p + 4 + len(padded_labels)] = padded_labels

    # Block 3+: 3D point frames
    data = bytearray()
    for frame in frames:
        for pt in frame:
            if sf < 0.0:
                if pt is None:
                    data.extend(struct.pack("<4f", 0.0, 0.0, 0.0, -1.0))
                else:
                    data.extend(struct.pack("<4f", pt[0], pt[1], pt[2], 0.0))
            else:
                if pt is None:
                    data.extend(struct.pack("<4h", 0, 0, 0, -1))
                else:
                    data.extend(
                        struct.pack(
                            "<4h",
                            int(round(pt[0] / sf)),
                            int(round(pt[1] / sf)),
                            int(round(pt[2] / sf)),
                            0,
                        )
                    )

    path.write_bytes(bytes(header) + bytes(param) + bytes(data))
    return path


# ==============================================================================
# F1.1 — Repo Hygiene, Packaging & Audit Guard
# ==============================================================================


def test_f11_repo_hygiene_gitignore_packaging_and_audit_agents_skip(tmp_path: Path, capsys) -> None:
    gitignore_text = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
    assert ".agents/" in gitignore_text
    assert "*.sqlite" in gitignore_text
    assert "*.sqlite-wal" in gitignore_text
    assert "*.sqlite-shm" in gitignore_text

    pyproject_text = (REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert "[tool.setuptools.package-data]" in pyproject_text
    assert "dashboard/assets/*" in pyproject_text
    assert "studio3d/assets/*" in pyproject_text

    # Audit should ignore forbidden files inside .agents/ under root,
    # while still catching forbidden files in normal directories even if parent has ".agents"
    fake_repo = tmp_path / "workspace"
    (fake_repo / ".agents" / "scratch").mkdir(parents=True)
    (fake_repo / ".agents" / "scratch" / "temp.vcf").write_text("dummy", encoding="utf-8")
    assert main(["audit-repo", "--root", str(fake_repo)]) == 0
    assert "PASSED" in capsys.readouterr().out

    # Now place a forbidden file outside .agents -> must FAIL
    (fake_repo / "raw_scan.nii").write_bytes(b"\x00" * 16)
    assert main(["audit-repo", "--root", str(fake_repo)]) == 1
    assert "FAILED" in capsys.readouterr().out

    # Audit invoked on a root whose *parent* directory is named `.agents` must still catch files inside root
    nested_root = tmp_path / ".agents" / "nested_target"
    nested_root.mkdir(parents=True)
    (nested_root / "leak.dcm").write_bytes(b"\x00" * 8)
    assert main(["audit-repo", "--root", str(nested_root)]) == 1
    assert "FAILED" in capsys.readouterr().out


# ==============================================================================
# F1.2 & F1.3 — TwinStore v2, SHA-256 Lineage & Deduplication
# ==============================================================================


def test_f12_twinstore_v2_sqlite_lifecycle_reload_queries_and_splits(tmp_path: Path) -> None:
    store_dir = tmp_path / "subject_store"
    # Side-effect free __init__ when nothing persisted yet
    empty_store = TwinStore(store_dir, subject_pseudonym="SUBJ-ALPHA001")
    assert not store_dir.exists()
    assert empty_store.query_observations() == []
    assert empty_store.list_mesh_assets() == []

    # Append observations across mixed timezones (KST +09:00 and UTC Z)
    obs_batch = [
        NormalizedObservation(
            metric="fasting_glucose_mg_dl",
            value=94.0,
            unit="mg/dL",
            modality="blood_lab",
            observed_at="2026-12-01T08:00:00+09:00",
            source="snuh_ehr",
            loinc_code="2345-7",
        ),
        NormalizedObservation(
            metric="hrv_rmssd_ms",
            value=68.0,
            unit="ms",
            modality="wearable",
            observed_at="2026-12-02T06:00:00Z",
            source="wearable",
            loinc_code="80404-7",
        ),
        NormalizedObservation(
            metric="fasting_glucose_mg_dl",
            value=90.0,
            unit="mg/dL",
            modality="blood_lab",
            observed_at="2026-12-05T08:00:00+09:00",
            source="snuh_ehr",
            loinc_code="2345-7",
        ),
        NormalizedObservation(
            metric="body_mass_kg",
            value=72.5,
            unit="kg",
            modality="dexa",
            observed_at="2026-12-06T09:00:00+09:00",
            source="imaging",
            loinc_code="29463-7",
        ),
    ]
    sha_a = "a" * 64
    inserted = empty_store.append_observations(
        obs_batch, source_name="labs_and_wearables.csv", source_sha256=sha_a, adapter="snuh_ehr"
    )
    assert inserted == 4
    assert empty_store.has_ingested_sha256(sha_a)
    assert not empty_store.has_ingested_sha256("b" * 64)

    # Record VVUQ residuals & world state snapshots
    empty_store.record_vvuq_residual(
        "2026-12-02T06:00:00Z",
        "physiology.hrv_rmssd_ms",
        predicted=65.0,
        actual=68.0,
        ci90_low=60.0,
        ci90_high=70.0,
        ci95_low=58.0,
        ci95_high=72.0,
        epistemic_std=2.1,
        aleatoric_std=1.8,
        source_sha256=sha_a,
    )
    ws = WorldState(subject_pseudonym="SUBJ-ALPHA001")
    ws.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 91.5)
    ws.set_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa", 1.12)
    empty_store.append_world_state(ws, source_sha256=sha_a)

    # Register surface mesh (.stl) and reject forbidden .dcm/.nii
    mesh_file = tmp_path / "liver.stl"
    mesh_file.write_bytes(b"solid liver\nendsolid liver\n")
    mesh_rec = empty_store.register_mesh_asset("liver", mesh_file, modality="mri", volume_ml=1480.0, fidelity="L2")
    assert mesh_rec["organ_id"] == "liver"
    assert mesh_rec["fmt"] == "stl"
    assert len(mesh_rec["sha256"]) == 64

    bad_mesh = tmp_path / "raw_vol.nii"
    bad_mesh.write_bytes(b"\x00" * 32)
    with pytest.raises(ValueError, match="Zero-PHI"):
        empty_store.register_mesh_asset("liver", bad_mesh)

    empty_store.save()
    assert empty_store.state_file.exists()
    assert empty_store.db_file.exists()

    # Verify WAL journal mode & zero leaked handles on reload
    reloaded = TwinStore(store_dir)
    assert reloaded.subject_pseudonym == "SUBJ-ALPHA001"  # reload bug fixed!
    assert len(reloaded.query_observations()) == 4
    assert len(reloaded.query_observations(metric="fasting_glucose_mg_dl")) == 2
    assert len(reloaded.query_observations(modality="wearable")) == 1
    ranged = reloaded.query_observations(since="2026-12-02T00:00:00Z", until="2026-12-05T23:59:59Z")
    assert len(ranged) == 2

    residuals = reloaded.query_vvuq_residuals(metric="physiology.hrv_rmssd_ms", limit=5)
    assert len(residuals) == 1
    assert residuals[0]["within_ci90"] is True
    assert residuals[0]["within_ci95"] is True
    assert residuals[0]["epistemic_std"] == pytest.approx(2.1)

    assert len(reloaded.query_state_history(limit=10)) == 1
    assert len(reloaded.list_mesh_assets()) == 1

    # Prospective chronological split (zero temporal leakage)
    train_obs, holdout_obs = reloaded.get_prospective_splits(0.75)
    assert len(train_obs) == 3
    assert len(holdout_obs) == 1
    assert train_obs[-1].observed_at <= holdout_obs[0].observed_at
    with pytest.raises(ValueError):
        reloaded.get_prospective_splits(1.0)

    # Event replay & state reconstruction
    events = reloaded.replay_events()
    event_types = {e["event_type"] for e in events}
    assert {"ingestion", "observation", "vvuq_residual", "world_state"}.issubset(event_types)
    replayed_ws = reloaded.replay_state()
    assert isinstance(replayed_ws, WorldState)

    # Export manifest & snapshot and validate against all 3 canonical schemas
    manifest = reloaded.export_manifest()
    assert validate_against_schema(manifest, "person_manifest") == []
    assert manifest["anthropometrics"]["mass_kg"] == pytest.approx(72.5)
    snap = reloaded.export_snapshot()
    assert snap["observations_count"] == 4
    assert "Non-diagnostic" in snap["disclaimer"]
    assert reloaded.validate() == []

    # SQLite-only recovery when twin_state.json is deleted
    reloaded.state_file.unlink()
    sqlite_only = TwinStore(store_dir)
    assert sqlite_only.subject_pseudonym == "SUBJ-ALPHA001"
    assert sqlite_only.data["observations_count"] == 4
    assert len(sqlite_only.list_mesh_assets()) == 1


def test_f13_two_level_deduplication_and_force_reingest(tmp_path: Path) -> None:
    store = TwinStore(tmp_path / "dedup_store", subject_pseudonym="SUBJ-DEDUP01")
    updater = TwinUpdater(store=store)
    csv_path = REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv"

    r1 = updater.ingest_file(csv_path)
    assert r1.observations_ingested == 12
    assert r1.duplicate_source_skipped is False

    # Re-ingesting identical file -> source-level dedup skips cleanly
    r2 = updater.ingest_file(csv_path)
    assert r2.duplicate_source_skipped is True
    assert r2.observations_ingested == 0
    assert r2.plugins_updated == {}
    assert len(store.query_observations()) == 12

    # Force=True re-assimilates while keeping SQLite observations table deduplicated
    r3 = updater.ingest_file(csv_path, force=True)
    assert r3.duplicate_source_skipped is False
    assert r3.observations_ingested == 12
    assert len(store.query_observations()) == 12

    # Second file with different SHA-256 containing 1 overlapping + 1 new observation -> observation-level dedup
    overlap_csv = tmp_path / "overlap_checkup.csv"
    overlap_csv.write_text(
        "검사항목,값,단위,검사일\n"
        "공복혈당,91,mg/dL,2026-12-18T08:30:00+09:00\n"
        "크레아티닌,0.92,mg/dL,2026-12-18T08:30:00+09:00\n",
        encoding="utf-8",
    )
    r4 = updater.ingest_file(overlap_csv)
    assert r4.duplicate_source_skipped is False
    assert r4.observations_ingested == 1  # only creatinine is new!
    assert len(store.query_observations()) == 13

    # Canonical nested-dict SHA-256 dedup
    payload_a = {"observed_at": "2026-12-19T08:00:00Z", "metrics": {"resting_hr_bpm": 56, "hrv_rmssd_ms": 74}}
    payload_b = {"metrics": {"hrv_rmssd_ms": 74, "resting_hr_bpm": 56}, "observed_at": "2026-12-19T08:00:00Z"}
    d1 = updater.ingest_dict(payload_a, source_name="dict_a")
    d2 = updater.ingest_dict(payload_b, source_name="dict_b")
    assert d1.source_sha256 == d2.source_sha256
    assert d1.observations_ingested == 2
    assert d2.duplicate_source_skipped is True


# ==============================================================================
# F1.4 — Stdlib Draft 2020-12 Schema Validator & 3-Schema Invariant
# ==============================================================================


def test_f14_schema_validator_valid_and_invalid_edge_cases() -> None:
    # Strictly 3 schema files invariant
    assert len(list((REPO_ROOT / "schemas").glob("*.schema.json"))) == 3

    # Valid world_state with tissue_fem and provenance
    valid_ws = {
        "timestamp": "2026-12-18T12:00:00+00:00",
        "subject_pseudonym": "SUBJ-VALID001",
        "scales": {
            "musculoskeletal": {"peak_knee_jrf_bw": 2.8},
            "tissue_fem": {"l4_l5_disc_von_mises_mpa": 1.25},
            "physiology": {"fasting_glucose_mg_dl": 92.0},
            "neural": {"cns_fatigue_index": 0.25},
            "cellular": {"systemic_inflammation_index": 0.18},
        },
        "uncertainty": {
            "physiology.fasting_glucose_mg_dl": {"ci90_low": 86.0, "ci90_high": 98.0}
        },
        "provenance": ["bio.metabolic_hepatic"],
    }
    assert validate_against_schema(valid_ws, "world_state") == []

    # Invalid world_state: bool as number, NaN, bad date-time
    invalid_ws = {
        "timestamp": "2026-12-18",  # date-only, missing time & tz
        "subject_pseudonym": "SUBJ-BAD0001",
        "scales": {
            "physiology": {"fasting_glucose_mg_dl": True, "alt_u_l": float("nan")},
        },
        "uncertainty": {},
    }
    ws_errs = validate_against_schema(invalid_ws, "world_state")
    assert any("date-time" in e for e in ws_errs)
    assert any("fasting_glucose_mg_dl" in e for e in ws_errs)
    assert any("alt_u_l" in e for e in ws_errs)

    # Invalid person_manifest: bad pseudonym pattern, int 1 instead of bool True for const: true, out-of-range height
    bad_manifest = {
        "schema_version": "2.0.0",
        "subject_pseudonym": "REAL-NAME-LEAK",
        "coordinate_frame": "subject_ras_v1",
        "created_at": "2026-02-30T00:00:00Z",  # impossible calendar date
        "anthropometrics": {"height_cm": 350.0, "birth_year": True},
        "modalities": [
            {
                "modality_id": "m1",
                "category": "unknown_modality",
                "standard": "omop",
                "acquired_at": "2026-12-18T00:00:00Z",
                "sha256": "not-a-sha256",
                "deidentified": 1,  # must fail bool type & const True!
            }
        ],
    }
    m_errs = validate_against_schema(bad_manifest, "person_manifest")
    assert len(m_errs) >= 6

    # Valid biomarker_event with newly added adapter source enum values
    for src in ("omop_cdm", "imaging", "semg", "genomics"):
        ev = {
            "event_id": "obs-001",
            "subject_pseudonym": "SUBJ-VALID001",
            "observed_at": "2026-12-18T09:00:00Z",
            "loinc_code": "2345-7",
            "name": "fasting_glucose_mg_dl",
            "value": 92.0,
            "unit": "mg/dL",
            "source": src,
        }
        assert validate_against_schema(ev, "biomarker_event") == []

    # Direct validate_instance check for additionalProperties: false and uniqueItems
    sub_schema = {
        "type": "object",
        "properties": {"tags": {"type": "array", "uniqueItems": True}},
        "additionalProperties": False,
    }
    sub_errs = validate_instance({"tags": ["a", "a"], "extra": 1}, sub_schema)
    assert len(sub_errs) == 2


# ==============================================================================
# F1.5 — SNUH OMOP CDM v5.4 Adapter
# ==============================================================================


def test_f15_omop_cdm_csv_json_unit_conversions_and_zero_phi(tmp_path: Path) -> None:
    omop_csv = tmp_path / "snuh_omop_measurements.csv"
    omop_csv.write_text(
        "measurement_id,person_id,measurement_concept_id,measurement_date,measurement_datetime,"
        "value_as_number,unit_concept_id,unit_source_value,measurement_source_value,range_low,range_high\n"
        "1,999888777,3004501,2026-12-10,2026-12-10 08:15:00,5.5,8753,mmol/L,Glucose,70,99\n"
        "2,999888777,3020460,2026-12-10,,0.05,,mg/dL,hs-CRP,0,3\n"
        "3,999888777,3016723,2026-12-10,2026-12-10T08:15:00+09:00,88.42,8749,umol/L,Creatinine,0.6,1.2\n"
        "4,999888777,3004410,2026-12-10,,38,9579,mmol/mol,HbA1c,4.0,5.6\n"
        "5,999888777,0,2026-12-10,,95,,mg/dL,LDL,0,130\n"
        "6,999888777,3004501,2026-12-10,,NULL,,mg/dL,Glucose,,\n",
        encoding="utf-8",
    )
    assert is_omop_measurement_csv(omop_csv)

    normalizer = UniversalDataNormalizer()
    obs = normalizer.normalize_file(omop_csv, subject_pseudonym="SUBJ-OMOP001")
    assert len(obs) == 5
    by_metric = {o.metric: o for o in obs}
    assert by_metric["fasting_glucose_mg_dl"].value == pytest.approx(5.5 * 18.0182, rel=1e-4)
    assert by_metric["fasting_glucose_mg_dl"].unit == "mg/dL"
    assert by_metric["hs_crp_mg_l"].value == pytest.approx(0.5, rel=1e-4)
    assert by_metric["hs_crp_mg_l"].observed_at == "2026-12-10T00:00:00+00:00"
    assert by_metric["creatinine_mg_dl"].value == pytest.approx(1.0, rel=1e-3)
    assert by_metric["hba1c_pct"].value == pytest.approx(0.09148 * 38 + 2.152, rel=1e-4)
    assert by_metric["ldl_mg_dl"].value == pytest.approx(95.0)

    # JSON top-level list AND wrapper dict
    omop_list = [
        {
            "person_id": "999888777",
            "provider_id": "DR-777",
            "measurement_concept_id": 3027018,
            "measurement_date": "2026-12-11",
            "value_as_number": 62,
            "unit_source_value": "bpm",
        },
        {
            "person_id": "999888777",
            "measurement_concept_id": 3049187,
            "measurement_datetime": "2026-12-11T09:00:00Z",
            "value_as_number": 102.5,
            "unit_concept_id": 8729,
        },
    ]
    assert is_omop_measurement_payload(omop_list)
    assert is_omop_measurement_payload({"measurements": omop_list})
    omop_json_path = tmp_path / "snuh_omop.json"
    omop_json_path.write_text(json.dumps(omop_list), encoding="utf-8")

    # End-to-end TwinUpdater ingestion + strict Zero-PHI check
    store = TwinStore(tmp_path / "omop_store", subject_pseudonym="SUBJ-OMOP001")
    updater = TwinUpdater(store=store)
    rep1 = updater.ingest_file(omop_csv)
    rep2 = updater.ingest_file(omop_json_path)
    assert rep1.observations_ingested == 5
    assert rep2.observations_ingested == 2
    assert store.validate() == []

    # Verify person_id / provider_id NEVER appear in twin_state.json or SQLite
    json_dump = store.state_file.read_text(encoding="utf-8")
    assert "999888777" not in json_dump
    assert "DR-777" not in json_dump
    conn = sqlite3.connect(str(store.db_file))
    try:
        all_rows_str = str(conn.execute("SELECT * FROM observations").fetchall())
    finally:
        conn.close()
    assert "999888777" not in all_rows_str
    assert "DR-777" not in all_rows_str


# ==============================================================================
# F1.6 — CGM Time-Series Adapter
# ==============================================================================


def test_f16_cgm_dexcom_libre_generic_and_twin_upgrade(tmp_path: Path) -> None:
    # 1. Dexcom Clarity CSV with metadata rows, calibration, High/Low clamping
    dexcom_csv = tmp_path / "dexcom_clarity.csv"
    dexcom_csv.write_text(
        "Index,Timestamp (YYYY-MM-DDThh:mm:ss),Event Type,Event Subtype,Subject Info,Device Info,"
        "Source Device ID,Glucose Value (mg/dL)\n"
        "1,,FirstName,,JohnDoe,,,\n"
        "2,2026-12-12T08:00:00,Calibration,,,,,95\n"
        "3,2026-12-12T08:05:00,EGV,,,,,92\n"
        "4,2026-12-12T08:30:00,EGV,,,,,110\n"
        "5,2026-12-12T09:00:00,EGV,,,,,158\n"
        "6,2026-12-12T09:30:00,EGV,,,,,124\n"
        "7,2026-12-12T10:00:00,EGV,,,,,High\n"
        "8,2026-12-12T10:30:00,EGV,,,,,Low\n",
        encoding="utf-8",
    )
    assert is_cgm_csv(dexcom_csv)
    dex_obs = load_cgm_csv(dexcom_csv)
    assert len(dex_obs) == 5
    dex_map = {o.metric: o for o in dex_obs}
    assert dex_map["cgm_mean_glucose_mg_dl"].value == pytest.approx((92 + 110 + 158 + 124 + 400 + 40) / 6, abs=0.05)
    assert dex_map["cgm_tir_70_180_pct"].value == pytest.approx((4 / 6) * 100.0, abs=0.05)
    assert dex_map["cgm_mean_glucose_mg_dl"].metadata["clamped_high_count"] == 1
    assert dex_map["cgm_mean_glucose_mg_dl"].metadata["clamped_low_count"] == 1
    assert "JohnDoe" not in json.dumps([o.metadata for o in dex_obs])

    # 1b. Generic CGM CSV in mmol/L
    gen_mmol_csv = tmp_path / "generic_cgm_mmol.csv"
    gen_mmol_csv.write_text(
        "timestamp,glucose_mmol_l\n"
        "2026-12-12T07:00:00Z,5.0\n"
        "2026-12-12T08:00:00Z,8.0\n"
        "2026-12-12T09:00:00Z,5.5\n",
        encoding="utf-8",
    )
    assert is_cgm_csv(gen_mmol_csv)
    gen_obs = {o.metric: o for o in load_cgm_csv(gen_mmol_csv)}
    assert gen_obs["cgm_mean_glucose_mg_dl"].value == pytest.approx(((5.0 + 8.0 + 5.5) / 3.0) * 18.0182, abs=0.1)
    assert gen_obs["postprandial_peak_glucose_mg_dl"].value == pytest.approx(8.0 * 18.0182, abs=0.1)

    # 2. FreeStyle Libre CSV with 2-line preamble + mmol/L
    libre_csv = tmp_path / "libre_mmol.csv"
    libre_csv.write_text(
        "Glucose Data,Generated on,2026-12-12,Generated by,RealUserName\n"
        "\n"
        "Device,Serial Number,Device Timestamp,Record Type,Historic Glucose mmol/L,Scan Glucose mmol/L\n"
        "FreeStyle Libre 3,SN-99999,2026-12-12 08:00,0,5.2,\n"
        "FreeStyle Libre 3,SN-99999,2026-12-12 08:15,0,7.8,\n"
        "FreeStyle Libre 3,SN-99999,2026-12-12 08:30,1,,6.1\n"
        "FreeStyle Libre 3,SN-99999,2026-12-12 08:45,4,,\n",
        encoding="utf-8",
    )
    assert is_cgm_csv(libre_csv)
    libre_obs = load_cgm_csv(libre_csv)
    libre_map = {o.metric: o for o in libre_obs}
    expected_mean = ((5.2 + 7.8 + 6.1) / 3.0) * 18.0182
    assert libre_map["cgm_mean_glucose_mg_dl"].value == pytest.approx(expected_mean, abs=0.1)
    assert libre_map["cgm_mean_glucose_mg_dl"].metadata["converted_from_mmol_l"] is True
    assert "RealUserName" not in json.dumps([o.metadata for o in libre_obs])
    assert "SN-99999" not in json.dumps([o.metadata for o in libre_obs])

    # 3. Single-sample & empty CGM edge cases
    single_csv = tmp_path / "single_cgm.csv"
    single_csv.write_text("timestamp,glucose_mg_dl\n2026-12-12T08:00:00Z,100\n", encoding="utf-8")
    single_obs = {o.metric: o.value for o in load_cgm_csv(single_csv)}
    assert single_obs["cgm_cv_pct"] == 0.0
    assert single_obs["cgm_gmi_pct"] == pytest.approx(round(3.31 + 0.02392 * 100.0, 2))
    assert summarize_cgm_readings([]) is None

    # 4. End-to-end TwinUpdater: SNUH blood lab + CGM -> L4 upgrade & VVUQ residual on postprandial peak
    store = TwinStore(tmp_path / "cgm_store", subject_pseudonym="SUBJ-CGM0001")
    updater = TwinUpdater(store=store)
    updater.ingest_file(REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv")
    rep_cgm = updater.ingest_file(dexcom_csv)
    assert rep_cgm.observations_ingested == 5
    assert "bio.metabolic_hepatic" in rep_cgm.plugins_updated
    assert rep_cgm.system_fidelities["endocrine_metabolic"] == FidelityLevel.L4.value
    assert rep_cgm.vvuq_residuals_logged >= 1


# ==============================================================================
# F1.7 — Wearables Daily Summary Adapter
# ==============================================================================


def test_f17_wearables_apple_garmin_oura_and_normalization(tmp_path: Path) -> None:
    # Sleep efficiency & SpO2 strict normalization guards
    assert normalize_sleep_efficiency(88.0) == 0.88
    assert normalize_sleep_efficiency(0.88) == 0.88
    assert normalize_sleep_efficiency(105.0) == 1.0
    assert normalize_sleep_efficiency(-5.0) == 0.0
    assert normalize_spo2_pct(0.98) == 98.0
    assert normalize_spo2_pct(97.5) == 97.5

    # 1. Garmin daily summary CSV (multi-day timestamp preservation + aggregation)
    garmin_csv = tmp_path / "garmin_daily.csv"
    garmin_csv.write_text(
        "calendarDate,restingHeartRate,hrv_rmssd,sleepTimeSeconds,awakeSleepSeconds,totalSteps,vo2Max,averageSpo2\n"
        "2026-12-10,54,72,27000,3000,10400,51.2,98.1\n"
        "2026-12-11,52,78,28800,3200,12100,51.5,98.4\n",
        encoding="utf-8",
    )
    assert is_wearables_csv(garmin_csv)
    daily_obs = load_wearables_csv(garmin_csv)
    assert len(daily_obs) == 12  # 2 days * 6 metrics
    sleep_vals = [o.value for o in daily_obs if o.metric == "sleep_efficiency"]
    assert all(0.0 <= v <= 1.0 for v in sleep_vals)
    assert sleep_vals[0] == pytest.approx(0.9, abs=1e-3)

    agg_obs = load_wearables_csv(garmin_csv, aggregate_summary=True)
    assert len(agg_obs) == 6
    assert agg_obs[0].metadata["aggregated"] is True
    assert agg_obs[0].metadata["n_days"] == 2

    # 2. Apple Health Auto Export nested JSON (with fractional SpO2 0.98 -> 98.0)
    apple_payload = {
        "data": {
            "metrics": [
                {"name": "resting_heart_rate", "units": "bpm", "data": [{"date": "2026-12-12", "qty": 55}]},
                {"name": "heart_rate_variability_sdnn", "units": "ms", "data": [{"date": "2026-12-12", "qty": 69}]},
                {"name": "oxygen_saturation", "units": "%", "data": [{"date": "2026-12-12", "qty": 0.98}]},
                {"name": "step_count", "units": "count", "data": [{"date": "2026-12-12", "qty": 9500}]},
            ]
        }
    }
    assert is_wearables_json_payload(apple_payload)
    apple_obs = {o.metric: o for o in load_wearables_json(apple_payload)}
    assert apple_obs["spo2_pct"].value == pytest.approx(98.0)
    assert apple_obs["hrv_rmssd_ms"].metadata.get("raw_hrv_metric") == "sdnn"
    assert apple_obs["hrv_rmssd_ms"].measurement_std == 6.0

    # 3. Oura JSON with efficiency 88 -> 0.88 and nested spo2_percentage
    oura_payload = {
        "data": [
            {
                "day": "2026-12-13",
                "average_hrv": 75,
                "lowest_heart_rate": 51,
                "efficiency": 88,
                "spo2_percentage": {"average": 97.6},
            }
        ]
    }
    assert is_wearables_json_payload(oura_payload)
    oura_obs = {o.metric: o.value for o in load_wearables_json(oura_payload)}
    assert oura_obs["sleep_efficiency"] == pytest.approx(0.88)
    assert oura_obs["spo2_pct"] == pytest.approx(97.6)
    assert oura_obs["resting_hr_bpm"] == pytest.approx(51.0)

    # Collision check: mri_anatomy_sample.json MUST NOT match wearables!
    mri_doc = json.loads((REPO_ROOT / "data" / "synthetic" / "mri_anatomy_sample.json").read_text(encoding="utf-8"))
    assert is_wearables_json_payload(mri_doc) is False

    # End-to-end TwinUpdater updates cardiovascular, neural_brain, respiratory_renal
    store = TwinStore(tmp_path / "wear_store", subject_pseudonym="SUBJ-WEAR01")
    updater = TwinUpdater(store=store)
    rep = updater.ingest_file(garmin_csv)
    assert rep.observations_ingested == 12
    assert "bio.cardiovascular" in rep.plugins_updated
    assert "bio.neural_brain" in rep.plugins_updated
    assert "bio.respiratory_renal" in rep.plugins_updated


# ==============================================================================
# F1.8 — Imaging (TotalSegmentator / NIfTI-1 / Meshes) & MoCap / sEMG Bridges
# ==============================================================================


def test_f18_totalsegmentator_cli_json_nifti1_and_meshes(tmp_path: Path) -> None:
    # 1. TotalSegmentator CLI builder & graceful missing binary handling
    cmd = build_totalsegmentator_command(
        tmp_path / "in.nii.gz", tmp_path / "out", task="total", fast=True, statistics=True
    )
    assert cmd == [
        "TotalSegmentator",
        "-i",
        str(tmp_path / "in.nii.gz"),
        "-o",
        str(tmp_path / "out"),
        "--task",
        "total",
        "--fast",
        "--statistics",
    ]
    missing = run_totalsegmentator(
        tmp_path / "in.nii.gz", tmp_path / "out", binary="nonexistent_totalseg_bin_xyz"
    )
    assert missing.available is False
    assert missing.returncode is None
    assert missing.error
    with pytest.raises(FileNotFoundError):
        run_totalsegmentator(
            tmp_path / "in.nii.gz",
            tmp_path / "out",
            binary="nonexistent_totalseg_bin_xyz",
            raise_on_missing=True,
        )
    dry = run_totalsegmentator(tmp_path / "in.nii.gz", tmp_path / "out", dry_run=True)
    assert dry.returncode is None

    # 2. TotalSegmentator statistics.json vs mri_anatomy_sample.json compatibility
    mri_sample = json.loads((REPO_ROOT / "data" / "synthetic" / "mri_anatomy_sample.json").read_text(encoding="utf-8"))
    assert is_totalsegmentator_json(mri_sample) is False
    assert is_opencap_json(mri_sample) is False

    stats_json = tmp_path / "statistics.json"
    stats_json.write_text(
        json.dumps(
            {
                "modality": "ct_existing",
                "observed_at": "2026-12-14T10:00:00Z",
                "structures": {
                    "liver": {"volume_mm3": 1500000.0, "pdff_pct": 4.2},
                    "skeletal_muscle": {"volume_mm3": 32000000.0},
                    "disc_l4_l5": {"volume_mm3": 15225.0},
                    "vertebrae_L1": {"volume_mm3": 42000.0, "intensity": 170.0},
                },
            }
        ),
        encoding="utf-8",
    )
    store = TwinStore(tmp_path / "img_store", subject_pseudonym="SUBJ-IMG001")
    updater = TwinUpdater(store=store)
    rep = updater.ingest_file(stats_json)
    assert rep.system_fidelities["musculoskeletal"] == FidelityLevel.L4.value
    obs_map = {o.metric: o.value for o in store.query_observations()}
    assert obs_map["liver_volume_ml"] == pytest.approx(1500.0)
    assert obs_map["liver_fat_pdff_pct"] == pytest.approx(4.2)
    assert obs_map["skeletal_muscle_mass_kg"] == pytest.approx(33.92, abs=0.05)
    assert obs_map["disc_area_mm2"] == pytest.approx(1450.0, abs=1.0)
    assert obs_map["lumbar_l4_l5_disc_height_mm"] == pytest.approx(10.5, abs=0.1)
    assert obs_map["bone_density_t_score"] == pytest.approx(0.5, abs=0.05)

    # 3. Pure-Python NIfTI-1 parser: little-endian uint8 .nii, big-endian int16 .nii,
    #    gzipped float32 .nii.gz with scl_slope/scl_inter, uint16, int32, and invalid header
    vox = [0] * 1000
    for i in range(100):
        vox[i] = 5  # liver -> 100 * 0.01 = 1.0 mL
    for i in range(100, 300):
        vox[i] = 100  # skeletal_muscle -> 2.0 mL
    for i in range(300, 350):
        vox[i] = 101  # disc_l4_l5 -> 0.5 mL

    nii_le = _write_synthetic_nifti1(tmp_path / "seg_le.nii", datatype=2, endian="<", voxels=vox)
    sum_le = read_nifti_label_volumes(nii_le, use_nibabel=False)
    assert sum_le.backend == "stdlib_nifti1"
    assert sum_le.header.voxel_volume_ml == pytest.approx(0.01)
    assert sum_le.label_volumes_ml["liver"] == pytest.approx(1.0)
    assert sum_le.label_volumes_ml["skeletal_muscle"] == pytest.approx(2.0)
    assert sum_le.label_volumes_ml["disc_l4_l5"] == pytest.approx(0.5)

    nii_be = _write_synthetic_nifti1(tmp_path / "seg_be.nii", datatype=4, endian=">", voxels=vox)
    sum_be = read_nifti_label_volumes(nii_be, use_nibabel=False)
    assert sum_be.header.endian == ">"
    assert sum_be.label_volumes_ml["liver"] == pytest.approx(1.0)

    # Float32 gzipped with scl_slope=2.0, scl_inter=1.0 -> raw 2.0 becomes 5.0 (liver)
    vox_f32 = [2.0 if i < 100 else -0.5 for i in range(1000)]  # -0.5 * 2 + 1 = 0 (background)
    nii_gz = _write_synthetic_nifti1(
        tmp_path / "seg_scaled.nii.gz",
        datatype=16,
        scl_slope=2.0,
        scl_inter=1.0,
        gzipped=True,
        voxels=vox_f32,
    )
    sum_gz = read_nifti_label_volumes(nii_gz, use_nibabel=False)
    assert sum_gz.label_volumes_ml["liver"] == pytest.approx(1.0)
    # Compound .nii.gz dispatch through UniversalDataNormalizer
    norm_obs = UniversalDataNormalizer().normalize_file(nii_gz, subject_pseudonym="SUBJ-IMG001")
    assert any(o.metric == "liver_volume_ml" and o.value == pytest.approx(1.0) for o in norm_obs)

    # uint16 (512) & int32 (8)
    nii_u16 = _write_synthetic_nifti1(tmp_path / "seg_u16.nii", datatype=512, voxels=vox)
    nii_i32 = _write_synthetic_nifti1(tmp_path / "seg_i32.nii", datatype=8, voxels=vox)
    assert read_nifti_label_volumes(nii_u16, use_nibabel=False).label_volumes_ml["liver"] == pytest.approx(1.0)
    assert read_nifti_label_volumes(nii_i32, use_nibabel=False).label_volumes_ml["liver"] == pytest.approx(1.0)

    # Invalid header sizeof_hdr=999
    bad_nii = _write_synthetic_nifti1(tmp_path / "bad.nii", sizeof_hdr=999, voxels=vox)
    with pytest.raises(ValueError, match="sizeof_hdr"):
        normalize_nifti_file(bad_nii, use_nibabel=False)

    # 4. Anatomical mesh discovery & TwinStore registration
    mesh_dir = tmp_path / "meshes"
    mesh_dir.mkdir()
    (mesh_dir / "liver.stl").write_bytes(b"solid liver\nendsolid\n")
    (mesh_dir / "lumbar_l4_l5_disc.glb").write_bytes(b"glTF\x02\x00\x00\x00")
    (mesh_dir / "femur_left.obj").write_text("v 0 0 0\n", encoding="utf-8")
    (mesh_dir / "notes.txt").write_text("ignore", encoding="utf-8")

    found = discover_anatomical_meshes(mesh_dir, volumes_ml={"liver": 1500.0})
    assert len(found) == 3
    assert {m["fmt"] for m in found} == {"stl", "glb", "obj"}
    register_discovered_meshes(store, mesh_dir, volumes_ml={"liver": 1500.0})
    assert len(store.list_mesh_assets()) == 3


def test_f18_mocap_opencap_c3d_and_semg_fft_fatigue(tmp_path: Path) -> None:
    # 1. OpenCap .mot in degrees and radians
    mot_deg = tmp_path / "gait_deg.mot"
    mot_deg.write_text(
        "Coordinates\nversion=1\nnRows=3\nnColumns=5\ninDegrees=yes\nendheader\n"
        "time\tknee_angle_r\tknee_angle_l\tknee_adduction_r\tlumbar_extension\n"
        "0.00\t12.0\t12.0\t1.5\t8.0\n"
        "0.50\t62.0\t60.0\t3.5\t14.0\n"
        "1.00\t15.0\t15.0\t2.0\t10.0\n",
        encoding="utf-8",
    )
    deg_obs = {o.metric: o.value for o in normalize_opencap_mot(mot_deg)}
    assert deg_obs["peak_knee_flexion_deg"] == pytest.approx(62.0)
    assert deg_obs["knee_valgus_deg"] == pytest.approx(3.5)
    assert deg_obs["lumbar_flexion_deg"] == pytest.approx(14.0)
    assert deg_obs["gait_efficiency"] > 0.9

    r = math.pi / 180.0
    mot_rad = tmp_path / "gait_rad.mot"
    mot_rad.write_text(
        "Coordinates\ninDegrees=no\nendheader\n"
        "time\tknee_angle_r\tknee_angle_l\tknee_adduction_r\tlumbar_extension\n"
        f"0.00\t{12.0*r:.6f}\t{12.0*r:.6f}\t{1.5*r:.6f}\t{8.0*r:.6f}\n"
        f"0.50\t{62.0*r:.6f}\t{60.0*r:.6f}\t{3.5*r:.6f}\t{14.0*r:.6f}\n",
        encoding="utf-8",
    )
    rad_obs = {o.metric: o.value for o in normalize_opencap_mot(mot_rad)}
    assert rad_obs["peak_knee_flexion_deg"] == pytest.approx(62.0, abs=0.05)
    assert rad_obs["knee_valgus_deg"] == pytest.approx(3.5, abs=0.05)

    bad_mot = tmp_path / "bad.mot"
    bad_mot.write_text("Coordinates\nno marker here\n", encoding="utf-8")
    with pytest.raises(ValueError, match="endheader"):
        normalize_opencap_mot(bad_mot)

    # 2. OpenCap .trc 3D marker right-angle knee geometry (exact 90.0 deg)
    trc_path = tmp_path / "squat.trc"
    trc_path.write_text(
        "PathFileType\t4\t(X/Y/Z)\tsquat.trc\n"
        "DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\n"
        "60.0\t60.0\t2\t3\tm\n"
        "Frame#\tTime\tR_Hip\t\t\tR_Knee\t\t\tR_Ankle\t\t\n"
        "\t\tX1\tY1\tZ1\tX2\tY2\tZ2\tX3\tY3\tZ3\n"
        "1\t0.000\t0.0\t1.0\t0.0\t0.0\t0.5\t0.0\t0.0\t0.0\t0.0\n"
        "2\t0.017\t0.0\t1.0\t0.0\t0.0\t0.5\t0.0\t0.5\t0.5\t0.0\n",
        encoding="utf-8",
    )
    trc_obs = {o.metric: o.value for o in normalize_opencap_trc(trc_path)}
    assert trc_obs["peak_knee_flexion_deg"] == pytest.approx(90.0, abs=0.1)
    assert 0.6 <= trc_obs["gait_efficiency"] <= 1.35

    # 3. C3D binary parser (float32, int16, and error guards)
    c3d_frames = [
        [(0.0, 1.0, 0.0), (0.0, 0.5, 0.0), (0.0, 0.0, 0.0)],
        [(0.0, 1.0, 0.0), (0.0, 0.5, 0.0), (0.5, 0.5, 0.0)],
    ]
    c3d_f32 = _write_synthetic_c3d(
        tmp_path / "trial_f32.c3d", ["R_Hip", "R_Knee", "R_Ankle"], c3d_frames, float_mode=True
    )
    parsed = parse_c3d_file(c3d_f32)
    assert parsed.labels == ("R_Hip", "R_Knee", "R_Ankle")
    assert parsed.n_frames == 2
    c3d_obs = {o.metric: o.value for o in UniversalDataNormalizer().normalize_file(c3d_f32, subject_pseudonym="SUBJ-MC001")}
    assert c3d_obs["peak_knee_flexion_deg"] == pytest.approx(90.0, abs=0.1)

    c3d_i16 = _write_synthetic_c3d(
        tmp_path / "trial_i16.c3d", ["R_Hip", "R_Knee", "R_Ankle"], c3d_frames, float_mode=False, scale_factor=0.01
    )
    i16_obs = {o.metric: o.value for o in UniversalDataNormalizer().normalize_file(c3d_i16, subject_pseudonym="SUBJ-MC001")}
    assert i16_obs["peak_knee_flexion_deg"] == pytest.approx(90.0, abs=0.2)

    bad_key = _write_synthetic_c3d(tmp_path / "bad_key.c3d", ["A"], [[(0, 0, 0)]], key=0x00)
    with pytest.raises(ValueError, match="0x50"):
        parse_c3d_file(bad_key)
    bad_proc = _write_synthetic_c3d(tmp_path / "bad_proc.c3d", ["A"], [[(0, 0, 0)]], processor_type=85)
    with pytest.raises(ValueError, match="processor type"):
        parse_c3d_file(bad_proc)
    trunc = tmp_path / "trunc.c3d"
    trunc.write_bytes(b"\x02\x50" + b"\x00" * 50)
    with pytest.raises(ValueError, match="512 bytes"):
        parse_c3d_file(trunc)

    # 4. OpenCap JSON & CSV dispatch
    oc_json = tmp_path / "opencap_angles.json"
    oc_json.write_text(
        json.dumps({"joint_angles": {"knee_angle_r": [10.0, 58.0], "knee_angle_l": [10.0, 56.0]}}),
        encoding="utf-8",
    )
    oc_csv = tmp_path / "opencap_angles.csv"
    oc_csv.write_text("time,knee_angle_r,knee_angle_l,lumbar_extension\n0.0,10,10,8\n0.5,60,58,12\n", encoding="utf-8")
    norm = UniversalDataNormalizer()
    assert any(o.metric == "peak_knee_flexion_deg" for o in norm.normalize_file(oc_json, subject_pseudonym="SUBJ-MC001"))
    assert any(o.metric == "peak_knee_flexion_deg" for o in norm.normalize_file(oc_csv, subject_pseudonym="SUBJ-MC001"))

    # 5. sEMG CSV: bilateral symmetry (~0.80) + FFT MDF fatigue shift (120 Hz -> 60 Hz)
    fs = 1000.0
    n_samples = 512
    fatigued_csv = tmp_path / "semg_fatigued.csv"
    dc_offset_csv = tmp_path / "semg_dc_offset.csv"
    control_csv = tmp_path / "semg_control.csv"
    f_lines = ["time_s,emg_quad_l,emg_quad_r"]
    dc_lines = ["time_s,emg_quad_l,emg_quad_r"]
    c_lines = ["time_s,emg_quad_l,emg_quad_r"]
    for i in range(n_samples):
        t = i / fs
        freq_f = 120.0 if i < n_samples // 2 else 60.0
        left_ac = (100.0 * math.sqrt(2.0)) * math.sin(2.0 * math.pi * freq_f * t)
        right_ac = (80.0 * math.sqrt(2.0)) * math.sin(2.0 * math.pi * freq_f * t)
        f_lines.append(f"{t:.6f},{left_ac:.4f},{right_ac:.4f}")
        # Preserve an actual +50.0 DC offset to verify DC removal before FFT MDF!
        dc_lines.append(f"{t:.6f},{50.0 + left_ac:.4f},{50.0 + right_ac:.4f}")
        left_c = (100.0 * math.sqrt(2.0)) * math.sin(2.0 * math.pi * 100.0 * t)
        right_c = (100.0 * math.sqrt(2.0)) * math.sin(2.0 * math.pi * 100.0 * t)
        c_lines.append(f"{t:.6f},{left_c:.4f},{right_c:.4f}")
    fatigued_csv.write_text("\n".join(f_lines) + "\n", encoding="utf-8")
    dc_offset_csv.write_text("\n".join(dc_lines) + "\n", encoding="utf-8")
    control_csv.write_text("\n".join(c_lines) + "\n", encoding="utf-8")

    f_obs = {o.metric: o for o in normalize_semg_csv(fatigued_csv)}
    dc_obs = {o.metric: o for o in normalize_semg_csv(dc_offset_csv)}
    c_obs = {o.metric: o for o in normalize_semg_csv(control_csv)}
    assert f_obs["semg_bilateral_symmetry"].value == pytest.approx(0.80, abs=0.02)
    assert f_obs["muscle_fatigue"].metadata["mdf_late_hz"] < f_obs["muscle_fatigue"].metadata["mdf_early_hz"]
    assert f_obs["muscle_fatigue"].value > 0.55
    assert f_obs["muscle_fatigue"].value > c_obs["muscle_fatigue"].value
    # Verify +50.0 DC offset is properly removed before FFT (same early/late MDF!)
    assert dc_obs["muscle_fatigue"].metadata["mdf_early_hz"] == pytest.approx(
        f_obs["muscle_fatigue"].metadata["mdf_early_hz"], abs=1.0
    )
    assert dc_obs["muscle_fatigue"].metadata["mdf_late_hz"] == pytest.approx(
        f_obs["muscle_fatigue"].metadata["mdf_late_hz"], abs=1.0
    )
    assert dc_obs["muscle_fatigue"].value > 0.55

    # End-to-end TwinUpdater: .mot upgrades musculoskeletal to L3 & sEMG upgrades nervous to L3
    store = TwinStore(tmp_path / "mc_store", subject_pseudonym="SUBJ-MC001")
    updater = TwinUpdater(store=store)
    r_mot = updater.ingest_file(mot_deg)
    r_emg = updater.ingest_file(fatigued_csv)
    assert r_mot.system_fidelities["musculoskeletal"] == FidelityLevel.L3.value
    assert r_emg.system_fidelities["nervous"] == FidelityLevel.L3.value


# ==============================================================================
# F1.9 — Expanded PGx & PRS VCF Genomics Engine & Strict Zero-PHI Audit
# ==============================================================================


def test_f19_vcf_pgx_prs_gt_dosage_and_strict_zero_phi(tmp_path: Path, caplog, capsys) -> None:
    # 1. Exact 2-row 8-col backward-compat check
    legacy_vcf = tmp_path / "legacy_two.vcf"
    legacy_vcf.write_text(
        "##fileformat=VCFv4.2\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
        "11\t66560624\trs1815739\tC\tT\t99\tPASS\t.\n"
        "10\t112998590\trs7903146\tC\tT\t99\tPASS\t.\n",
        encoding="utf-8",
    )
    legacy_obs = normalize_vcf_file(legacy_vcf)
    assert len(legacy_obs) == 2
    assert {o.metric: o.value for o in legacy_obs} == {
        "genetic_mps_prior": 1.08,
        "genetic_insulin_prior": 0.94,
    }

    # 2. Rich .vcf & .vcf.gz with GT:DP, PGx, PRS, missing ./., and LowQual filter
    vcf_content = (
        "##fileformat=VCFv4.2\n"
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tSNUH_RAW_SAMPLE_998877\n"
        "11\t66560624\trs1815739\tC\tT\t99\tPASS\t.\tGT:DP\t1/1:45\n"
        "10\t112998590\trs7903146\tC\tT\t99\tPASS\t.\tGT:DP\t0/1:38\n"
        "16\t53820527\trs9939609\tT\tA\t99\tPASS\t.\tGT:DP\t1/1:40\n"
        "9\t22125504\trs1333049\tG\tC\t99\tPASS\t.\tGT:DP\t1/1:42\n"
        "17\t50200388\trs1800012\tG\tT\t99\tPASS\t.\tGT:DP\t0/1:35\n"
        "7\t22727026\trs1800795\tG\tC\t99\tPASS\t.\tGT:DP\t0|1:33\n"
        "6\t108560000\trs2802292\tT\tG\t99\tPASS\t.\tGT:DP\t1/1:50\n"
        "19\t44908822\trs7412\tC\tT\t99\tPASS\t.\tGT:DP\t0/1:44\n"
        "10\t94781859\trs4244285\tG\tA\t99\tPASS\t.\tGT:DP\t0/1:41\n"
        "22\t42128945\trs3892097\tC\tT\t99\tPASS\t.\tGT:DP\t1/1:39\n"
        "12\t21178615\trs4149056\tT\tC\t99\tPASS\t.\tGT:DP\t0/1:37\n"
        "15\t74749576\trs762551\tA\tC\t99\tPASS\t.\tGT:DP\t1|1:46\n"
        "16\t31096368\trs9923231\tC\tT\t99\tPASS\t.\tGT:DP\t0/1:40\n"
        # Missing GT (./.) and failed QC (LowQual) must be skipped
        "10\t94761900\trs12248560\tC\tT\t99\tPASS\t.\tGT:DP\t./.:12\n"
        "10\t94780653\trs4986893\tG\tA\t10\tLowQual\t.\tGT:DP\t1/1:5\n"
    )
    rich_vcf = tmp_path / "rich_panel.vcf"
    rich_vcf.write_text(vcf_content, encoding="utf-8")
    rich_vcf_gz = tmp_path / "rich_panel.vcf.gz"
    with gzip.open(rich_vcf_gz, "wt", encoding="utf-8") as gz:
        gz.write(vcf_content)

    norm = UniversalDataNormalizer()
    obs_plain = norm.normalize_file(rich_vcf, subject_pseudonym="SUBJ-GEN001")
    obs_gz = norm.normalize_file(rich_vcf_gz, subject_pseudonym="SUBJ-GEN001")
    assert [(o.metric, o.value) for o in obs_plain] == [(o.metric, o.value) for o in obs_gz]

    vals = {o.metric: o.value for o in obs_plain}
    assert vals["pgx_cyp2c19_activity_score"] == pytest.approx(1.0)
    assert vals["pgx_cyp2d6_activity_score"] == pytest.approx(0.0)
    assert vals["pgx_slco1b1_activity_score"] == pytest.approx(1.5)
    assert vals["pgx_caffeine_metabolism_prior"] == pytest.approx(1.15)
    assert vals["pgx_vkorc1_sensitivity_prior"] == pytest.approx(1.25)
    assert vals["prs_cardiometabolic_prior"] > 0.0
    assert -3.0 <= vals["prs_musculoskeletal_prior"] <= 3.0
    assert vals["prs_longevity_prior"] > 0.0

    # 3. Strict Zero-PHI non-logging and persistence audit
    with caplog.at_level(logging.DEBUG):
        store = TwinStore(tmp_path / "gen_store", subject_pseudonym="SUBJ-GEN001")
        updater = TwinUpdater(store=store)
        rep = updater.ingest_file(rich_vcf)
    assert rep.observations_ingested == len(obs_plain)
    assert caplog.text == ""
    captured = capsys.readouterr()
    assert captured.out == ""
    assert captured.err == ""

    obs_json = json.dumps([{"m": o.metric, "v": o.value, "meta": o.metadata} for o in obs_plain])
    state_json = store.state_file.read_text(encoding="utf-8")
    conn = sqlite3.connect(str(store.db_file))
    try:
        db_dump = str(conn.execute("SELECT * FROM observations").fetchall())
    finally:
        conn.close()

    for blob in (obs_json, state_json, db_dump):
        assert audit_genomics_payload_privacy(blob, forbidden_sample_ids=["SNUH_RAW_SAMPLE_998877"]) == []
        for forbidden in ("SNUH_RAW_SAMPLE_998877", "rs1815739", "rs4244285", "66560624", "0/1", "1|1", "GT:DP"):
            assert forbidden not in blob


# ==============================================================================
# CLI — hwm store inspect|export|validate & hwm ingest --force
# ==============================================================================


def test_cli_store_commands_and_ingest_force(tmp_path: Path, capsys) -> None:
    store_dir = str(tmp_path / "cli_v2_store")
    sample_csv = str(REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv")

    # Validation on missing store fails cleanly with exit code 1
    assert main(["store", "validate", "--store", store_dir]) == 1
    assert "FAILED" in capsys.readouterr().out

    # First ingest succeeds with 12 observations
    assert main(["ingest", sample_csv, "--store", store_dir, "--subject", "SUBJ-CLI0001"]) == 0
    out1 = capsys.readouterr().out
    assert "Observations Parsed: 12" in out1

    # Second ingest without --force skips duplicate
    assert main(["ingest", sample_csv, "--store", store_dir]) == 0
    out2 = capsys.readouterr().out
    assert "DUPLICATE SOURCE SKIPPED" in out2
    assert "Observations Parsed: 0" in out2

    # Third ingest with --force re-assimilates
    assert main(["ingest", sample_csv, "--store", store_dir, "--force"]) == 0
    out3 = capsys.readouterr().out
    assert "Observations Parsed: 12" in out3

    # hwm store inspect (text & --json)
    assert main(["store", "inspect", "--store", store_dir, "--limit", "5"]) == 0
    inspect_out = capsys.readouterr().out
    assert "SUBJ-CLI0001" in inspect_out
    assert "Observations      : 12" in inspect_out

    assert main(["store", "inspect", "--store", store_dir, "--json"]) == 0
    inspect_json = json.loads(capsys.readouterr().out)
    assert inspect_json["subject_pseudonym"] == "SUBJ-CLI0001"
    assert inspect_json["sqlite_exists"] is True

    # hwm store validate (text & --json)
    assert main(["store", "validate", "--store", store_dir]) == 0
    assert "STORE VALIDATION PASSED" in capsys.readouterr().out
    assert main(["store", "validate", "--store", store_dir, "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["valid"] is True

    # hwm store export (snapshot & manifest to file)
    snap_out = tmp_path / "exported_snapshot.json"
    man_out = tmp_path / "exported_manifest.json"
    assert main(["store", "export", "--store", store_dir, "--out", str(snap_out)]) == 0
    assert "Exported snapshot" in capsys.readouterr().out
    assert json.loads(snap_out.read_text(encoding="utf-8"))["observations_count"] == 12

    assert main(["store", "export", "--store", store_dir, "--kind", "manifest", "--out", str(man_out)]) == 0
    assert "Exported manifest" in capsys.readouterr().out
    manifest_doc = json.loads(man_out.read_text(encoding="utf-8"))
    assert validate_against_schema(manifest_doc, "person_manifest") == []


# ==============================================================================
# Iteration 2 Hardening Regressions (All 16 Challenger Defects + Polish Items)
# ==============================================================================


def test_iter2_adapters_privacy_binary_and_routing_regressions(tmp_path: Path) -> None:
    # 1. Genomics Zero-PHI: corrupt UTF-8 VCF never leaks bytes via __cause__ or __context__,
    #    and corrupt .vcf.gz catches zlib.error cleanly as redacted ValueError.
    corrupt_vcf = tmp_path / "corrupt_stream.vcf"
    corrupt_vcf.write_bytes(
        b"##fileformat=VCFv4.2\n"
        b"#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tSAMPLE_HONGGILDONG_1990\n"
        b"chr19\t44908684\trs429358\tACGTACGTACGT\t\xff\xfe\n"
    )
    with pytest.raises(ValueError, match="redacted") as exc_info:
        normalize_vcf_file(corrupt_vcf)
    ve = exc_info.value
    assert ve.__cause__ is None
    assert ve.__context__ is None
    for leaked in ("SAMPLE_HONGGILDONG_1990", "chr19", "44908684", "rs429358", "ACGTACGTACGT"):
        assert leaked not in str(ve)
        assert leaked not in repr(ve)
        assert leaked not in repr(ve.__cause__)
        assert leaked not in repr(ve.__context__)

    corrupt_vcf_gz = tmp_path / "corrupt_deflate.vcf.gz"
    corrupt_vcf_gz.write_bytes(b"\x1f\x8b\x08\x00NOT_A_REAL_GZIP")
    with pytest.raises(ValueError, match="redacted") as gz_exc_info:
        normalize_vcf_file(corrupt_vcf_gz)
    assert gz_exc_info.value.__cause__ is None
    assert gz_exc_info.value.__context__ is None

    # 2. Imaging: corrupt/truncated .nii.gz raises ValueError (not BadGzipFile/EOFError/zlib.error)
    #    and _extract_volume_ml excludes bool values.
    bad_nii_gz = tmp_path / "not_gzip.nii.gz"
    bad_nii_gz.write_bytes(b"NOT_GZIP" * 20)
    with pytest.raises(ValueError):
        read_nifti_label_volumes(bad_nii_gz, use_nibabel=False)

    trunc_nii_gz = tmp_path / "trunc_gzip.nii.gz"
    trunc_nii_gz.write_bytes(gzip.compress(b"\x00" * 400)[:25])
    with pytest.raises(ValueError):
        read_nifti_label_volumes(trunc_nii_gz, use_nibabel=False)

    corrupt_deflate_nii = tmp_path / "corrupt_deflate.nii.gz"
    corrupt_deflate_nii.write_bytes(b"\x1f\x8b\x08\x00NOT_A_REAL_GZIP")
    with pytest.raises(ValueError):
        read_nifti_label_volumes(corrupt_deflate_nii, use_nibabel=False)

    bool_vol_obs = normalize_totalsegmentator_json(
        {"structures": {"liver": {"volume_ml": True, "pdff_pct": 5.5}}}
    )
    assert all(o.metric != "liver_volume_ml" for o in bool_vol_obs)
    assert any(o.metric == "liver_fat_pdff_pct" and o.value == pytest.approx(5.5) for o in bool_vol_obs)

    # 3. C3D: data_start_block < 2 (negative offset) and out-of-bounds offset raise ValueError.
    valid_c3d = _write_synthetic_c3d(
        tmp_path / "base_valid.c3d", ["R_Hip"], [[(0.0, 1.0, 0.0)]], float_mode=True
    )
    raw = bytearray(valid_c3d.read_bytes())
    # data_start_block is uint16 at byte offset 16 in header (block 1)
    bad_start_0 = tmp_path / "bad_start_0.c3d"
    raw_0 = bytearray(raw)
    struct.pack_into("<H", raw_0, 16, 0)
    bad_start_0.write_bytes(bytes(raw_0))
    with pytest.raises(ValueError, match="data_start_block"):
        parse_c3d_file(bad_start_0)

    bad_start_oob = tmp_path / "bad_start_oob.c3d"
    raw_oob = bytearray(raw)
    struct.pack_into("<H", raw_oob, 16, 20)  # byte offset 9728 > file size
    bad_start_oob.write_bytes(bytes(raw_oob))
    with pytest.raises(ValueError, match="data_offset"):
        parse_c3d_file(bad_start_oob)

    # 4. MoCap .trc Z-up auto-detection: trunk-only Z-up AND 90-deg knee-flexion Z-up
    rad20 = math.radians(20.0)
    dy_20 = 0.5 * math.sin(rad20)
    dz_20 = 0.5 * math.cos(rad20)

    trc_z_trunk = tmp_path / "zup_trunk_only.trc"
    trc_z_trunk.write_text(
        "PathFileType\t4\t(X/Y/Z)\tzup_trunk_only.trc\n"
        "DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\n"
        "60.0\t60.0\t2\t2\tm\n"
        "Frame#\tTime\tPelvis\t\t\tC7\t\t\n"
        "\t\tX1\tY1\tZ1\tX2\tY2\tZ2\n"
        f"1\t0.000\t0.0\t0.0\t1.0\t0.0\t0.0\t1.5\n"
        f"2\t0.017\t0.0\t0.0\t1.0\t0.0\t{dy_20:.6f}\t{1.0 + dz_20:.6f}\n",
        encoding="utf-8",
    )
    z_trunk_obs = {o.metric: o.value for o in normalize_opencap_trc(trc_z_trunk)}
    assert z_trunk_obs["lumbar_flexion_deg"] == pytest.approx(20.0, abs=0.2)

    trc_z_knee90 = tmp_path / "zup_knee90.trc"
    trc_z_knee90.write_text(
        "PathFileType\t4\t(X/Y/Z)\tzup_knee90.trc\n"
        "DataRate\tCameraRate\tNumFrames\tNumMarkers\tUnits\n"
        "60.0\t60.0\t1\t5\tm\n"
        "Frame#\tTime\tR_Hip\t\t\tR_Knee\t\t\tR_Ankle\t\t\tPelvis\t\t\tC7\t\t\n"
        "\t\tX1\tY1\tZ1\tX2\tY2\tZ2\tX3\tY3\tZ3\tX4\tY4\tZ4\tX5\tY5\tZ5\n"
        f"1\t0.000\t0.0\t0.0\t1.0\t0.0\t0.0\t0.5\t0.0\t0.5\t0.5\t0.0\t0.0\t1.0\t0.0\t{dy_20:.6f}\t{1.0 + dz_20:.6f}\n",
        encoding="utf-8",
    )
    z_knee_obs = {o.metric: o.value for o in normalize_opencap_trc(trc_z_knee90)}
    assert z_knee_obs["peak_knee_flexion_deg"] == pytest.approx(90.0, abs=0.2)
    assert z_knee_obs["lumbar_flexion_deg"] == pytest.approx(20.0, abs=0.2)

    # 5. Wearables: asleep_minutes > in_bed_minutes clamps directly to 1.0 (not 0.0102)
    overlap_obs = {
        o.metric: o.value
        for o in load_wearables_json({"date": "2026-12-05", "asleep_minutes": 490, "in_bed_minutes": 480})
    }
    assert overlap_obs["sleep_efficiency"] == pytest.approx(1.0)
    sec_overlap_obs = {
        o.metric: o.value
        for o in load_wearables_json({"date": "2026-12-05", "sleep_time_seconds": 30000, "awake_sleep_seconds": -500})
    }
    assert sec_overlap_obs["sleep_efficiency"] == pytest.approx(1.0)

    # 6. Wearables: deterministic key precedence across PYTHONHASHSEED values
    probe_code = (
        "import json; "
        "from human_worldmodel.ingestion.wearables_adapter import load_wearables_json; "
        "p = {'date': '2026-12-01', 'hrv_rmssd_ms': 68.0, 'hrv_sdnn_ms': 42.0, "
        "'sleep_efficiency': 0.91, 'efficiency': 0.75}; "
        "obs = {o.metric: o.value for o in load_wearables_json(p)}; "
        "print(json.dumps(obs, sort_keys=True))"
    )
    outputs = []
    for seed in ("1", "42", "999"):
        env = dict(os.environ, PYTHONHASHSEED=seed)
        proc = subprocess.run(
            [sys.executable, "-c", probe_code],
            capture_output=True,
            text=True,
            check=True,
            env=env,
        )
        outputs.append(json.loads(proc.stdout.strip()))
    assert all(out == {"hrv_rmssd_ms": 68.0, "sleep_efficiency": 0.91} for out in outputs)

    # 7. Mixed flat clinical checkup JSON is NOT hijacked by wearables adapter
    mixed_payload = {
        "observed_at": "2026-12-10T08:00:00Z",
        "resting_hr_bpm": 58,
        "fasting_glucose_mg_dl": 92,
        "ldl_mg_dl": 95,
        "alt_u_l": 20,
    }
    assert not is_wearables_json_payload(mixed_payload)
    mixed_obs = {
        o.metric: o.value
        for o in UniversalDataNormalizer().normalize_json_payload(
            mixed_payload, subject_pseudonym="SUBJ-MIX001"
        )
    }
    assert mixed_obs == {
        "resting_hr_bpm": 58.0,
        "fasting_glucose_mg_dl": 92.0,
        "ldl_mg_dl": 95.0,
        "alt_u_l": 20.0,
    }

    # 8. OMOP _parse_optional_int handles 'inf'/'-inf' without OverflowError
    omop_inf_payload = [
        {
            "measurement_concept_id": "inf",
            "measurement_source_value": "2345-7",
            "measurement_datetime": "2026-12-10T08:00:00Z",
            "value_as_number": 94.0,
            "unit_concept_id": "-inf",
            "unit_source_value": "mg/dL",
        }
    ]
    omop_inf_obs = parse_omop_measurement_json(omop_inf_payload, subject_pseudonym="SUBJ-INF001")
    assert len(omop_inf_obs) == 1
    assert omop_inf_obs[0].metric == "fasting_glucose_mg_dl"


def test_iter2_schema_store_and_cli_regressions(tmp_path: Path, capsys) -> None:
    # 1. HIGH-1: ECMA-262 $ -> \Z rejects trailing newline in pattern, preserving \$ and [$]
    trailing_nl_doc = {
        "schema_version": "1.0.0",
        "subject_pseudonym": "SUBJ-123456\n",
        "coordinate_frame": "subject_ras_v1",
        "created_at": "2026-07-01T00:00:00Z",
        "modalities": [
            {
                "modality_id": "m1",
                "category": "mri",
                "standard": "DICOM",
                "acquired_at": "2026-07-01T00:00:00Z",
                "sha256": ("a" * 64) + "\n",
                "deidentified": True,
            }
        ],
    }
    errs = validate_against_schema(trailing_nl_doc, "person_manifest")
    assert any("subject_pseudonym" in e for e in errs)
    assert any("sha256" in e for e in errs)

    assert validate_instance("$42", {"type": "string", "pattern": r"^\$[0-9]+$"}) == []
    assert validate_instance("$42\n", {"type": "string", "pattern": r"^\$[0-9]+$"}) != []
    assert validate_instance("a$b", {"type": "string", "pattern": r"^[a-z$]+$"}) == []
    assert validate_instance("a$b\n", {"type": "string", "pattern": r"^[a-z$]+$"}) != []
    assert validate_instance("foo\\", {"type": "string", "pattern": r"^foo\\$"}) == []
    assert validate_instance("foo\\\n", {"type": "string", "pattern": r"^foo\\$"}) != []

    # 2. HIGH-2: Corrupt SQLite returns structured errors from validate() & CLI --json (no crash)
    corrupt_dir = tmp_path / "corrupt_sqlite_store"
    s_good = TwinStore(corrupt_dir, subject_pseudonym="SUBJ-CORR001")
    s_good.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 93.0, "mg/dL", "blood_lab", "2026-07-01T08:00:00Z", "snuh_ehr")],
        source_name="good.json",
        source_sha256="a" * 64,
    )
    s_good.save()
    (corrupt_dir / "twin_store.sqlite").write_bytes(b"NOT A SQLITE DATABASE AT ALL!!!")

    val_errs = TwinStore(corrupt_dir).validate()
    assert val_errs and any("[sqlite]" in e for e in val_errs)
    assert main(["store", "validate", "--store", str(corrupt_dir), "--json"]) == 1
    cli_val_json = json.loads(capsys.readouterr().out)
    assert cli_val_json["valid"] is False
    assert any("[sqlite]" in e for e in cli_val_json["errors"])

    # Also works when twin_state.json is absent (corrupt SQLite only)
    (corrupt_dir / "twin_state.json").unlink()
    val_errs_only_db = TwinStore(corrupt_dir).validate()
    assert val_errs_only_db and any("[sqlite]" in e for e in val_errs_only_db)

    # 3. MEDIUM-1: Pseudonym override refreshes updated_at & keeps single-subject manifest row
    override_dir = tmp_path / "override_store"
    s1 = TwinStore(override_dir, subject_pseudonym="SUBJ-FIRST001")
    s1.save()
    ts1 = s1.data["updated_at"]
    s2 = TwinStore(override_dir, subject_pseudonym="SUBJ-SECOND02")
    s2.save()
    assert s2.data["updated_at"] >= ts1
    conn = sqlite3.connect(str(override_dir / "twin_store.sqlite"))
    try:
        manifest_rows = conn.execute("SELECT subject_pseudonym FROM subject_manifest").fetchall()
    finally:
        conn.close()
    assert manifest_rows == [("SUBJ-SECOND02",)]
    (override_dir / "twin_state.json").unlink()
    assert TwinStore(override_dir).subject_pseudonym == "SUBJ-SECOND02"

    # 4. MEDIUM-2: Direct SQLite writes without save() keep pseudonym & consistent inspect counts
    nosave_dir = tmp_path / "nosave_store"
    s_ns = TwinStore(nosave_dir, subject_pseudonym="SUBJ-NOSAVE99")
    s_ns.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 91.0, "mg/dL", "blood_lab", "2026-07-02T08:00:00Z", "snuh_ehr")],
        source_name="direct.json",
        source_sha256="b" * 64,
    )
    assert TwinStore(nosave_dir).subject_pseudonym == "SUBJ-NOSAVE99"

    drift_dir = tmp_path / "drift_store"
    s_dr = TwinStore(drift_dir, subject_pseudonym="SUBJ-DRIFT001")
    s_dr.save()
    s_dr.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 94.0, "mg/dL", "blood_lab", "2026-07-03T08:00:00Z", "snuh_ehr")],
        source_name="direct2.json",
        source_sha256="c" * 64,
    )
    assert main(["store", "inspect", "--store", str(drift_dir), "--json"]) == 0
    drift_inspect = json.loads(capsys.readouterr().out)
    assert drift_inspect["observations_count"] == 1
    assert drift_inspect["sources_count"] == 1

    # 5. MEDIUM-3: Invalid observed_at string ("not-a-date") is caught by validate()
    baddt_dir = tmp_path / "baddt_store"
    s_dt = TwinStore(baddt_dir, subject_pseudonym="SUBJ-BADDT001")
    s_dt.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "not-a-date", "snuh_ehr")],
        source_name="bad_dt.json",
        source_sha256="d" * 64,
    )
    s_dt.save()
    dt_errs = s_dt.validate()
    assert dt_errs and any("date-time" in e for e in dt_errs)

    # 6. MEDIUM-4: Non-finite obs.value (NaN/Inf) raises ValueError instead of silent drop
    nan_dir = tmp_path / "nan_store"
    s_nan = TwinStore(nan_dir, subject_pseudonym="SUBJ-NAN0001")
    with pytest.raises(ValueError, match="Non-finite"):
        s_nan.append_observations(
            [NormalizedObservation("fasting_glucose_mg_dl", float("nan"), "mg/dL", "blood_lab", "2026-07-05T08:00:00Z", "snuh_ehr")],
            source_name="nan.json",
            source_sha256="e" * 64,
        )
    with pytest.raises(ValueError, match="Non-finite"):
        s_nan.append_observations(
            [NormalizedObservation("fasting_glucose_mg_dl", float("inf"), "mg/dL", "blood_lab", "2026-07-05T08:00:00Z", "snuh_ehr")],
            source_name="inf.json",
            source_sha256="f" * 64,
        )
    assert s_nan.query_observations() == []

    # 7. MEDIUM-5: Legacy JSON-only query_vvuq_residuals(limit=0) returns []
    lim0_dir = tmp_path / "lim0_store"
    s_lim = TwinStore(lim0_dir, subject_pseudonym="SUBJ-LIM0001")
    s_lim.record_vvuq_residual("2026-07-01T08:00:00Z", "fasting_glucose_mg_dl", 90.0, 92.0)
    s_lim.record_vvuq_residual("2026-07-02T08:00:00Z", "fasting_glucose_mg_dl", 91.0, 93.0)
    s_lim.save()
    (lim0_dir / "twin_store.sqlite").unlink()
    assert TwinStore(lim0_dir).query_vvuq_residuals(limit=0) == []
    assert TwinStore(lim0_dir).query_state_history(limit=0) == []

    # 8. LOW-1: UTC-equivalent timestamps (Z vs +09:00) deduplicate cleanly
    tz_dir = tmp_path / "tz_dedup_store"
    s_tz = TwinStore(tz_dir, subject_pseudonym="SUBJ-TZD0001")
    n1 = s_tz.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 96.0, "mg/dL", "blood_lab", "2026-07-04T00:00:00Z", "snuh_ehr")],
        source_name="utc.json",
        source_sha256="1" * 64,
    )
    n2 = s_tz.append_observations(
        [NormalizedObservation("fasting_glucose_mg_dl", 96.0, "mg/dL", "blood_lab", "2026-07-04T09:00:00+09:00", "snuh_ehr")],
        source_name="kst.json",
        source_sha256="2" * 64,
    )
    assert n1 == 1
    assert n2 == 0
    assert len(s_tz.query_observations()) == 1

    # 9. LOW-2: Non-numeric reference_low/reference_high reports clean schema validation error
    ref_dir = tmp_path / "bad_ref_store"
    s_ref = TwinStore(ref_dir, subject_pseudonym="SUBJ-REF0001")
    s_ref.append_observations(
        [
            NormalizedObservation(
                "fasting_glucose_mg_dl",
                95.0,
                "mg/dL",
                "blood_lab",
                "2026-07-06T08:00:00Z",
                "snuh_ehr",
                metadata={"reference_low": "not-a-number", "reference_high": True},
            )
        ],
        source_name="bad_ref.json",
        source_sha256="3" * 64,
    )
    s_ref.save()
    ref_errs = s_ref.validate()
    assert ref_errs and any("reference_low" in e for e in ref_errs)
    assert any("reference_high" in e for e in ref_errs)

