"""Zero-CDN standalone HTML bundler and importlib.resources asset loader for 3D Studio."""

from __future__ import annotations

import base64
from functools import cache
import html
import importlib.resources
from importlib.resources.abc import Traversable
import json
import os
from pathlib import Path
import re
from typing import Any

from human_worldmodel.studio3d.payload import dumps_strict_json

ASSET_PACKAGE = "human_worldmodel.studio3d"
ASSET_SUBDIR = "assets"
STUDIO_HTML_ASSET = "studio.html"
STUDIO_CSS_ASSET = "studio.css"
STUDIO_JS_ASSETS: tuple[str, ...] = (
    "hwm_math.js",
    "hwm_gl_pbr.js",
    "hwm_mesh_loaders.js",
    "hwm_anatomy_geom.js",
    "hwm_scenes_5scale.js",
    "hwm_atlas_data.js",
    "hwm_atlas_details.js",
    "hwm_atlas_artwork.js",
    "hwm_studio_locale.js",
    "hwm_skin_model.js",
    "hwm_atlas_renderer.js",
    "hwm_world_data.js",
    "hwm_lv_data.js",
    "hwm_lv.js",
    "hwm_body.js",
    "hwm_gait_timing.js",
    "hwm_gait_data.js",
    "hwm_walkway.js",
    "hwm_walkway_motion.js",
    "hwm_water_data.js",
    "hwm_flux_data.js",
    "hwm_transit_data.js",
    "hwm_transit.js",
    "hwm_update_data.js",
    "hwm_glucose_update.js",
    "hwm_glucose_transfer.js",
    "hwm_transfer_data.js",
    "hwm_update_replay.js",
    "hwm_urinary_data.js",
    "hwm_gait_rig.js",
    "hwm_reach_weights.js",
    "hwm_reach.js",
    "hwm_reach_props.js",
    "hwm_motion_jaw.js",
    "hwm_reach_bind.js",
    "hwm_reach_rig.js",
    "hwm_pedal_data.js",
    "hwm_pedal_model.js",
    "hwm_pedal_transfer_data.js",
    "hwm_pedal_transfer.js",
    "hwm_pedal_rig.js",
    "hwm_pedal_props.js",
    "hwm_lv_render.js",
    "hwm_anatomy_book.js",
    "hwm_explorer_controls.js",
    "hwm_explorer.js",
    "hwm_food_data.js",
    "hwm_foods.js",
    "hwm_dynamics.js",
    "hwm_run_data.js",
    "hwm_run_model.js",
    "hwm_run_rig.js",
    "hwm_meal_model.js",
    "hwm_pathway.js",
    "hwm_specimen.js",
    "hwm_tubule.js",
    "hwm_oral_label.js",
    "hwm_sglt2_data.js",
    "hwm_glomerulus_data.js",
    "hwm_food_filter_data.js",
    "hwm_food_filter.js",
    "hwm_meal_memory_data.js",
    "hwm_meal_memory.js",
    "hwm_meal_world.js",
    "hwm_transit_compare.js",
    "hwm_transfer_pair.js",
    "hwm_collection.js",
    "hwm_collection_compare.js",
    "hwm_sensor_weights.js",
    "hwm_meal_sensor.js",
    "hwm_sensor_records.js",
    "hwm_rollout_data.js",
    "hwm_rollout.js",
    "hwm_replay.js",
    "hwm_proposals.js",
    "hwm_plan_ledger.js",
    "hwm_rollout_world.js",
    "hwm_calibration_data.js",
    "hwm_calibration.js",
    "hwm_calibration_session.js",
    "hwm_calibration_evidence.js",
    "hwm_calibration_feedback.js",
    "hwm_sensor_gru.js",
    "hwm_stream_data.js",
    "hwm_revision_data.js",
    "hwm_stream.js",
    "hwm_stream_record.js",
    "hwm_revision.js",
    "hwm_delay_data.js",
    "hwm_delay.js",
    "hwm_history_data.js",
    "hwm_history.js",
    "hwm_meal_fork.js",
    "hwm_session.js",
    "hwm_composition_data.js",
    "hwm_composition.js",
    "hwm_composition_world.js",
    "hwm_issued_forecast.js",
    "hwm_dose_data.js",
    "hwm_dose_world.js",
    "hwm_condition_data.js",
    "hwm_condition.js",
    "hwm_pulse_width_data.js",
    "hwm_pulse_width.js",
    "hwm_condition_world.js",
    "hwm_humet_data.js",
    "hwm_humet_fit.js",
    "hwm_humet.js",
    "hwm_humet_prompt.js",
    "hwm_run_trial.js",
    "hwm_pedal_trial.js",
    "hwm_urinary.js",
    "hwm_jet_clock.js",
    "hwm_jet_allocation.js",
    "hwm_jet_trace.js",
    "hwm_jet_branch.js",
    "hwm_jet_sources.js",
    "hwm_jet_dwell.js",
    "hwm_urinary_render.js",
    "hwm_jet_trigone.js",
    "hwm_jet_path.js",
    "hwm_jet_mesh.js",
    "hwm_jet_render.js",
    "hwm_scenario.js",
    "hwm_population.js",
    "hwm_studies.js",
    "hwm_cadence_data.js",
    "hwm_level_checks.js",
    "hwm_walk_response.js",
    "hwm_breath_data.js",
    "hwm_postmeal_data.js",
    "hwm_walk_transfer.js",
    "hwm_lung_model.js",
    "hwm_thorax.js",
    "hwm_lung_surface.js",
    "hwm_lung_render.js",
    "hwm_prompt.js",
    "hwm_language.js",
    "hwm_world_view.js",
    "hwm_world_outlook.js",
    "hwm_lab_art.js",
    "hwm_world_labs.js",
    "hwm_sections.js",
    "hwm_surface_map.js",
    "hwm_trial_map.js",
    "hwm_arch_mesh.js",
    "hwm_arch_data.js",
    "hwm_arch.js",
    "hwm_arch_lab.js",
    "hwm_lv_exercise.js",
    "hwm_lv_trials.js",
    "hwm_lv_lab.js",
    "hwm_lung_lab.js",
    "hwm_drink_data.js",
    "hwm_gastric_data.js",
    "hwm_gastric.js",
    "hwm_gastric_fill.js",
    "hwm_gastric_render.js",
    "hwm_gastric_panels.js",
    "hwm_gastric_lab.js",
    "hwm_sleep_data.js",
    "hwm_sleep_glucose_data.js",
    "hwm_sleep_glucose.js",
    "hwm_sleep_head.js",
    "hwm_sleep_lab.js",
    "hwm_gait_scene.js",
    "hwm_gait_lab.js",
    "hwm_run_lab.js",
    "hwm_pedal_lab.js",
    "hwm_water_scene.js",
    "hwm_water_studies.js",
    "hwm_water_lab.js",
    "hwm_renal_surfaces.js",
    "hwm_renal_renderer.js",
    "hwm_tissue_orbit.js",
    "hwm_villus_geometry.js",
    "hwm_villus_material.js",
    "hwm_pathway_mesh.js",
    "hwm_body_tract.js",
    "hwm_digestive_data.js",
    "hwm_body_digestive.js",
    "hwm_exposure_data.js",
    "hwm_exposure_cases.js",
    "hwm_exposure_pet_data.js",
    "hwm_exposure_pet.js",
    "hwm_exposure_pose.js",
    "hwm_exposure_flow.js",
    "hwm_exposure_circulation_data.js",
    "hwm_exposure_circulation.js",
    "hwm_exposure_course_data.js",
    "hwm_exposure_course.js",
    "hwm_exposure_validation_data.js",
    "hwm_exposure_validation.js",
    "hwm_exposure.js",
    "hwm_exposure_bank.js",
    "hwm_exposure_routes_data.js",
    "hwm_exposure_paired_data.js",
    "hwm_exposure_offsets_data.js",
    "hwm_exposure_response_data.js",
    "hwm_exposure_routes.js",
    "hwm_bile_data.js",
    "hwm_bile.js",
    "hwm_bile_update.js",
    "hwm_bile_mesh.js",
    "hwm_bile_raster.js",
    "hwm_bile_material.js",
    "hwm_cardiac_data.js",
    "hwm_cardiac_motion.js",
    "hwm_body_heart.js",
    "hwm_pulse_data.js",
    "hwm_pulse_wave.js",
    "hwm_renal_inlet.js",
    "hwm_renal_mri_data.js",
    "hwm_renal_mri.js",
    "hwm_perfusion_data.js",
    "hwm_perfusion.js",
    "hwm_meal_flow_data.js",
    "hwm_meal_flow.js",
    "hwm_meal_heart_data.js",
    "hwm_meal_heart.js",
    "hwm_tilt_data.js",
    "hwm_tilt.js",
    "hwm_pulse_mesh.js",
    "hwm_achilles_data.js",
    "hwm_achilles.js",
    "hwm_achilles_speeds.js",
    "hwm_stance_pair.js",
    "hwm_achilles_mesh.js",
    "hwm_muscle_oxygen_data.js",
    "hwm_muscle_oxygen.js",
    "hwm_muscle_oxygen_mesh.js",
    "hwm_thermal_network.js",
    "hwm_regional_heat_data.js",
    "hwm_regional_heat.js",
    "hwm_thermal_mesh.js",
    "hwm_sweat_budget.js",
    "hwm_heat_pair.js",
    "hwm_body_response.js",
    "hwm_scapula_data.js",
    "hwm_eccrine.js",
    "hwm_hand_data.js",
    "hwm_hand_signals.js",
    "hwm_hand_mesh.js",
    "hwm_hand_body.js",
    "hwm_pathway_scene.js",
    "hwm_pathway_panels.js",
    "hwm_transfer_stage.js",
    "hwm_transfer_lab.js",
    "hwm_update_lab.js",
    "hwm_transit_lab.js",
    "hwm_collection_charts.js",
    "hwm_collection_lab.js",
    "hwm_renal_stage.js",
    "hwm_specimen_lab.js",
    "hwm_urine_signal_data.js",
    "hwm_urine_signal.js",
    "hwm_urine_signal_day.js",
    "hwm_sparse_collection_data.js",
    "hwm_sparse_collection.js",
    "hwm_sparse_lab.js",
    "hwm_load_forecast_data.js",
    "hwm_load_forecast.js",
    "hwm_load_forecast_graph.js",
    "hwm_load_forecast_lab.js",
    "hwm_urine_signal_lab.js",
    "hwm_pathway_lab.js",
    "hwm_villus_stage.js",
    "hwm_absorption.js",
    "hwm_absorption_lab.js",
    "hwm_liquid_data.js",
    "hwm_liquid.js",
    "hwm_liquid_stage.js",
    "hwm_liquid_panels.js",
    "hwm_liquid_lab.js",
    "hwm_meal_stage.js",
    "hwm_meal_chart.js",
    "hwm_meal_editor.js",
    "hwm_meal_training.js",
    "hwm_meal_fork_chart.js",
    "hwm_meal_fork_lab.js",
    "hwm_meal_lab.js",
    "hwm_sensor_chart.js",
    "hwm_sensor_lab.js",
    "hwm_rollout_chart.js",
    "hwm_plan_view.js",
    "hwm_replay_view.js",
    "hwm_cue.js",
    "hwm_rollout_audit.js",
    "hwm_composition_chart.js",
    "hwm_composition_lab.js",
    "hwm_stream_chart.js",
    "hwm_revision_view.js",
    "hwm_stream_lab.js",
    "hwm_dose_chart.js",
    "hwm_condition_chart.js",
    "hwm_pulse_width_view.js",
    "hwm_condition_view.js",
    "hwm_condition_lab.js",
    "hwm_dose_lab.js",
    "hwm_humet_chart.js",
    "hwm_humet_methods.js",
    "hwm_humet_external.js",
    "hwm_observer_data.js",
    "hwm_observer.js",
    "hwm_observer_scene.js",
    "hwm_observer_view.js",
    "hwm_observer_lab.js",
    "hwm_islet_data.js",
    "hwm_islet.js",
    "hwm_islet_render.js",
    "hwm_islet_profile.js",
    "hwm_islet_native_meta.js",
    "hwm_islet_native.js",
    "hwm_islet_sections.js",
    "hwm_islet_crop.js",
    "hwm_islet_sections_render.js",
    "hwm_islet_trace.js",
    "hwm_islet_trace_render.js",
    "hwm_islet_trace_view.js",
    "hwm_islet_graph_data.js",
    "hwm_islet_graph.js",
    "hwm_islet_graph_render.js",
    "hwm_islet_graph_paint.js",
    "hwm_islet_network.js",
    "hwm_islet_resolution.js",
    "hwm_islet_sections_lab.js",
    "hwm_islet_stage.js",
    "hwm_pancreas.js",
    "hwm_pancreas_gl.js",
    "hwm_pancreas_cpu.js",
    "hwm_pancreas_slice.js",
    "hwm_pancreas_cut.js",
    "hwm_pancreas_view.js",
    "hwm_pancreas_lab.js",
    "hwm_challenge_data.js",
    "hwm_challenge.js",
    "hwm_challenge_prompt.js",
    "hwm_challenge_chart.js",
    "hwm_blood_data.js",
    "hwm_blood.js",
    "hwm_blood_train.js",
    "hwm_blood_portable.js",
    "hwm_blood_prompt.js",
    "hwm_blood_transfer_data.js",
    "hwm_blood_transfer.js",
    "hwm_blood_transfer_view.js",
    "hwm_blood_curve_data.js",
    "hwm_blood_curve.js",
    "hwm_blood_bands_data.js",
    "hwm_blood_bands.js",
    "hwm_blood_bands_view.js",
    "hwm_blood_curve_view.js",
    "hwm_blood_curve_chart.js",
    "hwm_blood_curve_lab.js",
    "hwm_blood_view.js",
    "hwm_blood_lab.js",
    "hwm_challenge_view.js",
    "hwm_challenge_lab.js",
    "hwm_prior_data.js",
    "hwm_prior.js",
    "hwm_prior_input.js",
    "hwm_prior_anatomy.js",
    "hwm_prior_stage.js",
    "hwm_prior_view.js",
    "hwm_prior_chart.js",
    "hwm_prior_lab.js",
    "hwm_wrist_model.js",
    "hwm_wrist_world.js",
    "hwm_wrist_mesh.js",
    "hwm_wrist_slice.js",
    "hwm_wrist_stage.js",
    "hwm_wrist_explorer.js",
    "hwm_wrist_data.js",
    "hwm_meal_clock_data.js",
    "hwm_meal_clock.js",
    "hwm_wrist_session.js",
    "hwm_wrist_view.js",
    "hwm_meal_clock_view.js",
    "hwm_meal_clock_study.js",
    "hwm_wrist_plot.js",
    "hwm_wrist_evidence.js",
    "hwm_wrist_forecast.js",
    "hwm_humet_view.js",
    "hwm_humet_lab.js",
    "hwm_rollout_lab.js",
    "hwm_world_stride.js",
    "hwm_stride_transition.js",
    "hwm_world_reach.js",
    "hwm_action_track.js",
    "hwm_action_inset.js",
    "hwm_world_sequence.js",
    "hwm_intake_data.js",
    "hwm_intake_model.js",
    "hwm_portion_data.js",
    "hwm_portion.js",
    "hwm_portion_view.js",
    "hwm_intake_session.js",
    "hwm_intake_plot.js",
    "hwm_intake_study.js",
    "hwm_passage_data.js",
    "hwm_passage.js",
    "hwm_passage_plot.js",
    "hwm_meal_sample.js",
    "hwm_passage_training.js",
    "hwm_repeat_training.js",
    "hwm_repeat_view.js",
    "hwm_passage_training_view.js",
    "hwm_passage_gaps.js",
    "hwm_passage_view.js",
    "hwm_intake_view.js",
    "hwm_intake_stage.js",
    "hwm_intake_lab.js",
    "hwm_arrival_data.js",
    "hwm_sensor_step.js",
    "hwm_timeline.js",
    "hwm_personal_readout.js",
    "hwm_personal_data.js",
    "hwm_local_journal.js",
    "hwm_personal_view.js",
    "hwm_personal_lab.js",
    "hwm_timeline_language.js",
    "hwm_timeline_session.js",
    "hwm_timeline_plot.js",
    "hwm_timeline_evidence.js",
    "hwm_dynamics_example.js",
    "hwm_feedback.js",
    "hwm_feedback_plot.js",
    "hwm_feedback_view.js",
    "hwm_feedback_lab.js",
    "hwm_timeline_compare.js",
    "hwm_timeline_models.js",
    "hwm_timeline_view.js",
    "hwm_timeline_journal.js",
    "hwm_timeline_lab.js",
    "hwm_rhythm_data.js",
    "hwm_rhythm.js",
    "hwm_rhythm_sync.js",
    "hwm_rhythm_language.js",
    "hwm_rhythm_view.js",
    "hwm_rhythm_scene.js",
    "hwm_rhythm_plot.js",
    "hwm_rhythm_record.js",
    "hwm_rhythm_evidence.js",
    "hwm_rhythm_lab.js",
    "hwm_reach_study.js",
    "hwm_reach_scene.js",
    "hwm_reach_charts.js",
    "hwm_reach_lab.js",
    "hwm_environment.js",
    "hwm_airflow.js",
    "hwm_pair_organs.js",
    "hwm_footing.js",
    "hwm_layer_views.js",
    "hwm_tract_view.js",
    "hwm_chest_view.js",
    "hwm_heart_view.js",
    "hwm_collection_data.js",
    "hwm_collection_fit.js",
    "hwm_jet_input.js",
    "hwm_jet_markup.js",
    "hwm_jet_draw.js",
    "hwm_jet_stage.js",
    "hwm_jet_grid.js",
    "hwm_jet_files.js",
    "hwm_second_cup.js",
    "hwm_jet_resolution.js",
    "hwm_jet_twin.js",
    "hwm_jet_journey.js",
    "hwm_jet_dwell_grid.js",
    "hwm_jet_dwell_plot.js",
    "hwm_jet_windows.js",
    "hwm_jet_elapsed.js",
    "hwm_jet_mixing.js",
    "hwm_jet_dwell_view.js",
    "hwm_jet_bites.js",
    "hwm_jet_bolus.js",
    "hwm_jet_tour.js",
    "hwm_jet_ages.js",
    "hwm_jet_focus.js",
    "hwm_jet_journey_view.js",
    "hwm_jet_map_plot.js",
    "hwm_jet_map_files.js",
    "hwm_jet_map.js",
    "hwm_jet_meal_view.js",
    "hwm_jet_meal_scene.js",
    "hwm_jet_meal_plot.js",
    "hwm_jet_meal_files.js",
    "hwm_jet_dining.js",
    "hwm_jet_branch_scene.js",
    "hwm_jet_dining_view.js",
    "hwm_jet_effects.js",
    "hwm_jet_effects_view.js",
    "hwm_jet_branch_view.js",
    "hwm_jet_meal.js",
    "hwm_jet_lab.js",
    "hwm_beat_input.js",
    "hwm_beat_clock.js",
    "hwm_beat_scene.js",
    "hwm_beat_plot.js",
    "hwm_beat_files.js",
    "hwm_beat_rows.js",
    "hwm_beat_fit.js",
    "hwm_beat_fit_view.js",
    "hwm_beat_fit_lab.js",
    "hwm_beat_data.js",
    "hwm_beat_review.js",
    "hwm_beat_markup.js",
    "hwm_beat_lab.js",
    "hwm_pulse_view.js",
    "hwm_perfusion_view.js",
    "hwm_meal_flow_view.js",
    "hwm_meal_flow_lab.js",
    "hwm_meal_heart_scene.js",
    "hwm_meal_heart_graph.js",
    "hwm_meal_heart_lab.js",
    "hwm_tilt_rig.js",
    "hwm_tilt_scene.js",
    "hwm_tilt_graph.js",
    "hwm_tilt_view.js",
    "hwm_tilt_lab.js",
    "hwm_renal_lens.js",
    "hwm_renal_mri_scene.js",
    "hwm_renal_mri_graph.js",
    "hwm_renal_mri_view.js",
    "hwm_renal_mri_input.js",
    "hwm_renal_mri_controls.js",
    "hwm_renal_mri_lab.js",
    "hwm_achilles_view.js",
    "hwm_stance_pair_view.js",
    "hwm_hand_view.js",
    "hwm_muscle_oxygen_view.js",
    "hwm_patch_study.js",
    "hwm_sweat_view.js",
    "hwm_heat_pair_view.js",
    "hwm_thermal_view.js",
    "hwm_body_response_mesh.js",
    "hwm_body_response_view.js",
    "hwm_oral_map.js",
    "hwm_oral_lumen.js",
    "hwm_oral_probe.js",
    "hwm_oral_view.js",
    "hwm_gas_data.js",
    "hwm_gas_transit.js",
    "hwm_gas_model.js",
    "hwm_micro_mesh.js",
    "hwm_gas_mesh.js",
    "hwm_micro_spheres.js",
    "hwm_micro_render.js",
    "hwm_gas_render.js",
    "hwm_sglt2_mesh.js",
    "hwm_exposure_micro.js",
    "hwm_exposure_scene.js",
    "hwm_epithelium.js",
    "hwm_glycogen_data.js",
    "hwm_glycogen.js",
    "hwm_liver_data.js",
    "hwm_liver.js",
    "hwm_liver_mesh.js",
    "hwm_liver_detail.js",
    "hwm_glycogen_mesh.js",
    "hwm_liver_lens.js",
    "hwm_liver_render.js",
    "hwm_liver_scope.js",
    "hwm_glycogen_panel.js",
    "hwm_liver_zoom.js",
    "hwm_glucan_data.js",
    "hwm_glucan.js",
    "hwm_glucan_render.js",
    "hwm_glucan_marks.js",
    "hwm_glucan_view.js",
    "hwm_glucopyranose_data.js",
    "hwm_appearance_data.js",
    "hwm_plasma.js",
    "hwm_appearance.js",
    "hwm_plasma_render.js",
    "hwm_plasma_scene.js",
    "hwm_plasma_charts.js",
    "hwm_plasma_files.js",
    "hwm_glut3_data.js",
    "hwm_glut3.js",
    "hwm_glut3_mesh.js",
    "hwm_glut3_camera.js",
    "hwm_glut3_cpu.js",
    "hwm_glut3_gpu.js",
    "hwm_glut3_marks.js",
    "hwm_glut3_scene.js",
    "hwm_glut3_files.js",
    "hwm_glut3_lab.js",
    "hwm_neuro_volume.js",
    "hwm_neuro_mri.js",
    "hwm_neuro_mesh.js",
    "hwm_neuro_cast.js",
    "hwm_neuro_gpu.js",
    "hwm_neuro_builder.js",
    "hwm_neuro_marks.js",
    "hwm_neuro_view.js",
    "hwm_neuro_input.js",
    "hwm_neuro_study_data.js",
    "hwm_neuro_response.js",
    "hwm_neuro_plot.js",
    "hwm_neuro_files.js",
    "hwm_neuro_markup.js",
    "hwm_neuro_signals.js",
    "hwm_neuro_lab.js",
    "hwm_motor_data.js",
    "hwm_motor_repeat_data.js",
    "hwm_motor_maps.js",
    "hwm_motor_render.js",
    "hwm_motor_input.js",
    "hwm_motor_markup.js",
    "hwm_motor_export.js",
    "hwm_motor_lab.js",
    "hwm_motor_time_data.js",
    "hwm_motor_time_pixels.js",
    "hwm_motor_time.js",
    "hwm_motor_history.js",
    "hwm_motor_time_render.js",
    "hwm_motor_time_markup.js",
    "hwm_motor_time_files.js",
    "hwm_motor_time_lab.js",
    "hwm_motor_sequence_data.js",
    "hwm_motor_sequence.js",
    "hwm_motor_sequence_files.js",
    "hwm_motor_foot.js",
    "hwm_motor_effector.js",
    "hwm_motor_sequence_markup.js",
    "hwm_motor_sequence_scene.js",
    "hwm_motor_sequence_lab.js",
    "hwm_plasma_lab.js",
    "hwm_liver_view.js",
    "hwm_tubule_mesh.js",
    "hwm_tubule_render.js",
    "hwm_tubule_view.js",
    "hwm_gas_view.js",
    "hwm_digestion_view.js",
    "hwm_body_ray.js",
    "hwm_body_finish.js",
    "hwm_body_playback.js",
    "hwm_depth_raster.js",
    "hwm_depth_catalog.js",
    "hwm_depth_signals.js",
    "hwm_depth_outline.js",
    "hwm_depth_reading.js",
    "hwm_depth_view.js",
    "hwm_projection_geometry.js",
    "hwm_projection_physics.js",
    "hwm_projection_scan.js",
    "hwm_projection_pixels.js",
    "hwm_projection_pipeline.js",
    "hwm_projection_model.js",
    "hwm_projection_markup.js",
    "hwm_projection_drawing.js",
    "hwm_projection_input.js",
    "hwm_projection_files.js",
    "hwm_projection_read.js",
    "hwm_projection_lab.js",
    "hwm_airway_data.js",
    "hwm_airway_distal_data.js",
    "hwm_airway_routes.js",
    "hwm_airway_tag.js",
    "hwm_tidal_cycle.js",
    "hwm_tidal_input.js",
    "hwm_expiration_data.js",
    "hwm_expiration_python.js",
    "hwm_expiration_model.js",
    "hwm_expiration_input.js",
    "hwm_expiration_tracers.js",
    "hwm_expiration_scene.js",
    "hwm_airway_joint.js",
    "hwm_airway_travel.js",
    "hwm_airway_shell.js",
    "hwm_airway_raster.js",
    "hwm_airway_probe.js",
    "hwm_airway_flow.js",
    "hwm_airway_material.js",
    "hwm_airway_shaders.js",
    "hwm_airway_gl.js",
    "hwm_airway_navigation.js",
    "hwm_airway_map.js",
    "hwm_airway_hud.js",
    "hwm_airway_viewport.js",
    "hwm_airway_markup.js",
    "hwm_airway_read.js",
    "hwm_airway_controls.js",
    "hwm_tidal_markup.js",
    "hwm_tidal_plot.js",
    "hwm_tidal_read.js",
    "hwm_tidal_controls.js",
    "hwm_tidal_files.js",
    "hwm_expiration_chart.js",
    "hwm_expiration_files.js",
    "hwm_expiration_scores.js",
    "hwm_expiration_review.js",
    "hwm_expiration_markup.js",
    "hwm_expiration_read.js",
    "hwm_expiration_gestures.js",
    "hwm_expiration_lab.js",
    "hwm_body_sparks.js",
    "hwm_cardio_clock.js",
    "hwm_walk_return_data.js",
    "hwm_walk_return.js",
    "hwm_incline_data.js",
    "hwm_incline.js",
    "hwm_live_motion.js",
    "hwm_meal_breaks.js",
    "hwm_walk_day.js",
    "hwm_motion_sip.js",
    "hwm_motion_swallow.js",
    "hwm_swallow_mesh.js",
    "hwm_meal_timing.js",
    "hwm_bite_food.js",
    "hwm_motion_bite.js",
    "hwm_meal_tempo.js",
    "hwm_bite_trace.js",
    "hwm_bite_passage.js",
    "hwm_bolus_mesh.js",
    "hwm_mouth_mesh.js",
    "hwm_sit_motion.js",
    "hwm_motion_compare.js",
    "hwm_pace_pair_data.js",
    "hwm_pace_pair.js",
    "hwm_motion_playback.js",
    "hwm_live_motion_plot.js",
    "hwm_muscle_follow.js",
    "hwm_muscle_follow_view.js",
    "hwm_sole_data.js",
    "hwm_sole_support.js",
    "hwm_sole_scan.js",
    "hwm_sole_glyph.js",
    "hwm_sole_predict_data.js",
    "hwm_sole_predict.js",
    "hwm_sole_predict_plot.js",
    "hwm_sole_predict_view.js",
    "hwm_sole_view.js",
    "hwm_pace_pair_view.js",
    "hwm_meal_breaks_data.js",
    "hwm_walk_day_view.js",
    "hwm_meal_tempo_view.js",
    "hwm_bite_trace_view.js",
    "hwm_bite_passage_view.js",
    "hwm_motion_bite_view.js",
    "hwm_motion_sip_view.js",
    "hwm_meal_breaks_view.js",
    "hwm_motion_compare_view.js",
    "hwm_motion_catalog.js",
    "hwm_motion_layers.js",
    "hwm_motion_tract.js",
    "hwm_motion_plate.js",
    "hwm_live_motion_view.js",
    "hwm_walk_return_plot.js",
    "hwm_walk_return_view.js",
    "hwm_world_stage.js",
    "hwm_breaks_data.js",
    "hwm_breaks.js",
    "hwm_breaks_world.js",
    "hwm_breaks_scene.js",
    "hwm_breaks_view.js",
    "hwm_breaks_lab.js",
    "hwm_meal_walk.js",
    "hwm_level_study.js",
    "hwm_age_study.js",
    "hwm_exam_study.js",
    "hwm_sources_data.js",
    "hwm_sources.js",
    "hwm_world_studies.js",
    "hwm_response.js",
    "hwm_response_language.js",
    "hwm_response_view.js",
    "hwm_future.js",
    "hwm_home_map.js",
    "hwm_home_sun.js",
    "hwm_pupil_tasks.js",
    "hwm_home_pupil_screen.js",
    "hwm_home_pupil.js",
    "hwm_home_outdoor.js",
    "hwm_home_day.js",
    "hwm_home_air.js",
    "hwm_home_particles.js",
    "hwm_home_room_flow.js",
    "hwm_home_ranges_data.js",
    "hwm_home_ranges.js",
    "hwm_home_air_goal.js",
    "hwm_garment_data.js",
    "hwm_home_garment.js",
    "hwm_home_forehead.js",
    "hwm_home_hob.js",
    "hwm_home_wipe.js",
    "hwm_home_moisture.js",
    "hwm_home_dew.js",
    "hwm_home_hob_view.js",
    "hwm_home_clock.js",
    "hwm_home_mesh.js",
    "hwm_home_room.js",
    "hwm_home_light.js",
    "hwm_home_floor.js",
    "hwm_home_iris.js",
    "hwm_home_plan.js",
    "hwm_home_contact.js",
    "hwm_home_materials.js",
    "hwm_home_cup.js",
    "hwm_home_serving.js",
    "hwm_home_noodles.js",
    "hwm_home_kitchen.js",
    "hwm_home_pantry.js",
    "hwm_home_tray.js",
    "hwm_home_footsteps.js",
    "hwm_home_gait.js",
    "hwm_sway_data.js",
    "hwm_sway_tasks.js",
    "hwm_sway_profiles.js",
    "hwm_home_sway.js",
    "hwm_home_pedal.js",
    "hwm_chair_motion.js",
    "hwm_home_chair.js",
    "hwm_bed_motion.js",
    "hwm_home_bed.js",
    "hwm_home_quilt.js",
    "hwm_home_bed_lens.js",
    "hwm_home_bed_view.js",
    "hwm_home_chair_lens.js",
    "hwm_home_sneaker.js",
    "hwm_home_jaw.js",
    "hwm_home_chew.js",
    "hwm_home_swallow.js",
    "hwm_home_avatar.js",
    "hwm_home_reach.js",
    "hwm_home_wash.js",
    "hwm_home_dishes.js",
    "hwm_home_hob_render.js",
    "hwm_home_typing.js",
    "hwm_home_typing_text.js",
    "hwm_home_keys.js",
    "hwm_home_typing_rig.js",
    "hwm_home_typing_skin.js",
    "hwm_home_watch_rig.js",
    "hwm_home_actor.js",
    "hwm_home_limbs.js",
    "hwm_home_section.js",
    "hwm_home_lumen.js",
    "hwm_home_slice.js",
    "hwm_home_slice_gl.js",
    "hwm_home_section_gl.js",
    "hwm_home_screen.js",
    "hwm_home_route_camera.js",
    "hwm_home_follow.js",
    "hwm_home_visibility.js",
    "hwm_home_windows.js",
    "hwm_home_breeze.js",
    "hwm_home_cushion.js",
    "hwm_home_render.js",
    "hwm_home_player.js",
    "hwm_home_archive.js",
    "hwm_home_intent.js",
    "hwm_home_response.js",
    "hwm_home_command.js",
    "hwm_time_use_data.js",
    "hwm_prior_duration_data.js",
    "hwm_home_rhythm.js",
    "hwm_home_living.js",
    "hwm_home_overnight.js",
    "hwm_home_tasks.js",
    "hwm_home_forecast_data.js",
    "hwm_home_forecast.js",
    "hwm_home_search.js",
    "hwm_home_sun_view.js",
    "hwm_home_particle_view.js",
    "hwm_home_exposure.js",
    "hwm_home_range_view.js",
    "hwm_home_air_view.js",
    "hwm_home_shirt.js",
    "hwm_home_forehead_view.js",
    "hwm_home_glass_plan.js",
    "hwm_home_wipe_view.js",
    "hwm_home_dew_view.js",
    "hwm_home_shirt_pick.js",
    "hwm_home_sway_view.js",
    "hwm_home_balance.js",
    "hwm_home_optics.js",
    "hwm_home_watch_history.js",
    "hwm_home_watch_review.js",
    "hwm_home_dial.js",
    "hwm_home_watch.js",
    "hwm_home_night_data.js",
    "hwm_home_night.js",
    "hwm_home_night_trials.js",
    "hwm_home_bedside.js",
    "hwm_home_night_view.js",
    "hwm_home_uroflow.js",
    "hwm_void_curve_data.js",
    "hwm_void_clock.js",
    "hwm_void_mesh.js",
    "hwm_void_view.js",
    "hwm_home_bath.js",
    "hwm_home_uro_view.js",
    "hwm_home_view.js",
    "hwm_home_course.js",
    "hwm_home_air_goal_view.js",
    "hwm_home_living_view.js",
    "hwm_home_tasks_view.js",
    "hwm_home_forecast_view.js",
    "hwm_home_response_view.js",
    "hwm_home_compare.js",
    "hwm_home_fluid.js",
    "hwm_home_breath.js",
    "hwm_home_breeze_view.js",
    "hwm_home_digest.js",
    "hwm_home_inside.js",
    "hwm_home_stride.js",
    "hwm_home_cycle.js",
    "hwm_home_slice_render.js",
    "hwm_home_lumen_view.js",
    "hwm_home_slice_view.js",
    "hwm_home_section_view.js",
    "hwm_home_swallow_view.js",
    "hwm_home_sound.js",
    "hwm_home_clip.js",
    "hwm_home_journey.js",
    "hwm_home_journey_map.js",
    "hwm_home_air_replay.js",
    "hwm_home_air_volume.js",
    "hwm_home_air_map.js",
    "hwm_home_air_portrait.js",
    "hwm_home_air_map_view.js",
    "hwm_home_branch.js",
    "hwm_home_branch_view.js",
    "hwm_home_journey_view.js",
    "hwm_home_trace.js",
    "hwm_home_intake.js",
    "hwm_gastric_cycle_data.js",
    "hwm_home_gastric.js",
    "hwm_home_gastric_view.js",
    "hwm_home_intake_view.js",
    "hwm_home_overnight_view.js",
    "hwm_home_composer.js",
    "hwm_home_composer_view.js",
    "hwm_home_sweep.js",
    "hwm_home_sweep_view.js",
    "hwm_home_pair.js",
    "hwm_home_pair_view.js",
    "hwm_home_walk_study.js",
    "hwm_home_walk_study_view.js",
    "hwm_home_scene.js",
    "hwm_han_data.js",
    "hwm_han_parks.js",
    "hwm_han_route.js",
    "hwm_han_geometry.js",
    "hwm_han_steps.js",
    "hwm_han_camera.js",
    "hwm_han_relief.js",
    "hwm_han_blocks.js",
    "hwm_han_cover.js",
    "hwm_han_spans.js",
    "hwm_han_horizon.js",
    "hwm_han_district.js",
    "hwm_han_metro.js",
    "hwm_han_shore.js",
    "hwm_han_city.js",
    "hwm_han_bridges.js",
    "hwm_han_transit.js",
    "hwm_han_green.js",
    "hwm_han_meadow.js",
    "hwm_han_signs.js",
    "hwm_han_pavilions.js",
    "hwm_han_wetland.js",
    "hwm_han_garden.js",
    "hwm_han_yanghwa.js",
    "hwm_han_ichon.js",
    "hwm_han_naru.js",
    "hwm_han_visitors.js",
    "hwm_han_walkers.js",
    "hwm_han_football.js",
    "hwm_han_stage.js",
    "hwm_han_lights.js",
    "hwm_han_vehicles.js",
    "hwm_han_cruise.js",
    "hwm_han_motion.js",
    "hwm_han_shaders.js",
    "hwm_han_render.js",
    "hwm_han_walk.js",
    "hwm_han_map.js",
    "hwm_han_controls.js",
    "hwm_han_view.js",
    "hwm_home_lab.js",
    "hwm_sensor_gap_data.js",
    "hwm_tissue_signal.js",
    "hwm_tissue_gap.js",
    "hwm_tissue_mesh.js",
    "hwm_tissue_tip.js",
    "hwm_tissue_render.js",
    "hwm_tissue_scene.js",
    "hwm_tissue_plot.js",
    "hwm_fruit_data.js",
    "hwm_fruit_model.js",
    "hwm_fruit_prompt.js",
    "hwm_fruit_view.js",
    "hwm_fruit_plot.js",
    "hwm_fruit_lab.js",
    "hwm_meal_update_data.js",
    "hwm_meal_update_model.js",
    "hwm_meal_gesture.js",
    "hwm_meal_gesture_panel.js",
    "hwm_meal_update_body.js",
    "hwm_meal_update_plot.js",
    "hwm_meal_hour_data.js",
    "hwm_meal_hour_model.js",
    "hwm_meal_day_data.js",
    "hwm_meal_day_model.js",
    "hwm_meal_day_view.js",
    "hwm_meal_day_lab.js",
    "hwm_meal_path_data.js",
    "hwm_meal_path_model.js",
    "hwm_meal_next_data.js",
    "hwm_meal_next_model.js",
    "hwm_meal_next_view.js",
    "hwm_meal_next_lab.js",
    "hwm_meal_path_view.js",
    "hwm_meal_path_lab.js",
    "hwm_meal_probe.js",
    "hwm_meal_hour_view.js",
    "hwm_meal_hour_lab.js",
    "hwm_meal_pair_data.js",
    "hwm_meal_pair_model.js",
    "hwm_meal_pair_view.js",
    "hwm_meal_pair_lab.js",
    "hwm_cgm_resolution_data.js",
    "hwm_cgm_resolution_model.js",
    "hwm_cgm_resolution_scene.js",
    "hwm_cgm_resolution_plot.js",
    "hwm_cgm_resolution_view.js",
    "hwm_cgm_resolution_lab.js",
    "hwm_meal_update_view.js",
    "hwm_meal_update_lab.js",
    "hwm_tissue_view.js",
    "hwm_tissue_lab.js",
    "hwm_calibration_body.js",
    "hwm_calibration_chart.js",
    "hwm_calibration_view.js",
    "hwm_calibration_lab.js",
    "hwm_cycle_breath_data.js",
    "hwm_cycle_breath_model.js",
    "hwm_cycle_breath_scene.js",
    "hwm_cycle_breath_plot.js",
    "hwm_cycle_breath_view.js",
    "hwm_cycle_breath_lab.js",
    "hwm_glut4_data.js",
    "hwm_meal_ride_data.js",
    "hwm_meal_ride_model.js",
    "hwm_meal_ride_mesh.js",
    "hwm_meal_ride_micro.js",
    "hwm_meal_ride_scene.js",
    "hwm_meal_ride_plot.js",
    "hwm_meal_ride_common.js",
    "hwm_meal_ride_view.js",
    "hwm_meal_ride_lab.js",
    "hwm_sensor_trend_data.js",
    "hwm_sensor_trend_model.js",
    "hwm_sensor_trend_series.js",
    "hwm_sensor_trend_patch.js",
    "hwm_sensor_trend_scene.js",
    "hwm_sensor_trend_plot.js",
    "hwm_sensor_trend_view.js",
    "hwm_sensor_trend_lab.js",
    "hwm_exercise_step_data.js",
    "hwm_exercise_step_model.js",
    "hwm_exercise_step_run.js",
    "hwm_exercise_step_mask.js",
    "hwm_effort_viewport.js",
    "hwm_exercise_step_scene.js",
    "hwm_exercise_step_plot.js",
    "hwm_exercise_step_view.js",
    "hwm_exercise_step_lab.js",
    "hwm_cooldown_data.js",
    "hwm_cooldown_model.js",
    "hwm_cooldown_run.js",
    "hwm_cooldown_arm.js",
    "hwm_cooldown_cut.js",
    "hwm_cooldown_kit.js",
    "hwm_cooldown_hardware.js",
    "hwm_cooldown_gear.js",
    "hwm_cooldown_scene.js",
    "hwm_cooldown_plot.js",
    "hwm_cooldown_view.js",
    "hwm_cooldown_lab.js",
    "hwm_meal_stairs_data.js",
    "hwm_stairs_data.js",
    "hwm_stairs_rig.js",
    "hwm_stairs_stage.js",
    "hwm_stairs_knee.js",
    "hwm_stairs_scene.js",
    "hwm_stairs_run.js",
    "hwm_stairs_plot.js",
    "hwm_stairs_view.js",
    "hwm_stairs_lab.js",
    "hwm_effort_data.js",
    "hwm_effort_response.js",
    "hwm_early_data.js",
    "hwm_early_response.js",
    "hwm_effort_task.js",
    "hwm_effort_run.js",
    "hwm_rolling_data.js",
    "hwm_rolling_effort.js",
    "hwm_rolling_run.js",
    "hwm_onset_data.js",
    "hwm_effort_onset.js",
    "hwm_onset_track.js",
    "hwm_daily_data.js",
    "hwm_daily_model.js",
    "hwm_daily_context_data.js",
    "hwm_daily_context.js",
    "hwm_daily_track.js",
    "hwm_effort_motion.js",
    "hwm_effort_limb.js",
    "hwm_effort_recorder.js",
    "hwm_effort_scene.js",
    "hwm_effort_plot.js",
    "hwm_rolling_plot.js",
    "hwm_onset_view.js",
    "hwm_onset_lab.js",
    "hwm_rolling_lab.js",
    "hwm_effort_view.js",
    "hwm_effort_lab.js",
    "hwm_daily_gear.js",
    "hwm_daily_rig.js",
    "hwm_daily_scene.js",
    "hwm_daily_view.js",
    "hwm_daily_blend.js",
    "hwm_daily_plot.js",
    "hwm_daily_lab.js",
    "hwm_joint_power_data.js",
    "hwm_joint_power.js",
    "hwm_joint_power_file.js",
    "hwm_joint_power_rig.js",
    "hwm_joint_power_plot.js",
    "hwm_joint_power_scene.js",
    "hwm_joint_power_input.js",
    "hwm_joint_power_view.js",
    "hwm_joint_power_board.js",
    "hwm_joint_power_lab.js",
    "hwm_kidney_data.js",
    "hwm_kidney.js",
    "hwm_kidney_time_data.js",
    "hwm_kidney_time.js",
    "hwm_kidney_late_data.js",
    "hwm_kidney_late.js",
    "hwm_kidney_camera.js",
    "hwm_kidney_color.js",
    "hwm_kidney_density.js",
    "hwm_kidney_raster.js",
    "hwm_kidney_shaders.js",
    "hwm_kidney_gl.js",
    "hwm_kidney_scene.js",
    "hwm_kidney_input.js",
    "hwm_kidney_view.js",
    "hwm_kidney_board.js",
    "hwm_kidney_files.js",
    "hwm_kidney_people.js",
    "hwm_kidney_link.js",
    "hwm_kidney_system.js",
    "hwm_kidney_lab.js",
    "hwm_exposure_graph.js",
    "hwm_exposure_view.js",
    "hwm_exposure_review.js",
    "hwm_exposure_studies.js",
    "hwm_exposure_tract.js",
    "hwm_exposure_routes_ui.js",
    "hwm_exposure_paired.js",
    "hwm_exposure_offsets.js",
    "hwm_exposure_paired_ui.js",
    "hwm_exposure_circulation_ui.js",
    "hwm_exposure_validation_ui.js",
    "hwm_exposure_course_ui.js",
    "hwm_exposure_pet_ui.js",
    "hwm_exposure_response.js",
    "hwm_exposure_audit.js",
    "hwm_exposure_audit_ui.js",
    "hwm_exposure_response_ui.js",
    "hwm_trial_data.js",
    "hwm_trial_engine.js",
    "hwm_trial_parallel.js",
    "hwm_trial_variation.js",
    "hwm_trial_levels.js",
    "hwm_trial_charts.js",
    "hwm_trial_variation_ui.js",
    "hwm_trial_parallel_ui.js",
    "hwm_trial_paths_ui.js",
    "hwm_trial_levels_ui.js",
    "hwm_trial_calibration_ui.js",
    "hwm_trial_screen_ui.js",
    "hwm_trial_evidence.js",
    "hwm_trial_view.js",
    "hwm_trial_ui.js",
    "hwm_exposure_lab.js",
    "hwm_world_panels.js",
    "hwm_issued_view.js",
    "hwm_world.js",
    "hwm_studio_app.js",
)
STUDIO_ASSET_FILES: frozenset[str] = frozenset({STUDIO_CSS_ASSET, *STUDIO_JS_ASSETS})

