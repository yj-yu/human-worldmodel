"""Multi-axis endocrine homeostatic feedback engine (HPA, HPT, Anabolic/Catabolic, RAAS)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


@dataclass(frozen=True)
class EndocrineState:
    """Snapshot of major neuroendocrine axes and homeostatic ratios."""

    # HPA Axis
    morning_cortisol_ug_dl: float
    mean_cortisol_ug_dl: float
    hpa_feedback_gain: float
    # HPT Axis (Thyroid / BMR)
    tsh_miu_l: float
    free_t4_ng_dl: float
    bmr_thyroid_multiplier: float
    # Anabolic / Catabolic Axis
    anabolic_index: float  # Composite Testosterone / IGF-1 / GH proxy (0.4..1.5)
    anabolic_catabolic_ratio: float
    nocturnal_gh_pulse_index: float
    # RAAS & Fluid-Electrolyte Axis
    raas_activity_index: float  # 0..1
    aldosterone_retention_factor: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "hpa_axis": {
                "morning_cortisol_ug_dl": round(self.morning_cortisol_ug_dl, 2),
                "mean_cortisol_ug_dl": round(self.mean_cortisol_ug_dl, 2),
                "hpa_feedback_gain": round(self.hpa_feedback_gain, 3),
            },
            "hpt_axis": {
                "tsh_miu_l": round(self.tsh_miu_l, 2),
                "free_t4_ng_dl": round(self.free_t4_ng_dl, 2),
                "bmr_thyroid_multiplier": round(self.bmr_thyroid_multiplier, 3),
            },
            "anabolic_catabolic_axis": {
                "anabolic_index": round(self.anabolic_index, 3),
                "anabolic_catabolic_ratio": round(self.anabolic_catabolic_ratio, 3),
                "nocturnal_gh_pulse_index": round(self.nocturnal_gh_pulse_index, 3),
            },
            "raas_axis": {
                "raas_activity_index": round(self.raas_activity_index, 3),
                "aldosterone_retention_factor": round(self.aldosterone_retention_factor, 3),
            },
        }


class EndocrineSystemEngine:
    """Couples HPA, HPT, Anabolic/Catabolic, and RAAS endocrine feedback loops."""

    def __init__(
        self,
        baseline_tsh_miu_l: float = 1.8,
        baseline_free_t4_ng_dl: float = 1.25,
        baseline_anabolic_index: float = 1.0,
    ) -> None:
        self.baseline_tsh_miu_l = float(baseline_tsh_miu_l)
        self.baseline_free_t4_ng_dl = float(baseline_free_t4_ng_dl)
        self.baseline_anabolic_index = float(baseline_anabolic_index)

    def evaluate(
        self,
        *,
        sleep_hours: float = 7.5,
        stress_index: float = 0.3,
        resistance_load_bw: float = 0.4,
        exercise_minutes: float = 40.0,
        protein_grams: float = 115.0,
        body_mass_kg: float = 72.0,
        systolic_bp_mmhg: float = 116.0,
        hydration_index: float = 0.95,
        circadian_alignment: float = 0.90,
        peak_cortisol_ug_dl: float = 17.5,
        mean_cortisol_ug_dl: float = 10.5,
        systemic_inflammation: float = 0.20,
    ) -> EndocrineState:
        """Compute homeostatic endocrine equilibrium across all 4 neuroendocrine axes."""
        # 1. HPA Negative Feedback: chronic stress & inflammation blunt glucocorticoid feedback
        hpa_feedback_gain = _clamp(
            1.0 - 0.35 * _clamp(stress_index, 0.0, 1.0) - 0.25 * _clamp(systemic_inflammation, 0.0, 1.0),
            0.35,
            1.15,
        )
        effective_mean_cort = _clamp(mean_cortisol_ug_dl / max(hpa_feedback_gain, 0.5), 4.0, 32.0)

        # 2. HPT Axis (Thyroid): severe caloric/sleep stress slightly downregulates T3/BMR
        sleep_factor = _clamp(sleep_hours / 7.5, 0.5, 1.15)
        tsh = _clamp(self.baseline_tsh_miu_l * (1.0 + 0.12 * (1.0 - circadian_alignment)), 0.4, 8.0)
        free_t4 = _clamp(self.baseline_free_t4_ng_dl * (1.0 - 0.05 * max(0.0, stress_index - 0.5)), 0.7, 2.0)
        bmr_mult = _clamp(0.92 + 0.08 * (free_t4 / 1.25) - 0.04 * max(0.0, 1.0 - sleep_factor), 0.80, 1.20)

        # 3. Anabolic / Catabolic Balance (GH slow-wave sleep pulse + resistance stimulus vs cortisol)
        nocturnal_gh = _clamp((sleep_hours / 7.8) * circadian_alignment * (1.0 - 0.22 * stress_index), 0.25, 1.25)
        resistance_stim = _clamp(0.18 * resistance_load_bw + 0.10 * min(1.0, exercise_minutes / 60.0), 0.0, 0.32)
        protein_adequacy = _clamp(protein_grams / max(1.3 * body_mass_kg, 40.0), 0.6, 1.15)
        anabolic_idx = _clamp(
            self.baseline_anabolic_index * (0.72 + 0.28 * nocturnal_gh) * (0.85 + resistance_stim) * (0.85 + 0.15 * protein_adequacy),
            0.40,
            1.50,
        )
        cortisol_norm = max(0.45, effective_mean_cort / 11.0)
        anabolic_catabolic_ratio = _clamp(anabolic_idx / cortisol_norm, 0.25, 2.20)

        # 4. RAAS Axis: activated by hypovolemia/dehydration & sympathetic stress; suppressed by high BP
        dehydration_drive = _clamp((1.0 - hydration_index) * 2.2, 0.0, 0.75)
        bp_suppression = _clamp((systolic_bp_mmhg - 115.0) / 70.0, -0.25, 0.45)
        raas_activity = _clamp(0.32 + dehydration_drive + 0.28 * stress_index - 0.30 * bp_suppression, 0.05, 1.0)
        aldosterone_retention = _clamp(0.85 + 0.35 * raas_activity, 0.80, 1.30)

        return EndocrineState(
            morning_cortisol_ug_dl=peak_cortisol_ug_dl,
            mean_cortisol_ug_dl=effective_mean_cort,
            hpa_feedback_gain=hpa_feedback_gain,
            tsh_miu_l=tsh,
            free_t4_ng_dl=free_t4,
            bmr_thyroid_multiplier=bmr_mult,
            anabolic_index=anabolic_idx,
            anabolic_catabolic_ratio=anabolic_catabolic_ratio,
            nocturnal_gh_pulse_index=nocturnal_gh,
            raas_activity_index=raas_activity,
            aldosterone_retention_factor=aldosterone_retention,
        )
