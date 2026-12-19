"""Unified BiologicalWorldModel facade uniting all 9 BioPlugins + 5 deep biological subsystems.

Provides a clean, Zero-PHI biological telemetry bridge (`export_for_3d_studio`)
so Astra's 3D Explorer & visualizers can consume real physiological crosstalk,
circadian rhythms, endocrine feedback, PK/PD, and Hallmarks of Aging without
coupling to frontend rendering code.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from human_worldmodel.biology.circadian import CircadianClockEngine, CircadianProfile
from human_worldmodel.biology.clinical_indices import (
    ClinicalBiomarkerEngine,
    ClinicalIndicesSnapshot,
)
from human_worldmodel.biology.crosstalk import CrosstalkSnapshot, OrganCrosstalkGraph
from human_worldmodel.biology.endocrine import EndocrineState, EndocrineSystemEngine
from human_worldmodel.biology.evidence import MEDICAL_EVIDENCE_REGISTRY
from human_worldmodel.biology.hallmarks_aging import (
    AgingProjectionPoint,
    HallmarksAgingEngine,
    HallmarksAgingState,
)
from human_worldmodel.biology.pkpd import (
    PKPD_RESEARCH_NOTICE,
    PKPDSimulationResult,
    PharmacokineticsEngine,
)
from human_worldmodel.core.state import Intervention, ScaleLevel, WorldState
from human_worldmodel.plugins.registry import BioPluginRegistry


@dataclass(frozen=True)
class BiologicalSnapshot:
    """Complete multiscale biological evaluation combining 9 BioPlugins + 6 deep biological engines."""

    subject_pseudonym: str
    world_state: WorldState
    circadian: CircadianProfile
    endocrine: EndocrineState
    crosstalk: CrosstalkSnapshot
    hallmarks_aging: HallmarksAgingState
    aging_projection_10yr: tuple[AgingProjectionPoint, ...]
    pkpd_active: tuple[PKPDSimulationResult, ...]
    clinical_indices: ClinicalIndicesSnapshot | None = None
    safety_notice: str = (
        "Non-diagnostic research biological world model only; does not diagnose, "
        "prescribe, or replace licensed clinical evaluation."
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "subject_pseudonym": self.subject_pseudonym,
            "timestamp": self.world_state.timestamp.isoformat(),
            "world_state": self.world_state.to_dict(),
            "circadian": self.circadian.to_dict(),
            "endocrine": self.endocrine.to_dict(),
            "crosstalk": self.crosstalk.to_dict(),
            "hallmarks_aging": self.hallmarks_aging.to_dict(),
            "aging_projection_10yr": [pt.to_dict() for pt in self.aging_projection_10yr],
            "pkpd_active": [pk.to_dict() for pk in self.pkpd_active],
            "clinical_indices": self.clinical_indices.to_dict() if self.clinical_indices is not None else None,
            "evidence_citations": sorted(MEDICAL_EVIDENCE_REGISTRY.keys()),
            "safety_notice": self.safety_notice,
        }

    def export_for_3d_studio(self) -> dict[str, Any]:
        """Compact Zero-PHI biological telemetry contract for Astra's 3D Explorer & HUD."""
        return {
            "schema_version": "1.1.0",
            "dominant_crosstalk_axis": self.crosstalk.dominant_axis,
            "net_system_drive": {k: round(v, 4) for k, v in sorted(self.crosstalk.net_system_drive.items())},
            "top_crosstalk_edges": [
                e.to_dict()
                for e in sorted(self.crosstalk.edges, key=lambda x: x.intensity, reverse=True)[:6]
            ],
            "circadian": {
                "alignment_score": round(self.circadian.circadian_alignment_score, 4),
                "peripheral_desynchrony": round(self.circadian.peripheral_desynchrony_index, 4),
                "dlmo_hour": round(self.circadian.dlmo_hour, 2),
                "peak_car_cortisol_ug_dl": round(self.circadian.peak_car_cortisol_ug_dl, 2),
                "meal_timing_glucose_penalty_mg_dl": round(self.circadian.meal_timing_glucose_penalty_mg_dl, 2),
            },
            "endocrine": self.endocrine.to_dict(),
            "hallmarks_aging": self.hallmarks_aging.to_dict(),
            "clinical_indices": self.clinical_indices.to_dict() if self.clinical_indices is not None else None,
            "projected_bio_age_10yr": self.aging_projection_10yr[-1].to_dict() if self.aging_projection_10yr else None,
            "pkpd_summary": [
                {
                    "compound_id": pk.compound_id,
                    "pgx_gene": pk.pgx_gene,
                    "pgx_phenotype": pk.pgx_phenotype,
                    "effective_half_life_hr": round(pk.effective_half_life_hr, 2),
                    "cmax_mg_l": round(pk.cmax_mg_l, 5),
                    "bedtime_residual_effect": round(pk.bedtime_residual_effect, 4),
                    "clinical_caution_flags": list(pk.clinical_caution_flags),
                }
                for pk in self.pkpd_active
            ],
            "evidence_citations": sorted(MEDICAL_EVIDENCE_REGISTRY.keys()),
            "safety_notice": self.safety_notice,
        }


