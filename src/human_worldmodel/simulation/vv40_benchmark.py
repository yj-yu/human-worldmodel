"""ASME V&V 40-2018 Credibility Assessment, Proper Scoring Rules & Publication Benchmark Suite.

Implements a reproducible academic benchmark for computational human digital twins:
  1. Code Verification (RK45 empirical convergence order >= 4.5, mass conservation < 1e-10)
  2. Physiological Domain Validation (Dalla Man CGM separation, Windkessel PV-loop LVEF &
     Ea/Ees coupling, Immune-Microbiome IL-10/TNF resolution bifurcation)
  3. Predictive VVUQ Benchmark across N-of-1 phenotypes with proper scoring rules:
     MAE, RMSE, CRPS (Gaussian Continuous Ranked Probability Score), Winkler 90% Interval Score,
     and Empirical 90% Conformal Coverage
  4. Publication-ready LaTeX `booktabs` and Markdown table export for SNUH manuscripts.
"""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any

from human_worldmodel.learning import (
    WorldModelTrainer,
    generate_synthetic_subject_episodes,
)
from human_worldmodel.simulation.integrator import verify_rk45_code_convergence
from human_worldmodel.simulation.physiology_ode import (
    CardiacHemodynamicsParameters,
    DallaManGlucoseInsulinODE,
    ExerciseBout,
    GlucoseInsulinParameters,
    ImmuneMicrobiomeODE,
    WindkesselCardiacPVODE,
)


def gaussian_crps(obs: float, mean: float, std: float) -> float:
    """Closed-form Continuous Ranked Probability Score (CRPS) for N(mean, std^2) (Gneiting & Raftery 2007)."""
    s = max(1e-6, float(std))
    z = (float(obs) - float(mean)) / s
    phi = math.exp(-0.5 * z * z) / math.sqrt(2.0 * math.pi)
    cdf = 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))
    return s * (z * (2.0 * cdf - 1.0) + 2.0 * phi - 1.0 / math.sqrt(math.pi))


def winkler_interval_score(obs: float, lo: float, hi: float, alpha: float = 0.10) -> float:
    """Proper Winkler interval score rewarding sharp calibrated (1-alpha) prediction intervals."""
    width = max(0.0, hi - lo)
    penalty = 0.0
    if obs < lo:
        penalty = (2.0 / alpha) * (lo - obs)
    elif obs > hi:
        penalty = (2.0 / alpha) * (obs - hi)
    return width + penalty


def run_physiological_domain_validation() -> dict[str, Any]:
    """Validate continuous-time ODE outputs against established human clinical reference ranges."""
    # 1. Dalla Man CGM: Normoglycemic vs Insulin-Resistant + Post-meal Exercise Benefit
    glu_ode = DallaManGlucoseInsulinODE()
    norm = glu_ode.simulate_day(params=GlucoseInsulinParameters(si_per_min_per_uu=0.00062))
    ir = glu_ode.simulate_day(params=GlucoseInsulinParameters(si_per_min_per_uu=0.00022, basal_glucose_mg_dl=106.0))
    ex = glu_ode.simulate_day(
        params=GlucoseInsulinParameters(si_per_min_per_uu=0.00062),
        exercise=[ExerciseBout(start_min=780.0, duration_min=45.0, intensity=0.70)],
    )
    glu_pass = (
        norm.tir_70_180_pct >= 90.0
        and ir.peak_glucose_mg_dl > norm.peak_glucose_mg_dl + 15.0
        and ex.mean_glucose_mg_dl < norm.mean_glucose_mg_dl
    )

    # 2. Suga-Sagawa 3-Element Windkessel Cardiac PV-Loop: Healthy vs Hypertensive Afterload
    cv_ode = WindkesselCardiacPVODE()
    healthy_pv = cv_ode.simulate_pv_loop(params=CardiacHemodynamicsParameters())
    htn_pv = cv_ode.simulate_pv_loop(params=CardiacHemodynamicsParameters(r_p_mmhg_s_per_ml=1.42, c_a_ml_per_mmhg=1.05))
    cv_pass = (
        50.0 <= healthy_pv.lvef_pct <= 75.0
        and 3.8 <= healthy_pv.cardiac_output_l_min <= 7.8
        and 0.40 <= healthy_pv.ea_ees_coupling_ratio <= 1.35
        and htn_pv.sbp_mmhg > healthy_pv.sbp_mmhg + 12.0
    )

    # 3. Immune-Microbiome IL-6/IL-10 Resolution Bifurcation
    imm_ode = ImmuneMicrobiomeODE()
    active_fiber = imm_ode.simulate(dietary_fiber_g_day=35.0, daily_exercise_intensity=0.75, chronic_stress=0.18)
    sed_stressed = imm_ode.simulate(dietary_fiber_g_day=8.0, daily_exercise_intensity=0.0, chronic_stress=0.82)
    imm_pass = (
        active_fiber.il10_to_tnf_ratio > sed_stressed.il10_to_tnf_ratio * 1.5
        and active_fiber.final_barrier_integrity > sed_stressed.final_barrier_integrity
    )

    return {
        "passed": glu_pass and cv_pass and imm_pass,
        "glucose_cgm": {
            "passed": glu_pass,
            "normoglycemic": norm.to_dict(),
            "insulin_resistant": ir.to_dict(),
            "postprandial_exercise": ex.to_dict(),
        },
        "cardiac_pv_loop": {
            "passed": cv_pass,
            "healthy": healthy_pv.to_dict(),
            "hypertensive_afterload": htn_pv.to_dict(),
        },
        "immune_microbiome": {
            "passed": imm_pass,
            "high_fiber_active": active_fiber.to_dict(),
            "low_fiber_stressed": sed_stressed.to_dict(),
        },
    }