# Keep the large reference tables and the final app entry independently
# addressable. Batch the intervening classic scripts in dependency order.
# The local server serves these virtual files. Static and offline exports
# can still use the original individual assets without a pack server.
_LIVE_HEAD = STUDIO_JS_ASSETS.index("hwm_world_data.js") + 1
_LIVE_MODULES = STUDIO_JS_ASSETS[_LIVE_HEAD:-1]
_PACK_SIZE = 56
LIVE_SCRIPT_PACKS = {
    f"hwm_modules_{start}.js": _LIVE_MODULES[start:start + _PACK_SIZE]
    for start in range(0, len(_LIVE_MODULES), _PACK_SIZE)
}
_LIVE_SOURCES = (*STUDIO_JS_ASSETS[:_LIVE_HEAD], *LIVE_SCRIPT_PACKS, STUDIO_JS_ASSETS[-1])

_TEMPLATE_PLACEHOLDERS: tuple[str, ...] = (
    "<!-- HWM_STUDIO_TITLE -->",
    "<!-- HWM_STUDIO_PREVIEW -->",
    "<!-- HWM_STUDIO_CSS -->",
    "<!-- HWM_STUDIO_BOOTSTRAP -->",
    "<!-- HWM_STUDIO_SCRIPTS -->",
)

