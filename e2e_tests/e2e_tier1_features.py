"""Tier 1 E2E Feature Coverage Tests (Happy Paths across Pillars 1-5, F1.1-F5.6).

All tests are strictly opaque-box against the public CLI, localhost Studio HTTP
API, and documented Python Interface Contracts in ``PROJECT.md``. New Pillar 1-5
modules are imported lazily inside test bodies so pytest collection succeeds
cleanly prior to milestone completion.
"""

from __future__ import annotations

import importlib
import inspect
import json
import math
import random
import re
from pathlib import Path
from typing import Any

import pytest

from conftest import (
    CANONICAL_BODY_SYSTEMS,
    CANONICAL_EVOLUTION_SLOTS,
    CANONICAL_PLUGIN_IDS,
    CANONICAL_SCALE_VIEWS,
    REPO_ROOT,
    STUDIO_JS_ASSETS,
    SYNTH_CHECKUP_CSV,
    SYNTH_MRI_JSON,
    assert_alara_non_ionizing_recommendations,
    assert_all_finite,
    assert_hybrid_embeds_3d_canvas,
    assert_zero_cdn_html,
    collect_ci_records,
    collect_numbers_for_keys,
    collect_rate_values,
    extract_benchmark_entries,
    extract_ci_pair,
    extract_embedded_json,
    extract_obs_count,
    extract_pareto_list,
    extract_solution_safety_metric,
    extract_solution_safety_value,
    extract_trial_arms,
    find_obs_by_keywords,
    get_field,
    inspect_studio_in_browser,
    populate_calibrated_store,
    recent_utc_iso,
    run_hwm,
    run_node,
    write_synthetic_c3d,
    write_synthetic_cgm_mgdl_csv,
    write_synthetic_cgm_mmol_csv,
    write_synthetic_nifti1,
    write_synthetic_omop_csv,
    write_synthetic_omop_json,
    write_synthetic_opencap_mot,
    write_synthetic_opencap_trc,
    write_synthetic_semg_csv,
    write_synthetic_vcf_pgx_prs,
    write_synthetic_vcf_two_variant,
    write_synthetic_wearables_csv,
    write_synthetic_wearables_json,
    write_totalsegmentator_stats_json,
    write_valid_ascii_stl,
    write_valid_binary_stl,
    write_valid_glb,
    write_valid_obj,
)

pytestmark = pytest.mark.tier1

# Aliases to canonical shared opaque-box extractors in conftest.py
_extract_pareto_list = extract_pareto_list
_extract_benchmark_entries = extract_benchmark_entries
_extract_trial_arms = extract_trial_arms
_collect_numbers_for_keys = collect_numbers_for_keys
_collect_ci_records = collect_ci_records


# ===========================================================================
# PILLAR 1: Data Lake v2, Packaging Hygiene & Multimodal Ingestion (F1.1-F1.9)
# ===========================================================================


