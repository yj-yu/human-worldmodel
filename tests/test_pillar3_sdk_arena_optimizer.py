"""Comprehensive Pillar 3 tests: Plugin SDK, AI Evolution Arena, Pareto Optimizer & Virtual N-of-1 Trial."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest

from human_worldmodel.cli import main as cli_main
from human_worldmodel.core.state import (
    BoundaryCondition,
    FidelityLevel,
    Intervention,
    ScaleLevel,
    UncertaintyBounds,
    WorldState,
)
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.evolution import (
    BUILTIN_TRIAL_ARMS,
    SLOT_BENCHMARK_SPECS,
    TRIAL_ENDPOINTS,
    CounterfactualParetoOptimizer,
    EvolutionArena,
    OptimizationBounds,
    SafetyConstraints,
    TrialArmSpec,
    VirtualNof1TrialEngine,
    compute_vvuq_metrics,
)
from human_worldmodel.evolution.arena import _parse_utc_iso, decide_promotion
from human_worldmodel.evolution.optimizer import (
    _EvaluatedCandidate,
    _constrained_dominates,
    evaluate_trajectory_safety,
)
from human_worldmodel.evolution.trial import _build_draw_initial_state
from human_worldmodel.plugins import (
    BioPlugin,
    BioPluginMetadata,
    BioPluginRegistry,
    MetabolicHepaticPlugin,
    NormalizedObservation,
    scaffold_plugin,
    validate_plugin,
    validate_plugin_slug,
)
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

REPO_ROOT = Path(__file__).resolve().parents[1]
SAMPLE_SNUH_CSV = REPO_ROOT / "data" / "synthetic" / "snuh_checkup_sample.csv"
EVO_CONFIG = REPO_ROOT / "configs" / "ai_evolution_slots.yaml"


# ---------------------------------------------------------------------------
# Module-level custom BioPlugins for Arena tests (also loadable via MODULE:CLASS)
# ---------------------------------------------------------------------------


class _SafeImprovedMetabolicChallenger(MetabolicHepaticPlugin):
    """Safe challenger with custom plugin_id that debiases postprandial glucose using train obs."""

    metadata = replace(
        MetabolicHepaticPlugin.metadata,
        plugin_id="bio.metabolic_challenger_safe",
        name="Safe Calibrated Metabolic Challenger",
        version="0.2.0-challenger",
    )

    def __init__(self) -> None:
        super().__init__()
        self._train_pp_by_ts: dict[str, list[float]] = {}
        self._train_residuals: list[float] = []
        self._pp_bias: float = 0.0

    def assimilate(self, observations: list[NormalizedObservation]) -> dict[str, object]:
        report = super().assimilate(observations)
        self._train_pp_by_ts = {}
        self._train_residuals = []
        self._pp_bias = 0.0
        for obs in observations:
            if obs.metric == "postprandial_peak_glucose_mg_dl":
                self._train_pp_by_ts.setdefault(obs.observed_at, []).append(float(obs.value))
        return report

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        next_state = res.state
        base_pp = float(next_state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 140.0))
        ts_key = next_state.timestamp.isoformat()
        if ts_key in self._train_pp_by_ts:
            y_tr = sum(self._train_pp_by_ts[ts_key]) / len(self._train_pp_by_ts[ts_key])
            self._train_residuals.append(y_tr - base_pp)
            n_r = len(self._train_residuals)
            self._pp_bias = 0.80 * (n_r / (n_r + 2.0)) * (sum(self._train_residuals) / n_r)
        cgm_mean = float(next_state.get_metric(ScaleLevel.PHYSIOLOGY, "cgm_mean_glucose_mg_dl", 100.0))
        adj = max(cgm_mean + 1.0, min(480.0, base_pp + self._pp_bias))
        ub = UncertaintyBounds.from_mean_std(adj, 14.0, 6.0, min_val=40.0, max_val=500.0, decimals=2)
        next_state.set_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", round(adj, 2), uncertainty=ub)
        return EngineStepResult(state=next_state, emitted_boundaries=res.emitted_boundaries)


class _UnsafeOutOfBoundsChallenger(_SafeImprovedMetabolicChallenger):
    """Achieves lower MARD than Champion while violating physiological glucose nadir domain."""

    metadata = replace(
        _SafeImprovedMetabolicChallenger.metadata,
        plugin_id="bio.metabolic_challenger_unsafe_oob",
        name="Unsafe OOB Metabolic Challenger",
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        # Deliberate physiological invariant violation: nadir 15 mg/dL (< 40.0 floor)
        res.state.scales[ScaleLevel.PHYSIOLOGY]["glucose_nadir_mg_dl"] = 15.0
        return res


class _UnsafeNaNChallenger(_SafeImprovedMetabolicChallenger):
    """Emits NaN and violates hemodynamic ordering."""

    metadata = replace(
        _SafeImprovedMetabolicChallenger.metadata,
        plugin_id="bio.metabolic_challenger_unsafe_nan",
        name="Unsafe NaN Metabolic Challenger",
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        res.state.scales[ScaleLevel.PHYSIOLOGY]["homa_ir_proxy"] = float("nan")
        return res


class _OverconfidentNarrowCIChallenger(_SafeImprovedMetabolicChallenger):
    """Physiologically safe challenger beating Champion on MARD but with ultra-narrow CI90."""

    metadata = replace(
        _SafeImprovedMetabolicChallenger.metadata,
        plugin_id="bio.metabolic_challenger_overconfident",
        name="Overconfident Narrow-CI Challenger",
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        val = float(res.state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 140.0))
        tiny_ub = UncertaintyBounds(
            ci90_low=val - 0.001,
            ci90_high=val + 0.001,
            ci50_low=val - 0.0004,
            ci50_high=val + 0.0004,
            ci95_low=val - 0.0015,
            ci95_high=val + 0.0015,
            epistemic_std=0.0005,
            aleatoric_std=0.0001,
        )
        res.state.set_metric(
            ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", round(val, 2), uncertainty=tiny_ub
        )
        return res


class _WorseSafeMetabolicChallenger(MetabolicHepaticPlugin):
    """Physiologically safe challenger with large bias (worse MARD than Champion)."""

    metadata = replace(
        MetabolicHepaticPlugin.metadata,
        plugin_id="bio.metabolic_challenger_worse",
        name="Biased Worse Metabolic Challenger",
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        val = float(res.state.get_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", 140.0))
        biased = min(450.0, val + 65.0)
        ub = UncertaintyBounds.from_mean_std(biased, 45.0, 20.0, min_val=40.0, max_val=500.0, decimals=2)
        res.state.set_metric(
            ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", round(biased, 2), uncertainty=ub
        )
        return res


# ===========================================================================
# F3.1 — Extensible Plugin SDK Tests
# ===========================================================================


def test_sdk_validate_all_nine_builtin_plugins() -> None:
    registry = BioPluginRegistry.with_builtin_pack(discover_external=False)
    plugins = registry.ordered_plugins()
    assert len(plugins) == 9

    for plugin in plugins:
        pid = plugin.metadata.plugin_id
        report = validate_plugin(pid)
        assert report.passed, f"Built-in plugin '{pid}' failed validation: {report.errors}"
        assert report.target_kind == "plugin_id"
        assert len(report.checks) == 5
        assert all(c.passed for c in report.checks)
        # Strict JSON serialization check
        json.dumps(report.to_dict(), allow_nan=False)

    # Also verify dotted module:ClassName and multi-plugin .py file directly
    dotted = validate_plugin("human_worldmodel.plugins.cardiovascular:CardiovascularHemodynamicsPlugin")
    assert dotted.passed
    assert dotted.target_kind == "dotted_path"

    multi_file = REPO_ROOT / "src" / "human_worldmodel" / "plugins" / "musculoskeletal_fem.py"
    multi_report = validate_plugin(multi_file)
    assert multi_report.passed
    assert "bio.musculoskeletal" in (multi_report.plugin_id or "")
    assert "bio.tissue_fem" in (multi_report.plugin_id or "")


def test_sdk_scaffold_validate_and_run_generated_pytest(tmp_path: Path) -> None:
    out_dir = tmp_path / "gut_microbiome"
    result = scaffold_plugin(
        "gut-microbiome",
        out_dir=out_dir,
        scale=ScaleLevel.CELLULAR,
        body_systems=("digestive_hepatic", "cellular_genomic"),
        execution_order=82,
        temporal_tier=4,
    )
    assert result.slug == "gut_microbiome"
    assert result.plugin_id == "bio.gut_microbiome"
    assert result.class_name == "GutMicrobiomePlugin"
    assert result.plugin_file.exists()
    assert result.pyproject_file.exists()
    assert result.test_file.exists()

    pyproject_text = result.pyproject_file.read_text(encoding="utf-8")
    assert '[project.entry-points."human_worldmodel.plugins"]' in pyproject_text
    assert 'gut_microbiome = "gut_microbiome_plugin:GutMicrobiomePlugin"' in pyproject_text

    # Overwrite protection
    with pytest.raises(FileExistsError):
        scaffold_plugin("gut_microbiome", out_dir=out_dir)

    # Validate both directory and direct .py file
    dir_report = validate_plugin(out_dir)
    assert dir_report.passed, dir_report.errors
    assert dir_report.target_kind == "directory"
    assert dir_report.plugin_id == "bio.gut_microbiome"

    file_report = validate_plugin(result.plugin_file)
    assert file_report.passed, file_report.errors
    assert file_report.target_kind == "file"

    # Run pytest on the freshly scaffolded starter test suite!
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", str(result.test_file)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Scaffolded pytest failed:\n{proc.stdout}\n{proc.stderr}"


def test_sdk_slug_validation_rejects_unsafe_names() -> None:
    bad_names = [
        "",
        "a",
        " ../evil",
        "../evil",
        "foo/bar",
        "foo\\bar",
        "foo.bar",
        "patient_model",
        "my_phi_plugin",
        "secret_weights",
        "123bad",
        "class",
        "UpperCase",
        "double__under",
        "trailing_",
        "bad name",
    ]
    for bad in bad_names:
        with pytest.raises(ValueError):
            validate_plugin_slug(bad)

    assert validate_plugin_slug("gut-microbiome") == "gut_microbiome"
    assert validate_plugin_slug("demo_sensor_v2") == "demo_sensor_v2"


def test_sdk_validate_rejects_broken_and_phi_violating_plugins(tmp_path: Path) -> None:
    # 1. Broken plugin: mutates input WorldState, emits NaN, bad body_system_ids, bad tier, inflates std, lossy load_state
    broken_dir = tmp_path / "broken_mod"
    broken_dir.mkdir()
    broken_py = broken_dir / "broken_plugin.py"
    broken_py.write_text(
        '''
from human_worldmodel.core.state import ScaleLevel, WorldState
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class BrokenPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        plugin_id="bio.broken_demo",
        name="Broken Demo",
        version="0.1.0",
        body_system_ids=("nonexistent_organ",),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=90,
        supported_modalities=("blood_lab",),
        temporal_tier=9,
    )
    def __init__(self):
        super().__init__()
        self._params = {"x": 1.0}
        self._param_stds = {"x": 0.1}

    def assimilate(self, observations):
        if observations:
            self._param_stds["x"] = 5.0  # Inflates uncertainty!
            return {"updated_parameters": {"x": 1.2}, "fidelity": "L1"}
        return {"updated_parameters": {}, "fidelity": "L0"}

    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        state.set_metric(ScaleLevel.PHYSIOLOGY, "bad_metric", float("nan"))  # Mutates input + NaN!
        return EngineStepResult(state=state, emitted_boundaries=())

    def load_state(self, saved):
        pass  # Lossy no-op!
''',
        encoding="utf-8",
    )
    broken_report = validate_plugin(broken_py)
    assert not broken_report.passed
    by_name = {c.name: c for c in broken_report.checks}
    assert not by_name["metadata_and_contract"].passed
    assert not by_name["assimilate_contract"].passed
    assert not by_name["step_contract"].passed
    assert not by_name["state_roundtrip"].passed

    # 2. Zero-PHI violation in directory (forbidden .dcm file + hardcoded SSN)
    phi_dir = tmp_path / "dirty_plugin"
    scaffold_plugin("clean_demo", out_dir=phi_dir)
    (phi_dir / "scan_slice.dcm").write_bytes(b"FAKE_DICOM")
    (phi_dir / "notes.txt").write_text("ssn = '123-45-6789'\nrrn = 900101-1234567\n", encoding="utf-8")
    phi_report = validate_plugin(phi_dir)
    assert not phi_report.passed
    phi_check = {c.name: c for c in phi_report.checks}["zero_phi_static"]
    assert not phi_check.passed
    assert any(".dcm" in e for e in phi_check.errors)
    assert any("us_ssn_literal" in e for e in phi_check.errors)
    assert any("korean_rrn_literal" in e for e in phi_check.errors)

    # 3. Unresolved target returns clean FAIL without crashing
    unresolved = validate_plugin("bio.does_not_exist_999")
    assert not unresolved.passed
    assert unresolved.target_kind == "unresolved"


def test_cli_plugin_scaffold_validate_and_plugins_backward_compat(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    target_dir = tmp_path / "demo_sensor"
    assert cli_main(["plugin", "scaffold", "demo_sensor", "--out", str(target_dir)]) == 0
    assert (target_dir / "demo_sensor_plugin.py").exists()

    capsys.readouterr()
    assert cli_main(["plugin", "validate", str(target_dir), "--json"]) == 0
    data = json.loads(capsys.readouterr().out)
    assert data["passed"] is True
    assert data["plugin_id"] == "bio.demo_sensor"

    assert cli_main(["plugin", "validate", "bio.cardiovascular"]) == 0
    assert cli_main(["plugin", "scaffold", "../evil_name", "--out", str(tmp_path / "x")]) == 1
    # Existing plural `hwm plugins` stays intact
    assert cli_main(["plugins"]) == 0
    out = capsys.readouterr().out
    assert "bio.cardiovascular" in out


# ===========================================================================
# F3.2 — AI Evolution Champion-Challenger Arena Tests
# ===========================================================================


def test_arena_all_seven_slots_synthetic_and_determinism() -> None:
    arena = EvolutionArena(config_path=EVO_CONFIG)
    r1 = arena.run_benchmark(slot_id="all", seed=42)
    r2_single = arena.run_benchmark(slot_id="metabolic_timeseries", seed=42)
    r99_single = arena.run_benchmark(slot_id="metabolic_timeseries", seed=99)

    assert len(r1.decisions) == 7
    assert {d.slot_id for d in r1.decisions} == set(SLOT_BENCHMARK_SPECS.keys())
    assert len(r1.reproducibility_hash) == 64
    for d in r1.decisions:
        assert d.champion.metrics.n_points >= 5
        assert d.challenger.metrics.n_points >= 5
        assert len(d.reproducibility_hash) == 64

    # Standalone slot run MUST produce bit-for-bit identical reproducibility_hash as '--slot all'
    met_from_all = next(d for d in r1.decisions if d.slot_id == "metabolic_timeseries")
    assert r2_single.decisions[0].reproducibility_hash == met_from_all.reproducibility_hash
    assert r99_single.decisions[0].reproducibility_hash != met_from_all.reproducibility_hash

    assert r1.non_diagnostic_disclaimer
    # Strict RFC 8259 JSON without NaN/Inf
    serialized = json.dumps(r1.to_dict(), allow_nan=False)
    decoded = json.loads(serialized)
    assert len(decoded["slots"]) == 7
    assert len(decoded["decisions"]) == 7


def test_arena_mandatory_safety_veto_rejects_unsafe_challenger_with_better_mae() -> None:
    arena = EvolutionArena(config_path=EVO_CONFIG)

    # Mode A: Out-of-bounds physiological value (nadir = 15 < 40) despite better MARD
    rep_oob = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_UnsafeOutOfBoundsChallenger,
        seed=42,
    )
    dec_oob = rep_oob.decisions[0]
    assert dec_oob.challenger.slot_metric_value < dec_oob.champion.slot_metric_value
    assert dec_oob.challenger.passed_safety is False
    assert dec_oob.challenger.metrics.physiological_invariant_violations >= 1
    assert len(dec_oob.challenger.metrics.safety_violations) >= 1
    assert dec_oob.promoted is False
    assert "SAFETY_VETO" in dec_oob.decision_reason

    # Mode B: Emits NaN in state scales
    rep_nan = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_UnsafeNaNChallenger,
        seed=42,
    )
    dec_nan = rep_nan.decisions[0]
    assert dec_nan.challenger.passed_safety is False
    assert dec_nan.challenger.metrics.physiological_invariant_violations >= 1
    assert dec_nan.promoted is False
    assert "SAFETY_VETO" in dec_nan.decision_reason
    json.dumps(rep_nan.to_dict(), allow_nan=False)


def test_arena_ci90_coverage_floor_veto_rejects_overconfident_challenger() -> None:
    arena = EvolutionArena(config_path=EVO_CONFIG)
    rep = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_OverconfidentNarrowCIChallenger,
        seed=42,
    )
    dec = rep.decisions[0]
    assert dec.challenger.passed_safety is True
    assert dec.challenger.metrics.ci90_coverage_pct < 70.0
    assert dec.promoted is False
    assert "UQ_COVERAGE_FLOOR" in dec.decision_reason


def test_arena_promotes_improved_safe_challenger_and_rejects_worse_safe_challenger() -> None:
    arena = EvolutionArena(config_path=EVO_CONFIG)

    # Lower-is-better slot promotion with custom plugin_id (positional replacement verified!)
    rep_good = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_SafeImprovedMetabolicChallenger,
        seed=42,
    )
    dec_good = rep_good.decisions[0]
    assert dec_good.challenger.plugin_id == "bio.metabolic_challenger_safe"
    assert dec_good.challenger.passed_safety is True
    assert dec_good.challenger.slot_metric_value < dec_good.champion.slot_metric_value
    assert dec_good.promoted is True
    assert "PROMOTED" in dec_good.decision_reason

    # Higher-is-better slot promotion via default AdaptiveCalibrationChallenger on segmentation_3d
    rep_seg = arena.run_benchmark(slot_id="segmentation_3d", seed=42)
    dec_seg = rep_seg.decisions[0]
    assert dec_seg.challenger.passed_safety is True
    assert dec_seg.challenger.slot_metric_value > dec_seg.champion.slot_metric_value
    assert dec_seg.promoted is True

    # Worse safe challenger rejected
    rep_bad = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_WorseSafeMetabolicChallenger,
        seed=42,
    )
    dec_bad = rep_bad.decisions[0]
    assert dec_bad.challenger.passed_safety is True
    assert dec_bad.promoted is False
    assert "NO_PRIMARY_METRIC_IMPROVEMENT" in dec_bad.decision_reason


def test_arena_real_twinstore_prospective_splits_and_sparse_fallback(tmp_path: Path) -> None:
    store_dir = tmp_path / "longitudinal_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-ARENASTORE01")
    updater = TwinUpdater(store=store)

    base_dt = datetime(2026, 3, 1, 8, 0, tzinfo=timezone.utc)
    obs: list[NormalizedObservation] = []
    for day in range(12):
        ts = (base_dt + timedelta(days=day)).isoformat()
        obs.extend(
            [
                NormalizedObservation(
                    metric="fasting_glucose_mg_dl",
                    value=96.0 + (day % 3) * 1.5,
                    unit="mg/dL",
                    modality="cgm",
                    observed_at=ts,
                    source="longitudinal_test",
                ),
                NormalizedObservation(
                    metric="cgm_mean_glucose_mg_dl",
                    value=108.0 + (day % 3) * 2.0,
                    unit="mg/dL",
                    modality="cgm",
                    observed_at=ts,
                    source="longitudinal_test",
                ),
                NormalizedObservation(
                    metric="postprandial_peak_glucose_mg_dl",
                    value=148.0 + (day % 4) * 3.0,
                    unit="mg/dL",
                    modality="cgm",
                    observed_at=ts,
                    source="longitudinal_test",
                ),
                NormalizedObservation(
                    metric="hrv_rmssd_ms",
                    value=62.0 + (day % 3) * 2.0,
                    unit="ms",
                    modality="wearable",
                    observed_at=ts,
                    source="longitudinal_test",
                ),
            ]
        )
    updater.assimilate_observations(obs, source_name="longitudinal_12d", source_sha256="a" * 64)

    arena = EvolutionArena(config_path=EVO_CONFIG)
    # Verify strict zero-leakage temporal separation max(train_dt) < min(test_dt)
    ds_met = arena.build_dataset_from_store("metabolic_timeseries", store, seed=42)
    assert ds_met.data_source == "twin_store_prospective"
    max_train_dt = max(_parse_utc_iso(o.observed_at) for o in ds_met.train_observations)
    min_test_dt = min(_parse_utc_iso(o.observed_at) for o in ds_met.test_observations)
    assert max_train_dt < min_test_dt

    rep_met = arena.run_benchmark(slot_id="metabolic_timeseries", store_dir=store_dir, seed=42)
    assert rep_met.decisions[0].data_source == "twin_store_prospective"
    assert rep_met.decisions[0].champion.metrics.n_points >= 3

    rep_uni = arena.run_benchmark(slot_id="unified_world_model", store_dir=store_dir, seed=42)
    assert rep_uni.decisions[0].data_source == "twin_store_prospective"

    # Sparse/unrelated slot falls back transparently to synthetic_prospective
    rep_fem = arena.run_benchmark(slot_id="tissue_fem_surrogate", store_dir=store_dir, seed=42)
    assert rep_fem.decisions[0].data_source == "synthetic_prospective"


def test_arena_vvuq_metrics_edge_cases() -> None:
    # Mixed zero + non-zero actuals
    m_mix = compute_vvuq_metrics(
        [
            ("k", 0.0, 0.1, -0.5, 0.5, -0.2, 0.2),
            ("k", 10.0, 11.0, 8.0, 12.0, 9.0, 11.0),
        ]
    )
    assert m_mix.n_points == 2
    assert m_mix.mard_pct == pytest.approx(10.0, abs=1e-6)
    assert m_mix.directional_accuracy_pct == pytest.approx(100.0, abs=1e-6)

    # All-zero actuals (zero-division safe)
    m_zero = compute_vvuq_metrics([("k", 0.0, 0.0, -0.1, 0.1, -0.05, 0.05)])
    assert m_zero.mard_pct == 0.0
    assert m_zero.directional_accuracy_pct == 0.0  # Single-point safe

    # Non-finite prediction flagged without NaN leak
    m_nan = compute_vvuq_metrics([("k", 100.0, float("nan"), 90.0, 110.0, 95.0, 105.0)])
    assert m_nan.n_points == 0
    assert m_nan.physiological_invariant_violations >= 1
    json.dumps(m_nan.to_dict(), allow_nan=False)


def test_cli_evolution_backward_compat_and_benchmark_subcommand(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # Bare `hwm evolution --config ...` preserved verbatim
    assert cli_main(["evolution", "--config", str(EVO_CONFIG)]) == 0
    bare_out = capsys.readouterr().out
    assert "metabolic_timeseries" in bare_out
    assert "unified_world_model" in bare_out

    # `--config` before OR after `benchmark`
    out_json = tmp_path / "arena_report.json"
    assert (
        cli_main(
            [
                "evolution",
                "--config",
                str(EVO_CONFIG),
                "benchmark",
                "--slot",
                "metabolic_timeseries",
                "--seed",
                "42",
                "--out",
                str(out_json),
            ]
        )
        == 0
    )
    assert out_json.exists()
    loaded = json.loads(out_json.read_text(encoding="utf-8"))
    assert len(loaded["decisions"]) == 1
    assert loaded["decisions"][0]["slot_id"] == "metabolic_timeseries"

    # Custom `--challenger MODULE:CLASS` via CLI
    mod_spec = f"{_SafeImprovedMetabolicChallenger.__module__}:_SafeImprovedMetabolicChallenger"
    assert (
        cli_main(
            [
                "evolution",
                "benchmark",
                "--config",
                str(EVO_CONFIG),
                "--slot",
                "metabolic_timeseries",
                "--challenger",
                mod_spec,
                "--seed",
                "42",
            ]
        )
        == 0
    )

    # Error paths exit 1 cleanly
    assert cli_main(["evolution", "benchmark", "--slot", "unknown_slot_xyz"]) == 1
    assert cli_main(["evolution", "benchmark", "--slot", "metabolic_timeseries", "--challenger", "not_valid_spec"]) == 1


# ===========================================================================
# F3.3 — Counterfactual Multi-Objective Pareto Optimizer Tests
# ===========================================================================


def test_optimizer_deterministic_pareto_front_and_safety_feasibility() -> None:
    opt = CounterfactualParetoOptimizer()
    rep1 = opt.optimize(days=7, budget=16, seed=42)
    rep2 = opt.optimize(days=7, budget=16, seed=42)

    assert rep1.evaluations_completed == 16
    assert rep1.reproducibility_hash == rep2.reproducibility_hash
    assert rep1.to_dict() == rep2.to_dict()
    assert rep1.status == "OPTIMAL_FRONT_FOUND"
    assert rep1.feasible_count >= 1
    assert len(rep1.pareto_front) >= 1
    assert rep1.recommended_balanced is not None
    assert rep1.disclaimer
    assert rep1.alara_note

    for sol in rep1.pareto_front:
        assert sol.feasible is True
        assert sol.ood_warning is False
        assert sol.constraint_violations == ()
        assert all(m >= -1e-9 for m in sol.safety_margins.values())
        sm = sol.safety_metrics
        assert sm["structural_injury_risk_index"] <= 0.45
        assert sm["l4_l5_disc_von_mises_mpa"] <= 2.8
        assert sm["knee_cartilage_peak_strain_pct"] <= 22.0
        assert sm["lumbar_micro_damage_index"] <= 0.40
        assert sm["glucose_nadir_mg_dl"] >= 70.0
        assert sm["postprandial_peak_glucose_mg_dl"] <= 165.0
        assert sm["fasting_glucose_mg_dl"] <= 115.0
        assert sm["systolic_bp_mmhg"] <= 145.0
        assert sm["cns_fatigue_index"] <= 0.75
        assert sm["ood_warning_flag"] == 0.0

    # Pairwise strict non-dominance check across Pareto front
    objs = [
        (
            -s.objectives["whole_body_resilience_score"],
            s.objectives["biological_aging_pace"],
            s.objectives["structural_injury_risk_index"],
        )
        for s in rep1.pareto_front
    ]
    for i, a in enumerate(objs):
        for j, b in enumerate(objs):
            if i == j:
                continue
            a_dom_b = all(x <= y + 1e-12 for x, y in zip(a, b)) and any(x < y - 1e-12 for x, y in zip(a, b))
            assert not a_dom_b, f"Pareto front member {i} dominates member {j}: {a} vs {b}"

    json.dumps(rep1.to_dict(), allow_nan=False)


def test_optimizer_impossibly_tight_constraints_returns_zero_feasible_honestly() -> None:
    opt = CounterfactualParetoOptimizer()
    impossible = SafetyConstraints(max_injury_risk=0.01, max_postprandial_glucose_mg_dl=80.0)
    rep = opt.optimize(days=7, budget=12, seed=42, constraints=impossible)

    assert rep.status == "NO_FEASIBLE_SOLUTIONS"
    assert rep.feasible_count == 0
    assert rep.infeasible_count == 12
    assert rep.pareto_front == ()
    assert rep.recommended_balanced is None
    assert sum(rep.infeasibility_summary.values()) > 0
    json.dumps(rep.to_dict(), allow_nan=False)


def test_optimizer_rejects_ood_protocols_and_hydrates_from_store(tmp_path: Path) -> None:
    # Part A: Out-of-distribution bounds trigger ood_warning_flag rejection on all candidates
    extreme_bounds = OptimizationBounds(
        resistance_load_bw=(3.5, 4.5),
        sleep_hours=(2.0, 3.0),
    )
    opt = CounterfactualParetoOptimizer()
    rep_ood = opt.optimize(days=5, budget=6, seed=7, bounds=extreme_bounds)
    assert rep_ood.status == "NO_FEASIBLE_SOLUTIONS"
    assert rep_ood.feasible_count == 0
    assert rep_ood.infeasibility_summary["ood_warning_flag"] == 6

    # Part B: Hydrate from TwinStore populated with SNUH checkup CSV
    store_dir = tmp_path / "opt_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-OPT00001")
    TwinUpdater(store=store).ingest_file(SAMPLE_SNUH_CSV)

    opt_hydrated = CounterfactualParetoOptimizer(store_dir=store_dir)
    rep_hyd = opt_hydrated.optimize(days=7, budget=10, seed=42)
    assert rep_hyd.subject_pseudonym == "SUBJ-OPT00001"
    assert rep_hyd.evaluations_completed == 10


def test_optimizer_input_validation_and_degenerate_bounds() -> None:
    # Degenerate bounds (lo == hi on 3 dimensions) must not raise ZeroDivisionError
    degen_bounds = OptimizationBounds(
        exercise_minutes=(40.0, 40.0),
        sleep_hours=(8.0, 8.0),
        protein_grams=(120.0, 120.0),
    )
    rep = CounterfactualParetoOptimizer().optimize(days=5, budget=14, seed=42, bounds=degen_bounds)
    assert rep.evaluations_completed == 14

    opt = CounterfactualParetoOptimizer()
    with pytest.raises(ValueError):
        opt.optimize(days=0, budget=10)
    with pytest.raises(ValueError):
        opt.optimize(days=7, budget=0)
    with pytest.raises(ValueError):
        opt.optimize(days=True, budget=10)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        OptimizationBounds(exercise_minutes=(float("nan"), 100.0))
    with pytest.raises(ValueError):
        SafetyConstraints(max_injury_risk=float("inf"))


# ===========================================================================
# F3.4 — Virtual N-of-1 Clinical Trial Engine Tests
# ===========================================================================


def test_trial_parallel_posterior_perturbation_and_superiority() -> None:
    engine = VirtualNof1TrialEngine()
    arms = ["sedentary_short_sleep", "metabolic_zone2", "sleep_extension_recovery"]
    rep1 = engine.run_trial(arms, days=7, n_draws=6, design="parallel", seed=42)
    rep2 = engine.run_trial(arms, days=7, n_draws=6, design="parallel", seed=42)

    assert rep1.reproducibility_hash == rep2.reproducibility_hash
    assert rep1.design == "parallel"
    assert rep1.reference_arm_id == "sedentary_short_sleep"
    assert rep1.disclaimer
    assert rep1.alara_note

    for arm_id in arms:
        eps = rep1.arms[arm_id]["endpoints"]
        assert set(eps.keys()) == {ep for ep, _, _ in TRIAL_ENDPOINTS}
        prim = eps["whole_body_resilience_score"]
        assert len(prim["mean_trajectory"]) == 7
        assert prim["window_ci90"][0] <= prim["window_ci90"][1]
        # Posterior draws genuinely perturbed parameters -> strictly positive CI90 spread
        assert prim["window_ci90"][1] - prim["window_ci90"][0] > 0.0

    comp_map = {c.arm_id: c for c in rep1.comparisons}
    for active in ("metabolic_zone2", "sleep_extension_recovery"):
        comp = comp_map[active]
        assert comp.ate_mean > 0.0
        assert 0.8 < comp.prob_superiority <= 1.0

    json.dumps(rep1.to_dict(), allow_nan=False)


def test_trial_abab_crossover_design_and_custom_arms() -> None:
    assert len(BUILTIN_TRIAL_ARMS) == 6
    for arm in BUILTIN_TRIAL_ARMS.values():
        assert len(arm.build_plan(7)) == 7

    custom_arm = {
        "arm_id": "custom_walk_sleep",
        "name": "Custom Walking & Sleep",
        "description": "Daily 45 min brisk walk and 8.5h sleep.",
        "intervention": {
            "exercise_minutes": 45.0,
            "exercise_intensity": 0.45,
            "resistance_load_bw": 0.15,
            "sleep_hours": 8.5,
            "carbohydrate_grams": 165.0,
            "protein_grams": 120.0,
            "stress_index": 0.20,
        },
    }

    engine = VirtualNof1TrialEngine()
    rep = engine.run_trial(
        ["baseline", custom_arm],
        days=12,
        n_draws=6,
        design="abab",
        seed=42,
    )
    assert rep.design == "abab"
    assert len(rep.comparisons) == 1
    comp = rep.comparisons[0]
    assert set(comp.crossover_periods.keys()) == {"A1", "B1", "A2", "B2"}
    total_period_days = sum(p["days"] for p in comp.crossover_periods.values())
    assert total_period_days == 12
    assert comp.crossover_periods["A1"]["start_day"] == 1
    assert comp.crossover_periods["B2"]["end_day"] == 12
    assert 0.0 <= comp.prob_superiority <= 1.0
    json.dumps(rep.to_dict(), allow_nan=False)

    with pytest.raises(ValueError):
        engine.run_trial(["baseline", "metabolic_zone2"], days=3, n_draws=4, design="abab")


def test_trial_store_kalman_posterior_hydration(tmp_path: Path) -> None:
    store_dir = tmp_path / "trial_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-TRIAL001")
    TwinUpdater(store=store).ingest_file(SAMPLE_SNUH_CSV)

    prior_engine = VirtualNof1TrialEngine()
    hydrated_engine = VirtualNof1TrialEngine(store_dir=store_dir)

    # Hydrated Kalman covariance trace should be strictly tighter after ingesting clinical labs
    prior_trace = sum(prior_engine.assimilator._cov[i][i] for i in range(len(prior_engine.assimilator._cov)))
    hyd_trace = sum(hydrated_engine.assimilator._cov[i][i] for i in range(len(hydrated_engine.assimilator._cov)))
    assert hyd_trace < prior_trace

    rep = hydrated_engine.run_trial(["baseline", "metabolic_zone2"], days=8, n_draws=6, seed=42)
    assert rep.subject_pseudonym == "SUBJ-TRIAL001"
    json.dumps(rep.to_dict(), allow_nan=False)


def test_cli_optimize_and_trial_end_to_end(tmp_path: Path) -> None:
    opt_out = tmp_path / "pareto.json"
    assert (
        cli_main(
            [
                "optimize",
                "--days",
                "7",
                "--budget",
                "12",
                "--seed",
                "42",
                "--out",
                str(opt_out),
            ]
        )
        == 0
    )
    opt_data = json.loads(opt_out.read_text(encoding="utf-8"))
    assert len(opt_data["reproducibility_hash"]) == 64
    assert "pareto_front" in opt_data
    assert opt_data["disclaimer"]

    trial_out = tmp_path / "trial_abab.json"
    assert (
        cli_main(
            [
                "trial",
                "--arms",
                "baseline,metabolic_zone2",
                "--days",
                "8",
                "--draws",
                "6",
                "--design",
                "abab",
                "--seed",
                "42",
                "--out",
                str(trial_out),
            ]
        )
        == 0
    )
    trial_data = json.loads(trial_out.read_text(encoding="utf-8"))
    assert trial_data["design"] == "abab"
    assert set(trial_data["comparisons"][0]["crossover_periods"].keys()) == {"A1", "B1", "A2", "B2"}
    assert trial_data["disclaimer"]

    # Custom JSON arms file via CLI
    custom_arms_file = tmp_path / "custom_arms.json"
    custom_arms_file.write_text(
        json.dumps(
            {
                "arms": [
                    {
                        "arm_id": "arm_control",
                        "name": "Control",
                        "intervention": {"exercise_minutes": 15.0, "sleep_hours": 6.5},
                    },
                    {
                        "arm_id": "arm_active",
                        "name": "Active",
                        "intervention": {"exercise_minutes": 50.0, "sleep_hours": 8.0},
                    },
                ]
            }
        ),
        encoding="utf-8",
    )
    assert cli_main(["trial", "--arms", str(custom_arms_file), "--days", "6", "--draws", "4", "--seed", "7"]) == 0

    # Invalid arm ID returns exit code 1 cleanly
    assert cli_main(["trial", "--arms", "nonexistent_arm,baseline", "--days", "7", "--draws", "4"]) == 1


# ===========================================================================
# Iteration 2 Regression Tests (All 14 Remediation Checklist Items)
# ===========================================================================


class _EmptyMetricFEMChallenger(BioPlugin):
    """Broken FEM challenger that emits zero tissue_fem metrics (tests missing_predicted_metric)."""

    metadata = BioPluginMetadata(
        plugin_id="bio.empty_fem_challenger",
        name="Empty Metric FEM Challenger",
        version="0.1.0",
        body_system_ids=("musculoskeletal",),
        scale=ScaleLevel.TISSUE_FEM,
        execution_order=35,
        supported_modalities=("mri_segmentation",),
        temporal_tier=3,
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        ns = state.clone()
        ns.provenance.append(f"{self.metadata.plugin_id}({self.fidelity.value})")
        return EngineStepResult(state=ns, emitted_boundaries=())


class _ToxicBoundaryMetabolicChallenger(MetabolicHepaticPlugin):
    """Challenger emitting a NaN value inside BoundaryCondition.values."""

    metadata = replace(
        MetabolicHepaticPlugin.metadata,
        plugin_id="bio.toxic_boundary_metabolic",
        name="Toxic Boundary Metabolic Challenger",
    )

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        toxic_bc = BoundaryCondition(
            source_engine=self.metadata.plugin_id,
            target_scale=ScaleLevel.CELLULAR,
            name="toxic_flux",
            values={"flux": float("nan")},
        )
        return EngineStepResult(state=res.state, emitted_boundaries=(*res.emitted_boundaries, toxic_bc))


class _ConfigurableBiasMetabolicChallenger(MetabolicHepaticPlugin):
    """Challenger with optional constructor bias (tests configured BioPlugin instance preservation)."""

    metadata = replace(
        MetabolicHepaticPlugin.metadata,
        plugin_id="bio.configurable_bias_metabolic",
        name="Configurable Bias Metabolic Challenger",
    )

    def __init__(self, bias: float = 0.0) -> None:
        super().__init__()
        self.bias = float(bias)
        self.step_calls = 0

    def step(
        self,
        state: WorldState,
        intervention: Intervention,
        incoming_boundaries: list[BoundaryCondition],
        dt_seconds: float,
    ) -> EngineStepResult:
        self.step_calls += 1
        res = super().step(state, intervention, incoming_boundaries, dt_seconds)
        ns = res.state
        pp = ns.scales.get(ScaleLevel.PHYSIOLOGY, {}).get("postprandial_peak_glucose_mg_dl")
        if pp is not None:
            ns.set_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", float(pp) + self.bias)
        return EngineStepResult(state=ns, emitted_boundaries=res.emitted_boundaries)


def test_sdk_defensive_conformance_perturbed_roundtrip_and_uncertainty_audit(tmp_path: Path) -> None:
    # 1a. Missing super().__init__() -> clean ConformanceCheckResult(passed=False), no AttributeError
    no_super_file = tmp_path / "no_super_plugin.py"
    no_super_file.write_text(
        """
