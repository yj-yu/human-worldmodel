"""Comprehensive tests for the decoupled Biological World Model Core (biology/*)."""

from __future__ import annotations

import json
import pytest

from human_worldmodel.biology import (
    BiologicalWorldModel,
    CANONICAL_PATHWAYS,
    CircadianClockEngine,
    EndocrineSystemEngine,
    HallmarksAgingEngine,
    OrganCrosstalkGraph,
    PharmacokineticsEngine,
)
from human_worldmodel.cli import main
from human_worldmodel.core.state import Intervention
from human_worldmodel.studio3d.payload import build_studio_payload


def test_organ_crosstalk_graph_evaluates_all_16_pathways_with_fma_anchors() -> None:
    model = BiologicalWorldModel()
    snap_active = model.evaluate(
        intervention=Intervention(exercise_minutes=60, exercise_intensity=0.75, resistance_load_bw=0.7, sleep_hours=8.0, stress_index=0.2),
        days=5,
    )
    snap_stressed = model.evaluate(
        intervention=Intervention(exercise_minutes=5, exercise_intensity=0.1, resistance_load_bw=0.0, sleep_hours=5.2, stress_index=0.85),
        days=5,
    )

    assert len(CANONICAL_PATHWAYS) == 16
    assert len(snap_active.crosstalk.edges) == 16
    assert snap_active.crosstalk.dominant_axis

    # Exercise boosts myokine BDNF flux; stress/short sleep boosts HPA cortisol flux
    active_by_id = {e.pathway_id: e for e in snap_active.crosstalk.edges}
    stress_by_id = {e.pathway_id: e for e in snap_stressed.crosstalk.edges}
    assert active_by_id["msk_to_brain_bdnf"].flux > stress_by_id["msk_to_brain_bdnf"].flux
    assert stress_by_id["hpa_cortisol_to_liver_glucose"].intensity > active_by_id["hpa_cortisol_to_liver_glucose"].intensity
    assert "FMA7088" in active_by_id["vagus_to_heart_hrv"].fma_anchors


def test_circadian_clock_penalizes_late_meals_and_social_jetlag() -> None:
    clock = CircadianClockEngine(habitual_wake_hour=7.0)
    aligned = clock.evaluate_day(sleep_hours=8.0, stress_index=0.2, social_jetlag_hours=0.0, last_meal_hour=18.5, evening_light_exposure=0.1)
    misaligned = clock.evaluate_day(sleep_hours=6.0, stress_index=0.65, social_jetlag_hours=3.0, last_meal_hour=23.5, evening_light_exposure=0.85)

    assert len(aligned.hourly_curve) == 24
    assert aligned.circadian_alignment_score > misaligned.circadian_alignment_score
    assert misaligned.meal_timing_glucose_penalty_mg_dl > aligned.meal_timing_glucose_penalty_mg_dl
    # Morning insulin sensitivity should exceed late-night melatonin window
    morning_si = aligned.hourly_curve[9].insulin_sensitivity_multiplier
    night_si = aligned.hourly_curve[2].insulin_sensitivity_multiplier
    assert morning_si > night_si


def test_endocrine_homeostatic_axes_respond_to_stress_and_sleep() -> None:
    endo = EndocrineSystemEngine()
    healthy = endo.evaluate(sleep_hours=8.0, stress_index=0.2, resistance_load_bw=0.6, hydration_index=0.97)
    stressed = endo.evaluate(sleep_hours=5.0, stress_index=0.85, resistance_load_bw=0.0, hydration_index=0.80, mean_cortisol_ug_dl=18.5)

    assert healthy.anabolic_catabolic_ratio > stressed.anabolic_catabolic_ratio
    assert healthy.hpa_feedback_gain > stressed.hpa_feedback_gain
    assert stressed.raas_activity_index > healthy.raas_activity_index


def test_pkpd_pgx_and_renal_clearance_modulation() -> None:
    pk = PharmacokineticsEngine()
    fast_caff = pk.simulate_dose("caffeine", dose_mg=150.0, dose_hour=14.0, pgx_phenotypes={"CYP1A2": "rapid"})
    slow_caff = pk.simulate_dose("caffeine", dose_mg=150.0, dose_hour=14.0, pgx_phenotypes={"CYP1A2": "poor"})

    assert slow_caff.effective_half_life_hr > fast_caff.effective_half_life_hr * 2.0
    assert slow_caff.bedtime_residual_effect > fast_caff.bedtime_residual_effect
    assert "Non-diagnostic" in slow_caff.safety_notice

    # Metformin is predominantly renally cleared: lower eGFR extends half-life & AUC
    met_normal = pk.simulate_dose("metformin", dose_mg=500.0, egfr_ml_min_173m2=105.0)
    met_reduced = pk.simulate_dose("metformin", dose_mg=500.0, egfr_ml_min_173m2=45.0)
    assert met_reduced.effective_half_life_hr > met_normal.effective_half_life_hr
    assert met_reduced.auc_24h_mg_hr_l > met_normal.auc_24h_mg_hr_l

    with pytest.raises(ValueError):
        pk.simulate_dose("nonexistent_compound")


