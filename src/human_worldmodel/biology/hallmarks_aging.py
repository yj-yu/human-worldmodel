"""Cellular Hallmarks of Aging, Immune Resolution Dynamics & Multi-Year Aging Projector."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


@dataclass(frozen=True)
class HallmarksAgingState:
    """Explicit state vector across all 12 López-Otín et al. (Cell 2023) Hallmarks of Aging & immunity."""

    mitochondrial_bioenergetics: float  # 0..1 (higher = healthier NAD+/ATP efficiency)
    autophagy_mitophagy_flux: float  # 0..1 (higher = stronger cellular renewal)
    senescent_sasp_burden: float  # 0..1 (lower = healthier)
    proteostasis_er_resilience: float  # 0..1 (higher = healthier)
    genomic_epigenetic_stability: float  # 0..1 (higher = healthier)
    inflammaging_index: float  # 0..1 (lower = healthier)
    acute_il6_response: float  # 0..1 innate immune spike
    resolving_il10_tone: float  # 0..1 anti-inflammatory resolution
    biological_aging_pace: float  # 0.65..1.45x chronological speed (DunedinPACE scale)
    hallmarks_12: tuple[tuple[str, float], ...] = ()  # 12 canonical Cell 2023 hallmarks (0..1 integrity/health)
    citation_ref_ids: tuple[str, ...] = ("lopez_otin_2023_hallmarks", "belsky_2022_dunedinpace")
    fidelity_label: str = "Abstract / Surrogate"

    def hallmarks_12_dict(self) -> dict[str, float]:
        return {k: round(v, 4) for k, v in self.hallmarks_12}

    def to_dict(self) -> dict[str, Any]:
        return {
            "mitochondrial_bioenergetics": round(self.mitochondrial_bioenergetics, 4),
            "autophagy_mitophagy_flux": round(self.autophagy_mitophagy_flux, 4),
            "senescent_sasp_burden": round(self.senescent_sasp_burden, 4),
            "proteostasis_er_resilience": round(self.proteostasis_er_resilience, 4),
            "genomic_epigenetic_stability": round(self.genomic_epigenetic_stability, 4),
            "inflammaging_index": round(self.inflammaging_index, 4),
            "acute_il6_response": round(self.acute_il6_response, 4),
            "resolving_il10_tone": round(self.resolving_il10_tone, 4),
            "biological_aging_pace": round(self.biological_aging_pace, 3),
            "hallmarks_12": self.hallmarks_12_dict(),
            "citation_ref_ids": list(self.citation_ref_ids),
            "fidelity_label": self.fidelity_label,
        }


@dataclass(frozen=True)
class AgingProjectionPoint:
    year_offset: int
    chronological_age: float
    biological_age_mean: float
    biological_age_ci90_low: float
    biological_age_ci90_high: float
    senescent_sasp_burden: float

    def to_dict(self) -> dict[str, Any]:
        return {
            "year_offset": self.year_offset,
            "chronological_age": round(self.chronological_age, 1),
            "biological_age_mean": round(self.biological_age_mean, 2),
            "biological_age_ci90_low": round(self.biological_age_ci90_low, 2),
            "biological_age_ci90_high": round(self.biological_age_ci90_high, 2),
            "senescent_sasp_burden": round(self.senescent_sasp_burden, 4),
        }


class HallmarksAgingEngine:
    """Computes all 12 Cell 2023 Hallmarks of Aging, immune resolution, and 10-year trajectories."""

    def evaluate(
        self,
        *,
        vo2max_ml_kg_min: float = 44.0,
        fasting_glucose_mg_dl: float = 90.0,
        systemic_inflammation: float = 0.22,
        sleep_hours: float = 7.5,
        exercise_minutes: float = 40.0,
        circadian_alignment: float = 0.90,
        epigenetic_age_accel_yr: float = 0.0,
        immune_challenge_load: float = 0.0,
        chronological_age: float = 35.0,
        gut_microbiome_diversity: float = 0.72,
    ) -> HallmarksAgingState:
        """Evaluate all 12 López-Otín et al. (Cell 2023) Hallmarks of Aging and immune tone."""
        vo2_norm = _clamp((vo2max_ml_kg_min - 22.0) / 40.0, 0.0, 1.0)
        glycemic_stress = _clamp((fasting_glucose_mg_dl - 88.0) / 45.0, 0.0, 1.0)
        sleep_norm = _clamp(sleep_hours / 8.0, 0.4, 1.1)
        ex_norm = _clamp(exercise_minutes / 60.0, 0.0, 1.0)
        age_baseline = _clamp((chronological_age - 20.0) / 70.0, 0.0, 1.0)
        microbiome_norm = _clamp(gut_microbiome_diversity, 0.10, 0.99)

        mito_bio = _clamp(0.45 + 0.38 * vo2_norm + 0.14 * ex_norm - 0.22 * glycemic_stress - 0.18 * systemic_inflammation, 0.15, 0.99)
        autophagy = _clamp(0.35 + 0.30 * ex_norm + 0.22 * sleep_norm * circadian_alignment - 0.25 * glycemic_stress, 0.10, 0.98)
        sasp = _clamp(0.08 + 0.42 * age_baseline + 0.30 * systemic_inflammation + 0.18 * glycemic_stress - 0.22 * autophagy, 0.03, 0.95)
        proteostasis = _clamp(0.88 - 0.25 * age_baseline - 0.20 * (1.0 - sleep_norm) - 0.18 * systemic_inflammation + 0.15 * autophagy, 0.20, 0.98)
        epi_stability = _clamp(0.82 - 0.025 * epigenetic_age_accel_yr - 0.18 * sasp + 0.10 * mito_bio, 0.20, 0.98)
        inflammaging = _clamp(0.55 * systemic_inflammation + 0.45 * sasp, 0.03, 0.98)

        # Full 12 canonical López-Otín et al. (Cell 2023) Hallmarks (0..1 health/integrity index)
        genomic_integrity = _clamp(0.88 - 0.28 * age_baseline - 0.22 * inflammaging + 0.10 * sleep_norm, 0.20, 0.98)
        telomere_integrity = _clamp(0.90 - 0.40 * age_baseline - 0.18 * inflammaging + 0.10 * vo2_norm, 0.18, 0.98)
        nutrient_sensing_integrity = _clamp(0.84 - 0.38 * glycemic_stress + 0.14 * ex_norm + 0.08 * circadian_alignment, 0.18, 0.98)
        stem_cell_reserve = _clamp(0.88 - 0.36 * age_baseline - 0.20 * sasp + 0.12 * sleep_norm, 0.18, 0.98)
        intercellular_comm = _clamp(0.84 - 0.30 * inflammaging + 0.14 * circadian_alignment + 0.08 * ex_norm, 0.18, 0.98)
        microbiome_eubiosis = _clamp(0.65 * microbiome_norm + 0.20 * circadian_alignment + 0.15 * (1.0 - inflammaging), 0.15, 0.98)

        hallmarks_12 = (
            ("genomic_instability_integrity", genomic_integrity),
            ("telomere_attrition_integrity", telomere_integrity),
            ("epigenetic_alterations_integrity", epi_stability),
            ("loss_of_proteostasis_integrity", proteostasis),
            ("deregulated_nutrient_sensing_integrity", nutrient_sensing_integrity),
            ("mitochondrial_dysfunction_integrity", mito_bio),
            ("cellular_senescence_integrity", _clamp(1.0 - sasp, 0.05, 0.98)),
            ("disabled_macroautophagy_integrity", autophagy),
            ("stem_cell_exhaustion_integrity", stem_cell_reserve),
            ("altered_intercellular_communication_integrity", intercellular_comm),
            ("chronic_inflammation_integrity", _clamp(1.0 - inflammaging, 0.05, 0.98)),
            ("dysbiosis_integrity", microbiome_eubiosis),
        )

        acute_il6 = _clamp(0.08 + 0.82 * _clamp(immune_challenge_load, 0.0, 1.0) + 0.12 * ex_norm, 0.02, 1.0)
        resolving_il10 = _clamp(0.45 + 0.30 * sleep_norm + 0.20 * ex_norm - 0.30 * inflammaging, 0.10, 0.98)

        pace = _clamp(
            0.74
            + 0.36 * inflammaging
            + 0.22 * (1.0 - mito_bio)
            + 0.16 * (1.0 - autophagy)
            + 0.12 * glycemic_stress
            + 0.015 * epigenetic_age_accel_yr,
            0.65,
            1.45,
        )

        return HallmarksAgingState(
            mitochondrial_bioenergetics=mito_bio,
            autophagy_mitophagy_flux=autophagy,
            senescent_sasp_burden=sasp,
            proteostasis_er_resilience=proteostasis,
            genomic_epigenetic_stability=epi_stability,
            inflammaging_index=inflammaging,
            acute_il6_response=acute_il6,
            resolving_il10_tone=resolving_il10,
            biological_aging_pace=pace,
            hallmarks_12=hallmarks_12,
        )

    def project_multi_year(
        self,
        *,
        chronological_age: float,
        hallmarks: HallmarksAgingState,
        epigenetic_age_accel_yr: float = 0.0,
        years: int = 10,
    ) -> tuple[AgingProjectionPoint, ...]:
        """Project chronological vs. biological age over a 1–10 year horizon with 90% CI."""
        if years < 1 or years > 30:
            raise ValueError("years must be between 1 and 30.")
        points: list[AgingProjectionPoint] = []
        bio_age = chronological_age + epigenetic_age_accel_yr
        sasp = hallmarks.senescent_sasp_burden

        for yr in range(years + 1):
            # Uncertainty widens with forecast horizon (~0.35 yr/sqrt(year) epistemic growth)
            half_width = 0.65 + 0.42 * (yr**0.75)
            points.append(
                AgingProjectionPoint(
                    year_offset=yr,
                    chronological_age=chronological_age + yr,
                    biological_age_mean=bio_age,
                    biological_age_ci90_low=bio_age - half_width,
                    biological_age_ci90_high=bio_age + half_width,
                    senescent_sasp_burden=sasp,
                )
            )
            # Slow annual progression
            sasp = _clamp(sasp + 0.014 * hallmarks.biological_aging_pace - 0.006 * hallmarks.autophagy_mitophagy_flux, 0.03, 0.98)
            effective_pace = _clamp(hallmarks.biological_aging_pace + 0.08 * (sasp - hallmarks.senescent_sasp_burden), 0.65, 1.50)
            bio_age += effective_pace

        return tuple(points)