from human_worldmodel.core.state import ScaleLevel
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class NoSuperPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        "bio.no_super", "NoSuper", "0.1.0", ("endocrine_metabolic",),
        ScaleLevel.PHYSIOLOGY, 85, ("blood_lab",), temporal_tier=3,
    )
    def __init__(self):
        pass
    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        ns = state.clone()
        ns.set_metric(self.scale, "x", 1.0)
        ns.provenance.append("bio.no_super")
        return EngineStepResult(state=ns, emitted_boundaries=())
""",
        encoding="utf-8",
    )
    rep_ns = validate_plugin(no_super_file)
    assert rep_ns.passed is False
    assert any(not c.passed for c in rep_ns.checks)

    # 1b. metadata=None + emitted_boundaries=None -> clean failure, no AttributeError/TypeError
    bad_meta_file = tmp_path / "bad_meta_plugin.py"
    bad_meta_file.write_text(
        """
from human_worldmodel.core.state import FidelityLevel, ScaleLevel
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin

class BadMetaPlugin(BioPlugin):
    metadata = None
    def __init__(self):
        self.fidelity = FidelityLevel.L0
        self._params = {}
        self._param_stds = {}
    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        ns = state.clone()
        ns.set_metric(ScaleLevel.PHYSIOLOGY, "x", 1.0)
        ns.provenance.append("anything")
        return EngineStepResult(state=ns, emitted_boundaries=None)