_EXTERNAL_HTML_TAG_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("external_script_src", re.compile(r"<script\b[^>]*\bsrc\s*=\s*['\"]?\s*(?:https?:|//)", re.I)),
    ("external_link_href", re.compile(r"<link\b[^>]*\bhref\s*=\s*['\"]?\s*(?:https?:|//)", re.I)),
    (
        "external_media_src",
        re.compile(r"<(?:img|iframe|audio|video|source)\b[^>]*\bsrc\s*=\s*['\"]?\s*(?:https?:|//)", re.I),
    ),
    (
        "external_srcset",
        re.compile(r"<(?:img|source)\b[^>]*\bsrcset\s*=\s*['\"]?[^'\">]*(?:https?:|//)", re.I),
    ),
)

_EXTERNAL_CSS_URL_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("external_css_url", re.compile(r"url\(\s*['\"]?\s*(?:https?:|//)", re.I)),
    ("external_css_import", re.compile(r"@import\s+(?:url\(\s*)?['\"]?\s*(?:https?:|//)", re.I)),
)

_EXTERNAL_JS_URL_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("external_js_fetch", re.compile(r"\bfetch\s*\(\s*['\"`]\s*(?:https?:|//)", re.I)),
    ("external_js_import", re.compile(r"\bimport\s*\(\s*['\"`]\s*(?:https?:|//)", re.I)),
    ("external_js_xhr_open", re.compile(r"\.open\s*\(\s*['\"`][A-Z]+['\"`]\s*,\s*['\"`]\s*(?:https?:|//)", re.I)),
    ("external_js_src_assign", re.compile(r"\bsrc\s*=\s*['\"`]\s*(?:https?:|//)", re.I)),
    ("external_http_url", re.compile(r"https?://", re.I)),
    ("external_ws_url", re.compile(r"\bwss?://", re.I)),
)

