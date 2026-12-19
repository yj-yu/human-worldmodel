"""Guyton Cardiorenal Pressure-Natriuresis & Sodium-Volume-Blood-Pressure ODE Engine.

Implements a mechanistic 4-state cardiorenal homeostasis model grounded in Guyton
pressure-natriuresis physiology (PMC10817438, 2024 review):
  - Extracellular Fluid (ECF) volume (L)
  - Total peripheral resistance / endothelial NO-modulated vascular tone
  - Renal pressure-natriuresis setpoint shifted by RAAS, SNS stress, eGFR nephron mass,
    and genetic salt-sensitivity phenotype
  - Multi-day systolic / diastolic / mean arterial pressure (MAP) trajectory under
    varying dietary sodium (g/day) and potassium (g/day) intake.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

CARDIORENAL_RESEARCH_NOTICE = (
    "Non-diagnostic mechanistic Guyton cardiorenal research simulation; does not replace "
    "clinical hypertension management or nephrology evaluation."
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


@dataclass(frozen=True)
class CardiorenalDayPoint:
    day: int
    ecf_volume_l: float
    urinary_na_excretion_g: float
    net_na_balance_g: float
    raas_activity: float
    vascular_resistance_index: float
    map_mmhg: float
    systolic_bp_mmhg: float
    diastolic_bp_mmhg: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "day": self.day,
            "ecf_volume_l": round(self.ecf_volume_l, 3),
            "urinary_na_excretion_g": round(self.urinary_na_excretion_g, 3),
            "net_na_balance_g": round(self.net_na_balance_g, 3),
            "raas_activity": round(self.raas_activity, 3),
            "vascular_resistance_index": round(self.vascular_resistance_index, 3),
            "map_mmhg": round(self.map_mmhg, 1),
            "systolic_bp_mmhg": round(self.systolic_bp_mmhg, 1),
            "diastolic_bp_mmhg": round(self.diastolic_bp_mmhg, 1),
        }


@dataclass(frozen=True)
class CardiorenalSimulationResult:
    sodium_intake_g_day: float
    potassium_intake_g_day: float
    egfr_ml_min_173m2: float
    salt_sensitivity_index: float
    baseline_sbp_mmhg: float
    steady_state_sbp_mmhg: float
    steady_state_dbp_mmhg: float
    delta_sbp_mmhg: float
    pressure_natriuresis_shift_mmhg: float
    trajectory: tuple[CardiorenalDayPoint, ...]
    citation_ref_id: str = "guyton_cardiorenal_2024"
    safety_notice: str = CARDIORENAL_RESEARCH_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "sodium_intake_g_day": round(self.sodium_intake_g_day, 2),
            "potassium_intake_g_day": round(self.potassium_intake_g_day, 2),
            "egfr_ml_min_173m2": round(self.egfr_ml_min_173m2, 1),
            "salt_sensitivity_index": round(self.salt_sensitivity_index, 3),
            "baseline_sbp_mmhg": round(self.baseline_sbp_mmhg, 1),
            "steady_state_sbp_mmhg": round(self.steady_state_sbp_mmhg, 1),
            "steady_state_dbp_mmhg": round(self.steady_state_dbp_mmhg, 1),
            "delta_sbp_mmhg": round(self.delta_sbp_mmhg, 1),
            "pressure_natriuresis_shift_mmhg": round(self.pressure_natriuresis_shift_mmhg, 2),
            "trajectory": [pt.to_dict() for pt in self.trajectory],
            "citation_ref_id": self.citation_ref_id,
            "safety_notice": self.safety_notice,
        }


class CardiorenalODEEngine:
    """Multi-day RK2 mechanistic ODE of Guyton renal pressure-natriuresis and BP regulation."""

    def simulate(
        self,
        *,
        days: int = 14,
        sodium_intake_g_day: float = 3.6,  # Korean average ~3.2-4.2 g Na/day (WHO target <2.0g)
        potassium_intake_g_day: float = 2.8,  # WHO target >=3.5 g/day (natriuretic counter-effect)
        egfr_ml_min_173m2: float = 100.0,
        stress_sns_index: float = 0.30,
        salt_sensitivity_index: float = 0.35,  # 0.15 salt-resistant .. 0.85 strongly salt-sensitive
        baseline_map_mmhg: float = 89.0,
        body_mass_kg: float = 72.0,
    ) -> CardiorenalSimulationResult:
        """Integrate ECF volume, renal Na+ excretion, RAAS tone, and MAP over `days`."""
        n_days = max(1, min(90, int(days)))
        na_in = _clamp(sodium_intake_g_day, 0.5, 10.0)
        k_in = _clamp(potassium_intake_g_day, 1.0, 6.5)
        egfr = _clamp(egfr_ml_min_173m2, 15.0, 140.0)
        sns = _clamp(stress_sns_index, 0.0, 1.0)
        salt_sens = _clamp(salt_sensitivity_index, 0.10, 0.95)

        # Nephron filtration capacity and potassium-mediated NCC natriuretic benefit
        nephron_frac = _clamp(egfr / 100.0, 0.20, 1.15)
        k_natriuresis_shift = -2.8 * (k_in - 2.8)  # higher K+ shifts P-N curve leftward (lower BP)

        # Effective salt sensitivity amplifies sharply as eGFR declines (PMC10817438)
        eff_salt_sens = _clamp(salt_sens + max(0.0, 1.0 - nephron_frac) * 0.65, 0.12, 1.25)

        # Baseline ECF volume ~20% body mass
        ecf0 = max(10.0, 0.20 * float(body_mass_kg))
        ecf = ecf0
        raas = 0.55
        tpr = 1.00
        map_val = float(baseline_map_mmhg)

        # Sub-daily integration (4 steps/day) for stiff ODE stability
        substeps = 4
        dt = 1.0 / substeps
        points: list[CardiorenalDayPoint] = []

        # Baseline pressure-natriuresis slope (g Na/day per mmHg above setpoint)
        pn_slope = (0.34 / max(0.30, eff_salt_sens)) * (0.55 + 0.45 * nephron_frac)
        base_setpoint = baseline_map_mmhg - 2.3 / pn_slope  # at Na=2.3g/d, MAP=baseline

        def _sbp_dbp(m_mmhg: float, tpr_val: float) -> tuple[float, float]:
            pulse_p = _clamp(40.0 + 16.0 * (tpr_val - 1.0) + 0.22 * max(0.0, m_mmhg - 90.0), 30.0, 80.0)
            dbp = m_mmhg - pulse_p / 3.0
            sbp = dbp + pulse_p
            return sbp, dbp

        base_sbp, _ = _sbp_dbp(baseline_map_mmhg, 1.0)
        shift_mmhg = 0.0

        for day in range(1, n_days + 1):
            last_na_out = na_in
            for _ in range(substeps):
                # Rightward shift of pressure-natriuresis curve from RAAS, SNS, and reduced eGFR
                shift_mmhg = (
                    11.5 * (raas - 0.50)
                    + 9.5 * (sns - 0.25)
                    + 12.0 * max(0.0, 1.0 - nephron_frac)
                    + k_natriuresis_shift
                )
                eff_setpoint = base_setpoint + shift_mmhg

                # Urinary sodium excretion (g/day)
                na_out = _clamp(pn_slope * max(0.0, map_val - eff_setpoint), 0.2, 12.0)
                last_na_out = na_out
                net_na = na_in - na_out  # g Na / day

                # ECF expansion: ~0.31 L isotonic water retained per 1 g excess Na+ (osmotic balance)
                d_ecf = 0.31 * net_na - 0.22 * (ecf - ecf0)
                ecf = _clamp(ecf + d_ecf * dt, ecf0 * 0.85, ecf0 * 1.35)

                # RAAS negative feedback suppressed by volume expansion, activated by SNS & low eGFR
                vol_ratio = (ecf - ecf0) / ecf0
                raas_target = _clamp(
                    0.55 + 0.45 * sns + 0.35 * max(0.0, 1.0 - nephron_frac) - 2.4 * vol_ratio * (1.0 - 0.55 * eff_salt_sens),
                    0.12,
                    1.65,
                )
                raas += (raas_target - raas) * 0.85 * dt

                # Vascular autoregulation & endothelial NO inhibition under Na+ overload / RAAS / SNS
                tpr_target = _clamp(
                    1.0 + 1.45 * max(0.0, vol_ratio) + 0.16 * (raas - 0.50) + 0.18 * (sns - 0.25) + 0.018 * max(0.0, na_in - 2.3) * eff_salt_sens,
                    0.78,
                    1.65,
                )
                tpr += (tpr_target - tpr) * 0.45 * dt

                # Cardiac output (Frank-Starling from ECF volume) * TPR -> MAP
                co_factor = 1.0 + 1.15 * vol_ratio
                map_target = _clamp(baseline_map_mmhg * co_factor * tpr, 65.0, 148.0)
                map_val += (map_target - map_val) * 0.65 * dt

            sbp, dbp = _sbp_dbp(map_val, tpr)
            points.append(
                CardiorenalDayPoint(
                    day=day,
                    ecf_volume_l=ecf,
                    urinary_na_excretion_g=last_na_out,
                    net_na_balance_g=na_in - last_na_out,
                    raas_activity=raas,
                    vascular_resistance_index=tpr,
                    map_mmhg=map_val,
                    systolic_bp_mmhg=sbp,
                    diastolic_bp_mmhg=dbp,
                )
            )

        end = points[-1]
        return CardiorenalSimulationResult(
            sodium_intake_g_day=na_in,
            potassium_intake_g_day=k_in,
            egfr_ml_min_173m2=egfr,
            salt_sensitivity_index=eff_salt_sens,
            baseline_sbp_mmhg=base_sbp,
            steady_state_sbp_mmhg=end.systolic_bp_mmhg,
            steady_state_dbp_mmhg=end.diastolic_bp_mmhg,
            delta_sbp_mmhg=end.systolic_bp_mmhg - base_sbp,
            pressure_natriuresis_shift_mmhg=shift_mmhg,
            trajectory=tuple(points),
        )