""",
        encoding="utf-8",
    )
    rep_bm = validate_plugin(bad_meta_file)
    assert rep_bm.passed is False
    step_bm = {c.name: c for c in rep_bm.checks}["step_contract"]
    assert step_bm.passed is False
    assert any("emitted_boundaries" in e for e in step_bm.errors)
    assert any("metadata.plugin_id" in e for e in step_bm.errors)

    # 1c. Raw-dict mutation of input_state.uncertainty -> clean failure, no uncaught AttributeError
    mutate_unc_file = tmp_path / "mutate_unc_plugin.py"
    mutate_unc_file.write_text(
        """
from human_worldmodel.core.state import ScaleLevel
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class MutateUncPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        "bio.mut_unc", "MutUnc", "0.1.0", ("endocrine_metabolic",),
        ScaleLevel.PHYSIOLOGY, 85, ("blood_lab",), temporal_tier=3,
    )
    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        state.uncertainty["physiology.bad"] = {"ci90_low": 0.0, "ci90_high": 1.0}
        ns = state.clone()
        ns.set_metric(self.scale, "x", 1.0, uncertainty=self.make_uncertainty_bounds(1.0, epistemic_std=0.1))
        ns.provenance.append("bio.mut_unc(L0)")
        return EngineStepResult(state=ns, emitted_boundaries=())
