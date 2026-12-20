"""Tier 5 Adversarial Hardening Regression Suite (Milestone M6 Phase 2).

Covers all 24 confirmed white-box adversarial findings across:
- TwinStore corruption, SQLite/JSON parity, reconciliation, concurrency, and symlink Zero-PHI guards
- Imaging/NIfTI, Normalizer, FHIR, OMOP, and CGM ingestion numerical/crash hardening
- BioPlugin Bayesian assimilation monotonicity, OOD surrogate overflow, boundary clamping,
  numerics/Kalman/Drift/Orchestrator/Arena edge cases, and Plugin SDK symlink scanning
- Studio3D provenance Zero-PHI stripping, HTTP framing/smuggling & NUL assimilation guards,
  Unicode NEL round-tripping, Zero-CDN srcset/WebSocket blocking, WebGL2/JS mesh/math/app/scene
  defensive guards, Dashboard format & axis-domain fixes, and cross-command CLI error hygiene
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import socket
import struct
import subprocess
import sys
import threading
import urllib.error
import urllib.request

import pytest

from human_worldmodel.core.state import BoundaryCondition, Intervention, ScaleLevel, WorldState
from human_worldmodel.coupling.assimilation import DriftDetector, KalmanBayesianAssimilator
from human_worldmodel.coupling.numerics import mat_symmetrize, rk4_integrate
from human_worldmodel.coupling.orchestrator import MultiscaleOrchestrator
from human_worldmodel.dashboard.generator import build_dashboard_html, build_dashboard_payload
from human_worldmodel.evolution.arena import EvolutionArena, compute_vvuq_metrics
from human_worldmodel.ingestion.cgm_adapter import CGMReading, load_cgm_csv, summarize_cgm_readings
from human_worldmodel.ingestion.fhir_loader import load_fhir_observations
from human_worldmodel.ingestion.imaging_adapter import (
    parse_nifti1_header,
    volumetric_structures_to_observations,
)
from human_worldmodel.ingestion.omop_adapter import parse_omop_measurement_rows
from human_worldmodel.plugins.base import NormalizedObservation
from human_worldmodel.plugins.genomics_cellular import GenomicsVirtualCellPlugin
from human_worldmodel.plugins.imaging_anatomy import ImagingAnatomyPlugin
from human_worldmodel.plugins.metabolic_hepatic import MetabolicHepaticPlugin
from human_worldmodel.plugins.musculoskeletal_fem import MusculoskeletalBiomechanicsPlugin
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.plugins.sdk import _check_zero_phi_static, scaffold_plugin, validate_plugin
from human_worldmodel.plugins.worldmodel_surrogate import AIWorldModelSurrogatePlugin
from human_worldmodel.studio3d.bundle import (
    build_studio_html,
    serialize_embedded_json,
    verify_zero_cdn_html,
)
from human_worldmodel.studio3d.payload import build_studio_payload, sanitize_provenance_entry
from human_worldmodel.studio3d.server import create_studio_server
from human_worldmodel.twin.normalizer import UniversalDataNormalizer
from human_worldmodel.twin.store import TwinStore

REPO_ROOT = Path(__file__).resolve().parents[1]
STUDIO_ASSETS = REPO_ROOT / "src" / "human_worldmodel" / "studio3d" / "assets"
DASHBOARD_ASSETS = REPO_ROOT / "src" / "human_worldmodel" / "dashboard" / "assets"


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "human_worldmodel.cli", *args],
        capture_output=True,
        text=True,
        check=False,
        cwd=str(REPO_ROOT),
    )


def _http_json(url: str, *, method: str = "GET", body: dict | None = None) -> tuple[int, dict[str, str], dict]:
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, dict(resp.headers.items()), json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        return err.code, dict(err.headers.items()), json.loads(raw)


def _make_nifti1_header(*, vox_offset: float = 352.0, shape: tuple[int, int, int] = (2, 2, 2)) -> bytes:
    buf = bytearray(348)
    struct.pack_into("<i", buf, 0, 348)
    struct.pack_into("<8h", buf, 40, 3, shape[0], shape[1], shape[2], 1, 1, 1, 1)
    struct.pack_into("<h", buf, 70, 2)  # UINT8
    struct.pack_into("<h", buf, 72, 8)
    struct.pack_into("<8f", buf, 76, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0, 0.0, 0.0)
    struct.pack_into("<f", buf, 108, vox_offset)
    struct.pack_into("<f", buf, 112, 1.0)
    struct.pack_into("<f", buf, 116, 0.0)
    struct.pack_into("4s", buf, 344, b"n+1\x00")
    return bytes(buf)


# =====================================================================
# A. Core, TwinStore, Ingestion, Solvers, Assimilation & SDK (C1 GAP-01..12)
# =====================================================================


def test_m1_1_twinstore_rejects_non_object_json_root_and_cli_validate_clean(tmp_path: Path) -> None:
    """C1 GAP-01 (M1-1): Non-dict JSON roots in twin_state.json raise ValueError; CLI validate exits 1 cleanly."""
    for idx, bad_json in enumerate(("[1, 2, 3]", '"hello"', "42", "true", "null")):
        store_dir = tmp_path / f"bad_root_{idx}"
        store_dir.mkdir()
        (store_dir / "twin_state.json").write_text(bad_json, encoding="utf-8")

        with pytest.raises(ValueError, match="expected JSON object"):
            TwinStore(store_dir)

        proc = _run_cli("store", "validate", "--store", str(store_dir), "--json")
        assert proc.returncode == 1
        assert "Traceback" not in proc.stderr
        parsed = json.loads(proc.stdout)
        assert parsed["valid"] is False
        assert parsed["errors"]


def test_m1_2_twinstore_negative_and_zero_limit_sqlite_json_parity(tmp_path: Path) -> None:
    """C1 GAP-02 (M1-2): limit <= 0 returns [] in both SQLite and JSON stores; bool limit raises ValueError."""
    store_dir = tmp_path / "limit_parity"
    store = TwinStore(store_dir)
    obs = [
        NormalizedObservation("fasting_glucose_mg_dl", 92.0, "mg/dL", "blood_lab", "2026-01-01T08:00:00Z", "a.csv"),
        NormalizedObservation("fasting_glucose_mg_dl", 96.0, "mg/dL", "blood_lab", "2026-01-02T08:00:00Z", "a.csv"),
    ]
    store.append_observations(obs, source_name="a.csv", source_sha256="a" * 64)
    store.record_vvuq_residual("2026-01-01T08:00:00Z", "fasting_glucose_mg_dl", 90.0, 92.0)
    store.record_vvuq_residual("2026-01-02T08:00:00Z", "fasting_glucose_mg_dl", 93.0, 96.0)
    ws1 = WorldState(subject_pseudonym=store.subject_pseudonym, timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc))
    ws2 = WorldState(subject_pseudonym=store.subject_pseudonym, timestamp=datetime(2026, 1, 2, tzinfo=timezone.utc))
    store.append_world_state(ws1)
    store.append_world_state(ws2)
    store.save()

    for bad_lim in (-1, -100, 0):
        assert store.query_observations(limit=bad_lim) == []
        assert store.query_vvuq_residuals(limit=bad_lim) == []
        assert store.query_state_history(limit=bad_lim) == []

    for bool_lim in (True, False):
        with pytest.raises(ValueError):
            store.query_observations(limit=bool_lim)
        with pytest.raises(ValueError):
            store.query_vvuq_residuals(limit=bool_lim)
        with pytest.raises(ValueError):
            store.query_state_history(limit=bool_lim)

    # JSON-only fallback parity
    store.db_file.unlink()
    for bad_lim in (-1, 0):
        assert store.query_observations(limit=bad_lim) == []
        assert store.query_vvuq_residuals(limit=bad_lim) == []
        assert store.query_state_history(limit=bad_lim) == []


def test_m1_3_twinstore_reconcile_prefers_newer_sqlite_world_state(tmp_path: Path) -> None:
    """C1 GAP-03 (M1-3): Newer SQLite world_state wins over stale JSON; newer JSON is preserved."""
    store_dir = tmp_path / "reconcile_store"
    st = TwinStore(store_dir)
    ws1 = WorldState(subject_pseudonym=st.subject_pseudonym, timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc))
    ws1.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 90.0)
    st.append_world_state(ws1)
    st.save()

    ws2 = WorldState(subject_pseudonym=st.subject_pseudonym, timestamp=datetime(2026, 1, 10, tzinfo=timezone.utc))
    ws2.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 112.0)
    st.append_world_state(ws2)  # Intentionally no save()

    reloaded = TwinStore(store_dir)
    latest = reloaded.data["latest_world_state"]
    assert latest["timestamp"].startswith("2026-01-10")
    assert latest["scales"]["physiology"]["fasting_glucose_mg_dl"] == pytest.approx(112.0)

    # Also verify out-of-order SQLite insertion still returns chronologically newest snapshot
    ws_old = WorldState(subject_pseudonym=st.subject_pseudonym, timestamp=datetime(2025, 12, 1, tzinfo=timezone.utc))
    ws_old.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 80.0)
    reloaded.append_world_state(ws_old)
    reloaded2 = TwinStore(store_dir)
    assert reloaded2.data["latest_world_state"]["timestamp"].startswith("2026-01-10")

    # Preserve strictly newer JSON snapshot over older SQLite snapshot
    ws3 = WorldState(subject_pseudonym=st.subject_pseudonym, timestamp=datetime(2026, 2, 1, tzinfo=timezone.utc))
    ws3.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 98.0)
    reloaded2.data["latest_world_state"] = ws3.to_dict()
    reloaded2.save()
    reloaded3 = TwinStore(store_dir)
    assert reloaded3.data["latest_world_state"]["timestamp"].startswith("2026-02-01")


def test_m1_4_imaging_adapter_rejects_non_finite_and_bool_auxiliary_fields() -> None:
    """C1 GAP-04 (M1-4): Non-finite and boolean auxiliary/shorthand fields never fabricate clamped values."""
    obs = volumetric_structures_to_observations(
        {
            "liver": {
                "volume_ml": 1500.0,
                "pdff_pct": float("nan"),
                "fat_fraction": True,
            },
            "disc_l4_l5": {
                "height_mm": True,
                "area_mm2": float("inf"),
            },
            "vertebrae_l4": {
                "t_score": float("nan"),
                "intensity": float("-inf"),
            },
            "spleen": float("inf"),
            "heart": True,
        },
        source="seg.json",
        extra_scalar_metrics={
            "fasting_glucose_mg_dl": float("nan"),
            "hrv_rmssd_ms": float("inf"),
            "resting_hr_bpm": False,
        },
    )
    by_metric = {o.metric: o.value for o in obs}
    assert by_metric == {"liver_volume_ml": 1500.0}
    for o in obs:
        assert math.isfinite(o.value)

    # Explicit 0.0 height_mm should not be masked by fallback key
    obs_zero = volumetric_structures_to_observations(
        {"disc_l4_l5": {"height_mm": 0.0, "lumbar_l4_l5_disc_height_mm": 11.0}},
        source="seg_zero.json",
    )
    zero_map = {o.metric: o.value for o in obs_zero}
    assert zero_map["lumbar_l4_l5_disc_height_mm"] == pytest.approx(3.0)


def test_m2_1_worldmodel_surrogate_extreme_finite_ood_no_overflow_and_preserves_uq() -> None:
    """C1 GAP-05 (M2-1): Extreme finite interventions keep OOD distance finite and preserve epistemic UQ > 0."""
    plugin = AIWorldModelSurrogatePlugin()
    ws = WorldState(subject_pseudonym="SUBJ-T5", timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc))

    for extreme_val in (1e200, -1e200):
        res = plugin.step(ws, Intervention(exercise_minutes=extreme_val), [], 86400.0)
        ood_dist = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_distance")
        ood_flag = res.state.get_metric(ScaleLevel.PHYSIOLOGY, "ood_warning_flag")
        res_uq = res.state.uncertainty["physiology.whole_body_resilience_score"]

        assert math.isfinite(ood_dist) and ood_dist > 1.0
        assert ood_flag == 1.0
        assert res_uq.epistemic_std is not None and math.isfinite(res_uq.epistemic_std) and res_uq.epistemic_std > 0.0
        json.dumps(res.state.to_dict(), allow_nan=False)


def test_m2_2_plugins_guard_against_malformed_boundary_conditions() -> None:
    """C1 GAP-06 (M2-2): Malformed BoundaryCondition values never emit NaN or negative physical loads."""
    ws = WorldState(subject_pseudonym="SUBJ-T5", timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc))
    iv = Intervention(exercise_minutes=45.0, exercise_intensity=0.7, resistance_load_bw=0.6)

    msk = MusculoskeletalBiomechanicsPlugin()
    for bad_mass in (float("nan"), float("inf"), float("-inf"), True, -100.0):
        bcs = [
            BoundaryCondition(
                "rogue",
                ScaleLevel.MUSCULOSKELETAL,
                "anatomical_geometry_priors",
                {"body_mass_kg": bad_mass, "muscle_capacity_index": float("nan")},
            ),
            BoundaryCondition(
                "rogue",
                ScaleLevel.MUSCULOSKELETAL,
                "neural_motor_drive",
                {"neural_drive_efficiency": float("-inf"), "semg_bilateral_symmetry": float("nan")},
            ),
            BoundaryCondition(
                "rogue",
                ScaleLevel.MUSCULOSKELETAL,
                "structural_remodeling_feedback",
                {"lumbar_micro_damage_index": float("nan"), "structural_injury_risk_index": float("inf")},
            ),
        ]
        res = msk.step(ws, iv, bcs, 86400.0)
        lumbar_n = res.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "peak_lumbar_l4_l5_compression_n")
        kcal = res.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "exercise_energy_kcal")
        assert math.isfinite(lumbar_n) and lumbar_n > 0.0
        assert math.isfinite(kcal) and kcal >= 0.0
        json.dumps(res.state.to_dict(), allow_nan=False)
        for bc in res.emitted_boundaries:
            for v in bc.values.values():
                assert math.isfinite(float(v))

    img = ImagingAnatomyPlugin()
    for bad_bmd in (float("nan"), float("inf"), float("-inf"), True):
        bcs = [
            BoundaryCondition(
                "rogue",
                ScaleLevel.MUSCULOSKELETAL,
                "structural_remodeling_feedback",
                {"bone_density_t_score": bad_bmd},
            ),
            BoundaryCondition(
                "rogue",
                ScaleLevel.MUSCULOSKELETAL,
                "cellular_anabolic_modifiers",
                {"mps_rate_modifier": float("nan")},
            ),
        ]
        res = img.step(ws, iv, bcs, 86400.0)
        bmd = res.state.get_metric(ScaleLevel.MUSCULOSKELETAL, "bone_density_t_score")
        assert math.isfinite(bmd) and -4.5 <= bmd <= 4.0
        json.dumps(res.state.to_dict(), allow_nan=False)


def test_t5_register_mesh_asset_rejects_symlink_to_forbidden_medical_file(tmp_path: Path) -> None:
    """C1 GAP-07: TwinStore.register_mesh_asset rejects symlinks targeting forbidden raw medical/genomic files."""
    store = TwinStore(tmp_path / "mesh_store")

    for target_name, link_name in (
        ("raw_scan.nii.gz", "liver.stl"),
        ("raw_slice.dcm", "heart.glb"),
        ("raw_variants.vcf", "spine.obj"),
    ):
        raw_med = tmp_path / target_name
        raw_med.write_bytes(b"SYNTHETIC_BINARY_TEST_CONTENT")
        link = tmp_path / link_name
        link.symlink_to(raw_med)
        with pytest.raises(ValueError, match="Zero-PHI"):
            store.register_mesh_asset("liver", link)

    # Legitimate surface mesh still registers cleanly
    good_stl = tmp_path / "clean_liver.stl"
    good_stl.write_bytes(b"solid liver\nendsolid liver\n")
    rec = store.register_mesh_asset("liver", good_stl, volume_ml=1480.0)
    assert rec["fmt"] == "stl"
    assert rec["volume_ml"] == pytest.approx(1480.0)


def test_t5_zero_phi_guards_catch_symlinks_and_broken_symlinks(tmp_path: Path) -> None:
    """C1 GAP-08 & C2 GAP-02: SDK validate_plugin and CLI audit-repo catch symlinks, broken symlinks, and missing/file roots."""
    # 1. SDK broken symlink with forbidden extension/substring
    scaff1 = scaffold_plugin("t5_sym_broken", out_dir=tmp_path / "p1")
    (scaff1.output_dir / "patient_secret_raw.vcf").symlink_to(tmp_path / "does_not_exist.vcf")
    rep1 = validate_plugin(scaff1.output_dir)
    assert rep1.passed is False
    phi_check1 = next(c for c in rep1.checks if c.name == "zero_phi_static")
    assert phi_check1.passed is False

    # 2. SDK live benign-named symlink pointing to forbidden target
    scaff2 = scaffold_plugin("t5_sym_target", out_dir=tmp_path / "p2")
    outside_dcm = tmp_path / "outside_scan.dcm"
    outside_dcm.write_bytes(b"DICM_SYNTH")
    (scaff2.output_dir / "mesh_data.bin").symlink_to(outside_dcm)
    rep2 = validate_plugin(scaff2.output_dir)
    assert rep2.passed is False
    phi_check2 = next(c for c in rep2.checks if c.name == "zero_phi_static")
    assert phi_check2.passed is False

    # 3. CLI audit-repo --root on non-existent dir, single .vcf file, single benign file, and symlinks
    missing_proc = _run_cli("audit-repo", "--root", str(tmp_path / "nonexistent_dir"))
    assert missing_proc.returncode == 1
    assert "Error:" in missing_proc.stderr

    single_vcf = tmp_path / "single_raw.vcf"
    single_vcf.write_text("##fileformat=VCFv4.2\n", encoding="utf-8")
    vcf_proc = _run_cli("audit-repo", "--root", str(single_vcf))
    assert vcf_proc.returncode == 1
    assert "FAILED" in vcf_proc.stdout

    single_txt = tmp_path / "benign_note.txt"
    single_txt.write_text("ok\n", encoding="utf-8")
    txt_proc = _run_cli("audit-repo", "--root", str(single_txt))
    assert txt_proc.returncode == 1
    assert "Error:" in txt_proc.stderr

    repo_broken = tmp_path / "fake_repo_broken"
    repo_broken.mkdir()
    (repo_broken / "broken_scan.dcm").symlink_to(tmp_path / "missing_target.dcm")
    broken_proc = _run_cli("audit-repo", "--root", str(repo_broken))
    assert broken_proc.returncode == 1
    assert "FAILED" in broken_proc.stdout

    repo_live_sym = tmp_path / "fake_repo_live_sym"
    repo_live_sym.mkdir()
    (repo_live_sym / "benign.txt").symlink_to(single_vcf)
    live_sym_proc = _run_cli("audit-repo", "--root", str(repo_live_sym))
    assert live_sym_proc.returncode == 1
    assert "FAILED" in live_sym_proc.stdout


def test_t5_twinstore_concurrent_save_and_reject_non_finite_residuals_and_meshes(tmp_path: Path) -> None:
    """C1 GAP-09: Concurrent save() is race-free; non-finite/bool residuals, mesh volume_ml, and NaN JSON are rejected."""
    store_dir = tmp_path / "concurrent_store"
    TwinStore(store_dir).save()

    def _worker(worker_id: int) -> None:
        st = TwinStore(store_dir)
        for i in range(25):
            st.data["anthropometrics"]["height_cm"] = 175.0 + (worker_id + i) * 0.001
            st.save()

    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(_worker, wid) for wid in range(8)]
        for f in futs:
            f.result()

    parsed = json.loads((store_dir / "twin_state.json").read_text(encoding="utf-8"))
    assert isinstance(parsed, dict)
    assert list(store_dir.glob(".twin_state.*.tmp")) == []

    # Reject non-finite / bool VVUQ residuals before touching SQLite/data
    st = TwinStore(tmp_path / "residual_guard")
    for kwargs in (
        {"predicted": float("nan"), "actual": 95.0},
        {"predicted": float("inf"), "actual": 95.0},
        {"predicted": True, "actual": 95.0},
        {"predicted": 95.0, "actual": float("-inf")},
        {"predicted": 95.0, "actual": 96.0, "ci90_low": float("nan"), "ci90_high": 100.0},
        {"predicted": 95.0, "actual": 96.0, "epistemic_std": float("inf")},
        {"predicted": 95.0, "actual": 96.0, "aleatoric_std": False},
    ):
        with pytest.raises(ValueError):
            st.record_vvuq_residual("2026-01-01T00:00:00Z", "fasting_glucose_mg_dl", **kwargs)
    assert st.query_vvuq_residuals() == []

    # Reject non-finite / bool volume_ml in register_mesh_asset
    stl = tmp_path / "heart.stl"
    stl.write_bytes(b"solid heart\nendsolid heart\n")
    for bad_vol in (float("nan"), float("inf"), True):
        with pytest.raises(ValueError):
            st.register_mesh_asset("heart", stl, volume_ml=bad_vol)

    # Reject NaN in TwinStore.save() (allow_nan=False)
    st.data["anthropometrics"]["height_cm"] = float("nan")
    with pytest.raises(ValueError):
        st.save()


def test_t5_bioplugin_assimilate_ignores_nan_and_preserves_uncertainty_monotonicity() -> None:
    """C1 GAP-10: BioPlugin._update_param ignores NaN/Inf/bool and never inflates std above prior_std."""
    plugin = MetabolicHepaticPlugin()
    init_mean = plugin._params["baseline_fasting_glucose_mg_dl"]
    init_std = plugin._param_stds["baseline_fasting_glucose_mg_dl"]

    # Bad values & bad measurement_std leave params and stds untouched
    for bad_val, bad_std in (
        (float("nan"), 3.0),
        (float("inf"), 3.0),
        (True, 3.0),
        (95.0, float("nan")),
        (95.0, float("inf")),
        (95.0, -2.0),
        (95.0, True),
    ):
        plugin.assimilate(
            [
                NormalizedObservation(
                    "fasting_glucose_mg_dl",
                    bad_val,  # type: ignore[arg-type]
                    "mg/dL",
                    "blood_lab",
                    "2026-01-01T08:00:00Z",
                    "bad.csv",
                    measurement_std=bad_std,  # type: ignore[arg-type]
                )
            ]
        )
        assert plugin._params["baseline_fasting_glucose_mg_dl"] == pytest.approx(init_mean)
        assert plugin._param_stds["baseline_fasting_glucose_mg_dl"] == pytest.approx(init_std)

    # Direct _update_param guard rejects obs_std <= 0
    plugin._update_param("baseline_fasting_glucose_mg_dl", 95.0, 0.0)
    assert plugin._params["baseline_fasting_glucose_mg_dl"] == pytest.approx(init_mean)
    assert plugin._param_stds["baseline_fasting_glucose_mg_dl"] == pytest.approx(init_std)

    plugin.calibrate({"fasting_glucose_mg_dl": float("nan")})
    assert plugin._params["baseline_fasting_glucose_mg_dl"] == pytest.approx(init_mean)

    # Huge measurement_std must never inflate uncertainty above prior_std
    for noisy_std in (100.0, 1e200):
        p = MetabolicHepaticPlugin()
        prior_std = p._param_stds["baseline_fasting_glucose_mg_dl"]
        p.assimilate(
            [
                NormalizedObservation(
                    "fasting_glucose_mg_dl",
                    110.0,
                    "mg/dL",
                    "blood_lab",
                    "2026-01-01T08:00:00Z",
                    "noisy.csv",
                    measurement_std=noisy_std,
                )
            ]
        )
        post_std = p._param_stds["baseline_fasting_glucose_mg_dl"]
        assert math.isfinite(post_std)
        assert post_std <= prior_std + 1e-12


def test_t5_ingestion_adapters_hardened_against_nan_inf_overflow_and_crafted_nifti(tmp_path: Path) -> None:
    """C1 GAP-11: NIfTI vox_offset DoS, Normalizer NaN/non-numeric CSV, FHIR naive+UTC sort, OMOP overflow, CGM 1e200."""
    # 1. NIfTI crafted vox_offset
    for bad_offset in (1e20, -10.0, float("nan"), 100_000_000.0):
        hdr = _make_nifti1_header(vox_offset=bad_offset)
        with pytest.raises(ValueError, match="vox_offset"):
            parse_nifti1_header(hdr)

    # 2. UniversalDataNormalizer flat JSON & CSV
    norm = UniversalDataNormalizer()
    obs_json = norm.normalize_json_payload(
        {"fasting_glucose_mg_dl": float("nan"), "hrv_rmssd_ms": float("inf"), "resting_hr_bpm": 58.0},
        subject_pseudonym="SUBJ-T5",
    )
    assert [(o.metric, o.value) for o in obs_json] == [("resting_hr_bpm", 58.0)]

    long_csv = tmp_path / "long_labs.csv"
    long_csv.write_text(
        "observed_at,metric,value,unit\n"
        "2026-01-01,fasting_glucose_mg_dl,N/A,mg/dL\n"
        "2026-01-01,hrv_rmssd_ms,NaN,ms\n"
        "2026-01-01,resting_hr_bpm,60,bpm\n",
        encoding="utf-8",
    )
    obs_long = norm.normalize_file(long_csv, subject_pseudonym="SUBJ-T5")
    assert [(o.metric, o.value) for o in obs_long] == [("resting_hr_bpm", 60.0)]

    wide_csv = tmp_path / "wide_labs.csv"
    wide_csv.write_text(
        "date,fasting_glucose_mg_dl,hba1c_pct\n"
        "2026-01-01,NaN,5.2\n"
        "2026-01-02,94,5.4\n"
        "2026-01-03,98,Inf\n",
        encoding="utf-8",
    )
    obs_wide = norm.normalize_file(wide_csv, subject_pseudonym="SUBJ-T5")
    wide_map = {o.metric: o.value for o in obs_wide}
    assert wide_map["fasting_glucose_mg_dl"] == pytest.approx(96.0)
    assert wide_map["hba1c_pct"] == pytest.approx(5.3)

    # 3. FHIR naive + aware sorting and non-finite skipping
    bundle = {
        "resourceType": "Bundle",
        "entry": [
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": "obs-aware",
                    "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]},
                    "effectiveDateTime": "2026-01-02T08:00:00Z",
                    "valueQuantity": {"value": 95.0, "unit": "mg/dL"},
                    "referenceRange": [{"low": {"value": float("nan")}, "high": {"value": 100.0}}],
                }
            },
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": "obs-naive",
                    "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]},
                    "effectiveDateTime": "2026-01-01T08:00:00",
                    "valueQuantity": {"value": 90.0, "unit": "mg/dL"},
                }
            },
            {
                "resource": {
                    "resourceType": "Observation",
                    "id": "obs-nan",
                    "code": {"coding": [{"system": "http://loinc.org", "code": "2345-7"}]},
                    "effectiveDateTime": "2026-01-03T08:00:00Z",
                    "valueQuantity": {"value": float("nan"), "unit": "mg/dL"},
                }
            },
        ],
    }
    fhir_events = load_fhir_observations(bundle, subject_pseudonym="SUBJ-T5")
    assert [e.event_id for e in fhir_events] == ["obs-naive", "obs-aware"]
    assert fhir_events[1].reference_low is None
    assert fhir_events[1].reference_high == pytest.approx(100.0)

    # 4. OMOP post-conversion overflow skipped cleanly
    omop_obs = parse_omop_measurement_rows(
        [
            {
                "measurement_concept_id": 3004501,  # fasting_glucose_mg_dl
                "value_as_number": 1e308,
                "unit_source_value": "mmol/L",
                "measurement_date": "2026-01-01",
            },
            {
                "measurement_concept_id": 3004501,
                "value_as_number": 5.0,
                "unit_source_value": "mmol/L",
                "measurement_date": "2026-01-02",
            },
        ],
        subject_pseudonym="SUBJ-T5",
    )
    assert len(omop_obs) == 1
    assert math.isfinite(omop_obs[0].value)

    # 5. CGM scaled SD prevents OverflowError
    summary = summarize_cgm_readings(
        [
            CGMReading(observed_at="2026-01-01T08:00:00Z", glucose_mg_dl=1e200),
            CGMReading(observed_at="2026-01-01T08:05:00Z", glucose_mg_dl=100.0),
        ]
    )
    assert summary is not None
    assert math.isfinite(summary.std_glucose_mg_dl)
    assert math.isfinite(summary.cv_pct)


def test_t5_numerics_kalman_orchestrator_and_arena_extreme_inputs(tmp_path: Path) -> None:
    """C1 GAP-12: mat_symmetrize, rk4_integrate, Kalman, DriftDetector, Orchestrator, Genomics, Arena."""
    # 1. mat_symmetrize & rk4_integrate
    sym = mat_symmetrize([[1e308, 0.0], [0.0, 1e308]])
    assert math.isfinite(sym[0][0]) and sym[0][0] == pytest.approx(1e308)
    with pytest.raises(ValueError):
        rk4_integrate(lambda _t, y: y, 0.0, [1.0], 0.1, True)  # type: ignore[arg-type]

    # 2. Kalman predict overflow preserves prior state; update mahalanobis stays finite
    kalman = KalmanBayesianAssimilator()
    cov_before = kalman.covariance
    with pytest.raises(ValueError):
        kalman.predict(1e308)
    assert kalman.covariance == cov_before

    upd = kalman.update("sleep_efficiency", 1e308, 0.04)
    assert math.isfinite(upd.mahalanobis_distance)

    # 3. DriftDetector bool rejection & extreme residual finiteness
    with pytest.raises(ValueError):
        DriftDetector(window_days=True)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        DriftDetector(consecutive_threshold=False)  # type: ignore[arg-type]

    dd = DriftDetector(window_days=14, consecutive_threshold=3)
    alerts = dd.evaluate(
        [
            {
                "observed_at": f"2026-01-0{d}T08:00:00Z",
                "metric": "fasting_glucose_mg_dl",
                "predicted": -1e308,
                "actual": 1e308,
                "ci95_low": 80.0,
                "ci95_high": 100.0,
            }
            for d in (1, 2, 3)
        ]
    )
    assert len(alerts) == 1
    assert math.isfinite(alerts[0].rolling_14d_mae)

    # 4. Orchestrator dt_seconds validation & Genomics NaN state / large days
    orch = BioPluginRegistry.with_builtin_pack().build_orchestrator()
    ws = WorldState(subject_pseudonym="SUBJ-T5", timestamp=datetime(2026, 1, 1, tzinfo=timezone.utc))
    for bad_dt in (0.0, -10.0, float("nan"), float("inf"), True, 1e12):
        with pytest.raises(ValueError):
            orch.step(ws, Intervention(), dt_seconds=bad_dt)  # type: ignore[arg-type]

    ws_nan = ws.clone()
    ws_nan.scales["cellular"]["pathway_mtor_activity"] = float("nan")
    gen_res = GenomicsVirtualCellPlugin().step(ws_nan, Intervention(), [], 365.0 * 86400.0)
    assert math.isfinite(gen_res.state.get_metric(ScaleLevel.CELLULAR, "pathway_mtor_activity"))

    # 5. Arena compute_vvuq_metrics scaled RMSE & build_dataset_from_store bad timestamp
    vvuq = compute_vvuq_metrics([("fasting_glucose_mg_dl", 1e200, 92.0, 80.0, 100.0, 85.0, 95.0)])
    assert math.isfinite(vvuq.rmse) and math.isfinite(vvuq.mae)

    st = TwinStore(tmp_path / "arena_bad_ts")
    st.append_observations(
        [
            NormalizedObservation("fasting_glucose_mg_dl", 92.0, "mg/dL", "blood_lab", "not-a-timestamp", "bad.csv"),
            NormalizedObservation("fasting_glucose_mg_dl", 94.0, "mg/dL", "blood_lab", "2026-01-01T08:00:00Z", "ok.csv"),
        ],
        source_name="mixed.csv",
        source_sha256="b" * 64,
    )
    st.save()
    arena = EvolutionArena()
    ds = arena.build_dataset_from_store("metabolic_timeseries", st)
    assert ds.slot_id == "metabolic_timeseries"


# =====================================================================
# B. Studio3D, Dashboard, WebGL2/JS Assets & CLI (C2 GAP-01..11, C1 GAP-13)
# =====================================================================


def test_studio3d_payload_and_html_strip_host_paths_from_provenance(tmp_path: Path) -> None:
    """C2 GAP-01: Studio3D payload and rendered HTML strip POSIX/Windows/UNC/file:// host paths from provenance."""
    raw_paths = [
        "ingest:/Users/dr_kim/snuh_cases/hong_gildong/blood_2026.csv",
        # A common first name also occurs in the public author index.
        # Use a unique path component for whole-document checks.
        r"C:\Users\Alice_ProvenanceFixture42\Documents\private_mri\liver.nii.gz",
        "file:///home/case_jane/labs.json",
        r"\\fileserver\clinical_share\ward7\panel.csv",
    ]
    assert sanitize_provenance_entry(raw_paths[0]) == "ingest:blood_2026.csv"
    assert sanitize_provenance_entry(raw_paths[1]) == "liver.nii.gz"
    assert sanitize_provenance_entry(raw_paths[2]) == "labs.json"
    assert sanitize_provenance_entry(raw_paths[3]) == "panel.csv"

    store_dir = tmp_path / "prov_store"
    st = TwinStore(store_dir)
    ws = WorldState(
        subject_pseudonym="SUBJ-PROV01",
        timestamp=datetime(2026, 3, 1, tzinfo=timezone.utc),
        provenance=list(raw_paths),
    )
    st.append_world_state(ws)
    st.save()

    sp = build_studio_payload(store_dir, days=3)
    html_out = build_studio_html(sp, standalone=True)
    sp_direct = build_studio_payload(None, state=ws, days=3)
    for payload in (sp, sp_direct):
        assert payload["world_state"]["provenance"] == [
            "ingest:blood_2026.csv", "liver.nii.gz", "labs.json", "panel.csv",
        ]
    for forbidden_tok in (
        "dr_kim", "hong_gildong", "snuh_cases", "Alice_ProvenanceFixture42",
        "private_mri", "case_jane", "fileserver", "clinical_share", "ward7", "C:\\Users",
    ):
        assert forbidden_tok not in html_out


