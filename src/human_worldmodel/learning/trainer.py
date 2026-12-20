"""End-to-end Hybrid Physics + Learnable Residual Human World Model Trainer & Predictor.

Combines:
  1. Mechanistic 9-BioPlugin forward step f_phys(s_t, a_t)
  2. Trainable N-of-1 residual learner r_theta(s_t, a_t) (Bayesian Ridge RLS or Deep Ensemble MLP)
  3. Distribution-free Split + Online Adaptive Conformal Prediction intervals (90% / 50% CI)
  4. Chronological walk-forward VVUQ evaluation proving held-out error reduction over baseline
  5. Zero-PHI JSON checkpoint save/load for persistent continual learning across sessions
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from human_worldmodel.core.state import Intervention, WorldState
from human_worldmodel.learning.conformal import AdaptiveConformalCalibrator
from human_worldmodel.learning.dataset import (
    ACTION_DEFAULTS,
    PREDICTION_TARGET_METRICS,
    TARGET_METRIC_NAMES,
    TARGET_METRIC_SPEC,
    LongitudinalDataset,
    StateTransition,
    apply_target_vector,
    extract_target_vector,
    observed_value,
)
from human_worldmodel.learning.residual_model import (
    BayesianRidgeRLSResidualModel,
    EnsembleMLPResidualModel,
    raw_state_action_features,
)
from human_worldmodel.plugins.registry import BioPluginRegistry

WORLD_MODEL_LEARN_NOTICE = (
    "Research only. Nominal intervals can under-cover with few observations or changing conditions. "
    "Keep models fitted to individual data private."
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


@dataclass(frozen=True)
class MetricEvalSummary:
    """Walk-forward held-out test comparison: Mechanistic Baseline vs. Learned Hybrid World Model."""

    metric: str
    baseline_mae: float
    hybrid_mae: float
    baseline_rmse: float
    hybrid_rmse: float
    mae_improvement_pct: float
    empirical_coverage_90: float
    mean_ci90_width: float
    top_drivers: tuple[dict[str, Any], ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "metric": self.metric,
            "baseline_mae": round(self.baseline_mae, 4),
            "hybrid_mae": round(self.hybrid_mae, 4),
            "baseline_rmse": round(self.baseline_rmse, 4),
            "hybrid_rmse": round(self.hybrid_rmse, 4),
            "mae_improvement_pct": round(self.mae_improvement_pct, 2),
            "empirical_coverage_90": round(self.empirical_coverage_90, 4),
            "mean_ci90_width": round(self.mean_ci90_width, 4),
            "top_drivers": list(self.top_drivers),
        }


@dataclass(frozen=True)
class TrainingReport:
    """Complete chronological training, conformal calibration, and held-out VVUQ evaluation report."""

    subject_pseudonym: str
    backend: str
    phenotype_label: str
    train_count: int
    calibration_count: int
    test_count: int
    mean_mae_improvement_pct: float | None
    mean_empirical_coverage_90: float | None
    observation_counts: dict[str, dict[str, int]]
    metrics: dict[str, MetricEvalSummary]
    fit_diagnostics: dict[str, Any]
    trained_at: str
    safety_notice: str = WORLD_MODEL_LEARN_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "subject_pseudonym": self.subject_pseudonym,
            "backend": self.backend,
            "phenotype_label": self.phenotype_label,
            "train_count": self.train_count,
            "calibration_count": self.calibration_count,
            "test_count": self.test_count,
            "mean_mae_improvement_pct": round(self.mean_mae_improvement_pct, 2)
            if self.mean_mae_improvement_pct is not None
            else None,
            "mean_empirical_coverage_90": round(self.mean_empirical_coverage_90, 4)
            if self.mean_empirical_coverage_90 is not None
            else None,
            "observation_counts": self.observation_counts,
            "metrics": {k: v.to_dict() for k, v in self.metrics.items()},
            "fit_diagnostics": self.fit_diagnostics,
            "trained_at": self.trained_at,
            "safety_notice": self.safety_notice,
        }


@dataclass(frozen=True)
class PredictedMetricDetail:
    """Single-step probabilistic prediction decomposed into physics + learned residual + conformal CI."""

    metric: str
    physics_mean: float
    learned_residual: float
    hybrid_mean: float
    ci50_low: float
    ci50_high: float
    ci90_low: float
    ci90_high: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "metric": self.metric,
            "physics_mean": round(self.physics_mean, 4),
            "learned_residual": round(self.learned_residual, 4),
            "hybrid_mean": round(self.hybrid_mean, 4),
            "ci50_low": round(self.ci50_low, 4),
            "ci50_high": round(self.ci50_high, 4),
            "ci90_low": round(self.ci90_low, 4),
            "ci90_high": round(self.ci90_high, 4),
        }


@dataclass(frozen=True)
class ForecastStep:
    """One day of a multi-step hybrid probabilistic World Model rollout."""

    day: int
    epistemic_ood_score: float
    ood_warning: bool
    predictions: dict[str, PredictedMetricDetail]
    next_state: WorldState

    def to_dict(self) -> dict[str, Any]:
        return {
            "day": self.day,
            "epistemic_ood_score": round(self.epistemic_ood_score, 4),
            "ood_warning": self.ood_warning,
            "predictions": {k: v.to_dict() for k, v in self.predictions.items()},
        }


class HybridWorldModelPredictor:
    """Trained Hybrid Physics + Residual World Model capable of rollout & online continual learning."""

    def __init__(
        self,
        *,
        learner: BayesianRidgeRLSResidualModel | EnsembleMLPResidualModel,
        conformal: AdaptiveConformalCalibrator,
        registry: BioPluginRegistry | None = None,
        subject_pseudonym: str = "SUBJ-LOCAL000001",
        training_summary: dict[str, Any] | None = None,
    ) -> None:
        self.learner = learner
        self.conformal = conformal
        self.registry = registry or BioPluginRegistry.with_builtin_pack(discover_external=False)
        self.orchestrator = self.registry.build_orchestrator()
        self.subject_pseudonym = subject_pseudonym
        self.training_summary = training_summary or {}

    def _physics_step(self, state: WorldState, iv: Intervention) -> tuple[WorldState, dict[str, float]]:
        next_state, _ = self.orchestrator.step(state.clone(), iv)
        return next_state, extract_target_vector(next_state)

    def predict_next_step(self, state: WorldState, iv: Intervention, *, day: int = 1) -> ForecastStep:
        """Predict next biological state s_{t+1} = f_phys(s_t, a_t) + r_theta(s_t, a_t) +/- conformal CI."""
        cur_metrics = extract_target_vector(state)
        phys_state, phys_metrics = self._physics_step(state, iv)
        res_pred, std_pred, leverage = self.learner.predict_residuals(cur_metrics, iv)

        details: dict[str, PredictedMetricDetail] = {}
        hybrid_vals: dict[str, float] = {}
        for name, _, _, lo, hi in PREDICTION_TARGET_METRICS:
            if name not in self.conformal.states or name not in res_pred:
                continue
            p_val = phys_metrics[name]
            r_val = res_pred.get(name, 0.0)
            h_val = _clamp(p_val + r_val, lo, hi)
            iv_bounds = self.conformal.interval(
                name,
                h_val,
                std_pred.get(name, 1.0),
                phys_min=lo,
                phys_max=hi,
            )
            details[name] = PredictedMetricDetail(
                metric=name,
                physics_mean=p_val,
                learned_residual=h_val - p_val,
                hybrid_mean=h_val,
                ci50_low=iv_bounds["ci50_low"],
                ci50_high=iv_bounds["ci50_high"],
                ci90_low=iv_bounds["ci90_low"],
                ci90_high=iv_bounds["ci90_high"],
            )
            hybrid_vals[name] = h_val

        next_state = apply_target_vector(phys_state, hybrid_vals)
        ood_flag = leverage > 0.85
        return ForecastStep(
            day=day,
            epistemic_ood_score=leverage,
            ood_warning=ood_flag,
            predictions=details,
            next_state=next_state,
        )

    def rollout(
        self,
        initial_state: WorldState,
        interventions: list[Intervention],
    ) -> list[ForecastStep]:
        """Autoregressive multi-day closed-loop rollout with horizon-widening uncertainty."""
        steps: list[ForecastStep] = []
        state = initial_state.clone()
        for idx, iv in enumerate(interventions, start=1):
            step = self.predict_next_step(state, iv, day=idx)
            # Mild multi-step epistemic horizon inflation sqrt(day)
            if idx > 1:
                grow = math.sqrt(float(idx))
                inflated: dict[str, PredictedMetricDetail] = {}
                for name, det in step.predictions.items():
                    _, _, lo, hi = TARGET_METRIC_SPEC[name]
                    hw90 = 0.5 * (det.ci90_high - det.ci90_low) * grow
                    hw50 = 0.5 * (det.ci50_high - det.ci50_low) * grow
                    inflated[name] = PredictedMetricDetail(
                        metric=name,
                        physics_mean=det.physics_mean,
                        learned_residual=det.learned_residual,
                        hybrid_mean=det.hybrid_mean,
                        ci50_low=max(lo, det.hybrid_mean - hw50),
                        ci50_high=min(hi, det.hybrid_mean + hw50),
                        ci90_low=max(lo, det.hybrid_mean - hw90),
                        ci90_high=min(hi, det.hybrid_mean + hw90),
                    )
                step = ForecastStep(
                    day=step.day,
                    epistemic_ood_score=step.epistemic_ood_score,
                    ood_warning=step.ood_warning,
                    predictions=inflated,
                    next_state=step.next_state,
                )
            steps.append(step)
            state = step.next_state
        return steps

    def adapt_online(
        self,
        prev_state: WorldState,
        iv: Intervention,
        observed_next_metrics: dict[str, float],
    ) -> dict[str, Any]:
        """Continual online learning step: update both residual weights (RLS/SGD) and ACI conformal bands."""
        prev_metrics = extract_target_vector(prev_state)
        _, phys_next = self._physics_step(prev_state, iv)
        res_pred, std_pred, _ = self.learner.predict_residuals(prev_metrics, iv)

        observed = {
            m: observed_value(m, observed_next_metrics[m])
            for m in self.conformal.states
            if observed_next_metrics.get(m) is not None
        }
        pred_next = {m: _clamp(phys_next[m] + res_pred[m], *TARGET_METRIC_SPEC[m][-2:]) for m in observed}
        obs_residuals = {m: value - phys_next[m] for m, value in observed.items()}
        covered = self.conformal.update_online(observed, pred_next, std_pred)
        self.learner.online_update(prev_metrics, iv, obs_residuals)
        return {
            "online_updates": self.learner.online_updates,
            "covered_90": covered,
            "mean_covered_90": round(sum(covered.values()) / len(covered), 4) if covered else None,
        }

    def to_checkpoint_dict(self) -> dict[str, Any]:
        """Export parameters, scalers and calibration scores. Keep personal fits local."""
        return {
            "schema_version": "1.0.0",
            "subject_pseudonym": self.subject_pseudonym,
            "saved_at": datetime.now(UTC).isoformat(),
            "backend": self.learner.backend_name,
            "learner": self.learner.to_dict(),
            "conformal": self.conformal.to_dict(),
            "training_summary": self.training_summary,
            "safety_notice": WORLD_MODEL_LEARN_NOTICE,
        }

    def save(self, path: str | Path) -> Path:
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(self.to_checkpoint_dict(), indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        return out_path

    @classmethod
    def load(
        cls,
        path: str | Path,
        *,
        registry: BioPluginRegistry | None = None,
    ) -> HybridWorldModelPredictor:
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        backend = str(raw.get("backend", "bayesian_rls"))
        if backend == "mlp_ensemble":
            learner: BayesianRidgeRLSResidualModel | EnsembleMLPResidualModel = (
                EnsembleMLPResidualModel.from_dict(raw["learner"])
            )
        else:
            learner = BayesianRidgeRLSResidualModel.from_dict(raw["learner"])
        conformal = AdaptiveConformalCalibrator.from_dict(raw["conformal"])
        return cls(
            learner=learner,
            conformal=conformal,
            registry=registry,
            subject_pseudonym=str(raw.get("subject_pseudonym", "SUBJ-LOCAL000001")),
            training_summary=dict(raw.get("training_summary", {})),
        )


class WorldModelTrainer:
    """Chronological walk-forward trainer for Hybrid Physics-Informed Human World Models."""

    def __init__(self, *, registry: BioPluginRegistry | None = None) -> None:
        self.registry = registry or BioPluginRegistry.with_builtin_pack(discover_external=False)
        self.orchestrator = self.registry.build_orchestrator()

    def _compute_physics_predictions(
        self,
        transitions: tuple[StateTransition, ...],
        subject_pseudonym: str,
    ) -> list[dict[str, float]]:
        out: list[dict[str, float]] = []
        base_ts = datetime.now(UTC)
        for tr in transitions:
            seed = apply_target_vector(
                WorldState(subject_pseudonym=subject_pseudonym, timestamp=base_ts),
                tr.state_metrics,
            )
            next_state, _ = self.orchestrator.step(seed, tr.intervention)
            out.append(extract_target_vector(next_state))
        return out

    def train(
        self,
        dataset: LongitudinalDataset,
        *,
        backend: str = "bayesian_rls",
        epochs: int = 75,
        lr: float = 0.025,
        seed: int = 42,
        target_alpha: float = 0.10,
    ) -> tuple[HybridWorldModelPredictor, TrainingReport]:
        """Train on chronological train split, calibrate conformal CI on cal split, evaluate on test."""
        if not 0 < target_alpha < 1:
            raise ValueError("Invalid interval miscoverage target")
        if backend == "mlp_ensemble" and (epochs < 1 or not math.isfinite(lr) or lr <= 0):
            raise ValueError("Positive training epochs and learning rate are required")
        split = dataset.split_chronological()

        counts = {
            metric: {
                label: sum(metric in tr.next_observed for tr in group)
                for label, group in (
                    ("train", split.train),
                    ("calibration", split.calibration),
                    ("test", split.test),
                )
            }
            for metric in TARGET_METRIC_NAMES
        }
        # No test outcomes determine which heads can be trained or calibrated.
        trained = tuple(m for m in TARGET_METRIC_NAMES if counts[m]["train"])
        metrics = tuple(m for m in trained if counts[m]["calibration"])
        if not metrics:
            raise ValueError("No measured metric in both training and calibration periods")
        train = tuple(tr for tr in split.train if tr.next_observed)
        phys_train = self._compute_physics_predictions(train, dataset.subject_pseudonym)
        phys_cal = self._compute_physics_predictions(split.calibration, dataset.subject_pseudonym)
        phys_test = self._compute_physics_predictions(split.test, dataset.subject_pseudonym)

        # 1. Fit trainable residual learner on chronological training split
        train_feats = [raw_state_action_features(tr.state_metrics, tr.intervention) for tr in train]
        train_residuals = {
            m: [
                tr.next_observed[m] - p[m] if m in tr.next_observed else None
                for tr, p in zip(train, phys_train)
            ]
            for m in trained
        }

        if backend == "mlp_ensemble":
            learner: BayesianRidgeRLSResidualModel | EnsembleMLPResidualModel = EnsembleMLPResidualModel(
                metrics=trained,
                seed=seed,
            )
            fit_diag = learner.fit(train_feats, train_residuals, epochs=epochs, lr=lr)
        elif backend == "bayesian_rls":
            learner = BayesianRidgeRLSResidualModel(metrics=trained)
            fit_diag = learner.fit(train_feats, train_residuals)
        else:
            raise ValueError(f"Unknown backend '{backend}'. Choose 'bayesian_rls' or 'mlp_ensemble'.")

        # With too few calibration observations the desired finite-sample
        # order statistic is unavailable. Flag the empirical maximum fallback.
        limits = {
            "limited_calibration": [
                m
                for m in metrics
                if math.ceil((min(200, counts[m]["calibration"]) + 1) * (1 - target_alpha))
                > min(200, counts[m]["calibration"])
            ],
            "assumed_action_days": {
                key: sum(key in tr.metadata.get("assumed_actions", ()) for tr in dataset.transitions)
                for key in ACTION_DEFAULTS
            },
            "skipped_calendar_steps": dataset.skipped_calendar_steps,
        }
        fit_diag.update(limits)

        # 2. Split Conformal Calibration on held-out calibration split
        conformal = AdaptiveConformalCalibrator(metrics, target_alpha=target_alpha)
        cal_abs_err: dict[str, list[float]] = {m: [] for m in metrics}
        cal_scales: dict[str, list[float]] = {m: [] for m in metrics}
        for tr, p in zip(split.calibration, phys_cal):
            r_hat, std_hat, _ = learner.predict_residuals(tr.state_metrics, tr.intervention)
            for m in metrics:
                if m not in tr.next_observed:
                    continue
                _, _, lo, hi = TARGET_METRIC_SPEC[m]
                pred = _clamp(p[m] + r_hat[m], lo, hi)
                cal_abs_err[m].append(abs(tr.next_observed[m] - pred))
                cal_scales[m].append(std_hat[m])
        conformal.calibrate(cal_abs_err, cal_scales)

        # 3. Evaluate on strictly unseen chronological future test split
        metric_evals: dict[str, MetricEvalSummary] = {}
        imp_list: list[float] = []
        cov_list: list[float] = []

        test_preds = [learner.predict_residuals(tr.state_metrics, tr.intervention) for tr in split.test]
        for m in metrics:
            n_test = counts[m]["test"]
            if not n_test:
                continue
            _, _, lo, hi = TARGET_METRIC_SPEC[m]
            base_abs = 0.0
            hyb_abs = 0.0
            base_sq = 0.0
            hyb_sq = 0.0
            hits = 0
            width_sum = 0.0
            for tr, p, (r_hat, std_hat, _) in zip(split.test, phys_test, test_preds):
                if m not in tr.next_observed:
                    continue
                obs = tr.next_observed[m]
                b_pred = p[m]
                h_pred = _clamp(p[m] + r_hat[m], lo, hi)
                iv_b = conformal.interval(m, h_pred, std_hat[m], phys_min=lo, phys_max=hi)

                eb = obs - b_pred
                eh = obs - h_pred
                base_abs += abs(eb)
                hyb_abs += abs(eh)
                base_sq += eb * eb
                hyb_sq += eh * eh
                if iv_b["ci90_low"] <= obs <= iv_b["ci90_high"]:
                    hits += 1
                width_sum += iv_b["ci90_high"] - iv_b["ci90_low"]

            b_mae = base_abs / n_test
            h_mae = hyb_abs / n_test
            b_rmse = math.sqrt(base_sq / n_test)
            h_rmse = math.sqrt(hyb_sq / n_test)
            if b_mae < 1e-3:
                imp_pct = 0.0
            else:
                imp_pct = max(-100.0, min(100.0, ((b_mae - h_mae) / b_mae) * 100.0))
                imp_list.append(imp_pct)
            cov_90 = hits / n_test
            cov_list.append(cov_90)
            metric_evals[m] = MetricEvalSummary(
                metric=m,
                baseline_mae=b_mae,
                hybrid_mae=h_mae,
                baseline_rmse=b_rmse,
                hybrid_rmse=h_rmse,
                mae_improvement_pct=imp_pct,
                empirical_coverage_90=cov_90,
                mean_ci90_width=width_sum / n_test,
                top_drivers=tuple(learner.top_drivers(m, top_k=3)),
            )

        trained_at = datetime.now(UTC).isoformat()
        report = TrainingReport(
            subject_pseudonym=dataset.subject_pseudonym,
            backend=backend,
            phenotype_label=dataset.phenotype_label,
            train_count=len(split.train),
            calibration_count=len(split.calibration),
            test_count=len(split.test),
            mean_mae_improvement_pct=sum(imp_list) / len(imp_list) if imp_list else None,
            mean_empirical_coverage_90=sum(cov_list) / len(cov_list) if cov_list else None,
            observation_counts=counts,
            metrics=metric_evals,
            fit_diagnostics=fit_diag,
            trained_at=trained_at,
        )
        predictor = HybridWorldModelPredictor(
            learner=learner,
            conformal=conformal,
            registry=self.registry,
            subject_pseudonym=dataset.subject_pseudonym,
            training_summary={
                **limits,
                "backend": backend,
                "phenotype_label": dataset.phenotype_label,
                "train_count": len(split.train),
                "test_count": len(split.test),
                "observation_counts": counts,
                "calibrated_metrics": list(metrics),
                "mean_mae_improvement_pct": round(report.mean_mae_improvement_pct, 2) if imp_list else None,
                "mean_empirical_coverage_90": round(report.mean_empirical_coverage_90, 4)
                if cov_list
                else None,
            },
        )
        return predictor, report
