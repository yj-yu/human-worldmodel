"""Kalman/Bayesian State-Parameter Assimilation, ALARA Info-Gain, Drift Detection & Clinical Escalation."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import math
import random
from typing import TYPE_CHECKING, Any, Sequence

from human_worldmodel.coupling.numerics import (
    Z50,
    Z90,
    Z95,
    cholesky,
    clamp,
    ensure_spd,
    is_psd,
    mat_add,
    mat_identity,
    mat_mul,
    mat_symmetrize,
    mat_trace,
    mat_transpose,
    mat_vec_mul,
)

if TYPE_CHECKING:
    from human_worldmodel.plugins.base import NormalizedObservation
    from human_worldmodel.plugins.registry import BioPluginRegistry

NON_DIAGNOSTIC_DISCLAIMER = (
    "Non-diagnostic research digital twin advisory only; this software does not diagnose, "
    "prescribe, or replace professional clinical evaluation or emergency medical care."
)

SNUH_CLINICIAN_REFERRAL = (
    "Immediate clinical consultation with your Seoul National University Hospital (SNUH) "
    "physician or emergency medical services takes priority over digital twin simulation."
)

# Exact 4-step recalibration protocol from docs/05-validation-and-safety.md
RECALIBRATION_CHECKLIST: tuple[str, ...] = (
    "1. Verify sensor calibration, measurement artifacts, and wear compliance",
    "2. Check missing intervention or confounder logs (infection, acute stress, medications, travel)",
    "3. Run online Bayesian/Kalman parameter recalibration on recent observations",
    "4. If structural shift (injury or rapid body-composition change) is suspected, schedule non-radiation anatomical/clinical review",
)

# Strict ALARA denylist — NEVER recommended for twin uncertainty reduction (docs/03, docs/05)
FORBIDDEN_IONIZING_MODALITIES: frozenset[str] = frozenset(
    {
        "ct",
        "ct_existing",
        "ct_scan",
        "whole_body_ct",
        "pet",
        "pet_ct",
        "xray",
        "x_ray",
        "fluoroscopy",
        "spect",
        "ionizing_radiation",
    }
)


@dataclass(frozen=True)
class ParameterPriorSpec:
    """Canonical specification for a tracked twin parameter in the Kalman filter state vector."""

    metric: str
    scale: str
    prior_mean: float
    epistemic_std: float        # Initial P_0 diagonal sqrt
    aleatoric_std: float        # Irreducible biological intra-day variability sqrt(R_bio)
    default_obs_std: float      # Default measurement noise when obs_std is omitted
    process_var_per_day: float  # Q(dt) diagonal drift rate per day
    min_val: float
    max_val: float
    plugin_id: str
    plugin_param: str


CANONICAL_PARAMETER_SPECS: tuple[ParameterPriorSpec, ...] = (
    ParameterPriorSpec("fasting_glucose_mg_dl", "physiology", 92.0, 7.0, 4.5, 3.0, 0.18, 45.0, 400.0, "bio.metabolic_hepatic", "baseline_fasting_glucose_mg_dl"),
    ParameterPriorSpec("hba1c_pct", "physiology", 5.3, 0.35, 0.12, 0.12, 0.0004, 3.8, 14.0, "bio.metabolic_hepatic", "hba1c_pct"),
    ParameterPriorSpec("insulin_sensitivity_index", "physiology", 1.0, 0.20, 0.08, 0.08, 0.0005, 0.25, 2.2, "bio.metabolic_hepatic", "insulin_sensitivity_index"),
    ParameterPriorSpec("liver_fat_pdff_pct", "physiology", 4.5, 3.0, 0.50, 0.60, 0.015, 0.5, 50.0, "bio.imaging_anatomy", "liver_fat_pdff_pct"),
    ParameterPriorSpec("resting_hr_bpm", "physiology", 58.0, 5.0, 3.0, 2.0, 0.12, 35.0, 120.0, "bio.cardiovascular", "baseline_rhr_bpm"),
    ParameterPriorSpec("hrv_rmssd_ms", "physiology", 65.0, 12.0, 8.0, 4.0, 0.80, 10.0, 190.0, "bio.cardiovascular", "baseline_hrv_ms"),
    ParameterPriorSpec("systolic_bp_mmhg", "physiology", 116.0, 8.0, 5.0, 3.5, 0.25, 75.0, 220.0, "bio.cardiovascular", "systolic_bp_mmhg"),
    ParameterPriorSpec("diastolic_bp_mmhg", "physiology", 74.0, 6.0, 3.5, 3.0, 0.14, 40.0, 140.0, "bio.cardiovascular", "diastolic_bp_mmhg"),
    ParameterPriorSpec("vo2max_ml_kg_min", "physiology", 44.0, 5.0, 1.5, 1.5, 0.04, 15.0, 90.0, "bio.cardiovascular", "vo2max_ml_kg_min"),
    ParameterPriorSpec("ldl_mg_dl", "physiology", 95.0, 20.0, 6.0, 6.0, 0.35, 25.0, 320.0, "bio.cardiovascular", "ldl_mg_dl"),
    ParameterPriorSpec("egfr_ml_min_173m2", "physiology", 102.0, 10.0, 4.0, 4.0, 0.05, 10.0, 160.0, "bio.respiratory_renal", "egfr_ml_min_173m2"),
    ParameterPriorSpec("spo2_pct", "physiology", 98.5, 0.8, 0.60, 0.50, 0.005, 70.0, 100.0, "bio.respiratory_renal", "spo2_baseline_pct"),
    ParameterPriorSpec("hs_crp_mg_l", "cellular", 0.9, 0.6, 0.35, 0.25, 0.01, 0.05, 50.0, "bio.genomics_virtual_cell", "baseline_hs_crp_mg_l"),
    ParameterPriorSpec("body_mass_kg", "musculoskeletal", 72.0, 4.0, 0.60, 0.40, 0.02, 30.0, 220.0, "bio.imaging_anatomy", "body_mass_kg"),
    ParameterPriorSpec("skeletal_muscle_mass_kg", "musculoskeletal", 33.0, 3.5, 0.40, 0.60, 0.008, 12.0, 80.0, "bio.imaging_anatomy", "skeletal_muscle_mass_kg"),
    ParameterPriorSpec("bone_density_t_score", "musculoskeletal", 0.2, 0.8, 0.10, 0.15, 0.0002, -4.5, 4.0, "bio.imaging_anatomy", "bone_density_t_score"),
    ParameterPriorSpec("sleep_efficiency", "neural", 0.88, 0.08, 0.05, 0.04, 0.0004, 0.4, 1.0, "bio.neural_brain", "baseline_sleep_efficiency"),
    ParameterPriorSpec("connectome_efficiency_index", "neural", 1.0, 0.15, 0.04, 0.04, 0.0002, 0.4, 1.6, "bio.neural_brain", "connectome_efficiency_index"),
)

METRIC_ALIASES: dict[str, str] = {
    "cgm_mean_glucose_mg_dl": "fasting_glucose_mg_dl",
    "baseline_fasting_glucose_mg_dl": "fasting_glucose_mg_dl",
    "baseline_rhr_bpm": "resting_hr_bpm",
    "baseline_hrv_ms": "hrv_rmssd_ms",
    "baseline_hs_crp_mg_l": "hs_crp_mg_l",
    "baseline_sleep_efficiency": "sleep_efficiency",
    "spo2_baseline_pct": "spo2_pct",
    "estimated_hba1c_pct": "hba1c_pct",
    "insulin_sensitivity_si": "insulin_sensitivity_index",
}

PRIOR_CORRELATIONS: dict[tuple[str, str], float] = {
    ("fasting_glucose_mg_dl", "hba1c_pct"): 0.55,
    ("fasting_glucose_mg_dl", "insulin_sensitivity_index"): -0.50,
    ("fasting_glucose_mg_dl", "liver_fat_pdff_pct"): 0.35,
    ("insulin_sensitivity_index", "liver_fat_pdff_pct"): -0.45,
    ("resting_hr_bpm", "hrv_rmssd_ms"): -0.50,
    ("resting_hr_bpm", "vo2max_ml_kg_min"): -0.40,
    ("systolic_bp_mmhg", "diastolic_bp_mmhg"): 0.55,
    ("body_mass_kg", "skeletal_muscle_mass_kg"): 0.50,
    ("skeletal_muscle_mass_kg", "bone_density_t_score"): 0.30,
    ("hrv_rmssd_ms", "sleep_efficiency"): 0.30,
    ("hs_crp_mg_l", "insulin_sensitivity_index"): -0.25,
}

# Strictly ALARA-compliant non-ionizing (or clinician-judged ultra-low DEXA) measurement candidates
_ALARA_CANDIDATE_MODALITIES: tuple[dict[str, Any], ...] = (
    {
        "modality": "cgm",
        "display_name": "Continuous Glucose Monitor (14-Day Patch)",
        "targets": (("fasting_glucose_mg_dl", 2.5), ("insulin_sensitivity_index", 0.08)),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation continuous glycemic profiling constraining glucose & insulin sensitivity.",
    },
    {
        "modality": "blood_lab",
        "display_name": "SNUH Venous Blood Biomarker Panel",
        "targets": (
            ("fasting_glucose_mg_dl", 3.0),
            ("hba1c_pct", 0.12),
            ("ldl_mg_dl", 6.0),
            ("egfr_ml_min_173m2", 4.0),
            ("hs_crp_mg_l", 0.25),
        ),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation metabolic, lipid, renal, and inflammatory biomarker calibration.",
    },
    {
        "modality": "wearable",
        "display_name": "Wearable Optical PPG / HRV / Sleep Tracker",
        "targets": (
            ("resting_hr_bpm", 2.0),
            ("hrv_rmssd_ms", 4.0),
            ("vo2max_ml_kg_min", 2.0),
            ("spo2_pct", 0.5),
            ("sleep_efficiency", 0.04),
        ),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation continuous autonomic, cardiopulmonary, and sleep efficiency calibration.",
    },
    {
        "modality": "mri",
        "display_name": "Non-Ionizing MRI (Hepatic PDFF / Muscle Volumetry / DTI)",
        "targets": (
            ("liver_fat_pdff_pct", 0.6),
            ("skeletal_muscle_mass_kg", 0.5),
            ("connectome_efficiency_index", 0.05),
        ),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation anatomical & hepatic fat MRI providing high-fidelity structural priors.",
    },
    {
        "modality": "dexa",
        "display_name": "Clinician-Judged Low-Dose DEXA Body Composition & BMD",
        "targets": (
            ("bone_density_t_score", 0.15),
            ("skeletal_muscle_mass_kg", 0.6),
            ("body_mass_kg", 0.4),
        ),
        "radiation_msv": 0.001,
        "rationale": "Ultra-low-dose (0.001 mSv) clinician-judged BMD & lean mass calibration per SNUH ALARA protocol.",
    },
    {
        "modality": "mocap",
        "display_name": "Markerless Optical Motion Capture (OpenCap)",
        "targets": (("skeletal_muscle_mass_kg", 1.2), ("vo2max_ml_kg_min", 2.5)),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation biomechanical kinematics & dynamic movement capacity estimation.",
    },
    {
        "modality": "semg",
        "display_name": "Surface Electromyography (sEMG) Neuromuscular Assessment",
        "targets": (("connectome_efficiency_index", 0.06), ("skeletal_muscle_mass_kg", 1.5)),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation peripheral motor-unit drive & bilateral activation symmetry measurement.",
    },
    {
        "modality": "microbiome",
        "display_name": "Gut Microbiome Metagenomic Sequencing",
        "targets": (("insulin_sensitivity_index", 0.10), ("hs_crp_mg_l", 0.35)),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation gut-metabolic and systemic inflammatory pathway modulation profiling.",
    },
    {
        "modality": "bp_cuff",
        "display_name": "Home Oscillometric Blood Pressure Monitor (Validated Cuff)",
        "targets": (("systolic_bp_mmhg", 3.5), ("diastolic_bp_mmhg", 3.0)),
        "radiation_msv": 0.0,
        "rationale": "Zero-radiation brachial oscillometric blood pressure calibration constraining arterial compliance & hypertension risk.",
    },
)


def _strip_scale_prefix(metric: str) -> str:
    text = str(metric).strip()
    if "." in text:
        return text.split(".", 1)[1]
    return text


def _is_finite_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def _parse_utc_dt(ts: str | None) -> datetime | None:
    if not ts or not isinstance(ts, str):
        return None
    raw = ts.strip()
    if not raw:
        return None
    if raw.endswith(("Z", "z")):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _joseph_scalar_cov_update(
    cov: list[list[float]],
    j: int,
    r_var: float,
) -> tuple[list[list[float]], list[float], float]:
    """Perform exact Joseph-form covariance update for scalar observation H = e_j^T.

    Returns (P_post, K, S) where:
      S = P[j][j] + R
      K_i = P[i][j] / S
      P_post = (I - K H) P (I - K H)^T + R (K K^T)
    """
    n = len(cov)
    s_var = float(cov[j][j]) + r_var
    if not math.isfinite(s_var) or s_var <= 0.0:
        raise ValueError(f"Non-positive innovation variance S={s_var}")
    k_vec = [float(cov[i][j]) / s_var for i in range(n)]

    # A = I - K H where H = e_j^T => A[i][col] = delta_{i,col} - K[i] * delta_{col,j}
    a_mat = [
        [(1.0 if i == col else 0.0) - (k_vec[i] if col == j else 0.0) for col in range(n)]
        for i in range(n)
    ]
    apa = mat_mul(mat_mul(a_mat, cov), mat_transpose(a_mat))
    rkkt = [[r_var * k_vec[i] * k_vec[col] for col in range(n)] for i in range(n)]
    p_joseph = mat_add(apa, rkkt)
    p_post = ensure_spd(mat_symmetrize(p_joseph))
    return p_post, k_vec, s_var


@dataclass(frozen=True)
class UncertaintyBreakdown:
    """Decomposed epistemic (reducible) vs aleatoric (irreducible) uncertainty with 50/90/95% CI."""

    metric: str
    mean: float
    epistemic_std: float
    aleatoric_std: float
    total_std: float
    ci50: tuple[float, float]
    ci90: tuple[float, float]
    ci95: tuple[float, float]
    epistemic_fraction: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "metric": self.metric,
            "mean": self.mean,
            "epistemic_std": self.epistemic_std,
            "aleatoric_std": self.aleatoric_std,
            "total_std": self.total_std,
            "ci50": [self.ci50[0], self.ci50[1]],
            "ci90": [self.ci90[0], self.ci90[1]],
            "ci95": [self.ci95[0], self.ci95[1]],
            "epistemic_fraction": self.epistemic_fraction,
        }


@dataclass(frozen=True)
class KalmanUpdateResult:
    """Diagnostic record of a single Joseph-form Kalman measurement update."""

    metric: str
    prior_mean: float
    posterior_mean: float
    prior_epistemic_std: float
    posterior_epistemic_std: float
    obs_value: float
    obs_std: float
    innovation: float
    innovation_std: float
    mahalanobis_distance: float
    kalman_gain_self: float
    trace_before: float
    trace_after: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "metric": self.metric,
            "prior_mean": self.prior_mean,
            "posterior_mean": self.posterior_mean,
            "prior_epistemic_std": self.prior_epistemic_std,
            "posterior_epistemic_std": self.posterior_epistemic_std,
            "obs_value": self.obs_value,
            "obs_std": self.obs_std,
            "innovation": self.innovation,
            "innovation_std": self.innovation_std,
            "mahalanobis_distance": self.mahalanobis_distance,
            "kalman_gain_self": self.kalman_gain_self,
            "trace_before": self.trace_before,
            "trace_after": self.trace_after,
        }


@dataclass(frozen=True)
class MeasurementRecommendation:
    """ALARA-compliant active information-gain recommendation for next measurements."""

    modality: str
    display_name: str
    expected_trace_reduction: float
    normalized_variance_reduction: float
    information_gain_nats: float
    target_metrics: tuple[str, ...]
    alara_compliant: bool
    radiation_msv: float
    rationale: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "modality": self.modality,
            "display_name": self.display_name,
            "expected_trace_reduction": self.expected_trace_reduction,
            "normalized_variance_reduction": self.normalized_variance_reduction,
            "information_gain_nats": self.information_gain_nats,
            "target_metrics": list(self.target_metrics),
            "alara_compliant": self.alara_compliant,
            "radiation_msv": self.radiation_msv,
            "rationale": self.rationale,
        }


@dataclass(frozen=True)
class DriftAlert:
    """Longitudinal VVUQ drift alert emitted on >= 3 consecutive 95% CI escapes (docs/05)."""

    flag: str
    metric: str
    consecutive_exceedances: int
    rolling_14d_mae: float
    ci95_half_width: float
    window_days: int
    latest_observed_at: str
    recalibration_checklist: tuple[str, ...] = RECALIBRATION_CHECKLIST
    disclaimer: str = NON_DIAGNOSTIC_DISCLAIMER

    def to_dict(self) -> dict[str, Any]:
        return {
            "flag": self.flag,
            "metric": self.metric,
            "consecutive_exceedances": self.consecutive_exceedances,
            "rolling_14d_mae": self.rolling_14d_mae,
            "ci95_half_width": self.ci95_half_width,
            "window_days": self.window_days,
            "latest_observed_at": self.latest_observed_at,
            "recalibration_checklist": list(self.recalibration_checklist),
            "disclaimer": self.disclaimer,
        }


class KalmanBayesianAssimilator:
    """Correlated multivariate Joseph-form Kalman/Bayesian state-parameter assimilator."""

    def __init__(
        self,
        specs: Sequence[ParameterPriorSpec] = CANONICAL_PARAMETER_SPECS,
        correlations: dict[tuple[str, str], float] | None = None,
    ) -> None:
        self._specs: tuple[ParameterPriorSpec, ...] = tuple(specs)
        self._metrics: tuple[str, ...] = tuple(s.metric for s in self._specs)
        self._spec_by_metric: dict[str, ParameterPriorSpec] = {s.metric: s for s in self._specs}
        self._index_by_metric: dict[str, int] = {s.metric: idx for idx, s in enumerate(self._specs)}
        self._mean: list[float] = [float(s.prior_mean) for s in self._specs]

        n = len(self._specs)
        cov = [[0.0] * n for _ in range(n)]
        for i, spec in enumerate(self._specs):
            cov[i][i] = float(spec.epistemic_std) ** 2

        corr_map = PRIOR_CORRELATIONS if correlations is None else correlations
        for (m_a, m_b), r_val in corr_map.items():
            if m_a in self._index_by_metric and m_b in self._index_by_metric and m_a != m_b:
                ia = self._index_by_metric[m_a]
                ib = self._index_by_metric[m_b]
                sa = self._specs[ia].epistemic_std
                sb = self._specs[ib].epistemic_std
                c_ab = clamp(float(r_val), -0.85, 0.85) * sa * sb
                cov[ia][ib] = c_ab
                cov[ib][ia] = c_ab

        self._cov: list[list[float]] = ensure_spd(cov)
        self._last_observed_at: str | None = None
        self._update_count: int = 0

    @classmethod
    def from_registry(cls, registry: BioPluginRegistry) -> KalmanBayesianAssimilator:
        """Initialize an assimilator synchronized with current plugin posterior means & stds."""
        inst = cls()
        n = len(inst._specs)
        for idx, spec in enumerate(inst._specs):
            try:
                plugin = registry.get(spec.plugin_id)
            except KeyError:
                continue
            p_params = getattr(plugin, "_params", {})
            p_stds = getattr(plugin, "_param_stds", {})
            if spec.plugin_param in p_params and _is_finite_number(p_params[spec.plugin_param]):
                inst._mean[idx] = clamp(float(p_params[spec.plugin_param]), spec.min_val, spec.max_val)
            if spec.plugin_param in p_stds and _is_finite_number(p_stds[spec.plugin_param]):
                target_std = max(1e-4, float(p_stds[spec.plugin_param]))
                cur_std = math.sqrt(max(inst._cov[idx][idx], 1e-12))
                scale = target_std / cur_std
                for j in range(n):
                    inst._cov[idx][j] *= scale
                    inst._cov[j][idx] *= scale
        inst._cov = ensure_spd(inst._cov)
        return inst

    @property
    def metrics(self) -> tuple[str, ...]:
        return self._metrics

    @property
    def mean(self) -> list[float]:
        return list(self._mean)

    @property
    def covariance(self) -> list[list[float]]:
        return [list(row) for row in self._cov]

    @property
    def last_observed_at(self) -> str | None:
        return self._last_observed_at

    @property
    def update_count(self) -> int:
        return self._update_count

    def resolve_metric(self, metric: str) -> str | None:
        raw = _strip_scale_prefix(metric)
        if raw in self._index_by_metric:
            return raw
        aliased = METRIC_ALIASES.get(raw)
        if aliased and aliased in self._index_by_metric:
            return aliased
        return None

    def has_metric(self, metric: str) -> bool:
        return self.resolve_metric(metric) is not None

    def spec_for(self, metric: str) -> ParameterPriorSpec:
        canonical = self.resolve_metric(metric)
        if canonical is None:
            raise KeyError(f"Metric '{metric}' is not tracked by KalmanBayesianAssimilator")
        return self._spec_by_metric[canonical]

    def predict(self, dt_days: float, *, F: list[list[float]] | None = None) -> None:
        """Advance prior state & epistemic covariance over dt_days using time-dependent Q(dt)."""
        if not _is_finite_number(dt_days) or float(dt_days) < 0.0:
            raise ValueError(f"dt_days must be a finite non-negative number, got {dt_days!r}")
        dt = float(dt_days)

        n = len(self._specs)
        f_mat: list[list[float]] | None = None
        if F is not None:
            if len(F) != n or any(len(row) != n for row in F):
                raise ValueError(f"Transition matrix F must be {n}x{n}")
            f_mat = []
            for r_idx, row in enumerate(F):
                f_row: list[float] = []
                for c_idx, v in enumerate(row):
                    if not _is_finite_number(v):
                        raise ValueError(
                            f"Transition matrix F contains non-finite entry at ({r_idx}, {c_idx}): {v!r}"
                        )
                    f_row.append(float(v))
                f_mat.append(f_row)

        if dt == 0.0:
            return

        if f_mat is None:
            f_mat = mat_identity(n)

        mu_pred = mat_vec_mul(f_mat, self._mean)
        if any(not math.isfinite(v) for v in mu_pred):
            raise ValueError(f"predict(dt_days={dt_days!r}) produced non-finite state prediction")

        q_mat = [
            [self._specs[i].process_var_per_day * dt if i == j else 0.0 for j in range(n)]
            for i in range(n)
        ]
        p_pred = mat_add(mat_mul(mat_mul(f_mat, self._cov), mat_transpose(f_mat)), q_mat)
        if any(not math.isfinite(val) for row in p_pred for val in row) or not math.isfinite(mat_trace(p_pred)):
            raise ValueError(
                f"predict(dt_days={dt_days!r}) overflowed covariance matrix to non-finite values"
            )
        next_cov = ensure_spd(mat_symmetrize(p_pred))
        if any(not math.isfinite(val) for row in next_cov for val in row) or not math.isfinite(mat_trace(next_cov)):
            raise ValueError(
                f"predict(dt_days={dt_days!r}) produced non-finite SPD covariance matrix"
            )
        self._mean = [
            clamp(mu_pred[i], self._specs[i].min_val, self._specs[i].max_val) for i in range(n)
        ]
        self._cov = next_cov

    def update(
        self,
        metric: str,
        obs_value: float,
        obs_std: float | None = None,
        *,
        observed_at: str | None = None,
    ) -> KalmanUpdateResult:
        """Perform Joseph-form multivariate Kalman update for a scalar observation."""
        canonical = self.resolve_metric(metric)
        if canonical is None:
            raise KeyError(f"Metric '{metric}' is not tracked by KalmanBayesianAssimilator")
        if not _is_finite_number(obs_value):
            raise ValueError(f"obs_value must be a finite number, got {obs_value!r}")

        spec = self._spec_by_metric[canonical]
        sigma_obs = spec.default_obs_std if obs_std is None else obs_std
        if not _is_finite_number(sigma_obs) or float(sigma_obs) <= 0.0:
            raise ValueError(f"obs_std must be finite and > 0, got {obs_std!r}")
        sigma_obs_f = float(sigma_obs)
        obs_val_f = float(obs_value)

        j = self._index_by_metric[canonical]
        r_var = sigma_obs_f * sigma_obs_f
        if not math.isfinite(r_var):
            raise ValueError(f"obs_std variance overflows float: {obs_std!r}")
        trace_before = mat_trace(self._cov)
        prior_mean = self._mean[j]
        prior_epi = math.sqrt(max(self._cov[j][j], 0.0))

        innovation_raw = obs_val_f - prior_mean
        if not math.isfinite(innovation_raw):
            innovation = math.copysign(1e300, obs_val_f)
        else:
            innovation = innovation_raw
        p_post, k_vec, s_var = _joseph_scalar_cov_update(self._cov, j, r_var)
        if not is_psd(p_post):
            p_post = ensure_spd(p_post)

        n = len(self._specs)
        self._mean = [
            clamp(self._mean[i] + k_vec[i] * innovation, self._specs[i].min_val, self._specs[i].max_val)
            for i in range(n)
        ]
        self._cov = p_post
        self._update_count += 1

        if observed_at:
            obs_dt = _parse_utc_dt(observed_at)
            last_dt = _parse_utc_dt(self._last_observed_at)
            if obs_dt is not None and (last_dt is None or obs_dt >= last_dt):
                self._last_observed_at = obs_dt.isoformat()
            elif self._last_observed_at is None:
                self._last_observed_at = str(observed_at)

        innovation_std = math.sqrt(max(s_var, 1e-12))
        mahal = abs(innovation) / innovation_std
        if not math.isfinite(mahal):
            mahal = 1e300
        post_mean = self._mean[j]
        post_epi = math.sqrt(max(self._cov[j][j], 0.0))
        trace_after = mat_trace(self._cov)

        return KalmanUpdateResult(
            metric=canonical,
            prior_mean=round(prior_mean, 6),
            posterior_mean=round(post_mean, 6),
            prior_epistemic_std=round(prior_epi, 6),
            posterior_epistemic_std=round(post_epi, 6),
            obs_value=obs_val_f,
            obs_std=sigma_obs_f,
            innovation=round(innovation, 6),
            innovation_std=round(innovation_std, 6),
            mahalanobis_distance=round(mahal, 6),
            kalman_gain_self=round(k_vec[j], 6),
            trace_before=round(trace_before, 6),
            trace_after=round(trace_after, 6),
        )

    def uncertainty_breakdown(self, metric: str) -> UncertaintyBreakdown:
        """Return decomposed epistemic vs aleatoric std and 50%/90%/95% credible intervals."""
        canonical = self.resolve_metric(metric)
        if canonical is None:
            raise KeyError(f"Metric '{metric}' is not tracked by KalmanBayesianAssimilator")
        j = self._index_by_metric[canonical]
        spec = self._spec_by_metric[canonical]
        mu = self._mean[j]
        epi = math.sqrt(max(self._cov[j][j], 0.0))
        alea = float(spec.aleatoric_std)
        tot = math.hypot(epi, alea)
        epi_frac = (epi * epi) / max(tot * tot, 1e-12)

        return UncertaintyBreakdown(
            metric=canonical,
            mean=mu,
            epistemic_std=epi,
            aleatoric_std=alea,
            total_std=tot,
            ci50=(mu - Z50 * tot, mu + Z50 * tot),
            ci90=(mu - Z90 * tot, mu + Z90 * tot),
            ci95=(mu - Z95 * tot, mu + Z95 * tot),
            epistemic_fraction=epi_frac,
        )

    def recommend_next_measurements(self, top_k: int = 5) -> list[MeasurementRecommendation]:
        """Rank ALARA-compliant non-ionizing modalities by expected epistemic variance reduction."""
        k_limit = max(0, int(top_k))
        if k_limit == 0:
            return []

        base_cov = [list(row) for row in self._cov]
        tr_before = mat_trace(base_cov)
        prior_vars = [max(spec.epistemic_std**2, 1e-12) for spec in self._specs]

        recs: list[MeasurementRecommendation] = []
        for cand in _ALARA_CANDIDATE_MODALITIES:
            modality = str(cand["modality"]).lower()
            if modality in FORBIDDEN_IONIZING_MODALITIES:
                continue

            cur_cov = [list(row) for row in base_cov]
            info_gain_nats = 0.0
            exact_raw_red = 0.0
            exact_norm_red = 0.0
            active_targets: list[str] = []

            for target_metric, target_std in cand["targets"]:
                resolved = self.resolve_metric(target_metric)
                if resolved is None:
                    continue
                j = self._index_by_metric[resolved]
                r_var = float(target_std) ** 2
                p_jj = max(cur_cov[j][j], 0.0)
                s_var = p_jj + r_var
                info_gain_nats += 0.5 * math.log(1.0 + p_jj / max(r_var, 1e-12))
                if s_var > 0.0:
                    for i in range(len(self._specs)):
                        delta_i = (cur_cov[i][j] * cur_cov[i][j]) / s_var
                        exact_raw_red += delta_i
                        exact_norm_red += delta_i / prior_vars[i]
                cur_cov, _, _ = _joseph_scalar_cov_update(cur_cov, j, r_var)
                active_targets.append(resolved)

            if not active_targets:
                continue

            tr_after = mat_trace(cur_cov)
            raw_red = max(0.0, tr_before - tr_after)
            if raw_red <= 0.0 and exact_raw_red > 0.0:
                raw_red = exact_raw_red
            norm_red = max(
                0.0,
                sum(
                    (base_cov[i][i] - cur_cov[i][i]) / prior_vars[i]
                    for i in range(len(self._specs))
                ),
            )
            if norm_red <= 0.0 and exact_norm_red > 0.0:
                norm_red = exact_norm_red
            recs.append(
                MeasurementRecommendation(
                    modality=modality,
                    display_name=str(cand["display_name"]),
                    expected_trace_reduction=float(raw_red),
                    normalized_variance_reduction=float(norm_red),
                    information_gain_nats=float(max(0.0, info_gain_nats)),
                    target_metrics=tuple(active_targets),
                    alara_compliant=True,
                    radiation_msv=float(cand["radiation_msv"]),
                    rationale=str(cand["rationale"]),
                )
            )

        recs.sort(
            key=lambda r: (-r.normalized_variance_reduction, -r.expected_trace_reduction, r.modality)
        )
        return recs[:k_limit]

    def sample_posterior_params(
        self,
        rng: random.Random,
        n_draws: int,
    ) -> list[dict[str, float]]:
        """Draw correlated posterior parameter vectors via Cholesky factorization L @ z + mu."""
        if not isinstance(n_draws, int) or isinstance(n_draws, bool) or n_draws < 0:
            raise ValueError(f"n_draws must be an integer >= 0, got {n_draws!r}")
        if n_draws == 0:
            return []

        n = len(self._specs)
        lower = cholesky(ensure_spd(self._cov))
        draws: list[dict[str, float]] = []
        for _ in range(n_draws):
            z = [rng.gauss(0.0, 1.0) for _ in range(n)]
            sample: dict[str, float] = {}
            for i, spec in enumerate(self._specs):
                delta = sum(lower[i][k] * z[k] for k in range(i + 1))
                val = clamp(self._mean[i] + delta, spec.min_val, spec.max_val)
                sample[spec.metric] = round(val, 6)
            draws.append(sample)
        return draws

    def export_state(self) -> dict[str, Any]:
        """Serialize filter state to a JSON-safe dictionary with lossless IEEE-754 floats."""
        return {
            "version": "1.0",
            "metrics": list(self._metrics),
            "mean": [float(v) for v in self._mean],
            "covariance": [[float(v) for v in row] for row in self._cov],
            "last_observed_at": self._last_observed_at,
            "update_count": self._update_count,
        }

    def load_state(self, saved: dict[str, Any]) -> None:
        """Restore filter state from a previously exported dict while preserving SPD."""
        if not isinstance(saved, dict):
            return
        saved_metrics = saved.get("metrics")
        saved_mean = saved.get("mean")
        saved_cov = saved.get("covariance")

        if isinstance(saved_metrics, list) and isinstance(saved_mean, list) and len(saved_metrics) == len(saved_mean):
            saved_idx = {str(m): i for i, m in enumerate(saved_metrics)}
            for i, spec in enumerate(self._specs):
                if spec.metric in saved_idx:
                    v = saved_mean[saved_idx[spec.metric]]
                    if _is_finite_number(v):
                        self._mean[i] = clamp(float(v), spec.min_val, spec.max_val)

            if isinstance(saved_cov, list) and len(saved_cov) == len(saved_metrics):
                new_cov = [list(row) for row in self._cov]
                for i, spec_i in enumerate(self._specs):
                    si = saved_idx.get(spec_i.metric)
                    if si is None or not isinstance(saved_cov[si], list) or len(saved_cov[si]) != len(saved_metrics):
                        continue
                    for j, spec_j in enumerate(self._specs):
                        sj = saved_idx.get(spec_j.metric)
                        if sj is None:
                            continue
                        val = saved_cov[si][sj]
                        if _is_finite_number(val):
                            new_cov[i][j] = float(val)
                self._cov = ensure_spd(mat_symmetrize(new_cov))

        if "last_observed_at" in saved:
            raw_ts = saved["last_observed_at"]
            if isinstance(raw_ts, str) and raw_ts.strip():
                self._last_observed_at = raw_ts.strip()
            elif raw_ts is None or (isinstance(raw_ts, str) and not raw_ts.strip()):
                self._last_observed_at = None
        if isinstance(saved.get("update_count"), int) and not isinstance(saved.get("update_count"), bool):
            self._update_count = max(0, int(saved["update_count"]))


class DriftDetector:
    """Evaluates longitudinal 14-day rolling residuals for RECALIBRATION_REQUIRED drift alerts."""

    def __init__(self, *, window_days: int = 14, consecutive_threshold: int = 3) -> None:
        if isinstance(window_days, bool) or not isinstance(window_days, int) or window_days < 1:
            raise ValueError("window_days must be an integer >= 1")
        if (
            isinstance(consecutive_threshold, bool)
            or not isinstance(consecutive_threshold, int)
            or consecutive_threshold < 1
        ):
            raise ValueError("consecutive_threshold must be an integer >= 1")
        self.window_days = int(window_days)
        self.consecutive_threshold = int(consecutive_threshold)

    def evaluate(self, residuals: Sequence[dict[str, Any]]) -> list[DriftAlert]:
        """Evaluate residual records per metric and emit DriftAlerts on >= 3 consecutive 95% CI escapes."""
        grouped: dict[str, list[tuple[datetime, int, dict[str, Any]]]] = {}

        for idx, rec in enumerate(residuals):
            if not isinstance(rec, dict) or "metric" not in rec:
                continue
            obs_at_raw = rec.get("observed_at")
            dt = _parse_utc_dt(obs_at_raw if isinstance(obs_at_raw, str) else None)
            if dt is None:
                continue
            metric = str(rec["metric"])
            grouped.setdefault(metric, []).append((dt, idx, rec))

        alerts: list[DriftAlert] = []
        window_span = timedelta(days=self.window_days)

        for metric in sorted(grouped.keys()):
            items = sorted(grouped[metric], key=lambda x: (x[0], x[1]))
            streak_dts: list[datetime] = []
            last_dt: datetime | None = None
            last_half95: float = 0.0
            last_obs_str: str = ""
            evaluated_records: list[tuple[datetime, float]] = []

            for cur_dt, _, rec in items:
                pred_raw = rec.get("predicted")
                act_raw = rec.get("actual")
                if not (_is_finite_number(pred_raw) and _is_finite_number(act_raw)):
                    continue
                predicted = float(pred_raw)
                actual = float(act_raw)
                abs_err = abs(actual - predicted)
                if not math.isfinite(abs_err):
                    half_diff = abs(0.5 * actual - 0.5 * predicted)
                    abs_err = min(half_diff * 2.0, 1e300) if math.isfinite(half_diff * 2.0) else 1e300

                lo95: float | None = None
                hi95: float | None = None
                half95: float | None = None

                if _is_finite_number(rec.get("ci95_low")) and _is_finite_number(rec.get("ci95_high")):
                    lo95 = float(rec["ci95_low"])
                    hi95 = float(rec["ci95_high"])
                    if lo95 > hi95:
                        lo95, hi95 = hi95, lo95
                    half95 = 0.5 * hi95 - 0.5 * lo95
                elif _is_finite_number(rec.get("pred_std")) and float(rec["pred_std"]) > 0.0:
                    half95 = Z95 * float(rec["pred_std"])
                    lo95, hi95 = predicted - half95, predicted + half95
                elif _is_finite_number(rec.get("epistemic_std")) or _is_finite_number(rec.get("aleatoric_std")):
                    epi = float(rec["epistemic_std"]) if _is_finite_number(rec.get("epistemic_std")) else 0.0
                    alea = float(rec["aleatoric_std"]) if _is_finite_number(rec.get("aleatoric_std")) else 0.0
                    tot = math.hypot(max(0.0, epi), max(0.0, alea))
                    if tot > 0.0:
                        half95 = Z95 * tot
                        lo95, hi95 = predicted - half95, predicted + half95
                elif _is_finite_number(rec.get("ci90_low")) and _is_finite_number(rec.get("ci90_high")):
                    lo90 = float(rec["ci90_low"])
                    hi90 = float(rec["ci90_high"])
                    mid = 0.5 * lo90 + 0.5 * hi90
                    half95 = abs(0.5 * hi90 - 0.5 * lo90) * (Z95 / Z90)
                    lo95, hi95 = mid - half95, mid + half95

                if lo95 is None or hi95 is None or half95 is None:
                    if rec.get("within_ci95") is None:
                        continue
                    escaped = not bool(rec["within_ci95"])
                    half95 = 0.0
                else:
                    if not math.isfinite(half95):
                        half95 = 1e300
                    escaped = (actual < lo95) or (actual > hi95)

                if escaped:
                    streak_dts.append(cur_dt)
                    cutoff = cur_dt - window_span
                    streak_dts = [d for d in streak_dts if d >= cutoff]
                else:
                    streak_dts.clear()

                evaluated_records.append((cur_dt, abs_err))
                last_dt = cur_dt
                last_half95 = half95
                last_obs_str = str(rec.get("observed_at") or cur_dt.isoformat()).strip()

            if len(streak_dts) >= self.consecutive_threshold and last_dt is not None:
                window_start = last_dt - window_span
                in_window = [err for dt_r, err in evaluated_records if dt_r >= window_start]
                if in_window:
                    rolling_mae = sum(in_window) / len(in_window)
                    if not math.isfinite(rolling_mae):
                        rolling_mae = sum(err / len(in_window) for err in in_window)
                    if not math.isfinite(rolling_mae):
                        rolling_mae = 1e300
                else:
                    rolling_mae = 0.0
                alerts.append(
                    DriftAlert(
                        flag="RECALIBRATION_REQUIRED",
                        metric=metric,
                        consecutive_exceedances=len(streak_dts),
                        rolling_14d_mae=round(rolling_mae, 4),
                        ci95_half_width=round(last_half95 if math.isfinite(last_half95) else 1e300, 4),
                        window_days=self.window_days,
                        latest_observed_at=last_obs_str,
                        recalibration_checklist=RECALIBRATION_CHECKLIST,
                        disclaimer=NON_DIAGNOSTIC_DISCLAIMER,
                    )
                )

        return alerts


def check_clinical_outliers(
    observations: Sequence[NormalizedObservation | dict[str, Any]],
) -> list[dict[str, Any]]:
    """Flag acute clinical danger outliers with non-diagnostic SNUH physician referral advisories."""
    escalations: list[dict[str, Any]] = []

    for obs in observations:
        if isinstance(obs, dict):
            metric_raw = obs.get("metric")
            val_raw = obs.get("value")
            unit = str(obs.get("unit", ""))
            observed_at = str(obs.get("observed_at", ""))
        else:
            metric_raw = getattr(obs, "metric", None)
            val_raw = getattr(obs, "value", None)
            unit = str(getattr(obs, "unit", ""))
            observed_at = str(getattr(obs, "observed_at", ""))

        if not metric_raw or not _is_finite_number(val_raw):
            continue

        metric = _strip_scale_prefix(str(metric_raw)).lower()
        val = float(val_raw)

        condition: str | None = None
        threshold: str | None = None
        severity: str | None = None

        if metric in (
            "fasting_glucose_mg_dl",
            "cgm_mean_glucose_mg_dl",
            "postprandial_peak_glucose_mg_dl",
            "glucose_nadir_mg_dl",
        ):
            if val < 70.0:
                condition = "acute_hypoglycemia"
                threshold = "< 70.0 mg/dL"
                severity = "critical"
            elif val > 250.0:
                condition = "acute_hyperglycemia"
                threshold = "> 250.0 mg/dL"
                severity = "critical"
        elif metric == "systolic_bp_mmhg" and val >= 180.0:
            condition = "hypertensive_crisis_systolic"
            threshold = ">= 180.0 mmHg"
            severity = "critical"
        elif metric == "diastolic_bp_mmhg" and val >= 120.0:
            condition = "hypertensive_crisis_diastolic"
            threshold = ">= 120.0 mmHg"
            severity = "critical"
        elif metric == "spo2_pct" and val < 90.0:
            condition = "acute_hypoxemia"
            threshold = "< 90.0 %"
            severity = "critical"
        elif metric == "egfr_ml_min_173m2" and val < 45.0:
            condition = "reduced_renal_function"
            threshold = "< 45.0 mL/min/1.73m2"
            severity = "urgent"
        elif metric == "hs_crp_mg_l" and val > 10.0:
            condition = "acute_elevated_inflammation"
            threshold = "> 10.0 mg/L"
            severity = "urgent"

        if condition is not None and threshold is not None and severity is not None:
            escalations.append(
                {
                    "flag": "CLINICAL_ESCALATION_ADVISORY",
                    "severity": severity,
                    "metric": metric,
                    "value": round(val, 4),
                    "unit": unit,
                    "observed_at": observed_at,
                    "threshold": threshold,
                    "condition": condition,
                    "action": SNUH_CLINICIAN_REFERRAL,
                    "non_diagnostic_disclaimer": NON_DIAGNOSTIC_DISCLAIMER,
                }
            )

    return escalations
