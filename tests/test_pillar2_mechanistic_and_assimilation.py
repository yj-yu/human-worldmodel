"""Comprehensive tests for Milestone M2 (Pillar 2): Mechanistic Multiscale Solvers, 4-Tier Multi-Rate & Kalman Assimilation."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import random

import pytest

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling import (
    FORBIDDEN_IONIZING_MODALITIES,
    NON_DIAGNOSTIC_DISCLAIMER,
    RECALIBRATION_CHECKLIST,
    SNUH_CLINICIAN_REFERRAL,
    DetailedStepRecord,
    DriftDetector,
    IntraDayTelemetry,
    KalmanBayesianAssimilator,
    MultiRateConfig,
    MultiscaleOrchestrator,
    Z50,
    Z90,
    Z95,
    check_clinical_outliers,
    cholesky,
    clamp,
    ensure_finite,
    ensure_spd,
    is_psd,
    mat_inv,
    mat_inv_gauss_jordan,
    mat_inv_spd,
    mat_mul,
    mat_transpose,
    normal_ci_bounds,
    rk4_integrate,
    rk4_step,
)
from human_worldmodel.engines.musculoskeletal import MusculoskeletalEngine
from human_worldmodel.engines.physiology import PhysiologyEngine
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.cardiovascular import CardiovascularHemodynamicsPlugin
from human_worldmodel.plugins.genomics_cellular import GenomicsVirtualCellPlugin
from human_worldmodel.plugins.imaging_anatomy import ImagingAnatomyPlugin
from human_worldmodel.plugins.metabolic_hepatic import MetabolicHepaticPlugin
from human_worldmodel.plugins.musculoskeletal_fem import (
    MUSCLE_GROUPS,
    MusculoskeletalBiomechanicsPlugin,
    TissueFEMPlugin,
)
from human_worldmodel.plugins.neural_brain import BRAIN_NETWORKS, NeuralBrainPlugin
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.plugins.respiratory_renal import RespiratoryRenalPlugin
from human_worldmodel.plugins.worldmodel_surrogate import AIWorldModelSurrogatePlugin
from human_worldmodel.twin.schema_validator import validate_against_schema
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater


def _make_state(pseudonym: str = "SUBJ-M2TEST001") -> WorldState:
    return WorldState(
        subject_pseudonym=pseudonym,
        timestamp=datetime(2026, 3, 1, 6, 0, tzinfo=timezone.utc),
    )


def _pearson(xs: list[float], ys: list[float]) -> float:
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    return num / max(dx * dy, 1e-12)


# ---------------------------------------------------------------------------
# Group 1 — Pure-Python Numerical Core (F2.1)
# ---------------------------------------------------------------------------


def test_f21_rk4_integrator_exact_exponential_and_harmonic() -> None:
    # Exponential decay y' = -0.5 * y, y(0) = 10.0 over t in [0, 2.0]
    k = 0.5
    _, ys_coarse = rk4_integrate(lambda _t, y: [-k * y[0]], 0.0, [10.0], 0.1, 20)
    _, ys_fine = rk4_integrate(lambda _t, y: [-k * y[0]], 0.0, [10.0], 0.05, 40)
    exact = 10.0 * math.exp(-k * 2.0)

    err_coarse = abs(ys_coarse[-1][0] - exact)
    err_fine = abs(ys_fine[-1][0] - exact)
    assert err_fine < 1e-7
    # Classic RK4 O(h^4): halving step size reduces error by ~16x
    assert err_coarse / max(err_fine, 1e-15) > 15.0

    # Harmonic oscillator x'' = -x => [x, v]' = [v, -x], energy E = 0.5 * (x^2 + v^2)
    _, ys_osc = rk4_integrate(
        lambda _t, y: [y[1], -y[0]],
        0.0,
        [1.0, 0.0],
        0.05,
        200,
    )
    e0 = 0.5 * (ys_osc[0][0] ** 2 + ys_osc[0][1] ** 2)
    e_end = 0.5 * (ys_osc[-1][0] ** 2 + ys_osc[-1][1] ** 2)
    assert abs(e_end - e0) < 1e-6


def test_f21_linear_algebra_cholesky_inverse_and_spd() -> None:
    a = [
        [4.0, 1.2, -0.5],
        [1.2, 3.5, 0.8],
        [-0.5, 0.8, 2.5],
    ]
    lower = cholesky(a)
    recon = mat_mul(lower, mat_transpose(lower))
    for i in range(3):
        for j in range(3):
            assert recon[i][j] == pytest.approx(a[i][j], abs=1e-10)

    inv_gj = mat_inv(a)
    inv_spd = mat_inv_spd(a)
    prod = mat_mul(a, inv_gj)
    for i in range(3):
        for j in range(3):
            expected = 1.0 if i == j else 0.0
            assert prod[i][j] == pytest.approx(expected, abs=1e-10)
            assert inv_spd[i][j] == pytest.approx(inv_gj[i][j], abs=1e-9)

    # Near-singular matrix handled gracefully by ridge-regularized Gauss-Jordan
    near_sing = [[1.0, 1.0], [1.0, 1.0 + 1e-14]]
    reg_inv = mat_inv_gauss_jordan(near_sing, ridge=1e-6)
    assert all(math.isfinite(v) for row in reg_inv for v in row)

    # Asymmetric & indefinite checks
    indefinite = [[1.0, 0.0], [0.0, -2.0]]
    assert is_psd(a) is True
    assert is_psd(indefinite) is False
    assert is_psd([[2.0, 1.0], [0.0, 2.0]]) is False

    repaired = ensure_spd([[1.0, 3.0], [2.0, -0.5]])
    assert is_psd(repaired) is True
    assert cholesky(repaired) is not None

    # Quantiles & normal CI bounds
    assert Z50 == pytest.approx(0.6745, abs=1e-4)
    assert Z90 == pytest.approx(1.6449, abs=1e-4)
    assert Z95 == pytest.approx(1.9600, abs=1e-4)
    cis = normal_ci_bounds(100.0, 10.0, min_val=50.0, max_val=150.0)
    assert cis["ci95"][0] < cis["ci90"][0] < cis["ci50"][0] < 100.0 < cis["ci50"][1] < cis["ci90"][1] < cis["ci95"][1]


# ---------------------------------------------------------------------------
# Group 2 — Mechanistic BioPlugin Physics & Invariants (F2.2–F2.7)
# ---------------------------------------------------------------------------


def test_f22_bergman_metabolic_solver_meal_exercise_pdff_and_invariants() -> None:
    plugin = MetabolicHepaticPlugin()
    base_state = _make_state()

    # 1. Meal mass conservation & postprandial response
    sedentary_high_carb = Intervention(
        exercise_minutes=0.0,
        exercise_intensity=0.0,
        sleep_hours=7.5,
        carbohydrate_grams=300.0,
        protein_grams=100.0,
        stress_index=0.3,
    )
    res_sed = plugin.step(base_state, sedentary_high_carb, [], 86400.0)
    telem_sed = plugin.last_step_telemetry
    ra_int = telem_sed["ra_integral_mg_dl"]
    ra_exp = telem_sed["expected_ra_integral_mg_dl"]
    assert ra_exp > 0.0
    assert abs(ra_int - ra_exp) / ra_exp < 0.02

    g_24 = telem_sed["glucose_mg_dl_24h"]
    i_24 = telem_sed["insulin_uu_ml_24h"]
    assert len(g_24) == 24 and len(i_24) == 24
    assert all(40.0 <= g <= 450.0 for g in g_24)

    fasting_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl")
    peak_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
    mean_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
    nadir_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl")
    tir_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_tir_70_180_pct")
    cv_sed = res_sed.state.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_cv_pct")

    assert peak_sed > fasting_sed + 20.0
    assert nadir_sed <= mean_sed <= peak_sed
    assert 0.0 <= tir_sed <= 100.0
    assert cv_sed >= 0.0

    # 2. Exercise GLUT4 uptake lowers mean & postprandial glucose
    active_same_carb = Intervention(
        exercise_minutes=55.0,
        exercise_intensity=0.72,
        sleep_hours=7.5,
        carbohydrate_grams=300.0,
        protein_grams=100.0,
        stress_index=0.3,
    )
    ex_bc = BoundaryCondition(
        source_engine="bio.musculoskeletal",
        target_scale=ScaleLevel.PHYSIOLOGY,
        name="muscular_metabolic_demand",
        values={"exercise_energy_kcal": 520.0, "muscle_fatigue": 0.25, "exercise_intensity": 0.72},
    )
    res_ex = plugin.step(base_state, active_same_carb, [ex_bc], 86400.0)
    assert res_ex.state.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl") < mean_sed
    assert res_ex.state.get_metric(ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si") > res_sed.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si"
    )

    # 3. Elevated hepatic PDFF (18% vs 3%) impairs insulin sensitivity & raises HOMA-IR
    low_pdff_bc = BoundaryCondition(
        source_engine="bio.imaging_anatomy",
        target_scale=ScaleLevel.PHYSIOLOGY,
        name="hepatic_body_composition",
        values={"body_mass_kg": 72.0, "body_fat_pct": 16.0, "liver_fat_pdff_pct": 3.0},
    )
    high_pdff_bc = BoundaryCondition(
        source_engine="bio.imaging_anatomy",
        target_scale=ScaleLevel.PHYSIOLOGY,
        name="hepatic_body_composition",
        values={"body_mass_kg": 72.0, "body_fat_pct": 28.0, "liver_fat_pdff_pct": 18.0},
    )
    res_low = plugin.step(base_state, sedentary_high_carb, [low_pdff_bc], 86400.0)
    res_high = plugin.step(base_state, sedentary_high_carb, [high_pdff_bc], 86400.0)
    assert res_high.state.get_metric(ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si") < res_low.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "insulin_sensitivity_si"
    )
    assert res_high.state.get_metric(ScaleLevel.PHYSIOLOGY, "homa_ir_proxy") > res_low.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "homa_ir_proxy"
    )
    assert res_high.state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl") > res_low.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl"
    )


def test_f23_windkessel_cardiovascular_baroreflex_and_perfusion_boundary() -> None:
    plugin = CardiovascularHemodynamicsPlugin()
    base_state = _make_state()

    calm = Intervention(exercise_minutes=45.0, exercise_intensity=0.65, sleep_hours=8.0, stress_index=0.15)
    stressed = Intervention(exercise_minutes=0.0, exercise_intensity=0.0, sleep_hours=5.0, stress_index=0.90)
    extreme = Intervention(exercise_minutes=180.0, exercise_intensity=1.0, sleep_hours=3.5, stress_index=1.0)

    infl_high = BoundaryCondition(
        source_engine="bio.genomics_virtual_cell",
        target_scale=ScaleLevel.PHYSIOLOGY,
        name="cellular_metabolic_modifiers",
        values={"insulin_sensitivity_modifier": 0.8, "systemic_inflammation_index": 0.75},
    )

    res_calm = plugin.step(base_state, calm, [], 86400.0)
    res_stress = plugin.step(base_state, stressed, [infl_high], 86400.0)
    res_extreme = plugin.step(base_state, extreme, [infl_high], 86400.0)

    # Stress/inflammation raises BP & LF/HF and lowers HRV
    assert res_stress.state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg") > res_calm.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg"
    )
    assert res_stress.state.get_metric(ScaleLevel.PHYSIOLOGY, "lf_hf_ratio") > res_calm.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "lf_hf_ratio"
    )
    assert res_stress.state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms") < res_calm.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms"
    )

    # Strict Windkessel physiological ordering across ALL regimes
    for res in (res_calm, res_stress, res_extreme):
        sbp = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg")
        dbp = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg")
        map_v = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg")
        pp = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "pulse_pressure_mmhg")
        co = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "cardiac_output_l_min")
        rhr = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "resting_hr_bpm")
        assert sbp > map_v > dbp > 30.0
        assert pp == pytest.approx(sbp - dbp, abs=0.15)
        assert co >= 2.5
        assert 32.0 <= rhr <= 220.0

        # Emits hemodynamic_perfusion boundary toward PHYSIOLOGY
        perf_bcs = [bc for bc in res.emitted_boundaries if bc.name == "hemodynamic_perfusion"]
        assert len(perf_bcs) == 1
        assert perf_bcs[0].target_scale == ScaleLevel.PHYSIOLOGY
        assert perf_bcs[0].values["mean_arterial_pressure_mmhg"] == pytest.approx(map_v)

    # 24-pt telemetry check
    telem = plugin.last_step_telemetry
    assert len(telem["heart_rate_bpm_24h"]) == 24
    assert len(telem["systolic_bp_mmhg_24h"]) == 24
    assert len(telem["diastolic_bp_mmhg_24h"]) == 24
    assert all(d < s for d, s in zip(telem["diastolic_bp_mmhg_24h"], telem["systolic_bp_mmhg_24h"]))

    # High VO2max improves arterial compliance and exercise WSS
    plugin_fit = CardiovascularHemodynamicsPlugin()
    plugin_fit.assimilate(
        [
            NormalizedObservation(
                metric="vo2max_ml_kg_min",
                value=62.0,
                unit="mL/kg/min",
                modality="cpet",
                observed_at="2026-03-01T00:00:00+00:00",
                source="test",
                measurement_std=0.5,
            )
        ]
    )
    res_fit = plugin_fit.step(base_state, calm, [], 86400.0)
    assert res_fit.state.get_metric(ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg") > res_calm.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "arterial_compliance_ml_mmhg"
    )
    assert res_fit.state.get_metric(ScaleLevel.PHYSIOLOGY, "aortic_peak_wss_pa") > res_calm.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "aortic_peak_wss_pa"
    )


def test_f24_musculoskeletal_banister_hill_and_fem_microdamage_wolff() -> None:
    msk = MusculoskeletalBiomechanicsPlugin()
    fem = TissueFEMPlugin()
    s0 = _make_state()

    # 1. Banister semigroup invariance: 24 x 1h constant rate == 1 x 24h
    train_day = Intervention(
        exercise_minutes=60.0,
        exercise_intensity=0.7,
        resistance_load_bw=1.0,
        sleep_hours=7.5,
        protein_grams=110.0,
    )
    res_1day = msk.step(s0, train_day, [], 86400.0)
    s_hourly = s0.clone()
    train_hour = Intervention(
        exercise_minutes=60.0 / 24.0,
        exercise_intensity=0.7,
        resistance_load_bw=1.0,
        sleep_hours=7.5,
        protein_grams=110.0,
    )
    for _ in range(24):
        s_hourly = msk.step(s_hourly, train_hour, [], 3600.0).state

    assert s_hourly.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index") == pytest.approx(
        res_1day.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index"), abs=2e-3
    )
    assert s_hourly.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index") == pytest.approx(
        res_1day.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index"), abs=2e-3
    )

    # 2. Taper supercompensation: 10 heavy days then 4 rest days => fatigue drops faster than fitness & readiness rebounds
    st = s0.clone()
    heavy = Intervention(exercise_minutes=75.0, exercise_intensity=0.80, resistance_load_bw=1.35, sleep_hours=7.5, protein_grams=130.0)
    rest = Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0, sleep_hours=8.5, protein_grams=130.0)
    for _ in range(10):
        st = msk.step(st, heavy, [], 86400.0).state
    fit_peak = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index")
    fat_peak = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index")
    readiness_peak = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness")

    for _ in range(4):
        st = msk.step(st, rest, [], 86400.0).state
    fit_taper = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fitness_index")
    fat_taper = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "banister_fatigue_index")
    readiness_taper = st.get_metric(ScaleLevel.MUSCULOSKELETAL, "neuromuscular_readiness")

    assert (fat_taper / fat_peak) < (fit_taper / fit_peak)
    assert readiness_taper > readiness_peak

    # 3. Hill force-capacity responds to structural_remodeling_feedback & telemetry has all 7 muscle groups
    res_clean = msk.step(s0, heavy, [], 86400.0)
    dmg_bc = BoundaryCondition(
        source_engine="bio.tissue_fem",
        target_scale=ScaleLevel.MUSCULOSKELETAL,
        name="structural_remodeling_feedback",
        values={"lumbar_micro_damage_index": 0.65, "knee_cartilage_damage_index": 0.55, "structural_injury_risk_index": 0.78},
    )
    res_dmg = msk.step(s0, heavy, [dmg_bc], 86400.0)
    assert res_dmg.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "hill_force_capacity_ratio") < res_clean.state.get_metric(
        ScaleLevel.MUSCULOSKELETAL, "hill_force_capacity_ratio"
    )
    telem_msk = msk.last_step_telemetry
    assert set(telem_msk["muscle_group_fatigue"].keys()) == set(MUSCLE_GROUPS)
    assert set(telem_msk["muscle_group_activation"].keys()) == set(MUSCLE_GROUPS)
    assert len(telem_msk["muscle_activation_24h"]) == 24

    # 4. Tissue FEM Miner/Weibull micro-damage accumulation + repair + Wolff's law BMD remodeling
    st_osteo = s0.clone()
    st_disuse = s0.clone()
    osteo_int = Intervention(exercise_minutes=50.0, exercise_intensity=0.65, resistance_load_bw=1.25, sleep_hours=8.0, protein_grams=130.0)
    disuse_int = Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0, sleep_hours=7.5, protein_grams=90.0)

    last_fem_res = None
    for _ in range(28):
        r_m = msk.step(st_osteo, osteo_int, [], 86400.0)
        last_fem_res = fem.step(r_m.state, osteo_int, list(r_m.emitted_boundaries), 86400.0)
        st_osteo = last_fem_res.state

        r_d = msk.step(st_disuse, disuse_int, [], 86400.0)
        st_disuse = fem.step(r_d.state, disuse_int, list(r_d.emitted_boundaries), 86400.0).state

    assert st_osteo.get_metric(ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus") > 0.0
    assert st_disuse.get_metric(ScaleLevel.TISSUE_FEM, "bone_remodeling_stimulus") < 0.0
    assert st_osteo.get_metric(ScaleLevel.TISSUE_FEM, "bone_density_t_score") > st_disuse.get_metric(
        ScaleLevel.TISSUE_FEM, "bone_density_t_score"
    )
    assert last_fem_res is not None
    fb_bcs = [bc for bc in last_fem_res.emitted_boundaries if bc.name == "structural_remodeling_feedback"]
    assert len(fb_bcs) == 1 and fb_bcs[0].target_scale == ScaleLevel.MUSCULOSKELETAL

    # Overload micro-damage rises and then repairs with rest + sleep
    overload = Intervention(exercise_minutes=120.0, exercise_intensity=0.95, resistance_load_bw=2.2, sleep_hours=5.0)
    st_ov = s0.clone()
    for _ in range(5):
        rm = msk.step(st_ov, overload, [], 86400.0)
        st_ov = fem.step(rm.state, overload, list(rm.emitted_boundaries), 86400.0).state
    l_dmg_high = st_ov.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index")
    k_dmg_high = st_ov.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index")
    assert 0.0 < l_dmg_high <= 1.0
    assert 0.0 < k_dmg_high <= 1.0

    for _ in range(5):
        rm = msk.step(st_ov, rest, [], 86400.0)
        st_ov = fem.step(rm.state, rest, list(rm.emitted_boundaries), 86400.0).state
    assert st_ov.get_metric(ScaleLevel.TISSUE_FEM, "lumbar_micro_damage_index") < l_dmg_high
    assert st_ov.get_metric(ScaleLevel.TISSUE_FEM, "knee_cartilage_damage_index") < k_dmg_high


def test_f25_neural_borbely_sleep_and_kuramoto_synchrony() -> None:
    neural = NeuralBrainPlugin()
    assert neural.effective_fidelity_basis() == "abstract_surrogate"
    assert neural.calibration_status() == "Abstract / Surrogate"

    s0 = _make_state()
    good_sleep = Intervention(sleep_hours=8.5, stress_index=0.15)
    short_sleep = Intervention(sleep_hours=5.0, stress_index=0.75)
    shifted = Intervention(sleep_hours=7.5, stress_index=0.3, metadata={"circadian_shift_hours": 4.0})

    res_good = neural.step(s0, good_sleep, [], 86400.0)
    res_short = neural.step(s0, short_sleep, [], 86400.0)
    res_shift = neural.step(s0, shifted, [], 86400.0)

    assert res_short.state.get_metric(ScaleLevel.NEURAL, "sleep_pressure_process_s") > res_good.state.get_metric(
        ScaleLevel.NEURAL, "sleep_pressure_process_s"
    )
    assert res_short.state.get_metric(ScaleLevel.NEURAL, "cognitive_alertness_index") < res_good.state.get_metric(
        ScaleLevel.NEURAL, "cognitive_alertness_index"
    )
    assert res_shift.state.get_metric(ScaleLevel.NEURAL, "circadian_alignment_index") < res_good.state.get_metric(
        ScaleLevel.NEURAL, "circadian_alignment_index"
    )

    r_good = res_good.state.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r")
    r_short = res_short.state.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r")
    assert 0.0 <= r_short < r_good <= 1.0
    assert 0.5 <= res_good.state.get_metric(ScaleLevel.NEURAL, "ei_balance_ratio") <= 2.0

    telem = neural.last_step_telemetry
    assert len(telem["sleep_process_s_24h"]) == 24
    assert len(telem["circadian_process_c_24h"]) == 24
    assert set(telem["brain_network_activity"].keys()) == set(BRAIN_NETWORKS)

    # Upgrading with DTI upgrades to L3 calibrated_biophysical
    neural.assimilate(
        [
            NormalizedObservation(
                metric="connectome_efficiency_index",
                value=1.25,
                unit="ratio",
                modality="dti",
                observed_at="2026-03-01T00:00:00+00:00",
                source="test",
                measurement_std=0.03,
            )
        ]
    )
    assert neural.fidelity == FidelityLevel.L3
    assert neural.effective_fidelity_basis() == "calibrated_biophysical"
    res_dti = neural.step(s0, short_sleep, [], 86400.0)
    assert res_dti.state.get_metric(ScaleLevel.NEURAL, "brain_network_synchrony_r") > r_short


def test_f26_cellular_pathway_graph_and_pgx_prs_assimilation(caplog: pytest.LogCaptureFixture, capsys: pytest.CaptureFixture[str]) -> None:
    cell = GenomicsVirtualCellPlugin()
    assert cell.effective_fidelity_basis() == "abstract_surrogate"
    assert cell.calibration_status() == "Abstract / Surrogate"

    s0 = _make_state()
    anabolic = Intervention(exercise_minutes=30.0, exercise_intensity=0.4, resistance_load_bw=1.2, protein_grams=160.0, sleep_hours=8.0, stress_index=0.15)
    aerobic = Intervention(exercise_minutes=65.0, exercise_intensity=0.75, resistance_load_bw=0.1, protein_grams=95.0, carbohydrate_grams=160.0, sleep_hours=8.0, stress_index=0.15)
    stressed = Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0, protein_grams=60.0, sleep_hours=4.8, stress_index=0.88)

    res_ana = cell.step(s0, anabolic, [], 86400.0)
    res_aero = cell.step(s0, aerobic, [], 86400.0)
    res_str = cell.step(s0, stressed, [], 86400.0)

    # mTOR responds to protein + resistance -> higher MPS modifier
    assert res_ana.state.get_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity") > res_str.state.get_metric(
        ScaleLevel.CELLULAR, "pathway_mtor_activity"
    )
    assert res_ana.state.get_metric(ScaleLevel.CELLULAR, "mps_rate_modifier") > res_str.state.get_metric(
        ScaleLevel.CELLULAR, "mps_rate_modifier"
    )

    # Aerobic exercise activates AMPK, NRF2, ATP flux & suppresses NF-kB
    assert res_aero.state.get_metric(ScaleLevel.CELLULAR, "pathway_ampk_activity") > res_str.state.get_metric(
        ScaleLevel.CELLULAR, "pathway_ampk_activity"
    )
    assert res_aero.state.get_metric(ScaleLevel.CELLULAR, "pathway_nrf2_activity") > res_str.state.get_metric(
        ScaleLevel.CELLULAR, "pathway_nrf2_activity"
    )
    assert res_aero.state.get_metric(ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index") > res_str.state.get_metric(
        ScaleLevel.CELLULAR, "mitochondrial_atp_flux_index"
    )

    # Stress + short sleep elevates NF-kB & ROS -> reduces insulin_sensitivity_modifier
    assert res_str.state.get_metric(ScaleLevel.CELLULAR, "pathway_nfkb_activity") > res_aero.state.get_metric(
        ScaleLevel.CELLULAR, "pathway_nfkb_activity"
    )
    assert res_str.state.get_metric(ScaleLevel.CELLULAR, "cellular_ros_index") > res_aero.state.get_metric(
        ScaleLevel.CELLULAR, "cellular_ros_index"
    )
    assert res_str.state.get_metric(ScaleLevel.CELLULAR, "insulin_sensitivity_modifier") < res_aero.state.get_metric(
        ScaleLevel.CELLULAR, "insulin_sensitivity_modifier"
    )

    # Assimilate all 8 Pillar 1 PGx/PRS metrics cleanly with zero logging/printing
    pgx_prs_obs = [
        NormalizedObservation("pgx_cyp2c19_activity_score", 1.0, "score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("pgx_cyp2d6_activity_score", 1.5, "score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("pgx_slco1b1_activity_score", 1.2, "score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("pgx_caffeine_metabolism_prior", 0.85, "ratio", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("pgx_vkorc1_sensitivity_prior", 1.25, "ratio", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("prs_cardiometabolic_prior", 1.5, "z-score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("prs_musculoskeletal_prior", 1.2, "z-score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
        NormalizedObservation("prs_longevity_prior", 0.9, "z-score", "wgs", "2026-03-01T00:00:00+00:00", "vcf"),
    ]
    assimilated = cell.assimilate(pgx_prs_obs)
    assert len(assimilated["updated_parameters"]) == 8
    assert cell.fidelity == FidelityLevel.L2
    assert cell.effective_fidelity_basis() == "abstract_surrogate"
    captured = capsys.readouterr()
    assert caplog.text == "" and captured.out == "" and captured.err == ""

    # Multi-omics L4 upgrades to calibrated_biophysical
    cell.assimilate(
        [
            NormalizedObservation("oxidative_stress_sensitivity", 1.08, "ratio", "multiomics", "2026-03-02T00:00:00+00:00", "omics")
        ]
    )
    assert cell.fidelity == FidelityLevel.L4
    assert cell.effective_fidelity_basis() == "calibrated_biophysical"
    assert cell.calibration_status() == "Subject-Calibrated"


def test_f27_imaging_respiratory_renal_and_surrogate_uq_ood() -> None:
    # 1. ImagingAnatomyPlugin: slow remodeling + mesh manifest round-trip
    img = ImagingAnatomyPlugin()
    img.register_mesh("liver", "/tmp/deid_liver.stl", fmt="stl", volume_ml=1420.5)
    exported = img.export_state()
    img2 = ImagingAnatomyPlugin()
    img2.load_state(exported)
    assert img2.mesh_manifest["liver"]["volume_ml"] == pytest.approx(1420.5)

    st_a = _make_state()
    st_b = _make_state()
    train_lean = Intervention(exercise_minutes=60.0, exercise_intensity=0.70, resistance_load_bw=1.1, protein_grams=150.0, carbohydrate_grams=190.0)
    sed_surplus = Intervention(exercise_minutes=0.0, exercise_intensity=0.0, resistance_load_bw=0.0, protein_grams=90.0, carbohydrate_grams=420.0)
    for _ in range(28):
        st_a = img.step(st_a, train_lean, [], 86400.0).state
        st_b = img.step(st_b, sed_surplus, [], 86400.0).state
    assert st_a.get_metric(ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg") > st_b.get_metric(
        ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg"
    )
    assert st_a.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct") < st_b.get_metric(
        ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct"
    )

    # 2. RespiratoryRenalPlugin: MAP autoregulation plateau (80-160 mmHg) vs hypotension/hypertension
    rr = RespiratoryRenalPlugin()
    base = _make_state()
    nom_int = Intervention(exercise_minutes=20.0, exercise_intensity=0.4)

    def _perf(map_val: float) -> BoundaryCondition:
        return BoundaryCondition(
            source_engine="bio.cardiovascular",
            target_scale=ScaleLevel.PHYSIOLOGY,
            name="hemodynamic_perfusion",
            values={"systolic_bp_mmhg": map_val + 25.0, "diastolic_bp_mmhg": map_val - 15.0, "mean_arterial_pressure_mmhg": map_val, "cardiac_output_l_min": 5.0},
        )

    egfr_90 = rr.step(base, nom_int, [_perf(90.0)], 86400.0).state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2")
    egfr_120 = rr.step(base, nom_int, [_perf(120.0)], 86400.0).state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2")
    egfr_60 = rr.step(base, nom_int, [_perf(60.0)], 86400.0).state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2")
    egfr_185 = rr.step(base, nom_int, [_perf(185.0)], 86400.0).state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2")

    assert abs(egfr_90 - egfr_120) < 2.5  # Stable autoregulation plateau
    assert egfr_60 < egfr_90 - 25.0      # Hypotensive drop
    assert egfr_185 < egfr_120 - 10.0    # Severe hypertensive drop

    # 3. AIWorldModelSurrogatePlugin: analytical propagated UQ & OOD flag
    surr = AIWorldModelSurrogatePlugin()
    s_wide = _make_state()
    s_wide.set_metric(ScaleLevel.PHYSIOLOGY, "recovery_score", 70.0)
    s_wide.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 90.0, UncertaintyBounds.from_mean_std(90.0, 12.0, 3.0))
    s_wide.set_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 65.0, UncertaintyBounds.from_mean_std(65.0, 14.0, 4.0))

    s_narrow = _make_state()
    s_narrow.set_metric(ScaleLevel.PHYSIOLOGY, "recovery_score", 70.0)
    s_narrow.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 90.0, UncertaintyBounds.from_mean_std(90.0, 2.0, 3.0))
    s_narrow.set_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 65.0, UncertaintyBounds.from_mean_std(65.0, 2.5, 4.0))

    r_wide = surr.step(s_wide, Intervention(), [], 86400.0)
    r_narrow = surr.step(s_narrow, Intervention(), [], 86400.0)
    ub_wide = r_wide.state.uncertainty["physiology.whole_body_resilience_score"]
    ub_narrow = r_narrow.state.uncertainty["physiology.whole_body_resilience_score"]
    assert (ub_wide.ci90_high - ub_wide.ci90_low) > (ub_narrow.ci90_high - ub_narrow.ci90_low)
    assert r_narrow.state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 0.0

    ood_int = Intervention(exercise_minutes=400.0, exercise_intensity=1.4, resistance_load_bw=5.0, sleep_hours=1.5)
    r_ood = surr.step(s_narrow, ood_int, [], 86400.0)
    assert r_ood.state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 1.0
    assert r_ood.state.uncertainty["physiology.whole_body_resilience_score"].epistemic_std > ub_narrow.epistemic_std


# ---------------------------------------------------------------------------
# Group 3 — True 4-Tier Multi-Rate MultiscaleOrchestrator (F2.8)
# ---------------------------------------------------------------------------


def test_f28_multirate_orchestrator_intraday_telemetry_feedback_and_schema() -> None:
    registry = BioPluginRegistry.with_builtin_pack()
    orchestrator = registry.build_orchestrator()
    s0 = _make_state()

    train_rec = Intervention(
        exercise_minutes=50.0,
        exercise_intensity=0.68,
        resistance_load_bw=1.0,
        sleep_hours=8.0,
        carbohydrate_grams=195.0,
        protein_grams=135.0,
        stress_index=0.20,
    )
    sed_short = Intervention(
        exercise_minutes=5.0,
        exercise_intensity=0.10,
        resistance_load_bw=0.0,
        sleep_hours=5.2,
        carbohydrate_grams=320.0,
        protein_grams=75.0,
        stress_index=0.78,
    )

    cfg = MultiRateConfig(episode_substeps=6, remodeling_interval_days=7, enable_cross_step_feedback=True)
    rec = orchestrator.step_multirate(s0, train_rec, config=cfg, step_index=1)
    assert isinstance(rec, DetailedStepRecord)
    assert isinstance(rec.intraday_telemetry, IntraDayTelemetry)

    # Exact 10 fields of IntraDayTelemetry, each 24 finite floats
    tel_dict = rec.intraday_telemetry.to_dict()
    expected_tel_keys = {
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
    }
    assert set(tel_dict.keys()) == expected_tel_keys
    for k, arr in tel_dict.items():
        assert len(arr) == 24, f"{k} expected 24 points, got {len(arr)}"
        assert all(math.isfinite(v) for v in arr), f"{k} contains non-finite values"

    assert rec.plugin_telemetry["orchestrator_multirate"]["episode_substeps_run"] == 6
    assert any(bc.name == "structural_remodeling_feedback" for bc in rec.feedback_boundaries)

    # Verify ALL canonical Pillar 2 metrics are present and finite & WorldState validates against schema
    canonical_metrics = {
        "physiology": (
            "cgm_mean_glucose_mg_dl",
            "glucose_tir_70_180_pct",
            "glucose_cv_pct",
            "glucose_nadir_mg_dl",
            "homa_ir_proxy",
            "insulin_sensitivity_si",
            "diastolic_bp_mmhg",
            "mean_arterial_pressure_mmhg",
            "pulse_pressure_mmhg",
            "arterial_compliance_ml_mmhg",
            "cardiac_output_l_min",
            "lf_hf_ratio",
            "ood_warning_flag",
        ),
        "musculoskeletal": (
            "banister_fitness_index",
            "banister_fatigue_index",
            "neuromuscular_readiness",
            "hill_force_capacity_ratio",
        ),
        "tissue_fem": (
            "lumbar_micro_damage_index",
            "knee_cartilage_damage_index",
            "bone_remodeling_stimulus",
        ),
        "neural": (
            "sleep_pressure_process_s",
            "circadian_alignment_index",
            "cognitive_alertness_index",
            "brain_network_synchrony_r",
            "ei_balance_ratio",
        ),
        "cellular": (
            "pathway_mtor_activity",
            "pathway_ampk_activity",
            "pathway_nfkb_activity",
            "pathway_nrf2_activity",
            "mitochondrial_atp_flux_index",
            "cellular_ros_index",
        ),
    }
    for scale_name, metric_names in canonical_metrics.items():
        for m in metric_names:
            assert m in rec.state.scales[scale_name], f"Missing {scale_name}.{m}"
            assert math.isfinite(rec.state.scales[scale_name][m])

    assert validate_against_schema(rec.state.to_dict(), "world_state") == []

    # 14-day multi-rate run cleanly separates good vs poor protocols
    traj_good = orchestrator.run_multirate_trajectory(s0, [train_rec] * 14, config=cfg)
    traj_poor = orchestrator.run_multirate_trajectory(s0, [sed_short] * 14, config=cfg)
    assert len(traj_good) == 14
    assert traj_good[13].plugin_telemetry["orchestrator_multirate"]["remodeling_cadence_tick"] is True

    g_end = traj_good[-1].state
    p_end = traj_poor[-1].state
    assert g_end.get_metric(ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score") > p_end.get_metric(
        ScaleLevel.PHYSIOLOGY, "whole_body_resilience_score"
    )
    assert g_end.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms") > p_end.get_metric(
        ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms"
    )
    assert g_end.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl") < p_end.get_metric(
        ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl"
    )
    assert g_end.get_metric(ScaleLevel.PHYSIOLOGY, "biological_aging_pace") < p_end.get_metric(
        ScaleLevel.PHYSIOLOGY, "biological_aging_pace"
    )

    # Scenario isolation: compare_scenarios() must not leak state between counterfactual branches
    solo = orchestrator.run_trajectory(s0, [sed_short] * 5)
    paired = orchestrator.compare_scenarios(s0, {"good": [train_rec] * 5, "poor": [sed_short] * 5})
    assert paired["poor"][-1].state.scales == solo[-1].state.scales

    # Backward compatibility with legacy 2-engine orchestrator
    legacy_orch = MultiscaleOrchestrator([MusculoskeletalEngine(), PhysiologyEngine()])
    legacy_rec = legacy_orch.step_multirate(s0, train_rec, config=cfg)
    assert len(legacy_rec.intraday_telemetry.glucose_mg_dl) == 24
    assert all(math.isfinite(v) for v in legacy_rec.intraday_telemetry.heart_rate_bpm)


# ---------------------------------------------------------------------------
# Group 4 — Kalman/Bayesian Assimilation, ALARA Info-Gain, Drift & Escalation (F2.9)
# ---------------------------------------------------------------------------


def test_f29_kalman_joseph_psd_epistemic_drift_and_cross_correlation() -> None:
    kf = KalmanBayesianAssimilator()
    before_pred = kf.uncertainty_breakdown("fasting_glucose_mg_dl")
    kf.predict(dt_days=14.0)
    after_pred = kf.uncertainty_breakdown("fasting_glucose_mg_dl")

    # Predict increases epistemic_std while keeping aleatoric_std constant
    assert after_pred.epistemic_std > before_pred.epistemic_std
    assert after_pred.aleatoric_std == pytest.approx(before_pred.aleatoric_std)
    assert after_pred.total_std == pytest.approx(math.hypot(after_pred.epistemic_std, after_pred.aleatoric_std))

    # Correlated update pulls HbA1c up and insulin_sensitivity_index down
    hba1c_before = kf.uncertainty_breakdown("hba1c_pct").mean
    si_before = kf.uncertainty_breakdown("insulin_sensitivity_index").mean
    res = kf.update("fasting_glucose_mg_dl", 108.0, obs_std=2.5, observed_at="2026-03-15T07:00:00+00:00")
    assert res.posterior_epistemic_std < res.prior_epistemic_std
    assert res.trace_after < res.trace_before
    assert kf.uncertainty_breakdown("hba1c_pct").mean > hba1c_before
    assert kf.uncertainty_breakdown("insulin_sensitivity_index").mean < si_before

    # Credible interval ordering invariant
    ub = kf.uncertainty_breakdown("fasting_glucose_mg_dl")
    assert ub.ci95[0] <= ub.ci90[0] <= ub.ci50[0] <= ub.mean <= ub.ci50[1] <= ub.ci90[1] <= ub.ci95[1]

    # Joseph-form PSD & symmetry stability under 50 tight sequential updates
    for step_i in range(50):
        metric = kf.metrics[step_i % len(kf.metrics)]
        val = kf.uncertainty_breakdown(metric).mean + (0.5 if step_i % 2 == 0 else -0.5)
        kf.update(metric, val, obs_std=0.01)
    cov = kf.covariance
    assert is_psd(cov) is True
    for i in range(len(cov)):
        for j in range(len(cov)):
            assert cov[i][j] == pytest.approx(cov[j][i], abs=1e-12)

    # Validation errors on bad inputs
    with pytest.raises(ValueError):
        kf.predict(-1.0)
    with pytest.raises(ValueError):
        kf.predict(float("nan"))
    with pytest.raises(ValueError):
        kf.predict(True)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        kf.update("fasting_glucose_mg_dl", float("inf"), obs_std=2.0)
    with pytest.raises(ValueError):
        kf.update("fasting_glucose_mg_dl", 95.0, obs_std=0.0)


def test_f29_kalman_alara_recommendations_and_cholesky_sampling() -> None:
    kf = KalmanBayesianAssimilator()
    cov_before = kf.covariance
    recs = kf.recommend_next_measurements(top_k=9)
    assert len(recs) == 9
    assert any(r.modality == "bp_cuff" for r in recs)

    # Non-mutating check
    assert kf.covariance == cov_before

    # Strictly ALARA-compliant: zero ionizing modalities ever recommended & 18/18 metric coverage
    covered_metrics: set[str] = set()
    for rec in recs:
        assert rec.alara_compliant is True
        assert rec.modality.lower() not in FORBIDDEN_IONIZING_MODALITIES
        assert rec.expected_trace_reduction > 0.0
        assert rec.normalized_variance_reduction > 0.0
        assert rec.information_gain_nats > 0.0
        covered_metrics.update(rec.target_metrics)
    assert covered_metrics == set(kf.metrics)

    # Assimilating blood lab observations strictly reduces blood_lab expected gain on next call
    blood_before = next(r for r in recs if r.modality == "blood_lab")
    for metric, val, std in (
        ("fasting_glucose_mg_dl", 91.0, 2.0),
        ("hba1c_pct", 5.2, 0.1),
        ("ldl_mg_dl", 88.0, 4.0),
        ("egfr_ml_min_173m2", 105.0, 3.0),
        ("hs_crp_mg_l", 0.5, 0.2),
    ):
        kf.update(metric, val, obs_std=std)
    recs_after = kf.recommend_next_measurements(top_k=9)
    blood_after = next(r for r in recs_after if r.modality == "blood_lab")
    assert blood_after.normalized_variance_reduction < blood_before.normalized_variance_reduction

    # Cholesky posterior sampling: deterministic, bounded, correlated
    kf_fresh = KalmanBayesianAssimilator()
    draws1 = kf_fresh.sample_posterior_params(random.Random(42), n_draws=250)
    draws2 = kf_fresh.sample_posterior_params(random.Random(42), n_draws=250)
    assert draws1 == draws2
    assert len(draws1) == 250

    for draw in draws1:
        for m, v in draw.items():
            spec = kf_fresh.spec_for(m)
            assert spec.min_val <= v <= spec.max_val

    corr_glu_hba1c = _pearson([d["fasting_glucose_mg_dl"] for d in draws1], [d["hba1c_pct"] for d in draws1])
    corr_rhr_hrv = _pearson([d["resting_hr_bpm"] for d in draws1], [d["hrv_rmssd_ms"] for d in draws1])
    assert corr_glu_hba1c > 0.30
    assert corr_rhr_hrv < -0.25

    # Export/load round-trip
    saved = kf.export_state()
    kf_loaded = KalmanBayesianAssimilator()
    kf_loaded.load_state(saved)
    assert kf_loaded.update_count == kf.update_count
    assert kf_loaded.mean == pytest.approx(kf.mean, abs=1e-6)
    assert is_psd(kf_loaded.covariance)


def test_f29_drift_detector_recalibration_required_and_non_false_trigger() -> None:
    detector = DriftDetector(window_days=14, consecutive_threshold=3)
    base = datetime(2026, 3, 1, 8, 0, tzinfo=timezone.utc)

    def _rec(day: int, actual: float, predicted: float = 92.0, half95: float = 10.0) -> dict[str, object]:
        return {
            "observed_at": (base + timedelta(days=day)).isoformat(),
            "metric": "physiology.fasting_glucose_mg_dl",
            "predicted": predicted,
            "actual": actual,
            "ci95_low": predicted - half95,
            "ci95_high": predicted + half95,
        }

    # 1 escape -> no alert
    assert detector.evaluate([_rec(0, 120.0)]) == []
    # 2 consecutive escapes -> no alert
    assert detector.evaluate([_rec(0, 120.0), _rec(2, 122.0)]) == []
    # 2 escapes + 1 in-CI + 2 escapes -> streak resets, no alert
    assert detector.evaluate([_rec(0, 120.0), _rec(1, 122.0), _rec(2, 95.0), _rec(3, 125.0), _rec(4, 126.0)]) == []
    # 3 escapes + 1 in-CI -> recovered, no alert
    assert detector.evaluate([_rec(0, 120.0), _rec(1, 122.0), _rec(2, 125.0), _rec(3, 93.0)]) == []
    # 2 escapes on Days 0-1 + 1 escape on Day 30 (gap 29d > 14d) -> no alert
    assert detector.evaluate([_rec(0, 120.0), _rec(1, 122.0), _rec(30, 125.0)]) == []

    # 3 consecutive escapes within 14d (Days 0, 3, 7) -> triggers RECALIBRATION_REQUIRED
    alerts = detector.evaluate([_rec(0, 118.0), _rec(3, 122.0), _rec(7, 126.0)])
    assert len(alerts) == 1
    alert = alerts[0]
    assert alert.flag == "RECALIBRATION_REQUIRED"
    assert alert.metric == "physiology.fasting_glucose_mg_dl"
    assert alert.consecutive_exceedances == 3
    assert alert.window_days == 14
    assert alert.recalibration_checklist == RECALIBRATION_CHECKLIST
    assert len(alert.recalibration_checklist) == 4
    assert alert.disclaimer == NON_DIAGNOSTIC_DISCLAIMER

    # 10 in-CI days followed by 3 consecutive escapes -> triggers
    seq = [_rec(d, 93.0) for d in range(10)] + [_rec(10, 118.0), _rec(11, 121.0), _rec(12, 124.0)]
    alerts2 = detector.evaluate(seq)
    assert len(alerts2) == 1 and alerts2[0].flag == "RECALIBRATION_REQUIRED"


def test_f29_clinical_outlier_escalation_all_thresholds() -> None:
    # Normal and exact boundary values must NOT false-trigger
    safe_obs = [
        NormalizedObservation("fasting_glucose_mg_dl", 70.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("fasting_glucose_mg_dl", 250.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("systolic_bp_mmhg", 179.9, "mmHg", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("diastolic_bp_mmhg", 119.9, "mmHg", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("spo2_pct", 90.0, "%", "wearable", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("egfr_ml_min_173m2", 45.0, "mL/min/1.73m2", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("hs_crp_mg_l", 10.0, "mg/L", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
    ]
    assert check_clinical_outliers(safe_obs) == []

    danger_obs = [
        NormalizedObservation("fasting_glucose_mg_dl", 62.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("fasting_glucose_mg_dl", 285.0, "mg/dL", "blood_lab", "2026-03-01T09:00:00+00:00", "t"),
        NormalizedObservation("postprandial_peak_glucose_mg_dl", 270.0, "mg/dL", "cgm", "2026-03-01T10:00:00+00:00", "t"),
        NormalizedObservation("systolic_bp_mmhg", 184.0, "mmHg", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("diastolic_bp_mmhg", 122.0, "mmHg", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("spo2_pct", 87.5, "%", "wearable", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("egfr_ml_min_173m2", 38.0, "mL/min/1.73m2", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("hs_crp_mg_l", 14.2, "mg/L", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
    ]
    escalations = check_clinical_outliers(danger_obs)
    assert len(escalations) == 8
    for esc in escalations:
        assert esc["flag"] == "CLINICAL_ESCALATION_ADVISORY"
        assert esc["action"] == SNUH_CLINICIAN_REFERRAL
        assert esc["non_diagnostic_disclaimer"] == NON_DIAGNOSTIC_DISCLAIMER


def test_f29_twin_updater_end_to_end_persistence_drift_and_continuity(tmp_path: Path) -> None:
    store_dir = tmp_path / "twin_m2"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-M2E2E001")
    updater = TwinUpdater(store)

    # 1. Normal baseline ingest
    rep0 = updater.ingest_dict(
        {
            "observed_at": "2026-03-01T07:30:00+00:00",
            "modality": "blood_lab",
            "metrics": {
                "fasting_glucose_mg_dl": 91.0,
                "systolic_bp_mmhg": 115.0,
                "diastolic_bp_mmhg": 73.0,
                "egfr_ml_min_173m2": 104.0,
                "hs_crp_mg_l": 0.6,
            },
        },
        source_name="baseline_lab",
    )
    assert rep0.observations_ingested == 5
    assert rep0.drift_alerts == ()
    assert rep0.clinical_escalations == ()
    assert store.validate() == []
    assert "kalman_state" in store.data
    assert len(store.data["next_measurement_recommendations"]) == 5
    assert all(
        r["modality"] not in FORBIDDEN_IONIZING_MODALITIES
        for r in store.data["next_measurement_recommendations"]
    )

    # 2. Reload TwinStore + fresh TwinUpdater -> Kalman posterior restored seamlessly
    saved_mean = updater.assimilator.mean
    saved_count = updater.assimilator.update_count
    assert saved_count == 5
    store_reloaded = TwinStore(store_dir)
    updater_reloaded = TwinUpdater(store_reloaded)
    assert updater_reloaded.assimilator.update_count == saved_count
    assert updater_reloaded.assimilator.mean == pytest.approx(saved_mean, abs=1e-5)

    # 3. Ingest 3 consecutive out-of-CI glucose observations across 6 days -> triggers RECALIBRATION_REQUIRED
    for idx, (day, glucose_val) in enumerate(((2, 165.0), (4, 172.0), (6, 178.0)), start=1):
        rep = updater_reloaded.ingest_dict(
            {
                "observed_at": f"2026-03-0{day}T07:30:00+00:00",
                "modality": "blood_lab",
                "metrics": {"fasting_glucose_mg_dl": glucose_val},
            },
            source_name=f"drift_lab_{idx}",
        )
        assert rep.observations_ingested == 1
    assert len(rep.drift_alerts) >= 1
    glu_alert = next(a for a in rep.drift_alerts if "fasting_glucose_mg_dl" in a["metric"])
    assert glu_alert["flag"] == "RECALIBRATION_REQUIRED"
    assert glu_alert["consecutive_exceedances"] >= 3
    assert len(glu_alert["recalibration_checklist"]) == 4
    assert store_reloaded.data["drift_alerts"]

    # Verify SQLite vvuq_residuals recorded epistemic/aleatoric std and CI90/CI95 bounds
    residuals = store_reloaded.query_vvuq_residuals(metric="physiology.fasting_glucose_mg_dl")
    assert len(residuals) >= 3
    for r in residuals:
        assert r["ci90_low"] is not None and r["ci90_high"] is not None
        assert r["ci95_low"] is not None and r["ci95_high"] is not None
        assert r["epistemic_std"] is not None and r["aleatoric_std"] is not None

    # 4. Ingest acute clinical danger outliers -> CLINICAL_ESCALATION_ADVISORY persisted & store still valid
    rep_acute = updater_reloaded.ingest_dict(
        {
            "observed_at": "2026-03-08T08:00:00+00:00",
            "modality": "blood_lab",
            "metrics": {"systolic_bp_mmhg": 192.0, "fasting_glucose_mg_dl": 58.0},
        },
        source_name="acute_outlier_lab",
    )
    assert rep_acute.observations_ingested == 2
    assert len(rep_acute.clinical_escalations) == 2
    assert all(e["flag"] == "CLINICAL_ESCALATION_ADVISORY" for e in rep_acute.clinical_escalations)
    assert len(store_reloaded.data["clinical_escalations"]) == 2
    assert store_reloaded.validate() == []


# ---------------------------------------------------------------------------
# Group 5 — Iteration 2 Adversarial & Code-Review Regression Suite (Fixes #1–#14)
# ---------------------------------------------------------------------------


def test_iter2_numerics_and_uncertainty_bounds_regressions() -> None:
    # Fix #1: mat_inv / mat_inv_gauss_jordan / mat_inv_spd reject non-finite matrix entries
    for bad_mat in (
        [[1.0, float("nan")], [0.0, 1.0]],
        [[1.0, float("inf")], [0.0, 1.0]],
        [[1.0, float("-inf")], [0.0, 1.0]],
    ):
        with pytest.raises(ValueError, match="non-finite"):
            mat_inv(bad_mat)
        with pytest.raises(ValueError, match="non-finite"):
            mat_inv_gauss_jordan(bad_mat)
        with pytest.raises(ValueError, match="non-finite"):
            mat_inv_spd(bad_mat)

    # Fix #2: ensure_finite fallback guard, clamp infinite-bound midpoint guard, rk4 finiteness & bounds
    assert ensure_finite(float("nan"), fallback=float("nan")) == 0.0
    assert ensure_finite(float("inf"), fallback=float("-inf")) == 0.0
    assert ensure_finite(float("nan"), fallback=True) == 0.0  # type: ignore[arg-type]
    assert clamp(float("nan"), float("-inf"), float("inf")) == 0.0
    assert clamp(float("nan"), 5.0, float("inf")) == 5.0
    assert clamp(float("nan"), float("-inf"), 10.0) == 10.0
    assert clamp(float("nan"), 2.0, 6.0) == 4.0

    with pytest.raises(ValueError):
        rk4_step(lambda _t, y: [-y[0]], 0.0, [float("nan")], 0.1)
    with pytest.raises(ValueError):
        rk4_step(lambda _t, y: [-y[0]], 0.0, [1.0], float("inf"))
    with pytest.raises(ValueError):
        rk4_integrate(lambda _t, y: [-y[0]], 0.0, [float("nan")], dt=0.1, n_steps=5, bounds=[(0.0, 10.0)])
    with pytest.raises(ValueError):
        rk4_integrate(lambda _t, y: [-y[0]], float("nan"), [1.0], dt=0.1, n_steps=5)
    with pytest.raises(ValueError):
        rk4_integrate(lambda _t, y: [-y[0]], 0.0, [1.0], dt=float("nan"), n_steps=5)

    # Even if RHS emits NaN, rk4_integrate stays finite and strictly within bounds
    _, ys_nan_rhs = rk4_integrate(lambda _t, _y: [float("nan")], 0.0, [3.0], dt=0.1, n_steps=3, bounds=[(0.0, 10.0)])
    assert all(0.0 <= row[0] <= 10.0 and math.isfinite(row[0]) for row in ys_nan_rhs)

    # Fix #3: UncertaintyBounds rejects NaN/Inf and inverted CI95/CI90/CI50 nesting
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=float("nan"), ci90_high=10.0)
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=1.0, ci90_high=float("inf"))
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=10.0, ci90_high=20.0, ci95_low=float("-inf"), ci95_high=25.0)
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=10.0, ci90_high=20.0, epistemic_std=float("nan"))
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=10.0, ci90_high=20.0, ci50_low=5.0, ci50_high=25.0, ci95_low=12.0, ci95_high=18.0)
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=10.0, ci90_high=20.0, ci95_low=11.0, ci95_high=22.0)
    with pytest.raises(ValueError):
        UncertaintyBounds(ci90_low=10.0, ci90_high=20.0, ci50_low=12.0, ci50_high=21.0)

    valid_ub = UncertaintyBounds(
        ci90_low=10.0, ci90_high=20.0, ci50_low=12.0, ci50_high=18.0, ci95_low=8.0, ci95_high=22.0
    )
    assert valid_ub.ci95_low <= valid_ub.ci90_low <= valid_ub.ci50_low <= valid_ub.ci50_high <= valid_ub.ci90_high <= valid_ub.ci95_high


def test_iter2_plugin_fidelity_honesty_and_load_state_roundtrip(monkeypatch: pytest.MonkeyPatch) -> None:
    # Fix #4: Installed optional packages (detect_native_backends returning True) MUST NOT break honesty contract
    cell = GenomicsVirtualCellPlugin()
    neural = NeuralBrainPlugin()
    surr = AIWorldModelSurrogatePlugin()

    monkeypatch.setattr(cell, "detect_native_backends", lambda: {"py:torch": True, "py:anndata": True})
    monkeypatch.setattr(neural, "detect_native_backends", lambda: {"py:mne": True, "py:tvb": True})
    monkeypatch.setattr(surr, "detect_native_backends", lambda: {"py:torch": True, "py:jax": True})

    # Genomics at L0-L3 remains abstract_surrogate / Abstract / Surrogate
    assert cell.effective_fidelity_basis() == "abstract_surrogate"
    assert cell.calibration_status() == "Abstract / Surrogate"
    cell.assimilate([NormalizedObservation("hs_crp_mg_l", 1.1, "mg/L", "blood_lab", "2026-03-01T00:00:00+00:00", "t")])
    assert cell.fidelity == FidelityLevel.L1
    assert cell.effective_fidelity_basis() == "abstract_surrogate"
    assert cell.calibration_status() == "Abstract / Surrogate"
    cell.assimilate([NormalizedObservation("epigenetic_age_accel_yr", -1.0, "yr", "epigenetics", "2026-03-01T00:00:00+00:00", "t")])
    assert cell.fidelity == FidelityLevel.L3
    assert cell.effective_fidelity_basis() == "abstract_surrogate"
    assert cell.calibration_status() == "Abstract / Surrogate"
    # Only L4 multi-omics upgrades to calibrated_biophysical (still NOT fake native_solver)
    cell.assimilate([NormalizedObservation("oxidative_stress_sensitivity", 1.0, "ratio", "multiomics", "2026-03-01T00:00:00+00:00", "t")])
    assert cell.fidelity == FidelityLevel.L4
    assert cell.effective_fidelity_basis() == "calibrated_biophysical"
    assert cell.calibration_status() == "Subject-Calibrated"

    # Neural at L0-L2 remains abstract_surrogate / Abstract / Surrogate even with py:mne True
    assert neural.effective_fidelity_basis() == "abstract_surrogate"
    assert neural.calibration_status() == "Abstract / Surrogate"
    neural.assimilate([NormalizedObservation("sleep_efficiency", 0.9, "ratio", "wearable", "2026-03-01T00:00:00+00:00", "t")])
    assert neural.fidelity == FidelityLevel.L1
    assert neural.effective_fidelity_basis() == "abstract_surrogate"
    assert neural.calibration_status() == "Abstract / Surrogate"
    neural.assimilate([NormalizedObservation("connectome_efficiency_index", 1.1, "ratio", "dti", "2026-03-01T00:00:00+00:00", "t")])
    assert neural.fidelity == FidelityLevel.L3
    assert neural.effective_fidelity_basis() == "calibrated_biophysical"
    assert neural.calibration_status() == "Subject-Calibrated"

    # Surrogate stays abstract_surrogate / Abstract / Surrogate at L0-L5 unless _native_solver_active is True
    surr.assimilate([NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-01T00:00:00+00:00", "t")])
    for lvl in (FidelityLevel.L0, FidelityLevel.L1, FidelityLevel.L3, FidelityLevel.L4, FidelityLevel.L5):
        surr.fidelity = lvl
        assert surr.effective_fidelity_basis() == "abstract_surrogate"
        assert surr.calibration_status() == "Abstract / Surrogate"

    # Fix #5: BioPlugin.load_state() replaces _evidence_modalities cleanly across ALL 9 built-in plugins
    registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
    all_plugins = registry.ordered_plugins()
    assert len(all_plugins) == 9

    dirty_obs = [
        NormalizedObservation("hs_crp_mg_l", 1.2, "mg/L", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("body_mass_kg", 75.0, "kg", "dexa", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("bone_density_t_score", 0.4, "T-score", "dexa", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("sleep_efficiency", 0.91, "ratio", "wearable", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("resting_hr_bpm", 55.0, "bpm", "wearable", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
        NormalizedObservation("egfr_ml_min_173m2", 105.0, "mL/min/1.73m2", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
    ]
    for plugin in all_plugins:
        clean_export = plugin.export_state()
        plugin.assimilate(dirty_obs)
        if isinstance(plugin, ImagingAnatomyPlugin):
            plugin.register_mesh("liver", "/tmp/dirty_liver.stl", volume_ml=1500.0)
        assert plugin.export_state() != clean_export
        plugin.load_state(clean_export)
        assert plugin.export_state() == clean_export, f"{plugin.name} failed dirty->clean load_state round-trip"
        assert plugin.fidelity == FidelityLevel.L0
        assert plugin.calibration_status() == "Abstract / Surrogate"


def test_iter2_multirate_tier2_telemetry_feedback_metabolic_and_ood_regressions() -> None:
    orch = BioPluginRegistry.with_builtin_pack(discover_external=False).build_orchestrator()
    s0 = _make_state()

    # Fix #6: Tier 2 episode_substeps=6 preserves full muscle activation, 24h peak, and regional fatigue ranking
    workout = Intervention(exercise_minutes=60.0, exercise_intensity=0.75, resistance_load_bw=1.1)
    r_sub1 = orch.step_multirate(s0, workout, config=MultiRateConfig(episode_substeps=1), step_index=1)
    r_sub6 = orch.step_multirate(s0, workout, config=MultiRateConfig(episode_substeps=6), step_index=1)

    t1 = r_sub1.plugin_telemetry["bio.musculoskeletal"]
    t6 = r_sub6.plugin_telemetry["bio.musculoskeletal"]
    assert t6["muscle_group_activation"]["quadriceps"] == pytest.approx(t1["muscle_group_activation"]["quadriceps"], abs=0.05)
    assert max(r_sub6.intraday_telemetry.muscle_activation) == pytest.approx(
        max(r_sub1.intraday_telemetry.muscle_activation), abs=0.05
    )
    assert t6["muscle_group_fatigue"]["quadriceps"] > t6["muscle_group_fatigue"]["pectorals"]

    # Lower-body resistance ranking: quadriceps > erector_spinae > pectorals
    lower_body = Intervention(exercise_minutes=60.0, exercise_intensity=0.35, resistance_load_bw=1.0)
    r_lb = orch.step_multirate(s0, lower_body, config=MultiRateConfig(episode_substeps=6), step_index=1)
    lb_fat = r_lb.plugin_telemetry["bio.musculoskeletal"]["muscle_group_fatigue"]
    assert lb_fat["quadriceps"] > lb_fat["erector_spinae"] > lb_fat["pectorals"]

    # Fix #7: Forward neural_motor_drive MUST NOT be classified into feedback_boundaries or duplicated on Day 2
    assert all(bc.name != "neural_motor_drive" for bc in r_sub6.feedback_boundaries)
    assert any(bc.name == "structural_remodeling_feedback" for bc in r_sub6.feedback_boundaries)
    r_day2 = orch.step_multirate(
        r_sub6.state,
        Intervention(sleep_hours=3.0, stress_index=0.95),
        config=MultiRateConfig(episode_substeps=6),
        step_index=2,
        incoming_feedback=r_sub6.feedback_boundaries,
    )
    motor_bcs_day2 = [bc for bc in r_day2.boundaries_exchanged if bc.name == "neural_motor_drive"]
    assert len(motor_bcs_day2) == 1
    assert motor_bcs_day2[0].values["neural_drive_efficiency"] == pytest.approx(
        r_day2.state.get_metric(ScaleLevel.NEURAL, "neural_drive_efficiency"), abs=1e-3
    )

    # Fix #8a: MetabolicHepaticPlugin clamps fasting_glucose before HOMA-IR and CI bounds
    meta = MetabolicHepaticPlugin()
    st_extreme = _make_state()
    st_extreme.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 800.0)
    out_ext = meta.step(st_extreme, Intervention(carbohydrate_grams=200.0), [], 86400.0).state
    fg = out_ext.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl")
    fg_ub = out_ext.uncertainty["physiology.fasting_glucose_mg_dl"]
    assert 40.0 <= fg <= 450.0
    assert fg_ub.ci95_low <= fg_ub.ci90_low <= fg <= fg_ub.ci90_high <= fg_ub.ci95_high

    # Fix #8b: exercise_hour metadata shifts Bergman GLUT4 timing in sync with other 24-pt waveforms
    meta.step(s0, Intervention(exercise_minutes=60.0, exercise_intensity=0.8, metadata={"exercise_hour": 8.0}), [], 86400.0)
    g8 = meta.last_step_telemetry["glucose_mg_dl_24h"]
    meta.step(s0, Intervention(exercise_minutes=60.0, exercise_intensity=0.8, metadata={"exercise_hour": 17.0}), [], 86400.0)
    g17 = meta.last_step_telemetry["glucose_mg_dl_24h"]
    assert g8 != g17

    # Fix #8c: physio_substeps_per_day genuinely controls Bergman RK4 grid while remaining stable
    meta_res_24 = meta.step(
        s0, Intervention(carbohydrate_grams=300.0, metadata={"physio_substeps_per_day": 24}), [], 86400.0
    )
    t_24 = meta.last_step_telemetry
    meta_res_96 = meta.step(
        s0, Intervention(carbohydrate_grams=300.0, metadata={"physio_substeps_per_day": 96}), [], 86400.0
    )
    t_96 = meta.last_step_telemetry
    meta_res_192 = meta.step(
        s0, Intervention(carbohydrate_grams=300.0, metadata={"physio_substeps_per_day": 192}), [], 86400.0
    )
    t_192 = meta.last_step_telemetry
    assert t_24["rk4_substeps_used"] < t_96["rk4_substeps_used"] < t_192["rk4_substeps_used"]
    assert t_24["glucose_mg_dl_24h"] != t_96["glucose_mg_dl_24h"]
    for res_m, tm in ((meta_res_24, t_24), (meta_res_96, t_96), (meta_res_192, t_192)):
        assert abs(tm["ra_integral_mg_dl"] - tm["expected_ra_integral_mg_dl"]) / tm["expected_ra_integral_mg_dl"] < 0.02
        nadir_m = res_m.state.get_metric(ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl")
        mean_m = res_m.state.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl")
        peak_m = res_m.state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl")
        assert 40.0 <= nadir_m <= mean_m <= peak_m <= 450.0

    # Fix #9: AIWorldModelSurrogatePlugin flags non-finite intervention fields as OOD
    surr = AIWorldModelSurrogatePlugin()
    st_nan = surr.step(s0, Intervention(carbohydrate_grams=float("nan")), [], 86400.0).state
    assert st_nan.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 1.0
    assert math.isfinite(st_nan.get_metric(ScaleLevel.PHYSIOLOGY, "ood_distance"))
    assert any("carbohydrate_grams" in r for r in surr.last_step_telemetry["ood_reasons"])

    st_inf = surr.step(s0, Intervention(sleep_hours=float("inf")), [], 86400.0).state
    assert st_inf.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 1.0


def test_iter2_kalman_drift_outliers_and_twin_updater_regressions(tmp_path: Path) -> None:
    # Fix #10: DriftDetector enforces true 14-day rolling window and skips unparseable timestamps
    dd = DriftDetector(window_days=14, consecutive_threshold=3)
    base = datetime(2026, 3, 1, 8, 0, tzinfo=timezone.utc)

    def _drec(day: int, actual: float = 120.0, lo: float = 82.0, hi: float = 102.0) -> dict[str, object]:
        return {
            "observed_at": (base + timedelta(days=day)).isoformat(),
            "metric": "physiology.fasting_glucose_mg_dl",
            "predicted": 92.0,
            "actual": actual,
            "ci95_low": lo,
            "ci95_high": hi,
        }

    assert dd.evaluate([_drec(0), _drec(10), _drec(20)]) == []
    assert dd.evaluate([_drec(0), _drec(14), _drec(28)]) == []
    trig = dd.evaluate([_drec(0), _drec(5), _drec(10)])
    assert len(trig) == 1 and trig[0].flag == "RECALIBRATION_REQUIRED" and trig[0].consecutive_exceedances == 3

    garbage_recs = [
        {
            "observed_at": bad_ts,
            "metric": "physiology.fasting_glucose_mg_dl",
            "predicted": 92.0,
            "actual": 140.0,
            "ci95_low": 82.0,
            "ci95_high": 102.0,
        }
        for bad_ts in ("garbage", "", "also-bad")
    ]
    assert dd.evaluate(garbage_recs) == []

    # Fix #11: Inverted ci95_low > ci95_high normalized before escape check
    inverted_recs = [_drec(d, actual=92.0, lo=102.0, hi=82.0) for d in range(3)]
    assert dd.evaluate(inverted_recs) == []

    # Fix #12: Kalman load_state(None), lossless export_state SPD, F finiteness, tight ALARA, nadir/case outliers
    kf = KalmanBayesianAssimilator()
    kf.update("fasting_glucose_mg_dl", 100.0, observed_at="2026-04-01T00:00:00+00:00")
    assert kf.last_observed_at is not None
    kf.load_state(KalmanBayesianAssimilator().export_state())
    assert kf.last_observed_at is None

    kf_tight = KalmanBayesianAssimilator()
    kf_tight.update("sleep_efficiency", 0.85, obs_std=1e-6)
    exp = kf_tight.export_state()
    idx_se = kf_tight.metrics.index("sleep_efficiency")
    assert exp["covariance"][idx_se][idx_se] > 0.0
    assert is_psd(exp["covariance"]) is True

    n_dim = len(kf.metrics)
    bad_f = [[1.0 if i == j else 0.0 for j in range(n_dim)] for i in range(n_dim)]
    bad_f[0][0] = float("nan")
    with pytest.raises(ValueError, match="non-finite"):
        kf.predict(1.0, F=bad_f)

    # Tight variances still produce strictly positive expected_trace_reduction (not rounded to 0.0)
    kf_all_tight = KalmanBayesianAssimilator()
    for m in kf_all_tight.metrics:
        kf_all_tight.update(m, kf_all_tight.uncertainty_breakdown(m).mean, obs_std=1e-5)
    recs_tight = kf_all_tight.recommend_next_measurements(top_k=9)
    assert all(r.expected_trace_reduction > 0.0 for r in recs_tight)

    # check_clinical_outliers handles uppercase metric names and glucose_nadir_mg_dl hypoglycemia
    outlier_checks = check_clinical_outliers(
        [
            NormalizedObservation("FASTING_GLUCOSE_MG_DL", 65.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "t"),
            NormalizedObservation("glucose_nadir_mg_dl", 64.0, "mg/dL", "cgm", "2026-03-01T08:00:00+00:00", "t"),
        ]
    )
    assert len(outlier_checks) == 2
    assert all(e["condition"] == "acute_hypoglycemia" for e in outlier_checks)

    # Fix #13: TwinUpdater atomically rejects invalid measurement_std / non-finite value BEFORE any SQLite write
    atom_store = TwinStore(tmp_path / "atom_store", subject_pseudonym="SUBJ-ATOM001")
    atom_updater = TwinUpdater(atom_store)
    for bad_idx, bad_obs in enumerate(
        [
            NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "b", measurement_std=0.0),
            NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "b", measurement_std=-2.0),
            NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "b", measurement_std=float("nan")),
            NormalizedObservation("fasting_glucose_mg_dl", float("nan"), "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "b", measurement_std=2.0),
        ]
    ):
        sha = f"{bad_idx:064x}"
        with pytest.raises(ValueError):
            atom_updater.assimilate_observations([bad_obs], source_name=f"bad_{bad_idx}", source_sha256=sha)
        assert len(atom_store.query_observations()) == 0
        assert atom_store.has_ingested_sha256(sha) is False

    # Fix #14: TwinUpdater sorts multi-timestamp batches chronologically before Kalman predict/update
    store_sorted = TwinStore(tmp_path / "store_sorted", subject_pseudonym="SUBJ-CHRONO1")
    store_unsorted = TwinStore(tmp_path / "store_unsorted", subject_pseudonym="SUBJ-CHRONO1")
    upd_sorted = TwinUpdater(store_sorted)
    upd_unsorted = TwinUpdater(store_unsorted)

    baseline_obs = [
        NormalizedObservation("fasting_glucose_mg_dl", 92.0, "mg/dL", "blood_lab", "2026-03-01T08:00:00+00:00", "base", measurement_std=3.0)
    ]
    upd_sorted.assimilate_observations(baseline_obs, source_name="base", source_sha256="1" * 64)
    upd_unsorted.assimilate_observations(baseline_obs, source_name="base", source_sha256="1" * 64)

    batch_chrono = [
        NormalizedObservation("fasting_glucose_mg_dl", 95.0, "mg/dL", "blood_lab", "2026-03-03T08:00:00+00:00", "b", measurement_std=3.0),
        NormalizedObservation("fasting_glucose_mg_dl", 110.0, "mg/dL", "blood_lab", "2026-03-08T08:00:00+00:00", "b", measurement_std=3.0),
        NormalizedObservation("fasting_glucose_mg_dl", 130.0, "mg/dL", "blood_lab", "2026-03-15T08:00:00+00:00", "b", measurement_std=3.0),
    ]
    batch_unsorted = [batch_chrono[2], batch_chrono[0], batch_chrono[1]]

    upd_sorted.assimilate_observations(batch_chrono, source_name="batch", source_sha256="2" * 64)
    upd_unsorted.assimilate_observations(batch_unsorted, source_name="batch", source_sha256="2" * 64)

    assert upd_unsorted.assimilator.mean == pytest.approx(upd_sorted.assimilator.mean, abs=1e-12)
    for row_u, row_s in zip(upd_unsorted.assimilator.covariance, upd_sorted.assimilator.covariance):
        assert row_u == pytest.approx(row_s, abs=1e-12)
    assert upd_unsorted.assimilator.last_observed_at == upd_sorted.assimilator.last_observed_at


def test_iter3_nonfinite_intervention_multirate_config_and_atomic_overflow_regressions(tmp_path: Path) -> None:
    # 1a. MetabolicHepaticPlugin gracefully falls back to 96 substeps on infinite/non-finite physio_substeps_per_day
    meta = MetabolicHepaticPlugin()
    s0 = _make_state()
    for bad_sub in (float("inf"), float("-inf"), "inf", "-inf", 1e309, float("nan"), "bad", True, False):
        res = meta.step(s0, Intervention(metadata={"physio_substeps_per_day": bad_sub}), [], 86400.0)
        assert meta.last_step_telemetry["rk4_substeps_used"] == 96
        assert validate_against_schema(res.state.to_dict(), "world_state") == []
        json.dumps(res.state.to_dict(), allow_nan=False)
        json.dumps(meta.last_step_telemetry, allow_nan=False)

    # 1b. MultiRateConfig.__post_init__ rejects bool, NaN, +Inf, -Inf on all 4 numeric fields
    for bad_val in (True, False, float("nan"), float("inf"), float("-inf"), 0, -5):
        with pytest.raises(ValueError):
            MultiRateConfig(macro_dt_seconds=bad_val)  # type: ignore[arg-type]
        with pytest.raises(ValueError):
            MultiRateConfig(physio_substeps_per_day=bad_val)  # type: ignore[arg-type]
        with pytest.raises(ValueError):
            MultiRateConfig(episode_substeps=bad_val)  # type: ignore[arg-type]
        with pytest.raises(ValueError):
            MultiRateConfig(remodeling_interval_days=bad_val)  # type: ignore[arg-type]

    # 2. Full 7-field x {nan, +inf, -inf} Intervention sweep across BOTH orch.step() and orch.step_multirate()
    orch = BioPluginRegistry.with_builtin_pack(discover_external=False).build_orchestrator()
    intervention_fields = (
        "exercise_minutes",
        "exercise_intensity",
        "resistance_load_bw",
        "sleep_hours",
        "carbohydrate_grams",
        "protein_grams",
        "stress_index",
    )
    nonfinite_vals = (float("nan"), float("inf"), float("-inf"))

    for field_name in intervention_fields:
        for bad_val in nonfinite_vals:
            # Include exercise_minutes=60 when testing other fields so Tier 2 episode substeps also execute
            kwargs: dict[str, object] = {"exercise_minutes": 60.0, "exercise_intensity": 0.7}
            kwargs[field_name] = bad_val
            iv = Intervention(**kwargs)  # type: ignore[arg-type]

            st, _ = orch.step(s0, iv)
            assert st.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 1.0, (field_name, bad_val)
            assert validate_against_schema(st.to_dict(), "world_state") == [], (field_name, bad_val)
            json.dumps(st.to_dict(), allow_nan=False)

            rec = orch.step_multirate(s0, iv, config=MultiRateConfig(episode_substeps=6), step_index=1)
            assert rec.state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag") == 1.0, (field_name, bad_val)
            assert validate_against_schema(rec.state.to_dict(), "world_state") == [], (field_name, bad_val)
            json.dumps(rec.state.to_dict(), allow_nan=False)
            json.dumps(rec.intraday_telemetry.to_dict(), allow_nan=False)
            json.dumps(rec.plugin_telemetry, allow_nan=False)

    # Also verify non-finite metadata (circadian_shift_hours, exercise_hour) never crashes or leaks NaN/Inf
    iv_bad_meta = Intervention(
        exercise_minutes=45.0,
        exercise_intensity=0.6,
        metadata={
            "circadian_shift_hours": float("nan"),
            "exercise_hour": float("inf"),
            "physio_substeps_per_day": float("inf"),
        },
    )
    rec_meta = orch.step_multirate(s0, iv_bad_meta)
    assert validate_against_schema(rec_meta.state.to_dict(), "world_state") == []
    json.dumps(rec_meta.state.to_dict(), allow_nan=False)
    json.dumps(rec_meta.intraday_telemetry.to_dict(), allow_nan=False)
    json.dumps(rec_meta.plugin_telemetry, allow_nan=False)

    # 3a. TwinUpdater upfront atomic rejection of squaring-overflow measurement_std=1e200 before SQLite write
    ovf_store = TwinStore(tmp_path / "ovf_store", subject_pseudonym="SUBJ-OVF001")
    ovf_updater = TwinUpdater(ovf_store)
    sha_ovf = "a" * 64
    obs_ovf = NormalizedObservation(
        "fasting_glucose_mg_dl",
        95.0,
        "mg/dL",
        "blood_lab",
        "2026-03-01T08:00:00+00:00",
        "ovf",
        measurement_std=1e200,
    )
    with pytest.raises(ValueError):
        ovf_updater.assimilate_observations([obs_ovf], source_name="ovf_src", source_sha256=sha_ovf)
    assert len(ovf_store.query_observations()) == 0
    assert ovf_store.has_ingested_sha256(sha_ovf) is False

    kf = KalmanBayesianAssimilator()
    with pytest.raises(ValueError):
        kf.update("fasting_glucose_mg_dl", 95.0, obs_std=1e200)

    # 3b. KalmanBayesianAssimilator.predict(0.0, F=...) validates custom F BEFORE dt == 0.0 no-op return
    n_dim = len(kf.metrics)
    eye_f = [[1.0 if i == j else 0.0 for j in range(n_dim)] for i in range(n_dim)]
    kf.predict(0.0, F=eye_f)  # valid no-op

    for bad_entry in (float("nan"), float("inf"), float("-inf"), True):
        bad_f = [list(row) for row in eye_f]
        bad_f[0][0] = bad_entry  # type: ignore[assignment]
        with pytest.raises(ValueError, match="non-finite"):
            kf.predict(0.0, F=bad_f)

    with pytest.raises(ValueError, match="must be"):
        kf.predict(0.0, F=[[1.0]])


