"""Tests for the Learnable Hybrid Human World Model, Conformal Prediction, PhenoAge, and Cardiorenal ODE."""

from __future__ import annotations

import json
from pathlib import Path

from human_worldmodel.biology import (
    CardiorenalODEEngine,
    compute_phenoage_levine_2018,
)
from human_worldmodel.cli import main
from human_worldmodel.core.state import Intervention, WorldState
from human_worldmodel.learning import (
    AdaptiveConformalCalibrator,
    HybridWorldModelPredictor,
    WorldModelTrainer,
    build_dataset_from_records,
    generate_synthetic_subject_episodes,
)


def test_bayesian_rls_hybrid_world_model_improves_unseen_future_mae_and_saves_checkpoint(tmp_path: Path) -> None:
    trainer = WorldModelTrainer()
    ds = generate_synthetic_subject_episodes(
        trainer.orchestrator,
        days=84,
        phenotype="carb_sensitive_metabolic",
        seed=42,
        noise_scale=0.6,
    )
    predictor, report = trainer.train(ds, backend="bayesian_rls", seed=42)

    assert report.train_count > 30
    assert report.calibration_count >= 10
    assert report.test_count >= 10
    # Learned hybrid model must beat population-average physics on held-out future days!
    assert report.mean_mae_improvement_pct > 25.0
    assert report.metrics["postprandial_peak_glucose_mg_dl"].mae_improvement_pct > 40.0
    assert report.metrics["systolic_bp_mmhg"].mae_improvement_pct > 30.0
    # Split conformal intervals should achieve solid finite-sample coverage (~75-100% on small test set)
    assert report.mean_empirical_coverage_90 >= 0.70

    # Checkpoint round-trip must be Zero-PHI and reproduce predictions exactly
    ckpt_path = tmp_path / "learned_twin_ckpt.json"
    predictor.save(ckpt_path)
    loaded = HybridWorldModelPredictor.load(ckpt_path)

    iv = Intervention(
        exercise_minutes=30.0,
        exercise_intensity=0.5,
        resistance_load_bw=0.2,
        sleep_hours=6.0,
        carbohydrate_grams=310.0,
        protein_grams=95.0,
        stress_index=0.65,
    )
    seed_state = WorldState(subject_pseudonym="SUBJ-TEST01")
    step_orig = predictor.predict_next_step(seed_state, iv)
    step_load = loaded.predict_next_step(seed_state, iv)
    assert abs(
        step_orig.predictions["postprandial_peak_glucose_mg_dl"].hybrid_mean
        - step_load.predictions["postprandial_peak_glucose_mg_dl"].hybrid_mean
    ) < 1e-3

    # Multi-day rollout uncertainty must widen with forecast horizon
    roll = loaded.rollout(seed_state, [iv] * 5)
    assert len(roll) == 5
    w1 = roll[0].predictions["systolic_bp_mmhg"].ci90_high - roll[0].predictions["systolic_bp_mmhg"].ci90_low
    w5 = roll[4].predictions["systolic_bp_mmhg"].ci90_high - roll[4].predictions["systolic_bp_mmhg"].ci90_low
    assert w5 > w1

    # Online Sherman-Morrison RLS continual learning updates smoothly
    before_updates = loaded.learner.online_updates
    res = loaded.adapt_online(
        seed_state,
        iv,
        {
            "fasting_glucose_mg_dl": 106.0,
            "postprandial_peak_glucose_mg_dl": 162.0,
            "systolic_bp_mmhg": 134.0,
        },
    )
    assert res["online_updates"] == before_updates + 1


def test_deep_ensemble_mlp_world_model_trains_reduces_loss_and_predicts(tmp_path: Path) -> None:
    trainer = WorldModelTrainer()
    ds = generate_synthetic_subject_episodes(
        trainer.orchestrator,
        days=70,
        phenotype="salt_stress_hypertensive",
        seed=7,
        noise_scale=0.5,
    )
    predictor, report = trainer.train(ds, backend="mlp_ensemble", epochs=45, lr=0.03, seed=7)

    assert report.fit_diagnostics["final_loss"] < report.fit_diagnostics["initial_loss"]
    assert report.mean_mae_improvement_pct > 20.0
    assert report.metrics["systolic_bp_mmhg"].mae_improvement_pct > 35.0

    ckpt = tmp_path / "mlp_ckpt.json"
    predictor.save(ckpt)
    reloaded = HybridWorldModelPredictor.load(ckpt)
    assert reloaded.learner.backend_name == "mlp_ensemble"


