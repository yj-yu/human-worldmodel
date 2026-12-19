"""Organ-to-organ humoral, neural, mechanical, metabolic, and immune crosstalk graph.

Models 16 canonical bidirectional and directed inter-organ signaling axes across
all 10 human body systems, providing transparent, quantitative physiological coupling
and FMA-anchored biological telemetry for downstream 3D visualizers.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from human_worldmodel.core.state import ScaleLevel, WorldState


@dataclass(frozen=True)
class SignalingPathway:
    """Declarative inter-organ physiological signaling edge."""

    pathway_id: str
    source_system: str
    target_system: str
    mediator: str
    pathway_type: str  # humoral | neural | mechanical | metabolic | immune
    polarity: int  # +1 (stimulatory/protective) or -1 (inhibitory/stress)
    gain: float
    time_constant_hr: float
    description_ko: str
    fma_anchors: tuple[str, ...] = ()
    fidelity_label: str = "Abstract / Surrogate"


@dataclass(frozen=True)
class PathwayFlux:
    """Evaluated live flux along a single organ-to-organ signaling pathway."""

    pathway_id: str
    source_system: str
    target_system: str
    mediator: str
    pathway_type: str
    flux: float  # Signed flux in [-1.0, 1.0]
    intensity: float  # Magnitude in [0.0, 1.0]
    description_ko: str
    fma_anchors: tuple[str, ...] = ()

    def to_dict(self) -> dict[str, Any]:
        return {
            "pathway_id": self.pathway_id,
            "source_system": self.source_system,
            "target_system": self.target_system,
            "mediator": self.mediator,
            "pathway_type": self.pathway_type,
            "flux": round(self.flux, 4),
            "intensity": round(self.intensity, 4),
            "description_ko": self.description_ko,
            "fma_anchors": list(self.fma_anchors),
        }


@dataclass(frozen=True)
class CrosstalkSnapshot:
    """Evaluated inter-organ signaling state across the entire human body."""

    edges: tuple[PathwayFlux, ...]
    net_system_drive: dict[str, float] = field(default_factory=dict)
    dominant_axis: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "pathway_count": len(self.edges),
            "dominant_axis": self.dominant_axis,
            "net_system_drive": {k: round(v, 4) for k, v in sorted(self.net_system_drive.items())},
            "edges": [e.to_dict() for e in self.edges],
        }


CANONICAL_PATHWAYS: tuple[SignalingPathway, ...] = (
    SignalingPathway(
        pathway_id="msk_to_brain_bdnf",
        source_system="musculoskeletal",
        target_system="nervous",
        mediator="Irisin / Lactate -> BDNF",
        pathway_type="humoral",
        polarity=1,
        gain=0.85,
        time_constant_hr=6.0,
        description_ko="골격근 수축 유래 마이오카인(Irisin/젖산)이 뇌 BDNF 발현과 신경 가소성을 촉진",
        fma_anchors=("FMA50801", "FMA9611"),
    ),
    SignalingPathway(
        pathway_id="msk_to_hepatic_myokine_il6",
        source_system="musculoskeletal",
        target_system="digestive_hepatic",
        mediator="Myokine IL-6 (anti-inflammatory pulse)",
        pathway_type="humoral",
        polarity=1,
        gain=0.80,
        time_constant_hr=4.0,
        description_ko="운동 중 근육 유래 IL-6 펄스가 간 지방 산화와 인슐린 감수성을 개선",
        fma_anchors=("FMA7197",),
    ),
    SignalingPathway(
        pathway_id="msk_to_bone_wolff_piezo1",
        source_system="musculoskeletal",
        target_system="musculoskeletal",
        mediator="Mechanical Strain -> Piezo1 / Osteoblast",
        pathway_type="mechanical",
        polarity=1,
        gain=0.90,
        time_constant_hr=168.0,
        description_ko="저항 부하의 기계적 변형이 골세포 Piezo1 경로를 통해 골밀도 적응을 유도",
        fma_anchors=("FMA9611", "FMA9914"),
    ),
    SignalingPathway(
        pathway_id="gut_to_liver_scfa",
        source_system="digestive_hepatic",
        target_system="endocrine_metabolic",
        mediator="Microbiome SCFA (Butyrate / Propionate)",
        pathway_type="metabolic",
        polarity=1,
        gain=0.75,
        time_constant_hr=12.0,
        description_ko="장내 미생물 단쇄지방산(부티르산)이 간문맥을 통해 간 인슐린 감수성과 장벽을 보호",
        fma_anchors=("FMA7197", "FMA7200"),
    ),
    SignalingPathway(
        pathway_id="gut_to_immune_lps",
        source_system="digestive_hepatic",
        target_system="immune_hematologic",
        mediator="Portal LPS / Endotoxemia",
        pathway_type="immune",
        polarity=-1,
        gain=0.70,
        time_constant_hr=18.0,
        description_ko="장 투과성 저하·간 지방 축적 시 문맥 LPS가 전신 저등급 염증을 유발",
        fma_anchors=("FMA7197",),
    ),
    SignalingPathway(
        pathway_id="hpa_cortisol_to_liver_glucose",
        source_system="nervous",
        target_system="endocrine_metabolic",
        mediator="HPA Cortisol -> Hepatic Gluconeogenesis",
        pathway_type="humoral",
        polarity=-1,
        gain=0.85,
        time_constant_hr=3.0,
        description_ko="스트레스·수면부족으로 상승한 코르티솔이 간 당신생과 공복혈당을 상승",
        fma_anchors=("FMA50801", "FMA7197"),
    ),
    SignalingPathway(
        pathway_id="hpa_cortisol_to_immune",
        source_system="nervous",
        target_system="immune_hematologic",
        mediator="Glucocorticoid Receptor Feedback",
        pathway_type="humoral",
        polarity=-1,
        gain=0.72,
        time_constant_hr=24.0,
        description_ko="만성 코르티솔 노출이 면역세포 글루코코르티코이드 저항성과 염증을 악화",
        fma_anchors=("FMA50801",),
    ),
    SignalingPathway(
        pathway_id="vagus_to_heart_hrv",
        source_system="nervous",
        target_system="cardiovascular",
        mediator="Parasympathetic Vagal Tone (ACh)",
        pathway_type="neural",
        polarity=1,
        gain=0.92,
        time_constant_hr=0.5,
        description_ko="미주신경 부교감 톤이 동방결절에 작용해 HRV(RMSSD)를 높이고 안정시 심박을 낮춤",
        fma_anchors=("FMA7088", "FMA50801"),
    ),
    SignalingPathway(
        pathway_id="sympathetic_to_vasculature_bp",
        source_system="nervous",
        target_system="cardiovascular",
        mediator="Sympathetic Norepinephrine",
        pathway_type="neural",
        polarity=-1,
        gain=0.80,
        time_constant_hr=0.25,
        description_ko="교감신경 활성화가 말초 동맥 저항과 수축기 혈압을 상승",
        fma_anchors=("FMA7088", "FMA3734"),
    ),
    SignalingPathway(
        pathway_id="raas_kidney_to_vasculature",
        source_system="renal_urinary",
        target_system="cardiovascular",
        mediator="Renin -> Angiotensin II / Aldosterone",
        pathway_type="humoral",
        polarity=-1,
        gain=0.78,
        time_constant_hr=8.0,
        description_ko="신장 RAAS 축이 수분·나트륨 저류 및 혈관 수축을 통해 전신 혈압을 조절",
        fma_anchors=("FMA7203", "FMA3734"),
    ),
    SignalingPathway(
        pathway_id="cv_map_to_renal_egfr",
        source_system="cardiovascular",
        target_system="renal_urinary",
        mediator="Renal Perfusion Pressure (MAP -> eGFR)",
        pathway_type="mechanical",
        polarity=1,
        gain=0.82,
        time_constant_hr=1.0,
        description_ko="평균동맥압(MAP)과 혈관 탄성이 사구체 여과압(eGFR) 자가조절을 결정",
        fma_anchors=("FMA7088", "FMA7203"),
    ),
    SignalingPathway(
        pathway_id="liver_to_pancreas_hepatokines",
        source_system="digestive_hepatic",
        target_system="endocrine_metabolic",
        mediator="Fetuin-A vs. FGF21",
        pathway_type="humoral",
        polarity=-1,
        gain=0.76,
        time_constant_hr=48.0,
        description_ko="간 지방증(PDFF 상승) 시 Fetuin-A 분비가 증가해 전신 인슐린 저항성을 유발",
        fma_anchors=("FMA7197", "FMA7198"),
    ),
    SignalingPathway(
        pathway_id="immune_cytokines_to_insulin_resistance",
        source_system="immune_hematologic",
        target_system="endocrine_metabolic",
        mediator="TNF-alpha / IL-1beta -> IRS-1 Inhibition",
        pathway_type="immune",
        polarity=-1,
        gain=0.88,
        time_constant_hr=12.0,
        description_ko="전신 염증성 사이토카인이 인슐린 수용체 기질(IRS-1) 신호를 억제해 혈당 조절력을 저하",
        fma_anchors=("FMA7197", "FMA7198"),
    ),
    SignalingPathway(
        pathway_id="immune_to_msk_catabolism",
        source_system="immune_hematologic",
        target_system="musculoskeletal",
        mediator="NF-kB -> MuRF1 / Atrogin-1",
        pathway_type="immune",
        polarity=-1,
        gain=0.74,
        time_constant_hr=24.0,
        description_ko="만성 염증(NF-κB)이 근단백 분해 경로를 자극해 근육 회복과 합성을 둔화",
        fma_anchors=("FMA9611",),
    ),
    SignalingPathway(
        pathway_id="bone_to_pancreas_osteocalcin",
        source_system="musculoskeletal",
        target_system="endocrine_metabolic",
        mediator="Undercarboxylated Osteocalcin",
        pathway_type="humoral",
        polarity=1,
        gain=0.55,
        time_constant_hr=72.0,
        description_ko="건강한 골대사(골밀도·기계적 자극)가 오스테오칼신을 통해 췌장 베타세포 기능을 지원",
        fma_anchors=("FMA9611", "FMA7198"),
    ),
    SignalingPathway(
        pathway_id="respiratory_o2_to_cellular_mito",
        source_system="respiratory",
        target_system="cellular_genomic",
        mediator="VO2max / Arterial O2 Delivery -> OXPHOS",
        pathway_type="metabolic",
        polarity=1,
        gain=0.86,
        time_constant_hr=2.0,
        description_ko="폐 가스교환과 심폐능력(VO2max)이 전신 세포 미토콘드리아 산화적 인산화(ATP)를 뒷받침",
        fma_anchors=("FMA7195", "FMA7088"),
    ),
)


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, float(value)))


class OrganCrosstalkGraph:
    """Computes live inter-organ signaling fluxes across all 10 human body systems."""

    def __init__(self, pathways: tuple[SignalingPathway, ...] = CANONICAL_PATHWAYS) -> None:
        self.pathways = pathways

    def evaluate(
        self,
        state: WorldState,
        *,
        cortisol_ug_dl: float = 12.0,
        raas_activity: float = 0.35,
        circadian_alignment: float = 0.90,
        anabolic_ratio: float = 1.0,
    ) -> CrosstalkSnapshot:
        """Evaluate all inter-organ signaling fluxes from the coupled physiological state."""
        exercise_kcal = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal", 250.0)
        peak_knee_bw = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_knee_jrf_bw", 2.0)
        bone_t = state.get_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", 0.2)

        hrv_ms = state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms", 65.0)
        sbp = state.get_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 116.0)
        vo2max = state.get_metric(ScaleLevel.PHYSIOLOGY, "vo2max_ml_kg_min", 44.0)
        liver_fat = state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", 4.5)
        egfr = state.get_metric(ScaleLevel.PHYSIOLOGY, "egfr_ml_min_173m2", 100.0)

        cns_fatigue = state.get_metric(ScaleLevel.NEURAL, "cns_fatigue_index", 0.20)
        auto_tone = state.get_metric(ScaleLevel.NEURAL, "autonomic_tone_balance", 0.70)
        inflammation = state.get_metric(ScaleLevel.CELLULAR, "systemic_inflammation_index", 0.22)

        ex_norm = _clamp(exercise_kcal / 550.0, 0.0, 1.0)
        load_norm = _clamp((peak_knee_bw - 1.2) / 3.5, 0.0, 1.0)
        cortisol_excess = _clamp((cortisol_ug_dl - 11.0) / 16.0, 0.0, 1.0)
        liver_fat_excess = _clamp((liver_fat - 4.0) / 14.0, 0.0, 1.0)
        vagal_norm = _clamp((hrv_ms - 25.0) / 70.0, 0.0, 1.0) * _clamp(auto_tone, 0.2, 1.0)
        symp_norm = _clamp(cns_fatigue * 0.65 + (1.0 - auto_tone) * 0.55 + (1.0 - circadian_alignment) * 0.35, 0.0, 1.0)
        vo2_norm = _clamp((vo2max - 22.0) / 40.0, 0.0, 1.0)
        bone_norm = _clamp((bone_t + 2.5) / 4.5, 0.0, 1.0) * (0.5 + 0.5 * load_norm)
        map_health = _clamp(1.0 - abs(sbp - 115.0) / 55.0, 0.1, 1.0) * _clamp(egfr / 100.0, 0.4, 1.1)

        raw_drivers: dict[str, float] = {
            "msk_to_brain_bdnf": ex_norm,
            "msk_to_hepatic_myokine_il6": ex_norm,
            "msk_to_bone_wolff_piezo1": load_norm * _clamp(anabolic_ratio, 0.4, 1.3),
            "gut_to_liver_scfa": _clamp(1.0 - liver_fat_excess * 0.65 - inflammation * 0.35, 0.1, 1.0),
            "gut_to_immune_lps": _clamp(liver_fat_excess * 0.60 + inflammation * 0.40, 0.0, 1.0),
            "hpa_cortisol_to_liver_glucose": cortisol_excess,
            "hpa_cortisol_to_immune": cortisol_excess,
            "vagus_to_heart_hrv": vagal_norm,
            "sympathetic_to_vasculature_bp": symp_norm,
            "raas_kidney_to_vasculature": _clamp(raas_activity, 0.0, 1.0),
            "cv_map_to_renal_egfr": _clamp(map_health, 0.0, 1.0),
            "liver_to_pancreas_hepatokines": liver_fat_excess,
            "immune_cytokines_to_insulin_resistance": _clamp(inflammation, 0.0, 1.0),
            "immune_to_msk_catabolism": _clamp(inflammation, 0.0, 1.0),
            "bone_to_pancreas_osteocalcin": _clamp(bone_norm, 0.0, 1.0),
            "respiratory_o2_to_cellular_mito": vo2_norm,
        }

        fluxes: list[PathwayFlux] = []
        net_drive: dict[str, float] = {}
        dominant = ""
        dominant_mag = -1.0

        for pw in self.pathways:
            driver = _clamp(raw_drivers.get(pw.pathway_id, 0.25), 0.0, 1.0)
            signed_flux = _clamp(pw.polarity * pw.gain * driver, -1.0, 1.0)
            mag = abs(signed_flux)
            fluxes.append(
                PathwayFlux(
                    pathway_id=pw.pathway_id,
                    source_system=pw.source_system,
                    target_system=pw.target_system,
                    mediator=pw.mediator,
                    pathway_type=pw.pathway_type,
                    flux=signed_flux,
                    intensity=mag,
                    description_ko=pw.description_ko,
                    fma_anchors=pw.fma_anchors,
                )
            )
            net_drive[pw.target_system] = net_drive.get(pw.target_system, 0.0) + signed_flux
            if mag > dominant_mag:
                dominant_mag = mag
                dominant = pw.pathway_id

        # Normalize net_drive to [-1.0, 1.0] for clean downstream consumption
        bounded_drive = {k: _clamp(v / 2.5, -1.0, 1.0) for k, v in net_drive.items()}
        return CrosstalkSnapshot(
            edges=tuple(fluxes),
            net_system_drive=bounded_drive,
            dominant_axis=dominant,
        )
