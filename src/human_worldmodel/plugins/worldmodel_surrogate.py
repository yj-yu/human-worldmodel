"""Unified AI World Model Surrogate, Analytical UQ Propagation & OOD Extrapolation Guard Plugin."""

from __future__ import annotations

import math
from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.coupling.numerics import Z_90, clamp
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation

# Calibration envelope (lo, hi, scale) for each of the 7 Intervention action inputs
_OOD_ENVELOPE: tuple[tuple[str, float, float, float], ...] = (
    ("exercise_minutes", 0.0, 150.0, 60.0),
    ("exercise_intensity", 0.0, 0.95, 0.25),
    ("resistance_load_bw", 0.0, 2.0, 0.60),
    ("sleep_hours", 4.5, 10.5, 1.50),
    ("carbohydrate_grams", 50.0, 450.0, 100.0),
    ("protein_grams", 40.0, 260.0, 60.0),
    ("stress_index", 0.0, 0.90, 0.25),
)


def _extract_stds(
    uncertainty: dict[str, UncertaintyBounds],
    key: str,
    default_epi: float,
    default_ale: float,
) -> tuple[float, float]:
    """Extract (epistemic_std, aleatoric_std) from upstream UncertaintyBounds with safe fallback."""
    ub = uncertainty.get(key)
    if ub is None:
        return default_epi, default_ale
    if ub.epistemic_std is not None and ub.aleatoric_std is not None:
        return max(0.0, ub.epistemic_std), max(0.0, ub.aleatoric_std)
    total = max(0.0, (ub.ci90_high - ub.ci90_low) / (2.0 * Z_90))
    return total * 0.75, total * 0.66


