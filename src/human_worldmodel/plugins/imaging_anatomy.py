"""3D Medical Imaging (MRI/CT/DEXA/3D Scan) & Subject Anatomical Atlas Plugin."""

from __future__ import annotations

from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class ImagingAnatomyPlugin(BioPlugin):
    """Maintains 4D anatomical geometry priors from MRI/CT/DEXA/3D optical scans."""

    metadata = BioPluginMetadata(
        plugin_id="bio.imaging_anatomy",
        name="3D Medical Imaging & 4D Subject Anatomical Atlas",
        version="0.2.0",
        body_system_ids=("integumentary", "musculoskeletal", "digestive_hepatic"),
        scale=ScaleLevel.MUSCULOSKELETAL,
        execution_order=20,
        supported_modalities=("mri", "ct_existing", "dexa", "3d_scan", "ultrasound"),
        native_python_packages=("pydicom", "nibabel", "SimpleITK", "totalsegmentator", "monai"),
        native_cli_tools=("TotalSegmentator", "Slicer"),
        description=(
            "Ingests de-identified MRI/CT/DEXA/3D scan measurements (TotalSegmentator / 3D Slicer / MONAI) "
            "to keep body mass, skeletal muscle cross-sectional volume, bone mineral density T-score, "
            "and hepatic fat fraction synchronized across all downstream physics engines."
        ),
    )

    def __init__(self) -> None:
        super().__init__()
        self._params = {
            "height_cm": 175.0,
            "body_mass_kg": 72.0,
            "skeletal_muscle_mass_kg": 33.0,
            "body_fat_pct": 18.0,
            "bone_density_t_score": 0.2,
            "liver_fat_pdff_pct": 4.5,
            "lumbar_l4_l5_disc_height_mm": 10.5,
        }
        self._param_stds = {
            "height_cm": 1.0,
            "body_mass_kg": 4.0,
            "skeletal_muscle_mass_kg": 3.5,
            "body_fat_pct": 4.0,
            "bone_density_t_score": 0.8,
            "liver_fat_pdff_pct": 3.0,
            "lumbar_l4_l5_disc_height_mm": 1.5,
        }

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, Any]:
        updated: dict[str, float] = {}
        mapping = {
            "height_cm": (0.3, 120.0, 230.0, FidelityLevel.L1),
            "body_mass_kg": (0.4, 30.0, 200.0, FidelityLevel.L1),
            "skeletal_muscle_mass_kg": (0.6, 12.0, 75.0, FidelityLevel.L1),
            "body_fat_pct": (1.0, 3.0, 60.0, FidelityLevel.L1),
            "bone_density_t_score": (0.15, -4.5, 4.0, FidelityLevel.L2),
            "liver_fat_pdff_pct": (0.6, 0.5, 50.0, FidelityLevel.L2),
            "lumbar_l4_l5_disc_height_mm": (0.3, 3.0, 18.0, FidelityLevel.L2),
        }
        for obs in observations:
            if obs.metric in mapping:
                std, lo, hi, level = mapping[obs.metric]
                updated[obs.metric] = self._update_param(
                    obs.metric, obs.value, obs.measurement_std or std, min_val=lo, max_val=hi
                )
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(level)
            if obs.modality in ("mri", "ct_existing", "3d_scan"):
                self._evidence_modalities.add(obs.modality)
                self._upgrade_fidelity(FidelityLevel.L2)

        return {"updated_parameters": updated, "fidelity": self.fidelity.value}

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        next_state = state.clone()
        mass = self._params["body_mass_kg"]
        smm = self._params["skeletal_muscle_mass_kg"]
        muscle_capacity_index = max(0.5, min(1.8, (smm / max(mass, 30.0)) / 0.45))

        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "body_mass_kg",
            round(mass, 2),
            UncertaintyBounds(round(mass - 1.64 * self._param_stds["body_mass_kg"], 2), round(mass + 1.64 * self._param_stds["body_mass_kg"], 2)),
        )
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg", round(smm, 2))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", round(self._params["bone_density_t_score"], 2))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "lumbar_l4_l5_disc_height_mm", round(self._params["lumbar_l4_l5_disc_height_mm"], 2))
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", round(self._params["liver_fat_pdff_pct"], 2))
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="anatomical_geometry_priors",
                values={
                    "body_mass_kg": mass,
                    "muscle_capacity_index": muscle_capacity_index,
                    "lumbar_l4_l5_disc_height_mm": self._params["lumbar_l4_l5_disc_height_mm"],
                },
                units={"body_mass_kg": "kg", "muscle_capacity_index": "ratio", "lumbar_l4_l5_disc_height_mm": "mm"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.TISSUE_FEM,
                name="anatomical_tissue_geometry",
                values={
                    "bone_density_t_score": self._params["bone_density_t_score"],
                    "lumbar_l4_l5_disc_height_mm": self._params["lumbar_l4_l5_disc_height_mm"],
                },
                units={"bone_density_t_score": "T-score", "lumbar_l4_l5_disc_height_mm": "mm"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="hepatic_body_composition",
                values={
                    "body_mass_kg": mass,
                    "body_fat_pct": self._params["body_fat_pct"],
                    "liver_fat_pdff_pct": self._params["liver_fat_pdff_pct"],
                },
                units={"body_mass_kg": "kg", "body_fat_pct": "%", "liver_fat_pdff_pct": "%"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