_EXTERNAL_URL_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    *_EXTERNAL_HTML_TAG_PATTERNS,
    *_EXTERNAL_CSS_URL_PATTERNS,
    *_EXTERNAL_JS_URL_PATTERNS,
)

# Geometry tables contain tens of MiB of quoted base64. Match a complete
# assignment or object value, never an argument (e.g. the method in xhr.open).
_PACKED_VALUE_RE = re.compile(
    r"""[=:][ \t]*(?P<quote>["'])(?P<data>[A-Za-z0-9+/]{8192,}={0,2})(?P=quote)"""
)

_BOOTSTRAP_OPEN_TAG_RE = re.compile(
    r"""<script\b[^>]*\bdata-hwm-bootstrap\s*=\s*(?:["']?1["']?)[^>]*>""",
    re.I,
)
_BOOTSTRAP_SCRIPT_RE = re.compile(
    r"""(<script\b[^>]*\bdata-hwm-bootstrap\s*=\s*(?:["']?1["']?)[^>]*>)(.*?)(</script\s*>)""",
    re.I | re.S,
)
_BOOTSTRAP_ASSIGN_RE = re.compile(
    r"^window\.(?:__HWM_STUDIO_CONFIG__|__HWM_INITIAL_STATE__)\s*=\s*(.+);\s*$"
)
_API_BASE_ALLOWED_RE = re.compile(r"^/[A-Za-z0-9._~/-]*$")
_FORBIDDEN_API_BASE_SCHEMES: tuple[str, ...] = (
    "http://",
    "https://",
    "//",
    "javascript:",
    "data:",
    "vbscript:",
    "file:",
)