class AIWorldModelSurrogatePlugin(BioPlugin):
    """Synthesizes all scales into unified whole-body resilience, propagated UQ & OOD safety guards."""

    metadata = BioPluginMetadata(
        plugin_id="bio.ai_worldmodel_surrogate",
        name="Unified AI World Model Surrogate (Evolution Slot)",
        version="0.3.0",
        body_system_ids=(
            "musculoskeletal",
            "cardiovascular",
            "endocrine_metabolic",
            "respiratory",
            "nervous",
            "digestive_hepatic",
            "renal_urinary",
            "immune_hematologic",
            "integumentary",
            "cellular_genomic",
        ),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=99,
        supported_modalities=("all",),
        native_python_packages=("torch", "jax", "onnxruntime"),
        native_cli_tools=(),
        description=(
            "Integrates cross-scale states into composite whole-body resilience, metabolic health, "
            "allostatic load, aging-pace metrics, analytical epistemic/aleatoric UQ propagation, "
            "and out-of-distribution (OOD) extrapolation warning flags."
        ),
        temporal_tier=4,
        substep_dt_seconds=None,
        fidelity_basis="abstract_surrogate",
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {"active_surrogate_version": 1.0}
        self._param_stds = {"active_surrogate_version": 0.0}

    def effective_fidelity_basis(self) -> str:
        """Remains abstract_surrogate unless an explicit native world-model solver is active."""
        if self._native_solver_active:
            return "native_solver"
        return "abstract_surrogate"

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        if observations:
            self._evidence_modalities.add("multimodal_assimilated")
            self._upgrade_fidelity(FidelityLevel.L1)
        return {"updated_parameters": {}, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()

        recovery = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "recovery_score", 60.0)
        glucose = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 92.0)
        sbp = next_state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0)
        injury_risk = next_state.get_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.25)
        inflammation = next_state.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.25)
        cns_fatigue = next_state.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.2)

        metabolic_score = clamp(100.0 - abs(glucose - 85.0) * 1.4, 0.0, 100.0)
        allostatic_load = clamp(0.35 * inflammation + 0.35 * cns_fatigue + 0.30 * injury_risk, 0.0, 1.0)
        whole_body_resilience = clamp(
            0.45 * recovery + 0.35 * metabolic_score + 20.0 * (1.0 - allostatic_load),
            0.0,
            100.0,
        )
        # Biological aging pace proxy (1.0 = chronological pace; <1.0 slower, >1.0 accelerated)
        aging_pace = clamp(0.80 + 0.45 * allostatic_load + max(0.0, glucose - 95.0) * 0.004, 0.65, 1.45)

        # --- Out-of-Distribution (OOD) Extrapolation Distance & Warning Flag ---
        sq_dist = 0.0
        ood_reasons: list[str] = []
        state_extreme = False
        for field_name, lo, hi, scale in _OOD_ENVELOPE:
            raw_val = getattr(intervention, field_name)
            try:
                val = float(raw_val)
            except (TypeError, ValueError):
                val = float("nan")
            if isinstance(raw_val, bool) or not math.isfinite(val):
                state_extreme = True
                sq_dist += 4.0
                ood_reasons.append(f"{field_name}=non_finite({raw_val!r})")
            elif val < lo:
                d = min((lo - val) / scale, 1e6)
                sq_dist += d * d
                ood_reasons.append(f"{field_name}={val:.2f}<{lo:.2f}")
            elif val > hi:
                d = min((val - hi) / scale, 1e6)
                sq_dist += d * d
                ood_reasons.append(f"{field_name}={val:.2f}>{hi:.2f}")

        d_ood = min(math.sqrt(sq_dist), 1e6) if math.isfinite(sq_dist) else 1e6
        if not math.isfinite(glucose) or glucose < 60.0 or glucose > 220.0:
            state_extreme = True
            ood_reasons.append(f"fasting_glucose_mg_dl={glucose:.1f}")
        if not math.isfinite(sbp) or sbp > 175.0:
            state_extreme = True
            ood_reasons.append(f"systolic_bp_mmhg={sbp:.1f}")
        if not math.isfinite(injury_risk) or injury_risk > 0.85:
            state_extreme = True
            ood_reasons.append(f"structural_injury_risk_index={injury_risk:.2f}")

        ood_warning_flag = 1.0 if (d_ood >= 1.0 or state_extreme) else 0.0

        # --- Analytical Epistemic/Aleatoric Variance Propagation ---
        g_epi, g_ale = _extract_stds(next_state.uncertainty, "physiology.fasting_glucose_mg_dl", 3.5, 3.2)
        hrv_epi, hrv_ale = _extract_stds(next_state.uncertainty, "physiology.hrv_rmssd_ms", 5.4, 4.5)
        infl_epi, infl_ale = _extract_stds(next_state.uncertainty, "cellular.systemic_inflammation_index", 0.055, 0.035)
        cns_epi, cns_ale = _extract_stds(next_state.uncertainty, "neural.cns_fatigue_index", 0.04, 0.035)
        inj_epi, inj_ale = _extract_stds(next_state.uncertainty, "tissue_fem.structural_injury_risk_index", 0.04, 0.02)

        ood_epi = min(4.5 * max(0.0, d_ood - 0.5), 1e6)
        if state_extreme:
            ood_epi = max(ood_epi, 3.5)

        res_epi = math.sqrt(
            (0.49 * g_epi) ** 2
            + (0.45 * hrv_epi) ** 2
            + (7.0 * infl_epi) ** 2
            + (7.0 * cns_epi) ** 2
            + (6.0 * inj_epi) ** 2
            + (ood_epi**2)
        )
        res_ale = math.sqrt(
            (0.49 * g_ale) ** 2
            + (0.45 * hrv_ale) ** 2
            + (7.0 * infl_ale) ** 2
            + (7.0 * cns_ale) ** 2
            + (6.0 * inj_ale) ** 2
            + (1.5**2)
        )

        aging_epi = math.sqrt(
            (0.1575 * infl_epi) ** 2
            + (0.1575 * cns_epi) ** 2
            + (0.135 * inj_epi) ** 2
            + (0.004 * g_epi) ** 2
            + (0.015 * max(0.0, d_ood - 0.5)) ** 2
        )
        aging_ale = math.sqrt(
            (0.1575 * infl_ale) ** 2
            + (0.1575 * cns_ale) ** 2
            + (0.135 * inj_ale) ** 2
            + (0.004 * g_ale) ** 2
            + (0.01**2)
        )

        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "whole_body_resilience_score",
            round(whole_body_resilience, 1),
            self.make_uncertainty_bounds(
                whole_body_resilience,
                epistemic_std=res_epi,
                aleatoric_std=res_ale,
                min_val=0.0,
                max_val=100.0,
                decimals=1,
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "allostatic_load_index", round(allostatic_load, 4))
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "biological_aging_pace",
            round(aging_pace, 3),
            self.make_uncertainty_bounds(
                aging_pace,
                epistemic_std=aging_epi,
                aleatoric_std=aging_ale,
                min_val=0.5,
                max_val=1.8,
                decimals=3,
            ),
        )
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag", ood_warning_flag)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "ood_distance", round(d_ood, 4))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "ood_distance": round(d_ood, 4),
                "ood_warning_flag": ood_warning_flag,
                "ood_reasons": ood_reasons,
                "resilience_epistemic_std": round(res_epi, 4),
                "resilience_aleatoric_std": round(res_ale, 4),
                "fidelity_basis": self.effective_fidelity_basis(),
                "calibration_status": self.calibration_status(),
            }
        )

        return EngineStepResult(state=next_state, emitted_boundaries=())
