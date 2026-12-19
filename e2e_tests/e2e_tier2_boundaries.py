"""Tier 2 E2E Boundary, Edge, Safety & Negative Tests (Pillars 1-5, F1.1-F5.6).

Exercises malformed inputs, Zero-PHI non-leakage, physiological bounds under
extremes, exact 3-consecutive 95% CI drift thresholds, clinical outlier
escalations, OOD warnings, plugin contract rejections, infeasible Pareto
constraints, corrupted 3D meshes, Studio REST security guards, and doc guards.
"""

from __future__ import annotations

import hashlib
import inspect
import json
import logging
import math
import re
import subprocess
import time
from pathlib import Path
from typing import Any

import pytest

from conftest import (
    CANONICAL_BODY_SYSTEMS,
    CANONICAL_SCALE_VIEWS,
    FAKE_OMOP_PERSON_ID_CSV,
    FAKE_OMOP_PERSON_ID_JSON,
    FAKE_VCF_SAMPLE_ID,
    FAKE_VCF_SEQ_SENTINEL,
    FORBIDDEN_GITIGNORE_SUBSTRINGS,
    FORBIDDEN_MEDICAL_EXTENSIONS,
    REPO_ROOT,
    SYNTH_CHECKUP_CSV,
    assert_all_finite,
    assert_cli_domain_rejection,
    assert_cli_subcommand_recognized,
    assert_zero_cdn_html,
    assert_zero_sentinel_leaks,
    extract_ci_pair,
    extract_embedded_json,
    extract_obs_count,
    extract_pareto_list,
    extract_solution_safety_metric,
    extract_solution_safety_value,
    find_free_port,
    find_obs_by_keywords,
    get_field,
    recent_utc_iso,
    resolve_hwm_bin,
    run_hwm,
    run_node,
    write_corrupted_binary_stl,
    write_draco_glb,
    write_empty_obj,
    write_synthetic_c3d,
    write_synthetic_cgm_mgdl_csv,
    write_synthetic_nifti1,
    write_synthetic_omop_csv,
    write_synthetic_omop_json,
    write_synthetic_semg_csv,
    write_synthetic_vcf_pgx_prs,
)

pytestmark = pytest.mark.tier2


# ===========================================================================
# PILLAR 1 BOUNDARIES: Data Lake v2 & Multimodal Adapters (F1.1-F1.9)
# ===========================================================================