class TestPillar1StoreAndHygiene:
    """Features F1.1-F1.4: Packaging/audit hygiene, TwinStore v2, SHA-256 dedup, Schema validator."""

    def test_t1_f1_1_repo_audit_and_gitignore_hygiene(self) -> None:
        proc = run_hwm("audit-repo", check=True)
        assert "PASSED" in proc.stdout.upper()

        gitignore_text = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
        assert ".agents" in gitignore_text, ".agents/ must be ignored in .gitignore (F1.1)"
        assert "*.sqlite" in gitignore_text, "*.sqlite* must be ignored in .gitignore (F1.1)"

        pyproject_text = (REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8")
        assert "[tool.setuptools.package-data]" in pyproject_text

        schema_files = sorted((REPO_ROOT / "schemas").glob("*.schema.json"))
        assert len(schema_files) == 3

    def test_t1_f1_2_twinstore_dual_write_sqlite_and_json(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "twin"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-E2E0001")
        updater = TwinUpdater(store)
        report = updater.ingest_file(SYNTH_CHECKUP_CSV)
        store.save()

        json_path = store_dir / "twin_state.json"
        sqlite_path = store_dir / "twin_store.sqlite"
        assert json_path.exists() and json_path.stat().st_size > 0
        assert sqlite_path.exists() and sqlite_path.stat().st_size > 0
        assert report.observations_ingested == 12

        all_obs = store.query_observations()
        assert len(all_obs) == 12
        glu_obs = store.query_observations(metric="fasting_glucose_mg_dl")
        assert len(glu_obs) == 1
        assert math.isclose(glu_obs[0].value, 91.0, abs_tol=1e-6)

    def test_t1_f1_2_twinstore_subject_pseudonym_reload(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "reload_twin"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-SNUH777888")
        TwinUpdater(store).ingest_file(SYNTH_MRI_JSON)
        store.save()

        reloaded = TwinStore(store_dir)
        assert reloaded.subject_pseudonym == "SUBJ-SNUH777888"
        assert reloaded.data["subject_pseudonym"] == "SUBJ-SNUH777888"
        history = reloaded.query_state_history()
        assert len(history) >= 1

    def test_t1_f1_2_twinstore_prospective_splits_and_exports(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.normalizer import NormalizedObservation
        from human_worldmodel.twin.schema_validator import validate_against_schema
        from human_worldmodel.twin.store import TwinStore

        store = TwinStore(tmp_path / "split_twin", subject_pseudonym="SUBJ-SPLIT001")
        obs = [
            NormalizedObservation(
                metric="fasting_glucose_mg_dl",
                value=90.0 + i,
                unit="mg/dL",
                modality="blood_lab",
                observed_at=f"2026-12-{i + 1:02d}T08:00:00Z",
                source="synthetic",
                loinc_code="2345-7",
            )
            for i in range(10)
        ]
        inserted = store.append_observations(
            obs,
            source_name="longitudinal_10d.json",
            source_sha256="a" * 64,
            adapter="synthetic",
        )
        assert inserted == 10
        store.save()

        train, val = store.get_prospective_splits(split_ratio=0.7)
        assert len(train) == 7
        assert len(val) == 3
        assert max(o.observed_at for o in train) <= min(o.observed_at for o in val)

        snapshot = store.export_snapshot()
        assert snapshot["subject_pseudonym"] == "SUBJ-SPLIT001"
        assert "system_fidelities" in snapshot
        assert "ingested_sources" in snapshot

        manifest = store.export_manifest()
        assert validate_against_schema(manifest, "person_manifest.schema.json") == []

    def test_t1_f1_2_twinstore_mesh_asset_registration(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = tmp_path / "mesh_twin"
        stl_path = write_valid_ascii_stl(tmp_path / "liver.stl")
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-MESH001")
        rec = store.register_mesh_asset(
            "liver",
            stl_path,
            modality="mri",
            volume_ml=1480.0,
            fidelity="L2",
        )
        assert rec["organ_id"] == "liver"
        assert math.isclose(float(rec["volume_ml"]), 1480.0, abs_tol=1e-6)
        assert rec["fidelity"] == "L2"
        assert re.fullmatch(r"[a-f0-9]{64}", str(rec["sha256"]))
        store.save()

        reloaded = TwinStore(store_dir)
        meshes = reloaded.list_mesh_assets()
        assert len(meshes) == 1
        assert meshes[0]["organ_id"] == "liver"
        assert meshes[0]["sha256"] == rec["sha256"]

    def test_t1_f1_3_sha256_lineage_and_dedup_force_toggle(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store = TwinStore(tmp_path / "dedup_twin", subject_pseudonym="SUBJ-DEDUP01")
        updater = TwinUpdater(store)

        r1 = updater.ingest_file(SYNTH_CHECKUP_CSV)
        assert re.fullmatch(r"[a-f0-9]{64}", r1.source_sha256)
        assert r1.observations_ingested == 12
        assert r1.duplicate_source_skipped is False
        assert store.has_ingested_sha256(r1.source_sha256) is True

        r2 = updater.ingest_file(SYNTH_CHECKUP_CSV, force=False)
        assert r2.duplicate_source_skipped is True
        assert r2.observations_ingested == 0
        assert store.data["observations_count"] == 12

        r3 = updater.ingest_file(SYNTH_CHECKUP_CSV, force=True)
        assert r3.duplicate_source_skipped is False
        assert r3.observations_ingested == 12

    def test_t1_f1_4_schema_validator_passes_all_three_canonical_schemas(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.schema_validator import validate_against_schema
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        manifest = {
            "schema_version": "1.0.0",
            "subject_pseudonym": "SUBJ-VAL00001",
            "coordinate_frame": "subject_ras_v1",
            "created_at": "2026-12-10T08:00:00Z",
            "modalities": [
                {
                    "modality_id": "mod_lab_1",
                    "category": "blood_lab",
                    "standard": "OMOP-CDM-5.4",
                    "acquired_at": "2026-12-10T08:00:00Z",
                    "sha256": "0" * 64,
                    "deidentified": True,
                }
            ],
        }
        event = {
            "event_id": "evt_001",
            "subject_pseudonym": "SUBJ-VAL00001",
            "observed_at": "2026-12-10T08:00:00Z",
            "loinc_code": "2345-7",
            "name": "fasting_glucose_mg_dl",
            "value": 92.0,
            "unit": "mg/dL",
            "source": "snuh_ehr",
        }
        world_state = {
            "timestamp": "2026-12-10T08:00:00Z",
            "subject_pseudonym": "SUBJ-VAL00001",
            "scales": {
                "musculoskeletal": {"banister_fitness_index": 0.5},
                "tissue_fem": {"l4_l5_disc_von_mises_mpa": 1.2},
                "physiology": {"fasting_glucose_mg_dl": 92.0},
                "neural": {"cns_fatigue_index": 0.2},
                "cellular": {"pathway_mtor_activity": 0.6},
            },
            "uncertainty": {
                "physiology.fasting_glucose_mg_dl": {"ci90_low": 85.0, "ci90_high": 99.0}
            },
        }
        assert validate_against_schema(manifest, "person_manifest.schema.json") == []
        assert validate_against_schema(event, "biomarker_event.schema.json") == []
        assert validate_against_schema(world_state, "world_state.schema.json") == []

        store = TwinStore(tmp_path / "val_store", subject_pseudonym="SUBJ-VAL00001")
        TwinUpdater(store).ingest_file(SYNTH_CHECKUP_CSV)
        assert store.validate() == []

    def test_t1_f1_2_vvuq_residual_persistence_and_query(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = tmp_path / "vvuq_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-VVUQ001")
        store.record_vvuq_residual(
            "2026-12-10T08:00:00Z",
            "physiology.fasting_glucose_mg_dl",
            predicted=92.0,
            actual=95.0,
            ci90_low=85.0,
            ci90_high=99.0,
            ci95_low=83.0,
            ci95_high=101.0,
            epistemic_std=2.5,
            aleatoric_std=3.0,
            source_sha256="b" * 64,
        )
        store.save()

        reloaded = TwinStore(store_dir)
        rows = reloaded.query_vvuq_residuals(metric="physiology.fasting_glucose_mg_dl")
        assert len(rows) == 1
        rec = rows[0]
        assert math.isclose(float(rec["predicted"]), 92.0, abs_tol=1e-6)
        assert math.isclose(float(rec["actual"]), 95.0, abs_tol=1e-6)
        assert math.isclose(float(rec["ci90_low"]), 85.0, abs_tol=1e-6)
        assert math.isclose(float(rec["ci95_high"]), 101.0, abs_tol=1e-6)


class TestPillar1MultimodalAdapters:
    """Features F1.5-F1.9: OMOP CDM, CGM, Wearables, NIfTI/TotalSeg, OpenCap/C3D/sEMG, VCF PGx/PRS."""

    def test_t1_f1_5_omop_cdm_v54_csv_ingestion(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        omop_csv = write_synthetic_omop_csv(tmp_path / "omop_measurement.csv")
        store = TwinStore(tmp_path / "omop_csv_store", subject_pseudonym="SUBJ-OMOP001")
        report = TwinUpdater(store).ingest_file(omop_csv)

        assert report.observations_ingested >= 10
        obs = store.query_observations()
        by_metric = {o.metric: o for o in obs}
        assert "fasting_glucose_mg_dl" in by_metric
        assert math.isclose(by_metric["fasting_glucose_mg_dl"].value, 94.0, abs_tol=1e-4)
        assert math.isclose(by_metric["hba1c_pct"].value, 5.3, abs_tol=1e-4)
        assert math.isclose(by_metric["ldl_mg_dl"].value, 92.0, abs_tol=1e-4)
        assert math.isclose(by_metric["systolic_bp_mmhg"].value, 118.0, abs_tol=1e-4)
        assert math.isclose(by_metric["egfr_ml_min_173m2"].value, 104.0, abs_tol=1e-4)
        assert report.system_fidelities["endocrine_metabolic"] >= "L1"
        assert report.system_fidelities["renal_urinary"] >= "L1"

    def test_t1_f1_5_omop_cdm_v54_json_ingestion(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        omop_json = write_synthetic_omop_json(tmp_path / "omop_measurement.json")
        store = TwinStore(tmp_path / "omop_json_store", subject_pseudonym="SUBJ-OMOP002")
        report = TwinUpdater(store).ingest_file(omop_json)

        assert report.observations_ingested >= 10
        by_metric = {o.metric: o for o in store.query_observations()}
        assert math.isclose(by_metric["fasting_glucose_mg_dl"].value, 94.0, abs_tol=1e-4)
        assert math.isclose(by_metric["body_mass_kg"].value, 74.0, abs_tol=1e-4)

    def test_t1_f1_6_cgm_dexcom_mgdl_summary_metrics(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        cgm_csv = write_synthetic_cgm_mgdl_csv(tmp_path / "dexcom_cgm.csv")
        store = TwinStore(tmp_path / "cgm_mgdl_store", subject_pseudonym="SUBJ-CGM0001")
        report = TwinUpdater(store).ingest_file(cgm_csv)

        assert report.observations_ingested >= 4
        obs = store.query_observations()
        mean_obs = find_obs_by_keywords(obs, exact_names=("cgm_mean_glucose_mg_dl",), substrings=("mean_glucose",))
        tir_obs = find_obs_by_keywords(obs, exact_names=("glucose_tir_70_180_pct",), substrings=("tir",))
        cv_obs = find_obs_by_keywords(obs, exact_names=("glucose_cv_pct",), substrings=("_cv", "glycemic_variability"))
        peak_obs = find_obs_by_keywords(obs, exact_names=("postprandial_peak_glucose_mg_dl",), substrings=("peak",))

        assert mean_obs and math.isclose(mean_obs[0].value, 125.0, abs_tol=0.6)
        assert tir_obs and math.isclose(tir_obs[0].value, 80.0, abs_tol=0.6)
        assert cv_obs and 30.0 <= cv_obs[0].value <= 34.0
        assert peak_obs and 175.0 <= peak_obs[0].value <= 190.5
        assert "bio.metabolic_hepatic" in report.plugins_updated

    def test_t1_f1_6_cgm_libre_mmol_auto_conversion(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        cgm_mmol = write_synthetic_cgm_mmol_csv(tmp_path / "libre_cgm_mmol.csv")
        store = TwinStore(tmp_path / "cgm_mmol_store", subject_pseudonym="SUBJ-CGM0002")
        report = TwinUpdater(store).ingest_file(cgm_mmol)

        assert report.observations_ingested >= 4
        obs = store.query_observations()
        mean_obs = find_obs_by_keywords(obs, exact_names=("cgm_mean_glucose_mg_dl",), substrings=("mean_glucose",))
        tir_obs = find_obs_by_keywords(obs, exact_names=("glucose_tir_70_180_pct",), substrings=("tir",))
        cv_obs = find_obs_by_keywords(obs, exact_names=("glucose_cv_pct",), substrings=("_cv", "glycemic_variability"))

        assert mean_obs and math.isclose(mean_obs[0].value, 125.0, abs_tol=1.2)
        assert tir_obs and math.isclose(tir_obs[0].value, 80.0, abs_tol=1.2)
        assert cv_obs and 30.0 <= cv_obs[0].value <= 34.0

    def test_t1_f1_7_wearables_csv_longitudinal_ingestion(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        wear_csv = write_synthetic_wearables_csv(tmp_path / "garmin_daily.csv", days=7, sleep_eff_pct=True)
        store = TwinStore(tmp_path / "wear_csv_store", subject_pseudonym="SUBJ-WEAR001")
        report = TwinUpdater(store).ingest_file(wear_csv)

        assert report.observations_ingested >= 14
        obs = store.query_observations()
        hrv = find_obs_by_keywords(obs, exact_names=("hrv_rmssd_ms",), substrings=("hrv",))
        rhr = find_obs_by_keywords(obs, exact_names=("resting_hr_bpm",), substrings=("resting_hr", "resting_heart"))
        sleep = find_obs_by_keywords(obs, exact_names=("sleep_efficiency",), substrings=("sleep_eff",))
        vo2 = find_obs_by_keywords(obs, exact_names=("vo2max_ml_kg_min",), substrings=("vo2",))
        steps = find_obs_by_keywords(obs, exact_names=("daily_steps", "steps"), substrings=("step",))

        assert hrv and all(60.0 <= o.value <= 76.0 for o in hrv)
        assert rhr and all(52.0 <= o.value <= 60.0 for o in rhr)
        assert sleep and all(0.80 <= o.value <= 0.95 for o in sleep)
        assert vo2 and all(45.0 <= o.value <= 48.0 for o in vo2)
        assert steps and all(8000.0 <= o.value <= 12500.0 for o in steps)

    def test_t1_f1_7_wearables_json_oura_mixed_sleep_efficiency(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        wear_json = write_synthetic_wearables_json(tmp_path / "oura_summary.json")
        store = TwinStore(tmp_path / "wear_json_store", subject_pseudonym="SUBJ-WEAR002")
        report = TwinUpdater(store).ingest_file(wear_json)

        assert report.observations_ingested >= 6
        sleep = find_obs_by_keywords(
            store.query_observations(),
            exact_names=("sleep_efficiency",),
            substrings=("sleep_eff",),
        )
        assert len(sleep) == 2
        assert all(0.89 <= o.value <= 0.93 for o in sleep)
        assert "bio.cardiovascular" in report.plugins_updated
        assert "bio.neural_brain" in report.plugins_updated

    def test_t1_f1_8_imaging_nifti_and_totalsegmentator_json(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        nii_path = tmp_path / "liver.nii"
        niigz_path = tmp_path / "liver.nii.gz"
        expected_ml = write_synthetic_nifti1(nii_path, compress=False)
        expected_gz_ml = write_synthetic_nifti1(niigz_path, compress=True)
        assert math.isclose(expected_ml, 1450.0) and math.isclose(expected_gz_ml, 1450.0)

        s_nii = TwinStore(tmp_path / "store_nii", subject_pseudonym="SUBJ-IMG0001")
        r_nii = TwinUpdater(s_nii).ingest_file(nii_path)
        assert r_nii.observations_ingested >= 1
        vol_nii = find_obs_by_keywords(s_nii.query_observations(), substrings=("volume", "liver"))
        assert vol_nii and any(math.isclose(o.value, 1450.0, abs_tol=1.0) for o in vol_nii)

        s_gz = TwinStore(tmp_path / "store_niigz", subject_pseudonym="SUBJ-IMG0002")
        r_gz = TwinUpdater(s_gz).ingest_file(niigz_path)
        assert r_gz.observations_ingested >= 1
        vol_gz = find_obs_by_keywords(s_gz.query_observations(), substrings=("volume", "liver"))
        assert vol_gz and any(math.isclose(o.value, 1450.0, abs_tol=1.0) for o in vol_gz)

        ts_json = write_totalsegmentator_stats_json(tmp_path / "totalsegmentator_statistics.json")
        s_ts = TwinStore(tmp_path / "store_ts", subject_pseudonym="SUBJ-IMG0003")
        r_ts = TwinUpdater(s_ts).ingest_file(ts_json)
        assert r_ts.observations_ingested >= 1
        vol_ts = find_obs_by_keywords(s_ts.query_observations(), substrings=("liver", "volume"))
        assert vol_ts and any(math.isclose(o.value, 1480.0, abs_tol=1.0) for o in vol_ts)
        assert "bio.imaging_anatomy" in r_ts.plugins_updated

    def test_t1_f1_8_mocap_opencap_mot_trc_c3d_and_semg(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        mot = write_synthetic_opencap_mot(tmp_path / "squat_kinematics.mot")
        trc = write_synthetic_opencap_trc(tmp_path / "gait_markers.trc")
        c3d = write_synthetic_c3d(tmp_path / "walk_capture.c3d")
        semg = write_synthetic_semg_csv(tmp_path / "quad_semg.csv", left_amp=100.0, right_amp=90.0)

        s_mot = TwinStore(tmp_path / "s_mot", subject_pseudonym="SUBJ-MOCAP01")
        r_mot = TwinUpdater(s_mot).ingest_file(mot)
        assert r_mot.observations_ingested >= 1
        mot_obs = s_mot.query_observations()
        flex = find_obs_by_keywords(mot_obs, substrings=("knee_flex", "knee_angle"))
        assert flex and any(math.isclose(o.value, 95.0, abs_tol=2.0) for o in flex)

        s_trc = TwinStore(tmp_path / "s_trc", subject_pseudonym="SUBJ-MOCAP02")
        r_trc = TwinUpdater(s_trc).ingest_file(trc)
        assert r_trc.observations_ingested >= 1
        trc_obs = s_trc.query_observations()
        assert len(trc_obs) >= 1 and all(math.isfinite(o.value) for o in trc_obs)

        s_c3d = TwinStore(tmp_path / "s_c3d", subject_pseudonym="SUBJ-MOCAP03")
        r_c3d = TwinUpdater(s_c3d).ingest_file(c3d)
        assert r_c3d.observations_ingested >= 1
        c3d_obs = s_c3d.query_observations()
        assert len(c3d_obs) >= 1 and all(math.isfinite(o.value) for o in c3d_obs)

        s_semg = TwinStore(tmp_path / "s_semg", subject_pseudonym="SUBJ-MOCAP04")
        r_semg = TwinUpdater(s_semg).ingest_file(semg)
        assert r_semg.observations_ingested >= 1
        sym = find_obs_by_keywords(
            s_semg.query_observations(),
            exact_names=("semg_bilateral_symmetry",),
            substrings=("symmetry", "semg"),
        )
        assert sym and any(math.isclose(o.value, 0.90, abs_tol=0.05) for o in sym)

    def test_t1_f1_9_genomics_backward_compat_2_variant_vcf(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        vcf = write_synthetic_vcf_two_variant(tmp_path / "compat_2var.vcf")
        store = TwinStore(tmp_path / "vcf_compat_store", subject_pseudonym="SUBJ-GEN0001")
        report = TwinUpdater(store).ingest_file(vcf)

        assert report.observations_ingested == 2
        assert report.system_fidelities["cellular_genomic"] == "L2"

    def test_t1_f1_9_genomics_expanded_pgx_prs_vcf(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        vcf = write_synthetic_vcf_pgx_prs(tmp_path / "expanded_pgx_prs.vcf")
        store = TwinStore(tmp_path / "vcf_pgx_store", subject_pseudonym="SUBJ-GEN0002")
        report = TwinUpdater(store).ingest_file(vcf)

        assert report.observations_ingested > 2
        assert "bio.genomics_virtual_cell" in report.plugins_updated
        assert report.system_fidelities["cellular_genomic"] >= "L2"
        obs = store.query_observations()
        assert len(obs) > 2 and all(math.isfinite(o.value) for o in obs)


# ===========================================================================
# PILLAR 2: Mechanistic Solvers, Multi-Rate & Kalman Assimilation (F2.1-F2.9)
# ===========================================================================


class TestPillar2MechanisticSolvers:
    """Features F2.1-F2.7: Numerical core and all 9 mechanistic BioPlugins."""

    def test_t1_f2_1_numerical_core_rk4_and_linear_algebra(self) -> None:
        from human_worldmodel.core.state import Intervention, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        numerics = importlib.import_module("human_worldmodel.coupling.numerics")
        public_fns = {
            name: obj
            for name, obj in inspect.getmembers(numerics, inspect.isfunction)
            if not name.startswith("_")
        }
        assert len(public_fns) >= 2, (
            f"coupling.numerics must expose public numerical helpers, found: {sorted(public_fns)}"
        )

        # Adaptive opaque-box probe of any public RK4 callable via inspect.signature
        def _decay_rhs_vec(*args: Any) -> Any:
            for arg in args:
                if isinstance(arg, (list, tuple)):
                    return [-float(v) for v in arg]
            return -float(args[-1])

        def _extract_final_val(res: Any) -> float | None:
            if isinstance(res, (int, float)) and not isinstance(res, bool):
                return float(res)
            if isinstance(res, tuple) and len(res) == 2 and isinstance(res[1], (list, tuple)) and res[1]:
                last = res[1][-1]
                return float(last[0]) if isinstance(last, (list, tuple)) and last else float(last)
            if isinstance(res, (list, tuple)) and res:
                last = res[-1]
                return float(last[0]) if isinstance(last, (list, tuple)) and last else float(last)
            return None

        rk4_candidates = [
            (name, fn) for name, fn in public_fns.items() if "rk4" in name.lower()
        ]
        assert len(rk4_candidates) >= 1, (
            f"coupling.numerics must expose an RK4 callable (F2.1); public functions: {sorted(public_fns)}"
        )

        rk4_verified = False
        for name, fn in rk4_candidates:
            sig = inspect.signature(fn)
            params = list(sig.parameters.values())
            pnames = [p.name.lower() for p in params]
            is_multistep = any(
                k in pnames for k in ("t1", "t_end", "t_final", "duration", "steps", "n_steps", "num_steps")
            ) or "integrate" in name.lower()

            for use_scalar in (False, True):
                y_init: Any = 1.0 if use_scalar else [1.0]
                rhs = (lambda *a: -float(a[-1])) if use_scalar else _decay_rhs_vec
                try:
                    if not is_multistep:
                        y_cur = y_init
                        t_cur = 0.0
                        dt = 0.05
                        for _ in range(20):
                            kwargs: dict[str, Any] = {}
                            pos_args: list[Any] = []
                            use_kw = all(p.kind != inspect.Parameter.POSITIONAL_ONLY for p in params)
                            for p in params:
                                pl = p.name.lower()
                                if pl in ("f", "rhs", "func", "deriv", "derivative", "ode"):
                                    val = rhs
                                elif pl in ("y", "y0", "state", "x", "u", "vals"):
                                    val = y_cur
                                elif pl in ("t", "t0", "time", "t_start"):
                                    val = t_cur
                                elif pl in ("dt", "h", "step_size", "delta_t"):
                                    val = dt
                                elif p.default is not inspect.Parameter.empty:
                                    continue
                                else:
                                    raise TypeError(f"Unrecognized RK4 parameter {p.name!r}")
                                if use_kw:
                                    kwargs[p.name] = val
                                else:
                                    pos_args.append(val)
                            y_cur = fn(**kwargs) if use_kw else fn(*pos_args)
                            t_cur += dt
                        final_val = _extract_final_val(y_cur)
                    else:
                        kwargs = {}
                        for p in params:
                            pl = p.name.lower()
                            if pl in ("f", "rhs", "func", "deriv", "derivative", "ode"):
                                kwargs[p.name] = rhs
                            elif pl in ("y", "y0", "state", "y_init", "initial_state"):
                                kwargs[p.name] = y_init
                            elif pl in ("t", "t0", "t_start", "start"):
                                kwargs[p.name] = 0.0
                            elif pl in ("t1", "t_end", "t_final", "end", "duration", "t_span"):
                                kwargs[p.name] = (0.0, 1.0) if pl == "t_span" else 1.0
                            elif pl in ("steps", "n_steps", "num_steps"):
                                kwargs[p.name] = 20
                            elif pl in ("dt", "h", "step_size"):
                                kwargs[p.name] = 0.05
                            elif p.default is inspect.Parameter.empty:
                                raise TypeError(f"Unrecognized RK4 integrator param {p.name!r}")
                        final_val = _extract_final_val(fn(**kwargs))
                except TypeError:
                    continue

                if final_val is not None:
                    assert math.isclose(final_val, math.exp(-1.0), abs_tol=1e-4), (
                        f"RK4 helper {name} inaccurate on dy/dt=-y: got {final_val}, expected {math.exp(-1.0)}"
                    )
                    rk4_verified = True
                    break
            if rk4_verified:
                break
        assert rk4_verified, (
            "No RK4 callable in human_worldmodel.coupling.numerics passed dy/dt = -y accuracy check"
        )

        # Adaptive opaque-box probe of public linear-algebra helpers (Cholesky / Gauss-Jordan / solver)
        a_mat = [[4.0, 1.0], [1.0, 3.0]]
        b_vec = [1.0, 2.0]
        linalg_tokens = ("solve", "inv", "cholesky", "gauss", "mat", "linalg")
        linalg_candidates = [
            (name, fn)
            for name, fn in public_fns.items()
            if any(tok in name.lower() for tok in linalg_tokens)
        ]
        assert len(linalg_candidates) >= 1, (
            f"coupling.numerics must expose linear algebra helpers (F2.1); found: {sorted(public_fns)}"
        )

        linalg_verified = False
        for name, fn in linalg_candidates:
            lname = name.lower()
            sig = inspect.signature(fn)
            req = [
                p
                for p in sig.parameters.values()
                if p.default is inspect.Parameter.empty
                and p.kind in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD)
            ]
            try:
                if "solve" in lname and len(req) <= 2 and len(sig.parameters) >= 2:
                    x = fn(a_mat, b_vec)
                    assert math.isclose(4.0 * x[0] + 1.0 * x[1], 1.0, abs_tol=1e-7)
                    assert math.isclose(1.0 * x[0] + 3.0 * x[1], 2.0, abs_tol=1e-7)
                    linalg_verified = True
                    break
                if "inv" in lname and len(req) <= 1:
                    inv = fn(a_mat)
                    x0 = inv[0][0] * b_vec[0] + inv[0][1] * b_vec[1]
                    x1 = inv[1][0] * b_vec[0] + inv[1][1] * b_vec[1]
                    assert math.isclose(4.0 * x0 + 1.0 * x1, 1.0, abs_tol=1e-7)
                    assert math.isclose(1.0 * x0 + 3.0 * x1, 2.0, abs_tol=1e-7)
                    linalg_verified = True
                    break
                if "cholesky" in lname and "solve" not in lname and len(req) <= 1:
                    chol = fn(a_mat)
                    r00 = chol[0][0] * chol[0][0]
                    r01 = chol[0][0] * chol[1][0]
                    r11 = chol[1][0] * chol[1][0] + chol[1][1] * chol[1][1]
                    assert math.isclose(r00, 4.0, abs_tol=1e-7)
                    assert math.isclose(r01, 1.0, abs_tol=1e-7)
                    assert math.isclose(r11, 3.0, abs_tol=1e-7)
                    linalg_verified = True
                    break
            except TypeError:
                continue
        assert linalg_verified, (
            "No linear-algebra callable in human_worldmodel.coupling.numerics passed accuracy check"
        )

        # Contracted end-to-end numerical determinism & boundedness via MultiscaleOrchestrator.step()
        iv = Intervention(
            exercise_minutes=45.0,
            exercise_intensity=0.7,
            resistance_load_bw=1.0,
            carbohydrate_grams=240.0,
            sleep_hours=7.5,
        )
        run_states = []
        for _ in range(2):
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState(subject_pseudonym="SUBJ-NUM0001")
            for _ in range(7):
                st, _ = orch.step(st, iv)
            run_states.append(st)
        assert run_states[0].scales == run_states[1].scales, "MultiscaleOrchestrator.step() must be deterministic"
        assert_all_finite(run_states[0].scales)

    def test_t1_f2_2_bergman_meal_response_and_glut4_exercise(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        base = WorldState(subject_pseudonym="SUBJ-BERG001")

        s_low, _ = orch.step(base.clone(), Intervention(carbohydrate_grams=80.0, exercise_minutes=0.0))
        s_high, _ = orch.step(base.clone(), Intervention(carbohydrate_grams=380.0, exercise_minutes=0.0))
        s_ex, _ = orch.step(
            base.clone(),
            Intervention(carbohydrate_grams=380.0, exercise_minutes=60.0, exercise_intensity=0.75),
        )

        for key in (
            "cgm_mean_glucose_mg_dl",
            "glucose_tir_70_180_pct",
            "glucose_cv_pct",
            "glucose_nadir_mg_dl",
            "homa_ir_proxy",
            "insulin_sensitivity_si",
        ):
            val = s_high.get_metric(ScaleLevel.PHYSIOLOGY, key, default=None)
            assert val is not None and math.isfinite(val), f"Missing canonical metabolic metric {key}"

        peak_low = s_low.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
        peak_high = s_high.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
        peak_ex = s_ex.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
        mean_low = s_low.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
        mean_high = s_high.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
        mean_ex = s_ex.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")

        assert peak_high > peak_low
        assert mean_high > mean_low
        assert peak_ex < peak_high
        assert mean_ex < mean_high
        for v in (peak_low, peak_high, peak_ex, mean_low, mean_high, mean_ex):
            assert 40.0 <= v <= 450.0

    def test_t1_f2_2_bergman_hepatic_pdff_insulin_resistance(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry
        from human_worldmodel.twin.normalizer import NormalizedObservation

        meal = Intervention(carbohydrate_grams=250.0, exercise_minutes=0.0, sleep_hours=7.5)

        reg_low = BioPluginRegistry.with_builtin_pack()
        obs_low = [NormalizedObservation("liver_fat_pdff_pct", 3.0, "%", "mri", "2026-12-10T08:00:00Z", "mri")]
        for p in reg_low.ordered_plugins():
            p.assimilate(obs_low)
        s_low, _ = reg_low.build_orchestrator().step(WorldState("SUBJ-PDFF01"), meal)

        reg_high = BioPluginRegistry.with_builtin_pack()
        obs_high = [NormalizedObservation("liver_fat_pdff_pct", 18.0, "%", "mri", "2026-12-10T08:00:00Z", "mri")]
        for p in reg_high.ordered_plugins():
            p.assimilate(obs_high)
        s_high, _ = reg_high.build_orchestrator().step(WorldState("SUBJ-PDFF02"), meal)

        assert s_high.get_metric(ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si") < s_low.get_metric(
            ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si"
        )
        assert s_high.get_metric(ScaleLevel.PHYSIOLOGY, "homa_ir_proxy") > s_low.get_metric(
            ScaleLevel.PHYSIOLOGY, "homa_ir_proxy"
        )

    def test_t1_f2_3_windkessel_bp_ordering_and_baroreflex(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        state = WorldState("SUBJ-WIND01")
        boundaries = ()
        for _ in range(7):
            state, boundaries = orch.step(state, Intervention(exercise_minutes=30.0, exercise_intensity=0.6))

        sbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg")
        dbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg")
        map_v = state.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg")
        pp = state.get_metric(ScaleLevel.PHYSIOLOGY, "pulse_pressure_mmhg")
        co = state.get_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min")
        comp = state.get_metric(ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg")
        lf_hf = state.get_metric(ScaleLevel.PHYSIOLOGY, "lf_hf_ratio")

        assert sbp > map_v > dbp > 30.0
        assert abs(pp - (sbp - dbp)) < 1.0
        assert abs(map_v - (dbp + (sbp - dbp) / 3.0)) < 5.0
        assert 2.5 <= co <= 30.0
        assert comp > 0.2
        assert lf_hf > 0.0
        assert any(b.name == "hemodynamic_perfusion" for b in boundaries)

    def test_t1_f2_4_musculoskeletal_banister_fitness_fatigue_and_hill(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch_train = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        orch_sed = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        s_train = WorldState("SUBJ-MSK001")
        s_sed = WorldState("SUBJ-MSK002")

        for _ in range(21):
            s_train, _ = orch_train.step(
                s_train, Intervention(exercise_minutes=45.0, exercise_intensity=0.7, resistance_load_bw=1.2)
            )
            s_sed, _ = orch_sed.step(
                s_sed, Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0)
            )

        assert s_train.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index") > s_sed.get_metric(
            ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index"
        )

        orch_ac = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        base = WorldState("SUBJ-MSK003")
        s_rest, _ = orch_ac.step(base.clone(), Intervention(exercise_minutes=0.0, resistance_load_bw=0.0))
        s_heavy, _ = orch_ac.step(
            base.clone(),
            Intervention(exercise_minutes=90.0, exercise_intensity=0.9, resistance_load_bw=2.0),
        )
        assert s_heavy.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index") > s_rest.get_metric(
            ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index"
        )
        assert s_heavy.get_metric(ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness") < s_rest.get_metric(
            ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness"
        )
        hill = s_train.get_metric(ScaleLevel.MUSCULOSKELETAL, "hill_force_capacity_ratio")
        assert 0.0 < hill <= 2.5

    def test_t1_f2_4_tissue_fem_microdamage_and_wolff_remodeling(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        def run_28(iv: Intervention) -> WorldState:
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState("SUBJ-FEM001")
            for _ in range(28):
                st, _ = orch.step(st, iv)
            return st

        s_heavy = run_28(Intervention(resistance_load_bw=2.2, exercise_minutes=60.0, exercise_intensity=0.85))
        s_mod = run_28(Intervention(resistance_load_bw=1.1, exercise_minutes=35.0, exercise_intensity=0.65))
        s_sed = run_28(Intervention(resistance_load_bw=0.0, exercise_minutes=0.0, exercise_intensity=0.0))

        assert s_heavy.get_metric(ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa") > s_sed.get_metric(
            ScaleLevel.TISSUE_FEM, "l4_l5_disc_von_mises_mpa"
        )
        lumbar_h = s_heavy.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index")
        knee_h = s_heavy.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index")
        assert lumbar_h > s_sed.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index")
        assert knee_h > s_sed.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index")
        assert 0.0 <= lumbar_h <= 1.0
        assert 0.0 <= knee_h <= 1.0
        assert s_mod.get_metric(ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus") > s_sed.get_metric(
            ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus"
        )

    def test_t1_f2_5_neural_borbely_sleep_and_kuramoto_synchrony(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        def run_5(iv: Intervention) -> WorldState:
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState("SUBJ-NEU001")
            for _ in range(5):
                st, _ = orch.step(st, iv)
            return st

        s_good = run_5(Intervention(sleep_hours=8.0, stress_index=0.2))
        s_short = run_5(Intervention(sleep_hours=4.5, stress_index=0.85))

        assert s_short.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s") > s_good.get_metric(
            ScaleLevel.NEURAL, "sleep_pressure_process_s"
        )
        assert s_short.get_metric(ScaleLevel.NEURAL, "cognitive_alertness_index") < s_good.get_metric(
            ScaleLevel.NEURAL, "cognitive_alertness_index"
        )
        circ_good = s_good.get_metric(ScaleLevel.NEURAL, "circadian_alignment_index")
        circ_short = s_short.get_metric(ScaleLevel.NEURAL, "circadian_alignment_index")
        assert 0.0 <= circ_good <= 1.0
        assert 0.0 <= circ_short <= 1.0
        assert circ_short < circ_good
        sync_r = s_good.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r")
        ei = s_good.get_metric(ScaleLevel.NEURAL, "ei_balance_ratio")
        assert 0.0 <= sync_r <= 1.0
        assert ei > 0.0

    def test_t1_f2_6_cellular_pathway_perturbation_graph(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        def run_3(iv: Intervention) -> WorldState:
            orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
            st = WorldState("SUBJ-CELL01")
            for _ in range(3):
                st, _ = orch.step(st, iv)
            return st

        s_anabolic = run_3(
            Intervention(protein_grams=180.0, resistance_load_bw=1.5, exercise_minutes=45.0, sleep_hours=8.0, stress_index=0.2)
        )
        s_endurance = run_3(
            Intervention(exercise_minutes=75.0, exercise_intensity=0.75, carbohydrate_grams=150.0, resistance_load_bw=0.0)
        )
        s_stress = run_3(
            Intervention(stress_index=0.95, sleep_hours=4.5, exercise_minutes=0.0, protein_grams=60.0)
        )

        for key in (
            "pathway_mtor_activity",
            "pathway_ampk_activity",
            "pathway_nfkb_activity",
            "pathway_nrf2_activity",
            "mitochondrial_atp_flux_index",
            "cellular_ros_index",
        ):
            assert math.isfinite(s_anabolic.get_metric(ScaleLevel.CELLULAR, key))

        assert s_anabolic.get_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity") > s_stress.get_metric(
            ScaleLevel.CELLULAR, "pathway_mtor_activity"
        )
        assert s_endurance.get_metric(ScaleLevel.CELLULAR, "pathway_ampk_activity") > s_stress.get_metric(
            ScaleLevel.CELLULAR, "pathway_ampk_activity"
        )
        assert s_endurance.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index") > s_stress.get_metric(
            ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index"
        )
        assert s_stress.get_metric(ScaleLevel.CELLULAR, "pathway_nfkb_activity") > s_anabolic.get_metric(
            ScaleLevel.CELLULAR, "pathway_nfkb_activity"
        )
        assert s_stress.get_metric(ScaleLevel.CELLULAR, "cellular_ros_index") > s_anabolic.get_metric(
            ScaleLevel.CELLULAR, "cellular_ros_index"
        )

    def test_t1_f2_7_respiratory_renal_autoregulation_and_surrogate_uq(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        state = WorldState("SUBJ-RR0001")
        for _ in range(7):
            state, _ = orch.step(state, Intervention(exercise_minutes=30.0, exercise_intensity=0.6))

        egfr = state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2")
        spo2 = state.get_metric(ScaleLevel.PHYSIOLOGY, "spo2_pct")
        res = state.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score")
        ood = state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag")

        assert 15.0 <= egfr <= 160.0
        assert 85.0 <= spo2 <= 100.0
        assert not bool(ood)
        ci = state.uncertainty.get("physiology.whole_body_resilience_score")
        assert ci is not None and ci.ci90_low < res < ci.ci90_high

    def test_t1_f2_7_imaging_anatomy_slow_remodeling(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        state = WorldState("SUBJ-ANAT01")
        for _ in range(28):
            state, _ = orch.step(
                state,
                Intervention(exercise_minutes=45.0, exercise_intensity=0.65, resistance_load_bw=1.0, protein_grams=140.0),
            )
        mass = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg")
        muscle = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg")
        pdff = state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct")
        assert mass > 30.0 and math.isfinite(mass)
        assert muscle > 10.0 and math.isfinite(muscle)
        assert pdff >= 0.5 and math.isfinite(pdff)


class TestPillar2MultiRateAndAssimilation:
    """Features F2.8-F2.9: 4-tier multi-rate orchestrator, Kalman/Bayesian assimilation & drift."""

    def test_t1_f2_8_multirate_step_24pt_intraday_telemetry(self) -> None:
        from human_worldmodel.core.state import Intervention, WorldState
        from human_worldmodel.coupling.orchestrator import MultiRateConfig
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        rec = orch.step_multirate(
            WorldState("SUBJ-MR0001"),
            Intervention(
                exercise_minutes=45.0,
                exercise_intensity=0.7,
                resistance_load_bw=1.0,
                carbohydrate_grams=240.0,
                sleep_hours=7.5,
            ),
            config=MultiRateConfig(),
        )
        tel = get_field(rec, "intraday_telemetry", "intraday", "telemetry")
        assert tel is not None
        required_arrays = (
            "hours",
            "glucose_mg_dl",
            "insulin_uu_ml",
            "heart_rate_bpm",
            "systolic_bp_mmhg",
            "diastolic_bp_mmhg",
            "sleep_process_s",
            "circadian_process_c",
            "muscle_activation",
            "atp_flux",
        )
        for arr_name in required_arrays:
            arr = get_field(tel, arr_name)
            assert arr is not None and len(arr) == 24, f"{arr_name} must have 24 hourly points"
            assert all(math.isfinite(float(v)) for v in arr)

        sbp_arr = get_field(tel, "systolic_bp_mmhg")
        dbp_arr = get_field(tel, "diastolic_bp_mmhg")
        glu_arr = get_field(tel, "glucose_mg_dl")
        ins_arr = get_field(tel, "insulin_uu_ml")
        hr_arr = get_field(tel, "heart_rate_bpm")
        for i in range(24):
            assert float(sbp_arr[i]) > float(dbp_arr[i])
            assert 40.0 <= float(glu_arr[i]) <= 450.0
            assert float(ins_arr[i]) >= 0.5
            assert 32.0 <= float(hr_arr[i]) <= 220.0

    def test_t1_f2_8_multirate_backward_compat_and_weekly_remodeling(self) -> None:
        from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
        from human_worldmodel.coupling.orchestrator import MultiRateConfig
        from human_worldmodel.plugins.registry import BioPluginRegistry

        orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
        st, bounds = orch.step(WorldState("SUBJ-MR0002"), Intervention())
        assert isinstance(bounds, tuple) and len(bounds) >= 1

        comp = orch.compare_scenarios(
            WorldState("SUBJ-MR0002"),
            {
                "healthy": [
                    Intervention(exercise_minutes=45.0, exercise_intensity=0.65, sleep_hours=8.0, stress_index=0.2)
                ]
                * 14,
                "stressed": [
                    Intervention(exercise_minutes=0.0, sleep_hours=4.5, stress_index=0.95, carbohydrate_grams=350.0)
                ]
                * 14,
            },
        )
        h_res = comp["healthy"][-1].state.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score")
        s_res = comp["stressed"][-1].state.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score")
        assert h_res > s_res

        mr_state = WorldState("SUBJ-MR0002")
        cfg = MultiRateConfig()
        for _ in range(14):
            rec = orch.step_multirate(mr_state, Intervention(exercise_minutes=40.0, resistance_load_bw=1.0), config=cfg)
            mr_state = get_field(rec, "state", "world_state")
            assert mr_state is not None
        assert_all_finite(mr_state.to_dict())

    def test_t1_f2_9_kalman_predict_growth_and_update_contraction(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        metric = "fasting_glucose_mg_dl"
        b0 = ka.uncertainty_breakdown(metric)
        e0 = float(get_field(b0, "epistemic_std"))

        ka.predict(dt_days=14.0)
        b1 = ka.uncertainty_breakdown(metric)
        e1 = float(get_field(b1, "epistemic_std"))
        assert e1 > e0

        ka.update(metric, obs_value=95.0, obs_std=3.0)
        b2 = ka.uncertainty_breakdown(metric)
        e2 = float(get_field(b2, "epistemic_std"))
        assert e2 < e1

    def test_t1_f2_9_kalman_ci_nesting_and_epistemic_aleatoric_split(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        ka.predict(dt_days=7.0)
        ka.update("fasting_glucose_mg_dl", obs_value=94.0, obs_std=3.5)
        b = ka.uncertainty_breakdown("fasting_glucose_mg_dl")

        ep = float(get_field(b, "epistemic_std"))
        al = float(get_field(b, "aleatoric_std"))
        c50_lo, c50_hi = extract_ci_pair(get_field(b, "ci50"))
        c90_lo, c90_hi = extract_ci_pair(get_field(b, "ci90"))
        c95_lo, c95_hi = extract_ci_pair(get_field(b, "ci95"))

        assert ep > 0.0 and al >= 0.0
        assert c95_lo < c90_lo < c50_lo < c50_hi < c90_hi < c95_hi

    def test_t1_f2_9_kalman_alara_measurement_recommendations(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        recs = ka.recommend_next_measurements()
        assert isinstance(recs, list) and len(recs) >= 1

        assert_alara_non_ionizing_recommendations(recs)

    def test_t1_f2_9_kalman_posterior_sampling_determinism(self) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator

        ka = KalmanBayesianAssimilator()
        ka.update("fasting_glucose_mg_dl", obs_value=93.0, obs_std=3.0)
        d1 = ka.sample_posterior_params(random.Random(42), n_draws=20)
        d2 = ka.sample_posterior_params(random.Random(42), n_draws=20)
        assert len(d1) == 20
        assert d1 == d2
        assert_all_finite(d1)
        serialized = {json.dumps(row, sort_keys=True) for row in d1}
        assert len(serialized) > 1

    def test_t1_f2_9_drift_detector_recalibration_on_3_consecutive_escapes(self) -> None:
        from human_worldmodel.coupling.assimilation import DriftDetector

        detector = DriftDetector()
        residuals = [
            {
                "observed_at": recent_utc_iso(days_ago=2 - i),
                "metric": "physiology.fasting_glucose_mg_dl",
                "predicted": 92.0,
                "actual": 145.0,
                "ci95_low": 82.0,
                "ci95_high": 102.0,
            }
            for i in range(3)
        ]
        alerts = detector.evaluate(residuals)
        assert len(alerts) >= 1
        flags = [str(get_field(a, "flag", "status", default="")) for a in alerts]
        assert "RECALIBRATION_REQUIRED" in flags

    def test_t1_f2_9_updater_integration_persists_residuals_and_drift(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store = TwinStore(tmp_path / "drift_store", subject_pseudonym="SUBJ-DRIFT01")
        updater = TwinUpdater(store)
        updater.ingest_file(SYNTH_CHECKUP_CSV)

        ramping_glucose = (175.0, 210.0, 245.0, 285.0)
        last_report = None
        for day, glucose_val in enumerate(ramping_glucose, start=1):
            last_report = updater.ingest_dict(
                {
                    "modality": "blood_lab",
                    "observed_at": recent_utc_iso(hours_ago=(4 - day) * 2),
                    "metrics": {"fasting_glucose_mg_dl": glucose_val},
                },
                source_name=f"drift_day_{day}",
            )
        residuals = store.query_vvuq_residuals()
        assert len(residuals) >= 3
        assert last_report is not None
        assert len(last_report.drift_alerts) >= 1, (
            "DriftDetector must be wired into TwinUpdater and emit RECALIBRATION_REQUIRED after >=3 95% CI escapes"
        )
        drift_flags = [str(get_field(a, "flag", "status", default="")) for a in last_report.drift_alerts]
        assert "RECALIBRATION_REQUIRED" in drift_flags
        assert len(last_report.clinical_escalations) >= 1, (
            "Clinical outlier check must emit CLINICAL_ESCALATION_ADVISORY on fasting_glucose=285.0 mg/dL"
        )
        esc_flags = [str(get_field(e, "flag", "type", "code", default="")) for e in last_report.clinical_escalations]
        assert "CLINICAL_ESCALATION_ADVISORY" in esc_flags


# ===========================================================================
# PILLAR 3: Plugin SDK, AI Evolution Arena, Optimizer & Virtual Trial (F3.1-F3.4)
# ===========================================================================


class TestPillar3PluginSDK:
    """Feature F3.1: ``hwm plugin scaffold`` & ``hwm plugin validate``."""

    def test_t1_f3_1_plugin_scaffold_creates_valid_package_structure(self, tmp_path: Path) -> None:
        out_dir = tmp_path / "scaffold_pkg"
        run_hwm("plugin", "scaffold", "metabolic_microbiome", "--out", out_dir, check=True)

        py_files = list(out_dir.rglob("*.py"))
        assert len(py_files) >= 1
        combined_py = "\n".join(p.read_text(encoding="utf-8") for p in py_files)
        assert "BioPlugin" in combined_py

        pyprojects = list(out_dir.rglob("pyproject.toml"))
        assert len(pyprojects) >= 1
        assert "human_worldmodel.plugins" in pyprojects[0].read_text(encoding="utf-8")

        test_files = list(out_dir.rglob("test_*.py"))
        assert len(test_files) >= 1

    def test_t1_f3_1_plugin_scaffold_respects_custom_scale_body_system_order(self, tmp_path: Path) -> None:
        out_dir = tmp_path / "custom_pkg"
        run_hwm(
            "plugin",
            "scaffold",
            "renal_electrolyte",
            "--out",
            out_dir,
            "--scale",
            "physiology",
            "--body-system",
            "renal_urinary",
            "--order",
            "85",
            check=True,
        )
        combined = "\n".join(p.read_text(encoding="utf-8") for p in out_dir.rglob("*.py"))
        assert "PHYSIOLOGY" in combined or "physiology" in combined
        assert "renal_urinary" in combined
        assert "85" in combined

    def test_t1_f3_1_plugin_validate_passes_on_scaffolded_plugin_human_output(self, tmp_path: Path) -> None:
        out_dir = tmp_path / "val_human"
        run_hwm("plugin", "scaffold", "cardio_demo", "--out", out_dir, check=True)
        plugin_py = [p for p in out_dir.rglob("*.py") if not p.name.startswith("test_") and p.name != "__init__.py"][0]
        proc = run_hwm("plugin", "validate", plugin_py, check=True)
        assert re.search(r"\b(?:PASS(?:ED)?|VALID)\b", proc.stdout, re.IGNORECASE) is not None

    def test_t1_f3_1_plugin_validate_json_output_structured_pass(self, tmp_path: Path) -> None:
        out_dir = tmp_path / "val_json"
        run_hwm("plugin", "scaffold", "neural_demo", "--out", out_dir, check=True)
        plugin_py = [p for p in out_dir.rglob("*.py") if not p.name.startswith("test_") and p.name != "__init__.py"][0]
        proc = run_hwm("plugin", "validate", plugin_py, "--json", check=True)
        data = json.loads(proc.stdout)
        passed = get_field(data, "valid", "passed", "ok")
        assert passed is True
        assert get_field(data, "plugin_id", "target") is not None

    def test_t1_f3_1_plugin_validate_builtin_plugin_by_id(self) -> None:
        proc = run_hwm("plugin", "validate", "bio.metabolic_hepatic", "--json", check=True)
        data = json.loads(proc.stdout)
        assert get_field(data, "valid", "passed", "ok") is True

    def test_t1_f3_1_existing_hwm_plugins_still_lists_nine_builtin_plugins(self) -> None:
        proc = run_hwm("plugins", check=True)
        for pid in CANONICAL_PLUGIN_IDS:
            assert pid in proc.stdout, f"Missing built-in plugin {pid} in `hwm plugins` output"


class TestPillar3EvolutionArena:
    """Feature F3.2: AI Evolution Champion-Challenger Arena (``hwm evolution benchmark``)."""

    def test_t1_f3_2_evolution_bare_command_backward_compatibility(self) -> None:
        p1 = run_hwm("evolution", check=True)
        p2 = run_hwm("evolution", "--config", REPO_ROOT / "configs" / "ai_evolution_slots.yaml", check=True)
        for out in (p1.stdout, p2.stdout):
            for slot in CANONICAL_EVOLUTION_SLOTS:
                assert slot in out

    def test_t1_f3_2_evolution_benchmark_single_slot_writes_report_json(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "bench_single.json"
        run_hwm(
            "evolution",
            "benchmark",
            "--slot",
            "metabolic_timeseries",
            "--store",
            calibrated_store,
            "--out",
            out_json,
            check=True,
        )
        assert out_json.exists()
        data = json.loads(out_json.read_text(encoding="utf-8"))
        entries = _extract_benchmark_entries(data)
        assert len(entries) >= 1
        entry = entries[0]
        assert entry.get("slot_id") == "metabolic_timeseries"
        assert isinstance(get_field(entry, "promoted", "promote"), bool)
        assert_all_finite(data)

    def test_t1_f3_2_evolution_benchmark_all_slots_evaluates_all_seven(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "bench_all.json"
        run_hwm(
            "evolution",
            "benchmark",
            "--slot",
            "all",
            "--store",
            calibrated_store,
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        entries = _extract_benchmark_entries(data)
        slot_ids = {str(e.get("slot_id")) for e in entries}
        assert set(CANONICAL_EVOLUTION_SLOTS).issubset(slot_ids)
        assert_all_finite(data)

    def test_t1_f3_2_evolution_benchmark_prospective_metrics_bounds_and_invariants(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "bench_u.json"
        run_hwm(
            "evolution",
            "benchmark",
            "--slot",
            "unified_world_model",
            "--store",
            calibrated_store,
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        entries = _extract_benchmark_entries(data)
        entry = entries[0]
        maes = _collect_numbers_for_keys(entry, {"mae"})
        rmses = _collect_numbers_for_keys(entry, {"rmse"})
        mards = _collect_numbers_for_keys(entry, {"mard", "mard_pct"})
        covs = _collect_numbers_for_keys(entry, {"ci90_coverage_pct", "prospective_ci90_coverage_pct"})

        assert maes and all(v >= 0.0 for v in maes)
        assert rmses and all(v >= 0.0 for v in rmses)
        assert mards and all(v >= 0.0 for v in mards)
        assert covs and all(0.0 <= v <= 100.0 for v in covs)
        if get_field(entry, "promoted", "promote") is True:
            violations = _collect_numbers_for_keys(entry, {"physiological_invariant_violations", "invariant_violations"})
            challenger_blk = get_field(entry, "challenger", "challenger_metrics", default=entry)
            passed_safety = get_field(
                challenger_blk, "passed_safety", "safety_passed", "invariants_passed", default=None
            )
            assert (len(violations) >= 1 and all(v == 0 for v in violations)) or (passed_safety is True), (
                f"Promoted slot must explicitly report 0 invariant violations or passed_safety=True: {entry!r}"
            )

    def test_t1_f3_2_evolution_benchmark_reproducible_across_runs(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        r1 = tmp_path / "bench_r1.json"
        r2 = tmp_path / "bench_r2.json"
        run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", calibrated_store, "--out", r1, check=True)
        run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", calibrated_store, "--out", r2, check=True)
        d1 = json.loads(r1.read_text(encoding="utf-8"))
        d2 = json.loads(r2.read_text(encoding="utf-8"))
        e1 = _extract_benchmark_entries(d1)[0]
        e2 = _extract_benchmark_entries(d2)[0]
        assert get_field(e1, "promoted", "promote") == get_field(e2, "promoted", "promote")
        assert _collect_numbers_for_keys(e1, {"mae", "rmse"}) == _collect_numbers_for_keys(e2, {"mae", "rmse"})

    def test_t1_f3_2_evolution_benchmark_uses_longitudinal_ingested_store(self, tmp_path: Path) -> None:
        store_dir = populate_calibrated_store(tmp_path / "long_store")
        wear = write_synthetic_wearables_csv(tmp_path / "wear_14d.csv", days=14)
        run_hwm("ingest", "--store", store_dir, wear, check=True)
        out_json = tmp_path / "bench_long.json"
        run_hwm("evolution", "benchmark", "--slot", "all", "--store", store_dir, "--out", out_json, check=True)
        data = json.loads(out_json.read_text(encoding="utf-8"))
        assert len(_extract_benchmark_entries(data)) == 7
        assert_all_finite(data)


class TestPillar3ParetoOptimizer:
    """Feature F3.3: Constrained Multi-Objective Pareto Optimizer (``hwm optimize``)."""

    def test_t1_f3_3_optimize_generates_valid_pareto_report_json(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "pareto.json"
        run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "24",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        frontier = _extract_pareto_list(data)
        assert len(frontier) >= 1
        assert_all_finite(data)
        first = frontier[0]
        proto = first.get("intervention") or first.get("protocol") or first
        assert "exercise_minutes" in proto and "sleep_hours" in proto

    def test_t1_f3_3_optimize_deterministic_repeatability_with_same_seed(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        p1 = tmp_path / "opt1.json"
        p2 = tmp_path / "opt2.json"
        for p in (p1, p2):
            run_hwm("optimize", "--days", "14", "--budget", "20", "--seed", "42", "--store", calibrated_store, "--out", p, check=True)
        f1 = _extract_pareto_list(json.loads(p1.read_text(encoding="utf-8")))
        f2 = _extract_pareto_list(json.loads(p2.read_text(encoding="utf-8")))
        assert len(f1) == len(f2) and len(f1) >= 1
        assert f1 == f2

    def test_t1_f3_3_optimize_frontier_is_mathematically_non_dominated(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "pareto_nd.json"
        run_hwm("optimize", "--days", "14", "--budget", "32", "--seed", "42", "--store", calibrated_store, "--out", out_json, check=True)
        frontier = _extract_pareto_list(json.loads(out_json.read_text(encoding="utf-8")))
        assert len(frontier) >= 1

        def extract_obj(sol: dict[str, Any]) -> tuple[float, float]:
            obj = sol.get("objectives") or sol.get("metrics") or sol
            res = get_field(obj, "resilience_score", "whole_body_resilience_score", "resilience")
            aging = get_field(obj, "biological_aging_pace", "aging_pace", "predicted_biological_aging_pace")
            assert res is not None and aging is not None
            return (float(res), float(aging))

        pts = [extract_obj(s) for s in frontier]
        for i, (res_a, age_a) in enumerate(pts):
            for j, (res_b, age_b) in enumerate(pts):
                if i == j:
                    continue
                # A strictly dominates B if res_a >= res_b and age_a <= age_b with at least one strict
                dominates = (res_a >= res_b - 1e-9 and age_a <= age_b + 1e-9) and (
                    res_a > res_b + 1e-9 or age_a < age_b - 1e-9
                )
                assert not dominates, f"Pareto front violation: {pts[i]} dominates {pts[j]}"

    def test_t1_f3_3_optimize_enforces_hard_safety_constraints(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "pareto_safe.json"
        run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "32",
            "--max-injury-risk",
            "0.45",
            "--max-postprandial",
            "165",
            "--seed",
            "42",
            "--store",
            calibrated_store,
            "--out",
            out_json,
            check=True,
        )
        frontier = extract_pareto_list(json.loads(out_json.read_text(encoding="utf-8")))
        assert len(frontier) >= 1
        for sol in frontier:
            inj = extract_solution_safety_metric(
                sol, "max_injury_risk", "structural_injury_risk_index", "injury_risk", "peak_injury_risk"
            )
            ppg = extract_solution_safety_metric(
                sol,
                "max_postprandial_glucose",
                "postprandial_peak_glucose_mg_dl",
                "max_glucose_mg_dl",
                "peak_glucose_mg_dl",
                "postprandial_glucose_mg_dl",
            )
            assert inj is not None, f"Pareto solution missing injury-risk safety metric: {sol!r}"
            assert ppg is not None, f"Pareto solution missing postprandial-glucose safety metric: {sol!r}"
            assert inj <= 0.45 + 1e-6
            assert ppg <= 165.0 + 1e-6
            ood = extract_solution_safety_value(sol, "ood_warning", "ood_warning_flag")
            assert ood in (False, 0, None), f"OOD protocol leaked into feasible frontier: {sol!r}"

    def test_t1_f3_3_optimize_calibrated_store_integration(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "pareto_cal.json"
        run_hwm("optimize", "--days", "14", "--budget", "20", "--store", calibrated_store, "--seed", "7", "--out", out_json, check=True)
        raw = out_json.read_text(encoding="utf-8")
        data = json.loads(raw)
        assert "SUBJ-" in raw
        assert_all_finite(data)
        assert any(k in raw.lower() for k in ("non-diagnostic", "disclaimer", "not medical"))

    def test_t1_f3_3_optimize_respects_custom_tighter_safety_thresholds(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "pareto_tight.json"
        run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "32",
            "--max-injury-risk",
            "0.35",
            "--max-postprandial",
            "150",
            "--seed",
            "42",
            "--store",
            calibrated_store,
            "--out",
            out_json,
            check=True,
        )
        frontier = extract_pareto_list(json.loads(out_json.read_text(encoding="utf-8")))
        assert len(frontier) >= 1
        for sol in frontier:
            inj = extract_solution_safety_metric(
                sol, "max_injury_risk", "structural_injury_risk_index", "injury_risk", "peak_injury_risk"
            )
            ppg = extract_solution_safety_metric(
                sol,
                "max_postprandial_glucose",
                "postprandial_peak_glucose_mg_dl",
                "max_glucose_mg_dl",
                "peak_glucose_mg_dl",
                "postprandial_glucose_mg_dl",
            )
            assert inj is not None, f"Pareto solution missing injury-risk safety metric: {sol!r}"
            assert ppg is not None, f"Pareto solution missing postprandial-glucose safety metric: {sol!r}"
            assert inj <= 0.35 + 1e-6
            assert ppg <= 150.0 + 1e-6


class TestPillar3VirtualTrial:
    """Feature F3.4: Virtual N-of-1 Clinical Trial Engine (``hwm trial``)."""

    def test_t1_f3_4_trial_parallel_design_three_arms_succeeds(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "trial_par.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,structured_hypertrophy,metabolic_zone2",
            "--days",
            "14",
            "--draws",
            "12",
            "--design",
            "parallel",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        assert str(data.get("design", "")).lower() == "parallel"
        arms = _extract_trial_arms(data)
        assert {"baseline", "structured_hypertrophy", "metabolic_zone2"}.issubset(set(arms.keys()))
        assert_all_finite(data)

    def test_t1_f3_4_trial_abab_crossover_design_succeeds(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "trial_abab.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--days",
            "16",
            "--draws",
            "12",
            "--design",
            "abab",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        assert str(data.get("design", "")).lower() == "abab"
        arms = _extract_trial_arms(data)
        assert {"baseline", "metabolic_zone2"}.issubset(set(arms.keys()))
        assert_all_finite(data)

    def test_t1_f3_4_trial_prob_superiority_and_ate_ci90_ordering(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "trial_ci.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,structured_hypertrophy,metabolic_zone2",
            "--days",
            "14",
            "--draws",
            "15",
            "--design",
            "parallel",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        probs = _collect_numbers_for_keys(data, {"prob_superiority", "p_superiority", "probability_of_superiority"})
        assert len(probs) >= 1
        assert all(0.0 <= p <= 1.0 for p in probs)

        ci_recs = collect_ci_records(data)
        assert len(ci_recs) >= 1
        point_checked = 0
        for low, pt, high in ci_recs:
            assert low <= high + 1e-9
            if pt is not None:
                assert low - 1e-9 <= pt <= high + 1e-9
                point_checked += 1
        assert point_checked >= 1, f"Expected at least one CI90 record with a point estimate, got {ci_recs!r}"

    def test_t1_f3_4_trial_adverse_event_rates_bounded(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "trial_ae.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,structured_hypertrophy,metabolic_zone2",
            "--days",
            "14",
            "--draws",
            "12",
            "--design",
            "parallel",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        data = json.loads(out_json.read_text(encoding="utf-8"))
        ae_vals = collect_rate_values(
            data,
            scalar_keys={"adverse_event_rate", "adverse_events_rate", "safety_violation_rate", "injury_adverse_rate"},
            dict_keys={"adverse_event_rates", "adverse_events_rates", "safety_violation_rates"},
        )
        assert len(ae_vals) >= 1
        assert all(0.0 <= v <= 1.0 for v in ae_vals)

    def test_t1_f3_4_trial_mandatory_non_diagnostic_disclaimer(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_json = tmp_path / "trial_disc.json"
        run_hwm(
            "trial",
            "--days",
            "14",
            "--draws",
            "10",
            "--store",
            calibrated_store,
            "--seed",
            "42",
            "--out",
            out_json,
            check=True,
        )
        raw = out_json.read_text(encoding="utf-8").lower()
        assert any(tok in raw for tok in ("non-diagnostic", "not a medical diagnosis", "not medical", "research"))

    def test_t1_f3_4_trial_deterministic_repeatability_with_same_seed(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        t1 = tmp_path / "trial_s1.json"
        t2 = tmp_path / "trial_s2.json"
        for target in (t1, t2):
            run_hwm(
                "trial",
                "--arms",
                "baseline,metabolic_zone2",
                "--days",
                "14",
                "--draws",
                "12",
                "--design",
                "parallel",
                "--store",
                calibrated_store,
                "--seed",
                "99",
                "--out",
                target,
                check=True,
            )
        d1 = json.loads(t1.read_text(encoding="utf-8"))
        d2 = json.loads(t2.read_text(encoding="utf-8"))
        assert _extract_trial_arms(d1) == _extract_trial_arms(d2)


# ===========================================================================
# PILLAR 4: Live Twin Dashboard & Global Documentation (F4.1-F4.2)
# ===========================================================================


class TestPillar4Dashboard:
    """Feature F4.1: Live Twin Dashboard Generator (``hwm dashboard``)."""

    def test_t1_f4_1_dashboard_2d_standalone_html_and_zero_cdn(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "dash_2d.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", out_html, "--days", "14", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        assert "<!doctype html>" in html.lower()
        assert "<html" in html.lower() and "</html>" in html.lower()
        assert "<body" in html.lower() and "</body>" in html.lower()
        assert_zero_cdn_html(html)

    def test_t1_f4_1_dashboard_2d_contains_svg_ci90_10_systems_vvuq_evolution_lineage(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "dash_2d_full.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", out_html, "--days", "14", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        lower = html.lower()
        has_static_svg_shapes = "<polygon" in lower or "<path" in lower
        has_dom_svg_shapes = (
            "createelementns" in lower
            and ("'polygon'" in lower or '"polygon"' in lower)
            and ("'path'" in lower or '"path"' in lower)
        )
        assert "<svg" in lower and (has_static_svg_shapes or has_dom_svg_shapes)
        assert "ci90" in lower or "90% ci" in lower
        for sys_id in CANONICAL_BODY_SYSTEMS:
            assert sys_id in html, f"Body system {sys_id} missing in 2D dashboard"
        for slot_id in CANONICAL_EVOLUTION_SLOTS:
            assert slot_id in html, f"Evolution slot {slot_id} missing in 2D dashboard"
        assert re.search(r"[a-f0-9]{64}", html) is not None, "SHA-256 lineage hash missing in dashboard"
        assert "alara" in lower and ("non-diagnostic" in lower or "not medical" in lower)

    def test_t1_f4_1_dashboard_with_optimize_flag_renders_pareto_section(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "dash_opt.html"
        run_hwm(
            "dashboard",
            "--store",
            calibrated_store,
            "--out",
            out_html,
            "--days",
            "14",
            "--mode",
            "2d",
            "--optimize",
            check=True,
        )
        html = out_html.read_text(encoding="utf-8")
        assert_zero_cdn_html(html)
        assert "pareto" in html.lower()
        payload = extract_embedded_json(html)
        assert isinstance(payload.get("pareto_frontier"), list) and len(payload["pareto_frontier"]) >= 1

    def test_t1_f4_1_dashboard_mode_3d_embeds_studio_payload_and_webgl2_bundle(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "dash_3d.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", out_html, "--days", "14", "--mode", "3d", check=True)
        html = out_html.read_text(encoding="utf-8")
        assert_zero_cdn_html(html)
        assert "<canvas" in html.lower()
        assert "webgl2" in html.lower() and "#version 300 es" in html
        payload = extract_embedded_json(html)
        assert set(CANONICAL_SCALE_VIEWS).issubset(set(payload["scale_views"].keys()))

    def test_t1_f4_1_dashboard_mode_hybrid_combines_2d_and_3d(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        out_html = tmp_path / "dash_hybrid.html"
        run_hwm(
            "dashboard",
            "--store",
            calibrated_store,
            "--out",
            out_html,
            "--days",
            "14",
            "--mode",
            "hybrid",
            "--optimize",
            check=True,
        )
        html = out_html.read_text(encoding="utf-8")
        assert_zero_cdn_html(html)
        assert "<svg" in html.lower()
        assert_hybrid_embeds_3d_canvas(html)
        assert "webgl2" in html.lower()
        assert "pareto" in html.lower()
        assert re.search(r"[a-f0-9]{64}", html) is not None

    def test_t1_f4_1_dashboard_surfaces_recalibration_required_banner_on_drift(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "drift_dash_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-DRFT009")
        updater = TwinUpdater(store)
        updater.ingest_file(SYNTH_CHECKUP_CSV)
        for i in range(4):
            store.record_vvuq_residual(
                recent_utc_iso(days_ago=3 - i),
                "physiology.fasting_glucose_mg_dl",
                predicted=92.0,
                actual=165.0 + i,
                ci90_low=84.0,
                ci90_high=100.0,
                ci95_low=82.0,
                ci95_high=102.0,
            )
        store.save()

        out_html = tmp_path / "dash_drift.html"
        run_hwm("dashboard", "--store", store_dir, "--out", out_html, "--days", "14", "--mode", "2d", check=True)
        html = out_html.read_text(encoding="utf-8")
        assert "RECALIBRATION_REQUIRED" in html


class TestPillar4GlobalDocs:
    """Feature F4.2: Global documentation (docs/07..10, ADR-001..006, README.md)."""

    def test_t1_f4_2_doc_07_plugin_sdk_guide_exists_and_substantive(self) -> None:
        doc = REPO_ROOT / "docs" / "07-plugin-sdk-guide.md"
        assert doc.exists() and doc.stat().st_size >= 1500
        text = doc.read_text(encoding="utf-8")
        assert "#" in text
        assert "BioPlugin" in text
        assert "plugin scaffold" in text and "plugin validate" in text
        assert "human_worldmodel.plugins" in text

    def test_t1_f4_2_doc_08_3d_multiscale_studio_spec_exists_and_substantive(self) -> None:
        doc = REPO_ROOT / "docs" / "08-3d-multiscale-studio-spec.md"
        assert doc.exists() and doc.stat().st_size >= 1500
        text = doc.read_text(encoding="utf-8")
        lower = text.lower()
        assert "webgl2" in lower
        assert "abstract / surrogate" in lower or "subject-calibrated" in lower
        assert ".stl" in lower and ".obj" in lower and ".glb" in lower
        for token in ("l1", "l2", "l3", "l4", "l5"):
            assert token in lower

    def test_t1_f4_2_doc_09_api_reference_exists_and_substantive(self) -> None:
        doc = REPO_ROOT / "docs" / "09-api-reference.md"
        assert doc.exists() and doc.stat().st_size >= 1500
        text = doc.read_text(encoding="utf-8")
        for token in (
            "TwinStore",
            "MultiscaleOrchestrator",
            "BioPlugin",
            "/api/health",
            "/api/state",
            "/api/simulate",
            "/api/assimilate",
            "/api/optimize",
            "/api/export/html",
            "StudioStatePayload",
        ):
            assert token in text, f"docs/09-api-reference.md missing {token!r}"

    def test_t1_f4_2_doc_10_contributor_researcher_guide_exists_and_substantive(self) -> None:
        doc = REPO_ROOT / "docs" / "10-contributor-researcher-guide.md"
        assert doc.exists() and doc.stat().st_size >= 1500
        text = doc.read_text(encoding="utf-8")
        lower = text.lower()
        assert "snuh" in lower
        assert "alara" in lower
        assert re.search(r"\b(?:zero[- ]?phi|phi)\b", lower) is not None, (
            "docs/10-contributor-researcher-guide.md must document Zero-PHI / PHI privacy guardrails"
        )
        assert "vvuq" in lower or "v&v" in lower

    def test_t1_f4_2_adrs_001_through_006_exist_and_follow_adr_structure(self) -> None:
        adr_dir = REPO_ROOT / "docs" / "adr"
        assert adr_dir.is_dir()
        for idx in range(1, 7):
            matches = sorted(adr_dir.glob(f"ADR-00{idx}*.md"))
            assert len(matches) == 1, f"Expected exactly 1 ADR-00{idx}*.md file, found {matches}"
            text = matches[0].read_text(encoding="utf-8")
            assert len(text.encode("utf-8")) >= 500
            assert text.lstrip().startswith("#")
            lower = text.lower()
            assert any(h in lower for h in ("context", "맥락", "배경"))
            assert any(h in lower for h in ("decision", "결정"))

    def test_t1_f4_2_readme_updated_with_all_5_pillars_and_new_cli_commands(self) -> None:
        readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
        lower = readme.lower()
        for cmd in ("hwm plugin", "hwm evolution benchmark", "hwm optimize", "hwm trial", "hwm dashboard", "hwm studio"):
            assert cmd in lower, f"README.md missing CLI documentation for {cmd!r}"
        assert "docs/07" in readme and "docs/08" in readme and "docs/adr" in readme
        assert "alara" in lower and ("non-diagnostic" in lower or "비진단" in readme)


# ===========================================================================
# PILLAR 5: Photorealistic 5-Scale 3D Multiscale Studio (F5.1-F5.6)
# ===========================================================================


class TestPillar5Studio3D:
    """Features F5.1-F5.6: Payload v1.0.0, WebGL2 PBR/SSS, Mesh Loaders, 5 Scales, HUD, REST API."""

    def test_t1_f5_1_studio_state_payload_v1_structure_and_honest_fidelity(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        empty_store = tmp_path / "l0_empty"
        srv_l0 = studio_server_factory(empty_store)
        st_l0, pay_l0 = srv_l0.get_json("/api/state")
        assert st_l0 == 200

        srv_cal = studio_server_factory(calibrated_store)
        st_cal, pay_cal = srv_cal.get_json("/api/state")
        assert st_cal == 200

        required_top = {
            "schema_version",
            "generated_at",
            "mode",
            "subject",
            "safety",
            "intervention",
            "world_state",
            "intraday_waveforms",
            "scale_views",
            "body_systems",
            "plugins",
            "trajectories",
            "vvuq",
            "evolution_slots",
            "pareto_frontier",
            "lineage",
            "anatomical_meshes",
        }
        for pay in (pay_l0, pay_cal):
            assert required_top.issubset(set(pay.keys()))
            assert pay["schema_version"] == "1.0.0"
            subj_id = get_field(pay["subject"], "pseudonym", "subject_pseudonym")
            assert subj_id is not None and re.fullmatch(r"^SUBJ-[A-Z0-9]{6,16}$", str(subj_id))
            coord_frame = get_field(pay["subject"], "coordinate_frame") or get_field(pay, "coordinate_frame")
            if coord_frame is not None:
                assert coord_frame == "subject_ras_v1"
            assert str(pay["safety"]["drift_status"]).upper() in {
                "OK",
                "NOMINAL",
                "NORMAL",
                "STABLE",
                "CLEAR",
                "HEALTHY",
                "RECALIBRATION_REQUIRED",
            }
            assert isinstance(pay["safety"]["extrapolation_warnings"], list)
            assert len(pay["body_systems"]) == 10
            assert len(pay["plugins"]) == 9
            assert len(pay["evolution_slots"]) == 7
            assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay["scale_views"].keys()))
            for sv in pay["scale_views"].values():
                assert sv["fidelity_tier"] in {"L0", "L1", "L2", "L3", "L4", "L5"}
                assert sv["calibration_status"] in {"Abstract / Surrogate", "Subject-Calibrated"}
            assert_all_finite(pay)

        assert all(
            sv["calibration_status"] == "Abstract / Surrogate" for sv in pay_l0["scale_views"].values()
        )
        assert any(
            sv["calibration_status"] == "Subject-Calibrated" for sv in pay_cal["scale_views"].values()
        )

    def test_t1_f5_2_webgl2_pbr_sss_particle_assets_and_js_syntax(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        js_texts: dict[str, str] = {}
        for asset in STUDIO_JS_ASSETS:
            status, headers, raw = srv.request("GET", f"/assets/{asset}")
            assert status == 200, f"Failed to fetch /assets/{asset}: HTTP {status}"
            assert len(raw) > 200
            text = raw.decode("utf-8")
            js_texts[asset] = text
            assert_zero_cdn_html(text)
            tmp_js = tmp_path / asset
            tmp_js.write_text(text, encoding="utf-8")
            node_res = run_node(["--check", str(tmp_js)])
            assert node_res.returncode == 0, f"JS syntax error in {asset}: {node_res.stderr}"

        st_css, _, raw_css = srv.request("GET", "/assets/studio.css")
        assert st_css == 200 and len(raw_css) > 100
        assert_zero_cdn_html(raw_css.decode("utf-8"))

        pbr = js_texts["hwm_gl_pbr.js"]
        assert "#version 300 es" in pbr
        assert "drawElementsInstanced" in pbr or "drawArraysInstanced" in pbr
        lower_pbr = pbr.lower()
        assert "fresnel" in lower_pbr or "ggx" in lower_pbr
        assert "subsurface" in lower_pbr or "sss" in lower_pbr
        assert "aces" in lower_pbr

    def test_t1_f5_3_mesh_loaders_parse_binary_stl_ascii_stl_obj_and_glb(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        status_math, _, raw_math = srv.request("GET", "/assets/hwm_math.js")
        assert status_math == 200
        math_js = tmp_path / "hwm_math.js"
        math_js.write_bytes(raw_math)

        status, _, raw_loader = srv.request("GET", "/assets/hwm_mesh_loaders.js")
        assert status == 200
        loader_js = tmp_path / "hwm_mesh_loaders.js"
        loader_js.write_bytes(raw_loader)

        bin_stl = write_valid_binary_stl(tmp_path / "tetra_bin.stl")
        asc_stl = write_valid_ascii_stl(tmp_path / "tetra_asc.stl")
        obj_file = write_valid_obj(tmp_path / "shape.obj")
        glb_file = write_valid_glb(tmp_path / "tetra.glb")

        harness = r"""
const fs = require("fs");
const vm = require("vm");
const mathPath = process.argv[1];
const loaderPath = process.argv[2];
const files = process.argv.slice(3);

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

const results = [];
for (const fp of files) {
    const mesh = invokeParse(fp);
    const pos = mesh.positions || mesh.vertices;
    const nrm = mesh.normals;
    if (!pos || pos.length < 9 || pos.length % 3 !== 0) {
        throw new Error(`Invalid positions for ${fp}: len=${pos ? pos.length : 0}`);
    }
    if (!nrm || nrm.length !== pos.length) {
        throw new Error(`Invalid normals for ${fp}: len=${nrm ? nrm.length : 0} vs pos=${pos.length}`);
    }
    for (let i = 0; i < pos.length; i++) {
        if (!Number.isFinite(pos[i]) || !Number.isFinite(nrm[i])) {
            throw new Error(`Non-finite float at index ${i} in ${fp}`);
        }
    }
    results.push({ file: fp.split("/").pop(), vertex_floats: pos.length, normal_floats: nrm.length });
}
console.log(JSON.stringify(results));
"""
        proc = run_node(["-e", harness, str(math_js), str(loader_js), str(bin_stl), str(asc_stl), str(obj_file), str(glb_file)])
        assert proc.returncode == 0, f"Mesh loader Node check failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        parsed = json.loads(proc.stdout.strip().splitlines()[-1])
        assert len(parsed) == 4
        assert all(item["vertex_floats"] >= 12 for item in parsed)

    def test_t1_f5_4_five_scale_zoom_and_explicit_abstract_cellular_pathway_nodes(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        status, pay = srv.get_json("/api/state")
        assert status == 200

        l5 = pay["scale_views"]["L5_cellular"]
        serialized_l5 = json.dumps(l5).lower()
        for node_token in ("mtor", "ampk", "nfkb", "nrf2", "ins"):
            assert node_token in serialized_l5, f"Missing cellular signaling node {node_token!r} in L5_cellular"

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
            assert tier in {"L0", "L1", "L2", "L3", "L4", "L5"}
            assert cal in {"Abstract / Surrogate", "Subject-Calibrated"}

        st_sc, _, raw_sc = srv.request("GET", "/assets/hwm_scenes_5scale.js")
        assert st_sc == 200
        scenes_lower = raw_sc.decode("utf-8").lower()
        for token in ("mtor", "ampk", "nrf2", "mitochondri", "fem", "lumbar"):
            assert token in scenes_lower

    def test_t1_f5_5_standalone_3d_html_hud_controls_and_zero_cdn(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st, headers, raw = srv.request("GET", "/api/export/html")
        assert st == 200
        api_html = raw.decode("utf-8")

        cli_html_path = tmp_path / "cli_3d.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", cli_html_path, "--mode", "3d", check=True)
        cli_html = cli_html_path.read_text(encoding="utf-8")

        for label, html in (("api_export", api_html), ("cli_dashboard_3d", cli_html)):
            assert len(html.encode("utf-8")) > 10_000, f"{label} standalone 3D HTML unexpectedly small"
            assert "<canvas" in html.lower()
            assert_zero_cdn_html(html)
            payload = extract_embedded_json(html)
            assert payload["schema_version"] == "1.0.0"
            lower = html.lower()
            for layer in ("skin", "skeleton", "muscle", "organ", "vascul", "nerv"):
                assert layer in lower, f"{label} missing layer control keyword {layer!r}"
            assert "abstract / surrogate" in lower or "subject-calibrated" in lower
            assert "alara" in lower

    @pytest.mark.browser
    @pytest.mark.slow
    def test_t1_f5_5_headless_chrome_webgl2_live_and_file_render_and_5scale_switch(
        self, calibrated_store: Path, tmp_path: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        live_res = inspect_studio_in_browser(f"{srv.base_url}/", switch_scales=True)
        assert live_res["console_errors"] == []
        assert live_res["page_errors"] == []
        assert live_res["external_requests"] == []
        assert live_res["canvas"]["found"] is True
        assert live_res["scales_clicked"] == 5
        assert live_res["canvas"]["width"] > 0 and live_res["canvas"]["height"] > 0
        assert live_res["canvas"]["webgl2_probe"] is True
        assert live_res["screenshot_stats"]["unique_samples"] > 10

        out_html = tmp_path / "offline_studio.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", out_html, "--mode", "3d", check=True)
        file_res = inspect_studio_in_browser(out_html.resolve().as_uri(), switch_scales=True)
        assert file_res["console_errors"] == []
        assert file_res["page_errors"] == []
        assert file_res["external_requests"] == []
        assert file_res["canvas"]["found"] is True
        assert file_res["scales_clicked"] == 5
        assert file_res["screenshot_stats"]["unique_samples"] > 10

    def test_t1_f5_6_studio_server_health_root_assets_and_state(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st_h, health = srv.get_json("/api/health")
        assert st_h == 200
        assert str(health.get("status", "")).lower() == "ok"

        st_root, hdr_root, raw_root = srv.request("GET", "/")
        assert st_root == 200
        assert "text/html" in hdr_root.get("content-type", "").lower()
        assert "<canvas" in raw_root.decode("utf-8").lower()

        st_state, state_pay = srv.get_json("/api/state")
        assert st_state == 200
        assert state_pay["schema_version"] == "1.0.0"

    def test_t1_f5_6_studio_api_simulate_pure_counterfactual_no_store_mutation(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        _, before = srv.get_json("/api/state")
        before_count = extract_obs_count(before)

        st_sim, sim_resp = srv.post_json(
            "/api/simulate",
            {
                "days": 7,
                "intervention": {
                    "exercise_minutes": 60.0,
                    "exercise_intensity": 0.75,
                    "resistance_load_bw": 0.8,
                    "sleep_hours": 8.0,
                    "carbohydrate_grams": 200.0,
                    "protein_grams": 140.0,
                    "stress_index": 0.2,
                },
                "compare_baseline": True,
            },
        )
        assert st_sim == 200
        assert "payload" in sim_resp or "world_state" in sim_resp
        assert_all_finite(sim_resp)

        _, after = srv.get_json("/api/state")
        after_count = extract_obs_count(after)
        assert after_count == before_count

    def test_t1_f5_6_studio_api_assimilate_updates_persisted_store_and_fidelity(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        store_dir = tmp_path / "assim_studio_store"
        srv = studio_server_factory(store_dir)
        st, resp = srv.post_json(
            "/api/assimilate",
            {
                "source_name": "e2e_inline_mri",
                "payload": {
                    "modality": "mri",
                    "observed_at": "2026-12-18T10:00:00Z",
                    "metrics": {
                        "liver_fat_pdff_pct": 8.5,
                        "skeletal_muscle_mass_kg": 36.2,
                        "lumbar_l4_l5_disc_height_mm": 10.8,
                    },
                },
            },
        )
        assert st == 200
        assert "report" in resp or "payload" in resp

        st_after, state_after = srv.get_json("/api/state")
        assert st_after == 200
        obs_cnt = extract_obs_count(state_after)
        assert obs_cnt >= 3

    def test_t1_f5_6_studio_api_optimize_returns_constrained_pareto_frontier(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st, resp = srv.post_json(
            "/api/optimize",
            {
                "days": 7,
                "budget": 12,
                "seed": 42,
                "max_injury_risk": 0.45,
                "max_postprandial": 165.0,
            },
        )
        assert st == 200
        frontier = _extract_pareto_list(resp)
        assert len(frontier) >= 1
        assert_all_finite(resp)

    def test_t1_f5_6_studio_api_export_html_self_contained(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st, headers, raw = srv.request("GET", "/api/export/html")
        assert st == 200
        assert headers.get("content-type", "").lower().startswith("text/html")
        if "content-disposition" in headers:
            assert ".html" in headers["content-disposition"].lower()
        html = raw.decode("utf-8")
        assert_zero_cdn_html(html)
        assert "<canvas" in html.lower()
        assert extract_embedded_json(html)["schema_version"] == "1.0.0"