def test_studio_assimilate_rejects_nul_bytes_in_csv_and_json_without_disk_mutation(tmp_path: Path) -> None:
    """C2 GAP-03 (M4-1+): POST /api/assimilate rejects NUL bytes in CSV & JSON and non-string metadata without mutating disk."""
    store_dir = tmp_path / "fresh_nul_store"
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        base = srv.server_url
        hostile_bodies = [
            {"csv": "observed_at,metric,value,unit,modality\n2026-01-01T00:00:00Z\x00,fasting_glucose_mg_dl,95,mg/dL,blood_lab\n"},
            {"csv": "observed_at\x00,metric,value,unit,modality\n2026-01-01T00:00:00Z,fasting_glucose_mg_dl,95,mg/dL,blood_lab\n"},
            {"csv": "# comment\x00\ntimestamp,glucose_mg_dl\n2026-01-01T08:00:00Z,105\n"},
            {
                "source_name": "m.json",
                "observed_at": "2026-01-01T00:00:00Z\x00",
                "modality": "blood_lab",
                "metrics": {"fasting_glucose_mg_dl": 96},
            },
            {
                "source_name": "m.json",
                "observed_at": "2026-01-01T00:00:00Z",
                "modality": "blood_lab\x00",
                "metrics": {"fasting_glucose_mg_dl": 96},
            },
            {
                "source_name": "m.json",
                "modality": ["blood_lab"],
                "metrics": {"fasting_glucose_mg_dl": 96},
            },
            {
                "source_name": "m.json",
                "observed_at": {"bad": 1},
                "metrics": {"fasting_glucose_mg_dl": 96},
            },
        ]
        for body in hostile_bodies:
            status, _, err = _http_json(f"{base}/api/assimilate", method="POST", body=body)
            assert status == 400, f"Expected 400 for {body!r}, got {status}: {err}"
            assert not store_dir.exists(), f"Disk mutated on rejected payload: {body!r}"
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def test_unicode_nel_roundtrip_in_studio_and_all_dashboard_modes() -> None:
    """C2 GAP-04 (M4-2): U+0085 (NEL) escapes cleanly and round-trips faithfully across Studio3D and 2d/3d/hybrid."""
    nel_pseudo = "SUBJ-NEL\u0085TEST"
    serialized = serialize_embedded_json({"pseudo": nel_pseudo})
    assert "\u0085" not in serialized
    assert "\\u0085" in serialized

    sp = build_studio_payload(None, days=3)
    sp["subject"]["subject_pseudonym"] = nel_pseudo
    studio_html = build_studio_html(sp, standalone=True)
    assert verify_zero_cdn_html(studio_html) == []
    m = re.search(r"^window\.__HWM_INITIAL_STATE__\s*=\s*(\{.*\});$", studio_html, re.M)
    assert m is not None
    parsed_studio = json.loads(m.group(1))
    assert parsed_studio["subject"]["subject_pseudonym"] == nel_pseudo

    dp = build_dashboard_payload(None, mode="hybrid", days=3, optimize=False)
    dp["subject"]["subject_pseudonym"] = nel_pseudo
    for mode in ("2d", "3d", "hybrid"):
        dash_html = build_dashboard_html(dp, mode=mode)
        assert verify_zero_cdn_html(dash_html) == []
        m2 = re.search(r"^window\.__HWM_INITIAL_STATE__\s*=\s*(\{.*\});$", dash_html, re.M)
        assert m2 is not None
        parsed_dash = json.loads(m2.group(1))
        assert parsed_dash["subject"]["subject_pseudonym"] == nel_pseudo


