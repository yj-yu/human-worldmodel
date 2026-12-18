"""3D Medical Imaging (MRI/CT/DEXA/3D Scan) & Subject Anatomical Atlas Plugin."""

from __future__ import annotations

from typing import Any

from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    WorldState,
)
from human_worldmodel.coupling.numerics import clamp, ensure_finite
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata, NormalizedObservation


class ImagingAnatomyPlugin(BioPlugin):
    """Maintains 4D anatomical geometry priors, slow tissue remodeling, and subject mesh manifest."""

    metadata = BioPluginMetadata(
        plugin_id="bio.imaging_anatomy",
        name="3D Medical Imaging & 4D Subject Anatomical Atlas",
        version="0.3.0",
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
        temporal_tier=4,
        substep_dt_seconds=None,
        fidelity_basis="calibrated_biophysical",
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
        self._mesh_manifest: dict[str, dict[str, Any]] = {}

    @property
    def mesh_manifest(self) -> dict[str, dict[str, Any]]:
        """Registered subject-specific 3D anatomical mesh descriptors (RAS+ coordinate frame)."""
        return {k: dict(v) for k, v in self._mesh_manifest.items()}

    def register_mesh(
        self,
        organ_id: str,
        mesh_path: str,
        *,
        fmt: str = "stl",
        anatomical_id: str = "",
        coordinate_frame: str = "subject_ras_v1",
        volume_ml: float | None = None,
    ) -> dict[str, Any]:
        """Register a local de-identified 3D mesh asset for an anatomical structure."""
        record: dict[str, Any] = {
            "organ_id": str(organ_id),
            "mesh_path": str(mesh_path),
            "format": str(fmt).lower().lstrip("."),
            "anatomical_id": str(anatomical_id or organ_id),
            "coordinate_frame": str(coordinate_frame),
            "fidelity": self.fidelity.value,
        }
        if volume_ml is not None:
            record["volume_ml"] = round(float(volume_ml), 2)
        self._mesh_manifest[str(organ_id)] = record
        return dict(record)

    def export_state(self) -> dict[str, Any]:
        payload = super().export_state()
        payload["mesh_manifest"] = self.mesh_manifest
        return payload

    def load_state(self, saved: dict[str, Any]) -> None:
        super().load_state(saved)
        raw_manifest = saved.get("mesh_manifest", {})
        if isinstance(raw_manifest, dict):
            self._mesh_manifest = {
                str(k): dict(v) for k, v in raw_manifest.items() if isinstance(v, dict)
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
        days = max(0.0, dt_seconds / 86400.0)

        # Read previous slow-remodeling state without mutating self._params (scenario isolation)
        prev_mass = clamp(
            ensure_finite(
                state.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_mass_kg", self._params["body_mass_kg"]),
                self._params["body_mass_kg"],
            ),
            30.0,
            220.0,
        )
        prev_smm = clamp(
            ensure_finite(
                state.get_metric(
                    ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg", self._params["skeletal_muscle_mass_kg"]
                ),
                self._params["skeletal_muscle_mass_kg"],
            ),
            12.0,
            80.0,
        )
        prev_fat_pct = clamp(
            ensure_finite(
                state.get_metric(ScaleLevel.MUSCULOSKELETAL, "body_fat_pct", self._params["body_fat_pct"]),
                self._params["body_fat_pct"],
            ),
            3.0,
            60.0,
        )
        prev_bmd = clamp(
            ensure_finite(
                state.get_metric(
                    ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", self._params["bone_density_t_score"]
                ),
                self._params["bone_density_t_score"],
            ),
            -4.5,
            4.0,
        )
        prev_pdff = clamp(
            ensure_finite(
                state.get_metric(ScaleLevel.PHYSIOLOGY, "liver_fat_pdff_pct", self._params["liver_fat_pdff_pct"]),
                self._params["liver_fat_pdff_pct"],
            ),
            1.0,
            45.0,
        )
        disc_height_mm = self._params["lumbar_l4_l5_disc_height_mm"]

        mps_mod = 1.0
        for bc in incoming_boundaries:
            if bc.name == "structural_remodeling_feedback":
                prev_bmd = ensure_finite(bc.values.get("bone_density_t_score", prev_bmd), prev_bmd)
            elif bc.name == "cellular_anabolic_modifiers":
                mps_mod = ensure_finite(bc.values.get("mps_rate_modifier", mps_mod), mps_mod)
        prev_bmd = clamp(prev_bmd, -4.5, 4.0)
        mps_mod = clamp(mps_mod, 0.7, 1.3)

        # Slow energy balance & tissue remodeling (Tier 4 time scale)
        ex_min = clamp(intervention.exercise_minutes, 0.0, 1440.0)
        ex_int = clamp(intervention.exercise_intensity, 0.0, 2.0)
        res_bw = clamp(intervention.resistance_load_bw, 0.0, 10.0)
        carbs = clamp(intervention.carbohydrate_grams, 0.0, 2000.0)
        protein = clamp(intervention.protein_grams, 0.0, 500.0)

        met_est = 1.5 + 9.5 * ex_int + 2.5 * res_bw
        exercise_kcal_est = met_est * prev_mass * (ex_min / 60.0)
        tdee_kcal = 22.0 * prev_mass * 1.35 + exercise_kcal_est
        intake_kcal = 4.0 * carbs + 4.0 * protein + 650.0
        delta_kcal = intake_kcal - tdee_kcal

        anabolic_drive = (
            0.65 * min(1.0, res_bw / 0.8)
            + 0.35 * min(1.0, ex_min / 60.0)
        ) * min(1.3, protein / max(60.0, 1.4 * prev_mass)) * clamp(mps_mod, 0.7, 1.3)
        delta_smm = clamp((anabolic_drive - 0.32) * 0.012 * days, -0.02 * days, 0.025 * days)
        smm = clamp(prev_smm + delta_smm, 12.0, 80.0)

        prev_fat_kg = prev_mass * (prev_fat_pct / 100.0)
        delta_fat_kg = clamp((delta_kcal / 7700.0) * days - 0.25 * max(0.0, delta_smm), -0.15 * days, 0.15 * days)
        fat_kg = clamp(prev_fat_kg + delta_fat_kg, 2.0, 100.0)

        mass = clamp(prev_mass + delta_smm + delta_fat_kg, 30.0, 220.0)
        fat_pct = clamp((fat_kg / max(mass, 30.0)) * 100.0, 3.0, 60.0)

        pdff_delta = (
            max(0.0, carbs - 220.0) * 0.0008
            - min(0.08, ex_min * ex_int * 0.0018)
            + (delta_kcal / 7700.0) * 0.6
        ) * days
        liver_pdff = clamp(prev_pdff + pdff_delta, 1.0, 45.0)

        muscle_capacity_index = clamp((smm / max(mass, 30.0)) / 0.45, 0.5, 1.8)

        next_state.set_metric(
            ScaleLevel.MUSCULOSKELETAL,
            "body_mass_kg",
            round(mass, 2),
            self.make_uncertainty_bounds(
                mass,
                epistemic_std=self._param_stds["body_mass_kg"] * 0.65,
                aleatoric_std=0.6,
                min_val=30.0,
                max_val=220.0,
                decimals=2,
            ),
        )
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "skeletal_muscle_mass_kg", round(smm, 2))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "body_fat_pct", round(fat_pct, 2))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score", round(prev_bmd, 3))
        next_state.set_metric(ScaleLevel.MUSCULOSKELETAL, "lumbar_l4_l5_disc_height_mm", round(disc_height_mm, 2))
        next_state.set_metric(
            ScaleLevel.PHYSIOLOGY,
            "liver_fat_pdff_pct",
            round(liver_pdff, 2),
            self.make_uncertainty_bounds(
                liver_pdff,
                epistemic_std=self._param_stds["liver_fat_pdff_pct"] * 0.5,
                aleatoric_std=0.5,
                min_val=0.5,
                max_val=50.0,
                decimals=2,
            ),
        )
        next_state.provenance.append(f"{self.name}({self.fidelity.value})")

        self._set_step_telemetry(
            {
                "coordinate_frame": "subject_ras_v1",
                "mesh_manifest": self.mesh_manifest,
                "energy_balance_kcal": round(delta_kcal, 1),
                "fidelity_basis": self.effective_fidelity_basis(),
            }
        )

        boundaries = (
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.MUSCULOSKELETAL,
                name="anatomical_geometry_priors",
                values={
                    "body_mass_kg": mass,
                    "muscle_capacity_index": muscle_capacity_index,
                    "lumbar_l4_l5_disc_height_mm": disc_height_mm,
                },
                units={"body_mass_kg": "kg", "muscle_capacity_index": "ratio", "lumbar_l4_l5_disc_height_mm": "mm"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.TISSUE_FEM,
                name="anatomical_tissue_geometry",
                values={
                    "bone_density_t_score": prev_bmd,
                    "lumbar_l4_l5_disc_height_mm": disc_height_mm,
                },
                units={"bone_density_t_score": "T-score", "lumbar_l4_l5_disc_height_mm": "mm"},
            ),
            BoundaryCondition(
                source_engine=self.name,
                target_scale=ScaleLevel.PHYSIOLOGY,
                name="hepatic_body_composition",
                values={
                    "body_mass_kg": mass,
                    "body_fat_pct": fat_pct,
                    "liver_fat_pdff_pct": liver_pdff,
                },
                units={"body_mass_kg": "kg", "body_fat_pct": "%", "liver_fat_pdff_pct": "%"},
            ),
        )
        return EngineStepResult(state=next_state, emitted_boundaries=boundaries)