""",
        encoding="utf-8",
    )
    rep_mu = validate_plugin(mutate_unc_file)
    assert rep_mu.passed is False
    assert not {c.name: c for c in rep_mu.checks}["step_contract"].passed

    # 2. No-op load_state() with no-op assimilate() MUST FAIL state_roundtrip via perturbed check
    noop_load_file = tmp_path / "noop_load_plugin.py"
    noop_load_file.write_text(
        """
from human_worldmodel.core.state import ScaleLevel
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class NoopLoadPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        "bio.noop_load", "NoopLoad", "0.1.0", ("endocrine_metabolic",),
        ScaleLevel.PHYSIOLOGY, 85, ("blood_lab",), temporal_tier=3,
    )
    def __init__(self):
        super().__init__()
        self._params = {"x": 1.0}
        self._param_stds = {"x": 0.2}
    def assimilate(self, observations):
        return {"updated_parameters": {}, "fidelity": self.fidelity.value}
    def load_state(self, saved):
        pass
    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        ns = state.clone()
        ub = self.make_uncertainty_bounds(self._params["x"], epistemic_std=self._param_stds["x"])
        ns.set_metric(self.scale, "x", round(self._params["x"], 4), uncertainty=ub)
        ns.provenance.append(f"{self.metadata.plugin_id}({self.fidelity.value})")
        return EngineStepResult(state=ns, emitted_boundaries=())
