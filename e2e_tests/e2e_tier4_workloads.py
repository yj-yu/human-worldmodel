"""Tier 4 E2E Realistic SNUH Digital Twin Longitudinal Workloads (S01-S06).

Executes complete end-to-end subject and researcher workflows spanning
multimodal ingestion, multi-week multi-rate simulation, VVUQ/drift detection,
AI Evolution Arena benchmarking, Pareto counterfactual optimization, Virtual
N-of-1 trials, live 5-scale 3D Studio inspection, standalone HTML exports,
headless WebGL2 verification, and Zero-PHI compliance auditing.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from conftest import (
    CANONICAL_EVOLUTION_SLOTS,
    CANONICAL_SCALE_VIEWS,
    FAKE_OMOP_PERSON_ID_CSV,
    FAKE_VCF_SAMPLE_ID,
    FAKE_VCF_SEQ_SENTINEL,
    SYNTH_CHECKUP_CSV,
    SYNTH_MRI_JSON,
    assert_alara_non_ionizing_recommendations,
    assert_all_finite,
    assert_zero_cdn_html,
    assert_zero_sentinel_leaks,
    extract_ci_pair,
    extract_embedded_json,
    extract_pareto_list,
    extract_solution_safety_metric,
    get_field,
    inspect_studio_in_browser,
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
    write_valid_glb,
    write_valid_obj,
)

pytestmark = [pytest.mark.tier4, pytest.mark.slow]


class TestRealWorldSNUHDigitalTwinWorkloads:
    """6 full end-to-end SNUH digital twin journeys (S01-S06)."""

    def test_s01_snuh_annual_checkup_to_live_5scale_3d_digital_twin(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = tmp_path / "s01_store"
        subject = "SUBJ-SNUHS01"

        run_hwm("ingest", "--store", store_dir, "--subject", subject, SYNTH_CHECKUP_CSV, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, SYNTH_MRI_JSON, check=True)

        nii_gz = tmp_path / "s01_liver.nii.gz"
        vol_ml = write_synthetic_nifti1(nii_gz, compress=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, nii_gz, check=True)

        vcf = write_synthetic_vcf_pgx_prs(tmp_path / "s01_wgs.vcf")
        run_hwm("ingest", "--store", store_dir, "--subject", subject, vcf, check=True)

        stl = write_valid_binary_stl(tmp_path / "s01_spine.stl")
        store = TwinStore(store_dir)
        store.register_mesh_asset("spine_lumbar", stl, modality="mri", volume_ml=vol_ml, fidelity="L2")
        store.save()

        run_hwm("simulate", "--days", "14", "--store", store_dir, check=True)

        srv = studio_server_factory(store_dir)
        st, pay = srv.get_json("/api/state")
        assert st == 200
        assert get_field(pay["subject"], "pseudonym", "subject_pseudonym") == subject
        assert set(CANONICAL_SCALE_VIEWS).issubset(set(pay["scale_views"].keys()))
        assert any(m.get("organ_id") == "spine_lumbar" for m in pay["anatomical_meshes"])

        st_sim, sim_resp = srv.post_json(
            "/api/simulate",
            {
                "days": 14,
                "intervention": {
                    "exercise_minutes": 45.0,
                    "exercise_intensity": 0.65,
                    "resistance_load_bw": 1.0,
                    "sleep_hours": 7.8,
                    "carbohydrate_grams": 210.0,
                    "protein_grams": 135.0,
                    "stress_index": 0.25,
                },
            },
        )
        assert st_sim == 200
        assert_all_finite(sim_resp)
        srv.stop()

        html_3d = tmp_path / "s01_3d.html"
        html_hyb = tmp_path / "s01_hybrid.html"
        run_hwm("dashboard", "--store", store_dir, "--out", html_3d, "--days", "14", "--mode", "3d", check=True)
        run_hwm("dashboard", "--store", store_dir, "--out", html_hyb, "--days", "14", "--mode", "hybrid", check=True)

        for html_p in (html_3d, html_hyb):
            txt = html_p.read_text(encoding="utf-8")
            assert_zero_cdn_html(txt)
            assert_zero_sentinel_leaks(
                store_dir,
                (FAKE_VCF_SAMPLE_ID, FAKE_VCF_SEQ_SENTINEL),
                extra_texts=(txt,),
            )

        assert run_hwm("audit-repo", check=True).returncode == 0

    def test_s02_30day_prediabetic_metabolic_remodeling_pareto_and_virtual_trial(
        self, tmp_path: Path
    ) -> None:
        store_dir = tmp_path / "s02_store"
        subject = "SUBJ-SNUHS02"

        omop = write_synthetic_omop_csv(tmp_path / "s02_omop.csv", glucose_value=118.0)
        cgm = write_synthetic_cgm_mgdl_csv(
            tmp_path / "s02_cgm.csv",
            values=[110.0, 118.0, 138.0, 178.0, 205.0, 215.0, 185.0, 148.0, 125.0, 112.0],
        )
        wear = write_synthetic_wearables_csv(tmp_path / "s02_wear.csv", days=14)

        run_hwm("ingest", "--store", store_dir, "--subject", subject, omop, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, cgm, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, wear, check=True)

        opt_out = tmp_path / "s02_opt.json"
        run_hwm(
            "optimize",
            "--days",
            "28",
            "--budget",
            "24",
            "--max-injury-risk",
            "0.45",
            "--max-postprandial",
            "165",
            "--seed",
            "42",
            "--store",
            store_dir,
            "--out",
            opt_out,
            check=True,
        )
        opt_data = json.loads(opt_out.read_text(encoding="utf-8"))
        assert_all_finite(opt_data)

        trial_out = tmp_path / "s02_trial.json"
        run_hwm(
            "trial",
            "--arms",
            "baseline,structured_hypertrophy,metabolic_zone2",
            "--days",
            "28",
            "--draws",
            "12",
            "--design",
            "abab",
            "--seed",
            "42",
            "--store",
            store_dir,
            "--out",
            trial_out,
            check=True,
        )
        trial_raw = trial_out.read_text(encoding="utf-8")
        assert_all_finite(json.loads(trial_raw))
        assert any(tok in trial_raw.lower() for tok in ("non-diagnostic", "not medical", "research"))

        dash_out = tmp_path / "s02_hybrid.html"
        run_hwm(
            "dashboard",
            "--store",
            store_dir,
            "--out",
            dash_out,
            "--days",
            "28",
            "--mode",
            "hybrid",
            "--optimize",
            check=True,
        )
        html = dash_out.read_text(encoding="utf-8")
        assert_zero_cdn_html(html)
        assert_zero_sentinel_leaks(store_dir, (FAKE_OMOP_PERSON_ID_CSV,), extra_texts=(html,))

    def test_s03_precision_biomechanics_and_spine_knee_injury_prevention(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = tmp_path / "s03_store"
        subject = "SUBJ-SNUHS03"
        run_hwm("ingest", "--store", store_dir, "--subject", subject, SYNTH_MRI_JSON, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, write_synthetic_opencap_mot(tmp_path / "s03.mot"), check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, write_synthetic_semg_csv(tmp_path / "s03_semg.csv", left_amp=115.0, right_amp=85.0), check=True)

        obj_mesh = write_valid_obj(tmp_path / "s03_knee.obj")
        glb_mesh = write_valid_glb(tmp_path / "s03_lumbar.glb")
        store = TwinStore(store_dir)
        store.register_mesh_asset("knee_joint", obj_mesh, modality="mri", fidelity="L2")
        store.register_mesh_asset("lumbar_l4_l5", glb_mesh, modality="mri", fidelity="L2")
        store.save()

        opt_out = tmp_path / "s03_opt.json"
        run_hwm(
            "optimize",
            "--days",
            "14",
            "--budget",
            "20",
            "--max-injury-risk",
            "0.35",
            "--seed",
            "42",
            "--store",
            store_dir,
            "--out",
            opt_out,
            check=True,
        )
        opt_data = json.loads(opt_out.read_text(encoding="utf-8"))
        frontier = extract_pareto_list(opt_data)
        assert len(frontier) >= 1
        for sol in frontier:
            inj = extract_solution_safety_metric(
                sol, "max_injury_risk", "structural_injury_risk_index", "injury_risk", "peak_injury_risk"
            )
            assert inj is not None, f"Pareto solution missing injury-risk safety metric: {sol!r}"
            assert inj <= 0.35 + 1e-6

        srv = studio_server_factory(store_dir)
        st_unsafe, unsafe_resp = srv.post_json(
            "/api/simulate",
            {
                "days": 7,
                "intervention": {
                    "exercise_minutes": 260.0,
                    "exercise_intensity": 1.0,
                    "resistance_load_bw": 3.5,
                    "sleep_hours": 4.0,
                    "stress_index": 0.9,
                },
            },
        )
        st_safe, safe_resp = srv.post_json(
            "/api/simulate",
            {
                "days": 7,
                "intervention": {
                    "exercise_minutes": 40.0,
                    "exercise_intensity": 0.65,
                    "resistance_load_bw": 0.9,
                    "sleep_hours": 8.0,
                    "stress_index": 0.2,
                },
            },
        )
        assert st_unsafe == 200 and st_safe == 200
        p_unsafe = unsafe_resp.get("payload") or unsafe_resp
        p_safe = safe_resp.get("payload") or safe_resp
        assert len(p_unsafe["safety"]["extrapolation_warnings"]) >= 1
        assert float(p_unsafe["world_state"]["scales"]["tissue_fem"]["l4_l5_disc_von_mises_mpa"]) > float(
            p_safe["world_state"]["scales"]["tissue_fem"]["l4_l5_disc_von_mises_mpa"]
        )

    def test_s04_non_stationary_drift_clinical_escalation_and_alara_recalibration(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.coupling.assimilation import KalmanBayesianAssimilator
        from human_worldmodel.twin.store import TwinStore
        from human_worldmodel.twin.updater import TwinUpdater

        store_dir = tmp_path / "s04_store"
        store = TwinStore(store_dir, subject_pseudonym="SUBJ-SNUHS04")
        updater = TwinUpdater(store)
        updater.ingest_file(SYNTH_CHECKUP_CSV)

        # Inject sustained drift + acute clinical outlier
        rep = updater.ingest_dict(
            {
                "modality": "blood_lab",
                "observed_at": recent_utc_iso(days_ago=0),
                "metrics": {"fasting_glucose_mg_dl": 290.0, "systolic_bp_mmhg": 186.0},
            },
            source_name="s04_acute",
        )
        assert len(rep.clinical_escalations) >= 1

        for i in range(4):
            store.record_vvuq_residual(
                recent_utc_iso(days_ago=3 - i),
                "physiology.fasting_glucose_mg_dl",
                predicted=92.0,
                actual=175.0 + i,
                ci90_low=84.0,
                ci90_high=100.0,
                ci95_low=82.0,
                ci95_high=102.0,
            )
        store.save()

        dash = tmp_path / "s04_dash.html"
        run_hwm("dashboard", "--store", store_dir, "--out", dash, "--days", "14", "--mode", "2d", check=True)
        assert "RECALIBRATION_REQUIRED" in dash.read_text(encoding="utf-8")

        srv = studio_server_factory(store_dir)
        st, pay = srv.get_json("/api/state")
        assert st == 200
        assert pay["safety"]["drift_status"] == "RECALIBRATION_REQUIRED"
        srv.stop()

        ka = KalmanBayesianAssimilator()
        ka.predict(dt_days=14.0)
        recs = ka.recommend_next_measurements()
        assert len(recs) >= 1
        assert_alara_non_ionizing_recommendations(recs)

        w_before = extract_ci_pair(get_field(ka.uncertainty_breakdown("fasting_glucose_mg_dl"), "ci90"))
        ka.update("fasting_glucose_mg_dl", obs_value=98.0, obs_std=2.5)
        w_after = extract_ci_pair(get_field(ka.uncertainty_breakdown("fasting_glucose_mg_dl"), "ci90"))
        assert (w_after[1] - w_after[0]) < (w_before[1] - w_before[0])

    def test_s05_open_science_researcher_plugin_sdk_and_ai_evolution_arena(
        self, tmp_path: Path
    ) -> None:
        plugin_dir = tmp_path / "s05_plugin"
        run_hwm(
            "plugin",
            "scaffold",
            "gut_microbiome_scfa",
            "--out",
            plugin_dir,
            "--scale",
            "cellular",
            "--body-system",
            "digestive_hepatic",
            "--order",
            "15",
            check=True,
        )
        plugin_py = [p for p in plugin_dir.rglob("*.py") if not p.name.startswith("test_") and p.name != "__init__.py"][0]
        val_proc = run_hwm("plugin", "validate", plugin_py, "--json", check=True)
        assert get_field(json.loads(val_proc.stdout), "valid", "passed", "ok") is True

        store_dir = tmp_path / "s05_store"
        run_hwm("ingest", "--store", store_dir, "--subject", "SUBJ-SNUHS05", SYNTH_CHECKUP_CSV, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", "SUBJ-SNUHS05", write_synthetic_wearables_csv(tmp_path / "s05_w.csv", days=14), check=True)

        bench_single = tmp_path / "s05_bench_single.json"
        bench_all = tmp_path / "s05_bench_all.json"
        run_hwm("evolution", "benchmark", "--slot", "metabolic_timeseries", "--store", store_dir, "--out", bench_single, check=True)
        run_hwm("evolution", "benchmark", "--slot", "all", "--store", store_dir, "--out", bench_all, check=True)
        assert_all_finite(json.loads(bench_single.read_text(encoding="utf-8")))
        assert_all_finite(json.loads(bench_all.read_text(encoding="utf-8")))

        evo_bare = run_hwm("evolution", check=True)
        for slot in CANONICAL_EVOLUTION_SLOTS:
            assert slot in evo_bare.stdout

    @pytest.mark.browser
    def test_s06_offline_clinical_consultation_package_and_reproducibility_audit(
        self, tmp_path: Path, studio_server_factory
    ) -> None:
        from human_worldmodel.twin.store import TwinStore

        store_dir = tmp_path / "s06_store"
        subject = "SUBJ-SNUHS06"
        run_hwm("ingest", "--store", store_dir, "--subject", subject, SYNTH_CHECKUP_CSV, check=True)
        run_hwm("ingest", "--store", store_dir, "--subject", subject, SYNTH_MRI_JSON, check=True)

        h2d = tmp_path / "s06_2d.html"
        h3d = tmp_path / "s06_3d.html"
        hhyb = tmp_path / "s06_hybrid.html"
        run_hwm("dashboard", "--store", store_dir, "--out", h2d, "--days", "14", "--mode", "2d", "--optimize", check=True)
        run_hwm("dashboard", "--store", store_dir, "--out", h3d, "--days", "14", "--mode", "3d", check=True)
        run_hwm("dashboard", "--store", store_dir, "--out", hhyb, "--days", "14", "--mode", "hybrid", "--optimize", check=True)

        srv = studio_server_factory(store_dir)
        st_exp, _, raw_exp = srv.request("GET", "/api/export/html")
        assert st_exp == 200
        hexp = tmp_path / "s06_studio_export.html"
        hexp.write_bytes(raw_exp)
        srv.stop()

        for artifact in (h2d, h3d, hhyb, hexp):
            html = artifact.read_text(encoding="utf-8")
            assert_zero_cdn_html(html)
            pay = extract_embedded_json(html)
            assert get_field(pay["subject"], "pseudonym", "subject_pseudonym") == subject
            assert len(pay["body_systems"]) == 10
            assert_all_finite(pay)

        browser_res = inspect_studio_in_browser(h3d.resolve().as_uri(), switch_scales=True)
        assert browser_res["console_errors"] == []
        assert browser_res["page_errors"] == []
        assert browser_res["external_requests"] == []
        assert browser_res["canvas"]["found"] is True
        assert browser_res["screenshot_stats"]["unique_samples"] > 10

        reloaded = TwinStore(store_dir)
        assert reloaded.subject_pseudonym == subject
        assert reloaded.validate() == []
        assert len(reloaded.query_observations()) == 19
        assert run_hwm("audit-repo", check=True).returncode == 0
