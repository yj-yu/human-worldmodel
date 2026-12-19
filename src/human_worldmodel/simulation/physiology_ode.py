"""Publication-grade continuous-time mechanistic biophysical ODE engines (RK45).

Implements three multiscale continuous-time physiological systems using adaptive RK45:
  1. `DallaManGlucoseInsulinODE` (minutes-resolution, 24h CGM):
     6-state oral meal absorption (stomach solid/liquid + gut), plasma glucose, remote
     insulin action, plasma insulin, circadian insulin sensitivity (Scheer PNAS 2015),
     and exercise GLUT4 non-insulin-mediated glucose uptake (Dalla Man IEEE TBME 2007/2009).
  2. `WindkesselCardiacPVODE` (millisecond-resolution beat-to-beat cardiac cycle):
     Suga-Sagawa double-Hill time-varying LV elastance E(t) coupled to 3-element
     Windkessel (Rc, Rp, Ca) with mitral/aortic valve diodes, producing true LV
     Pressure-Volume (PV) loops, LVEF, Stroke Work, and Ea/Ees ventriculo-arterial coupling.
  3. `ImmuneMicrobiomeODE` (hours-resolution, 7-day dynamics):
     6-state gut SCFA, intestinal tight-junction barrier, portal LPS endotoxemia,
     transient exercise myokine IL-6 pulse, pro-inflammatory macrophage TNF-alpha,
     and anti-inflammatory IL-10 resolution dynamics.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

from human_worldmodel.simulation.integrator import solve_rk45_dormand_prince

PHYSIOLOGY_ODE_NOTICE = (
    "Non-diagnostic mechanistic biophysical ODE simulation for academic research & SNUH "
    "collaborative validation; never use for insulin dosing, cardiology diagnosis, or prescribing."
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


# =============================================================================
# 1. DALLA MAN / UVA-PADOVA-INSPIRED ORAL MEAL GLUCOSE-INSULIN-EXERCISE ODE
# =============================================================================
@dataclass(frozen=True)
class MealEvent:
    time_min: float  # minutes from midnight (0..1440+)
    carbs_g: float  # grams of carbohydrate
    glycemic_index: float = 0.65  # 0.35 low-GI .. 1.0 high-GI (scales gastric emptying)


@dataclass(frozen=True)
class ExerciseBout:
    start_min: float
    duration_min: float
    intensity: float = 0.65  # 0..1 fraction of VO2max


@dataclass(frozen=True)
class GlucoseInsulinParameters:
    """Physiological parameters for 6-state Dalla Man / Bergman-Oral CGM ODE."""

    basal_glucose_mg_dl: float = 90.0
    basal_insulin_uu_ml: float = 6.5
    sg_per_min: float = 0.018  # Glucose effectiveness (min^-1)
    si_per_min_per_uu: float = 0.00058  # Insulin sensitivity (min^-1 / (uU/mL))
    p2_per_min: float = 0.025  # Remote insulin action decay rate (min^-1)
    beta_secretion_gain: float = 0.14  # Pancreatic beta-cell responsiveness (postprandial peak ~55-80 uU/mL)
    insulin_clearance_per_min: float = 0.12  # Hepatic + renal insulin clearance (min^-1)
    k_gri_per_min: float = 0.055  # Stomach solid -> liquid grinding rate (min^-1)
    k_empt_per_min: float = 0.036  # Gastric emptying rate to gut (min^-1)
    k_abs_per_min: float = 0.048  # Gut absorption rate into plasma (min^-1)
    vg_dl_per_kg: float = 1.88  # Glucose distribution volume (dL/kg)
    body_mass_kg: float = 72.0
    circadian_amplitude: float = 0.22  # Scheer PNAS 2015 diurnal SI swing (+/-22%)
    exercise_nimgu_gain: float = 0.018  # Insulin-independent GLUT4 uptake during exercise


@dataclass(frozen=True)
class CGMSimulationResult:
    times_min: tuple[float, ...]
    glucose_mg_dl: tuple[float, ...]
    insulin_uu_ml: tuple[float, ...]
    mean_glucose_mg_dl: float
    sd_glucose_mg_dl: float
    cv_pct: float
    gmi_pct: float  # ADA Glucose Management Indicator = 3.31 + 0.02392 * mean_mg_dl
    tir_70_180_pct: float
    titr_70_140_pct: float
    tar_gt_180_pct: float
    tbr_lt_70_pct: float
    peak_glucose_mg_dl: float
    nadir_glucose_mg_dl: float
    mage_mg_dl: float
    rk45_steps: int
    citation_ref_id: str = "dalla_man_2007_glucose"
    safety_notice: str = PHYSIOLOGY_ODE_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "mean_glucose_mg_dl": round(self.mean_glucose_mg_dl, 2),
            "sd_glucose_mg_dl": round(self.sd_glucose_mg_dl, 2),
            "cv_pct": round(self.cv_pct, 2),
            "gmi_pct": round(self.gmi_pct, 2),
            "tir_70_180_pct": round(self.tir_70_180_pct, 1),
            "titr_70_140_pct": round(self.titr_70_140_pct, 1),
            "tar_gt_180_pct": round(self.tar_gt_180_pct, 1),
            "tbr_lt_70_pct": round(self.tbr_lt_70_pct, 1),
            "peak_glucose_mg_dl": round(self.peak_glucose_mg_dl, 1),
            "nadir_glucose_mg_dl": round(self.nadir_glucose_mg_dl, 1),
            "mage_mg_dl": round(self.mage_mg_dl, 1),
            "rk45_steps": self.rk45_steps,
            "n_samples": len(self.times_min),
            "citation_ref_id": self.citation_ref_id,
            "safety_notice": self.safety_notice,
        }


class DallaManGlucoseInsulinODE:
    """Adaptive RK45 6-state oral meal glucose-insulin-exercise-circadian CGM simulator."""

    def simulate_day(
        self,
        *,
        params: GlucoseInsulinParameters | None = None,
        meals: list[MealEvent] | None = None,
        exercise: list[ExerciseBout] | None = None,
        duration_min: float = 1440.0,
        sample_interval_min: float = 5.0,
    ) -> CGMSimulationResult:
        p = params or GlucoseInsulinParameters()
        meal_list = meals if meals is not None else [
            MealEvent(time_min=480.0, carbs_g=55.0, glycemic_index=0.60),  # 08:00 Breakfast
            MealEvent(time_min=750.0, carbs_g=75.0, glycemic_index=0.68),  # 12:30 Lunch
            MealEvent(time_min=1140.0, carbs_g=70.0, glycemic_index=0.65),  # 19:00 Dinner
        ]
        ex_list = exercise if exercise is not None else []
        vg_dl = max(40.0, p.vg_dl_per_kg * p.body_mass_kg)
        # Convert grams of glucose -> mg/dL appearance scale (1 g = 1000 mg, ~90% oral bioavailability)
        f_bio = 0.90

        def _meal_input_mg_per_min(t: float) -> tuple[float, float]:
            # Smooth 15-minute Gaussian eating impulse conserving total meal carbohydrate mass
            rate = 0.0
            gi_acc = 0.0
            for m in meal_list:
                dt = t - m.time_min
                if -25.0 <= dt <= 45.0:
                    sigma = 6.0
                    g_val = (m.carbs_g * 1000.0) * math.exp(-0.5 * ((dt - 8.0) / sigma) ** 2) / (sigma * math.sqrt(2.0 * math.pi))
                    rate += g_val
                    gi_acc += g_val * m.glycemic_index
            eff_gi = (gi_acc / rate) if rate > 1e-6 else 0.65
            return rate, eff_gi

        def _exercise_intensity(t: float) -> float:
            total = 0.0
            for bout in ex_list:
                if bout.start_min <= t <= bout.start_min + bout.duration_min:
                    total = max(total, bout.intensity)
                elif bout.start_min + bout.duration_min < t <= bout.start_min + bout.duration_min + 120.0:
                    # 2-hour post-exercise GLUT4 tail decay
                    decay = math.exp(-(t - (bout.start_min + bout.duration_min)) / 45.0)
                    total = max(total, 0.35 * bout.intensity * decay)
            return total

        def rhs(t: float, y: list[float]) -> list[float]:
            q_sto1, q_sto2, q_gut, g_p, x_act, i_p = y
            d_in, eff_gi = _meal_input_mg_per_min(t)
            gi_mult = 0.70 + 0.60 * eff_gi

            # 3-compartment GI tract (Dalla Man 2006/2007)
            dq_sto1 = d_in - p.k_gri_per_min * q_sto1
            dq_sto2 = p.k_gri_per_min * q_sto1 - (p.k_empt_per_min * gi_mult) * q_sto2
            dq_gut = (p.k_empt_per_min * gi_mult) * q_sto2 - p.k_abs_per_min * q_gut
            ra_mg_dl_per_min = (f_bio * p.k_abs_per_min * q_gut) / vg_dl

            # Diurnal insulin sensitivity rhythm (peaks ~09:30, trough ~21:30; Scheer PNAS 2015)
            hour = (t / 60.0) % 24.0
            circ_si = 1.0 + p.circadian_amplitude * math.cos(2.0 * math.pi * (hour - 9.5) / 24.0)

            # Exercise non-insulin-mediated glucose uptake (GLUT4)
            ex_u = p.exercise_nimgu_gain * _exercise_intensity(t)

            # Renal glucose excretion above threshold ~180 mg/dL
            renal_clear = 0.0011 * max(0.0, g_p - 180.0)

            # Bergman-Dalla Man plasma glucose, remote insulin action, plasma insulin
            dg = (
                -p.sg_per_min * (g_p - p.basal_glucose_mg_dl)
                - (x_act * circ_si + ex_u) * g_p
                + ra_mg_dl_per_min
                - renal_clear
            )
            dx = -p.p2_per_min * x_act + p.p2_per_min * p.si_per_min_per_uu * max(0.0, i_p - p.basal_insulin_uu_ml)
            # Pancreatic beta-cell secretion above basal threshold + counter-regulatory floor
            secretion = p.beta_secretion_gain * max(0.0, g_p - (p.basal_glucose_mg_dl - 4.0))
            di = secretion - p.insulin_clearance_per_min * (i_p - p.basal_insulin_uu_ml)
            return [dq_sto1, dq_sto2, dq_gut, dg, dx, di]

        n_pts = int(round(duration_min / sample_interval_min)) + 1
        t_eval = [i * sample_interval_min for i in range(n_pts)]
        y0 = [0.0, 0.0, 0.0, p.basal_glucose_mg_dl, 0.0, p.basal_insulin_uu_ml]

        sol = solve_rk45_dormand_prince(
            rhs,
            y0,
            (0.0, duration_min),
            t_eval=t_eval,
            rtol=1e-5,
            atol=1e-7,
            h_init=1.0,
            h_max=5.0,
            non_negative_indices=(0, 1, 2, 3, 4, 5),
        )
        g_vals = [s[3] for s in sol.states]
        i_vals = [s[5] for s in sol.states]
        n = max(1, len(g_vals))
        mean_g = sum(g_vals) / n
        sd_g = math.sqrt(sum((v - mean_g) ** 2 for v in g_vals) / n)
        cv = (sd_g / max(1.0, mean_g)) * 100.0
        gmi = 3.31 + 0.02392 * mean_g
        tir = 100.0 * sum(1 for v in g_vals if 70.0 <= v <= 180.0) / n
        titr = 100.0 * sum(1 for v in g_vals if 70.0 <= v <= 140.0) / n
        tar = 100.0 * sum(1 for v in g_vals if v > 180.0) / n
        tbr = 100.0 * sum(1 for v in g_vals if v < 70.0) / n

        # MAGE: mean amplitude of local excursions exceeding 1 SD
        extrema: list[float] = [g_vals[0]]
        for idx in range(1, n - 1):
            if (g_vals[idx] >= g_vals[idx - 1] and g_vals[idx] > g_vals[idx + 1]) or (
                g_vals[idx] <= g_vals[idx - 1] and g_vals[idx] < g_vals[idx + 1]
            ):
                extrema.append(g_vals[idx])
        extrema.append(g_vals[-1])
        excursions = [
            abs(extrema[j + 1] - extrema[j])
            for j in range(len(extrema) - 1)
            if abs(extrema[j + 1] - extrema[j]) >= max(5.0, sd_g)
        ]
        mage = sum(excursions) / len(excursions) if excursions else (max(g_vals) - min(g_vals))

        return CGMSimulationResult(
            times_min=sol.times,
            glucose_mg_dl=tuple(round(v, 2) for v in g_vals),
            insulin_uu_ml=tuple(round(v, 2) for v in i_vals),
            mean_glucose_mg_dl=mean_g,
            sd_glucose_mg_dl=sd_g,
            cv_pct=cv,
            gmi_pct=gmi,
            tir_70_180_pct=tir,
            titr_70_140_pct=titr,
            tar_gt_180_pct=tar,
            tbr_lt_70_pct=tbr,
            peak_glucose_mg_dl=max(g_vals),
            nadir_glucose_mg_dl=min(g_vals),
            mage_mg_dl=mage,
            rk45_steps=sol.accepted_steps,
        )


# =============================================================================
# 2. SUGA-SAGAWA LV ELASTANCE + 3-ELEMENT WINDKESSEL BEAT-TO-BEAT PV-LOOP ODE
# =============================================================================
@dataclass(frozen=True)
class CardiacHemodynamicsParameters:
    """Human left-ventricular + 3-element Windkessel hemodynamic parameters."""

    heart_rate_bpm: float = 68.0
    e_max_mmhg_per_ml: float = 2.45  # End-systolic LV elastance Ees (contractility)
    e_min_mmhg_per_ml: float = 0.065  # End-diastolic LV elastance (compliance)
    v0_ml: float = 12.0  # Unstressed LV volume (mL)
    r_p_mmhg_s_per_ml: float = 0.98  # Systemic peripheral vascular resistance
    r_c_mmhg_s_per_ml: float = 0.055  # Characteristic aortic impedance
    c_a_ml_per_mmhg: float = 1.65  # Total arterial compliance
    r_mitral_mmhg_s_per_ml: float = 0.015  # Mitral inflow resistance
    p_la_mmhg: float = 11.5  # Mean left atrial filling pressure (preload)
    p_venous_mmhg: float = 5.0  # Mean systemic venous return pressure


@dataclass(frozen=True)
class CardiacPVLoopResult:
    times_s: tuple[float, ...]
    v_lv_ml: tuple[float, ...]
    p_lv_mmhg: tuple[float, ...]
    p_ao_mmhg: tuple[float, ...]
    edv_ml: float
    esv_ml: float
    stroke_volume_ml: float
    lvef_pct: float
    cardiac_output_l_min: float
    sbp_mmhg: float
    dbp_mmhg: float
    map_mmhg: float
    pulse_pressure_mmhg: float
    stroke_work_mmhg_ml: float
    ea_ees_coupling_ratio: float  # Optimal physiological range ~0.5..1.2
    rk45_steps: int
    citation_ref_id: str = "stergiopulos_1999_windkessel"
    safety_notice: str = PHYSIOLOGY_ODE_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "edv_ml": round(self.edv_ml, 1),
            "esv_ml": round(self.esv_ml, 1),
            "stroke_volume_ml": round(self.stroke_volume_ml, 1),
            "lvef_pct": round(self.lvef_pct, 1),
            "cardiac_output_l_min": round(self.cardiac_output_l_min, 2),
            "sbp_mmhg": round(self.sbp_mmhg, 1),
            "dbp_mmhg": round(self.dbp_mmhg, 1),
            "map_mmhg": round(self.map_mmhg, 1),
            "pulse_pressure_mmhg": round(self.pulse_pressure_mmhg, 1),
            "stroke_work_mmhg_ml": round(self.stroke_work_mmhg_ml, 1),
            "ea_ees_coupling_ratio": round(self.ea_ees_coupling_ratio, 3),
            "rk45_steps": self.rk45_steps,
            "n_samples_last_beat": len(self.times_s),
            "citation_ref_id": self.citation_ref_id,
            "safety_notice": self.safety_notice,
        }


class WindkesselCardiacPVODE:
    """Beat-to-beat RK45 left-ventricular elastance + 3-element Windkessel PV-loop simulator."""

    @staticmethod
    def _normalized_elastance(phase: float) -> float:
        """Double-Hill cardiac activation curve (Stergiopulos / Segers standard)."""
        # phase in [0, 1)
        x = max(0.0, min(1.0, phase))
        g1 = (x / 0.303) ** 1.32
        g2 = (x / 0.508) ** 21.9
        # Normalize peak to 1.0 (peak of double-Hill is ~0.644)
        raw = (g1 / (1.0 + g1)) * (1.0 / (1.0 + g2))
        return min(1.0, raw / 0.644)

    def simulate_pv_loop(
        self,
        *,
        params: CardiacHemodynamicsParameters | None = None,
        n_cycles: int = 6,
        samples_per_cycle: int = 120,
    ) -> CardiacPVLoopResult:
        p = params or CardiacHemodynamicsParameters()
        period = 60.0 / _clamp(p.heart_rate_bpm, 38.0, 180.0)
        total_t = period * max(3, int(n_cycles))

        def _elastance(t: float) -> float:
            phase = (t % period) / period
            return p.e_min_mmhg_per_ml + (p.e_max_mmhg_per_ml - p.e_min_mmhg_per_ml) * self._normalized_elastance(phase)

        def rhs(t: float, y: list[float]) -> list[float]:
            v_lv, p_wk = y
            e_t = _elastance(t)
            p_lv = e_t * max(0.0, v_lv - p.v0_ml)

            # One-way mitral & aortic valve flows (smooth diode)
            q_mitral = (p.p_la_mmhg - p_lv) / p.r_mitral_mmhg_s_per_ml if p.p_la_mmhg > p_lv else 0.0
            q_aortic = (p_lv - p_wk) / p.r_c_mmhg_s_per_ml if p_lv > p_wk else 0.0
            q_periph = max(0.0, p_wk - p.p_venous_mmhg) / p.r_p_mmhg_s_per_ml

            dv_lv = q_mitral - q_aortic
            dp_wk = (q_aortic - q_periph) / p.c_a_ml_per_mmhg
            return [dv_lv, dp_wk]

        # Evaluate dense grid on the final converged cardiac cycle
        t_last_start = total_t - period
        t_eval = [t_last_start + (i * period) / samples_per_cycle for i in range(samples_per_cycle + 1)]
        sol = solve_rk45_dormand_prince(
            rhs,
            [122.0, 82.0],
            (0.0, total_t),
            t_eval=t_eval,
            rtol=1e-5,
            atol=1e-7,
            h_init=0.002,
            h_max=0.005,
            non_negative_indices=(0, 1),
        )

        v_lv_list: list[float] = []
        p_lv_list: list[float] = []
        p_ao_list: list[float] = []
        rel_t: list[float] = []
        for t, (v_lv, p_wk) in zip(sol.times, sol.states):
            p_lv = _elastance(t) * max(0.0, v_lv - p.v0_ml)
            q_ao = (p_lv - p_wk) / p.r_c_mmhg_s_per_ml if p_lv > p_wk else 0.0
            p_ao = p_wk + q_ao * p.r_c_mmhg_s_per_ml
            rel_t.append(t - t_last_start)
            v_lv_list.append(v_lv)
            p_lv_list.append(p_lv)
            p_ao_list.append(p_ao)

        edv = max(v_lv_list)
        esv = min(v_lv_list)
        sv = max(1.0, edv - esv)
        lvef = (sv / max(1.0, edv)) * 100.0
        co_l_min = (sv * p.heart_rate_bpm) / 1000.0
        sbp = max(p_ao_list)
        dbp = min(p_ao_list)
        map_val = sum(p_ao_list) / len(p_ao_list)

        # Stroke Work = integral(-P_lv dV_lv) around PV loop (Shoelace / trapezoid)
        sw = 0.0
        for i in range(len(v_lv_list) - 1):
            sw += -0.5 * (p_lv_list[i] + p_lv_list[i + 1]) * (v_lv_list[i + 1] - v_lv_list[i])
        sw = abs(sw)

        # Effective arterial elastance Ea = Pes / SV (Pes ~= 0.9 * SBP); coupling ratio = Ea / Ees
        ea = (0.9 * sbp) / sv
        ea_ees = ea / max(0.1, p.e_max_mmhg_per_ml)

        return CardiacPVLoopResult(
            times_s=tuple(round(x, 4) for x in rel_t),
            v_lv_ml=tuple(round(x, 2) for x in v_lv_list),
            p_lv_mmhg=tuple(round(x, 2) for x in p_lv_list),
            p_ao_mmhg=tuple(round(x, 2) for x in p_ao_list),
            edv_ml=edv,
            esv_ml=esv,
            stroke_volume_ml=sv,
            lvef_pct=lvef,
            cardiac_output_l_min=co_l_min,
            sbp_mmhg=sbp,
            dbp_mmhg=dbp,
            map_mmhg=map_val,
            pulse_pressure_mmhg=sbp - dbp,
            stroke_work_mmhg_ml=sw,
            ea_ees_coupling_ratio=ea_ees,
            rk45_steps=sol.accepted_steps,
        )


# =============================================================================
# 3. GUT MICROBIOME - INTESTINAL BARRIER - IMMUNE RESOLUTION (IL-6/TNF/IL-10) ODE
# =============================================================================
@dataclass(frozen=True)
class ImmuneMicrobiomeResult:
    hours: tuple[float, ...]
    scfa_index: tuple[float, ...]
    barrier_integrity: tuple[float, ...]
    portal_lps: tuple[float, ...]
    myokine_il6: tuple[float, ...]
    tnf_alpha: tuple[float, ...]
    il10_resolution: tuple[float, ...]
    final_inflammaging_risk: float
    il10_to_tnf_ratio: float
    rk45_steps: int
    citation_ref_id: str = "severinsen_pedersen_2020_myokines"
    safety_notice: str = PHYSIOLOGY_ODE_NOTICE

    @property
    def final_barrier_integrity(self) -> float:
        return self.barrier_integrity[-1]

    @property
    def peak_myokine_il6(self) -> float:
        return max(self.myokine_il6)

    def to_dict(self) -> dict[str, Any]:
        return {
            "final_scfa_index": round(self.scfa_index[-1], 3),
            "final_barrier_integrity": round(self.barrier_integrity[-1], 3),
            "final_portal_lps": round(self.portal_lps[-1], 3),
            "peak_myokine_il6": round(max(self.myokine_il6), 3),
            "final_tnf_alpha": round(self.tnf_alpha[-1], 3),
            "final_il10_resolution": round(self.il10_resolution[-1], 3),
            "final_inflammaging_risk": round(self.final_inflammaging_risk, 3),
            "il10_to_tnf_ratio": round(self.il10_to_tnf_ratio, 3),
            "rk45_steps": self.rk45_steps,
            "citation_ref_id": self.citation_ref_id,
            "safety_notice": self.safety_notice,
        }


class ImmuneMicrobiomeODE:
    """6-state continuous ODE capturing gut SCFA, barrier LPS, exercise IL-6 pulse, TNF-alpha & IL-10."""

    def simulate(
        self,
        *,
        hours: float = 168.0,  # 7 days
        dietary_fiber_g_day: float = 28.0,
        daily_exercise_intensity: float = 0.65,
        sleep_hours: float = 7.6,
        chronic_stress: float = 0.25,
        pathogen_challenge: float = 0.0,
    ) -> ImmuneMicrobiomeResult:
        fiber_drive = _clamp(dietary_fiber_g_day / 30.0, 0.15, 1.6)
        sleep_rec = _clamp(sleep_hours / 8.0, 0.45, 1.1)
        stress = _clamp(chronic_stress, 0.0, 1.0)
        ex_int = _clamp(daily_exercise_intensity, 0.0, 1.0)
        pathogen = _clamp(pathogen_challenge, 0.0, 1.0)

        def rhs(t: float, y: list[float]) -> list[float]:
            scfa, barrier, lps, myo_il6, tnf, il10 = y
            # Daily 1-hour exercise window at hour 8..9 each day -> acute myokine IL-6 pulse
            tod = t % 24.0
            ex_pulse = ex_int if (8.0 <= tod <= 9.0) else 0.0
            # Transient pathogen exposure in first 24h if present
            path_drive = pathogen * math.exp(-t / 18.0)

            d_scfa = 0.18 * fiber_drive - 0.20 * scfa - 0.06 * tnf * scfa
            d_barrier = 0.22 * scfa * (1.0 - barrier) + 0.08 * sleep_rec * (1.0 - barrier) - (0.14 * stress + 0.18 * tnf) * barrier
            d_lps = 0.32 * max(0.0, 1.0 - barrier) - 0.35 * lps
            d_myo_il6 = 0.95 * ex_pulse - 0.48 * myo_il6
            # TNF-alpha driven by portal LPS + pathogen, suppressed by IL-10 and transient myokine IL-6
            d_tnf = (0.45 * lps + 0.75 * path_drive + 0.08 * stress) / (1.0 + 1.8 * il10 + 0.6 * myo_il6) - 0.28 * tnf
            # Anti-inflammatory IL-10 induced by exercise myokine IL-6, SCFA (Treg), and sleep
            d_il10 = 0.36 * myo_il6 + 0.18 * scfa * sleep_rec + 0.12 * tnf - 0.26 * il10
            return [d_scfa, d_barrier, d_lps, d_myo_il6, d_tnf, d_il10]

        n_pts = int(round(hours / 2.0)) + 1
        t_eval = [i * 2.0 for i in range(n_pts)]
        sol = solve_rk45_dormand_prince(
            rhs,
            [0.65, 0.85, 0.12, 0.05, 0.18, 0.45],
            (0.0, hours),
            t_eval=t_eval,
            rtol=1e-5,
            atol=1e-7,
            h_init=0.25,
            h_max=2.0,
            non_negative_indices=(0, 1, 2, 3, 4, 5),
        )
        scfa = tuple(round(s[0], 4) for s in sol.states)
        barr = tuple(round(_clamp(s[1], 0.0, 1.0), 4) for s in sol.states)
        lps = tuple(round(s[2], 4) for s in sol.states)
        il6 = tuple(round(s[3], 4) for s in sol.states)
        tnf = tuple(round(s[4], 4) for s in sol.states)
        il10 = tuple(round(s[5], 4) for s in sol.states)
        ratio = il10[-1] / max(0.02, tnf[-1])
        risk = _clamp(0.55 * tnf[-1] + 0.45 * lps[-1] - 0.20 * il10[-1], 0.02, 1.0)
        return ImmuneMicrobiomeResult(
            hours=sol.times,
            scfa_index=scfa,
            barrier_integrity=barr,
            portal_lps=lps,
            myokine_il6=il6,
            tnf_alpha=tnf,
            il10_resolution=il10,
            final_inflammaging_risk=risk,
            il10_to_tnf_ratio=ratio,
            rk45_steps=sol.accepted_steps,
        )