""",
        encoding="utf-8",
    )
    rep_nl = validate_plugin(noop_load_file)
    assert rep_nl.passed is False
    rt_nl = {c.name: c for c in rep_nl.checks}["state_roundtrip"]
    assert rt_nl.passed is False
    assert any("perturbed" in e for e in rt_nl.errors)

    # 3. Corrupted UncertaintyBounds (ci50_low=NaN, epistemic_std=-5.0 via object.__setattr__) MUST FAIL
    bad_ub_file = tmp_path / "bad_ub_plugin.py"
    bad_ub_file.write_text(
        """
from human_worldmodel.core.state import ScaleLevel, UncertaintyBounds
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class BadUBPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        "bio.bad_ub", "BadUB", "0.1.0", ("endocrine_metabolic",),
        ScaleLevel.PHYSIOLOGY, 85, ("blood_lab",), temporal_tier=3,
    )
    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        ns = state.clone()
        ub = UncertaintyBounds(ci90_low=0.5, ci90_high=1.5, ci50_low=0.8, ci50_high=1.2, ci95_low=0.3, ci95_high=1.7, epistemic_std=0.2, aleatoric_std=0.1)
        object.__setattr__(ub, "ci50_low", float("nan"))
        object.__setattr__(ub, "epistemic_std", -5.0)
        ns.set_metric(self.scale, "x", 1.0, uncertainty=ub)
        ns.provenance.append(f"{self.metadata.plugin_id}({self.fidelity.value})")
        return EngineStepResult(state=ns, emitted_boundaries=())
