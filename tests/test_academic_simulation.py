"""Tests for RK45 Dormand-Prince integrator, biophysical ODEs, Sobol/FIM/OED, and ASME V&V 40 suite."""

from __future__ import annotations

import json
from pathlib import Path

from human_worldmodel.cli import main
from human_worldmodel.simulation import (
    CardiacHemodynamicsParameters,
    DallaManGlucoseInsulinODE,
    ExerciseBout,
    GlucoseInsulinParameters,
    ImmuneMicrobiomeODE,
    WindkesselCardiacPVODE,
    gaussian_crps,
    optimal_experimental_design_snuh,
    run_asme_vv40_credibility_suite,
    run_builtin_glucose_sobol_and_identifiability,
    verify_rk45_code_convergence,
    winkler_interval_score,
)


def test_rk45_dormand_prince_code_verification_order_and_conservation() -> None:
    rep = verify_rk45_code_convergence()
    assert rep["passed"] is True
    assert rep["empirical_convergence_order"] >= 4.5
    assert rep["max_mass_conservation_drift"] < 1e-10
    assert rep["analytical_compartment_error"] < 1e-7


def test_dalla_man_cgm_windkessel_pv_and_immune_microbiome_odes() -> None:
    # 1. Dalla Man CGM ODE
    glu = DallaManGlucoseInsulinODE()
    healthy = glu.simulate_day(params=GlucoseInsulinParameters(si_per_min_per_uu=0.00062))
    ir = glu.simulate_day(params=GlucoseInsulinParameters(si_per_min_per_uu=0.00022, basal_glucose_mg_dl=106.0))
    ex = glu.simulate_day(
        params=GlucoseInsulinParameters(si_per_min_per_uu=0.00062),
        exercise=[ExerciseBout(start_min=780.0, duration_min=45.0, intensity=0.72)],
    )
    assert healthy.tir_70_180_pct >= 90.0
    assert ir.peak_glucose_mg_dl > healthy.peak_glucose_mg_dl + 15.0
    assert ex.mean_glucose_mg_dl < healthy.mean_glucose_mg_dl
    assert len(healthy.times_min) == 289  # 24h at 5-min CGM resolution

    # 2. Windkessel Beat-to-Beat LV PV-Loop ODE
    cv = WindkesselCardiacPVODE()
    pv = cv.simulate_pv_loop(params=CardiacHemodynamicsParameters())
    pv_htn = cv.simulate_pv_loop(params=CardiacHemodynamicsParameters(r_p_mmhg_s_per_ml=1.45, c_a_ml_per_mmhg=1.0))
    assert 50.0 <= pv.lvef_pct <= 75.0
    assert 3.8 <= pv.cardiac_output_l_min <= 7.8
    assert 0.40 <= pv.ea_ees_coupling_ratio <= 1.35
    assert pv.stroke_work_mmhg_ml > 2000.0
    assert pv_htn.sbp_mmhg > pv.sbp_mmhg + 12.0

    # 3. Immune-Microbiome IL-6/IL-10 Resolution Bifurcation ODE
    imm = ImmuneMicrobiomeODE()
    active = imm.simulate(dietary_fiber_g_day=35.0, daily_exercise_intensity=0.75, chronic_stress=0.18)
    stressed = imm.simulate(dietary_fiber_g_day=8.0, daily_exercise_intensity=0.0, chronic_stress=0.82)
    assert active.peak_myokine_il6 > stressed.peak_myokine_il6
    assert active.il10_to_tnf_ratio > stressed.il10_to_tnf_ratio * 1.5
    assert active.final_barrier_integrity > stressed.final_barrier_integrity


def test_sobol_sensitivity_fisher_identifiability_and_snuh_oed() -> None:
    sens = run_builtin_glucose_sobol_and_identifiability(n_base=16)
    sobol = sens["sobol"]
    fim = sens["fisher_identifiability"]
    assert len(sobol["indices"]) == 5
    # Total effect S_Ti must always be >= First-order S_i
    for item in sobol["indices"]:
        assert 0.0 <= item["first_order_si"] <= item["total_effect_sti"] <= 1.0
    assert fim["n_parameters"] == 5
    assert fim["condition_number"] >= 1.0

    oed = optimal_experimental_design_snuh()
    assays = oed["ranked_assays"]
    assert len(assays) == 4
    assert all(a["alara_compliant"] is True for a in assays)
    # Rich non-ionizing CGM/MRI assays must provide strictly more information gain than single cuff alone
    gains = {a["assay_id"]: a["d_optimal_info_gain_nats"] for a in assays}
    assert gains["cgm_14day_non_ionizing"] > gains["fasting_blood_panel"]
    assert gains["cardiac_cine_3t_mri_and_bp"] > gains["brachial_bp_cuff_only"]


def test_asme_vv40_credibility_suite_proper_scores_and_cli(tmp_path: Path, capsys) -> None:
    # Proper scoring rule sanity checks
    assert gaussian_crps(100.0, 100.0, 2.0) < gaussian_crps(115.0, 100.0, 2.0)
    assert winkler_interval_score(100.0, 95.0, 105.0) < winkler_interval_score(120.0, 95.0, 105.0)

    rep = run_asme_vv40_credibility_suite(fast=True)
    assert rep["overall_passed"] is True
    assert r"\begin{table}" in rep["latex_table"]
    assert r"\toprule" in rep["latex_table"]

    # CLI smoke checks: ode, sensitivity, vv40
    assert main(["bio", "ode", "--model", "cardiac", "--json"]) == 0
    cardiac_out = json.loads(capsys.readouterr().out)
    assert 50.0 <= cardiac_out["lvef_pct"] <= 75.0

    assert main(["bio", "sensitivity", "--n-base", "16", "--json"]) == 0
    sens_out = json.loads(capsys.readouterr().out)
    assert "sobol" in sens_out and "snuh_oed" in sens_out

    tex_path = tmp_path / "vv40_table.tex"
    assert main(["bio", "vv40", "--fast", "--latex-out", str(tex_path), "--json"]) == 0
    vv_out = json.loads(capsys.readouterr().out)
    assert vv_out["overall_passed"] is True
    assert tex_path.exists() and r"\bottomrule" in tex_path.read_text(encoding="utf-8")