def test_hallmarks_of_aging_and_10yr_projection_uncertainty_widens() -> None:
    aging = HallmarksAgingEngine()
    fit = aging.evaluate(vo2max_ml_kg_min=52.0, fasting_glucose_mg_dl=86.0, systemic_inflammation=0.12, sleep_hours=8.0, exercise_minutes=55.0)
    sedentary = aging.evaluate(vo2max_ml_kg_min=30.0, fasting_glucose_mg_dl=112.0, systemic_inflammation=0.58, sleep_hours=5.5, exercise_minutes=5.0)

    assert fit.biological_aging_pace < sedentary.biological_aging_pace
    assert fit.mitochondrial_bioenergetics > sedentary.mitochondrial_bioenergetics
    assert fit.autophagy_mitophagy_flux > sedentary.autophagy_mitophagy_flux

    proj_fit = aging.project_multi_year(chronological_age=35.0, hallmarks=fit, years=10)
    proj_sed = aging.project_multi_year(chronological_age=35.0, hallmarks=sedentary, years=10)
    assert len(proj_fit) == 11
    assert proj_fit[-1].biological_age_mean < proj_sed[-1].biological_age_mean
    # Epistemic 90% CI must widen over 10-year horizon
    ci_yr0 = proj_fit[0].biological_age_ci90_high - proj_fit[0].biological_age_ci90_low
    ci_yr10 = proj_fit[-1].biological_age_ci90_high - proj_fit[-1].biological_age_ci90_low
    assert ci_yr10 > ci_yr0