def test_js_mesh_loaders_anisotropic_scale_null_arrays_and_float_indices() -> None:
    """C2 GAP-05 (M4-3+): GLB anisotropic scale, 1e25 OBJ, null glTF elements, and FLOAT NaN indices."""
    js_probe = r"""
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const assetsDir = process.argv[1];
const ctx = { window: {}, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, DataView, ArrayBuffer, Math, Number, Error, TypeError, Set, Map, JSON, TextDecoder, TextEncoder, Buffer, console };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_math.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_mesh_loaders.js'), 'utf8'), ctx);

const { parseGLB, parseOBJ } = ctx.HWMStudio.MeshLoaders;

function makeGLB(gltfObj, binBuf) {
  const jsonBytes = Buffer.from(JSON.stringify(gltfObj), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
  const binPad = (4 - (binBuf.length % 4)) % 4;
  const binChunk = Buffer.concat([binBuf, Buffer.alloc(binPad, 0x00)]);
  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546C67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4E4F534A, 16);
  jsonChunk.copy(out, 20);
  const binOff = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, binOff);
  out.writeUInt32LE(0x004E4942, binOff + 4);
  binChunk.copy(out, binOff + 8);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}

// 1. Anisotropic scale [1e-39, 1e30, 1e30] -> finite unit normals
const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const nrm = new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]);
const bin1 = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(nrm.buffer)]);
const glb1 = makeGLB({
  asset: { version: '2.0' },
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, scale: [1e-39, 1e30, 1e30] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: 36 },
    { buffer: 0, byteOffset: 36, byteLength: 36 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
    { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
  ],
}, bin1);
const mesh1 = parseGLB(glb1);
for (let i = 0; i < mesh1.normals.length; i++) {
  if (!Number.isFinite(mesh1.normals[i])) throw new Error('Non-finite normal in anisotropic GLB');
}

// 2. Huge OBJ coords 1e25 -> finite normals
const objMesh = parseOBJ('v 0 0 0\nv 1e25 0 0\nv 0 1e25 0\nf 1 2 3\n');
for (let i = 0; i < objMesh.normals.length; i++) {
  if (!Number.isFinite(objMesh.normals[i])) throw new Error('Non-finite normal in 1e25 OBJ');
}

// 3. Explicit null in scenes, meshes, primitives -> clean Error (NEVER TypeError)
const nullCases = [
  { asset: { version: '2.0' }, scenes: [null], nodes: [] },
  { asset: { version: '2.0' }, meshes: [null] },
  { asset: { version: '2.0' }, meshes: [{ primitives: [null] }] },
];
for (const gltfCase of nullCases) {
  let caught = null;
  try {
    parseGLB(makeGLB(gltfCase, Buffer.alloc(4)));
  } catch (e) {
    caught = e;
  }
  if (!caught) throw new Error('Expected error for null glTF array case');
  if (caught instanceof TypeError) throw new Error('Got raw TypeError instead of clean Error: ' + caught.message);
}

// 4. FLOAT NaN GLB indices rejected cleanly
const idxF = new Float32Array([NaN, 1, 2]);
const bin4 = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idxF.buffer)]);
const glb4 = makeGLB({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: 36 },
    { buffer: 0, byteOffset: 36, byteLength: 12 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
    { bufferView: 1, componentType: 5126, count: 3, type: 'SCALAR' },
  ],
}, bin4);
let idxErr = null;
try {
  parseGLB(glb4);
} catch (e) {
  idxErr = e;
}
if (!idxErr || idxErr instanceof TypeError) {
  throw new Error('Expected clean Error rejecting FLOAT/NaN GLB indices');
}
console.log('MESH_OK');
"""
    proc = subprocess.run(
        ["node", "-e", js_probe, str(STUDIO_ASSETS)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Node probe failed: {proc.stderr}\n{proc.stdout}"
    assert "MESH_OK" in proc.stdout


def test_dashboard_meshes_table_reads_fmt_key_and_axis_domain_overflow(tmp_path: Path) -> None:
    """C2 GAP-06 & GAP-11: Registered 3D meshes table reads m.fmt || m.format; computeAxisDomain guards Infinity."""
    store_dir = tmp_path / "dash_mesh_store"
    st = TwinStore(store_dir)
    stl = tmp_path / "liver_seg.stl"
    stl.write_bytes(b"solid liver\nendsolid liver\n")
    st.register_mesh_asset("liver", stl, volume_ml=1520.0)
    st.save()

    sp = build_studio_payload(store_dir, days=3)
    assert sp["anatomical_meshes"][0]["fmt"] == "stl"

    dash_js = (DASHBOARD_ASSETS / "dashboard.js").read_text(encoding="utf-8")
    assert "m.fmt || m.format" in dash_js

    # Verify computeAxisDomain([1e308, -1e308]) returns finite bounds in Node.js
    js_probe = r"""
const fs = require('fs');
const vm = require('vm');
const code = fs.readFileSync(process.argv[1], 'utf8');
const ctx = {
  window: {},
  document: {
    readyState: 'loading',
    addEventListener: () => {},
    getElementById: () => null,
    querySelectorAll: () => [],
  },
  Math, Number, Array, Object, String, Boolean, JSON, Date, console,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const dom = ctx.HWMDashboard.computeAxisDomain([1e308, -1e308]);
if (!Number.isFinite(dom.min) || !Number.isFinite(dom.max)) {
  throw new Error('Non-finite axis domain: ' + JSON.stringify(dom));
}
console.log('AXIS_OK');
"""
    proc = subprocess.run(
        ["node", "-e", js_probe, str(DASHBOARD_ASSETS / "dashboard.js")],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Node probe failed: {proc.stderr}\n{proc.stdout}"
    assert "AXIS_OK" in proc.stdout


def test_studio_server_rejects_cl_plus_te_and_closes_on_chunked(tmp_path: Path) -> None:
    """C2 GAP-07 & GAP-11: Reject CL+TE and chunked TE with HTTP 400 + Connection: close; validate default_days."""
    for bad_days in (0, -5, 91, True):
        with pytest.raises(ValueError, match="default_days"):
            create_studio_server(tmp_path / "bad_days_store", port=0, default_days=bad_days)  # type: ignore[arg-type]

    srv = create_studio_server(tmp_path / "framing_store", host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = srv.server_address[:2]
        raw_probes = [
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Content-Length: 2\r\n"
                b"Transfer-Encoding: chunked\r\n"
                b"\r\n"
                b"{}"
            ),
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Transfer-Encoding: chunked\r\n"
                b"\r\n"
                b"2\r\n{}\r\n0\r\n\r\n"
            ),
        ]
        for raw_req in raw_probes:
            with socket.create_connection((host, port), timeout=5) as sock:
                sock.sendall(raw_req)
                chunks: list[bytes] = []
                while True:
                    data = sock.recv(4096)
                    if not data:
                        break
                    chunks.append(data)
                resp = b"".join(chunks).decode("utf-8", errors="replace")
                header_part = resp.split("\r\n\r\n", 1)[0]
                assert "400" in header_part.splitlines()[0], f"Expected 400, got: {header_part}"
                assert "connection: close" in header_part.lower(), f"Missing Connection: close in {header_part}"
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def test_studio_app_whatif_respects_zero_values_and_null_payload_arrays() -> None:
    """C2 GAP-08 & GAP-11: Zero sliders not overwritten by ||; missing muscle_group_fatigue & null arrays handled cleanly."""
    js_probe = r"""
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const assetsDir = process.argv[1];
const ctx = {
  window: {},
  document: {
    readyState: 'loading',
    addEventListener: () => {},
    getElementById: () => null,
    querySelectorAll: () => [],
  },
  Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array,
  Math, Number, Array, Object, String, Boolean, JSON, Date, Set, Map, console,
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_math.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_anatomy_geom.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_gl_pbr.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(assetsDir, 'hwm_scenes_5scale.js'), 'utf8'), ctx);

// Extract applyLocalWhatIfPreview directly from hwm_studio_app.js and test
const appSrc = fs.readFileSync(path.join(assetsDir, 'hwm_studio_app.js'), 'utf8');
const startIdx = appSrc.indexOf('function applyLocalWhatIfPreview(');
const endIdx = appSrc.indexOf('function renderSparklineSVG(', startIdx);
if (startIdx < 0 || endIdx < 0) throw new Error('Could not locate applyLocalWhatIfPreview');
const previewFn = vm.runInContext('(function(MathLib){ ' + appSrc.slice(startIdx, endIdx) + '; return applyLocalWhatIfPreview; })(window.HWMStudio.Math)', ctx);

const base = {
  scale_views: {
    L1_surface: { body_mass_kg: 72.0 },
    L2_musculoskeletal: { muscle_group_activation: { quads: 0.5 } }, // missing muscle_group_fatigue
    L3_organs_fem: {},
    L5_cellular: { fluxes: {}, pathways: [null, { id: 'mtor', activity: 0.5 }] },
  },
  world_state: { scales: {} },
};

const zeroRes = previewFn(base, {
  exercise_minutes: 0,
  exercise_intensity: 0,
  resistance_load_bw: 0,
  sleep_hours: 0,
  carbohydrate_grams: 0,
  protein_grams: 0,
  stress_index: 0,
});
const defRes = previewFn(base, {
  exercise_minutes: 0,
  exercise_intensity: 0,
  resistance_load_bw: 0,
  sleep_hours: 7.5,
  carbohydrate_grams: 200,
  protein_grams: 110,
  stress_index: 0.25,
});

if (zeroRes.scale_views.L3_organs_fem.postprandial_peak_glucose_mg_dl === defRes.scale_views.L3_organs_fem.postprandial_peak_glucose_mg_dl) {
  throw new Error('Zero carbohydrate/stress values were overwritten by defaults!');
}
if (!zeroRes.scale_views.L2_musculoskeletal.muscle_group_fatigue || typeof zeroRes.scale_views.L2_musculoskeletal.muscle_group_fatigue.quads !== 'number') {
  throw new Error('Missing muscle_group_fatigue was not safely initialized');
}

// Verify hwm_scenes_5scale.js handles null elements in payload arrays without throwing
const scene = new ctx.HWMStudio.Scenes5Scale.SceneGraph5Scale();
scene.syncHonestyFromPayload({
  body_systems: [null],
  plugins: [null],
  anatomical_meshes: [null],
  scale_views: { L5_cellular: { pathways: [null] } },
});
scene.update(0.016, 0.0, {
  scale_views: { L5_cellular: { pathways: [null] } },
});
console.log('STUDIO_APP_AND_SCENES_OK');
"""
    proc = subprocess.run(
        ["node", "-e", js_probe, str(STUDIO_ASSETS)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Node probe failed: {proc.stderr}\n{proc.stdout}"
    assert "STUDIO_APP_AND_SCENES_OK" in proc.stdout


def test_verify_zero_cdn_html_blocks_srcset_and_websocket() -> None:
    """C2 GAP-10: verify_zero_cdn_html catches protocol-relative srcset and ws/wss WebSocket URLs."""
    v1 = verify_zero_cdn_html('<img srcset="//cdn.example.invalid/a.png 1x">')
    assert any("external_srcset" in v for v in v1)

    v2 = verify_zero_cdn_html('<script>new WebSocket("wss://example.invalid/ws");</script>')
    assert any("external_ws_url" in v for v in v2)

    v3 = verify_zero_cdn_html('<script>new WebSocket("ws://example.invalid/ws");</script>')
    assert any("external_ws_url" in v for v in v3)


def test_cli_cross_command_clean_error_exit_without_tracebacks(tmp_path: Path) -> None:
    """C1 GAP-13 & C2 GAP-09: Legacy/M1 CLI commands print Error: and exit 1 cleanly with zero tracebacks."""
    # Prepare valid store & corrupt store
    good_store = tmp_path / "good_store"
    st = TwinStore(good_store)
    st.append_observations(
        [
            NormalizedObservation("fasting_glucose_mg_dl", 92.0, "mg/dL", "blood_lab", "2026-01-01T08:00:00Z", "a.csv"),
            NormalizedObservation("fasting_glucose_mg_dl", 94.0, "mg/dL", "blood_lab", "2026-01-02T08:00:00Z", "a.csv"),
        ],
        source_name="a.csv",
        source_sha256="c" * 64,
    )
    st.save()

    corrupt_store = tmp_path / "corrupt_store"
    corrupt_store.mkdir()
    (corrupt_store / "twin_state.json").write_text("{not valid json", encoding="utf-8")

    bad_json_file = tmp_path / "bad.json"
    bad_json_file.write_text("{broken", encoding="utf-8")

    unsupported_txt = tmp_path / "notes.txt"
    unsupported_txt.write_text("hello", encoding="utf-8")

    existing_dir = tmp_path / "existing_dir"
    existing_dir.mkdir()

    error_commands = [
        ("simulate", "--days", "0"),
        ("simulate-demo", "--days", "-5"),
        ("simulate-demo", "--days", "99999"),
        ("ingest", str(existing_dir), "--store", str(good_store)),
        ("ingest", str(bad_json_file), "--store", str(good_store)),
        ("ingest", str(unsupported_txt), "--store", str(good_store)),
        ("store", "export", "--store", str(good_store), "--out", str(existing_dir)),
        ("store", "inspect", "--store", str(corrupt_store)),
        ("status", "--config", str(tmp_path / "missing.yaml")),
        ("status", "--store", str(corrupt_store)),
        ("plugins", "--store", str(corrupt_store)),
    ]

    for cmd in error_commands:
        proc = _run_cli(*cmd)
        assert proc.returncode == 1, f"Expected rc=1 for hwm {' '.join(cmd)}, got {proc.returncode}"
        assert "Traceback" not in proc.stderr, f"Raw traceback leaked for hwm {' '.join(cmd)}:\n{proc.stderr}"
        assert "Error:" in proc.stderr, f"Missing Error: message for hwm {' '.join(cmd)}:\n{proc.stderr}"

    # store inspect --limit -5 returns empty observations list cleanly
    lim_proc = _run_cli("store", "inspect", "--store", str(good_store), "--limit", "-5", "--json")
    assert lim_proc.returncode == 0
    assert "Traceback" not in lim_proc.stderr
    inspected = json.loads(lim_proc.stdout)
    assert inspected["observations"] == []


# ---------------------------------------------------------------------------
# Phase 2 Iter-2 Final Surgical Hardening Regressions
# (RECHAL-01, RECHAL-02, RESIDUAL-01, RESIDUAL-02, LOW-1, LOW-2)
# ---------------------------------------------------------------------------


def test_cyclic_symlink_loops_and_broken_scan_root_in_audit_repo_and_sdk(tmp_path: Path) -> None:
    """RECHAL-01: Cyclic symlinks never raise RuntimeError in audit-repo or SDK; broken .vcf scan_root audited."""
    # 1. Directory with cyclic forbidden .vcf symlink
    vcf_loop_dir = tmp_path / "repo_vcf_loop"
    vcf_loop_dir.mkdir()
    vcf_loop = vcf_loop_dir / "sample_loop.vcf"
    vcf_loop.symlink_to(vcf_loop)

    p_dir = _run_cli("audit-repo", "--root", str(vcf_loop_dir))
    assert p_dir.returncode == 1
    assert "PHI/MEDICAL DATA GUARD FAILED!" in p_dir.stdout
    assert "Traceback" not in p_dir.stderr
    assert "RuntimeError" not in p_dir.stderr

    # 2. Single-file cyclic forbidden .vcf symlink as --root
    p_single_vcf = _run_cli("audit-repo", "--root", str(vcf_loop))
    assert p_single_vcf.returncode == 1
    assert "PHI/MEDICAL DATA GUARD FAILED!" in p_single_vcf.stdout
    assert "Traceback" not in p_single_vcf.stderr

    # 3. Benign 2-node cyclic symlinks inside directory -> passes cleanly without RuntimeError
    benign_loop_dir = tmp_path / "repo_benign_loop"
    benign_loop_dir.mkdir()
    la = benign_loop_dir / "la.txt"
    lb = benign_loop_dir / "lb.txt"
    la.symlink_to(lb)
    lb.symlink_to(la)

    p_benign = _run_cli("audit-repo", "--root", str(benign_loop_dir))
    assert p_benign.returncode == 0
    assert "PASSED" in p_benign.stdout
    assert "Traceback" not in p_benign.stderr

    # 4. Single benign cyclic symlink as --root -> clean directory-required error, zero traceback
    p_single_benign = _run_cli("audit-repo", "--root", str(la))
    assert p_single_benign.returncode == 1
    assert "Error:" in p_single_benign.stderr
    assert "Traceback" not in p_single_benign.stderr

    # 5. SDK validate_plugin with benign cyclic symlinks -> no RuntimeError, passes zero_phi_static
    sc_benign = tmp_path / "sdk_benign_loop"
    scaffold_plugin("loop_probe_ok", out_dir=sc_benign)
    (sc_benign / "la.txt").symlink_to(sc_benign / "lb.txt")
    (sc_benign / "lb.txt").symlink_to(sc_benign / "la.txt")
    rep_ok = validate_plugin(sc_benign)
    assert rep_ok.passed is True
    assert any(c.name == "zero_phi_static" and c.passed for c in rep_ok.checks)

    # 6. SDK validate_plugin with cyclic forbidden .vcf symlink -> fails zero_phi_static cleanly
    sc_bad = tmp_path / "sdk_bad_loop"
    scaffold_plugin("loop_probe_bad", out_dir=sc_bad)
    bad_sym = sc_bad / "bad_cycle.vcf"
    bad_sym.symlink_to(bad_sym)
    rep_bad = validate_plugin(sc_bad)
    assert rep_bad.passed is False
    assert any(c.name == "zero_phi_static" and not c.passed for c in rep_bad.checks)

    # 7. SDK _check_zero_phi_static called directly on broken .vcf symlink -> fails cleanly
    broken_vcf = tmp_path / "dangling_direct.vcf"
    broken_vcf.symlink_to(tmp_path / "does_not_exist.vcf")
    res_broken = _check_zero_phi_static(broken_vcf)
    assert res_broken.passed is False
    assert any(".vcf" in err for err in res_broken.errors)


def test_sdk_validate_plugin_audits_symlinked_plugin_directory(tmp_path: Path) -> None:
    """SEC-REV-01: validate_plugin and CLI hwm plugin validate audit symlinked plugin directories."""
    # 1. Clean symlinked plugin directory passes both Python API and CLI
    real_clean = tmp_path / "real_clean_plugin"
    scaffold_plugin("sym_dir_clean", out_dir=real_clean)
    sym_clean = tmp_path / "sym_clean_plugin"
    sym_clean.symlink_to(real_clean)

    rep_clean = validate_plugin(sym_clean)
    assert rep_clean.passed is True
    clean_phi = next(c for c in rep_clean.checks if c.name == "zero_phi_static")
    assert clean_phi.passed is True

    proc_clean = _run_cli("plugin", "validate", str(sym_clean), "--json")
    assert proc_clean.returncode == 0, f"Expected clean symlinked plugin to pass: {proc_clean.stdout} {proc_clean.stderr}"
    assert "Traceback" not in proc_clean.stderr
    clean_json = json.loads(proc_clean.stdout)
    assert clean_json["passed"] is True
    assert any(c["name"] == "zero_phi_static" and c["passed"] is True for c in clean_json["checks"])

    # 2. Symlinked plugin directory containing leak.vcf fails zero_phi_static in both Python API and CLI
    real_leak = tmp_path / "real_leak_plugin"
    scaffold_plugin("sym_dir_leak", out_dir=real_leak)
    (real_leak / "leak.vcf").write_text("##fileformat=VCFv4.2\n", encoding="utf-8")
    sym_leak = tmp_path / "sym_leak_plugin"
    sym_leak.symlink_to(real_leak)

    rep_leak = validate_plugin(sym_leak)
    assert rep_leak.passed is False
    leak_phi = next(c for c in rep_leak.checks if c.name == "zero_phi_static")
    assert leak_phi.passed is False
    assert any("leak.vcf" in err and ".vcf" in err for err in leak_phi.errors)

    proc_leak = _run_cli("plugin", "validate", str(sym_leak), "--json")
    assert proc_leak.returncode == 1, f"Expected symlinked plugin with leak.vcf to fail: {proc_leak.stdout}"
    assert "Traceback" not in proc_leak.stderr
    leak_json = json.loads(proc_leak.stdout)
    assert leak_json["passed"] is False
    leak_phi_json = next(c for c in leak_json["checks"] if c["name"] == "zero_phi_static")
    assert leak_phi_json["passed"] is False
    assert any("leak.vcf" in err and ".vcf" in err for err in leak_phi_json["errors"])

    # 3. Forbidden symlink name pointing to clean directory also fails zero_phi_static
    bad_name_sym = tmp_path / "secret_sym_plugin"
    bad_name_sym.symlink_to(real_clean)
    rep_bad_name = validate_plugin(bad_name_sym)
    assert rep_bad_name.passed is False
    bad_name_phi = next(c for c in rep_bad_name.checks if c.name == "zero_phi_static")
    assert bad_name_phi.passed is False
    assert any("secret" in err.lower() for err in bad_name_phi.errors)


def test_cgm_adapter_mmol_conversion_and_extreme_peaks_overflow(tmp_path: Path) -> None:
    """RECHAL-02: mmol/L 1e308 overflow skipped cleanly; summarize_cgm_readings handles non-finite & 1e308 peaks."""
    cgm_csv = tmp_path / "cgm_mmol_overflow.csv"
    cgm_csv.write_text(
        "Timestamp,Glucose Value (mmol/L)\n"
        "2026-01-01T08:00:00Z,1e308\n"
        "2026-01-01T08:05:00Z,5.5\n",
        encoding="utf-8",
    )
    obs = load_cgm_csv(cgm_csv, source="cgm_mmol_overflow.csv")
    assert obs, "Expected valid observations from remaining finite mmol/L row"
    for o in obs:
        assert math.isfinite(o.value), f"Non-finite CGM observation {o.metric}={o.value}"

    # Verify CLI ingest succeeds cleanly on the same file
    cgm_store = tmp_path / "cgm_store"
    proc = _run_cli("ingest", str(cgm_csv), "--store", str(cgm_store))
    assert proc.returncode == 0, f"hwm ingest failed: {proc.stderr}"
    assert "Traceback" not in proc.stderr

    # All-non-finite readings return None
    assert (
        summarize_cgm_readings(
            [
                CGMReading(datetime(2026, 1, 1, 8, 0, tzinfo=timezone.utc), float("nan")),
                CGMReading(datetime(2026, 1, 1, 8, 5, tzinfo=timezone.utc), float("inf")),
            ]
        )
        is None
    )

    # 2+ finite peaks at 1e308 must NOT overflow postprandial_peak to inf
    summary = summarize_cgm_readings(
        [
            CGMReading(datetime(2026, 1, 1, 8, 0, tzinfo=timezone.utc), 100.0),
            CGMReading(datetime(2026, 1, 1, 8, 5, tzinfo=timezone.utc), 1e308),
            CGMReading(datetime(2026, 1, 1, 8, 10, tzinfo=timezone.utc), 100.0),
            CGMReading(datetime(2026, 1, 1, 8, 15, tzinfo=timezone.utc), 1e308),
            CGMReading(datetime(2026, 1, 1, 8, 20, tzinfo=timezone.utc), 100.0),
        ]
    )
    assert summary is not None
    assert math.isfinite(summary.postprandial_peak_glucose_mg_dl)
    assert math.isfinite(summary.mean_glucose_mg_dl)
    assert math.isfinite(summary.gmi_pct)
    assert math.isfinite(summary.std_glucose_mg_dl)
    assert math.isfinite(summary.cv_pct)


def test_studio_assimilate_payload_branch_and_normalizer_reject_non_string_metadata(tmp_path: Path) -> None:
    """RESIDUAL-01: POST /api/assimilate payload branch & UniversalDataNormalizer reject non-string modality/observed_at."""
    # 1. Direct UniversalDataNormalizer checks
    norm = UniversalDataNormalizer()
    with pytest.raises(ValueError, match="observed_at"):
        norm.normalize_json_payload(
            {"observed_at": {"bad": 1}, "metrics": {"fasting_glucose_mg_dl": 95}},
            subject_pseudonym="SUBJ-NORM01",
        )
    with pytest.raises(ValueError, match="modality"):
        norm.normalize_json_payload(
            {"modality": ["blood_lab"], "metrics": {"fasting_glucose_mg_dl": 95}},
            subject_pseudonym="SUBJ-NORM01",
        )
    # Omitted / None defaults remain preserved
    ok_obs = norm.normalize_json_payload(
        {"observed_at": None, "modality": None, "metrics": {"fasting_glucose_mg_dl": 95}},
        subject_pseudonym="SUBJ-NORM01",
    )
    assert len(ok_obs) == 1
    assert ok_obs[0].modality == "blood_lab"

    # 2. Live Studio server POST /api/assimilate payload branch with zero disk mutation
    store_dir = tmp_path / "payload_guard_store"
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        base = srv.server_url
        hostile_payloads = [
            {
                "source_name": "p.json",
                "payload": {
                    "observed_at": {"bad": 1},
                    "modality": ["blood_lab"],
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
            {
                "source_name": "p.json",
                "payload": {
                    "modality": ["blood_lab"],
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
            {
                "source_name": "p.json",
                "payload": {
                    "observed_at": "2026-01-01T00:00:00Z\x00",
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
            {
                "source_name": "p.json",
                "payload": {
                    "modality": "   ",
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
            {
                "source_name": "p.json",
                "payload": {
                    "observations": [
                        {"modality": ["blood_lab"], "observed_at": "2026-01-01T00:00:00Z"}
                    ],
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
            {
                "source_name": "p.json",
                "payload": {
                    "observations": [
                        {"modality": "blood_lab", "observed_at": {"bad": 1}}
                    ],
                    "metrics": {"fasting_glucose_mg_dl": 96},
                },
            },
        ]
        for body in hostile_payloads:
            status, _, err = _http_json(f"{base}/api/assimilate", method="POST", body=body)
            assert status == 400, f"Expected 400 for {body!r}, got {status}: {err}"
            assert not store_dir.exists(), f"Disk mutated on rejected payload: {body!r}"
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def test_studio_server_rejects_cl_cl_smuggling_and_empty_transfer_encoding(tmp_path: Path) -> None:
    """RESIDUAL-02: Reject duplicate Content-Length (CL-CL), empty Transfer-Encoding, and bad CL with 400 + Connection: close."""
    srv = create_studio_server(tmp_path / "smuggle_store", host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = srv.server_address[:2]
        raw_probes = [
            # CL-CL request smuggling with pipelined GET /api/health
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Content-Length: 2\r\n"
                b"Content-Length: 50\r\n"
                b"\r\n"
                b"{}GET /api/health HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Connection: close\r\n\r\n"
            ),
            # Empty Transfer-Encoding header alongside Content-Length
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Transfer-Encoding:\r\n"
                b"Content-Length: 2\r\n"
                b"Connection: close\r\n"
                b"\r\n"
                b"{}"
            ),
            # Malformed Content-Length
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Content-Length: -5\r\n"
                b"\r\n"
                b"{}"
            ),
            (
                b"POST /api/simulate HTTP/1.1\r\n"
                b"Host: 127.0.0.1\r\n"
                b"Content-Length: abc\r\n"
                b"\r\n"
                b"{}"
            ),
        ]
        for raw_req in raw_probes:
            with socket.create_connection((host, port), timeout=5) as sock:
                sock.sendall(raw_req)
                chunks: list[bytes] = []
                while True:
                    data = sock.recv(4096)
                    if not data:
                        break
                    chunks.append(data)
                resp = b"".join(chunks).decode("utf-8", errors="replace")
                assert resp.count("HTTP/1.") == 1, f"Smuggled extra HTTP response detected: {resp!r}"
                header_part = resp.split("\r\n\r\n", 1)[0]
                assert "400" in header_part.splitlines()[0], f"Expected 400, got: {header_part}"
                assert "connection: close" in header_part.lower(), f"Missing Connection: close in {header_part}"
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def test_twinstore_blank_timestamp_reconciliation_and_int64_limit_clamping(tmp_path: Path) -> None:
    """LOW-1 & LOW-2: Blank JSON timestamp loses to valid SQLite snapshot; limit=10**20 clamps cleanly."""
    store_dir = tmp_path / "reconcile_limit_store"
    st = TwinStore(store_dir)
    st.append_observations(
        [
            NormalizedObservation(
                "fasting_glucose_mg_dl", 94.0, "mg/dL", "blood_lab", "2026-01-10T08:00:00Z", "lab.csv"
            )
        ],
        source_name="lab.csv",
        source_sha256="d" * 64,
    )
    st.record_vvuq_residual("2026-01-10T08:00:00Z", "fasting_glucose_mg_dl", 92.0, 94.0)
    ws_sql = WorldState(
        subject_pseudonym="SUBJ-LOW01",
        timestamp=datetime(2026, 1, 10, 8, 0, tzinfo=timezone.utc),
    )
    ws_sql.set_metric(ScaleLevel.PHYSIOLOGY, "fasting_glucose_mg_dl", 112.0)
    st.append_world_state(ws_sql)
    st.save()

    # LOW-1: Blank out latest_world_state timestamp in twin_state.json
    raw = json.loads((store_dir / "twin_state.json").read_text(encoding="utf-8"))
    raw["latest_world_state"]["timestamp"] = ""
    raw["latest_world_state"]["scales"]["physiology"]["fasting_glucose_mg_dl"] = 88.0
    (store_dir / "twin_state.json").write_text(json.dumps(raw), encoding="utf-8")

    reloaded = TwinStore(store_dir)
    assert reloaded.data["latest_world_state"]["timestamp"].startswith("2026-01-10")
    assert reloaded.data["latest_world_state"]["scales"]["physiology"]["fasting_glucose_mg_dl"] == 112.0

    # LOW-2: Oversized limit (> int64 max) never raises OverflowError
    huge_limit = 10**20
    assert len(reloaded.query_observations(limit=huge_limit)) == 1
    assert len(reloaded.query_vvuq_residuals(limit=huge_limit)) == 1
    assert len(reloaded.query_state_history(limit=huge_limit)) == 1