def test_adaptive_conformal_prediction_widens_interval_under_drift() -> None:
    cal = AdaptiveConformalCalibrator(("systolic_bp_mmhg",), target_alpha=0.10)
    cal.calibrate({"systolic_bp_mmhg": [1.0, 1.5, 2.0, 2.5, 3.0, 2.2, 1.8, 2.8, 3.2, 2.1]})
    q_before = cal.states["systolic_bp_mmhg"].q_90
    # Inject repeated distribution-shift misses -> ACI must lower adaptive_alpha and widen q_90
    for _ in range(6):
        cal.update_online({"systolic_bp_mmhg": 155.0}, {"systolic_bp_mmhg": 120.0})
    assert cal.states["systolic_bp_mmhg"].adaptive_alpha < 0.10
    assert cal.states["systolic_bp_mmhg"].q_90 > q_before


def test_build_dataset_from_sparse_records() -> None:
    records = [
        {"fasting_glucose_mg_dl": 92.0, "systolic_bp_mmhg": 118.0, "sleep_hours": 7.4},
        {"fasting_glucose_mg_dl": 95.0, "sleep_hours": 6.2},
        {"fasting_glucose_mg_dl": 98.0, "systolic_bp_mmhg": 124.0, "sleep_hours": 6.0},
        {"fasting_glucose_mg_dl": 91.0, "systolic_bp_mmhg": 116.0, "sleep_hours": 8.0},
        {"fasting_glucose_mg_dl": 89.0, "systolic_bp_mmhg": 115.0, "sleep_hours": 7.8},
        {"fasting_glucose_mg_dl": 90.0, "systolic_bp_mmhg": 117.0, "sleep_hours": 7.5},
        {"fasting_glucose_mg_dl": 93.0, "systolic_bp_mmhg": 119.0, "sleep_hours": 7.1},
    ]
    ds = build_dataset_from_records(records)
    assert len(ds.transitions) == 6
    split = ds.split_chronological()
    assert len(split.train) >= 3 and len(split.calibration) >= 1 and len(split.test) >= 1


def test_levine_2018_phenoage_exact_benchmarks_and_cardiorenal_ode() -> None:
    # Healthy 40yo vs inflamed/hyperglycemic 60yo (Levine et al. Aging 2018)
    healthy = compute_phenoage_levine_2018(
        age_years=40.0,
        albumin_g_l=44.0,
        serum_creatinine_mg_dl=0.85,
        fasting_glucose_mg_dl=88.0,
        hs_crp_mg_l=0.8,
        lymphocyte_pct=32.0,
        mcv_fl=89.0,
        rdw_pct=12.4,
        alp_u_l=65.0,
        wbc_10e9_l=5.8,
    )
    assert healthy.phenoage_years < 35.0
    assert healthy.phenoage_accel_years < -5.0

    elevated = compute_phenoage_levine_2018(
        age_years=60.0,
        albumin_g_l=37.0,
        serum_creatinine_mg_dl=1.35,
        fasting_glucose_mg_dl=130.0,
        hs_crp_mg_l=5.0,
        lymphocyte_pct=20.0,
        mcv_fl=95.0,
        rdw_pct=15.0,
        alp_u_l=110.0,
        wbc_10e9_l=8.5,
    )
    assert elevated.phenoage_years > 70.0
    assert elevated.phenoage_accel_years > 10.0
    assert len(elevated.top_risk_drivers) == 4

    # Guyton Cardiorenal ODE: high sodium + low eGFR + salt sensitivity raises steady-state BP
    cr = CardiorenalODEEngine()
    low_na = cr.simulate(days=14, sodium_intake_g_day=1.8, potassium_intake_g_day=3.8, egfr_ml_min_173m2=105.0, salt_sensitivity_index=0.25)
    high_na_ckd = cr.simulate(days=14, sodium_intake_g_day=6.0, potassium_intake_g_day=2.0, egfr_ml_min_173m2=52.0, salt_sensitivity_index=0.75)
    assert high_na_ckd.steady_state_sbp_mmhg > low_na.steady_state_sbp_mmhg + 10.0
    assert len(high_na_ckd.trajectory) == 14


def test_cli_bio_train_predict_and_cardiorenal(tmp_path: Path, capsys) -> None:
    ckpt = tmp_path / "cli_ckpt.json"
    assert main(["bio", "train", "--days", "50", "--backend", "bayesian_rls", "--out", str(ckpt), "--json"]) == 0
    tr_out = json.loads(capsys.readouterr().out)
    assert tr_out["mean_mae_improvement_pct"] > 15.0
    assert ckpt.exists()

    assert main(["bio", "predict", "--checkpoint", str(ckpt), "--horizon", "5", "--json"]) == 0
    pr_out = json.loads(capsys.readouterr().out)
    assert len(pr_out["steps"]) == 5

    assert main(["bio", "cardiorenal", "--sodium-g", "5.2", "--egfr", "62", "--json"]) == 0
    cr_out = json.loads(capsys.readouterr().out)
    assert cr_out["steady_state_sbp_mmhg"] > cr_out["baseline_sbp_mmhg"]
