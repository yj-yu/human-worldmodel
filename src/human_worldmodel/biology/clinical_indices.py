"""Peer-reviewed clinical physiology equations & Asian/Korean (SNUH) reference indices.

Implements clinical formulas and research adaptations with explicit
non-diagnostic research notices:
  1. CKD-EPI 2021 race-free eGFRcr & combined eGFRcr-cys (Inker et al., NEJM 2021) + KDIGO G-stage
  2. EASL-EASD-EASO 2024 MASLD MRI-PDFF steatosis grading & FIB-4 liver fibrosis index
  3. Matthews/Wallace HOMA-IR & HOMA-%B fasting insulin-glucose homeostasis
  4. KSSO 2022/2024 Korean obesity/waist norms & AWGS 2019 Asian sarcopenia criteria
  5. AHA Cardiovascular-Kidney-Metabolic (CKM) Syndrome Staging (Stages 0-4, Ndumele/Khan 2023-2024)
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

CLINICAL_INDICES_NOTICE = (
    "Non-diagnostic research clinical-index calculation based on published epidemiological equations; "
    "not a medical diagnosis or treatment recommendation."
)


def _norm_sex(sex: str) -> str:
    s = str(sex or "male").strip().lower()
    if s in {"f", "female", "woman", "여", "여성"}:
        return "female"
    return "male"


@dataclass(frozen=True)
class RenalAssessment:
    """CKD-EPI 2021 race-free eGFR and KDIGO 2024 G-category."""

    equation_used: str  # ckd_epi_2021_cr | ckd_epi_2021_cr_cys
    egfr_ml_min_173m2: float
    egfr_cr_only: float
    egfr_cr_cys: float | None
    kdigo_g_stage: str  # G1, G2, G3a, G3b, G4, G5
    citation_ref_id: str = "inker_2021_ckd_epi"

    def to_dict(self) -> dict[str, Any]:
        return {
            "equation_used": self.equation_used,
            "egfr_ml_min_173m2": round(self.egfr_ml_min_173m2, 2),
            "egfr_cr_only": round(self.egfr_cr_only, 2),
            "egfr_cr_cys": round(self.egfr_cr_cys, 2) if self.egfr_cr_cys is not None else None,
            "kdigo_g_stage": self.kdigo_g_stage,
            "citation_ref_id": self.citation_ref_id,
        }


@dataclass(frozen=True)
class HepaticMASLDAssessment:
    """EASL-EASD-EASO 2024 MASLD MRI-PDFF steatosis grade and FIB-4 fibrosis stratification."""

    liver_pdff_pct: float
    steatosis_grade: str  # S0, S1, S2, S3
    fib4_score: float
    fib4_risk_tier: str  # low, indeterminate, high
    fib4_age_caveat: str | None
    citation_ref_id: str = "easl_2024_masld"

    def to_dict(self) -> dict[str, Any]:
        return {
            "liver_pdff_pct": round(self.liver_pdff_pct, 2),
            "steatosis_grade": self.steatosis_grade,
            "fib4_score": round(self.fib4_score, 3),
            "fib4_risk_tier": self.fib4_risk_tier,
            "fib4_age_caveat": self.fib4_age_caveat,
            "citation_ref_id": self.citation_ref_id,
        }


@dataclass(frozen=True)
class MetabolicHOMAAssessment:
    """Fasting glucose/insulin HOMA-IR and HOMA-%B assessment (Matthews 1985 / Wallace 2004)."""

    fasting_glucose_mg_dl: float
    fasting_insulin_uu_ml: float
    homa_ir: float
    homa_beta_pct: float
    insulin_resistance_tier: str  # insulin_sensitive | borderline | elevated_ir
    citation_ref_id: str = "wallace_2004_homa"

    def to_dict(self) -> dict[str, Any]:
        return {
            "fasting_glucose_mg_dl": round(self.fasting_glucose_mg_dl, 1),
            "fasting_insulin_uu_ml": round(self.fasting_insulin_uu_ml, 2),
            "homa_ir": round(self.homa_ir, 3),
            "homa_beta_pct": round(self.homa_beta_pct, 1),
            "insulin_resistance_tier": self.insulin_resistance_tier,
            "citation_ref_id": self.citation_ref_id,
        }


@dataclass(frozen=True)
class KoreanBodyCompSarcopeniaAssessment:
    """KSSO 2022/2024 Korean BMI/WC classification and AWGS 2019 Asian sarcopenia screening."""

    sex: str
    bmi_kg_m2: float
    ksso_bmi_category: str
    waist_cm: float
    ksso_abdominal_obesity: bool
    asmi_kg_m2: float
    handgrip_kg: float
    gait_speed_m_s: float
    awgs_sarcopenia_status: str  # normal | possible_sarcopenia | sarcopenia | severe_sarcopenia
    citation_ref_ids: tuple[str, str] = ("ksso_2022_obesity", "awgs_2019_sarcopenia")

    def to_dict(self) -> dict[str, Any]:
        return {
            "sex": self.sex,
            "bmi_kg_m2": round(self.bmi_kg_m2, 2),
            "ksso_bmi_category": self.ksso_bmi_category,
            "waist_cm": round(self.waist_cm, 1),
            "ksso_abdominal_obesity": self.ksso_abdominal_obesity,
            "asmi_kg_m2": round(self.asmi_kg_m2, 2),
            "handgrip_kg": round(self.handgrip_kg, 1),
            "gait_speed_m_s": round(self.gait_speed_m_s, 2),
            "awgs_sarcopenia_status": self.awgs_sarcopenia_status,
            "citation_ref_ids": list(self.citation_ref_ids),
        }


@dataclass(frozen=True)
class AHACKMStageAssessment:
    """AHA Cardiovascular-Kidney-Metabolic (CKM) Syndrome Stage 0-4 research classification."""

    ckm_stage: int  # 0..4
    stage_label: str
    active_drivers: tuple[str, ...]
    asian_adiposity_criteria_applied: bool = True
    citation_ref_id: str = "ndumele_2023_ckm"

    def to_dict(self) -> dict[str, Any]:
        return {
            "ckm_stage": self.ckm_stage,
            "stage_label": self.stage_label,
            "active_drivers": list(self.active_drivers),
            "asian_adiposity_criteria_applied": self.asian_adiposity_criteria_applied,
            "citation_ref_id": self.citation_ref_id,
        }


@dataclass(frozen=True)
class PhenoAgeAssessment:
    """Nine-biomarker clinical Phenotypic Age with project input bounds."""

    chronological_age: float
    phenoage_years: float
    phenoage_accel_years: float
    mortality_score_10yr: float
    linear_predictor_xb: float
    top_risk_drivers: tuple[dict[str, Any], ...]
    citation_ref_id: str = "levine_2018_phenoage"

    def to_dict(self) -> dict[str, Any]:
        return {
            "chronological_age": round(self.chronological_age, 1),
            "phenoage_years": round(self.phenoage_years, 2),
            "phenoage_accel_years": round(self.phenoage_accel_years, 2),
            "mortality_score_10yr": round(self.mortality_score_10yr, 5),
            "linear_predictor_xb": round(self.linear_predictor_xb, 4),
            "top_risk_drivers": list(self.top_risk_drivers),
            "citation_ref_id": self.citation_ref_id,
        }


@dataclass(frozen=True)
class ClinicalIndicesSnapshot:
    """Unified peer-reviewed clinical physiology assessment bundle (Zero-PHI, non-diagnostic)."""

    renal: RenalAssessment
    hepatic_masld: HepaticMASLDAssessment
    metabolic_homa: MetabolicHOMAAssessment
    korean_body_sarcopenia: KoreanBodyCompSarcopeniaAssessment
    aha_ckm: AHACKMStageAssessment
    phenoage: PhenoAgeAssessment | None = None
    safety_notice: str = CLINICAL_INDICES_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "renal": self.renal.to_dict(),
            "hepatic_masld": self.hepatic_masld.to_dict(),
            "metabolic_homa": self.metabolic_homa.to_dict(),
            "korean_body_sarcopenia": self.korean_body_sarcopenia.to_dict(),
            "aha_ckm": self.aha_ckm.to_dict(),
            "phenoage": self.phenoage.to_dict() if self.phenoage is not None else None,
            "safety_notice": self.safety_notice,
        }


def _kdigo_g_stage(egfr: float) -> str:
    if egfr >= 90.0:
        return "G1"
    if egfr >= 60.0:
        return "G2"
    if egfr >= 45.0:
        return "G3a"
    if egfr >= 30.0:
        return "G3b"
    if egfr >= 15.0:
        return "G4"
    return "G5"


def compute_egfr_ckd_epi_2021(
    *,
    age_years: float,
    sex: str = "male",
    serum_creatinine_mg_dl: float = 0.90,
    serum_cystatin_c_mg_l: float | None = None,
) -> RenalAssessment:
    """Compute race-free CKD-EPI 2021 eGFRcr and optional combined eGFRcr-cys (Inker et al., NEJM 2021)."""
    age = max(18.0, min(110.0, float(age_years)))
    scr = max(0.2, float(serum_creatinine_mg_dl))
    sex_n = _norm_sex(sex)
    is_female = sex_n == "female"

    kappa = 0.7 if is_female else 0.9
    alpha_cr = -0.241 if is_female else -0.302
    sex_mult_cr = 1.012 if is_female else 1.0

    ratio_cr = scr / kappa
    egfr_cr = (
        142.0
        * (min(ratio_cr, 1.0) ** alpha_cr)
        * (max(ratio_cr, 1.0) ** -1.200)
        * (0.9938**age)
        * sex_mult_cr
    )

    egfr_cr_cys: float | None = None
    if serum_cystatin_c_mg_l is not None and float(serum_cystatin_c_mg_l) > 0.0:
        scys = max(0.2, float(serum_cystatin_c_mg_l))
        alpha_comb = -0.219 if is_female else -0.144
        sex_mult_comb = 0.963 if is_female else 1.0
        ratio_cys = scys / 0.8
        egfr_cr_cys = (
            135.0
            * (min(ratio_cr, 1.0) ** alpha_comb)
            * (max(ratio_cr, 1.0) ** -0.544)
            * (min(ratio_cys, 1.0) ** -0.323)
            * (max(ratio_cys, 1.0) ** -0.778)
            * (0.9961**age)
            * sex_mult_comb
        )
        primary = egfr_cr_cys
        eq_name = "ckd_epi_2021_cr_cys"
    else:
        primary = egfr_cr
        eq_name = "ckd_epi_2021_cr"

    return RenalAssessment(
        equation_used=eq_name,
        egfr_ml_min_173m2=primary,
        egfr_cr_only=egfr_cr,
        egfr_cr_cys=egfr_cr_cys,
        kdigo_g_stage=_kdigo_g_stage(primary),
    )


def compute_masld_and_fib4(
    *,
    age_years: float,
    ast_u_l: float = 22.0,
    alt_u_l: float = 24.0,
    platelets_10e9_l: float = 250.0,
    liver_pdff_pct: float = 4.5,
) -> HepaticMASLDAssessment:
    """Compute EASL-EASD-EASO 2024 MRI-PDFF steatosis grade and FIB-4 fibrosis score."""
    age = max(18.0, float(age_years))
    ast = max(1.0, float(ast_u_l))
    alt = max(1.0, float(alt_u_l))
    plt = max(20.0, float(platelets_10e9_l))
    pdff = max(0.0, float(liver_pdff_pct))

    if pdff < 5.0:
        grade = "S0"
    elif pdff < 11.0:
        grade = "S1"
    elif pdff < 18.0:
        grade = "S2"
    else:
        grade = "S3"

    fib4 = (age * ast) / (plt * math.sqrt(alt))
    low_cutoff = 2.0 if age > 65.0 else 1.30
    if fib4 < low_cutoff:
        tier = "low"
    elif fib4 <= 2.67:
        tier = "indeterminate"
    else:
        tier = "high"

    caveat: str | None = None
    if age < 35.0:
        caveat = "FIB-4 has reduced diagnostic reliability below age 35 (EASL 2024)."
    elif age > 65.0:
        caveat = "Age >65 adjusted lower FIB-4 cutoff (2.0) applied per EASL 2024."

    return HepaticMASLDAssessment(
        liver_pdff_pct=pdff,
        steatosis_grade=grade,
        fib4_score=fib4,
        fib4_risk_tier=tier,
        fib4_age_caveat=caveat,
    )


def compute_homa_ir(
    *,
    fasting_glucose_mg_dl: float = 90.0,
    fasting_insulin_uu_ml: float = 6.5,
) -> MetabolicHOMAAssessment:
    """Compute fasting HOMA-IR and HOMA-%B (Matthews 1985 / Wallace 2004)."""
    glu = max(40.0, float(fasting_glucose_mg_dl))
    ins = max(0.5, float(fasting_insulin_uu_ml))
    homa_ir = (glu * ins) / 405.0
    homa_beta = (360.0 * ins) / max(5.0, glu - 63.0)

    if homa_ir < 1.5:
        tier = "insulin_sensitive"
    elif homa_ir < 2.5:
        tier = "borderline"
    else:
        tier = "elevated_ir"

    return MetabolicHOMAAssessment(
        fasting_glucose_mg_dl=glu,
        fasting_insulin_uu_ml=ins,
        homa_ir=homa_ir,
        homa_beta_pct=homa_beta,
        insulin_resistance_tier=tier,
    )


def classify_korean_body_comp_and_sarcopenia(
    *,
    sex: str = "male",
    bmi_kg_m2: float = 22.8,
    waist_cm: float = 81.0,
    asmi_kg_m2: float = 7.9,
    handgrip_kg: float = 41.0,
    gait_speed_m_s: float = 1.35,
    body_comp_method: str = "dxa",
) -> KoreanBodyCompSarcopeniaAssessment:
    """Evaluate KSSO 2022/2024 Korean obesity thresholds and AWGS 2019 Asian sarcopenia criteria."""
    sex_n = _norm_sex(sex)
    is_female = sex_n == "female"
    bmi = max(10.0, float(bmi_kg_m2))
    wc = max(40.0, float(waist_cm))

    if bmi < 18.5:
        bmi_cat = "underweight"
    elif bmi < 23.0:
        bmi_cat = "normal"
    elif bmi < 25.0:
        bmi_cat = "pre_obesity"
    elif bmi < 30.0:
        bmi_cat = "obesity_class_1"
    elif bmi < 35.0:
        bmi_cat = "obesity_class_2"
    else:
        bmi_cat = "obesity_class_3"

    wc_cutoff = 85.0 if is_female else 90.0
    abd_obesity = wc >= wc_cutoff

    # AWGS 2019 cutoffs (Chen et al., JAMDA 2020)
    grip_cutoff = 18.0 if is_female else 28.0
    if body_comp_method.strip().lower() == "bia":
        asmi_cutoff = 5.7 if is_female else 7.0
    else:
        asmi_cutoff = 5.4 if is_female else 7.0

    low_strength = float(handgrip_kg) < grip_cutoff
    low_mass = float(asmi_kg_m2) < asmi_cutoff
    low_perf = float(gait_speed_m_s) < 1.0

    if low_mass and low_strength and low_perf:
        sarco = "severe_sarcopenia"
    elif low_mass and (low_strength or low_perf):
        sarco = "sarcopenia"
    elif low_strength or low_perf:
        sarco = "possible_sarcopenia"
    else:
        sarco = "normal"

    return KoreanBodyCompSarcopeniaAssessment(
        sex=sex_n,
        bmi_kg_m2=bmi,
        ksso_bmi_category=bmi_cat,
        waist_cm=wc,
        ksso_abdominal_obesity=abd_obesity,
        asmi_kg_m2=float(asmi_kg_m2),
        handgrip_kg=float(handgrip_kg),
        gait_speed_m_s=float(gait_speed_m_s),
        awgs_sarcopenia_status=sarco,
    )


def classify_aha_ckm_stage(
    *,
    sex: str = "male",
    bmi_kg_m2: float = 22.8,
    waist_cm: float = 81.0,
    fasting_glucose_mg_dl: float = 90.0,
    hba1c_pct: float = 5.2,
    systolic_bp_mmhg: float = 116.0,
    diastolic_bp_mmhg: float = 74.0,
    egfr_ml_min_173m2: float = 100.0,
    triglycerides_mg_dl: float = 95.0,
    liver_pdff_pct: float = 4.5,
    subclinical_cvd_present: bool = False,
    clinical_cvd_present: bool = False,
) -> AHACKMStageAssessment:
    """Classify AHA CKM Syndrome Stage 0-4 using Asian-adapted adiposity criteria (KSSO/AHA)."""
    sex_n = _norm_sex(sex)
    wc_cutoff = 85.0 if sex_n == "female" else 90.0

    drivers: list[str] = []
    if bmi_kg_m2 >= 23.0:
        drivers.append("excess_adiposity_asian_bmi")
    if waist_cm >= wc_cutoff:
        drivers.append("abdominal_adiposity_ksso_wc")
    if fasting_glucose_mg_dl >= 100.0 or hba1c_pct >= 5.7:
        drivers.append("dysglycemia_prediabetes_or_diabetes")
    if systolic_bp_mmhg >= 130.0 or diastolic_bp_mmhg >= 80.0:
        drivers.append("hypertension_stage_1_or_higher")
    if triglycerides_mg_dl >= 135.0:
        drivers.append("hypertriglyceridemia")
    if liver_pdff_pct >= 5.0:
        drivers.append("hepatic_steatosis_masld_pdff")
    if egfr_ml_min_173m2 < 60.0:
        drivers.append("reduced_egfr_ckd")
    if subclinical_cvd_present:
        drivers.append("subclinical_cvd_or_very_high_risk_ckd")
    if clinical_cvd_present:
        drivers.append("clinical_cvd")

    if clinical_cvd_present:
        stage = 4
        label = "Stage 4: Clinical CVD in CKM"
    elif subclinical_cvd_present or egfr_ml_min_173m2 < 30.0:
        stage = 3
        label = "Stage 3: Subclinical CVD or Very-High-Risk CKD"
    elif (
        fasting_glucose_mg_dl >= 126.0
        or hba1c_pct >= 6.5
        or systolic_bp_mmhg >= 130.0
        or diastolic_bp_mmhg >= 80.0
        or triglycerides_mg_dl >= 135.0
        or egfr_ml_min_173m2 < 60.0
    ):
        stage = 2
        label = "Stage 2: Metabolic Risk Factors or Moderate-to-High-Risk CKD"
    elif (
        bmi_kg_m2 >= 23.0
        or waist_cm >= wc_cutoff
        or fasting_glucose_mg_dl >= 100.0
        or hba1c_pct >= 5.7
        or liver_pdff_pct >= 5.0
    ):
        stage = 1
        label = "Stage 1: Excess or Dysfunctional Adiposity / Prediabetes"
    else:
        stage = 0
        label = "Stage 0: Optimal Cardiovascular-Kidney-Metabolic Health"

    return AHACKMStageAssessment(
        ckm_stage=stage,
        stage_label=label,
        active_drivers=tuple(drivers),
    )


def compute_phenoage_levine_2018(
    *,
    age_years: float,
    albumin_g_l: float = 44.0,
    serum_creatinine_mg_dl: float = 0.88,
    fasting_glucose_mg_dl: float = 90.0,
    hs_crp_mg_l: float = 0.8,
    lymphocyte_pct: float = 31.0,
    mcv_fl: float = 89.0,
    rdw_pct: float = 12.6,
    alp_u_l: float = 68.0,
    wbc_10e9_l: float = 5.8,
) -> PhenoAgeAssessment:
    """Compute clinical Phenotypic Age in log space for research comparisons.

    Levine (2018) Supplement 1 supplies the constants and conversion
    to years. The ALP coefficient follows the Liu (2019) correction,
    which prints 0.00188 where Levine Table S1 prints 0.0019.
    The project bounds inputs and uses score minus chronological age
    for the gap. See tools/evidence/PHENOAGE.md.

    Input units and local safeguards
      - albumin: g/L (auto-scales if supplied in g/dL <= 10)
      - creatinine: umol/L = mg/dL * 88.4017
      - glucose: mmol/L = mg/dL / 18.0182
      - CRP: mg/dL = max(0.005, hs_crp_mg_l / 10.0) (0.05 mg/L floor)
    """
    age = max(18.0, min(110.0, float(age_years)))
    alb = float(albumin_g_l) * 10.0 if float(albumin_g_l) <= 10.0 else float(albumin_g_l)
    alb = max(20.0, min(60.0, alb))
    cr_umol = max(25.0, float(serum_creatinine_mg_dl) * 88.4017)
    glu_mmol = max(2.5, float(fasting_glucose_mg_dl) / 18.0182)
    crp_mg_dl = max(0.005, float(hs_crp_mg_l) / 10.0)
    lymph = max(5.0, min(70.0, float(lymphocyte_pct)))
    mcv = max(60.0, min(125.0, float(mcv_fl)))
    rdw = max(10.0, min(25.0, float(rdw_pct)))
    alp = max(20.0, min(500.0, float(alp_u_l)))
    wbc = max(1.5, min(30.0, float(wbc_10e9_l)))

    alp_coefficient = 0.00188
    xb = (
        -19.9067
        - 0.0336 * alb
        + 0.0095 * cr_umol
        + 0.1953 * glu_mmol
        + 0.0954 * math.log(crp_mg_dl)
        - 0.0120 * lymph
        + 0.0268 * mcv
        + 0.3306 * rdw
        + alp_coefficient * alp
        + 0.0554 * wbc
        + 0.0804 * age
    )
    gamma = 0.0076927
    gompertz_factor = (math.exp(120.0 * gamma) - 1.0) / gamma
    cum_hazard = math.exp(min(50.0, xb)) * gompertz_factor
    mortality_10yr = 1.0 - math.exp(-cum_hazard)
    # Overflow/underflow-safe analytic log-space identity: ln(-0.00553 * ln(1 - M)) = ln(0.00553) + xb + ln(gompertz)
    phenoage = 141.50225 + (math.log(0.00553) + xb + math.log(gompertz_factor)) / 0.090165
    accel = phenoage - age

    # Deviations from illustrative project centres, in predictor units.
    deltas = [
        ("albumin_g_l", -0.0336 * (alb - 44.0)),
        ("creatinine_umol_l", 0.0095 * (cr_umol - 75.0)),
        ("glucose_mmol_l", 0.1953 * (glu_mmol - 4.9)),
        ("ln_crp_mg_dl", 0.0954 * (math.log(crp_mg_dl) - math.log(0.08))),
        ("lymphocyte_pct", -0.0120 * (lymph - 32.0)),
        ("mcv_fl", 0.0268 * (mcv - 89.0)),
        ("rdw_pct", 0.3306 * (rdw - 12.5)),
        ("alp_u_l", alp_coefficient * (alp - 68.0)),
        ("wbc_10e9_l", 0.0554 * (wbc - 5.8)),
    ]
    deltas.sort(key=lambda item: abs(item[1]), reverse=True)
    top_drivers = tuple(
        {"biomarker": k, "delta_xb": round(v, 4), "approx_years": round(v / 0.090165, 2)}
        for k, v in deltas[:4]
    )

    return PhenoAgeAssessment(
        chronological_age=age,
        phenoage_years=phenoage,
        phenoage_accel_years=accel,
        mortality_score_10yr=mortality_10yr,
        linear_predictor_xb=xb,
        top_risk_drivers=top_drivers,
    )


class ClinicalBiomarkerEngine:
    """Facade computing all peer-reviewed clinical physiology indices from a WorldState & lab inputs."""

    def evaluate(
        self,
        *,
        age_years: float = 35.0,
        sex: str = "male",
        height_cm: float = 175.0,
        body_mass_kg: float = 72.0,
        waist_cm: float = 81.0,
        fasting_glucose_mg_dl: float = 90.0,
        fasting_insulin_uu_ml: float = 6.5,
        hba1c_pct: float = 5.2,
        systolic_bp_mmhg: float = 116.0,
        diastolic_bp_mmhg: float = 74.0,
        triglycerides_mg_dl: float = 95.0,
        liver_pdff_pct: float = 4.5,
        serum_creatinine_mg_dl: float = 0.88,
        serum_cystatin_c_mg_l: float | None = None,
        ast_u_l: float = 22.0,
        alt_u_l: float = 24.0,
        platelets_10e9_l: float = 250.0,
        asmi_kg_m2: float = 7.9,
        handgrip_kg: float = 41.0,
        gait_speed_m_s: float = 1.35,
        albumin_g_l: float = 44.0,
        hs_crp_mg_l: float = 0.8,
        lymphocyte_pct: float = 31.0,
        mcv_fl: float = 89.0,
        rdw_pct: float = 12.6,
        alp_u_l: float = 68.0,
        wbc_10e9_l: float = 5.8,
        subclinical_cvd_present: bool = False,
        clinical_cvd_present: bool = False,
    ) -> ClinicalIndicesSnapshot:
        height_m = max(1.0, float(height_cm) / 100.0)
        bmi = float(body_mass_kg) / (height_m * height_m)

        renal = compute_egfr_ckd_epi_2021(
            age_years=age_years,
            sex=sex,
            serum_creatinine_mg_dl=serum_creatinine_mg_dl,
            serum_cystatin_c_mg_l=serum_cystatin_c_mg_l,
        )
        hepatic = compute_masld_and_fib4(
            age_years=age_years,
            ast_u_l=ast_u_l,
            alt_u_l=alt_u_l,
            platelets_10e9_l=platelets_10e9_l,
            liver_pdff_pct=liver_pdff_pct,
        )
        homa = compute_homa_ir(
            fasting_glucose_mg_dl=fasting_glucose_mg_dl,
            fasting_insulin_uu_ml=fasting_insulin_uu_ml,
        )
        korean_sarco = classify_korean_body_comp_and_sarcopenia(
            sex=sex,
            bmi_kg_m2=bmi,
            waist_cm=waist_cm,
            asmi_kg_m2=asmi_kg_m2,
            handgrip_kg=handgrip_kg,
            gait_speed_m_s=gait_speed_m_s,
        )
        ckm = classify_aha_ckm_stage(
            sex=sex,
            bmi_kg_m2=bmi,
            waist_cm=waist_cm,
            fasting_glucose_mg_dl=fasting_glucose_mg_dl,
            hba1c_pct=hba1c_pct,
            systolic_bp_mmhg=systolic_bp_mmhg,
            diastolic_bp_mmhg=diastolic_bp_mmhg,
            egfr_ml_min_173m2=renal.egfr_ml_min_173m2,
            triglycerides_mg_dl=triglycerides_mg_dl,
            liver_pdff_pct=liver_pdff_pct,
            subclinical_cvd_present=subclinical_cvd_present,
            clinical_cvd_present=clinical_cvd_present,
        )
        pheno = compute_phenoage_levine_2018(
            age_years=age_years,
            albumin_g_l=albumin_g_l,
            serum_creatinine_mg_dl=serum_creatinine_mg_dl,
            fasting_glucose_mg_dl=fasting_glucose_mg_dl,
            hs_crp_mg_l=hs_crp_mg_l,
            lymphocyte_pct=lymphocyte_pct,
            mcv_fl=mcv_fl,
            rdw_pct=rdw_pct,
            alp_u_l=alp_u_l,
            wbc_10e9_l=wbc_10e9_l,
        )
        return ClinicalIndicesSnapshot(
            renal=renal,
            hepatic_masld=hepatic,
            metabolic_homa=homa,
            korean_body_sarcopenia=korean_sarco,
            aha_ckm=ckm,
            phenoage=pheno,
        )