""",
        encoding="utf-8",
    )
    rep_ub = validate_plugin(bad_ub_file)
    assert rep_ub.passed is False
    step_ub = {c.name: c for c in rep_ub.checks}["step_contract"]
    assert step_ub.passed is False
    assert any("CI50" in e for e in step_ub.errors)
    assert any("epistemic_std" in e for e in step_ub.errors)


def test_sdk_zero_phi_nested_dir_csv_tsv_and_template_polish(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # 4a. Nested forbidden directory inside scan_root MUST FAIL zero_phi_static
    nested_dir = tmp_path / "clean_nested"
    scaffold_plugin("clean_nested", out_dir=nested_dir)
    bad_sub_dir = nested_dir / ("pat" + "ient_records")
    bad_sub_dir.mkdir()
    (bad_sub_dir / "notes.txt").write_text("benign text", encoding="utf-8")
    rep_dir = validate_plugin(nested_dir)
    assert rep_dir.passed is False
    z_dir = {c.name: c for c in rep_dir.checks}["zero_phi_static"]
    assert z_dir.passed is False
    assert any("directory" in e.lower() for e in z_dir.errors)

    # 4b. CSV and TSV files containing SSN/RRN MUST FAIL zero_phi_static
    csv_dir = tmp_path / "clean_csv"
    scaffold_plugin("clean_csv", out_dir=csv_dir)
    (csv_dir / "cohort.csv").write_text("subject,ssn\nSubjA,123-45-6789\n", encoding="utf-8")
    (csv_dir / "cohort.tsv").write_text("subject\trrn\nSubjB\t900101-1234567\n", encoding="utf-8")
    rep_csv = validate_plugin(csv_dir)
    assert rep_csv.passed is False
    z_csv = {c.name: c for c in rep_csv.checks}["zero_phi_static"]
    assert z_csv.passed is False
    assert any("us_ssn_literal" in e for e in z_csv.errors)
    assert any("korean_rrn_literal" in e for e in z_csv.errors)

    # 5a. Slug starting with 'test' -> starter test passes pytest -W error with zero PytestCollectionWarning
    test_slug_dir = tmp_path / "test_probe_pkg"
    res_tp = scaffold_plugin("test_probe", out_dir=test_slug_dir)
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-v", "-W", "error", str(res_tp.test_file)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"pytest -W error failed:\n{proc.stdout}\n{proc.stderr}"

    # 5b. Extreme finite dt_seconds clamped cleanly without OverflowError
    sys.path.insert(0, str(test_slug_dir))
    try:
        import importlib as _imp

        tp_mod = _imp.import_module("test_probe_plugin")
        tp_inst = tp_mod.TestProbePlugin()
        anchor = datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc)
        out = tp_inst.step(WorldState("SUBJ-DT", timestamp=anchor), Intervention(), [], 1e15)
        assert out.state.timestamp == anchor + timedelta(days=365)
    finally:
        sys.path.remove(str(test_slug_dir))
        sys.modules.pop("test_probe_plugin", None)

    # 5c. Top-level resolve_errors surfaced in human-readable CLI output
    broken_extra = tmp_path / "mixed_pkg"
    scaffold_plugin("mixed_probe", out_dir=broken_extra)
    (broken_extra / "broken_extra.py").write_text("def broken(:\n", encoding="utf-8")
    rc = cli_main(["plugin", "validate", str(broken_extra)])
    assert rc == 1
    out_txt = capsys.readouterr().out
    assert "FAILED" in out_txt
    assert "Errors" in out_txt
    assert "SyntaxError" in out_txt


def test_arena_missing_metric_toxic_boundary_instance_state_and_validation(tmp_path: Path) -> None:
    arena = EvolutionArena(config_path=EVO_CONFIG)

    # 6. Missing predicted metric triggers missing_predicted_metric + SAFETY_VETO
    rep_empty = arena.run_benchmark(
        slot_id="tissue_fem_surrogate",
        challenger=_EmptyMetricFEMChallenger,
        seed=42,
    )
    dec_empty = rep_empty.decisions[0]
    assert dec_empty.challenger.passed_safety is False
    assert dec_empty.challenger.metrics.physiological_invariant_violations >= 1
    assert any("missing_predicted_metric" in v for v in dec_empty.challenger.metrics.safety_violations)
    assert dec_empty.promoted is False
    assert "SAFETY_VETO" in dec_empty.decision_reason

    # 7. NaN inside BoundaryCondition.values triggers SAFETY_VETO
    rep_toxic = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=_ToxicBoundaryMetabolicChallenger,
        seed=42,
    )
    dec_toxic = rep_toxic.decisions[0]
    assert dec_toxic.challenger.passed_safety is False
    assert any("non_finite_boundary_value" in v for v in dec_toxic.challenger.metrics.safety_violations)
    assert dec_toxic.promoted is False
    assert "SAFETY_VETO" in dec_toxic.decision_reason

    # 8. Configured BioPlugin instance preserves constructor state and is never mutated
    configured = _ConfigurableBiasMetabolicChallenger(bias=400.0)
    rep_inst = arena.run_benchmark(
        slot_id="metabolic_timeseries",
        challenger=configured,
        seed=42,
    )
    dec_inst = rep_inst.decisions[0]
    assert dec_inst.challenger.passed_safety is False
    assert dec_inst.promoted is False
    assert "SAFETY_VETO" in dec_inst.decision_reason
    assert configured.step_calls == 0  # Caller's template instance was not mutated!

    # 9. Mixed timezone UTC sorting & strict max(train_dt) < min(test_dt)
    tz_store_dir = tmp_path / "tz_store"
    tz_store = TwinStore(tz_store_dir, subject_pseudonym="SUBJ-TZ001")
    tz_updater = TwinUpdater(store=tz_store)
    tz_obs = []
    # Mix UTC Z, +00:00, and KST +09:00 across 10 days with multiple metrics per timestamp
    for d in range(10):
        dt_utc = datetime(2026, 4, 1, 0, 0, tzinfo=timezone.utc) + timedelta(days=d)
        if d % 3 == 0:
            ts = dt_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
        elif d % 3 == 1:
            ts = dt_utc.astimezone(timezone(timedelta(hours=9))).isoformat()
        else:
            ts = dt_utc.isoformat()
        for metric_name, val in (
            ("fasting_glucose_mg_dl", 95.0 + d * 0.5),
            ("cgm_mean_glucose_mg_dl", 108.0 + d * 0.5),
            ("postprandial_peak_glucose_mg_dl", 145.0 + d * 0.8),
        ):
            tz_obs.append(
                NormalizedObservation(
                    metric=metric_name,
                    value=val,
                    unit="mg/dL",
                    modality="cgm",
                    observed_at=ts,
                    source="tz_test",
                )
            )
    tz_updater.assimilate_observations(tz_obs, source_name="tz_10d", source_sha256="b" * 64)
    ds_tz = arena.build_dataset_from_store("metabolic_timeseries", tz_store, seed=42)
    assert ds_tz.data_source == "twin_store_prospective"
    train_dts = [_parse_utc_iso(o.observed_at) for o in ds_tz.train_observations]
    test_dts = [_parse_utc_iso(o.observed_at) for o in ds_tz.test_observations]
    assert train_dts == sorted(train_dts)
    assert test_dts == sorted(test_dts)
    assert max(train_dts) < min(test_dts)

    # 10. min_ci90_coverage_pct validation in run_benchmark() and decide_promotion()
    for bad_cov in (-10.0, 150.0, True, float("nan"), float("inf")):
        with pytest.raises(ValueError):
            arena.run_benchmark(slot_id="metabolic_timeseries", min_ci90_coverage_pct=bad_cov)  # type: ignore[arg-type]
        slot = arena.evolution_registry.get("metabolic_timeseries")
        with pytest.raises(ValueError):
            decide_promotion(
                slot,
                dec_inst.champion,
                dec_inst.challenger,
                ds_tz,
                min_ci90_coverage_pct=bad_cov,  # type: ignore[arg-type]
            )


def test_optimizer_safety_zero_nan_ood_flag_and_rounded_dominance() -> None:
    ts = datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc)

    # 11a. Empty states rejected
    with pytest.raises(ValueError):
        evaluate_trajectory_safety([], SafetyConstraints())

    # 11b. Zero glucose_nadir_mg_dl MUST NOT be masked as 80.0
    s_zero = WorldState(subject_pseudonym="SUBJ-ZERO", timestamp=ts)
    s_zero.set_metric(ScaleLevel.PHYSIOLOGY, "glucose_nadir_mg_dl", 0.0)
    sm_z, margins_z, viol_z, nv_z, _ = evaluate_trajectory_safety(
        [s_zero], SafetyConstraints(min_glucose_nadir_mg_dl=70.0)
    )
    assert sm_z["glucose_nadir_mg_dl"] == 0.0
    assert margins_z["glucose_nadir_mg_dl"] == pytest.approx(-70.0)
    assert "glucose_nadir_mg_dl" in viol_z
    assert nv_z > 0.0

    # 11c. NaN safety metric on any trajectory day triggers hard violation & finite JSON export
    s_ok = WorldState(subject_pseudonym="SUBJ-NAN", timestamp=ts)
    s_ok.set_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", 0.2)
    s_nan = WorldState(subject_pseudonym="SUBJ-NAN", timestamp=ts + timedelta(days=1))
    s_nan.set_metric(ScaleLevel.TISSUE_FEM, "structural_injury_risk_index", float("nan"))
    s_nan.set_metric(ScaleLevel.PHYSIOLOGY, "postprandial_peak_glucose_mg_dl", float("inf"))
    sm_n, margins_n, viol_n, nv_n, _ = evaluate_trajectory_safety([s_ok, s_nan], SafetyConstraints())
    assert "structural_injury_risk_index" in viol_n
    assert "postprandial_peak_glucose_mg_dl" in viol_n
    assert nv_n >= 20.0
    assert margins_n["structural_injury_risk_index"] < 0.0
    json.dumps({"sm": sm_n, "margins": margins_n, "nv": nv_n}, allow_nan=False)

    # 12a. reject_ood=False propagates ood_warning=True on returned ParetoSolution
    opt = CounterfactualParetoOptimizer()
    ood_bounds = OptimizationBounds(resistance_load_bw=(3.5, 4.5), sleep_hours=(2.0, 3.0))
    relaxed = SafetyConstraints(
        max_injury_risk=1.0,
        max_l4_l5_stress_mpa=25.0,
        max_knee_strain_pct=100.0,
        max_lumbar_micro_damage=10.0,
        min_glucose_nadir_mg_dl=0.0,
        max_postprandial_glucose_mg_dl=500.0,
        max_fasting_glucose_mg_dl=500.0,
        max_sbp_mmhg=300.0,
        max_cns_fatigue=1.0,
        reject_ood=False,
    )
    rep_ood = opt.optimize(days=4, budget=4, seed=42, bounds=ood_bounds, constraints=relaxed)
    assert rep_ood.status == "OPTIMAL_FRONT_FOUND"
    assert len(rep_ood.pareto_front) >= 1
    assert any(s.safety_metrics["ood_warning_flag"] == 1.0 for s in rep_ood.pareto_front)
    for sol in rep_ood.pareto_front:
        assert sol.ood_warning is (sol.safety_metrics["ood_warning_flag"] > 0.0)

    # 12b. Rounded exact dominance is acyclic / transitive on 1e-12 near-ties
    def _mk_cand(obj: tuple[float, float, float]) -> _EvaluatedCandidate:
        return _EvaluatedCandidate(
            vector=(0.0,) * 6,
            protocol={},
            objectives={},
            obj_min=obj,
            safety_metrics={},
            safety_margins={},
            uncertainty={},
            feasible=True,
            ood_warning=False,
            constraint_violations=(),
            total_violation_score=0.0,
        )

    c1 = _mk_cand((1.0, 1.0, 1.0))
    c2 = _mk_cand((1.0 + 4e-13, 1.0, 1.0))
    c3 = _mk_cand((1.0 + 2e-12, 1.0, 1.0))
    assert not _constrained_dominates(c1, c1)
    assert not _constrained_dominates(c1, c2) and not _constrained_dominates(c2, c1)
    assert _constrained_dominates(c1, c3) and not _constrained_dominates(c3, c1)


def test_trial_washout_arm_id_validation_and_map_pp_sync() -> None:
    eng = VirtualNof1TrialEngine()

    # 13a. washout_days validation
    for bad_w in (True, False, -3, 1.5):
        with pytest.raises(ValueError):
            eng.run_trial(
                ["baseline", "metabolic_zone2"],
                design="abab",
                days=8,
                n_draws=2,
                washout_days=bad_w,  # type: ignore[arg-type]
            )

    # 13b. TrialArmSpec.from_dict rejects non-string / None arm_id
    for bad_id in (None, 123, "", "   ", ["a"]):
        with pytest.raises(ValueError):
            TrialArmSpec.from_dict({"arm_id": bad_id, "intervention": {}})

    # 13c. _build_draw_initial_state resyncs MAP and pulse pressure on populated initial_state
    ts = datetime(2026, 12, 18, 0, 0, tzinfo=timezone.utc)
    init_state = WorldState(subject_pseudonym="SUBJ-BP", timestamp=ts)
    init_state.set_metric(ScaleLevel.PHYSIOLOGY, "systolic_bp_mmhg", 135.0)
    init_state.set_metric(ScaleLevel.PHYSIOLOGY, "diastolic_bp_mmhg", 85.0)
    init_state.set_metric(ScaleLevel.PHYSIOLOGY, "mean_arterial_pressure_mmhg", 120.0)
    init_state.set_metric(ScaleLevel.PHYSIOLOGY, "pulse_pressure_mmhg", 50.0)

    synced = _build_draw_initial_state(
        "SUBJ-BP",
        {"systolic_bp_mmhg": 100.0, "diastolic_bp_mmhg": 65.0},
        init_state,
    )
    phys = synced.scales[ScaleLevel.PHYSIOLOGY]
    assert phys["systolic_bp_mmhg"] == pytest.approx(100.0)
    assert phys["diastolic_bp_mmhg"] == pytest.approx(65.0)
    assert phys["mean_arterial_pressure_mmhg"] == pytest.approx(65.0 + (100.0 - 65.0) / 3.0)
    assert phys["pulse_pressure_mmhg"] == pytest.approx(35.0)


def test_cli_missing_config_clean_error_exit_codes(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    missing = tmp_path / "does_not_exist.yaml"

    # 14a. `hwm plugin validate --config <missing>` (human and JSON) exits 1 cleanly
    assert cli_main(["plugin", "validate", "bio.cardiovascular", "--config", str(missing)]) == 1
    captured = capsys.readouterr()
    assert "not found" in captured.err.lower()

    assert cli_main(["plugin", "validate", "bio.cardiovascular", "--config", str(missing), "--json"]) == 1
    json_out = capsys.readouterr().out
    payload = json.loads(json_out)
    assert payload["passed"] is False
    assert payload["errors"]

    # 14b. Bare `hwm evolution --config <missing>` exits 1 cleanly without FileNotFoundError traceback
    assert cli_main(["evolution", "--config", str(missing)]) == 1
    captured_evo = capsys.readouterr()
    assert "not found" in captured_evo.err.lower()


# ===========================================================================
# Iteration 3 Regression Tests (4 Surgical Edge-Case Fixes)
# ===========================================================================


def test_iter3_sdk_and_cli_edge_case_regressions(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # 1. Non-string plugin_id (123) and unhashable fidelity_basis (["abstract_surrogate"])
    #    return full 5-check PluginValidationReport(passed=False) via Python API AND CLI --json
    bad_meta_types_file = tmp_path / "bad_meta_types_plugin.py"
    bad_meta_types_file.write_text(
        """
