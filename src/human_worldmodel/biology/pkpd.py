"""PGx-modulated multi-compartment Pharmacokinetics & Pharmacodynamics (PK/PD) engine.

NON-DIAGNOSTIC RESEARCH TOOL ONLY: Simulates illustrative oral absorption,
hepatic CYP450/transporter PGx clearance, renal eGFR elimination, and Hill Emax
pharmacodynamic curves. Never intended for clinical prescribing or dosing advice.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

PKPD_RESEARCH_NOTICE = (
    "Non-diagnostic research PK/PD simulation only; never use for clinical prescribing "
    "or personal medication dosing without a licensed physician."
)

PGX_PHENOTYPE_MULTIPLIERS: dict[str, float] = {
    "poor": 0.35,
    "intermediate": 0.70,
    "normal": 1.00,
    "rapid": 1.35,
    "ultrarapid": 1.70,
}


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


@dataclass(frozen=True)
class CompoundSpec:
    """Pharmacokinetic and pharmacodynamic parameters for a research compound."""

    compound_id: str
    name: str
    category: str  # stimulant | nutrient | metabolic_research | lipid_research
    bioavailability: float  # F (0..1)
    ka_per_hr: float  # First-order oral absorption rate
    vd_l_per_kg: float  # Apparent volume of distribution (L/kg)
    base_half_life_hr: float  # Reference elimination half-life at normal PGx & eGFR=100
    hepatic_fraction: float  # Fraction cleared hepatically (0..1)
    renal_fraction: float  # Fraction cleared renally (0..1)
    primary_pgx_gene: str  # e.g. CYP1A2, CYP3A4, SLCO1B1, OCT2, NONE
    ec50_mg_l: float  # Concentration for 50% of Emax
    hill_n: float
    emax_label: str
    default_dose_mg: float


CURATED_COMPOUNDS: dict[str, CompoundSpec] = {
    "caffeine": CompoundSpec(
        compound_id="caffeine",
        name="Caffeine",
        category="stimulant",
        bioavailability=0.99,
        ka_per_hr=2.2,
        vd_l_per_kg=0.65,
        base_half_life_hr=5.0,
        hepatic_fraction=0.97,
        renal_fraction=0.03,
        primary_pgx_gene="CYP1A2",
        ec50_mg_l=2.5,
        hill_n=1.4,
        emax_label="adenosine_a2a_blockade",
        default_dose_mg=150.0,
    ),
    "omega3_epa_dha": CompoundSpec(
        compound_id="omega3_epa_dha",
        name="Omega-3 (EPA/DHA)",
        category="nutrient",
        bioavailability=0.75,
        ka_per_hr=0.45,
        vd_l_per_kg=0.80,
        base_half_life_hr=36.0,
        hepatic_fraction=0.90,
        renal_fraction=0.10,
        primary_pgx_gene="NONE",
        ec50_mg_l=18.0,
        hill_n=1.1,
        emax_label="anti_inflammatory_resolvin_index",
        default_dose_mg=2000.0,
    ),
    "vitamin_d3": CompoundSpec(
        compound_id="vitamin_d3",
        name="Cholecalciferol (Vitamin D3)",
        category="nutrient",
        bioavailability=0.72,
        ka_per_hr=0.25,
        vd_l_per_kg=1.20,
        base_half_life_hr=240.0,
        hepatic_fraction=0.95,
        renal_fraction=0.05,
        primary_pgx_gene="CYP2R1",
        ec50_mg_l=0.03,
        hill_n=1.0,
        emax_label="vdr_immune_bone_support",
        default_dose_mg=0.05,  # 2000 IU = 0.05 mg
    ),
    "metformin": CompoundSpec(
        compound_id="metformin",
        name="Metformin (Research Model)",
        category="metabolic_research",
        bioavailability=0.55,
        ka_per_hr=0.85,
        vd_l_per_kg=1.80,
        base_half_life_hr=6.2,
        hepatic_fraction=0.05,
        renal_fraction=0.95,
        primary_pgx_gene="OCT2",
        ec50_mg_l=1.0,
        hill_n=1.2,
        emax_label="ampk_hepatic_glucose_suppression",
        default_dose_mg=500.0,
    ),
    "atorvastatin": CompoundSpec(
        compound_id="atorvastatin",
        name="Atorvastatin (Research Model)",
        category="lipid_research",
        bioavailability=0.14,
        ka_per_hr=1.1,
        vd_l_per_kg=5.4,
        base_half_life_hr=14.0,
        hepatic_fraction=0.98,
        renal_fraction=0.02,
        primary_pgx_gene="SLCO1B1",
        ec50_mg_l=0.015,
        hill_n=1.1,
        emax_label="hmg_coa_reductase_inhibition",
        default_dose_mg=20.0,
    ),
    "rosuvastatin": CompoundSpec(
        compound_id="rosuvastatin",
        name="Rosuvastatin (Research Model)",
        category="lipid_research",
        bioavailability=0.20,
        ka_per_hr=0.65,
        vd_l_per_kg=1.9,
        base_half_life_hr=19.0,
        hepatic_fraction=0.72,
        renal_fraction=0.28,
        primary_pgx_gene="SLCO1B1",
        ec50_mg_l=0.010,
        hill_n=1.15,
        emax_label="hmg_coa_reductase_inhibition",
        default_dose_mg=10.0,
    ),
}


@dataclass(frozen=True)
class PKPDTimepoint:
    hour: float
    plasma_conc_mg_l: float
    pd_effect_fraction: float

    def to_dict(self) -> dict[str, float]:
        return {
            "hour": round(self.hour, 2),
            "plasma_conc_mg_l": round(self.plasma_conc_mg_l, 5),
            "pd_effect_fraction": round(self.pd_effect_fraction, 4),
        }


@dataclass(frozen=True)
class PKPDSimulationResult:
    """24-hour PGx-adjusted PK/PD simulation trajectory and exposure metrics."""

    compound_id: str
    dose_mg: float
    dose_hour: float
    pgx_gene: str
    pgx_phenotype: str
    effective_half_life_hr: float
    cmax_mg_l: float
    tmax_hr: float
    auc_24h_mg_hr_l: float
    bedtime_residual_effect: float
    emax_label: str
    trajectory: tuple[PKPDTimepoint, ...]
    clinical_caution_flags: tuple[str, ...] = ()
    citation_ref_id: str | None = None
    safety_notice: str = PKPD_RESEARCH_NOTICE

    def to_dict(self) -> dict[str, Any]:
        return {
            "compound_id": self.compound_id,
            "dose_mg": round(self.dose_mg, 4),
            "dose_hour": round(self.dose_hour, 2),
            "pgx_gene": self.pgx_gene,
            "pgx_phenotype": self.pgx_phenotype,
            "effective_half_life_hr": round(self.effective_half_life_hr, 2),
            "cmax_mg_l": round(self.cmax_mg_l, 5),
            "tmax_hr": round(self.tmax_hr, 2),
            "auc_24h_mg_hr_l": round(self.auc_24h_mg_hr_l, 4),
            "bedtime_residual_effect": round(self.bedtime_residual_effect, 4),
            "emax_label": self.emax_label,
            "clinical_caution_flags": list(self.clinical_caution_flags),
            "citation_ref_id": self.citation_ref_id,
            "safety_notice": self.safety_notice,
            "trajectory": [pt.to_dict() for pt in self.trajectory],
        }


class PharmacokineticsEngine:
    """Simulates oral 1-compartment + depot absorption PK/PD modulated by PGx, liver & kidney."""

    def __init__(self, compounds: dict[str, CompoundSpec] | None = None) -> None:
        self.compounds = dict(CURATED_COMPOUNDS)
        if compounds:
            self.compounds.update(compounds)

    def simulate_dose(
        self,
        compound_id: str,
        *,
        dose_mg: float | None = None,
        dose_hour: float = 8.0,
        bedtime_hour: float = 23.0,
        body_mass_kg: float = 72.0,
        egfr_ml_min_173m2: float = 100.0,
        liver_fat_pdff_pct: float = 4.5,
        pgx_phenotypes: dict[str, str] | None = None,
        horizon_hours: int = 24,
    ) -> PKPDSimulationResult:
        """Simulate plasma concentration C(t) and Hill Emax PD effect over horizon_hours."""
        if compound_id not in self.compounds:
            raise ValueError(f"Unknown compound '{compound_id}'. Available: {sorted(self.compounds)}")
        spec = self.compounds[compound_id]
        actual_dose = float(spec.default_dose_mg if dose_mg is None else dose_mg)
        if actual_dose < 0.0:
            raise ValueError("dose_mg must be non-negative.")

        pgx_map = {k.upper(): v.lower() for k, v in (pgx_phenotypes or {}).items()}
        gene_used = spec.primary_pgx_gene.upper()
        phenotype = pgx_map.get(gene_used, "normal")
        # CPIC 2022: rosuvastatin also modulated by ABCG2; atorvastatin backward-compat CYP3A4 fallback
        secondary_mult = 1.0
        if compound_id == "rosuvastatin" and "ABCG2" in pgx_map:
            secondary_mult = PGX_PHENOTYPE_MULTIPLIERS.get(pgx_map["ABCG2"], 1.0)
        elif compound_id == "atorvastatin" and gene_used not in pgx_map and "CYP3A4" in pgx_map:
            gene_used = "CYP3A4"
            phenotype = pgx_map["CYP3A4"]
        pgx_mult = PGX_PHENOTYPE_MULTIPLIERS.get(phenotype, 1.0) * (0.5 + 0.5 * secondary_mult)

        hepatic_health = _clamp(1.0 - max(0.0, liver_fat_pdff_pct - 6.0) * 0.015, 0.55, 1.05)
        renal_health = _clamp(egfr_ml_min_173m2 / 100.0, 0.25, 1.25)

        clearance_scale = max(
            0.15,
            spec.hepatic_fraction * pgx_mult * hepatic_health + spec.renal_fraction * renal_health,
        )
        base_ke = math.log(2.0) / spec.base_half_life_hr
        ke = base_ke * clearance_scale
        eff_half_life = math.log(2.0) / ke
        ka = spec.ka_per_hr
        vd_l = max(5.0, spec.vd_l_per_kg * body_mass_kg)

        # Analytical Bateman function (with guarded ka ~= ke limit)
        points: list[PKPDTimepoint] = []
        cmax = 0.0
        tmax = 0.0
        auc = 0.0
        bedtime_eff = 0.0
        prev_conc = 0.0

        steps_per_hr = 2
        dt = 1.0 / steps_per_hr
        total_steps = max(1, horizon_hours * steps_per_hr)

        for idx in range(total_steps + 1):
            t = idx * dt
            if actual_dose <= 0.0:
                conc = 0.0
            elif abs(ka - ke) < 1e-5:
                conc = (spec.bioavailability * actual_dose / vd_l) * ka * t * math.exp(-ke * t)
            else:
                conc = (
                    (spec.bioavailability * actual_dose * ka)
                    / (vd_l * (ka - ke))
                    * (math.exp(-ke * t) - math.exp(-ka * t))
                )
            conc = max(0.0, conc)
            if conc > 0.0:
                cn = conc**spec.hill_n
                pd_eff = cn / (cn + (spec.ec50_mg_l**spec.hill_n))
            else:
                pd_eff = 0.0

            if conc > cmax:
                cmax = conc
                tmax = t
            if idx > 0:
                auc += 0.5 * (prev_conc + conc) * dt
            prev_conc = conc

            clock_hr = (dose_hour + t) % 24.0
            if abs(clock_hr - (bedtime_hour % 24.0)) <= dt * 0.51 and t > 0:
                bedtime_eff = max(bedtime_eff, pd_eff)

            if idx % steps_per_hr == 0:
                points.append(PKPDTimepoint(hour=t, plasma_conc_mg_l=conc, pd_effect_fraction=pd_eff))

        caution_flags: list[str] = []
        if compound_id in {"atorvastatin", "rosuvastatin"} and phenotype in {"poor", "intermediate"}:
            caution_flags.append(
                f"CPIC 2022 research note: {gene_used} {phenotype} function elevates statin systemic exposure & SAMS risk."
            )
        if compound_id == "metformin" and egfr_ml_min_173m2 < 30.0:
            caution_flags.append(
                "KDIGO/FDA research note: eGFR < 30 mL/min/1.73m^2 markedly elevates renal metformin accumulation risk."
            )
        if compound_id == "caffeine" and bedtime_eff >= 0.25:
            caution_flags.append(
                "Circadian/sleep research note: residual bedtime adenosine A2A blockade >=25% may delay sleep onset."
            )

        return PKPDSimulationResult(
            compound_id=spec.compound_id,
            dose_mg=actual_dose,
            dose_hour=dose_hour,
            pgx_gene=gene_used,
            pgx_phenotype=phenotype,
            effective_half_life_hr=eff_half_life,
            cmax_mg_l=cmax,
            tmax_hr=tmax,
            auc_24h_mg_hr_l=auc,
            bedtime_residual_effect=bedtime_eff,
            emax_label=spec.emax_label,
            trajectory=tuple(points),
            clinical_caution_flags=tuple(caution_flags),
            citation_ref_id={
                "caffeine": "grzegorzewski_2021_caffeine",
                "atorvastatin": "cpic_2022_statins",
                "rosuvastatin": "cpic_2022_statins",
            }.get(compound_id),
        )