class BiologicalWorldModel:
    """High-level biological world model coupling mechanistic plugins with deep physiology axes."""

    def __init__(
        self,
        *,
        registry: BioPluginRegistry | None = None,
        crosstalk: OrganCrosstalkGraph | None = None,
        circadian: CircadianClockEngine | None = None,
        endocrine: EndocrineSystemEngine | None = None,
        pkpd: PharmacokineticsEngine | None = None,
        aging: HallmarksAgingEngine | None = None,
        clinical_indices: ClinicalBiomarkerEngine | None = None,
    ) -> None:
        self.registry = registry or BioPluginRegistry.with_builtin_pack(discover_external=False)
        self.crosstalk = crosstalk or OrganCrosstalkGraph()
        self.circadian = circadian or CircadianClockEngine()
        self.endocrine = endocrine or EndocrineSystemEngine()
        self.pkpd = pkpd or PharmacokineticsEngine()
        self.aging = aging or HallmarksAgingEngine()
        self.clinical_indices = clinical_indices or ClinicalBiomarkerEngine()

    def evaluate(
        self,
        *,
        subject_pseudonym: str = "SUBJ-LOCAL000001",
        intervention: Intervention | None = None,
        days: int = 7,
        chronological_age: float = 35.0,
        sex: str = "male",
        height_cm: float = 175.0,
        waist_cm: float = 81.0,
        serum_creatinine_mg_dl: float = 0.88,
        serum_cystatin_c_mg_l: float | None = None,
        social_jetlag_hours: float = 0.5,
        last_meal_hour: float = 19.5,
        evening_light_exposure: float = 0.25,
        immune_challenge_load: float = 0.0,
        compounds: list[dict[str, Any]] | None = None,
        pgx_phenotypes: dict[str, str] | None = None,
        existing_world_state: WorldState | None = None,
    ) -> BiologicalSnapshot:
        """Run coupled 9-BioPlugin simulation + 6 biological subsystems and return a unified snapshot."""
        iv = intervention or Intervention(
            exercise_minutes=45.0,
            exercise_intensity=0.60,
            resistance_load_bw=0.45,
            sleep_hours=7.6,
            carbohydrate_grams=205.0,
            protein_grams=125.0,
            stress_index=0.28,
        )

        # 1. Evaluate 24-hour Circadian Master Clock
        circ = self.circadian.evaluate_day(
            sleep_hours=iv.sleep_hours,
            stress_index=iv.stress_index,
            social_jetlag_hours=social_jetlag_hours,
            last_meal_hour=last_meal_hour,
            evening_light_exposure=evening_light_exposure,
        )

        # 2. Propagate coupled 9-BioPlugin WorldState (or enrich an already-simulated state)
        if existing_world_state is not None:
            ws = existing_world_state.clone()
        else:
            orchestrator = self.registry.build_orchestrator()
            seed = WorldState(
                subject_pseudonym=subject_pseudonym,
                timestamp=datetime.now(timezone.utc),
            )
            traj = orchestrator.run_trajectory(seed, [iv] * max(1, days))
            ws = traj[-1].state

        # 3. Evaluate 4-axis Endocrine Homeostatic Feedback
        body_mass = ws.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg", 72.0)
        sbp = ws.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0)
        dbp = ws.get_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", 74.0)
        endo = self.endocrine.evaluate(
            sleep_hours=iv.sleep_hours,
            stress_index=iv.stress_index,
            resistance_load_bw=iv.resistance_load_bw,
            exercise_minutes=iv.exercise_minutes,
            protein_grams=iv.protein_grams,
            body_mass_kg=body_mass,
            systolic_bp_mmhg=sbp,
            hydration_index=ws.get_metric(ScaleLevel.PHYSIOLOGY, "hydration_index", 0.95),
            circadian_alignment=circ.circadian_alignment_score,
            peak_cortisol_ug_dl=circ.peak_car_cortisol_ug_dl,
            mean_cortisol_ug_dl=circ.daily_mean_cortisol_ug_dl,
            systemic_inflammation=ws.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.22),
        )

        # 4. Evaluate 16-pathway Organ Crosstalk Graph
        xtalk = self.crosstalk.evaluate(
            ws,
            cortisol_ug_dl=endo.mean_cortisol_ug_dl,
            raas_activity=endo.raas_activity_index,
            circadian_alignment=circ.circadian_alignment_score,
            anabolic_ratio=endo.anabolic_catabolic_ratio,
        )

        # 5. Evaluate all 12 Cell 2023 Hallmarks of Aging + 10-year Trajectory
        epigenetic_accel = ws.get_metric(ScaleLevel.CELLULAR, "epigenetic_age_accel_yr", 0.0)
        fasting_glu = ws.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 90.0)
        hallmarks = self.aging.evaluate(
            vo2max_ml_kg_min=ws.get_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", 44.0),
            fasting_glucose_mg_dl=fasting_glu + circ.meal_timing_glucose_penalty_mg_dl * 0.25,
            systemic_inflammation=ws.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.22),
            sleep_hours=iv.sleep_hours,
            exercise_minutes=iv.exercise_minutes,
            circadian_alignment=circ.circadian_alignment_score,
            epigenetic_age_accel_yr=epigenetic_accel,
            immune_challenge_load=immune_challenge_load,
            chronological_age=chronological_age,
            gut_microbiome_diversity=ws.get_metric(ScaleLevel.PHYSIOLOGY, "gut_microbiome_diversity", 0.72),
        )
        proj = self.aging.project_multi_year(
            chronological_age=chronological_age,
            hallmarks=hallmarks,
            epigenetic_age_accel_yr=epigenetic_accel,
            years=10,
        )

        # 6. Evaluate Peer-Reviewed Clinical Physiology & Korean/SNUH Indices
        liver_fat = ws.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5)
        clinical_snap = self.clinical_indices.evaluate(
            age_years=chronological_age,
            sex=sex,
            height_cm=height_cm,
            body_mass_kg=body_mass,
            waist_cm=waist_cm,
            fasting_glucose_mg_dl=fasting_glu,
            fasting_insulin_uu_ml=ws.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_insulin_uu_ml", 6.5),
            hba1c_pct=ws.get_metric(ScaleLevel.PHYSIOLOGY, "hba1c_pct", 5.2),
            systolic_bp_mmhg=sbp,
            diastolic_bp_mmhg=dbp,
            triglycerides_mg_dl=ws.get_metric(ScaleLevel.PHYSIOLOGY, "triglycerides_mg_dl", 95.0),
            liver_pdff_pct=liver_fat,
            serum_creatinine_mg_dl=serum_creatinine_mg_dl,
            serum_cystatin_c_mg_l=serum_cystatin_c_mg_l,
        )

        # 7. Optional PGx-Modulated PK/PD Simulations (coupled with CKD-EPI 2021 eGFR)
        pk_results: list[PKPDSimulationResult] = []
        egfr = ws.get_metric(
            ScaleLevel.PHYSIOLOGY,
            "egfr_ml_min_173m2",
            clinical_snap.renal.egfr_ml_min_173m2,
        )
        for item in compounds or []:
            pk_results.append(
                self.pkpd.simulate_dose(
                    str(item["compound_id"]),
                    dose_mg=item.get("dose_mg"),
                    dose_hour=float(item.get("dose_hour", 8.0)),
                    body_mass_kg=body_mass,
                    egfr_ml_min_173m2=egfr,
                    liver_fat_pdff_pct=liver_fat,
                    pgx_phenotypes=pgx_phenotypes,
                )
            )

        return BiologicalSnapshot(
            subject_pseudonym=subject_pseudonym,
            world_state=ws,
            circadian=circ,
            endocrine=endo,
            crosstalk=xtalk,
            hallmarks_aging=hallmarks,
            aging_projection_10yr=proj,
            pkpd_active=tuple(pk_results),
            clinical_indices=clinical_snap,
        )