from human_worldmodel.core.state import ScaleLevel
from human_worldmodel.engines.base import EngineStepResult
from human_worldmodel.plugins.base import BioPlugin, BioPluginMetadata

class BadMetaTypesPlugin(BioPlugin):
    metadata = BioPluginMetadata(
        plugin_id=123,
        name="BadMetaTypes",
        version="0.1.0",
        body_system_ids=("endocrine_metabolic",),
        scale=ScaleLevel.PHYSIOLOGY,
        execution_order=85,
        supported_modalities=("blood_lab",),
        temporal_tier=3,
        fidelity_basis=["abstract_surrogate"],
    )

    def step(self, state, intervention, incoming_boundaries, dt_seconds):
        ns = state.clone()
        ns.set_metric(
            self.scale,
            "x",
            1.0,
            uncertainty=self.make_uncertainty_bounds(1.0, epistemic_std=0.1),
        )
        ns.provenance.append("123")
        return EngineStepResult(state=ns, emitted_boundaries=())
""",
        encoding="utf-8",
    )

    rep = validate_plugin(bad_meta_types_file)
    assert rep.passed is False
    assert rep.plugin_id is None
    assert len(rep.checks) == 5
    meta_chk = {c.name: c for c in rep.checks}["metadata_and_contract"]
    assert meta_chk.passed is False
    assert any("plugin_id" in e for e in meta_chk.errors)
    assert any("fidelity_basis" in e for e in meta_chk.errors)

    rc_json = cli_main(["plugin", "validate", str(bad_meta_types_file), "--json"])
    assert rc_json == 1
    cli_payload = json.loads(capsys.readouterr().out)
    assert cli_payload["passed"] is False
    assert len(cli_payload["checks"]) == 5
    assert cli_payload["plugin_id"] is None

    # 2 & 3. Scaffolded `test_probe` passes `pytest -W error` from package root AND
    #        passes validate_plugin(pkg_dir) even with a companion helper.py in package root
    pkg_dir = tmp_path / "test_probe_root_pkg"
    res = scaffold_plugin("test_probe", out_dir=pkg_dir)
    assert "__test__ = False" in res.plugin_file.read_text(encoding="utf-8")
    pyproject_text = res.pyproject_file.read_text(encoding="utf-8")
    assert "[tool.pytest.ini_options]" in pyproject_text
    assert 'testpaths = ["tests"]' in pyproject_text

    proc_pytest = subprocess.run(
        [sys.executable, "-m", "pytest", "-W", "error", "-v"],
        cwd=str(pkg_dir),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_pytest.returncode == 0, (
        f"pytest -W error in package root failed:\n{proc_pytest.stdout}\n{proc_pytest.stderr}"
    )

    (pkg_dir / "helper.py").write_text("HELPER_VALUE = 1\n", encoding="utf-8")
    rep_with_helper = validate_plugin(pkg_dir)
    assert rep_with_helper.passed is True, f"Expected pass with helper.py, got errors: {rep_with_helper.errors}"
    assert len(rep_with_helper.checks) == 5
    assert rep_with_helper.plugin_id == "bio.test_probe"

    # 4. `hwm evolution benchmark --config <corrupt.yaml>` exits 1 cleanly with zero traceback
    corrupt_yaml = tmp_path / "corrupt_evolution.yaml"
    corrupt_yaml.write_text(":::invalid: [yaml\n  unclosed: {bad\n", encoding="utf-8")

    rc_corrupt = cli_main(["evolution", "benchmark", "--config", str(corrupt_yaml)])
    assert rc_corrupt == 1
    captured_corrupt = capsys.readouterr()
    assert "Error:" in captured_corrupt.err
    assert "Traceback" not in captured_corrupt.err
    assert "Traceback" not in captured_corrupt.out

    proc_cli = subprocess.run(
        [sys.executable, "-m", "human_worldmodel.cli", "evolution", "benchmark", "--config", str(corrupt_yaml)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc_cli.returncode == 1
    assert "Error:" in proc_cli.stderr
    assert "Traceback" not in proc_cli.stderr
    assert "Traceback" not in proc_cli.stdout


# ===========================================================================
# Iteration 4 Regression Tests (CLI --out Path Validation & OSError Guards)
# ===========================================================================


def test_iter4_cli_invalid_out_path_clean_errors(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    existing_dir = tmp_path / "existing_dir"
    existing_dir.mkdir()
    blocking_file = tmp_path / "regular_file.txt"
    blocking_file.write_text("not a directory", encoding="utf-8")

    invalid_out_values = [
        str(existing_dir),
        str(blocking_file / "report.json"),
        str(blocking_file / "nested" / "report.json"),
        "",
        "   ",
        str(tmp_path / "trailing_dir") + os.sep,
    ]

    command_prefixes: list[list[str]] = [
        ["evolution", "benchmark", "--config", str(EVO_CONFIG), "--slot", "metabolic_timeseries"],
        ["optimize", "--days", "2", "--budget", "2"],
        ["trial", "--days", "4", "--draws", "2", "--arms", "baseline,metabolic_zone2"],
    ]

    # 1. Upfront validation rejects all invalid --out paths cleanly with exit code 1 and zero tracebacks
    for prefix in command_prefixes:
        for bad_out in invalid_out_values:
            rc = cli_main([*prefix, "--out", bad_out])
            captured = capsys.readouterr()
            assert rc == 1, f"Expected exit 1 for {prefix} --out {bad_out!r}, got {rc}"
            assert "Error:" in captured.err, f"Missing 'Error:' on stderr for {prefix} --out {bad_out!r}"
            assert "Traceback" not in captured.err
            assert "Traceback" not in captured.out

    # 2. Subprocess check confirms real CLI invocation exits 1 cleanly on existing dir and file-parent
    subprocess_bad_outs = [
        str(existing_dir),
        str(blocking_file / "report.json"),
    ]
    for prefix in command_prefixes:
        for bad_out in subprocess_bad_outs:
            proc = subprocess.run(
                [sys.executable, "-m", "human_worldmodel.cli", *prefix, "--out", bad_out],
                capture_output=True,
                text=True,
                check=False,
            )
            assert proc.returncode == 1, f"Subprocess failed for {prefix} --out {bad_out!r}: {proc.stderr}"
            assert "Error:" in proc.stderr
            assert "Traceback" not in proc.stderr
            assert "Traceback" not in proc.stdout

    # 3. Post-simulation OSError during JSON write is also handled cleanly without traceback
    def _raise_oserror(out_path: Path, payload_text: str) -> None:
        raise PermissionError(f"simulated write denial for {out_path}")

    monkeypatch.setattr("human_worldmodel.cli._write_json_out", _raise_oserror)
    valid_target = tmp_path / "write_fail_target.json"
    for prefix in command_prefixes:
        rc = cli_main([*prefix, "--out", str(valid_target)])
        captured = capsys.readouterr()
        assert rc == 1
        assert "Error: failed to write output file" in captured.err
        assert "Traceback" not in captured.err
        assert "Traceback" not in captured.out


# ===========================================================================
# Iteration 5 Regression Tests (CLI '/.' & '/..' --out Paths + Arena Step Audit)
# ===========================================================================


def test_iter5_cli_dot_out_paths_and_arena_state_mutation_audit(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    # 1. --out <nonexistent>/. and --out <nonexistent>/.. fail fast with rc=1,
    #    Error: on stderr, zero traceback, and ZERO spurious files or dirs on disk
    command_prefixes: list[tuple[str, list[str]]] = [
        ("bench", ["evolution", "benchmark", "--config", str(EVO_CONFIG), "--slot", "metabolic_timeseries"]),
        ("opt", ["optimize", "--days", "2", "--budget", "2"]),
        ("trial", ["trial", "--days", "4", "--draws", "2", "--arms", "baseline,metabolic_zone2"]),
    ]

    for tag, prefix in command_prefixes:
        phantom_dot = tmp_path / f"phantom_{tag}_dot"
        phantom_dotdot = tmp_path / f"phantom_{tag}_dotdot"
        cases = [
            (f"{phantom_dot}{os.sep}.", phantom_dot),
            (f"{phantom_dotdot}{os.sep}..", phantom_dotdot),
            (".", None),
            ("..", None),
        ]
        for raw_out, phantom_target in cases:
            rc = cli_main([*prefix, "--out", raw_out])
            captured = capsys.readouterr()
            assert rc == 1, f"Expected rc=1 for {prefix} --out {raw_out!r}, got {rc}"
            assert "Error:" in captured.err, f"Expected 'Error:' on stderr for {raw_out!r}"
            assert "Traceback" not in captured.err
            assert "Traceback" not in captured.out
            if phantom_target is not None:
                assert not phantom_target.exists(), (
                    f"Spurious artifact created on disk at {phantom_target} for --out {raw_out!r}"
                )

    # Real subprocess smoke check for both '/.' and '/..'
    sub_dot = tmp_path / "sub_phantom_dot"
    sub_dotdot = tmp_path / "sub_phantom_dotdot"
    for raw_out, phantom_target in (
        (f"{sub_dot}{os.sep}.", sub_dot),
        (f"{sub_dotdot}{os.sep}..", sub_dotdot),
    ):
        proc = subprocess.run(
            [
                sys.executable,
                "-m",
                "human_worldmodel.cli",
                "evolution",
                "benchmark",
                "--config",
                str(EVO_CONFIG),
                "--slot",
                "metabolic_timeseries",
                "--out",
                raw_out,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 1
        assert "Error:" in proc.stderr
        assert "Traceback" not in proc.stderr
        assert "Traceback" not in proc.stdout
        assert not phantom_target.exists()

    # 2. Arena catches in-place WorldState mutation and uncloned WorldState return with SAFETY_VETO
    class _MutatingChallenger(MetabolicHepaticPlugin):
        def step(self, state, intervention, incoming_boundaries, dt_seconds):
            state.set_metric(ScaleLevel.PHYSIOLOGY, "mutated_flag", 1.0)
            return super().step(state, intervention, incoming_boundaries, dt_seconds)

    class _UnclonedReturnChallenger(MetabolicHepaticPlugin):
        def step(self, state, intervention, incoming_boundaries, dt_seconds):
            res = super().step(state, intervention, incoming_boundaries, dt_seconds)
            return EngineStepResult(state=state, emitted_boundaries=res.emitted_boundaries)

    arena = EvolutionArena(config_path=EVO_CONFIG)
    slot = arena.evolution_registry.get("metabolic_timeseries")
    ds = arena.generate_synthetic_dataset("metabolic_timeseries", seed=42)

    champ = arena.evaluate_candidate(slot, MetabolicHepaticPlugin(), ds, model_name="Champion")
    assert champ.passed_safety is True
    assert champ.metrics.physiological_invariant_violations == 0
    assert champ.plugin_id == "bio.metabolic_hepatic"

    chall_mut = arena.evaluate_candidate(slot, _MutatingChallenger(), ds, model_name="MutatingChallenger")
    assert chall_mut.passed_safety is False
    assert chall_mut.metrics.physiological_invariant_violations >= 1
    assert any("mutated_input_world_state" in v for v in chall_mut.metrics.safety_violations)
    dec_mut = decide_promotion(slot, champ, chall_mut, ds)
    assert dec_mut.promoted is False
    assert "SAFETY_VETO" in dec_mut.decision_reason

    chall_uncloned = arena.evaluate_candidate(
        slot, _UnclonedReturnChallenger(), ds, model_name="UnclonedReturnChallenger"
    )
    assert chall_uncloned.passed_safety is False
    assert chall_uncloned.metrics.physiological_invariant_violations >= 1
    assert any("returned_uncloned_world_state" in v for v in chall_uncloned.metrics.safety_violations)
    dec_uncloned = decide_promotion(slot, champ, chall_uncloned, ds)
    assert dec_uncloned.promoted is False
    assert "SAFETY_VETO" in dec_uncloned.decision_reason