def _reject_non_finite(token: str) -> Any:
    raise ValueError(f"Non-finite JSON constant not permitted in bootstrap: {token}")


def _validate_api_base(api_base: Any) -> str:
    """Strictly validate api_base to allow only empty string or clean relative path prefixes."""
    if not isinstance(api_base, str):
        raise ValueError(f"api_base must be a string, got {type(api_base).__name__}")
    if any(ch in api_base for ch in ("<", ">", '"', "'", "\r", "\n", "\x00", "\\")) or any(
        ord(ch) < 32 for ch in api_base
    ):
        raise ValueError(f"Forbidden characters in api_base: {api_base!r}")
    low = api_base.strip().lower()
    if any(low.startswith(prefix) for prefix in _FORBIDDEN_API_BASE_SCHEMES) or ":" in api_base:
        raise ValueError(f"External or scheme-prefixed api_base is forbidden: {api_base!r}")
    if api_base == "":
        return ""
    if not _API_BASE_ALLOWED_RE.fullmatch(api_base):
        raise ValueError(
            f"api_base must be empty or a clean relative path starting with '/', got {api_base!r}"
        )
    if "//" in api_base or ".." in api_base.split("/"):
        raise ValueError(f"Forbidden path segment in api_base: {api_base!r}")
    return api_base.rstrip("/")