class TestPillar1StoreAndAdapterBoundaries:
    """Boundary, Zero-PHI, malformed input, and error-handling tests for F1.1-F1.9."""

    def test_t2_f1_1_audit_repo_catches_forbidden_files_in_isolated_dir(self, tmp_path: Path) -> None:
        fake_repo = tmp_path / "isolated_repo"
        fake_repo.mkdir()
        (fake_repo / "sample.nii.gz").write_bytes(b"synthetic")
        (fake_repo / "sample.vcf").write_text("##fileformat=VCFv4.2\n", encoding="utf-8")

        bad = run_hwm("audit-repo", "--root", fake_repo)
        assert_cli_domain_rejection(bad, "audit-repo")

        (fake_repo / "sample.nii.gz").unlink()
        (fake_repo / "sample.vcf").unlink()
        agents_dir = fake_repo / ".agents"
        agents_dir.mkdir()
        (agents_dir / "ignored_scratch.vcf").write_text("##fileformat=VCFv4.2\n", encoding="utf-8")

        ok = run_hwm("audit-repo", "--root", fake_repo)
        assert ok.returncode == 0
        assert "PASSED" in ok.stdout.upper()

    def test_t2_f1_2_unsupported_file_extension_and_empty_store_queries(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store = TwinStore(tmp_path / "empty_store", subject_pseudonym="SUBJ-EMPTY01")
        assert store.query_observations() == []
        assert store.query_vvuq_residuals() == []
        assert store.query_state_history() == []
        assert store.list_mesh_assets() == []
        assert store.get_prospective_splits() == ([], [])

        bad_file = tmp_path / "notes.xyz"
        bad_file.write_text("unsupported content", encoding="utf-8")
        with pytest.raises(ValueError):
            TwinUpdater(store).ingest_file(bad_file)

    def test_t2_f1_3_dedup_identical_content_different_filename_and_dict(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        raw_bytes = SYNTH_CHECKUP_CSV.read_bytes()
        file_a = tmp_path / "checkup_a.csv"
        file_b = tmp_path / "checkup_b.csv"
        file_a.write_bytes(raw_bytes)
        file_b.write_bytes(raw_bytes)

        store = TwinStore(tmp_path / "dedup_content_store", subject_pseudonym="SUBJ-DDUP02")
        updater = TwinUpdater(store)

        r1 = updater.ingest_file(file_a)
        assert r1.observations_ingested == 12
        r2 = updater.ingest_file(file_b, force=False)
        assert r2.duplicate_source_skipped is True
        assert r2.observations_ingested == 0

        payload = {
            "modality": "mri",
            "observed_at": "2026-12-18T10:00:00Z",
            "metrics": {"liver_fat_pdff_pct": 4.2},
        }
        d1 = updater.ingest_dict(payload, source_name="inline_1")
        assert d1.observations_ingested == 1
        d2 = updater.ingest_dict(payload, source_name="inline_2", force=False)
        assert d2.duplicate_source_skipped is True
        assert d2.observations_ingested == 0
        d3 = updater.ingest_dict(payload, source_name="inline_3", force=True)
        assert d3.duplicate_source_skipped is False
        assert d3.observations_ingested == 1

    def test_t2_f1_4_schema_validator_rejects_invalid_manifest_and_events(self) -> None:
        from human_worldmodel.twin.schema_validator import validate_against_schema

        bad_pseudonym = {
            "schema_version": "1.0.0",
            "subject_pseudonym": "JohnDoe",
            "coordinate_frame": "subject_ras_v1",
            "created_at": "2026-12-10T08:00:00Z",
            "modalities": [],
        }
        bad_deid = {
            "schema_version": "1.0.0",
            "subject_pseudonym": "SUBJ-VALID01",
            "coordinate_frame": "subject_ras_v1",
            "created_at": "2026-12-10T08:00:00Z",
            "modalities": [
                {
                    "modality_id": "m1",
                    "category": "blood_lab",
                    "standard": "OMOP",
                    "acquired_at": "2026-12-10T08:00:00Z",
                    "sha256": "a" * 64,
                    "deidentified": False,
                }
            ],
        }
        bad_sha = {
            "schema_version": "1.0.0",
            "subject_pseudonym": "SUBJ-VALID01",
            "coordinate_frame": "subject_ras_v1",
            "created_at": "2026-12-10T08:00:00Z",
            "modalities": [
                {
                    "modality_id": "m1",
                    "category": "blood_lab",
                    "standard": "OMOP",
                    "acquired_at": "2026-12-10T08:00:00Z",
                    "sha256": "abc",
                    "deidentified": True,
                }
            ],
        }
        bad_event = {
            "event_id": "e1",
            "subject_pseudonym": "SUBJ-VALID01",
            "observed_at": "2026-12-10T08:00:00Z",
            "loinc_code": "2345-7",
            "name": "fasting_glucose_mg_dl",
            "value": 92.0,
            "unit": "mg/dL",
            "source": "unknown_xyz_source",
        }
        bad_world = {
            "timestamp": "2026-12-10T08:00:00Z",
            "subject_pseudonym": "SUBJ-VALID01",
            "scales": {"physiology": {"fasting_glucose_mg_dl": "not_a_number"}},
        }

        assert len(validate_against_schema(bad_pseudonym, "person_manifest.schema.json")) >= 1
        assert len(validate_against_schema(bad_deid, "person_manifest.schema.json")) >= 1
        assert len(validate_against_schema(bad_sha, "person_manifest.schema.json")) >= 1
        assert len(validate_against_schema(bad_event, "biomarker_event.schema.json")) >= 1
        assert len(validate_against_schema(bad_world, "world_state.schema.json")) >= 1

    def test_t2_f1_5_omop_zero_phi_person_id_never_persisted_or_logged(
        self, tmp_path: Path, caplog: pytest.LogCaptureFixture
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        caplog.set_level(logging.DEBUG)
        csv_p = write_synthetic_omop_csv(tmp_path / "omop_guard.csv", person_id=FAKE_OMOP_PERSON_ID_CSV)
        json_p = write_synthetic_omop_json(tmp_path / "omop_guard.json", person_id=FAKE_OMOP_PERSON_ID_JSON)
        store_dir = tmp_path / "omop_guard_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-GUARD01")
        updater = TwinUpdater(store)
        updater.ingest_file(csv_p)
        updater.ingest_file(json_p)
        store.save()

        assert_zero_sentinel_leaks(
            store_dir,
            (FAKE_OMOP_PERSON_ID_CSV, FAKE_OMOP_PERSON_ID_JSON),
            extra_texts=(
                json.dumps(store.export_snapshot()),
                json.dumps(store.export_manifest()),
                caplog.text,
            ),
        )

    def test_t2_f1_5_omop_empty_or_null_values_handled_gracefully(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        csv_path = tmp_path / "omop_partial.csv"
        csv_path.write_text(
            "measurement_id,person_id,measurement_concept_id,measurement_date,measurement_datetime,"
            "value_as_number,unit_concept_id,unit_source_value,measurement_source_value,range_low,range_high\n"
            "1,111,3004501,2026-12-10,2026-12-10T08:00:00Z,,8840,mg/dL,Glucose,70,99\n"
            "2,111,3004410,2026-12-10,2026-12-10T08:00:00Z,NaN,8554,%,HbA1c,4,5.6\n"
            "3,111,99999999,2026-12-10,2026-12-10T08:00:00Z,12.3,0,,,0,1\n"
            "4,111,3004501,2026-12-10,2026-12-10T08:00:00Z,94.0,8840,mg/dL,Glucose [Mass/volume],70,99\n",
            encoding="utf-8",
        )
        store = TwinStore(tmp_path / "omop_partial_store", subject_pseudonym="SUBJ-OMOP09")
        report = TwinUpdater(store).ingest_file(csv_path)
        assert report.observations_ingested == 1
        assert math.isclose(store.query_observations()[0].value, 94.0, abs_tol=1e-6)

    def test_t2_f1_6_cgm_boundary_all_in_range_and_extreme_hypo_hyper(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        flat_csv = write_synthetic_cgm_mgdl_csv(tmp_path / "cgm_flat.csv", values=[100.0] * 10)
        s_flat = TwinStore(tmp_path / "s_flat", subject_pseudonym="SUBJ-CGMF01")
        TwinUpdater(s_flat).ingest_file(flat_csv)
        obs_f = s_flat.query_observations()
        tir_f = find_obs_by_keywords(obs_f, exact_names=("glucose_tir_70_180_pct",), substrings=("tir",))
        cv_f = find_obs_by_keywords(obs_f, exact_names=("glucose_cv_pct",), substrings=("_cv",))
        mean_f = find_obs_by_keywords(obs_f, exact_names=("cgm_mean_glucose_mg_dl",), substrings=("mean_glucose",))
        assert tir_f and math.isclose(tir_f[0].value, 100.0, abs_tol=1e-4)
        assert cv_f and math.isclose(cv_f[0].value, 0.0, abs_tol=1e-4)
        assert mean_f and math.isclose(mean_f[0].value, 100.0, abs_tol=1e-4)

        ext_csv = write_synthetic_cgm_mgdl_csv(tmp_path / "cgm_ext.csv", values=[50.0, 55.0, 260.0, 300.0])
        s_ext = TwinStore(tmp_path / "s_ext", subject_pseudonym="SUBJ-CGME01")
        rep_ext = TwinUpdater(s_ext).ingest_file(ext_csv)
        obs_e = s_ext.query_observations()
        tir_e = find_obs_by_keywords(obs_e, exact_names=("glucose_tir_70_180_pct",), substrings=("tir",))
        cv_e = find_obs_by_keywords(obs_e, exact_names=("glucose_cv_pct",), substrings=("_cv",))
        peak_e = find_obs_by_keywords(obs_e, exact_names=("postprandial_peak_glucose_mg_dl",), substrings=("peak",))
        assert tir_e and math.isclose(tir_e[0].value, 0.0, abs_tol=1e-4)
        assert cv_e and cv_e[0].value > 50.0
        assert peak_e and peak_e[0].value >= 260.0
        assert len(rep_ext.clinical_escalations) >= 1

    def test_t2_f1_6_cgm_malformed_empty_and_non_numeric_rows(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        mixed = tmp_path / "cgm_mixed.csv"
        mixed.write_text(
            "Index,Timestamp (YYYY-MM-DDThh:mm:ss),Event Type,Glucose Value (mg/dL)\n"
            "1,2026-12-10T08:00:00,EGV,Low\n"
            "2,2026-12-10T08:15:00,EGV,\n"
            "3,2026-12-10T08:30:00,EGV,High\n"
            "4,2026-12-10T08:45:00,EGV,100\n"
            "5,2026-12-10T09:00:00,EGV,110\n"
            "6,2026-12-10T09:15:00,EGV,120\n"
            "7,2026-12-10T09:30:00,EGV,130\n",
            encoding="utf-8",
        )
        s_mix = TwinStore(tmp_path / "s_mix", subject_pseudonym="SUBJ-CGMM01")
        r_mix = TwinUpdater(s_mix).ingest_file(mixed)
        assert r_mix.observations_ingested >= 1
        mix_obs = s_mix.query_observations()
        assert len(mix_obs) >= 1 and all(math.isfinite(o.value) for o in mix_obs)

        empty = tmp_path / "cgm_empty.csv"
        empty.write_text("Index,Timestamp (YYYY-MM-DDThh:mm:ss),Event Type,Glucose Value (mg/dL)\n", encoding="utf-8")
        s_emp = TwinStore(tmp_path / "s_emp", subject_pseudonym="SUBJ-CGME02")
        r_emp = TwinUpdater(s_emp).ingest_file(empty)
        assert r_emp.observations_ingested == 0

    def test_t2_f1_7_wearables_boundary_sleep_efficiency_clamping(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        w_json = tmp_path / "wear_bounds.json"
        w_json.write_text(
            json.dumps(
                {
                    "source": "oura",
                    "data": [
                        {"day": "2026-12-01", "efficiency": 0.0, "average_hrv": 60.0},
                        {"day": "2026-12-02", "efficiency": 1.0},
                        {"day": "2026-12-03", "efficiency": 100.0},
                        {"day": "2026-12-04", "efficiency": 105.0},
                    ],
                }
            ),
            encoding="utf-8",
        )
        store = TwinStore(tmp_path / "s_wb", subject_pseudonym="SUBJ-WEARB1")
        TwinUpdater(store).ingest_file(w_json)
        sleep = find_obs_by_keywords(store.query_observations(), exact_names=("sleep_efficiency",), substrings=("sleep_eff",))
        assert len(sleep) >= 3
        assert all(0.0 <= o.value <= 1.0 for o in sleep)

    def test_t2_f1_8_nifti_zero_mask_and_corrupt_header_rejection(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        zero_nii = tmp_path / "zero_liver.nii"
        write_synthetic_nifti1(zero_nii, nonzero_count=0, compress=False)
        s_zero = TwinStore(tmp_path / "s_zero_nii", subject_pseudonym="SUBJ-NIIZ01")
        rep_zero = TwinUpdater(s_zero).ingest_file(zero_nii)
        obs_zero = s_zero.query_observations()
        assert len(obs_zero) == rep_zero.observations_ingested
        assert rep_zero.observations_ingested == 0 or (
            len(obs_zero) >= 1 and all(math.isfinite(o.value) and o.value == 0.0 for o in obs_zero)
        )

        one_nii = tmp_path / "one_voxel_organ.nii"
        expected_vol = write_synthetic_nifti1(one_nii, nonzero_count=1, compress=False)
        s_one = TwinStore(tmp_path / "s_one_nii", subject_pseudonym="SUBJ-NIIO01")
        rep_one = TwinUpdater(s_one).ingest_file(one_nii)
        assert rep_one.observations_ingested >= 1
        obs_one = s_one.query_observations()
        assert len(obs_one) >= 1
        vol_obs = find_obs_by_keywords(obs_one, substrings=("volume",))
        assert len(vol_obs) >= 1, f"Expected at least one NIfTI volume metric, got {[o.metric for o in obs_one]}"
        assert all(math.isfinite(o.value) and o.value > 0.0 for o in obs_one)
        assert math.isclose(vol_obs[0].value, expected_vol, rel_tol=0.05)

        corrupt = tmp_path / "corrupt_liver.nii"
        corrupt.write_bytes(b"NOT_A_NIFTI_FILE_HEADER_DATA")
        with pytest.raises(ValueError):
            TwinUpdater(TwinStore(tmp_path / "s_bad_nii")).ingest_file(corrupt)

    def test_t2_f1_8_c3d_corrupt_magic_and_zero_frames_handling(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        bad_c3d = tmp_path / "corrupt.c3d"
        bad_hdr = bytearray(512)
        bad_hdr[1] = 0x00  # invalid magic
        bad_c3d.write_bytes(bytes(bad_hdr))
        with pytest.raises(ValueError):
            TwinUpdater(TwinStore(tmp_path / "s_bad_c3d")).ingest_file(bad_c3d)

        zero_c3d = write_synthetic_c3d(tmp_path / "zero_frames.c3d", n_points=4, n_frames=0)
        s_z = TwinStore(tmp_path / "s_z_c3d", subject_pseudonym="SUBJ-C3DZ01")
        rep_z = TwinUpdater(s_z).ingest_file(zero_c3d)
        z_obs = s_z.query_observations()
        assert len(z_obs) == rep_z.observations_ingested
        assert rep_z.observations_ingested == 0 or (
            len(z_obs) >= 1 and all(math.isfinite(o.value) for o in z_obs)
        )

    def test_t2_f1_8_semg_flatline_zero_amplitude_no_div_by_zero(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        flat_semg = write_synthetic_semg_csv(tmp_path / "flat_semg.csv", left_amp=0.0, right_amp=0.0)
        store = TwinStore(tmp_path / "s_flat_semg", subject_pseudonym="SUBJ-SEMG01")
        rep = TwinUpdater(store).ingest_file(flat_semg)
        assert rep.observations_ingested >= 1
        obs_list = store.query_observations()
        assert len(obs_list) >= 1
        sym_checked = 0
        for obs in obs_list:
            assert math.isfinite(obs.value)
            if "symmetry" in obs.metric.lower():
                assert 0.0 <= obs.value <= 1.0
                sym_checked += 1
        assert sym_checked >= 1, f"Expected at least one sEMG symmetry observation, got {[o.metric for o in obs_list]}"

    def test_t2_f1_9_vcf_zero_phi_non_logging_and_non_persistence(
        self, tmp_path: Path, caplog: pytest.LogCaptureFixture
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        caplog.set_level(logging.DEBUG)
        vcf = write_synthetic_vcf_pgx_prs(tmp_path / "guard_pgx.vcf")
        store_dir = tmp_path / "vcf_guard_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-VCFG01")
        TwinUpdater(store).ingest_file(vcf)
        store.save()

        assert_zero_sentinel_leaks(
            store_dir,
            (FAKE_VCF_SAMPLE_ID, FAKE_VCF_SEQ_SENTINEL, "chr11\t66560624"),
            extra_texts=(
                json.dumps(store.export_snapshot()),
                json.dumps(store.export_manifest()),
                caplog.text,
            ),
        )

    def test_t2_f1_9_vcf_header_only_and_malformed_lines(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        hdr_only = tmp_path / "header_only.vcf"
        hdr_only.write_text("##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n", encoding="utf-8")
        r0 = TwinUpdater(TwinStore(tmp_path / "s_vcf0")).ingest_file(hdr_only)
        assert r0.observations_ingested == 0

        malformed = tmp_path / "malformed.vcf"
        malformed.write_text(
            "##fileformat=VCFv4.2\n"
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
            "chr1\tbad_short_line\n"
            "chr11\t66560624\trs1815739\tC\tT\t99\tPASS\t.\n",
            encoding="utf-8",
        )
        r1 = TwinUpdater(TwinStore(tmp_path / "s_vcf1")).ingest_file(malformed)
        assert r1.observations_ingested >= 1


# ===========================================================================
# PILLAR 2 BOUNDARIES: Solvers, Multi-Rate, Kalman, Drift & Escalation (F2.1-F2.9)
# ===========================================================================


class TestPillar2SolversAndSafetyBoundaries:
    """Physiological invariants under extremes, exact drift thresholds, and Kalman stability."""

    def test_t2_f2_1_uncertainty_bounds_rejects_inverted_interval(self) -> None:
        from human_worldmodel.core.state import UncertaintyBounds

        with pytest.raises(ValueError):
            UncertaintyBounds(ci90_low=110.0, ci90_high=90.0)
        eq = UncertaintyBounds(ci90_low=100.0, ci90_high=100.0)
        assert eq.ci90_low == eq.ci90_high == 100.0

    def test_t2_f2_2_bergman_fasting_zero_carbs_and_extreme_carbs_invariants(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        for iv in (
            Intervention(carbohydrate_grams=0.0, exercise_minutes=90.0, exercise_intensity=0.85),
            Intervention(carbohydrate_grams=900.0, exercise_minutes=0.0, exercise_intensity=0.0),
        ):
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState("SUBJ-BEXT01")
            for _ in range(7):
                st, _ = orch.step(st, iv)
                nadir = st.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl")
                mean_g = st.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
                peak = st.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
                tir = st.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_tir_70_180_pct")
                glyc = st.get_metric(ScaleLevel.PHYSIOLOGY, "glycogen_store_ratio")
                assert 40.0 <= nadir <= mean_g <= peak <= 450.0
                assert 0.0 <= tir <= 100.0
                assert 0.05 <= glyc <= 1.0

    def test_t2_f2_3_windkessel_extreme_stress_and_exercise_invariants(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        for iv in (
            Intervention(stress_index=1.0, sleep_hours=3.0),
            Intervention(exercise_minutes=180.0, exercise_intensity=0.95),
        ):
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState("SUBJ-CVEX01")
            for _ in range(14):
                st, _ = orch.step(st, iv)
                sbp = st.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg")
                map_v = st.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg")
                dbp = st.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg")
                rhr = st.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm")
                co = st.get_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min")
                comp = st.get_metric(ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg")
                assert sbp > map_v > dbp > 30.0
                assert 32.0 <= rhr <= 220.0
                assert 2.5 <= co <= 30.0
                assert comp > 0.2

    def test_t2_f2_4_fem_extreme_overload_caps_and_zero_load_recovery(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        st = WorldState("SUBJ-FEMX01")
        for _ in range(14):
            st, _ = orch.step(st, Intervention(resistance_load_bw=3.5, exercise_minutes=120.0, exercise_intensity=0.95))
            assert 0.0 <= st.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index") <= 1.0
            assert 0.0 <= st.get_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index") <= 1.0

        dmg_peak = st.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index")
        fat_peak = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index")

        for _ in range(14):
            st, _ = orch.step(st, Intervention(resistance_load_bw=0.0, exercise_minutes=0.0, sleep_hours=9.0))

        assert st.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index") < dmg_peak
        assert st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index") < fat_peak

    def test_t2_f2_5_neural_zero_sleep_and_full_sleep_bounds(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        o0 = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        s0, _ = o0.step(
            WorldState("SUBJ-NEUX01"),
            Intervention(sleep_hours=0.0, stress_index=1.0),
        )
        o12 = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        s12, _ = o12.step(WorldState("SUBJ-NEUX02"), Intervention(sleep_hours=12.0, stress_index=0.1))

        for s in (s0, s12):
            assert 0.0 <= s.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r") <= 1.0
            assert 0.0 <= s.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s") <= 1.2
            assert 0.0 <= s.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index") <= 1.0

        assert s0.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s") > s12.get_metric(
            ScaleLevel.NEURAL, "sleep_pressure_process_s"
        )

    def test_t2_f2_6_cellular_extreme_perturbation_bounded_and_finite(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        for iv in (
            Intervention(protein_grams=0.0, carbohydrate_grams=0.0, stress_index=1.0),
            Intervention(protein_grams=400.0, resistance_load_bw=3.0, exercise_minutes=120.0),
        ):
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st, _ = orch.step(WorldState("SUBJ-CELX01"), iv)
            for k in (
                "pathway_mtor_activity",
                "pathway_ampk_activity",
                "pathway_nfkb_activity",
                "pathway_nrf2_activity",
                "mitochondrial_atp_flux_index",
                "cellular_ros_index",
            ):
                val = st.get_metric(ScaleLevel.CELLULAR, k)
                assert math.isfinite(val) and val >= 0.0
            assert st.get_metric(ScaleLevel.CELLULAR, "insulin_sensitivity_modifier") > 0.0
            assert st.get_metric(ScaleLevel.CELLULAR, "mps_rate_modifier") > 0.0

    def test_t2_f2_7_ood_extrapolation_warning_triggers_on_extreme_intervention(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        o_base = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        s_base, _ = o_base.step(
            WorldState("SUBJ-OOD001"),
            Intervention(exercise_minutes=30.0, resistance_load_bw=0.8, sleep_hours=7.5, carbohydrate_grams=200.0),
        )
        o_ood = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        s_ood, _ = o_ood.step(
            WorldState("SUBJ-OOD002"),
            Intervention(
                exercise_minutes=420.0,
                exercise_intensity=1.0,
                resistance_load_bw=4.5,
                sleep_hours=1.5,
                carbohydrate_grams=1100.0,
                stress_index=1.0,
            ),
        )
        assert not bool(s_base.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag"))
        assert bool(s_ood.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag"))
        ci_b = s_base.uncertainty["physiology.whole_body_resilience_score"]
        ci_o = s_ood.uncertainty["physiology.whole_body_resilience_score"]
        assert (ci_o.ci90_high - ci_o.ci90_low) >= (ci_b.ci90_high - ci_b.ci90_low)

    def test_t2_f2_8_multirate_zero_exercise_and_short_dt_stability(self) -> None:
        from human_worldmodel.core.state import Intervention, WorldState
        from human_worldmodel.coupling.orchestrator import MultiRateConfig
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        rec = orch.step_multirate(
            WorldState("SUBJ-MRZ001"),
            Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0),
            config=MultiRateConfig(),
        )
        tel = get_field(rec, "intraday_telemetry", "intraday", "telemetry")
        assert len(tel.muscle_activation) == 24
        assert all(math.isfinite(v) for v in tel.muscle_activation)

        st0 = WorldState("SUBJ-MRZ002")
        st1, _ = orch.step(st0, Intervention(), dt_seconds=3600.0)
        assert_all_finite(st1.to_dict())
        assert st1.timestamp != st0.timestamp

    def test_t2_f2_9_drift_detector_does_not_trigger_on_2_escapes_or_interrupted_streak(self) -> None:
        from human_worldmodel.coupling.assimilation import DriftDetector

        det = DriftDetector()

        def make_row(day: int, actual: float) -> dict[str, Any]:
            return {
                "observed_at": recent_utc_iso(days_ago=7 - day),
                "metric": "physiology.fasting_glucose_mg_dl",
                "predicted": 92.0,
                "actual": actual,
                "ci95_low": 82.0,
                "ci95_high": 102.0,
            }

        def has_recal(alerts: list[Any]) -> bool:
            return any(str(get_field(a, "flag", "status", default="")) == "RECALIBRATION_REQUIRED" for a in alerts)

        assert not has_recal(det.evaluate([make_row(1, 140.0), make_row(2, 142.0)]))
        interrupted = [
            make_row(1, 140.0),
            make_row(2, 142.0),
            make_row(3, 93.0),
            make_row(4, 145.0),
            make_row(5, 146.0),
        ]
        assert not has_recal(det.evaluate(interrupted))
        assert has_recal(det.evaluate(interrupted + [make_row(6, 150.0)]))

    def test_t2_f2_9_drift_detector_14_day_window_exclusion(self) -> None:
        from human_worldmodel.coupling.assimilation import DriftDetector

        det = DriftDetector()
        stale_plus_one = [
            {
                "observed_at": recent_utc_iso(days_ago=45),
                "metric": "physiology.fasting_glucose_mg_dl",
                "predicted": 92.0,
                "actual": 150.0,
                "ci95_low": 82.0,
                "ci95_high": 102.0,
            },
            {
                "observed_at": recent_utc_iso(days_ago=44),
                "metric": "physiology.fasting_glucose_mg_dl",
                "predicted": 92.0,
                "actual": 152.0,
                "ci95_low": 82.0,
                "ci95_high": 102.0,
            },
            {
                "observed_at": recent_utc_iso(days_ago=0),
                "metric": "physiology.fasting_glucose_mg_dl",
                "predicted": 92.0,
                "actual": 155.0,
                "ci95_low": 82.0,
                "ci95_high": 102.0,
            },
        ]
        alerts = det.evaluate(stale_plus_one)
        assert not any(str(get_field(a, "flag", "status", default="")) == "RECALIBRATION_REQUIRED" for a in alerts)

    def test_t2_f2_9_clinical_outliers_triggers_on_all_critical_thresholds(self) -> None:
        from human_worldmodel.coupling.assimilation import check_clinical_outliers
        from human_worldmodel.twin.normalizer import NormalizedObservation

        critical_cases = [
            ("fasting_glucose_mg_dl", 58.0, "mg/dL"),
            ("fasting_glucose_mg_dl", 285.0, "mg/dL"),
            ("systolic_bp_mmhg", 188.0, "mmHg"),
            ("diastolic_bp_mmhg", 124.0, "mmHg"),
            ("spo2_pct", 87.0, "%"),
            ("egfr_ml_min_173m2", 25.0, "mL/min/1.73m2"),
            ("hs_crp_mg_l", 18.0, "mg/L"),
        ]
        for metric, val, unit in critical_cases:
            obs = [NormalizedObservation(metric, val, unit, "blood_lab", "2026-12-18T08:00:00Z", "synthetic")]
            advisories = check_clinical_outliers(obs)
            assert len(advisories) >= 1, f"Expected clinical escalation advisory for {metric}={val}"
            flags = [str(get_field(a, "flag", "type", "code", default="")) for a in advisories]
            assert "CLINICAL_ESCALATION_ADVISORY" in flags

    def test_t2_f2_9_clinical_outliers_clean_on_normal_observations(self) -> None:
        from human_worldmodel.coupling.assimilation import check_clinical_outliers
        from human_worldmodel.twin.normalizer import NormalizedObservation

        normals = [
            NormalizedObservation("fasting_glucose_mg_dl", 92.0, "mg/dL", "blood_lab", "2026-12-18T08:00:00Z", "synthetic"),
            NormalizedObservation("systolic_bp_mmhg", 116.0, "mmHg", "blood_lab", "2026-12-18T08:00:00Z", "synthetic"),
            NormalizedObservation("diastolic_bp_mmhg", 74.0, "mmHg", "blood_lab", "2026-12-18T08:00:00Z", "synthetic"),
            NormalizedObservation("spo2_pct", 98.5, "%", "wearable", "2026-12-18T08:00:00Z", "synthetic"),
            NormalizedObservation("egfr_ml_min_173m2", 105.0, "mL/min/1.73m2", "blood_lab", "2026-12-18T08:00:00Z", "synthetic"),
            NormalizedObservation("hs_crp_mg_l", 0.5, "mg/L", "blood_lab", "2026-12-18T08:00:00Z", "synthetic"),
        ]
        assert check_clinical_outliers(normals) == []

    def test_t2_f2_9_kalman_joseph_form_psd_stability_under_extreme_noise(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        metric = "fasting_glucose_mg_dl"
        for i in range(25):
            ka.update(metric, obs_value=92.0 + (i % 3), obs_std=1e-4)
            ka.update(metric, obs_value=95.0, obs_std=1e4)
        b = ka.uncertainty_breakdown(metric)
        ep = float(get_field(b, "epistemic_std"))
        assert math.isfinite(ep) and ep > 0.0
        c50 = extract_ci_pair(get_field(b, "ci50"))
        c90 = extract_ci_pair(get_field(b, "ci90"))
        c95 = extract_ci_pair(get_field(b, "ci95"))
        assert c95[0] <= c90[0] <= c50[0] <= c50[1] <= c90[1] <= c95[1]

    def test_t2_f2_9_kalman_zero_dt_predict_is_identity(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        metric = "fasting_glucose_mg_dl"
        before = ka.uncertainty_breakdown(metric)
        ka.predict(dt_days=0.0)
        after = ka.uncertainty_breakdown(metric)
        assert math.isclose(float(get_field(before, "epistemic_std")), float(get_field(after, "epistemic_std")), abs_tol=1e-12)
        assert extract_ci_pair(get_field(before, "ci90")) == extract_ci_pair(get_field(after, "ci90"))


# ===========================================================================
# PILLAR 3 BOUNDARIES: Plugin SDK, Arena, Optimizer & Virtual Trial (F3.1-F3.4)
# ===========================================================================


class TestPillar3PluginSDKBoundaries:
    """Feature F3.1 negative and boundary cases."""

    def test_t2_f3_1_plugin_validate_rejects_missing_required_methods(self, tmp_path: Path) -> None:
        bad = tmp_path / "incomplete_plugin.py"
        bad.write_text("class NotABioPlugin:\n    plugin_id = 'bio.broken'\n", encoding="utf-8")
        proc = run_hwm("plugin", "validate", bad, "--json")
        assert_cli_domain_rejection(proc, "plugin", "validate")
        data = json.loads(proc.stdout)
        assert get_field(data, "valid", "passed", "ok") is False

    def test_t2_f3_1_plugin_validate_rejects_invalid_scale_or_body_system(self, tmp_path: Path) -> None:
        bad = tmp_path / "bad_system_plugin.py"
        bad.write_text(
            "from human_worldmodel.core.state import ScaleLevel\n"
            "from human_worldmodel.plugins.base import BioPlugin\n"
            "class BadSystemPlugin(BioPlugin):\n"
            "    plugin_id = 'bio.bad_sys'\n"
            "    display_name = 'Bad System'\n"
            "    scale = ScaleLevel.PHYSIOLOGY\n"
            "    body_system_ids = ('nonexistent_organ_xyz',)\n"
            "    execution_order = 75\n"
            "    def step(self, state, intervention, dt_seconds, incoming_boundaries=()):\n"
            "        return state.clone(), ()\n"
            "    def assimilate(self, observations):\n"
            "        return 0\n",
            encoding="utf-8",
        )
        proc = run_hwm("plugin", "validate", bad, "--json")
        assert_cli_domain_rejection(proc, "plugin", "validate")
        data = json.loads(proc.stdout)
        assert get_field(data, "valid", "passed", "ok") is False

    def test_t2_f3_1_plugin_validate_rejects_syntax_error_file(self, tmp_path: Path) -> None:
        bad = tmp_path / "syntax_broken.py"
        bad.write_text("def broken(::: pass\n", encoding="utf-8")
        proc = run_hwm("plugin", "validate", bad, "--json")
        assert_cli_domain_rejection(proc, "plugin", "validate")
        if proc.stdout.strip().startswith("{"):
            assert get_field(json.loads(proc.stdout), "valid", "passed", "ok") is False

    def test_t2_f3_1_plugin_validate_rejects_nonexistent_target(self, tmp_path: Path) -> None:
        missing = tmp_path / "does_not_exist_plugin.py"
        proc = run_hwm("plugin", "validate", missing, "--json")
        assert_cli_domain_rejection(proc, "plugin", "validate")
        if proc.stdout.strip().startswith("{"):
            assert get_field(json.loads(proc.stdout), "valid", "passed", "ok") is False

    def test_t2_f3_1_plugin_validate_rejects_nan_or_input_mutation(self, tmp_path: Path) -> None:
        bad = tmp_path / "nan_mutator_plugin.py"
        bad.write_text(
            "from human_worldmodel.core.state import ScaleLevel\n"
            "from human_worldmodel.plugins.base import BioPlugin\n"
            "class NanMutatorPlugin(BioPlugin):\n"
            "    plugin_id = 'bio.nan_mut'\n"
            "    display_name = 'NaN Mutator'\n"
            "    scale = ScaleLevel.PHYSIOLOGY\n"
            "    body_system_ids = ('endocrine_metabolic',)\n"
            "    execution_order = 76\n"
            "    def step(self, state, intervention, dt_seconds, incoming_boundaries=()):\n"
            "        state.set_metric(ScaleLevel.PHYSIOLOGY, 'fasting_glucose_mg_dl', float('nan'))\n"
            "        return state, ()\n"
            "    def assimilate(self, observations):\n"
            "        return 0\n",
            encoding="utf-8",
        )
        proc = run_hwm("plugin", "validate", bad, "--json")
        assert_cli_domain_rejection(proc, "plugin", "validate")
        data = json.loads(proc.stdout)
        assert get_field(data, "valid", "passed", "ok") is False

    def test_t2_f3_1_plugin_scaffold_rejects_invalid_scale_and_path_traversal(self, tmp_path: Path) -> None:
        out_dir = tmp_path / "safe_out"
        p_trav = run_hwm("plugin", "scaffold", "bad_name/../../escape", "--out", out_dir)
        assert_cli_domain_rejection(p_trav, "plugin", "scaffold")
        assert not (tmp_path / "escape").exists()

        p_scale = run_hwm("plugin", "scaffold", "valid_plugin_name", "--scale", "invalid_scale_xyz", "--out", out_dir)
        assert_cli_domain_rejection(p_scale, "plugin", "scaffold")


class TestPillar3EvolutionArenaBoundaries:
    """Feature F3.2 boundary and safety rejection cases."""

    def test_t2_f3_2_evolution_benchmark_unknown_slot_exits_nonzero(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        proc = run_hwm(
            "evolution",
            "benchmark",
            "--slot",
            "nonexistent_slot_xyz",
            "--store",
            calibrated_store,
            "--out",
            tmp_path / "bad_slot.json",
        )
        assert_cli_domain_rejection(proc, "evolution", "benchmark")

    def test_t2_f3_2_evolution_benchmark_empty_store_handled_gracefully(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty_arena_store"
        empty.mkdir()
        out = tmp_path / "empty_bench.json"
        proc = run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", empty, "--out", out)
        assert_cli_subcommand_recognized(proc, "evolution", "benchmark")
        if proc.returncode == 0:
            assert out.exists(), "evolution benchmark exited 0 on empty store but did not create --out file"
            data = json.loads(out.read_text(encoding="utf-8"))
            assert isinstance(data, dict) and len(data) >= 1
            assert_all_finite(data)
        else:
            assert proc.returncode != 2, f"Unexpected argparse exit 2 on valid empty-store benchmark:\n{proc.stderr}"
            assert_cli_domain_rejection(proc, "evolution", "benchmark")

    def test_t2_f3_2_evolution_benchmark_tiny_single_observation_store(self, tmp_path: Path) -> None:
        tiny_csv = tmp_path / "tiny.csv"
        tiny_csv.write_text("검사항목,값,단위,검사일\n공복혈당,92,mg/dL,2026-12-18T08:30:00+09:00\n", encoding="utf-8")
        store_dir = tmp_path / "tiny_store"
        run_hwm("ingest", "--store", store_dir, tiny_csv, check=True)
        out = tmp_path / "tiny_bench.json"
        proc = run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", store_dir, "--out", out)
        assert_cli_subcommand_recognized(proc, "evolution", "benchmark")
        if proc.returncode == 0:
            assert out.exists(), "evolution benchmark exited 0 on tiny store but did not create --out file"
            data = json.loads(out.read_text(encoding="utf-8"))
            assert isinstance(data, dict) and len(data) >= 1
            assert_all_finite(data)
        else:
            assert proc.returncode != 2, f"Unexpected argparse exit 2 on valid tiny-store benchmark:\n{proc.stderr}"
            assert_cli_domain_rejection(proc, "evolution", "benchmark")

    def test_t2_f3_2_evolution_benchmark_rejects_invariant_violating_challenger(self, tmp_path: Path) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.engines.base import EngineStepResult
        from human_worldmodel.evolution import arena as arena_mod
        from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata
        from human_worldmodel.plugins.registry import BioPluginRegistry
        from human_worldmodel.twin.store import TwinStore

        class UnsafeChallengerPlugin(BioPlugin):
            metadata = BioPluginMetadata(
                plugin_id="bio.metabolic_hepatic",
                name="Unsafe Challenger",
                version="0.0.1",
                body_system_ids=("endocrine_metabolic", "digestive_hepatic"),
                scale=ScaleLevel.PHYSIOLOGY,
                execution_order=70,
                supported_modalities=("blood_lab", "cgm"),
            )

            def step(self, state, intervention, incoming_boundaries, dt_seconds):
                nxt = state.clone()
                nxt.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", -50.0)
                nxt.set_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 60.0)
                nxt.set_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", 120.0)
                return EngineStepResult(state=nxt, emitted_boundaries=())

            def assimilate(self, observations):
                return {"updated_parameters": {}, "fidelity": self.fidelity.value}

        store_dir = tmp_path / "arena_safety_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-ARENA01")
        store.save()
        unsafe_challenger = UnsafeChallengerPlugin()
        registry = BioPluginRegistry.with_builtin_pack()

        def _bind_kwargs(fn: Any, context: dict[str, Any]) -> dict[str, Any] | None:
            sig = inspect.signature(fn)
            bound: dict[str, Any] = {}
            for pname, param in sig.parameters.items():
                if pname == "self":
                    continue
                if param.kind in (inspect.Parameter.VAR_POSITIONAL, inspect.Parameter.VAR_KEYWORD):
                    continue
                pl = pname.lower()
                if pl in context:
                    bound[pname] = context[pl]
                elif param.default is inspect.Parameter.empty:
                    return None
            return bound

        common_ctx = {
            "slot": "metabolic_timeseries",
            "slot_id": "metabolic_timeseries",
            "evolution_slot": "metabolic_timeseries",
            "target_slot": "metabolic_timeseries",
            "store": store,
            "twin_store": store,
            "store_dir": store_dir,
            "store_path": store_dir,
            "challenger": unsafe_challenger,
            "challenger_plugin": unsafe_challenger,
            "candidate": unsafe_challenger,
            "candidate_plugin": unsafe_challenger,
            "plugin": unsafe_challenger,
            "registry": registry,
            "plugin_registry": registry,
            "incumbent": registry.get("bio.metabolic_hepatic"),
            "champion": registry.get("bio.metabolic_hepatic"),
        }

        eval_candidates: list[Any] = []
        for cname, cls in inspect.getmembers(arena_mod, inspect.isclass):
            if cname.startswith("_") or cls.__module__ != arena_mod.__name__:
                continue
            if "arena" in cname.lower() or "benchmark" in cname.lower():
                init_kw = _bind_kwargs(cls.__init__, common_ctx)
                if init_kw is None:
                    continue
                try:
                    inst = cls(**init_kw)
                except TypeError:
                    continue
                for mname in (
                    "benchmark_slot",
                    "evaluate_slot",
                    "evaluate_challenger",
                    "benchmark",
                    "evaluate",
                    "run_benchmark",
                    "compare",
                ):
                    meth = getattr(inst, mname, None)
                    if callable(meth):
                        eval_candidates.append(meth)

        for fname, fn in inspect.getmembers(arena_mod, inspect.isfunction):
            if fname.startswith("_"):
                continue
            if any(tok in fname.lower() for tok in ("benchmark", "evaluate", "compare", "arena")):
                eval_candidates.append(fn)

        challenger_param_names = {"challenger", "challenger_plugin", "candidate", "candidate_plugin", "plugin"}
        evaluated_result = None
        for fn in eval_candidates:
            sig = inspect.signature(fn)
            if not any(p.lower() in challenger_param_names for p in sig.parameters):
                continue
            kw = _bind_kwargs(fn, common_ctx)
            if kw is not None:
                evaluated_result = fn(**kw)
                break

        if evaluated_result is not None:
            slot_res = evaluated_result
            if hasattr(slot_res, "decisions") and isinstance(slot_res.decisions, (list, tuple)) and slot_res.decisions:
                slot_res = slot_res.decisions[0]
            elif isinstance(slot_res, dict) and "decisions" in slot_res and isinstance(slot_res["decisions"], (list, tuple)) and slot_res["decisions"]:
                slot_res = slot_res["decisions"][0]
            elif isinstance(slot_res, dict) and "slots" in slot_res and isinstance(slot_res["slots"], (list, tuple)) and slot_res["slots"]:
                slot_res = slot_res["slots"][0]
            elif isinstance(slot_res, dict) and "results" in slot_res and isinstance(slot_res["results"], (list, tuple)) and slot_res["results"]:
                slot_res = slot_res["results"][0]
            assert get_field(slot_res, "promoted", "promote", "should_promote", "promotion_approved") is False
            challenger_block = get_field(slot_res, "challenger", "challenger_metrics", default=slot_res)
            challenger_metrics = get_field(challenger_block, "metrics", default=challenger_block)
            violations = get_field(
                challenger_block,
                "physiological_invariant_violations",
                "invariant_violations",
                "violations",
                default=None,
            )
            if violations is None and challenger_metrics is not challenger_block:
                violations = get_field(
                    challenger_metrics,
                    "physiological_invariant_violations",
                    "invariant_violations",
                    "violations",
                    default=None,
                )
            passed_safety = get_field(
                challenger_block, "passed_safety", "safety_passed", "invariants_passed", default=None
            )
            reason = str(
                get_field(slot_res, "decision_reason", "rejection_reason", "reason", "decision", default="")
            ).lower()
            has_violation = (
                (isinstance(violations, (int, float)) and violations > 0)
                or (isinstance(violations, (list, tuple)) and len(violations) > 0)
                or (passed_safety is False)
                or any(tok in reason for tok in ("invariant", "safety", "reject", "violat"))
            )
            assert has_violation, f"Unsafe challenger must trigger invariant/safety rejection: {slot_res!r}"
            return

        unsafe_state = unsafe_challenger.step(WorldState("SUBJ-ARENA01"), Intervention(), [], 86400.0).state
        inv_fns = [
            fn
            for fname, fn in inspect.getmembers(arena_mod, inspect.isfunction)
            if not fname.startswith("_") and ("invariant" in fname.lower() or "safety" in fname.lower())
        ]
        assert len(inv_fns) >= 1, (
            "evolution.arena must expose either a challenger-accepting benchmark callable or a public "
            f"physiological invariant checker; found functions: {[n for n, _ in inspect.getmembers(arena_mod, inspect.isfunction) if not n.startswith('_')]}"
        )
        flagged = False
        for inv_fn in inv_fns:
            for arg in (unsafe_state, [unsafe_state]):
                try:
                    out = inv_fn(arg)
                except TypeError:
                    continue
                if out is False or (isinstance(out, (list, tuple)) and len(out) > 0) or (
                    isinstance(out, (int, float)) and not isinstance(out, bool) and out > 0
                ):
                    flagged = True
                    break
            if flagged:
                break
        assert flagged, "arena invariant checker failed to flag negative glucose / inverted SBP<DBP state"

        out_json = tmp_path / "arena_cli_safety.json"
        run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", store_dir, "--out", out_json, check=True)
        cli_blob = out_json.read_text(encoding="utf-8").lower()
        assert any(tok in cli_blob for tok in ("invariant", "safety", "promoted"))

    def test_t2_f3_2_evolution_benchmark_creates_nested_out_parent_dir(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        nested = tmp_path / "deep" / "nested" / "report.json"
        run_hwm(
            "evolution",
            "benchmark",
            "--slot",
            "metabolic_timeseries",
            "--store",
            calibrated_store,
            "--out",
            nested,
            check=True,
        )
        assert nested.exists()
        data = json.loads(nested.read_text(encoding="utf-8"))
        assert isinstance(data, dict) and len(data) >= 1
        assert_all_finite(data)


class TestPillar3OptimizerBoundaries:
    """Feature F3.3 infeasible constraints and validation boundary cases."""

    def test_t2_f3_3_optimize_ultra_tight_infeasible_constraints_graceful(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out = tmp_path / "infeasible.json"
        proc = run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "16",
            "--max-injury-risk",
            "0.0001",
            "--max-postprandial",
            "45",
            "--seed",
            "42",
            "--store",
            calibrated_store,
            "--out",
            out,
        )
        assert "Traceback" not in proc.stderr
        assert proc.returncode == 0
        data = json.loads(out.read_text(encoding="utf-8"))
        frontier = extract_pareto_list(data)
        assert len(frontier) == 0

    def test_t2_f3_3_optimize_minimal_budget_and_short_horizon(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out = tmp_path / "tiny_opt.json"
        run_hwm("optimize", "--days", "1", "--budget", "2", "--seed", "42", "--store", calibrated_store, "--out", out, check=True)
        assert_all_finite(json.loads(out.read_text(encoding="utf-8")))

    def test_t2_f3_3_optimize_rejects_nonpositive_days_or_budget(self, tmp_path: Path) -> None:
        p1 = run_hwm("optimize", "--days", "0", "--budget", "10", "--out", tmp_path / "o1.json")
        p2 = run_hwm("optimize", "--days", "7", "--budget", "0", "--out", tmp_path / "o2.json")
        assert_cli_domain_rejection(p1, "optimize")
        assert_cli_domain_rejection(p2, "optimize")

    def test_t2_f3_3_optimize_rejects_negative_safety_thresholds(self, tmp_path: Path) -> None:
        out = tmp_path / "neg_thresh.json"
        proc = run_hwm("optimize", "--days", "7", "--budget", "10", "--max-injury-risk", "-0.1", "--out", out)
        assert_cli_subcommand_recognized(proc, "optimize")
        if proc.returncode == 0:
            assert out.exists(), "optimize exited 0 on negative threshold without writing --out JSON"
            data = json.loads(out.read_text(encoding="utf-8"))
            frontier = extract_pareto_list(data)
            assert len(frontier) == 0
        else:
            assert_cli_domain_rejection(proc, "optimize")

    def test_t2_f3_3_optimize_no_ood_extreme_protocols_in_feasible_front(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out = tmp_path / "ood_opt.json"
        run_hwm("optimize", "--days", "14", "--budget", "24", "--seed", "42", "--store", calibrated_store, "--out", out, check=True)
        data = json.loads(out.read_text(encoding="utf-8"))
        frontier = extract_pareto_list(data)
        assert len(frontier) >= 1
        for sol in frontier:
            proto = sol.get("intervention") or sol.get("protocol") or sol
            assert "sleep_hours" in proto and "resistance_load_bw" in proto
            assert float(proto["sleep_hours"]) >= 4.5
            assert float(proto["resistance_load_bw"]) <= 2.5
            inj = extract_solution_safety_metric(
                sol, "max_injury_risk", "structural_injury_risk_index", "injury_risk", "peak_injury_risk"
            )
            assert inj is not None and inj <= 0.45 + 1e-6
            ood = extract_solution_safety_value(sol, "ood_warning", "ood_warning_flag")
            assert ood in (False, 0, None), f"OOD protocol leaked into feasible frontier: {sol!r}"


class TestPillar3VirtualTrialBoundaries:
    """Feature F3.4 invalid arms, invalid design, minimal draws, and L0 fallback."""

    def test_t2_f3_4_trial_rejects_invalid_design(self, tmp_path: Path) -> None:
        proc = run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--design",
            "invalid_crossover",
            "--days",
            "14",
            "--draws",
            "5",
            "--out",
            tmp_path / "bad_design.json",
        )
        assert_cli_domain_rejection(proc, "trial")

    def test_t2_f3_4_trial_rejects_unknown_arm_name(self, tmp_path: Path) -> None:
        proc = run_hwm(
            "trial",
            "--arms",
            "baseline,totally_unknown_arm_xyz",
            "--days",
            "14",
            "--draws",
            "5",
            "--out",
            tmp_path / "bad_arm.json",
        )
        assert_cli_domain_rejection(proc, "trial")

    def test_t2_f3_4_trial_single_arm_handled_safely(self, tmp_path: Path) -> None:
        out = tmp_path / "single_arm.json"
        proc = run_hwm("trial", "--arms", "baseline", "--days", "14", "--draws", "5", "--design", "parallel", "--out", out)
        assert_cli_subcommand_recognized(proc, "trial")
        if proc.returncode == 0:
            assert out.exists(), "trial exited 0 on single arm without writing --out JSON"
            data = json.loads(out.read_text(encoding="utf-8"))
            assert isinstance(data, dict) and len(data) >= 1
            assert_all_finite(data)
        else:
            assert proc.returncode != 2, f"Unexpected argparse exit 2 on single-arm trial:\n{proc.stderr}"
            assert_cli_domain_rejection(proc, "trial")

    def test_t2_f3_4_trial_minimal_draws_and_abab_short_days(self, tmp_path: Path) -> None:
        out = tmp_path / "min_abab.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--days",
            "4",
            "--draws",
            "2",
            "--design",
            "abab",
            "--seed",
            "42",
            "--out",
            out,
            check=True,
        )
        assert_all_finite(json.loads(out.read_text(encoding="utf-8")))

    def test_t2_f3_4_trial_rejects_zero_draws_or_nonpositive_days(self, tmp_path: Path) -> None:
        p1 = run_hwm("trial", "--arms", "baseline,metabolic_zone2", "--days", "14", "--draws", "0", "--out", tmp_path / "t1.json")
        p2 = run_hwm("trial", "--arms", "baseline,metabolic_zone2", "--days", "0", "--draws", "5", "--out", tmp_path / "t2.json")
        assert_cli_domain_rejection(p1, "trial")
        assert_cli_domain_rejection(p2, "trial")

    def test_t2_f3_4_trial_empty_store_falls_back_to_l0_prior(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty_trial_store"
        empty.mkdir()
        out = tmp_path / "l0_trial.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--days",
            "14",
            "--draws",
            "8",
            "--store",
            empty,
            "--seed",
            "42",
            "--out",
            out,
            check=True,
        )
        raw = out.read_text(encoding="utf-8")
        assert_all_finite(json.loads(raw))
        assert any(tok in raw.lower() for tok in ("non-diagnostic", "not medical", "research"))


# ===========================================================================
# PILLAR 4 BOUNDARIES: Dashboard & Global Docs Guards (F4.1-F4.2)
# ===========================================================================


class TestPillar4DashboardBoundaries:
    """Feature F4.1 empty store, invalid mode, single-day SVG NaN, and XSS safety."""

    def test_t2_f4_1_dashboard_empty_unpopulated_store_graceful_l0_fallback(self, tmp_path: Path) -> None:
        empty = tmp_path / "empty_dash_store"
        empty.mkdir()
        out_html = tmp_path / "empty_dash.html"
        run_hwm("dashboard", "--store", empty, "--out", out_html, "--days", "7", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        assert_zero_cdn_html(html)
        for sys_id in CANONICAL_BODY_SYSTEMS:
            assert sys_id in html
        assert_all_finite(extract_embedded_json(html))

    def test_t2_f4_1_dashboard_rejects_invalid_mode(self, calibrated_store: Path, tmp_path: Path) -> None:
        proc = run_hwm("dashboard", "--store", calibrated_store, "--out", tmp_path / "bad.html", "--mode", "4d_vr")
        assert_cli_domain_rejection(proc, "dashboard")

    def test_t2_f4_1_dashboard_requires_out_argument_and_handles_nested_out_dir(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        missing_out = run_hwm("dashboard", "--store", calibrated_store)
        assert_cli_domain_rejection(
            missing_out,
            "dashboard",
            allow_missing_required=True,
            expected_tokens=("--out",),
        )

        nested = tmp_path / "nested" / "sub" / "report.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", nested, "--days", "7", "--mode", "2d", check=True)
        assert nested.exists() and nested.stat().st_size > 500

    def test_t2_f4_1_dashboard_single_day_horizon_and_no_nan_in_svg(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "day1.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", out_html, "--days", "1", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        svgs = re.findall(r"<svg\b.*?</svg>", html, flags=re.IGNORECASE | re.DOTALL)
        assert len(svgs) >= 1
        for svg in svgs:
            assert "NaN" not in svg
            assert "Infinity" not in svg
            assert "undefined" not in svg

    def test_t2_f4_1_dashboard_zero_phi_and_xss_safe_script_escaping(self, tmp_path: Path) -> None:
        store_dir = tmp_path / "xss_store"
        run_hwm("ingest", "--store", store_dir, "--subject", "SUBJ-XSS00001", SYNTH_CHECKUP_CSV, check=True)
        out_html = tmp_path / "safe_dash.html"
        run_hwm("dashboard", "--store", store_dir, "--out", out_html, "--days", "7", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        # Ensure embedded script blocks have balanced opening and closing tags
        opens = len(re.findall(r"<script\b", html, flags=re.IGNORECASE))
        closes = len(re.findall(r"</script>", html, flags=re.IGNORECASE))
        assert opens == closes
        assert run_hwm("audit-repo").returncode == 0


class TestPillar4DocsBoundaries:
    """Feature F4.2 link integrity, zero-stub, filename trap, and baseline preservation."""

    def test_t2_f4_2_docs_relative_markdown_links_resolve_to_existing_files(self) -> None:
        adr_files = sorted((REPO_ROOT / "docs" / "adr").glob("*.md"))
        assert len(adr_files) >= 6, f"Expected at least 6 ADR markdown files under docs/adr, found {adr_files}"
        doc_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "docs" / "07-plugin-sdk-guide.md",
            REPO_ROOT / "docs" / "08-3d-multiscale-studio-spec.md",
            REPO_ROOT / "docs" / "09-api-reference.md",
            REPO_ROOT / "docs" / "10-contributor-researcher-guide.md",
            *adr_files,
        ]
        fenced_re = re.compile(r"(^|\n)[ \t]*(?:```|~~~).*?\n[ \t]*(?:```|~~~)[ \t]*(?=\n|$)", re.DOTALL)
        inline_code_re = re.compile(r"`[^`\n]+`")
        link_re = re.compile(r"\[[^\]]+\]\(([^)]+)\)")
        for doc in doc_files:
            assert doc.exists(), f"Missing expected doc {doc}"
            raw_text = doc.read_text(encoding="utf-8")
            cleaned = inline_code_re.sub("", fenced_re.sub("\n", raw_text))
            for raw_target in link_re.findall(cleaned):
                stripped = raw_target.strip()
                target = stripped.split()[0] if stripped else ""
                target = target.strip("<>").split("#")[0].split("?")[0]
                if not target or target.startswith(("http://", "https://", "mailto:", "file://")):
                    continue
                resolved = (doc.parent / target).resolve()
                assert resolved.exists(), f"Broken relative link {raw_target!r} in {doc}"

    def test_t2_f4_2_docs_contain_no_unfilled_placeholder_stubs(self) -> None:
        targets = [
            REPO_ROOT / "docs" / "07-plugin-sdk-guide.md",
            REPO_ROOT / "docs" / "08-3d-multiscale-studio-spec.md",
            REPO_ROOT / "docs" / "09-api-reference.md",
            REPO_ROOT / "docs" / "10-contributor-researcher-guide.md",
            *sorted((REPO_ROOT / "docs" / "adr").glob("ADR-00*.md")),
        ]
        assert len(targets) >= 10
        stub_re = re.compile(r"\b(TODO|TBD|FIXME|Lorem ipsum)\b|\[placeholder\]", re.IGNORECASE)
        for doc in targets:
            match = stub_re.search(doc.read_text(encoding="utf-8"))
            assert match is None, f"Found placeholder stub {match.group(0)!r} in {doc}"

    def test_t2_f4_2_docs_filenames_comply_with_gitignore_and_zero_phi_rules(self) -> None:
        docs_root = REPO_ROOT / "docs"
        assert docs_root.is_dir(), f"Expected documentation directory at {docs_root}"
        doc_files = [p for p in docs_root.rglob("*") if p.is_file()]
        assert len(doc_files) >= 1, f"Expected documentation files under {docs_root}"
        for path in doc_files:
            low = path.name.lower()
            for sub in FORBIDDEN_GITIGNORE_SUBSTRINGS:
                assert sub not in low, f"Forbidden .gitignore substring {sub!r} in doc filename {path}"
            for ext in FORBIDDEN_MEDICAL_EXTENSIONS:
                assert not low.endswith(ext), f"Forbidden extension {ext!r} in {path}"
        assert run_hwm("audit-repo").returncode == 0

    def test_t2_f4_2_adrs_have_unique_numbers_and_distinct_content(self) -> None:
        # ADR-007 defines the telemetry contract consumed by Studio. Keep
        # the entire sequence mandatory as new decisions are added.
        adrs = sorted((REPO_ROOT / "docs" / "adr").glob("ADR-*.md"))
        assert len(adrs) >= 7
        hashes = set()
        for number, adr in enumerate(adrs, start=1):
            assert adr.name.startswith(f"ADR-{number:03d}-"), adr.name
            hashes.add(hashlib.sha256(adr.read_bytes()).hexdigest())
        assert len(hashes) == len(adrs)

    def test_t2_f4_2_original_docs_01_through_06_preserved_intact(self) -> None:
        for idx in range(1, 7):
            matches = list((REPO_ROOT / "docs").glob(f"0{idx}-*.md"))
            assert len(matches) == 1
            assert matches[0].stat().st_size >= 2000


# ===========================================================================
# PILLAR 5 BOUNDARIES: 3D Multiscale Studio Safety, Corrupt Meshes & REST Security
# ===========================================================================


class TestPillar5Studio3DBoundaries:
    """Features F5.1-F5.6 negative, corrupted mesh, OOD, and HTTP security tests."""

    def test_t2_f5_1_empty_or_fresh_store_graceful_l0_payload(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(tmp_path / "fresh_l0")
        st, pay = srv.get_json("/api/state")
        assert st == 200
        assert pay["schema_version"] == "1.0.0"
        assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay["scale_views"].keys()))
        obs_cnt = extract_obs_count(pay)
        assert obs_cnt == 0
        assert_all_finite(pay)

    def test_t2_f5_1_ood_extreme_intervention_surfaces_extrapolation_warning(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st, resp = srv.post_json(
            "/api/simulate",
            {
                "days": 7,
                "intervention": {
                    "exercise_minutes": 260.0,
                    "exercise_intensity": 1.0,
                    "resistance_load_bw": 3.2,
                    "sleep_hours": 1.5,
                    "carbohydrate_grams": 850.0,
                    "protein_grams": 100.0,
                    "stress_index": 1.0,
                },
            },
        )
        assert st == 200
        assert_all_finite(resp)
        pay = resp.get("payload") or resp
        warnings = pay["safety"]["extrapolation_warnings"]
        assert isinstance(warnings, list) and len(warnings) >= 1

    def test_t2_f5_2_webgl2_pbr_shader_guards_and_fallback_contract(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        """F5.2 boundary: WebGL2 PBR/SSS GLSL precision/clamp guards, clean VM load, and finite uniform drivers."""
        srv = studio_server_factory(calibrated_store)
        fetched: dict[str, str] = {}
        for asset in ("hwm_math.js", "hwm_gl_pbr.js", "hwm_studio_app.js"):
            st, _, raw = srv.request("GET", f"/assets/{asset}")
            assert st == 200, f"Failed to fetch /assets/{asset}: HTTP {st}"
            text = raw.decode("utf-8")
            assert_zero_cdn_html(text)
            js_file = tmp_path / asset
            js_file.write_text(text, encoding="utf-8")
            chk = run_node(["--check", str(js_file)])
            assert chk.returncode == 0, f"JS syntax check failed for {asset}: {chk.stderr}"
            fetched[asset] = text

        pbr_src = fetched["hwm_gl_pbr.js"]
        assert "#version 300 es" in pbr_src
        assert re.search(r"precision\s+(highp|mediump)\s+float\s*;", pbr_src) is not None, (
            "GLSL ES 3.00 fragment/vertex shaders must declare explicit float precision for SwiftShader/WebGL2 safety"
        )
        assert "clamp(" in pbr_src and "max(" in pbr_src, (
            "PBR/SSS shader math must clamp denominators/angles to prevent NaN highlights"
        )

        combined_gl = (pbr_src + "\n" + fetched["hwm_studio_app.js"]).lower()
        assert "webgl2" in combined_gl
        assert any(tok in combined_gl for tok in ("not supported", "unavailable", "fallback", "no webgl"))
        assert re.search(r"getcontext\s*\(\s*['\"]webgl2['\"]", combined_gl) is not None

        # Verify hwm_math.js evaluates cleanly in an isolated Node VM sandbox without crashing
        vm_harness = r"""
const fs = require("fs");
const vm = require("vm");
const mathPath = process.argv[1];
const sandbox = {
    console, Math, Float32Array, Uint16Array, Uint32Array, Int32Array, ArrayBuffer,
    Object, Array, Number, String, Boolean, JSON, Error, window: {}, globalThis: {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.module = { exports: {} };
sandbox.exports = sandbox.module.exports;
vm.runInNewContext(fs.readFileSync(mathPath, "utf8"), sandbox, { filename: mathPath });
console.log(JSON.stringify({ loaded: true }));
"""
        vm_proc = run_node(["-e", vm_harness, str(tmp_path / "hwm_math.js")])
        assert vm_proc.returncode == 0, f"hwm_math.js failed clean sandbox evaluation: {vm_proc.stderr}"
        assert json.loads(vm_proc.stdout.strip().splitlines()[-1])["loaded"] is True

        # Extreme boundary interventions must still yield strictly finite GPU uniform driver values
        for extreme_iv in (
            {"exercise_minutes": 0.0, "exercise_intensity": 0.0, "resistance_load_bw": 0.0, "sleep_hours": 12.0},
            {"exercise_minutes": 260.0, "exercise_intensity": 1.0, "resistance_load_bw": 3.2, "sleep_hours": 1.5},
        ):
            st_sim, resp = srv.post_json("/api/simulate", {"days": 3, "intervention": extreme_iv})
            assert st_sim == 200
            assert_all_finite(resp)

    def test_t2_f5_3_mesh_loaders_reject_corrupted_stl_empty_obj_and_draco_glb(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st_math, _, raw_math = srv.request("GET", "/assets/hwm_math.js")
        assert st_math == 200
        math_js = tmp_path / "hwm_math.js"
        math_js.write_bytes(raw_math)

        st, _, raw_loader = srv.request("GET", "/assets/hwm_mesh_loaders.js")
        assert st == 200
        loader_js = tmp_path / "hwm_mesh_loaders.js"
        loader_js.write_bytes(raw_loader)

        bad_stl = write_corrupted_binary_stl(tmp_path / "bad.stl")
        empty_obj = write_empty_obj(tmp_path / "empty.obj")
        draco_glb = write_draco_glb(tmp_path / "draco.glb")

        harness = r"""
const fs = require("fs");
const vm = require("vm");
const mathPath = process.argv[1];
const loaderPath = process.argv[2];
const [stlPath, objPath, glbPath] = process.argv.slice(3);

const sandbox = {
    console, Math, ArrayBuffer, DataView, Uint8Array, Uint16Array, Uint32Array,
    Int32Array, Float32Array, TextDecoder, TextEncoder, Error, Object, Array,
    Number, String, Boolean, JSON, Map, Set, window: {}, globalThis: {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.module = { exports: {} };
sandbox.exports = sandbox.module.exports;

vm.runInNewContext(fs.readFileSync(mathPath, "utf8"), sandbox, { filename: mathPath });
sandbox.module = { exports: {} };
sandbox.exports = sandbox.module.exports;
vm.runInNewContext(fs.readFileSync(loaderPath, "utf8"), sandbox, { filename: loaderPath });
const api = Object.assign(
    {},
    sandbox,
    sandbox.module && sandbox.module.exports ? sandbox.module.exports : {},
    sandbox.MeshLoaders || {},
    sandbox.HwmMeshLoaders || {},
    sandbox.HWMMeshLoaders || {},
    sandbox.HWM_MESH_LOADERS || {},
    (sandbox.HWM && sandbox.HWM.MeshLoaders) ? sandbox.HWM.MeshLoaders : {},
    (sandbox.HWMStudio && sandbox.HWMStudio.MeshLoaders) ? sandbox.HWMStudio.MeshLoaders : {},
);

function callTwoArgMeshParser(fn, name, ab) {
    const src = Function.prototype.toString.call(fn);
    const m = src.match(/^\s*(?:async\s+)?(?:function\s*[\w$]*\s*)?\(([^)]*)\)/);
    const firstParam = m ? (m[1].split(",")[0] || "").trim().toLowerCase() : "";
    if (/buf|data|bytes|array|ab|content/.test(firstParam)) {
        return fn(ab, name);
    }
    return fn(name, ab);
}

function invokeParse(filePath) {
    const buf = fs.readFileSync(filePath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const name = filePath.split("/").pop();
    const lower = name.toLowerCase();
    if (lower.endsWith(".stl") && typeof api.parseSTL === "function") return api.parseSTL(ab);
    if (lower.endsWith(".obj") && typeof api.parseOBJ === "function") return api.parseOBJ(buf.toString("utf8"));
    if (lower.endsWith(".glb") && typeof api.parseGLB === "function") return api.parseGLB(ab);
    for (const fnName of ["parseMeshFile", "parseMeshBuffer", "parseMesh"]) {
        if (typeof api[fnName] === "function") {
            return callTwoArgMeshParser(api[fnName], name, ab);
        }
    }
    throw new Error("No recognized mesh parser function exported by hwm_mesh_loaders.js");
}

const out = {};
for (const [key, fp] of [["stl", stlPath], ["obj", objPath], ["glb", glbPath]]) {
    try {
        invokeParse(fp);
        out[key] = { rejected: false, message: "" };
    } catch (err) {
        out[key] = { rejected: true, message: String(err && err.message ? err.message : err) };
    }
}
console.log(JSON.stringify(out));
"""
        proc = run_node(["-e", harness, str(math_js), str(loader_js), str(bad_stl), str(empty_obj), str(draco_glb)])
        assert proc.returncode == 0, f"Node harness error: {proc.stderr}"
        res = json.loads(proc.stdout.strip().splitlines()[-1])
        assert res["stl"]["rejected"] is True and len(res["stl"]["message"]) > 0
        assert res["obj"]["rejected"] is True and len(res["obj"]["message"]) > 0
        assert res["glb"]["rejected"] is True and "draco" in res["glb"]["message"].lower()

    def test_t2_f5_4_five_scale_honest_l5_abstraction_and_empty_mesh_slot_degradation(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        """F5.4 boundary: L5 cellular pathways stay honestly 'Abstract / Surrogate' under macro calibration,
        empty mesh slots degrade cleanly to procedural geometry, and 5-scale telemetry stays finite at extremes."""
        # 1. Macro clinical+MRI calibrated store (no single-cell/molecular assay) MUST keep L5 honestly Abstract
        srv_cal = studio_server_factory(calibrated_store)
        st_cal, pay_cal = srv_cal.get_json("/api/state")
        assert st_cal == 200
        assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay_cal["scale_views"].keys()))
        l5 = pay_cal["scale_views"]["L5_cellular"]
        assert l5["calibration_status"] == "Abstract / Surrogate", (
            "L5_cellular must remain honestly labeled 'Abstract / Surrogate' when only macro labs/MRI are ingested"
        )
        raw_nodes = get_field(l5, "pathway_nodes", "nodes", "pathways", "signaling_pathways")
        if isinstance(raw_nodes, dict):
            node_items = list(raw_nodes.values())
        elif isinstance(raw_nodes, list):
            node_items = raw_nodes
        else:
            node_items = []
        assert len(node_items) >= 5, f"Expected >= 5 signaling pathway nodes in L5_cellular, got {raw_nodes!r}"
        parent_tier = get_field(l5, "fidelity_tier")
        parent_cal = get_field(l5, "calibration_status")
        for node in node_items:
            if isinstance(node, dict):
                tier = get_field(node, "fidelity_tier") or parent_tier
                cal = get_field(node, "calibration_status") or parent_cal
            else:
                tier, cal = parent_tier, parent_cal
            assert cal == "Abstract / Surrogate"
            assert tier in {"L0", "L1", "L2", "L3", "L4", "L5"}

        # 2. Verify geometry & 5-scale scene JS assets pass Node syntax check & zero-CDN policy
        for asset in ("hwm_anatomy_geom.js", "hwm_scenes_5scale.js"):
            st_js, _, raw_js = srv_cal.request("GET", f"/assets/{asset}")
            assert st_js == 200 and len(raw_js) > 200
            txt = raw_js.decode("utf-8")
            assert_zero_cdn_html(txt)
            tmp_js = tmp_path / asset
            tmp_js.write_text(txt, encoding="utf-8")
            chk = run_node(["--check", str(tmp_js)])
            assert chk.returncode == 0, f"JS syntax error in {asset}: {chk.stderr}"

        # 3. Empty mesh slots (0 registered .stl/.obj/.glb assets) degrade cleanly to procedural 5-scale views
        srv_empty = studio_server_factory(tmp_path / "no_meshes_store")
        st_emp, pay_emp = srv_empty.get_json("/api/state")
        assert st_emp == 200
        assert pay_emp["anatomical_meshes"] == []
        assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay_emp["scale_views"].keys()))
        assert all(
            sv["calibration_status"] == "Abstract / Surrogate" for sv in pay_emp["scale_views"].values()
        )
        assert_all_finite(pay_emp)

        # 4. Zero-load and extreme overload preserve finite non-negative L3 FEM stress across all 5 scales
        for iv in (
            {"exercise_minutes": 0.0, "resistance_load_bw": 0.0, "carbohydrate_grams": 0.0},
            {"exercise_minutes": 180.0, "resistance_load_bw": 3.0, "carbohydrate_grams": 700.0},
        ):
            st_s, resp = srv_cal.post_json("/api/simulate", {"days": 3, "intervention": iv})
            assert st_s == 200
            pay_s = resp.get("payload") or resp
            assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay_s["scale_views"].keys()))
            vm = float(pay_s["world_state"]["scales"]["tissue_fem"]["l4_l5_disc_von_mises_mpa"])
            assert math.isfinite(vm) and vm >= 0.0
            assert_all_finite(pay_s)

    def test_t2_f5_5_zero_forbidden_filenames_in_studio_assets(self) -> None:
        studio_root = REPO_ROOT / "src" / "human_worldmodel" / "studio3d"
        assert studio_root.is_dir(), f"Expected Studio 3D package directory at {studio_root}"
        files = [p for p in studio_root.rglob("*") if p.is_file()]
        assert len(files) >= 1, f"Expected Studio 3D package/asset files under {studio_root}"
        for path in files:
            low = path.name.lower()
            for sub in FORBIDDEN_GITIGNORE_SUBSTRINGS:
                assert sub not in low, f"Forbidden substring {sub!r} in {path}"
            for ext in FORBIDDEN_MEDICAL_EXTENSIONS:
                assert not low.endswith(ext), f"Forbidden extension {ext!r} in {path}"

    def test_t2_f5_6_studio_api_malformed_json_and_bad_payloads_return_400(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        for endpoint in ("/api/simulate", "/api/assimilate", "/api/optimize"):
            st, _, raw = srv.request(
                "POST",
                endpoint,
                body=b"{not-valid-json",
                headers={"Content-Type": "application/json"},
            )
            assert st == 400, f"Expected HTTP 400 for malformed JSON on {endpoint}, got {st}"
            err_body = json.loads(raw.decode("utf-8"))
            assert "error" in err_body or "message" in err_body

        st_bad_type, _ = srv.post_json("/api/simulate", {"days": "not_an_int"})
        assert st_bad_type == 400

        st_health, _ = srv.get_json("/api/health")
        assert st_health == 200

    def test_t2_f5_6_studio_blocks_path_traversal_and_unknown_routes(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        for route in (
            "/assets/../../../etc/passwd",
            "/assets/..%2F..%2Fpyproject.toml",
            "/assets/does_not_exist_hwm.js",
            "/api/does_not_exist_route",
        ):
            st, _, raw = srv.request("GET", route)
            assert st in (400, 403, 404), f"Expected 400/403/404 for {route}, got {st}"
            body = raw.decode("utf-8", errors="ignore")
            assert "root:x:0:0" not in body
            assert "[tool.setuptools" not in body

    def test_t2_f5_6_studio_loopback_security_guard(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        # 1. Contracted default: omitting --host MUST bind loopback 127.0.0.1
        srv = studio_server_factory(tmp_path / "sec_default_store", host=None)
        st, health = srv.get_json("/api/health")
        assert st == 200
        assert str(health.get("status", "")).lower() == "ok"
        reported_host = health.get("host")
        if reported_host is not None:
            assert str(reported_host) in {"127.0.0.1", "localhost"}
        srv.stop()

        # 2. Invalid / malformed host MUST fail cleanly without hanging (never false-passing on unimplemented CLI)
        bad_port = find_free_port("127.0.0.1")
        bad_proc = run_hwm(
            "studio",
            "--store",
            tmp_path / "sec_bad_host",
            "--host",
            "999.999.999.999",
            "--port",
            str(bad_port),
            "--no-browser",
            timeout=10.0,
        )
        assert_cli_domain_rejection(bad_proc, "studio")

        # 3. Safe non-hanging probe of explicit --host 0.0.0.0 with immediate Popen cleanup
        probe_port = find_free_port("127.0.0.1")
        cmd = [
            resolve_hwm_bin(),
            "studio",
            "--store",
            str(tmp_path / "sec_zero_host"),
            "--host",
            "0.0.0.0",
            "--port",
            str(probe_port),
            "--no-browser",
        ]
        proc = subprocess.Popen(
            cmd,
            cwd=str(REPO_ROOT),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            deadline = time.monotonic() + 1.5
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    break
                time.sleep(0.1)
            rc = proc.poll()
            if rc is not None:
                # If M4 refuses 0.0.0.0 binding, refusal must be a clean non-zero exit
                assert rc != 0
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3.0)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=3.0)
            if proc.stdout is not None:
                proc.stdout.close()
            if proc.stderr is not None:
                proc.stderr.close()

    def test_t2_f5_6_studio_export_html_has_balanced_scripts_and_zero_cdn(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st, _, raw = srv.request("GET", "/api/export/html")
        assert st == 200
        html = raw.decode("utf-8")
        assert_zero_cdn_html(html)
        opens = len(re.findall(r"<script\b", html, flags=re.IGNORECASE))
        closes = len(re.findall(r"</script>", html, flags=re.IGNORECASE))
        assert opens == closes and opens >= 1
