"""Distribution-free Split & Adaptive Conformal Prediction (ACI) for Human Digital Twins.

Implements finite-sample prediction interval calibration (Vovk et al.; Gibbs & Candès 2021)
over standardized residuals |y - y_hat| / sigma_hat, with online adaptive alpha updates
to preserve empirical coverage even under physiological drift.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any


def _conformal_quantile(scores: list[float], alpha: float) -> float:
    """Exact finite-sample split conformal quantile: ceil((n + 1)(1 - alpha)) / n."""
    if not scores:
        return 1.96
    ordered = sorted(float(s) for s in scores)
    n = len(ordered)
    rank = math.ceil((n + 1) * (1.0 - alpha))
    idx = max(0, min(n - 1, rank - 1))
    return ordered[idx]


@dataclass
class MetricConformalState:
    """Conformal quantile & online ACI tracker for one physiological metric."""

    metric: str
    target_alpha: float = 0.10  # 90% nominal coverage
    adaptive_alpha: float = 0.10
    step_size_gamma: float = 0.025
    q_90: float = 1.96
    q_50: float = 0.80
    calibration_scores: list[float] = None  # type: ignore[assignment]
    online_hits: int = 0
    online_total: int = 0

    def __post_init__(self) -> None:
        if self.calibration_scores is None:
            self.calibration_scores = []

    def fit(self, abs_residuals: list[float], scale_estimates: list[float] | None = None) -> None:
        """Calibrate finite-sample normalized nonconformity quantiles from held-out residuals."""
        scores: list[float] = []
        for idx, res in enumerate(abs_residuals):
            sc = 1.0 if scale_estimates is None else max(1e-4, float(scale_estimates[idx]))
            scores.append(abs(float(res)) / sc)
        self.calibration_scores = scores[-200:]  # bounded rolling window
        self.adaptive_alpha = self.target_alpha
        self.q_90 = max(1e-4, _conformal_quantile(self.calibration_scores, self.target_alpha))
        self.q_50 = max(1e-4, _conformal_quantile(self.calibration_scores, 0.50))

    def predict_interval(
        self,
        point_pred: float,
        scale_estimate: float = 1.0,
        *,
        phys_min: float | None = None,
        phys_max: float | None = None,
    ) -> dict[str, float]:
        """Return calibrated 50% and 90% finite-sample conformal intervals."""
        sc = max(1e-4, float(scale_estimate))
        hw90 = self.q_90 * sc
        hw50 = min(hw90, self.q_50 * sc)
        lo90, hi90 = point_pred - hw90, point_pred + hw90
        lo50, hi50 = point_pred - hw50, point_pred + hw50
        if phys_min is not None:
            lo90 = max(phys_min, lo90)
            lo50 = max(phys_min, lo50)
        if phys_max is not None:
            hi90 = min(phys_max, hi90)
            hi50 = min(phys_max, hi50)
        return {
            "ci50_low": lo50,
            "ci50_high": hi50,
            "ci90_low": lo90,
            "ci90_high": hi90,
            "half_width_90": 0.5 * (hi90 - lo90),
        }

    def update_online(self, observed: float, point_pred: float, scale_estimate: float = 1.0) -> bool:
        """Gibbs & Candès Adaptive Conformal Inference (ACI) online step.

        Returns True if `observed` fell inside the 90% interval before updating.
        """
        sc = max(1e-4, float(scale_estimate))
        score = abs(float(observed) - float(point_pred)) / sc
        covered = score <= self.q_90
        err = 0.0 if covered else 1.0
        self.online_total += 1
        if covered:
            self.online_hits += 1

        # ACI update: tighten alpha if miscovered (widening interval), relax if covered
        self.adaptive_alpha = max(
            0.01,
            min(0.45, self.adaptive_alpha + self.step_size_gamma * (self.target_alpha - err)),
        )
        self.calibration_scores.append(score)
        if len(self.calibration_scores) > 200:
            self.calibration_scores = self.calibration_scores[-200:]
        self.q_90 = max(1e-4, _conformal_quantile(self.calibration_scores, self.adaptive_alpha))
        self.q_50 = max(1e-4, _conformal_quantile(self.calibration_scores, 0.50))
        return covered

    def to_dict(self) -> dict[str, Any]:
        return {
            "metric": self.metric,
            "target_alpha": self.target_alpha,
            "adaptive_alpha": round(self.adaptive_alpha, 4),
            "step_size_gamma": self.step_size_gamma,
            "q_90": round(self.q_90, 5),
            "q_50": round(self.q_50, 5),
            "calibration_scores": [round(s, 5) for s in self.calibration_scores[-80:]],
            "online_hits": self.online_hits,
            "online_total": self.online_total,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "MetricConformalState":
        return cls(
            metric=str(data["metric"]),
            target_alpha=float(data.get("target_alpha", 0.10)),
            adaptive_alpha=float(data.get("adaptive_alpha", 0.10)),
            step_size_gamma=float(data.get("step_size_gamma", 0.025)),
            q_90=float(data.get("q_90", 1.96)),
            q_50=float(data.get("q_50", 0.80)),
            calibration_scores=[float(x) for x in data.get("calibration_scores", [])],
            online_hits=int(data.get("online_hits", 0)),
            online_total=int(data.get("online_total", 0)),
        )


class AdaptiveConformalCalibrator:
    """Multi-metric Split & Adaptive Conformal Prediction manager."""

    def __init__(self, metrics: tuple[str, ...], target_alpha: float = 0.10) -> None:
        self.target_alpha = float(target_alpha)
        self.states: dict[str, MetricConformalState] = {
            m: MetricConformalState(metric=m, target_alpha=self.target_alpha, adaptive_alpha=self.target_alpha)
            for m in metrics
        }

    def calibrate(
        self,
        abs_residuals_by_metric: dict[str, list[float]],
        scales_by_metric: dict[str, list[float]] | None = None,
    ) -> None:
        for m, st in self.states.items():
            res = abs_residuals_by_metric.get(m, [])
            sc = None if scales_by_metric is None else scales_by_metric.get(m)
            if res:
                st.fit(res, sc)

    def interval(
        self,
        metric: str,
        point_pred: float,
        scale_estimate: float = 1.0,
        *,
        phys_min: float | None = None,
        phys_max: float | None = None,
    ) -> dict[str, float]:
        st = self.states.get(metric)
        if st is None:
            hw = 1.96 * max(1e-4, scale_estimate)
            return {
                "ci50_low": point_pred - 0.4 * hw,
                "ci50_high": point_pred + 0.4 * hw,
                "ci90_low": point_pred - hw,
                "ci90_high": point_pred + hw,
                "half_width_90": hw,
            }
        return st.predict_interval(point_pred, scale_estimate, phys_min=phys_min, phys_max=phys_max)

    def update_online(
        self,
        observed_by_metric: dict[str, float],
        pred_by_metric: dict[str, float],
        scales_by_metric: dict[str, float] | None = None,
    ) -> dict[str, bool]:
        cov: dict[str, bool] = {}
        for m, st in self.states.items():
            if m in observed_by_metric and m in pred_by_metric:
                sc = 1.0 if scales_by_metric is None else scales_by_metric.get(m, 1.0)
                cov[m] = st.update_online(observed_by_metric[m], pred_by_metric[m], sc)
        return cov

    def to_dict(self) -> dict[str, Any]:
        return {
            "target_alpha": self.target_alpha,
            "states": {m: st.to_dict() for m, st in self.states.items()},
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "AdaptiveConformalCalibrator":
        states_raw = data.get("states", {})
        cal = cls(tuple(states_raw.keys()), target_alpha=float(data.get("target_alpha", 0.10)))
        for m, raw in states_raw.items():
            cal.states[m] = MetricConformalState.from_dict(raw)
        return cal