def _validate_asset_filename(filename: str, *, allow_html: bool) -> str:
    if not isinstance(filename, str) or not filename:
        raise ValueError("Asset filename must be a non-empty string.")
    if any(bad in filename for bad in ("/", "\\", "..", "\x00")):
        raise ValueError(f"Forbidden path characters in studio asset filename: {filename!r}")
    if filename not in STUDIO_ASSET_FILES and not (allow_html and filename == STUDIO_HTML_ASSET):
        raise ValueError(f"Unknown studio asset filename: {filename!r}")
    return filename


@cache
def _asset_directory() -> Traversable:
    """Resolve the package once, but read current contents on every request."""
    return importlib.resources.files(ASSET_PACKAGE) / ASSET_SUBDIR


def read_studio_asset(filename: str) -> str:
    """Read a packaged studio3d text asset via importlib.resources using a strict allowlist."""
    safe_name = _validate_asset_filename(filename, allow_html=True)
    return (_asset_directory() / safe_name).read_text(encoding="utf-8")


def read_studio_asset_bytes(filename: str) -> bytes:
    """Read a packaged static CSS/JS asset as raw bytes (strict allowlist for HTTP serving)."""
    safe_name = _validate_asset_filename(filename, allow_html=False)
    return (_asset_directory() / safe_name).read_bytes()


