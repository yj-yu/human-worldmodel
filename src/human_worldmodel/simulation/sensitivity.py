"""Global Sensitivity Analysis (Saltelli-Sobol), Fisher Identifiability & Bayesian D-Optimal Design.

Provides publication-grade parameter analysis tools in pure Python for ASME V&V 40
model credibility and SNUH clinical assay prioritization:
  1. `sobol_sensitivity_analysis`: Variance-based First-Order (S_i) and Total-Effect (S_Ti)
     indices via Halton quasi-Monte Carlo and Saltelli (2010) / Jansen (1999) estimators.
  2. `fisher_identifiability_analysis`: Sensitivity Jacobian, Fisher Information Matrix (FIM),
     pure-Python Jacobi symmetric eigendecomposition, condition number, and Cramér-Rao bounds.
  3. `optimal_experimental_design_snuh`: D-optimal information gain (Delta log det FIM, nats)
     ranking non-ionizing (ALARA) SNUH clinical assays for personalized twin calibration.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Callable, Any

from human_worldmodel.learning.residual_model import _invert_spd_matrix
from human_worldmodel.simulation.physiology_ode import (
    CardiacHemodynamicsParameters,
    DallaManGlucoseInsulinODE,
    GlucoseInsulinParameters,
    WindkesselCardiacPVODE,
)

_PRIMES: tuple[int, ...] = (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53)


def _halton_value(index: int, base: int) -> float:
    """1D van der Corput / Halton low-discrepancy quasi-random value in (0, 1)."""
    f = 1.0
    r = 0.0
    i = index
    while i > 0:
        f /= float(base)
        r += f * (i % base)
        i //= base
    return r


def _halton_matrix(n_samples: int, dim: int, *, offset: int = 17) -> list[list[float]]:
    if dim > len(_PRIMES):
        raise ValueError(f"Dimension {dim} exceeds supported Halton prime table ({len(_PRIMES)}).")
    return [
        [_halton_value(offset + k, _PRIMES[j]) for j in range(dim)]
        for k in range(n_samples)
    ]


def _jacobi_symmetric_eigenvalues(mat: list[list[float]], max_iter: int = 200) -> list[float]:
    """Compute all eigenvalues of a real symmetric matrix via classic Jacobi rotations."""
    n = len(mat)
    if n == 0:
        return []
    a = [list(row) for row in mat]
    for _ in range(max_iter * n):
        # Find largest off-diagonal element
        p, q, max_off = 0, 1, 0.0
        for i in range(n):
            for j in range(i + 1, n):
                v = abs(a[i][j])
                if v > max_off:
                    max_off = v
                    p, q = i, j
        if max_off < 1e-11:
            break
        app, aqq, apq = a[p][p], a[q][q], a[p][q]
        if abs(app - aqq) < 1e-15:
            theta = math.pi / 4.0
        else:
            theta = 0.5 * math.atan2(2.0 * apq, aqq - app)
        c = math.cos(theta)
        s = math.sin(theta)
        for i in range(n):
            if i != p and i != q:
                aip, aiq = a[i][p], a[i][q]
                a[i][p] = a[p][i] = c * aip - s * aiq
                a[i][q] = a[q][i] = s * aip + c * aiq
        a[p][p] = c * c * app - 2.0 * s * c * apq + s * s * aqq
        a[q][q] = s * s * app + 2.0 * s * c * apq + c * c * aqq
        a[p][q] = a[q][p] = 0.0
    eigs = sorted((a[i][i] for i in range(n)), reverse=True)
    return eigs


def _logdet_spd(mat: list[list[float]]) -> float:
    eigs = _jacobi_symmetric_eigenvalues(mat)
    return sum(math.log(max(1e-12, ev)) for ev in eigs)


@dataclass(frozen=True)
class SobolIndexItem:
    parameter: str
    first_order_si: float
    total_effect_sti: float
    interaction_index: float
    rank: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "parameter": self.parameter,
            "first_order_si": round(self.first_order_si, 4),
            "total_effect_sti": round(self.total_effect_sti, 4),
            "interaction_index": round(self.interaction_index, 4),
            "rank": self.rank,
        }


@dataclass(frozen=True)
class SobolSensitivityReport:
    model_name: str
    output_name: str
    n_base_samples: int
    total_evaluations: int
    output_mean: float
    output_std: float
    indices: tuple[SobolIndexItem, ...]
    citation_ref_id: str = "saltelli_2010_sobol"

    def to_dict(self) -> dict[str, Any]:
        return {
            "model_name": self.model_name,
            "output_name": self.output_name,
            "n_base_samples": self.n_base_samples,
            "total_evaluations": self.total_evaluations,
            "output_mean": round(self.output_mean, 4),
            "output_std": round(self.output_std, 4),
            "indices": [item.to_dict() for item in self.indices],
            "citation_ref_id": self.citation_ref_id,
        }


def sobol_sensitivity_analysis(
    model_fn: Callable[[dict[str, float]], float],
    param_bounds: dict[str, tuple[float, float]],
    *,
    model_name: str = "biophysical_ode",
    output_name: str = "target_output",
    n_base: int = 48,
) -> SobolSensitivityReport:
    """Compute Saltelli (2010) / Jansen (1999) First-Order S_i and Total-Effect S_Ti Sobol indices."""
    names = list(param_bounds.keys())
    k = len(names)
    if k < 2:
        raise ValueError("At least 2 parameters are required for Sobol sensitivity analysis.")
    n = max(16, int(n_base))

    # Build two independent Halton quasi-random matrices A and B (dimension 2*k split into A, B)
    raw = _halton_matrix(n, 2 * k, offset=29)
    a_unit = [row[:k] for row in raw]
    b_unit = [row[k:] for row in raw]

    def _to_params(u_row: list[float]) -> dict[str, float]:
        return {
            names[j]: param_bounds[names[j]][0]
            + u_row[j] * (param_bounds[names[j]][1] - param_bounds[names[j]][0])
            for j in range(k)
        }

    ya = [float(model_fn(_to_params(row))) for row in a_unit]
    yb = [float(model_fn(_to_params(row))) for row in b_unit]
    all_y = ya + yb
    mean_y = sum(all_y) / len(all_y)
    var_y = sum((v - mean_y) ** 2 for v in all_y) / max(1, len(all_y) - 1)
    safe_var = max(1e-12, var_y)

    raw_items: list[tuple[str, float, float]] = []
    for j in range(k):
        # Matrix A_B^(j): all columns from A except column j from B
        y_ab = []
        for idx in range(n):
            mix = list(a_unit[idx])
            mix[j] = b_unit[idx][j]
            y_ab.append(float(model_fn(_to_params(mix))))

        # Saltelli (2010) Eq. (b) for First-Order S_i, Jansen (1999) Eq. (f) for Total-Effect S_Ti
        si = sum(yb[i] * (y_ab[i] - ya[i]) for i in range(n)) / (n * safe_var)
        sti = 0.5 * sum((ya[i] - y_ab[i]) ** 2 for i in range(n)) / (n * safe_var)
        si = max(0.0, min(1.0, si))
        sti = max(si, min(1.0, sti))
        raw_items.append((names[j], si, sti))

    raw_items.sort(key=lambda r: r[2], reverse=True)
    items = tuple(
        SobolIndexItem(
            parameter=name,
            first_order_si=si,
            total_effect_sti=sti,
            interaction_index=max(0.0, sti - si),
            rank=rank_idx + 1,
        )
        for rank_idx, (name, si, sti) in enumerate(raw_items)
    )
    return SobolSensitivityReport(
        model_name=model_name,
        output_name=output_name,
        n_base_samples=n,
        total_evaluations=n * (k + 2),
        output_mean=mean_y,
        output_std=math.sqrt(max(0.0, var_y)),
        indices=items,
    )


@dataclass(frozen=True)
class ParameterIdentifiabilityItem:
    parameter: str
    nominal_value: float
    cramer_rao_rel_std_pct: float
    status: str  # identifiable (<20% CV) | weakly_identifiable (20-60%) | sloppy (>60%)

    def to_dict(self) -> dict[str, Any]:
        return {
            "parameter": self.parameter,
            "nominal_value": round(self.nominal_value, 6),
            "cramer_rao_rel_std_pct": round(self.cramer_rao_rel_std_pct, 2),
            "status": self.status,
        }


@dataclass(frozen=True)
class FisherIdentifiabilityReport:
    model_name: str
    n_parameters: int
    n_observations: int
    fim_eigenvalues: tuple[float, ...]
    condition_number: float
    log_det_fim: float
    parameters: tuple[ParameterIdentifiabilityItem, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "model_name": self.model_name,
            "n_parameters": self.n_parameters,
            "n_observations": self.n_observations,
            "fim_eigenvalues": [float(f"{e:.4e}") for e in self.fim_eigenvalues],
            "condition_number": float(f"{self.condition_number:.3e}"),
            "log_det_fim": round(self.log_det_fim, 4),
            "parameters": [p.to_dict() for p in self.parameters],
        }


def fisher_identifiability_analysis(
    obs_fn: Callable[[dict[str, float]], list[float]],
    nominal_params: dict[str, float],
    obs_noise_stds: list[float],
    *,
    model_name: str = "biophysical_ode",
    rel_step: float = 0.02,
    prior_precision: float = 1e-4,
) -> FisherIdentifiabilityReport:
    """Compute dimensionless relative Fisher Information Matrix (FIM) & Cramér-Rao bounds."""
    names = list(nominal_params.keys())
    k = len(names)
    y0 = obs_fn(dict(nominal_params))
    m = len(y0)
    if len(obs_noise_stds) != m:
        raise ValueError("obs_noise_stds length must match observation vector length.")

    # Relative Jacobian S_{ij} = (d y_i / d ln(theta_j)) / sigma_i
    jac = [[0.0] * k for _ in range(m)]
    for j, name in enumerate(names):
        base_v = float(nominal_params[name])
        delta = max(1e-6, abs(base_v) * rel_step)
        p_plus = dict(nominal_params)
        p_minus = dict(nominal_params)
        p_plus[name] = base_v + delta
        p_minus[name] = max(1e-9, base_v - delta)
        y_plus = obs_fn(p_plus)
        y_minus = obs_fn(p_minus)
        h_eff = p_plus[name] - p_minus[name]
        for i in range(m):
            dy_dtheta = (y_plus[i] - y_minus[i]) / h_eff
            jac[i][j] = (dy_dtheta * base_v) / max(1e-6, obs_noise_stds[i])

    # FIM = J^T J + prior_precision * I (relative log-parameter scale)
    fim = [[0.0] * k for _ in range(k)]
    for a in range(k):
        for b in range(k):
            fim[a][b] = sum(jac[i][a] * jac[i][b] for i in range(m))
        fim[a][a] += prior_precision

    eigs = _jacobi_symmetric_eigenvalues(fim)
    eig_max = max(1e-12, eigs[0])
    eig_min = max(1e-12, eigs[-1])
    cond = eig_max / eig_min
    logdet = sum(math.log(max(1e-12, ev)) for ev in eigs)
    cov = _invert_spd_matrix(fim)

    p_items: list[ParameterIdentifiabilityItem] = []
    for j, name in enumerate(names):
        rel_cv_pct = math.sqrt(max(0.0, cov[j][j])) * 100.0
        if rel_cv_pct < 20.0:
            st = "identifiable"
        elif rel_cv_pct < 60.0:
            st = "weakly_identifiable"
        else:
            st = "sloppy_unidentifiable"
        p_items.append(
            ParameterIdentifiabilityItem(
                parameter=name,
                nominal_value=float(nominal_params[name]),
                cramer_rao_rel_std_pct=rel_cv_pct,
                status=st,
            )
        )

    return FisherIdentifiabilityReport(
        model_name=model_name,
        n_parameters=k,
        n_observations=m,
        fim_eigenvalues=tuple(eigs),
        condition_number=cond,
        log_det_fim=logdet,
        parameters=tuple(p_items),
    )


def run_builtin_glucose_sobol_and_identifiability(n_base: int = 24) -> dict[str, Any]:
    """Run Sobol global sensitivity + FIM identifiability on the Dalla Man CGM ODE."""
    ode = DallaManGlucoseInsulinODE()
    bounds = {
        "si_per_min_per_uu": (0.00025, 0.00095),
        "sg_per_min": (0.010, 0.028),
        "beta_secretion_gain": (0.07, 0.24),
        "k_empt_per_min": (0.020, 0.058),
        "circadian_amplitude": (0.05, 0.35),
    }

    def eval_peak(p: dict[str, float]) -> float:
        res = ode.simulate_day(
            params=GlucoseInsulinParameters(
                si_per_min_per_uu=p["si_per_min_per_uu"],
                sg_per_min=p["sg_per_min"],
                beta_secretion_gain=p["beta_secretion_gain"],
                k_empt_per_min=p["k_empt_per_min"],
                circadian_amplitude=p["circadian_amplitude"],
            ),
            sample_interval_min=15.0,
        )
        return res.peak_glucose_mg_dl

    sobol_rep = sobol_sensitivity_analysis(
        eval_peak,
        bounds,
        model_name="DallaManGlucoseInsulinODE",
        output_name="peak_glucose_mg_dl",
        n_base=n_base,
    )

    nominal = {
        "si_per_min_per_uu": 0.00058,
        "sg_per_min": 0.018,
        "beta_secretion_gain": 0.14,
        "k_empt_per_min": 0.036,
        "circadian_amplitude": 0.22,
    }

    def obs_cgm_summary(p: dict[str, float]) -> list[float]:
        res = ode.simulate_day(
            params=GlucoseInsulinParameters(
                si_per_min_per_uu=p["si_per_min_per_uu"],
                sg_per_min=p["sg_per_min"],
                beta_secretion_gain=p["beta_secretion_gain"],
                k_empt_per_min=p["k_empt_per_min"],
                circadian_amplitude=p["circadian_amplitude"],
            ),
            sample_interval_min=30.0,
        )
        # 12 bi-hourly CGM readings + peak + mean insulin (realistic SNUH CGM + fasting/postprandial panel)
        samples = [res.glucose_mg_dl[i] for i in range(0, len(res.glucose_mg_dl), 4)][:12]
        return samples + [res.peak_glucose_mg_dl, sum(res.insulin_uu_ml) / len(res.insulin_uu_ml)]

    noise = [6.0] * 12 + [5.0, 2.5]
    fim_rep = fisher_identifiability_analysis(
        obs_cgm_summary,
        nominal,
        noise,
        model_name="DallaManGlucoseInsulinODE",
    )
    return {
        "sobol": sobol_rep.to_dict(),
        "fisher_identifiability": fim_rep.to_dict(),
    }


def optimal_experimental_design_snuh() -> dict[str, Any]:
    """D-Optimal Bayesian Experimental Design ranking non-ionizing (ALARA) SNUH clinical assays.

    Computes exact information gain Delta log det(FIM_prior + FIM_assay) (in nats) across
    coupled metabolic + cardiovascular parameters to guide which non-ionizing assay most
    efficiently personalizes an individual's digital twin.
    """
    glu_ode = DallaManGlucoseInsulinODE()
    cv_ode = WindkesselCardiacPVODE()

    # Joint 6-parameter digital twin vector: [si, beta, k_empt, e_max, r_p, c_a]
    nominal = {
        "si": 0.00058,
        "beta": 0.38,
        "k_empt": 0.036,
        "e_max": 2.45,
        "r_p": 0.98,
        "c_a": 1.65,
    }
    names = list(nominal.keys())
    k = len(names)
    prior_fim = [[1.0 if i == j else 0.0 for j in range(k)] for i in range(k)]
    base_logdet = _logdet_spd(prior_fim)

    def _assay_obs(assay_id: str, p: dict[str, float]) -> tuple[list[float], list[float]]:
        if assay_id == "fasting_blood_panel":
            g = glu_ode.simulate_day(
                params=GlucoseInsulinParameters(si_per_min_per_uu=p["si"], beta_secretion_gain=p["beta"], k_empt_per_min=p["k_empt"]),
                sample_interval_min=60.0,
            )
            return [g.glucose_mg_dl[0], g.insulin_uu_ml[0], g.mean_glucose_mg_dl], [4.0, 1.8, 8.0]
        if assay_id == "cgm_14day_non_ionizing":
            g = glu_ode.simulate_day(
                params=GlucoseInsulinParameters(si_per_min_per_uu=p["si"], beta_secretion_gain=p["beta"], k_empt_per_min=p["k_empt"]),
                sample_interval_min=30.0,
            )
            pts = [g.glucose_mg_dl[i] for i in range(0, len(g.glucose_mg_dl), 3)][:14]
            return pts + [g.peak_glucose_mg_dl, g.mage_mg_dl], [4.5] * 14 + [4.0, 4.0]
        if assay_id == "cardiac_cine_3t_mri_and_bp":
            c = cv_ode.simulate_pv_loop(
                params=CardiacHemodynamicsParameters(e_max_mmhg_per_ml=p["e_max"], r_p_mmhg_s_per_ml=p["r_p"], c_a_ml_per_mmhg=p["c_a"]),
                n_cycles=4,
                samples_per_cycle=60,
            )
            return [c.edv_ml, c.esv_ml, c.lvef_pct, c.sbp_mmhg, c.dbp_mmhg, c.pulse_pressure_mmhg], [4.0, 3.0, 2.5, 4.0, 3.0, 3.5]
        if assay_id == "brachial_bp_cuff_only":
            c = cv_ode.simulate_pv_loop(
                params=CardiacHemodynamicsParameters(e_max_mmhg_per_ml=p["e_max"], r_p_mmhg_s_per_ml=p["r_p"], c_a_ml_per_mmhg=p["c_a"]),
                n_cycles=4,
                samples_per_cycle=60,
            )
            return [c.sbp_mmhg, c.dbp_mmhg], [5.0, 4.0]
        raise ValueError(f"Unknown assay: {assay_id}")

    assays = [
        ("cgm_14day_non_ionizing", "14-Day Continuous Glucose Monitor (CGM)", "Non-ionizing wearable"),
        ("cardiac_cine_3t_mri_and_bp", "3T Cardiac Cine MRI + Brachial BP", "Non-ionizing MRI (ALARA)"),
        ("fasting_blood_panel", "Fasting Glucose + Insulin Blood Panel", "Standard venous draw"),
        ("brachial_bp_cuff_only", "Home Oscillometric BP Cuff", "Non-ionizing cuff"),
    ]

    ranked: list[dict[str, Any]] = []
    for assay_id, label, modality in assays:
        _, sigmas = _assay_obs(assay_id, nominal)
        m = len(sigmas)
        jac = [[0.0] * k for _ in range(m)]
        for j, name in enumerate(names):
            v0 = nominal[name]
            d = max(1e-6, abs(v0) * 0.02)
            pp = dict(nominal)
            pm = dict(nominal)
            pp[name] = v0 + d
            pm[name] = max(1e-9, v0 - d)
            yp, _ = _assay_obs(assay_id, pp)
            ym, _ = _assay_obs(assay_id, pm)
            for i in range(m):
                jac[i][j] = ((yp[i] - ym[i]) / (pp[name] - pm[name]) * v0) / sigmas[i]
        post_fim = [
            [prior_fim[a][b] + sum(jac[i][a] * jac[i][b] for i in range(m)) for b in range(k)]
            for a in range(k)
        ]
        info_gain_nats = max(0.0, 0.5 * (_logdet_spd(post_fim) - base_logdet))
        ranked.append(
            {
                "assay_id": assay_id,
                "label": label,
                "modality": modality,
                "d_optimal_info_gain_nats": round(info_gain_nats, 3),
                "alara_compliant": True,
            }
        )
    ranked.sort(key=lambda r: r["d_optimal_info_gain_nats"], reverse=True)
    return {
        "criterion": "Bayesian D-Optimality (0.5 * Delta log det FIM, nats)",
        "alara_policy": "Only non-ionizing clinical modalities evaluated; CT/PET excluded.",
        "ranked_assays": ranked,
    }
