"""Tests for multiscale co-simulation orchestrator and cross-scale boundary routing."""

from datetime import datetime, timezone

from human_worldmodel.core.state import FidelityLevel, Intervention, ScaleLevel, WorldState
from human_worldmodel.coupling.orchestrator import MultiscaleOrchestrator
from human_worldmodel.engines.musculoskeletal import MusculoskeletalEngine
from human_worldmodel.engines.physiology import PhysiologyEngine


def test_multiscale_coupling_routes_boundaries_and_separates_scenarios() -> None:
    msk = MusculoskeletalEngine(body_mass_kg=75.0)
    msk.calibrate({"has_3d_mri_mesh": True, "has_mocap_calibration": True})
    assert msk.fidelity == FidelityLevel.L3

    phys = PhysiologyEngine(baseline_rhr_bpm=60.0, baseline_hrv_ms=60.0, baseline_fasting_glucose_mg_dl=94.0)
    phys.calibrate({"has_cgm_calibration": True})
    assert phys.fidelity == FidelityLevel.L3

    orchestrator = MultiscaleOrchestrator([msk, phys])
    initial = WorldState(
        subject_pseudonym="SUBJ-SYNTH000001",
        timestamp=datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc),
    )

    poor_plan = [
        Intervention(exercise_minutes=5, exercise_intensity=0.1, sleep_hours=5.5, carbohydrate_grams=300, stress_index=0.7)
        for _ in range(5)
    ]
    good_plan = [
        Intervention(exercise_minutes=45, exercise_intensity=0.65, resistance_load_bw=0.5, sleep_hours=8.0, carbohydrate_grams=190, protein_grams=130, stress_index=0.2)
        for _ in range(5)
    ]

    comparison = orchestrator.compare_scenarios(initial, {"poor": poor_plan, "good": good_plan})
    poor_final = comparison["poor"][-1]
    good_final = comparison["good"][-1]

    # Boundary conditions must be emitted for FEM and Physiology scales
    target_scales = {bc.target_scale for bc in good_final.boundaries_exchanged}
    assert ScaleLevel.TISSUE_FEM in target_scales
    assert ScaleLevel.PHYSIOLOGY in target_scales

    # Structured training + better sleep should yield better HRV and lower fasting glucose proxy
    assert good_final.state.get_metric(ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms") > poor_final.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "hrv_rmssd_ms"
    )
    assert good_final.state.get_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl") < poor_final.state.get_metric(
        ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl"
    )

    # Uncertainty intervals must be populated
    state_dict = good_final.state.to_dict()
    assert "physiology.fasting_glucose_mg_dl" in state_dict["uncertainty"]
    assert "musculoskeletal.peak_knee_jrf_bw" in state_dict["uncertainty"]