def get_studio_inline_assets() -> dict[str, Any]:
    """Return inlined CSS and ordered JS assets for reuse by Pillar 4 hybrid/3d dashboards."""
    return {
        "css": read_studio_asset(STUDIO_CSS_ASSET),
        "scripts": [(name, read_studio_asset(name)) for name in STUDIO_JS_ASSETS],
    }


def serialize_embedded_json(payload: Any) -> str:
    """Serialize to strict RFC 8259 JSON safe for direct embedding inside HTML <script> blocks."""
    raw = dumps_strict_json(payload)
    escaped = (
        raw.replace("</", "<\\/")
        .replace("<!--", "\\u003c!--")
        .replace("-->", "--\\u003e")
        .replace("\u0085", "\\u0085")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )
    escaped = re.sub(r"<(?!\\/)", r"\\u003c", escaped)
    escaped = re.sub(r"(?<!<\\/script)>", r"\\u003e", escaped)
    return escaped


def _resource_scan_ranges(html_text: str, violations: list[str]) -> list[tuple[str, int, int]]:
    """Verify bootstrap blocks and bound CSS/JS searches without copying the atlas."""
    spans: list[tuple[str, int, int]] = []

    def include_code(start: int, end: int) -> None:
        # Packed values contain no colon, opening parenthesis, quote, @ or
        # whitespace. A protocol-relative URL can start at the opening quote
        # (src="//..."). Keep both edges, including padding, in context.
        for packed in _PACKED_VALUE_RE.finditer(html_text, start, end):
            spans.append((html_text, start, packed.start("data") + 32))
            start = packed.end("data") - 32
        spans.append((html_text, start, end))

    open_count = len(_BOOTSTRAP_OPEN_TAG_RE.findall(html_text))
    matched_count = 0
    cursor = 0
    for match in _BOOTSTRAP_SCRIPT_RE.finditer(html_text):
        include_code(cursor, match.start(2))
        cursor = match.end(2)
        matched_count += 1
        open_tag, body = match.group(1, 2)
        if re.search(r"\bsrc\s*=", open_tag, re.I):
            violations.append("Bootstrap script tag must not contain src attribute.")
        if re.search(r"</script", body, re.I):
            violations.append("Unescaped </script detected inside bootstrap block.")
        if re.search(r"<script\b", body, re.I):
            violations.append("Embedded <script tag detected inside bootstrap block.")

        kept_lines: list[str] = []
        non_empty_lines = 0
        for line in body.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
            stripped_line = line.strip()
            if not stripped_line:
                continue
            non_empty_lines += 1
            m_assign = _BOOTSTRAP_ASSIGN_RE.match(stripped_line)
            if m_assign:
                rhs = m_assign.group(1)
                if not re.search(r"</script|<script\b", rhs, re.I):
                    try:
                        json.loads(rhs, parse_constant=_reject_non_finite)
                        continue  # Verified pure-JSON data literal; safe to strip before URL scans
                    except ValueError:
                        pass
            violations.append(
                "Detected forbidden non-JSON statement inside bootstrap script block: bootstrap_non_json_statement"
            )
            kept_lines.append(line)

        if non_empty_lines == 0:
            violations.append("Empty bootstrap script block detected: bootstrap_non_json_statement")

        if kept_lines:
            code = "\n".join(kept_lines)
            spans.append((code, 0, len(code)))

    include_code(cursor, len(html_text))
    if open_count != matched_count:
        violations.append("Unclosed or malformed bootstrap script block detected: bootstrap_non_json_statement")
    return spans


