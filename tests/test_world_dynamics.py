"""Numerical verification of the local studio. This is not clinical validation."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import sys

import pytest

from human_worldmodel.biology.pkpd import PharmacokineticsEngine
from human_worldmodel.simulation.physiology_ode import (
    DallaManGlucoseInsulinODE,
    ExerciseBout,
    GlucoseInsulinParameters,
    MealEvent,
)

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node is required for browser model tests")
ASSETS = Path(__file__).resolve().parents[1] / "src/human_worldmodel/studio3d/assets"


def node_json(code: str) -> dict:
    proc = subprocess.run(
        ["node", "-e", "require('./hwm_dynamics.js');const D=HWMStudio.Dynamics;" + code],
        check=True,
        cwd=ASSETS,
        capture_output=True,
        text=True,
        timeout=15,
    )
    return json.loads(proc.stdout)


@pytest.mark.parametrize("exercise", [False, True])
def test_reference_trace_matches_rk45(exercise: bool) -> None:
    meals = [MealEvent(480, 55, 0.60), MealEvent(750, 75, 0.68), MealEvent(1140, 70, 0.65)]
    bouts = [ExerciseBout(510, 25, 0.5), ExerciseBout(1100, 45, 0.65)] if exercise else []
    params = GlucoseInsulinParameters(basal_glucose_mg_dl=87.8, body_mass_kg=75.2)
    baseline = DallaManGlucoseInsulinODE().simulate_day(
        params=params, meals=meals, exercise=bouts, sample_interval_min=1.0
    )
    args = [
        {"glucose": params.basal_glucose_mg_dl, "mass": params.body_mass_kg},
        [{"kind": "meal", "at": m.time_min, "amount": m.carbs_g, "gi": m.glycemic_index} for m in meals],
        [{"at": b.start_min, "duration": b.duration_min, "intensity": b.intensity} for b in bouts],
        1440,
    ]
    result = node_json(
        f"const t=D.referenceTrace(...{json.dumps(args)});"
        "console.log(JSON.stringify({g:[...t.glucose],i:[...t.insulin]}))"
    )
    for series, expected in [("g", baseline.glucose_mg_dl), ("i", baseline.insulin_uu_ml)]:
        errors = [abs(x - y) for x, y in zip(result[series], expected, strict=True)]
        assert sum(errors) / len(errors) < 0.01
        assert max(errors) < (0.1 if exercise else 0.05)


def test_caffeine_matches_reference_clearance() -> None:
    reference = PharmacokineticsEngine().simulate_dose(
        "caffeine", dose_mg=85, dose_hour=1.0, body_mass_kg=63
    )
    result = node_json(
        "console.log(JSON.stringify({points:Array.from({length:25},(_,i)=>D.caffeine(60*i,85,63))}))"
    )
    assert result["points"] == pytest.approx([p.plasma_conc_mg_l for p in reference.trajectory], abs=0.00001)


def test_scenarios() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_dynamics.cjs"))], check=True, timeout=30)


def test_world_session() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_session.cjs"))], check=True, timeout=30)


def test_state_dependent_actions() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_response.cjs"))], check=True, timeout=30)


def test_paired_rollout() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_rollout.cjs"))], check=True, timeout=30)


def test_reference_scope() -> None:
    from human_worldmodel.biology.evidence import MEDICAL_EVIDENCE_REGISTRY as registry

    engine = PharmacokineticsEngine()
    assert engine.simulate_dose("caffeine").citation_ref_id == "grzegorzewski_2021_caffeine"
    assert engine.simulate_dose("atorvastatin").citation_ref_id == "cpic_2022_statins"
    assert engine.simulate_dose("vitamin_d3").citation_ref_id is None
    assert registry["asme_vv40_2018"].identifier == "ASME V&V 40-2018"
    assert registry["guyton_cardiorenal_2024"].authors == "Kim GH"
    assert registry["ndumele_2023_ckm"].identifier == "doi:10.1161/CIR.0000000000001184"


def test_population_bands_are_aggregates() -> None:
    result = node_json(
        "require('./hwm_population.js');"
        "const bands=Array.from({length:63},(_,i)=>HWMStudio.population(18+i));"
        "console.log(JSON.stringify({bands}))"
    )
    bands = {row["age"]: row for row in result["bands"]}
    assert list(bands) == [18, 30, 40, 50, 60, 70]
    assert bands[30]["glucose"] == {"n": 457, "quartiles": [92, 97, 102]}
    assert bands[30]["sbp"] == {"n": 868, "quartiles": [106, 113.3, 122.3]}
    for row in bands.values():
        assert set(row) == {"age", "glucose", "hr", "mass", "sbp"}
        for metric in ("glucose", "hr", "mass", "sbp"):
            assert set(row[metric]) == {"n", "quartiles"}
            values = row[metric]["quartiles"]
            assert len(values) == 3 and sorted(values) == values
            assert row[metric]["n"] >= 50

def test_reference_body_integrity_and_software_projection() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_body.cjs"))], check=True, timeout=45)


def test_registered_mesh_ray_hits_match_brute_projection_and_depth_pick() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_body_ray.cjs"))], check=True, timeout=60)


def test_paired_playback_matches_raster_picks_and_recovers_from_late_workers() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_body_playback.cjs"))], check=True, timeout=60)


def test_shared_day_motion_counterfactual_matches_its_two_independent_renderers() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_compare.cjs"))], check=True, timeout=90)


def test_walking_preview_trims_blank_margins_and_retains_pick_ids() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_day_pose.cjs"))], check=True, timeout=90)


def test_motion_playback_matches_moving_vertices_palette_and_picking() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_playback.cjs"))], check=True, timeout=90)


def test_muscle_tracking_stays_on_the_selected_side_and_the_day_clock() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_muscle_follow.cjs"))], check=True, timeout=90)


def test_sole_projection_and_force_stay_in_the_same_stance_on_both_feet() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_sole_path.cjs"))], check=True, timeout=90)


def test_live_stride_joint_lengths_sole_contact_and_stops() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_stride_transition.cjs"))], check=True, timeout=90)


def test_second_clock_matches_day_boundaries_and_numerical_integrals() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_cardio_clock.cjs"))], check=True, timeout=60)


def test_breath_modulated_beat_clock_and_matched_interval_boundaries() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_beat_clock.cjs"))], check=True, timeout=45)


def test_native_heart_volume_fit_and_orientation() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_heart.cjs"))], check=True, timeout=45)


def test_whole_body_pulse_conserves_flow_and_matches_arterial_stations() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_pulse.cjs"))], check=True, timeout=45)


def test_whole_body_perfusion_balances_regional_cuts_and_exercise_loads() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_perfusion.cjs"))], check=True, timeout=45)
    root = Path(__file__).resolve().parents[1]
    subprocess.run([sys.executable, str(root / "tools/evidence/leg_flow.py"), "--check"], check=True)


def test_whole_body_achilles_reference_and_moving_surfaces() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_achilles.cjs"))], check=True, timeout=60)


def test_achilles_force_transfer_uses_whole_people_and_earlier_peaks() -> None:
    import numpy as np

    from tools.evidence import achilles as a

    # The person with one missing follow-up limb must not enter training
    # or validation, even though their baseline and other limb are present.
    time = np.linspace(-0.1, 1, 100)
    peaks = np.array([200, 300, 400, 500, 9000])
    curves = time * peaks[:, None]
    force = np.stack((curves - 21, curves + 21))
    measurements = np.stack((force, force))
    measurements[1, 0, -1, 40] = np.nan
    trial = a.evaluate(measurements)
    assert trial["people"] == 4 and trial["excluded"] == 1
    residuals = []
    for i in range(4):
        expected = time * np.delete(peaks[:4], i).mean()
        residuals.append(np.abs(expected - curves[i]).mean())
    mae = np.mean(residuals)
    assert trial["methods"]["baseline"]["curve_N"] == pytest.approx(mae)
    assert trial["methods"]["half"]["curve_N"] == pytest.approx(mae / 2)
    assert trial["methods"]["full"]["curve_N"] == pytest.approx(0)
    assert trial["accepted"]
    assert trial["methods"]["half"]["improved"] == 4
    train = measurements[:, :, 1:4].mean(axis=1)
    estimate = a.predict(train, curves[0])
    assert estimate[0, 0] < 0 and estimate[1, 0] < 0
    train[1] *= 100
    np.testing.assert_array_equal(a.predict(train, curves[0])[:4], estimate[:4])
    complete = measurements[:, :, :4]
    tables = [complete] * 5
    report = json.loads(a.reference(tables, True).split(" = ")[-1].strip(";\n"))
    assert report["prior"] == {"min": 200, "max": 500, "mean": 350}
    assert report["length"]["mean"][0] == 0
    assert report["force"]["q1"][0] == pytest.approx(-42.5)
    assert '"prior":null' in a.reference(tables, False)
    with pytest.raises(ValueError, match="Insufficient"):
        a.evaluate(complete[:, :, :2])


def test_whole_body_response_balances_across_event_subsets_and_tissues() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_body_response.cjs"))], check=True, timeout=60)


def test_oral_lumen_projection_preserves_the_mixed_sample_and_its_history() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_oral_lumen.cjs"))], check=True, timeout=60)


def test_plasma_counts_motion_and_external_scores_agree() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_plasma.cjs"))], check=True, timeout=30)


def test_glut3_structure_alignment_glucose_contacts_and_atom_picking() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_glut3.cjs"))], check=True, timeout=30)


def test_glucan_coordinates_density_and_atom_picking_agree() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_glucan.cjs"))], check=True, timeout=30)


def test_liver_spatial_view_flow_and_body_clock_agree() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_liver.cjs"))], check=True, timeout=60)


def test_whole_body_tubule_scales_renal_surfaces_and_transporter_coordinates() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_tubule_mesh.cjs"))], check=True, timeout=60)


def test_whole_body_tubule_integrates_the_threshold_and_closes_each_specimen() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_tubule.cjs"))], check=True, timeout=60)


def test_whole_body_void_replay_preserves_each_cohort_and_both_clocks() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_void_clock.cjs"))], check=True, timeout=60)


def test_motion_tract_preserves_partial_voids_across_two_clocks_and_mesh_limits() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_tract.cjs"))], check=True, timeout=60)


def test_whole_body_void_mesh_has_a_closed_cut_and_keeps_the_ducts_outside() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_void_mesh.cjs"))], check=True, timeout=60)


def test_whole_body_views_keep_observations_separate_from_actions() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_body_views.cjs"))], check=True, timeout=30)


def test_world_startup_binds_only_requested_geometry_and_keeps_face_order() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_startup.cjs"))], check=True, timeout=45)


def test_whole_body_digestive_geometry_and_mass() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_digestive.cjs"))], check=True, timeout=60)


def test_whole_body_breath_geometry_and_cardiac_clock() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_chest.cjs"))], check=True, timeout=45)


def test_whole_body_gas_exchange_and_dry_volume_per_breath() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_gas.cjs"))], check=True, timeout=45)


def test_whole_body_gas_erythrocyte_and_alveolar_dimensions() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_gas_mesh.cjs"))], check=True, timeout=45)


def test_whole_body_urinary_storage_and_deformation() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_tract.cjs"))], check=True, timeout=45)


def test_reference_gait_geometry_and_contact() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_gait.cjs"))], check=True, timeout=60)


def test_meal_duration_intervention_keeps_nutrients_clocks_and_withdrawals_matched() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_meal_tempo.cjs"))], check=True, timeout=120)


def test_every_bite_partitions_the_same_paired_meal_and_renal_balance() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_bite_trace.cjs"))], check=True, timeout=120)


def test_bite_conserves_each_portion_and_replays_on_the_moving_atlas() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_bite.cjs"))], check=True, timeout=120)


def test_motion_scale_bars_match_the_projected_distance_on_both_cameras() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_plate.cjs"))], check=True, timeout=120)


def test_meal_replay_preserves_the_sensor_clock_and_original_bite_numbers() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_meal_gesture.cjs"))], check=True, timeout=120)


def test_bite_passage_preserves_mass_and_fits_the_closed_stomach_mesh() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_bite_passage.cjs"))], check=True, timeout=120)


def test_immersive_bite_clocks_preserve_each_regional_nutrient_and_hold_the_day() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_bolus.cjs"))], check=True, timeout=30)


def test_seated_swallow_conserves_the_closed_volume_on_every_clock() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_swallow.cjs"))], check=True, timeout=90)


def test_sip_uses_the_seated_body_and_preserves_the_timeline_and_surface_contacts() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_motion_sip.cjs"))], check=True, timeout=120)


def test_reference_reach_geometry_and_contact() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_reach.cjs"))], check=True, timeout=60)


def test_indoor_cycle_motion_contacts_and_known_settings() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_pedal.cjs"))], check=True, timeout=60)


def test_bilateral_ureter_delivery_preserves_water_and_glucose_across_voids() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_clock.cjs"))], check=True, timeout=60)


def test_ureter_routes_clock_edits_and_collection_exports() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_inputs.cjs"))], check=True, timeout=45)


def test_meal_label_follows_fractional_arrivals_and_bounds_known_inventory() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_trace.cjs"))], check=True, timeout=60)


def test_grouped_entry_intervals_preserve_shared_mass_and_clip_last_bin() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_resolution.cjs"))], check=True, timeout=30)


def test_joint_arrival_weights_match_individually_marked_minutes() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_sources.cjs"))], check=True, timeout=90)


def test_conditional_meal_journey_matches_forward_cutoffs_at_each_boundary() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_journey.cjs"))], check=True, timeout=60)


def test_body_comparison_preserves_dose_windows_and_reintegrates_the_day() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_branch.cjs"))], check=True, timeout=90)


def test_paired_meals_preserve_each_bite_on_the_same_wall_clock() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_dining.cjs"))], check=True, timeout=120)


def test_meal_changes_reintegrate_every_combination_and_average_their_orders() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_effects.cjs"))], check=True, timeout=100)


def test_body_tour_follows_the_selected_bite_and_preserves_the_fixed_sample() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_tour.cjs"))], check=True, timeout=90)


def test_meal_residence_extremes_match_every_small_ordered_pairing() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_dwell.cjs"))], check=True, timeout=60)


def test_paired_bladder_sections_match_a_full_day_with_one_extra_void() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_twin.cjs"))], check=True, timeout=60)


def test_ureter_centrelines_adapt_to_bladder_growth_at_their_wall_crossings() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_jet_path.cjs"))], check=True, timeout=60)


def test_urinary_closed_volumes_distal_attachments_and_collection() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_urinary.cjs"))], check=True, timeout=45)


def test_sensor_store_session_branches_and_hidden_outcomes() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_sensor.cjs"))], check=True, timeout=15)


def test_directed_airflow_changes_future_cost_and_preserves_the_prefix() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_wind.cjs"))], check=True, timeout=30)


def test_running_observations_forces_and_skin() -> None:
    subprocess.run(["node", str(Path(__file__).with_name("world_running.cjs"))], check=True, timeout=60)
