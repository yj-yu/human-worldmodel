"""Pure-Python trainable residual World Model learners with epistemic uncertainty & safety governors.

Provides two Zero-Dependency, deterministic, physiologically bounded learners:
  1. `BayesianRidgeRLSResidualModel`: Exact closed-form L2-regularized posterior weights +
     posterior covariance + O(d^2) Sherman-Morrison Recursive Least Squares (RLS) online updates
     for continual daily adaptation as new wearable/CGM/lab data arrives.
  2. `EnsembleMLPResidualModel`: 3-member Deep Ensemble of 2-layer Tanh MLPs trained with
     AdamW + gradient clipping, producing epistemic uncertainty directly from ensemble spread.

Both learners predict bounded residual corrections r_theta(s_t, a_t) added onto the
mechanistic physics core f_phys(s_t, a_t). Bounds limit magnitude, not extrapolation error.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Any

from human_worldmodel.core.state import Intervention
from human_worldmodel.learning.dataset import TARGET_METRIC_NAMES

# Smooth physiological safety caps on learned daily residuals (prevents runaway OOD outputs)
RESIDUAL_SOFT_CAPS: dict[str, float] = {
    "fasting_glucose_mg_dl": 38.0,
    "postprandial_peak_glucose_mg_dl": 65.0,
    "resting_hr_bpm": 22.0,
    "hrv_rmssd_ms": 38.0,
    "systolic_bp_mmhg": 28.0,
    "diastolic_bp_mmhg": 18.0,
    "vo2max_ml_kg_min": 8.0,
    "muscle_fatigue_index": 0.45,
    "body_mass_kg": 2.5,
    "systemic_inflammation_index": 0.40,
}

FEATURE_NAMES: tuple[str, ...] = (
    "bias",
    "fasting_glucose_mg_dl",
    "postprandial_peak_glucose_mg_dl",
    "resting_hr_bpm",
    "hrv_rmssd_ms",
    "systolic_bp_mmhg",
    "muscle_fatigue_index",
    "systemic_inflammation_index",
    "exercise_minutes",
    "exercise_intensity",
    "resistance_load_bw",
    "sleep_hours",
    "carbohydrate_grams",
    "protein_grams",
    "stress_index",
    "x_exercise_load",
    "x_sleep_deficit",
    "x_carb_x_sleep_def",
    "x_stress_x_sleep_def",
)


def _soft_cap(value: float, cap: float) -> float:
    """Smooth bounded residual governor: cap * tanh(value / cap)."""
    if cap <= 0.0:
        return 0.0
    return cap * math.tanh(value / cap)


def raw_state_action_features(state_metrics: dict[str, float], iv: Intervention) -> list[float]:
    """Extract interpretable 19-dim biophysical feature vector from (s_t, a_t)."""
    sleep_def = max(0.0, 7.5 - float(iv.sleep_hours))
    ex_load = (float(iv.exercise_minutes) / 60.0) * float(iv.exercise_intensity)
    carb_excess = float(iv.carbohydrate_grams) - 180.0
    return [
        1.0,  # bias (unstandardized)
        float(state_metrics.get("fasting_glucose_mg_dl", 90.0)),
        float(state_metrics.get("postprandial_peak_glucose_mg_dl", 128.0)),
        float(state_metrics.get("resting_hr_bpm", 62.0)),
        float(state_metrics.get("hrv_rmssd_ms", 58.0)),
        float(state_metrics.get("systolic_bp_mmhg", 118.0)),
        float(state_metrics.get("muscle_fatigue_index", 0.25)),
        float(state_metrics.get("systemic_inflammation_index", 0.22)),
        float(iv.exercise_minutes),
        float(iv.exercise_intensity),
        float(iv.resistance_load_bw),
        float(iv.sleep_hours),
        float(iv.carbohydrate_grams),
        float(iv.protein_grams),
        float(iv.stress_index),
        ex_load,
        sleep_def,
        carb_excess * sleep_def,
        float(iv.stress_index) * sleep_def,
    ]


@dataclass
class FeatureStandardizer:
    """Z-score standardizer keeping index 0 (bias=1.0) untouched."""

    means: list[float]
    stds: list[float]

    @classmethod
    def fit(cls, rows: list[list[float]]) -> FeatureStandardizer:
        if not rows:
            d = len(FEATURE_NAMES)
            return cls([0.0] * d, [1.0] * d)
        d = len(rows[0])
        n = float(len(rows))
        means = [0.0] * d
        stds = [1.0] * d
        for j in range(1, d):
            mu = sum(r[j] for r in rows) / n
            var = sum((r[j] - mu) ** 2 for r in rows) / max(1.0, n - 1.0)
            means[j] = mu
            stds[j] = math.sqrt(var) if var > 1e-8 else 1.0
        return cls(means=means, stds=stds)

    def transform(self, raw_vec: list[float]) -> list[float]:
        out = [1.0]
        for j in range(1, len(raw_vec)):
            z = (raw_vec[j] - self.means[j]) / self.stds[j]
            out.append(max(-6.0, min(6.0, z)))
        return out

    def to_dict(self) -> dict[str, Any]:
        return {
            "means": [round(m, 6) for m in self.means],
            "stds": [round(s, 6) for s in self.stds],
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> FeatureStandardizer:
        return cls(
            means=[float(x) for x in data["means"]],
            stds=[float(x) for x in data["stds"]],
        )


def _invert_spd_matrix(mat: list[list[float]]) -> list[list[float]]:
    """Invert a symmetric positive-definite matrix via Gauss-Jordan with partial pivoting."""
    n = len(mat)
    aug = [list(mat[i]) + [1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]
    for col in range(n):
        pivot_row = max(range(col, n), key=lambda r: abs(aug[r][col]))
        if abs(aug[pivot_row][col]) < 1e-12:
            aug[pivot_row][col] = 1e-9
        if pivot_row != col:
            aug[col], aug[pivot_row] = aug[pivot_row], aug[col]
        piv = aug[col][col]
        inv_piv = 1.0 / piv
        row_c = aug[col]
        for k in range(2 * n):
            row_c[k] *= inv_piv
        for r in range(n):
            if r == col:
                continue
            factor = aug[r][col]
            if abs(factor) < 1e-15:
                continue
            row_r = aug[r]
            for k in range(2 * n):
                row_r[k] -= factor * row_c[k]
    return [row[n:] for row in aug]


class BayesianRidgeRLSResidualModel:
    """Closed-form Bayesian Ridge + online Sherman-Morrison RLS residual World Model."""

    backend_name: str = "bayesian_rls"

    def __init__(
        self,
        *,
        metrics: tuple[str, ...] = TARGET_METRIC_NAMES,
        ridge_lambda: float = 3.0,
        forgetting_factor: float = 0.992,
    ) -> None:
        self.metrics = tuple(metrics)
        self.ridge_lambda = float(ridge_lambda)
        self.forgetting_factor = float(forgetting_factor)
        self.standardizer = FeatureStandardizer([0.0] * len(FEATURE_NAMES), [1.0] * len(FEATURE_NAMES))
        d = len(FEATURE_NAMES)
        self.weights: dict[str, list[float]] = {m: [0.0] * d for m in self.metrics}
        self.p_cov: list[list[float]] = [
            [(1.0 / self.ridge_lambda) if i == j else 0.0 for j in range(d)] for i in range(d)
        ]
        # Distinct observation masks have distinct information matrices.
        # Equal matrices may share storage, updates always replace a matrix.
        self._covariance = {m: self.p_cov for m in self.metrics}
        self.noise_var: dict[str, float] = {m: 1.0 for m in self.metrics}
        self.training_samples: int = 0
        self.online_updates: int = 0

    def fit(
        self,
        raw_features: list[list[float]],
        residuals_by_metric: dict[str, list[float | None]],
    ) -> dict[str, Any]:
        """Exact closed-form Bayesian Ridge fit across all physiological target metrics."""
        if not raw_features:
            raise ValueError("Cannot fit BayesianRidgeRLSResidualModel on empty feature set.")
        self.standardizer = FeatureStandardizer.fit(raw_features)
        xs = [self.standardizer.transform(r) for r in raw_features]
        n = len(xs)
        d = len(xs[0])

        train_mse: dict[str, float] = {}
        covariances: dict[tuple[int, ...], list[list[float]]] = {}
        for m in self.metrics:
            ys = residuals_by_metric[m]
            if len(ys) != n:
                raise ValueError("Mismatched target count")
            indices = tuple(i for i, y in enumerate(ys) if y is not None)
            if not indices:
                raise ValueError(f"No observed residuals for {m}")
            if indices not in covariances:
                # A row without a target contributes to neither X'X nor X'y.
                gram = [[0.0] * d for _ in range(d)]
                for k in indices:
                    x = xs[k]
                    for i, row in enumerate(gram):
                        for j in range(d):
                            row[j] += x[i] * x[j]
                gram[0][0] += 0.05
                for i in range(1, d):
                    gram[i][i] += self.ridge_lambda
                covariances[indices] = _invert_spd_matrix(gram)
            cov = self._covariance[m] = covariances[indices]
            pairs = [(x, y) for x, y in zip(xs, ys) if y is not None]
            xty = [sum(x[i] * y for x, y in pairs) for i in range(d)]
            w = [sum(row[j] * xty[j] for j in range(d)) for row in cov]
            self.weights[m] = w
            sse = 0.0
            for x, y in pairs:
                pred = sum(w[i] * x[i] for i in range(d))
                sse += (y - pred) ** 2
            count = len(pairs)
            dof = max(1.0, count - min(d * 0.4, count - 1.0))
            self.noise_var[m] = max(1e-4, sse / dof)
            train_mse[m] = sse / count
        self.p_cov = self._covariance[self.metrics[0]]
        self.training_samples = n
        return {"samples": n, "train_mse": train_mse}

    def predict_residuals(
        self,
        state_metrics: dict[str, float],
        iv: Intervention,
    ) -> tuple[dict[str, float], dict[str, float], float]:
        """Return bounded residuals, predictive scales and worst-case leverage."""
        x = self.standardizer.transform(raw_state_action_features(state_metrics, iv))
        d = len(x)
        leverage: dict[int, float] = {}
        res_out: dict[str, float] = {}
        std_out: dict[str, float] = {}
        for m in self.metrics:
            cov = self._covariance[m]
            key = id(cov)
            if key not in leverage:
                px = [sum(row[j] * x[j] for j in range(d)) for row in cov]
                leverage[key] = max(0.0, sum(x[i] * px[i] for i in range(d)))
            w = self.weights[m]
            raw_r = sum(w[i] * x[i] for i in range(d))
            res_out[m] = _soft_cap(raw_r, RESIDUAL_SOFT_CAPS.get(m, 25.0))
            pred_var = self.noise_var[m] * (1.0 + leverage[key])
            std_out[m] = math.sqrt(max(1e-6, pred_var))
        return res_out, std_out, max(leverage.values(), default=0.0)

    def online_update(
        self,
        state_metrics: dict[str, float],
        iv: Intervention,
        observed_residuals: dict[str, float],
    ) -> None:
        """Apply Sherman-Morrison updates only to observed outputs."""
        x = self.standardizer.transform(raw_state_action_features(state_metrics, iv))
        d = len(x)
        lam = self.forgetting_factor
        updated = False
        for m in self.metrics:
            if m not in observed_residuals:
                continue
            updated = True
            cov = self._covariance[m]
            px = [sum(row[j] * x[j] for j in range(d)) for row in cov]
            denom = lam + sum(x[i] * px[i] for i in range(d))
            gain = [p / denom for p in px]
            w = self.weights[m]
            pred = sum(w[i] * x[i] for i in range(d))
            err = float(observed_residuals[m]) - pred
            for i in range(d):
                w[i] += gain[i] * err
            self.noise_var[m] = max(1e-4, 0.94 * self.noise_var[m] + 0.06 * (err * err))
            new_p = [[0.0] * d for _ in range(d)]
            for i in range(d):
                for j in range(i + 1):
                    entry = (cov[i][j] + cov[j][i]) * 0.5 - px[i] * px[j] / denom
                    new_p[i][j] = new_p[j][i] = entry / lam
            self._covariance[m] = new_p
        if updated:
            self.p_cov = self._covariance[self.metrics[0]]
            self.online_updates += 1

    def top_drivers(self, metric: str, top_k: int = 4) -> list[dict[str, Any]]:
        """Return top standardized feature attributions learned for a target metric."""
        w = self.weights.get(metric, [])
        items = [
            {"feature": FEATURE_NAMES[i], "weight": round(w[i], 4)}
            for i in range(1, min(len(w), len(FEATURE_NAMES)))
        ]
        items.sort(key=lambda r: abs(r["weight"]), reverse=True)
        return items[:top_k]

    def to_dict(self) -> dict[str, Any]:
        return {
            "backend_name": self.backend_name,
            "metrics": list(self.metrics),
            "ridge_lambda": self.ridge_lambda,
            "forgetting_factor": self.forgetting_factor,
            "standardizer": self.standardizer.to_dict(),
            "weights": {m: [round(v, 6) for v in w] for m, w in self.weights.items()},
            "p_cov": [[round(v, 7) for v in row] for row in self.p_cov],
            "metric_covariances": {
                k: [[round(v, 7) for v in row] for row in cov]
                for k, cov in self._covariance.items()
                if cov != self.p_cov
            },
            "noise_var": {m: round(v, 6) for m, v in self.noise_var.items()},
            "training_samples": self.training_samples,
            "online_updates": self.online_updates,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> BayesianRidgeRLSResidualModel:
        model = cls(
            metrics=tuple(data["metrics"]),
            ridge_lambda=float(data.get("ridge_lambda", 3.0)),
            forgetting_factor=float(data.get("forgetting_factor", 0.992)),
        )
        model.standardizer = FeatureStandardizer.from_dict(data["standardizer"])
        model.weights = {m: [float(v) for v in w] for m, w in data["weights"].items()}
        model.p_cov = [[float(v) for v in row] for row in data["p_cov"]]
        model._covariance = {m: model.p_cov for m in model.metrics}
        for m, cov in data.get("metric_covariances", {}).items():
            model._covariance[m] = [[float(v) for v in row] for row in cov]
        model.noise_var = {m: float(v) for m, v in data["noise_var"].items()}
        model.training_samples = int(data.get("training_samples", 0))
        model.online_updates = int(data.get("online_updates", 0))
        return model


class _TinyMLP:
    """Single 2-layer Tanh neural network trained with AdamW in pure Python."""

    def __init__(self, d_in: int, d_hidden: int, d_out: int, seed: int) -> None:
        rng = random.Random(seed)
        self.d_in = d_in
        self.d_hidden = d_hidden
        self.d_out = d_out
        scale1 = math.sqrt(2.0 / (d_in + d_hidden))
        scale2 = math.sqrt(2.0 / (d_hidden + d_out)) * 0.35
        self.w1 = [[rng.gauss(0.0, scale1) for _ in range(d_in)] for _ in range(d_hidden)]
        self.b1 = [0.0] * d_hidden
        self.w2 = [[rng.gauss(0.0, scale2) for _ in range(d_hidden)] for _ in range(d_out)]
        self.b2 = [0.0] * d_out

    def forward(self, x: list[float]) -> tuple[list[float], list[float]]:
        h = [
            math.tanh(sum(self.w1[j][i] * x[i] for i in range(self.d_in)) + self.b1[j])
            for j in range(self.d_hidden)
        ]
        y = [sum(self.w2[k][j] * h[j] for j in range(self.d_hidden)) + self.b2[k] for k in range(self.d_out)]
        return h, y

    def fit_adamw(
        self,
        xs: list[list[float]],
        ys_norm: list[list[float | None]],
        *,
        epochs: int = 75,
        lr: float = 0.025,
        weight_decay: float = 0.015,
    ) -> list[float]:
        counts = [sum(row[k] is not None for row in ys_norm) for k in range(self.d_out)]
        if not sum(counts):
            raise ValueError("No observations for network update")
        beta1, beta2, eps = 0.9, 0.999, 1e-8
        mw1 = [[0.0] * self.d_in for _ in range(self.d_hidden)]
        vw1 = [[0.0] * self.d_in for _ in range(self.d_hidden)]
        mb1, vb1 = [0.0] * self.d_hidden, [0.0] * self.d_hidden
        mw2 = [[0.0] * self.d_hidden for _ in range(self.d_out)]
        vw2 = [[0.0] * self.d_hidden for _ in range(self.d_out)]
        mb2, vb2 = [0.0] * self.d_out, [0.0] * self.d_out

        loss_curve: list[float] = []
        for ep in range(1, epochs + 1):
            gw1 = [[0.0] * self.d_in for _ in range(self.d_hidden)]
            gb1 = [0.0] * self.d_hidden
            gw2 = [[0.0] * self.d_hidden for _ in range(self.d_out)]
            gb2 = [0.0] * self.d_out
            total_loss = 0.0

            for x, y_true in zip(xs, ys_norm):
                h, y_pred = self.forward(x)
                dy = [0.0] * self.d_out
                for k in range(self.d_out):
                    target = y_true[k]
                    if target is None:
                        continue
                    err = y_pred[k] - target
                    total_loss += err * err
                    # Smooth Huber-like clipping for robustness to lab outliers
                    dy[k] = max(-2.5, min(2.5, 2.0 * err / counts[k]))
                    gb2[k] += dy[k]
                    for j in range(self.d_hidden):
                        gw2[k][j] += dy[k] * h[j]

                for j in range(self.d_hidden):
                    dh = sum(self.w2[k][j] * dy[k] for k in range(self.d_out)) * (1.0 - h[j] * h[j])
                    gb1[j] += dh
                    for i in range(self.d_in):
                        gw1[j][i] += dh * x[i]

            loss_curve.append(total_loss / sum(counts))
            bc1 = 1.0 - beta1**ep
            bc2 = 1.0 - beta2**ep

            for k in range(self.d_out):
                if not counts[k]:
                    continue
                mb2[k] = beta1 * mb2[k] + (1.0 - beta1) * gb2[k]
                vb2[k] = beta2 * vb2[k] + (1.0 - beta2) * gb2[k] * gb2[k]
                self.b2[k] -= lr * (mb2[k] / bc1) / (math.sqrt(vb2[k] / bc2) + eps)
                for j in range(self.d_hidden):
                    g = gw2[k][j]
                    mw2[k][j] = beta1 * mw2[k][j] + (1.0 - beta1) * g
                    vw2[k][j] = beta2 * vw2[k][j] + (1.0 - beta2) * g * g
                    self.w2[k][j] -= lr * (
                        (mw2[k][j] / bc1) / (math.sqrt(vw2[k][j] / bc2) + eps) + weight_decay * self.w2[k][j]
                    )

            for j in range(self.d_hidden):
                mb1[j] = beta1 * mb1[j] + (1.0 - beta1) * gb1[j]
                vb1[j] = beta2 * vb1[j] + (1.0 - beta2) * gb1[j] * gb1[j]
                self.b1[j] -= lr * (mb1[j] / bc1) / (math.sqrt(vb1[j] / bc2) + eps)
                for i in range(self.d_in):
                    g = gw1[j][i]
                    mw1[j][i] = beta1 * mw1[j][i] + (1.0 - beta1) * g
                    vw1[j][i] = beta2 * vw1[j][i] + (1.0 - beta2) * g * g
                    self.w1[j][i] -= lr * (
                        (mw1[j][i] / bc1) / (math.sqrt(vw1[j][i] / bc2) + eps) + weight_decay * self.w1[j][i]
                    )

        return loss_curve

    def to_dict(self) -> dict[str, Any]:
        return {
            "d_in": self.d_in,
            "d_hidden": self.d_hidden,
            "d_out": self.d_out,
            "w1": [[round(v, 6) for v in row] for row in self.w1],
            "b1": [round(v, 6) for v in self.b1],
            "w2": [[round(v, 6) for v in row] for row in self.w2],
            "b2": [round(v, 6) for v in self.b2],
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> _TinyMLP:
        net = cls(int(data["d_in"]), int(data["d_hidden"]), int(data["d_out"]), seed=0)
        net.w1 = [[float(v) for v in row] for row in data["w1"]]
        net.b1 = [float(v) for v in data["b1"]]
        net.w2 = [[float(v) for v in row] for row in data["w2"]]
        net.b2 = [float(v) for v in data["b2"]]
        return net


class EnsembleMLPResidualModel:
    """3-member Deep Ensemble of pure-Python AdamW residual MLPs with epistemic disagreement."""

    backend_name: str = "mlp_ensemble"

    def __init__(
        self,
        *,
        metrics: tuple[str, ...] = TARGET_METRIC_NAMES,
        hidden_dim: int = 16,
        n_members: int = 3,
        seed: int = 42,
    ) -> None:
        self.metrics = tuple(metrics)
        self.hidden_dim = int(hidden_dim)
        self.n_members = max(2, int(n_members))
        self.seed = int(seed)
        self.standardizer = FeatureStandardizer([0.0] * len(FEATURE_NAMES), [1.0] * len(FEATURE_NAMES))
        self.y_scales: dict[str, float] = {m: 1.0 for m in self.metrics}
        self.noise_var: dict[str, float] = {m: 1.0 for m in self.metrics}
        self.members: list[_TinyMLP] = []
        self.loss_history: list[float] = []
        self.training_samples: int = 0
        self.online_updates: int = 0

    def fit(
        self,
        raw_features: list[list[float]],
        residuals_by_metric: dict[str, list[float | None]],
        *,
        epochs: int = 75,
        lr: float = 0.025,
    ) -> dict[str, Any]:
        self.standardizer = FeatureStandardizer.fit(raw_features)
        xs = [self.standardizer.transform(r) for r in raw_features]
        n = len(xs)
        d_in = len(xs[0])
        d_out = len(self.metrics)

        for m in self.metrics:
            ys = [y for y in residuals_by_metric[m] if y is not None]
            if not ys or len(residuals_by_metric[m]) != n:
                raise ValueError(f"Missing or misaligned targets for {m}")
            rms = math.sqrt(sum(v * v for v in ys) / len(ys))
            self.y_scales[m] = max(0.05, rms)

        ys_norm = [
            [
                None if (y := residuals_by_metric[m][idx]) is None else y / self.y_scales[m]
                for m in self.metrics
            ]
            for idx in range(n)
        ]

        self.members = []
        curves: list[list[float]] = []
        for k in range(self.n_members):
            net = _TinyMLP(d_in, self.hidden_dim, d_out, seed=self.seed + 101 * k)
            curves.append(net.fit_adamw(xs, ys_norm, epochs=epochs, lr=lr))
            self.members.append(net)

        self.loss_history = [sum(c[ep] for c in curves) / self.n_members for ep in range(len(curves[0]))]
        # Estimate aleatoric variance per metric
        for m_idx, m in enumerate(self.metrics):
            sse = 0.0
            observed = 0
            for x, target in zip(xs, residuals_by_metric[m]):
                if target is None:
                    continue
                observed += 1
                pred_m = sum(net.forward(x)[1][m_idx] for net in self.members) / self.n_members
                err = target - pred_m * self.y_scales[m]
                sse += err * err
            self.noise_var[m] = max(1e-4, sse / observed)

        self.training_samples = n
        return {
            "samples": n,
            "initial_loss": round(self.loss_history[0], 5),
            "final_loss": round(self.loss_history[-1], 5),
            "loss_history": [round(v, 5) for v in self.loss_history[:: max(1, len(self.loss_history) // 15)]],
        }

    def predict_residuals(
        self,
        state_metrics: dict[str, float],
        iv: Intervention,
    ) -> tuple[dict[str, float], dict[str, float], float]:
        x = self.standardizer.transform(raw_state_action_features(state_metrics, iv))
        member_preds = [net.forward(x)[1] for net in self.members]
        res_out: dict[str, float] = {}
        std_out: dict[str, float] = {}
        epi_ratios: list[float] = []

        for m_idx, m in enumerate(self.metrics):
            vals = [p[m_idx] * self.y_scales[m] for p in member_preds]
            mean_v = sum(vals) / len(vals)
            epi_var = sum((v - mean_v) ** 2 for v in vals) / max(1, len(vals) - 1)
            res_out[m] = _soft_cap(mean_v, RESIDUAL_SOFT_CAPS.get(m, 25.0))
            std_out[m] = math.sqrt(max(1e-6, self.noise_var[m] + epi_var))
            epi_ratios.append(epi_var / max(1e-4, self.noise_var[m]))

        leverage = sum(epi_ratios) / max(1, len(epi_ratios))
        return res_out, std_out, leverage

    def online_update(
        self,
        state_metrics: dict[str, float],
        iv: Intervention,
        observed_residuals: dict[str, float],
        *,
        lr: float = 0.008,
    ) -> None:
        """One gradient-descent adaptation step across all ensemble members."""
        x = self.standardizer.transform(raw_state_action_features(state_metrics, iv))
        if not observed_residuals.keys() & set(self.metrics):
            return
        y_norm = [
            observed_residuals[m] / self.y_scales[m] if m in observed_residuals else None
            for m in self.metrics
        ]
        for net in self.members:
            net.fit_adamw([x], [y_norm], epochs=2, lr=lr, weight_decay=0.005)
        self.online_updates += 1

    def top_drivers(self, metric: str, top_k: int = 4) -> list[dict[str, Any]]:
        """Approximate input saliency via first-layer-to-output weight product across ensemble."""
        if metric not in self.metrics or not self.members:
            return []
        m_idx = self.metrics.index(metric)
        d_in = len(FEATURE_NAMES)
        scores = [0.0] * d_in
        for net in self.members:
            for i in range(1, d_in):
                eff = sum(net.w2[m_idx][j] * net.w1[j][i] for j in range(net.d_hidden))
                scores[i] += eff / len(self.members)
        items = [
            {"feature": FEATURE_NAMES[i], "weight": round(scores[i] * self.y_scales[metric], 4)}
            for i in range(1, d_in)
        ]
        items.sort(key=lambda r: abs(r["weight"]), reverse=True)
        return items[:top_k]

    def to_dict(self) -> dict[str, Any]:
        return {
            "backend_name": self.backend_name,
            "metrics": list(self.metrics),
            "hidden_dim": self.hidden_dim,
            "n_members": self.n_members,
            "seed": self.seed,
            "standardizer": self.standardizer.to_dict(),
            "y_scales": {m: round(v, 6) for m, v in self.y_scales.items()},
            "noise_var": {m: round(v, 6) for m, v in self.noise_var.items()},
            "members": [net.to_dict() for net in self.members],
            "loss_history": [round(v, 5) for v in self.loss_history[-25:]],
            "training_samples": self.training_samples,
            "online_updates": self.online_updates,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> EnsembleMLPResidualModel:
        model = cls(
            metrics=tuple(data["metrics"]),
            hidden_dim=int(data.get("hidden_dim", 16)),
            n_members=int(data.get("n_members", 3)),
            seed=int(data.get("seed", 42)),
        )
        model.standardizer = FeatureStandardizer.from_dict(data["standardizer"])
        model.y_scales = {m: float(v) for m, v in data["y_scales"].items()}
        model.noise_var = {m: float(v) for m, v in data["noise_var"].items()}
        model.members = [_TinyMLP.from_dict(m) for m in data["members"]]
        model.loss_history = [float(v) for v in data.get("loss_history", [])]
        model.training_samples = int(data.get("training_samples", 0))
        model.online_updates = int(data.get("online_updates", 0))
        return model
