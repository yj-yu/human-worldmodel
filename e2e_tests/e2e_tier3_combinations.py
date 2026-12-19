"""Tier 3 E2E Cross-Feature & Multi-Pillar Combination Tests (C01-C12).

Verifies seamless data, simulation, safety, optimization, dashboard, and 3D
Studio telemetry flow across Pillar boundaries (P1-P5).
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import pytest

from conftest import (
    CANONICAL_EVOLUTION_SLOTS,
    CANONICAL_PLUGIN_IDS,
    FAKE_OMOP_PERSON_ID_CSV,
    FAKE_VCF_SAMPLE_ID,
    FAKE_VCF_SEQ_SENTINEL,
    REPO_ROOT,
    SYNTH_CHECKUP_CSV,
    SYNTH_MRI_JSON,
    assert_all_finite,
    assert_hybrid_embeds_3d_canvas,
    assert_zero_cdn_html,
    assert_zero_sentinel_leaks,
    collect_ci_records,
    collect_numbers_for_keys,
    extract_benchmark_entries,
    extract_embedded_json,
    extract_obs_count,
    extract_trial_arms,
    get_field,
    populate_calibrated_store,
    recent_utc_iso,
    run_hwm,
    write_synthetic_cgm_mgdl_csv,
    write_synthetic_nifti1,
    write_synthetic_omop_csv,
    write_synthetic_opencap_mot,
    write_synthetic_semg_csv,
    write_synthetic_vcf_pgx_prs,
    write_synthetic_wearables_csv,
    write_valid_binary_stl,
)

pytestmark = pytest.mark.tier3


class TestCrossPillarCombinations:
    """12 multi-pillar combination suites (C01-C12)."""

    def test_c01_p1_p2_omop_cgm_wearables_to_multirate_and_kalman_drift(self, tmp_path: Path) -> None:
        from human_worldmodel.core.state import Intervention, WorldState
        from human_worldmodel.coupling.assimilation import DriftDetector
        from human_worldmodel.coupling.orchestrator import MultiRateConfig
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c01_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C010001")
        updater = TwinUpdater(store)

        omop_csv = write_synthetic_omop_csv(tmp_path / "c01_omop.csv")
        cgm_csv = write_synthetic_cgm_mgdl_csv(tmp_path / "c01_cgm.csv")
        wear_csv = write_synthetic_wearables_csv(tmp_path / "c01_wear.csv", days=14)

        r_omop = updater.ingest_file(omop_csv)
        r_cgm = updater.ingest_file(cgm_csv)
        r_wear = updater.ingest_file(wear_csv)
        assert r_omop.observations_ingested >= 10
        assert r_cgm.observations_ingested >= 4
        assert r_wear.observations_ingested >= 28

        orch = updater.registry.build_orchestrator()
        rec = orch.step_multirate(
            WorldState("SUBJ-C010001"),
            Intervention(exercise_minutes=45.0, exercise_intensity=0.65, carbohydrate_grams=230.0),
            config=MultiRateConfig(),
        )
        tel = get_field(rec, "intraday_telemetry", "intraday", "telemetry")
        assert len(tel.glucose_mg_dl) == 24
        assert len(tel.heart_rate_bpm) == 24

        for i in range(3):
            store.record_vvuq_residual(
                recent_utc_iso(days_ago=2 - i),
                "physiology.fasting_glucose_mg_dl",
                predicted=93.0,
                actual=155.0 + i,
                ci90_low=85.0,
                ci90_high=101.0,
                ci95_low=83.0,
                ci95_high=103.0,
            )
        store.save()

        alerts = DriftDetector().evaluate(store.query_vvuq_residuals())
        assert any(str(get_field(a, "flag", "status", default="")) == "RECALIBRATION_REQUIRED" for a in alerts)
        assert_zero_sentinel_leaks(store_dir, (FAKE_OMOP_PERSON_ID_CSV,))

    def test_c02_p1_p5_mri_nifti_stl_mesh_to_studio_state_and_load_simulation(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c02_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C020001")
        updater = TwinUpdater(store)
        updater.ingest_file(SYNTH_MRI_JSON)

        nii_gz = tmp_path / "liver.nii.gz"
        vol_ml = write_synthetic_nifti1(nii_gz, compress=True)
        updater.ingest_file(nii_gz)

        stl_path = write_valid_binary_stl(tmp_path / "liver_seg.stl")
        store.register_mesh_asset("liver", stl_path, modality="mri", volume_ml=vol_ml, fidelity="L2")
        store.save()

        srv = studio_server_factory(store_dir)
        st, state_pay = srv.get_json("/api/state")
        assert st == 200
        assert any(m.get("organ_id") == "liver" for m in state_pay["anatomical_meshes"])
        assert state_pay["scale_views"]["L2_musculoskeletal"]["calibration_status"] == "Subject-Calibrated"
        assert state_pay["scale_views"]["L3_organs_fem"]["calibration_status"] == "Subject-Calibrated"

        st_low, sim_low = srv.post_json(
            "/api/simulate",
            {"days": 3, "intervention": {"resistance_load_bw": 0.2, "exercise_minutes": 15.0}},
        )
        st_high, sim_high = srv.post_json(
            "/api/simulate",
            {"days": 3, "intervention": {"resistance_load_bw": 2.0, "exercise_minutes": 60.0}},
        )
        assert st_low == 200 and st_high == 200
        pay_low = sim_low.get("payload") or sim_low
        pay_high = sim_high.get("payload") or sim_high
        vm_low = float(pay_low["world_state"]["scales"]["tissue_fem"]["l4_l5_disc_von_mises_mpa"])
        vm_high = float(pay_high["world_state"]["scales"]["tissue_fem"]["l4_l5_disc_von_mises_mpa"])
        assert vm_high > vm_low

    def test_c03_p3_p4_p5_optimize_to_dashboard_hybrid_and_2d(
        self, calibrated_store: Path, tmp_path: Path
    ) -> None:
        opt_json = tmp_path / "c03_opt.json"
        run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "20",
            "--seed",
            "42",
            "--store",
            calibrated_store,
            "--out",
            opt_json,
            check=True,
        )
        opt_data = json.loads(opt_json.read_text(encoding="utf-8"))
        opt_front = opt_data.get("pareto_frontier") or opt_data.get("pareto_front") or opt_data.get("frontier") or []
        assert len(opt_front) >= 1

        dash_2d = tmp_path / "c03_2d.html"
        dash_hyb = tmp_path / "c03_hybrid.html"
        run_hwm("dashboard", "--store", calibrated_store, "--out", dash_2d, "--days", "14", "--mode", "2d", "--optimize", check=True)
        run_hwm("dashboard", "--store", calibrated_store, "--out", dash_hyb, "--days", "14", "--mode", "hybrid", "--optimize", check=True)

        for path in (dash_2d, dash_hyb):
            html = path.read_text(encoding="utf-8")
            assert_zero_cdn_html(html)
            assert "<svg" in html.lower()
            assert "pareto" in html.lower()
            assert "alara" in html.lower()
            pay = extract_embedded_json(html)
            assert isinstance(pay.get("pareto_frontier"), list) and len(pay["pareto_frontier"]) >= 1

        assert_hybrid_embeds_3d_canvas(dash_hyb.read_text(encoding="utf-8"))

    def test_c04_p3_p2_plugin_scaffold_validate_and_contract_break(self, tmp_path: Path) -> None:
        pkg_dir = tmp_path / "c04_plugin"
        run_hwm(
            "plugin",
            "scaffold",
            "hepatic_bile_flux",
            "--out",
            pkg_dir,
            "--scale",
            "physiology",
            "--body-system",
            "digestive_hepatic",
            "--order",
            "72",
            check=True,
        )
        plugin_py = [p for p in pkg_dir.rglob("*.py") if not p.name.startswith("test_") and p.name != "__init__.py"][0]
        ok = run_hwm("plugin", "validate", plugin_py, "--json", check=True)
        assert get_field(json.loads(ok.stdout), "valid", "passed", "ok") is True

        # Break contract by replacing body_system_ids with an unknown system
        orig_src = plugin_py.read_text(encoding="utf-8")
        broken_src = re.sub(
            r"body_system_ids(?:\s*:[^=\n]+)?\s*=\s*[\(\[][^\)\]]*[\)\]]",
            "body_system_ids = ('invalid_organ_system',)",
            orig_src,
        )
        assert broken_src != orig_src, "Failed to mutate body_system_ids in scaffolded plugin"
        plugin_py.write_text(broken_src, encoding="utf-8")
        fail = run_hwm("plugin", "validate", plugin_py, "--json")
        assert fail.returncode != 0
        assert get_field(json.loads(fail.stdout), "valid", "passed", "ok") is False

    def test_c05_p1_p2_p5_zero_phi_vcf_to_cellular_pathways_and_l5_studio(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c05_store"
        vcf = write_synthetic_vcf_pgx_prs(tmp_path / "c05_pgx.vcf")
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C050001")
        report = TwinUpdater(store).ingest_file(vcf)
        assert report.observations_ingested > 2
        store.save()

        srv = studio_server_factory(store_dir)
        st, pay = srv.get_json("/api/state")
        assert st == 200
        l5 = pay["scale_views"]["L5_cellular"]
        l5_json = json.dumps(l5)
        for token in ("mtor", "ampk", "nfkb", "nrf2"):
            assert token in l5_json.lower()

        assert_zero_sentinel_leaks(
            store_dir,
            (FAKE_VCF_SAMPLE_ID, FAKE_VCF_SEQ_SENTINEL),
            extra_texts=(json.dumps(pay),),
        )

    def test_c06_p2_p4_p5_drift_and_clinical_escalation_propagate_to_dashboard_and_studio(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c06_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C060001")
        updater = TwinUpdater(store)
        updater.ingest_file(SYNTH_CHECKUP_CSV)

        # Trigger clinical outlier + 3 consecutive 95% CI escapes
        rep = updater.ingest_dict(
            {
                "modality": "blood_lab",
                "observed_at": recent_utc_iso(days_ago=0),
                "metrics": {"fasting_glucose_mg_dl": 285.0},
            },
            source_name="c06_outlier",
        )
        assert len(rep.clinical_escalations) >= 1

        for i in range(4):
            store.record_vvuq_residual(
                recent_utc_iso(days_ago=3 - i),
                "physiology.fasting_glucose_mg_dl",
                predicted=92.0,
                actual=170.0 + i,
                ci90_low=84.0,
                ci90_high=100.0,
                ci95_low=82.0,
                ci95_high=102.0,
            )
        store.save()

        dash_html = tmp_path / "c06_dash.html"
        run_hwm("dashboard", "--store", store_dir, "--out", dash_html, "--days", "14", "--mode", "2d", check=True)
        dash_text = dash_html.read_text(encoding="utf-8")
        assert "RECALIBRATION_REQUIRED" in dash_text
        dash_pay = extract_embedded_json(dash_text)
        dash_escs = dash_pay.get("safety", {}).get("clinical_escalations")
        assert isinstance(dash_escs, list) and len(dash_escs) >= 1

        srv = studio_server_factory(store_dir)
        st, pay = srv.get_json("/api/state")
        assert st == 200
        assert pay["safety"]["drift_status"] == "RECALIBRATION_REQUIRED"
        studio_escs = pay["safety"].get("clinical_escalations")
        assert isinstance(studio_escs, list) and len(studio_escs) >= 1, (
            f"Expected persisted clinical escalation (glucose=285.0) to propagate to StudioStatePayload safety.clinical_escalations, got {studio_escs!r}"
        )
        esc_blob = json.dumps(studio_escs).lower()
        assert "clinical_escalation_advisory" in esc_blob or "glucose" in esc_blob

    def test_c07_p1_p3_longitudinal_store_to_evolution_benchmark_and_virtual_trial(
        self, tmp_path: Path
    ) -> None:
        store_dir = populate_calibrated_store(tmp_path / "c07_store", subject="SUBJ-C070001")
        wear = write_synthetic_wearables_csv(tmp_path / "c07_wear.csv", days=14)
        run_hwm("ingest", "--store", store_dir, wear, check=True)

        bench_out = tmp_path / "c07_bench.json"
        trial_par = tmp_path / "c07_trial_par.json"
        trial_abab = tmp_path / "c07_trial_abab.json"

        run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", store_dir, "--out", bench_out, check=True)
        run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--days",
            "12",
            "--draws",
            "10",
            "--design",
            "parallel",
            "--store",
            store_dir,
            "--seed",
            "42",
            "--out",
            trial_par,
            check=True,
        )
        run_hwm(
            "trial",
            "--arms",
            "baseline,metabolic_zone2",
            "--days",
            "12",
            "--draws",
            "10",
            "--design",
            "abab",
            "--store",
            store_dir,
            "--seed",
            "42",
            "--out",
            trial_abab,
            check=True,
        )
        bench_data = json.loads(bench_out.read_text(encoding="utf-8"))
        assert_all_finite(bench_data)
        bench_entries = extract_benchmark_entries(bench_data)
        assert len(bench_entries) >= 1
        entry = bench_entries[0]
        assert entry.get("slot_id") == "metabolic_timeseries"
        assert isinstance(get_field(entry, "promoted", "promote"), bool)
        maes = collect_numbers_for_keys(entry, {"mae"})
        rmses = collect_numbers_for_keys(entry, {"rmse"})
        assert maes and all(v >= 0.0 for v in maes)
        assert rmses and all(v >= 0.0 for v in rmses)

        for expected_design, trial_path in (("parallel", trial_par), ("abab", trial_abab)):
            trial_data = json.loads(trial_path.read_text(encoding="utf-8"))
            assert_all_finite(trial_data)
            assert str(trial_data.get("design", "")).lower() == expected_design
            arms = extract_trial_arms(trial_data)
            assert {"baseline", "metabolic_zone2"}.issubset(set(arms.keys()))
            probs = collect_numbers_for_keys(
                trial_data, {"prob_superiority", "p_superiority", "probability_of_superiority"}
            )
            assert len(probs) >= 1 and all(0.0 <= p <= 1.0 for p in probs)
            ci_recs = collect_ci_records(trial_data)
            assert len(ci_recs) >= 1
            point_checked = 0
            for low, pt, high in ci_recs:
                assert low <= high + 1e-9
                if pt is not None:
                    assert low - 1e-9 <= pt <= high + 1e-9
                    point_checked += 1
            assert point_checked >= 1

    def test_c08_p1_p4_p5_sha256_dedup_parity_across_store_studio_and_dashboard(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c08_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C080001")
        updater = TwinUpdater(store)

        r1 = updater.ingest_file(SYNTH_CHECKUP_CSV)
        r2 = updater.ingest_file(SYNTH_CHECKUP_CSV, force=False)
        assert r2.duplicate_source_skipped is True and r2.observations_ingested == 0
        sha = r1.source_sha256
        store.save()

        manifest = store.export_manifest()
        assert any(m["sha256"] == sha for m in manifest["modalities"])

        srv = studio_server_factory(store_dir)
        st, pay = srv.get_json("/api/state")
        assert st == 200
        assert sha in json.dumps(pay["lineage"])

        dash_html = tmp_path / "c08_dash.html"
        run_hwm("dashboard", "--store", store_dir, "--out", dash_html, "--days", "7", "--mode", "2d", check=True)
        assert sha in dash_html.read_text(encoding="utf-8")

    def test_c09_p1_p2_p5_opencap_and_asymmetric_semg_to_msk_fem_and_studio(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.core.state import Intervention, WorldState
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "c09_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-C090001")
        updater = TwinUpdater(store)
        mot = write_synthetic_opencap_mot(tmp_path / "c09_squat.mot")
        semg = write_synthetic_semg_csv(tmp_path / "c09_semg.csv", left_amp=120.0, right_amp=84.0)
        r_mot = updater.ingest_file(mot)
        r_semg = updater.ingest_file(semg)
        assert r_mot.observations_ingested >= 1
        assert r_semg.observations_ingested >= 1

        orch = updater.registry.build_orchestrator()
        st = WorldState("SUBJ-C090001")
        for _ in range(7):
            st, _ = orch.step(st, Intervention(exercise_minutes=50.0, exercise_intensity=0.75, resistance_load_bw=1.4))
        store.snapshot_registry(updater.registry, latest_state=st)
        store.save()

        scales_dict = st.to_dict()["scales"]
        assert "banister_fatigue_index" in scales_dict["musculoskeletal"]
        assert "lumbar_micro_damage_index" in scales_dict["tissue_fem"]
        assert "bone_remodeling_stimulus" in scales_dict["tissue_fem"]
        assert math.isfinite(scales_dict["musculoskeletal"]["banister_fatigue_index"])
        assert scales_dict["musculoskeletal"]["banister_fatigue_index"] > 0.0
        assert math.isfinite(scales_dict["tissue_fem"]["lumbar_micro_damage_index"])
        assert scales_dict["tissue_fem"]["lumbar_micro_damage_index"] > 0.0
        assert math.isfinite(scales_dict["tissue_fem"]["bone_remodeling_stimulus"])
        assert scales_dict["tissue_fem"]["bone_remodeling_stimulus"] >= 0.0

        srv = studio_server_factory(store_dir)
        code, pay = srv.get_json("/api/state")
        assert code == 200
        assert "L2_musculoskeletal" in pay["scale_views"]
        assert "L3_organs_fem" in pay["scale_views"]
        assert_all_finite(pay)

    def test_c10_p2_p5_sleep_deprivation_cascade_across_neural_cv_metabolic_and_waveforms(
        self, calibrated_store: Path, studio_server_factory
    ) -> None:
        srv = studio_server_factory(calibrated_store)
        st_opt, resp_opt = srv.post_json(
            "/api/simulate",
            {
                "days": 14,
                "intervention": {
                    "exercise_minutes": 40.0,
                    "exercise_intensity": 0.6,
                    "resistance_load_bw": 0.8,
                    "sleep_hours": 8.2,
                    "carbohydrate_grams": 200.0,
                    "protein_grams": 130.0,
                    "stress_index": 0.15,
                },
            },
        )
        st_dep, resp_dep = srv.post_json(
            "/api/simulate",
            {
                "days": 14,
                "intervention": {
                    "exercise_minutes": 10.0,
                    "exercise_intensity": 0.4,
                    "resistance_load_bw": 0.2,
                    "sleep_hours": 4.5,
                    "carbohydrate_grams": 260.0,
                    "protein_grams": 90.0,
                    "stress_index": 0.90,
                },
            },
        )
        assert st_opt == 200 and st_dep == 200
        p_opt = resp_opt.get("payload") or resp_opt
        p_dep = resp_dep.get("payload") or resp_dep

        ws_opt = p_opt["world_state"]["scales"]
        ws_dep = p_dep["world_state"]["scales"]

        assert ws_dep["neural"]["sleep_pressure_process_s"] > ws_opt["neural"]["sleep_pressure_process_s"]
        assert ws_dep["neural"]["cns_fatigue_index"] > ws_opt["neural"]["cns_fatigue_index"]
        assert ws_dep["physiology"]["hrv_rmssd_ms"] < ws_opt["physiology"]["hrv_rmssd_ms"]
        assert ws_dep["physiology"]["systolic_bp_mmhg"] > ws_opt["physiology"]["systolic_bp_mmhg"]
        assert ws_dep["physiology"]["fasting_glucose_mg_dl"] > ws_opt["physiology"]["fasting_glucose_mg_dl"]
        assert len(p_dep["intraday_waveforms"]["glucose_mg_dl"]) == 24

    def test_c11_p5_p1_p4_live_assimilate_persistence_and_export_dashboard_parity(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        store_dir = tmp_path / "c11_store"
        srv = studio_server_factory(store_dir)
        st_a, _ = srv.post_json(
            "/api/assimilate",
            {
                "source_name": "c11_live_labs",
                "payload": {
                    "modality": "blood_lab",
                    "observed_at": "2026-12-18T09:00:00Z",
                    "metrics": {
                        "fasting_glucose_mg_dl": 96.0,
                        "systolic_bp_mmhg": 122.0,
                        "diastolic_bp_mmhg": 78.0,
                        "egfr_ml_min_173m2": 101.0,
                    },
                },
            },
        )
        assert st_a == 200

        st_exp, _, raw_exp = srv.request("GET", "/api/export/html")
        assert st_exp == 200
        exp_payload = extract_embedded_json(raw_exp.decode("utf-8"))
        srv.stop()

        dash_3d = tmp_path / "c11_dash_3d.html"
        run_hwm("dashboard", "--store", store_dir, "--out", dash_3d, "--days", "7", "--mode", "3d", check=True)
        cli_payload = extract_embedded_json(dash_3d.read_text(encoding="utf-8"))

        assert get_field(cli_payload["subject"], "pseudonym", "subject_pseudonym") == get_field(
            exp_payload["subject"], "pseudonym", "subject_pseudonym"
        )
        exp_cnt = extract_obs_count(exp_payload)
        cli_cnt = extract_obs_count(cli_payload)
        assert cli_cnt == exp_cnt and cli_cnt >= 4

    def test_c12_all_pillars_schema_validation_legacy_cli_and_audit_repo(self, tmp_path: Path) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = populate_calibrated_store(tmp_path / "c12_store", subject="SUBJ-C120001")
        store = TwinStore(store_dir)
        assert store.validate() == []
        assert len(list((REPO_ROOT / "schemas").glob("*.schema.json"))) == 3

        assert run_hwm("status", "--store", store_dir, check=True).returncode == 0
        plugins_out = run_hwm("plugins", "--store", store_dir, check=True).stdout
        for pid in CANONICAL_PLUGIN_IDS:
            assert pid in plugins_out

        evo_out = run_hwm("evolution", check=True).stdout
        for slot in CANONICAL_EVOLUTION_SLOTS:
            assert slot in evo_out

        assert run_hwm("simulate-demo", "--days", "7", "--store", store_dir, check=True).returncode == 0
        assert run_hwm("simulate", "--days", "7", "--store", store_dir, check=True).returncode == 0
        audit = run_hwm("audit-repo", check=True)
        assert "PASSED" in audit.stdout.upper()