def test_studio_payload_exposes_zero_phi_biological_telemetry_and_cli_bio_commands(capsys) -> None:
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    bio_tel = payload["biological_telemetry"]
    assert bio_tel["schema_version"] == "1.1.0"
    assert len(bio_tel["top_crosstalk_edges"]) == 6
    assert "circadian" in bio_tel
    assert "endocrine" in bio_tel
    assert "hallmarks_aging" in bio_tel
    assert len(bio_tel["hallmarks_aging"]["hallmarks_12"]) == 12
    assert "clinical_indices" in bio_tel
    assert len(bio_tel["evidence_citations"]) >= 10
    assert bio_tel["projected_bio_age_10yr"]["year_offset"] == 10

    assert main(["bio", "inspect", "--days", "3", "--age", "35", "--json"]) == 0
    inspected = json.loads(capsys.readouterr().out)
    assert "crosstalk" in inspected and "circadian" in inspected and "endocrine" in inspected
    assert "clinical_indices" in inspected

    assert main(["bio", "crosstalk", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["pathway_count"] == 16

    assert main(["bio", "circadian", "--last-meal-hour", "22.5", "--jetlag", "1.5", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["meal_timing_glucose_penalty_mg_dl"] > 0

    assert main(["bio", "pkpd", "--compound", "caffeine", "--pgx", "CYP1A2=poor", "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["pgx_phenotype"] == "poor"

    assert main(["bio", "aging", "--age", "35", "--years", "10", "--json"]) == 0
    aging_out = json.loads(capsys.readouterr().out)
    assert len(aging_out["projection"]) == 11
    assert len(aging_out["hallmarks_aging"]["hallmarks_12"]) == 12

    assert main(["bio", "clinical", "--age", "45", "--sex", "male", "--cystatin-c", "0.85", "--json"]) == 0
    clin_out = json.loads(capsys.readouterr().out)
    assert clin_out["renal"]["equation_used"] == "ckd_epi_2021_cr_cys"
    assert clin_out["hepatic_masld"]["steatosis_grade"] == "S0"

    assert main(["bio", "evidence", "--json"]) == 0
    ev_out = json.loads(capsys.readouterr().out)
    assert len(ev_out) >= 10
    assert any(r["ref_id"] == "inker_2021_ckd_epi" for r in ev_out)


def test_peer_reviewed_clinical_equations_exact_published_benchmarks() -> None:
    from human_worldmodel.biology import (
        MEDICAL_EVIDENCE_REGISTRY,
        classify_aha_ckm_stage,
        classify_korean_body_comp_and_sarcopenia,
        compute_egfr_ckd_epi_2021,
        compute_homa_ir,
        compute_masld_and_fib4,
    )

    # 1. CKD-EPI 2021 exact published reference checks (Inker et al., NEJM 2021)
    # Female, age 60, Scr 1.0 mg/dL -> eGFRcr ~= 64 mL/min/1.73m^2 (G2)
    f60 = compute_egfr_ckd_epi_2021(age_years=60.0, sex="female", serum_creatinine_mg_dl=1.0)
    assert f60.equation_used == "ckd_epi_2021_cr"
    assert abs(f60.egfr_ml_min_173m2 - 64.4) < 1.0
    assert f60.kdigo_g_stage == "G2"

    # Female, age 55, Scr 0.79 mg/dL (70 umol/L), Scys 1.1 mg/L -> eGFRcr-cys ~= 77
    f55_comb = compute_egfr_ckd_epi_2021(
        age_years=55.0,
        sex="female",
        serum_creatinine_mg_dl=70.0 / 88.4,
        serum_cystatin_c_mg_l=1.1,
    )
    assert f55_comb.equation_used == "ckd_epi_2021_cr_cys"
    assert abs(f55_comb.egfr_ml_min_173m2 - 77.0) < 1.5

    # 2. EASL 2024 MASLD MRI-PDFF steatosis tiers & FIB-4
    m_low = compute_masld_and_fib4(age_years=40.0, ast_u_l=22.0, alt_u_l=25.0, platelets_10e9_l=250.0, liver_pdff_pct=3.8)
    assert m_low.steatosis_grade == "S0"
    assert m_low.fib4_risk_tier == "low"
    assert abs(m_low.fib4_score - (40.0 * 22.0) / (250.0 * 5.0)) < 1e-6

    m_high = compute_masld_and_fib4(age_years=58.0, ast_u_l=68.0, alt_u_l=49.0, platelets_10e9_l=140.0, liver_pdff_pct=21.0)
    assert m_high.steatosis_grade == "S3"
    assert m_high.fib4_risk_tier == "high"

    # 3. HOMA-IR (Matthews 1985 / Wallace 2004)
    h_sens = compute_homa_ir(fasting_glucose_mg_dl=88.0, fasting_insulin_uu_ml=5.5)
    assert h_sens.insulin_resistance_tier == "insulin_sensitive"
    assert abs(h_sens.homa_ir - (88.0 * 5.5 / 405.0)) < 1e-6
    h_ir = compute_homa_ir(fasting_glucose_mg_dl=118.0, fasting_insulin_uu_ml=14.0)
    assert h_ir.insulin_resistance_tier == "elevated_ir"

    # 4. KSSO 2022/2024 Korean BMI/WC + AWGS 2019 Sarcopenia
    k_ok = classify_korean_body_comp_and_sarcopenia(sex="male", bmi_kg_m2=22.4, waist_cm=82.0, asmi_kg_m2=7.8, handgrip_kg=42.0, gait_speed_m_s=1.3)
    assert k_ok.ksso_bmi_category == "normal"
    assert k_ok.ksso_abdominal_obesity is False
    assert k_ok.awgs_sarcopenia_status == "normal"

    k_sarco = classify_korean_body_comp_and_sarcopenia(sex="female", bmi_kg_m2=25.8, waist_cm=88.0, asmi_kg_m2=5.1, handgrip_kg=16.0, gait_speed_m_s=0.85)
    assert k_sarco.ksso_bmi_category == "obesity_class_1"
    assert k_sarco.ksso_abdominal_obesity is True
    assert k_sarco.awgs_sarcopenia_status == "severe_sarcopenia"

    # 5. AHA CKM Stages 0..4
    assert classify_aha_ckm_stage(bmi_kg_m2=21.5, waist_cm=78.0, fasting_glucose_mg_dl=88.0, systolic_bp_mmhg=112.0, liver_pdff_pct=3.5).ckm_stage == 0
    assert classify_aha_ckm_stage(bmi_kg_m2=24.2, waist_cm=84.0, fasting_glucose_mg_dl=104.0, systolic_bp_mmhg=118.0).ckm_stage == 1
    assert classify_aha_ckm_stage(bmi_kg_m2=26.5, systolic_bp_mmhg=138.0, egfr_ml_min_173m2=55.0).ckm_stage == 2
    assert classify_aha_ckm_stage(egfr_ml_min_173m2=25.0).ckm_stage == 3
    assert classify_aha_ckm_stage(clinical_cvd_present=True).ckm_stage == 4

    # 6. CPIC 2022 SLCO1B1/ABCG2 statin flags & metformin eGFR < 30 flag
    pk = PharmacokineticsEngine()
    statin_poor = pk.simulate_dose("rosuvastatin", pgx_phenotypes={"SLCO1B1": "poor", "ABCG2": "intermediate"})
    assert statin_poor.pgx_gene == "SLCO1B1"
    assert any("CPIC 2022" in f for f in statin_poor.clinical_caution_flags)

    met_low_egfr = pk.simulate_dose("metformin", egfr_ml_min_173m2=24.0)
    assert any("eGFR < 30" in f for f in met_low_egfr.clinical_caution_flags)
    assert "lopez_otin_2023_hallmarks" in MEDICAL_EVIDENCE_REGISTRY