def verify_zero_cdn_html(html_text: str) -> list[str]:
    """Verify rendered HTML contains zero external CDN/URL references and zero leftover placeholders."""
    violations: list[str] = []
    for label, pattern in _EXTERNAL_HTML_TAG_PATTERNS:
        if pattern.search(html_text):
            violations.append(f"Detected forbidden external resource pattern: {label}")

    spans = _resource_scan_ranges(html_text, violations)
    for label, pattern in (*_EXTERNAL_CSS_URL_PATTERNS, *_EXTERNAL_JS_URL_PATTERNS):
        if any(pattern.search(*span) for span in spans):
            violations.append(f"Detected forbidden external resource pattern: {label}")

    for marker in _TEMPLATE_PLACEHOLDERS:
        if marker in html_text:
            violations.append(f"Unreplaced template placeholder remaining: {marker}")
    return violations


def _sanitize_inline_js(js_text: str) -> str:
    """Prevent accidental </script termination inside inline script blocks."""
    return re.sub(r"</script", "<\\/script", js_text, flags=re.I)


def build_studio_html(
    payload: dict[str, Any],
    *,
    standalone: bool = True,
    api_base: str = "",
    title: str = "human-worldmodel — 5-Scale 3D Multiscale Studio",
    group_scripts: bool = False,
) -> str:
    """Assemble live or standalone zero-CDN HTML from studio.html and packaged assets."""
    safe_api_base = _validate_api_base(api_base)
    template = read_studio_asset(STUDIO_HTML_ASSET)
    safe_title = html.escape(str(title), quote=True)

    config_json = serialize_embedded_json(
        {
            "standalone": bool(standalone),
            "apiBase": safe_api_base,
        }
    )
    payload_json = serialize_embedded_json(payload)
    bootstrap_block = (
        '<script data-hwm-bootstrap="1">\n'
        f"window.__HWM_STUDIO_CONFIG__ = {config_json};\n"
        f"window.__HWM_INITIAL_STATE__ = {payload_json};\n"
        "</script>"
    )

    escaped_prefix = html.escape(safe_api_base, quote=True)
    if standalone:
        css_text = read_studio_asset(STUDIO_CSS_ASSET).replace("</style", "<\\/style")
        css_block = f"<style>\n{css_text}\n</style>"
    else:
        css_block = f'<link rel="stylesheet" href="{escaped_prefix}/assets/{STUDIO_CSS_ASSET}">'

    poster = base64.b64encode((_asset_directory() / "whole.webp").read_bytes()).decode("ascii")
    before, after = (
        template.replace("<!-- HWM_STUDIO_TITLE -->", safe_title)
        .replace("<!-- HWM_STUDIO_PREVIEW -->", "data:image/webp;base64," + poster)
        .replace("<!-- HWM_STUDIO_CSS -->", css_block)
        .replace("<!-- HWM_STUDIO_BOOTSTRAP -->", bootstrap_block)
        .split("<!-- HWM_STUDIO_SCRIPTS -->")
    )
    # One join keeps large ASCII mesh tables narrow until final assembly.
    parts = [before]
    sources = _LIVE_SOURCES if group_scripts and not standalone else STUDIO_JS_ASSETS
    for index, name in enumerate(sources):
        if index:
            parts.append("\n")
        if standalone:
            parts.append(f'<script data-hwm-asset="{name}">\n')
            parts.append(_sanitize_inline_js(read_studio_asset(name)))
            parts.append("\n</script>")
        else:
            parts.append(f'<script src="{escaped_prefix}/assets/{name}"></script>')
    parts.append(after)
    rendered = "".join(parts)
    del parts

    violations = verify_zero_cdn_html(rendered)
    if violations:
        raise RuntimeError(f"Zero-CDN verification failed: {violations}")
    return rendered


def write_studio_html(
    payload: dict[str, Any],
    out_path: Path | str,
    *,
    standalone: bool = True,
    api_base: str = "",
    title: str = "human-worldmodel — 5-Scale 3D Multiscale Studio",
) -> Path:
    """Write rendered zero-CDN 3D Studio HTML cleanly to ``out_path``."""
    raw = str(out_path)
    if not raw.strip() or "\x00" in raw:
        raise ValueError(f"Invalid output HTML path: {out_path!r}")
    dest = Path(out_path)
    if dest.exists() and dest.is_dir():
        raise ValueError(f"Output HTML path is an existing directory: {dest}")

    html_text = build_studio_html(payload, standalone=standalone, api_base=api_base, title=title)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest.with_name(f".{dest.name}.tmp.{os.getpid()}")
    try:
        tmp_path.write_text(html_text, encoding="utf-8")
        tmp_path.replace(dest)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
    return dest


__all__ = [
    "ASSET_PACKAGE",
    "ASSET_SUBDIR",
    "STUDIO_ASSET_FILES",
    "STUDIO_CSS_ASSET",
    "STUDIO_HTML_ASSET",
    "STUDIO_JS_ASSETS",
    "build_studio_html",
    "get_studio_inline_assets",
    "read_studio_asset",
    "read_studio_asset_bytes",
    "serialize_embedded_json",
    "verify_zero_cdn_html",
    "write_studio_html",
]