def run_predictive_uq_benchmark(
    *,
    phenotypes: tuple[str, ...] = ("carb_sensitive_metabolic", "salt_stress_hypertensive"),
    days: int = 72,
    seed: int = 42,
) -> dict[str, Any]:
    """Benchmark Population Physics vs. Bayesian RLS vs. Deep Ensemble MLP with CRPS & Winkler scores."""
    trainer = WorldModelTrainer()
    rows: list[dict[str, Any]] = []

    for pheno in phenotypes:
        ds = generate_synthetic_subject_episodes(
            trainer.orchestrator,
            days=days,
            phenotype=pheno,
            seed=seed,
            noise_scale=0.65,
        )
        split = ds.split_chronological()
        for backend in ("bayesian_rls", "mlp_ensemble"):
            pred, rep = trainer.train(ds, backend=backend, epochs=40, seed=seed)

            # Compute CRPS and Winkler 90% Interval Score on held-out test split for key clinical metrics
            crps_vals: list[float] = []
            winkler_vals: list[float] = []
            for tr in split.test:
                # Reconstruct state & evaluate one-step forecast
                from human_worldmodel.core.state import WorldState
                from human_worldmodel.learning.dataset import apply_target_vector

                st = apply_target_vector(WorldState(subject_pseudonym=ds.subject_pseudonym), tr.state_metrics)
                step = pred.predict_next_step(st, tr.intervention)
                for m in ("postprandial_peak_glucose_mg_dl", "systolic_bp_mmhg", "hrv_rmssd_ms"):
                    det = step.predictions[m]
                    obs = tr.next_observed[m]
                    approx_std = max(0.1, (det.ci90_high - det.ci90_low) / (2.0 * 1.645))
                    crps_vals.append(gaussian_crps(obs, det.hybrid_mean, approx_std))
                    winkler_vals.append(winkler_interval_score(obs, det.ci90_low, det.ci90_high, alpha=0.10))

            rows.append(
                {
                    "phenotype": pheno,
                    "backend": backend,
                    "mean_mae_gain_pct": round(rep.mean_mae_improvement_pct, 2),
                    "ppg_base_mae": round(rep.metrics["postprandial_peak_glucose_mg_dl"].baseline_mae, 2),
                    "ppg_learned_mae": round(rep.metrics["postprandial_peak_glucose_mg_dl"].hybrid_mae, 2),
                    "sbp_base_mae": round(rep.metrics["systolic_bp_mmhg"].baseline_mae, 2),
                    "sbp_learned_mae": round(rep.metrics["systolic_bp_mmhg"].hybrid_mae, 2),
                    "empirical_cov90_pct": round(rep.mean_empirical_coverage_90 * 100.0, 1),
                    "mean_crps": round(sum(crps_vals) / max(1, len(crps_vals)), 3),
                    "mean_winkler90": round(sum(winkler_vals) / max(1, len(winkler_vals)), 3),
                }
            )

    passed = all(r["mean_mae_gain_pct"] > 15.0 and r["empirical_cov90_pct"] >= 70.0 for r in rows)
    return {"passed": passed, "rows": rows}


def export_latex_tables(vv40_report: dict[str, Any]) -> str:
    """Export publication-ready LaTeX booktabs table summarizing ASME V&V 40 benchmark results."""
    lines = [
        "% Auto-generated by human-worldmodel ASME V&V 40 Benchmark Suite",
        r"\begin{table}[t]",
        r"\centering",
        r"\caption{Walk-Forward N-of-1 Predictive Validation and Conformal Uncertainty Calibration (ASME V\&V 40).}",
        r"\label{tab:hwm_vv40_benchmark}",
        r"\begin{tabular}{llrrrrr}",
        r"\toprule",
        r"Phenotype & Backend & Mean MAE Gain & PPG MAE (Base$\to$Learn) & SBP MAE (Base$\to$Learn) & CRPS & Cov90 \\",
        r"\midrule",
    ]
    for row in vv40_report.get("predictive_uq_benchmark", {}).get("rows", []):
        ph = str(row["phenotype"]).replace("_", r"\_")
        bk = str(row["backend"]).replace("_", r"\_")
        lines.append(
            f"{ph} & {bk} & +{row['mean_mae_gain_pct']:.1f}\\% & "
            f"{row['ppg_base_mae']:.2f} $\\to$ {row['ppg_learned_mae']:.2f} & "
            f"{row['sbp_base_mae']:.2f} $\\to$ {row['sbp_learned_mae']:.2f} & "
            f"{row['mean_crps']:.2f} & {row['empirical_cov90_pct']:.1f}\\% \\\\"
        )
    lines.extend([r"\bottomrule", r"\end{tabular}", r"\end{table}"])
    return "\n".join(lines)


def run_asme_vv40_credibility_suite(*, fast: bool = True) -> dict[str, Any]:
    """Execute complete ASME V&V 40-2018 Code Verification + Domain Validation + Predictive UQ Benchmark."""
    code_ver = verify_rk45_code_convergence()
    phys_val = run_physiological_domain_validation()
    uq_bench = run_predictive_uq_benchmark(days=60 if fast else 90)
    overall_pass = bool(code_ver["passed"] and phys_val["passed"] and uq_bench["passed"])
    report = {
        "standard": "ASME V&V 40-2018 Computational Model Credibility Assessment",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "overall_passed": overall_pass,
        "code_verification": code_ver,
        "physiological_validation": phys_val,
        "predictive_uq_benchmark": uq_bench,
    }
    report["latex_table"] = export_latex_tables(report)
    return report
