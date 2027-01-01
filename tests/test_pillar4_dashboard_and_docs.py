"""Comprehensive tests for Pillar 4: Live Twin Dashboard (`hwm dashboard`) & Global Documentation."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import sys

import pytest

from human_worldmodel.cli import FORBIDDEN_EXTENSIONS, build_parser, main as cli_main
from human_worldmodel.coupling.assimilation import RECALIBRATION_CHECKLIST
import human_worldmodel.dashboard as dashboard_pkg
from human_worldmodel.dashboard import (
    DASHBOARD_ASSET_FILES,
    VALID_DASHBOARD_MODES,
    build_dashboard_html,
    build_dashboard_payload,
    load_benchmark_json,
    load_pareto_json,
    load_scenarios_json,
    read_dashboard_asset,
    write_dashboard_html,
)
from human_worldmodel.evolution.arena import EvolutionArena
from human_worldmodel.evolution.optimizer import CounterfactualParetoOptimizer
from human_worldmodel.plugins.registry import BioPluginRegistry
from human_worldmodel.studio3d.bundle import verify_zero_cdn_html
from human_worldmodel.twin.schema_validator import validate_against_schema
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

REPO_ROOT = Path(__file__).resolve().parents[1]
SYNTH_DIR = REPO_ROOT / "data" / "synthetic"
DASHBOARD_ASSETS_DIR = REPO_ROOT / "src" / "human_worldmodel" / "dashboard" / "assets"

M5_DOC_FILES: tuple[str, ...] = (
    "README.md",
    "docs/07-plugin-sdk-guide.md",
    "docs/08-3d-multiscale-studio-spec.md",
    "docs/09-api-reference.md",
    "docs/10-contributor-researcher-guide.md",
    "docs/adr/ADR-001-local-first-privacy-preserving-data-lake.md",
    "docs/adr/ADR-002-top-down-multiscale-boundary-bus.md",
    "docs/adr/ADR-003-event-sourced-sqlite-twin-store.md",
    "docs/adr/ADR-004-multi-rate-mechanistic-solvers-and-kalman-assimilation.md",
    "docs/adr/ADR-005-pure-webgl2-zero-cdn-pbr-3d-studio.md",
    "docs/adr/ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md",
)

EXPECTED_MESH_SLOTS: tuple[str, ...] = (
    "dermal_shell",
    "skeleton_spine",
    "skeleton_pelvis",
    "skeleton_femur_knee",
    "muscles_lower_limb",
    "muscles_trunk",
    "organ_heart",
    "organ_lungs",
    "organ_liver",
    "organ_kidneys",
    "fem_l4_l5_disc",
    "fem_knee_cartilage",
    "brain_cortex",
    "dti_tracts",
    "custom_micro_mesh",
)

EXPECTED_REST_ROUTES: tuple[str, ...] = (
    "/api/health",
    "/api/state",
    "/api/snapshot",
    "/api/simulate",
    "/api/assimilate",
    "/api/optimize",
    "/api/export/html",
)


def _make_populated_store(
    tmp_path: Path,
    *,
    subject_pseudonym: str = "SUBJ-DASH001",
    add_drift: bool = False,
    add_escalation: bool = False,
    add_mesh: bool = True,
) -> Path:
    store_dir = tmp_path / "twin_store"
    store = TwinStore(store_dir, subject_pseudonym=subject_pseudonym)
    updater = TwinUpdater(store)
    updater.ingest_file(SYNTH_DIR / "snuh_checkup_sample.csv")
    updater.ingest_file(SYNTH_DIR / "mri_anatomy_sample.json")

    if add_mesh:
        mesh_file = tmp_path / "liver_seg.stl"
        mesh_file.write_bytes(b"solid liver\nendsolid liver\n")
        store.register_mesh_asset(
            "organ_liver",
            mesh_file,
            modality="mri",
            fmt="stl",
            volume_ml=1420.5,
            fidelity="L2",
        )

    if add_drift:
        base_dt = datetime.now(timezone.utc) - timedelta(days=4)
        for day_offset in range(4):
            ts = (base_dt + timedelta(days=day_offset)).isoformat()
            store.record_vvuq_residual(
                observed_at=ts,
                metric="fasting_glucose_mg_dl",
                predicted=92.0,
                actual=135.0 + day_offset * 3.0,
                ci90_low=84.0,
                ci90_high=100.0,
                ci95_low=82.0,
                ci95_high=102.0,
                epistemic_std=3.0,
                aleatoric_std=4.0,
                source_sha256="a" * 64,
            )

    if add_escalation:
        store.data["clinical_escalations"] = [
            {
                "flag": "CLINICAL_ESCALATION_ADVISORY",
                "severity": "URGENT",
                "condition": "Severe acute hyperglycemia",
                "metric": "fasting_glucose_mg_dl",
                "value": 315.0,
                "unit": "mg/dL",
                "threshold": ">= 250 mg/dL",
                "observed_at": datetime.now(timezone.utc).isoformat(),
                "action": "Immediate clinical consultation with SNUH physician takes priority.",
            }
        ]
        store.save()

    store.close()
    return store_dir


def _find_playwright_python() -> str | None:
    candidates = [
        sys.executable,
        shutil.which("python3"),
        "/opt/pyenv/shims/python3",
        "/usr/bin/python3",
    ]
    seen: set[str] = set()
    for cand in candidates:
        if not cand or cand in seen:
            continue
        seen.add(cand)
        probe = subprocess.run(
            [cand, "-c", "import playwright.sync_api"],
            capture_output=True,
            text=True,
            check=False,
        )
        if probe.returncode == 0:
            return cand
    return None


# Test the generated standalone documents in a fresh page, without serving
# the private synthetic fixture directory. Some managed browsers block all
# file navigations. In that case Playwright can render the same HTML bytes
# on a blank page. Keep all request and console assertions active.
_OPEN_DASHBOARD = """
from playwright.sync_api import Error as BrowserError

def open_dashboard(page, path):
    # Chromium finishes loading its policy error page asynchronously.
    # Wait for that navigation to finish before replacing the document.
    blocked = False
    with page.expect_event("load"):
        try:
            page.goto(path.resolve().as_uri(), wait_until="load")
        except BrowserError as error:
            if "net::ERR_BLOCKED_BY_ADMINISTRATOR" not in str(error):
                raise
            blocked = True
    if blocked:
        page.goto("about:blank", wait_until="load")
        # The generated hybrid document can exceed 75 MB. Read exactly
        # this one synthetic artifact on a blank page so it never needs
        # a second, JSON-escaped copy in the Playwright transport.
        page.set_content('<input type="file">', wait_until="load")
        page.locator('input[type=file]').set_input_files(path)
        page.evaluate('''async () => {
            const html = await document.querySelector("input").files[0].text();
            document.open();
            document.write(html);
            document.close();
        }''')
        page.wait_for_function("() => document.readyState === 'complete' && !!window.__HWM_DASHBOARD_API__")
"""


def _run_playwright_script(py_bin: str, script: str) -> dict:
    proc = subprocess.run(
        [py_bin, "-c", _OPEN_DASHBOARD + script],
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )
    assert proc.returncode == 0, f"Playwright failed (rc={proc.returncode}):\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
    lines = [ln for ln in proc.stdout.splitlines() if ln.strip()]
    assert lines, f"Playwright returned empty stdout; stderr:\n{proc.stderr}"
    return json.loads(lines[-1])


# ---------------------------------------------------------------------------
# 1. Payload Contract, Read-Only Guarantee & All 3 Dashboard Modes
# ---------------------------------------------------------------------------


def test_dashboard_empty_nonexistent_store_is_strictly_readonly(tmp_path: Path) -> None:
    missing_store = tmp_path / "does_not_exist_store"
    assert not missing_store.exists()

    payload = build_dashboard_payload(store_dir=missing_store, mode="2d", days=5)
    assert not missing_store.exists(), "Empty/nonexistent TwinStore directory must NEVER be created on disk"

    assert payload["mode"] == "2d"
    assert payload["subject"]["has_store"] is False
    assert payload["subject"]["observations_count"] == 0
    assert payload["safety"]["drift_status"] == "OK"
    assert payload["safety"]["recalibration_checklist"] == list(RECALIBRATION_CHECKLIST)
    assert payload["vvuq"]["residuals_count"] == 0
    assert payload["vvuq"]["residuals"] == []
    assert len(payload["body_systems"]) == 10
    assert all(sys_row["current_fidelity"] == "L0" for sys_row in payload["body_systems"])
    assert all(sys_row["calibration_status"] == "Abstract / Surrogate" for sys_row in payload["body_systems"])
    assert len(payload["evolution_slots"]) == 7
    assert len(payload["posterior_parameters"]) == 18
    assert payload["kalman_summary"]["parameter_count"] == 18

    # Verify all 10 trajectory metrics + CI90 ribbons exist
    trajs = payload["trajectories"]
    assert "sedentary_short_sleep" in trajs
    assert "structured_training_recovery" in trajs
    assert len(trajs["sedentary_short_sleep"]) == 5
    sample_pt = trajs["structured_training_recovery"][-1]
    for metric_key, ci_key in (
        ("whole_body_resilience_score", "resilience_ci90"),
        ("biological_aging_pace", "aging_pace_ci90"),
        ("fasting_glucose_mg_dl", "glucose_ci90"),
        ("postprandial_peak_glucose_mg_dl", "postprandial_ci90"),
        ("hrv_rmssd_ms", "hrv_ci90"),
        ("resting_hr_bpm", "resting_hr_ci90"),
        ("l4_l5_disc_von_mises_mpa", "l4_l5_ci90"),
        ("peak_knee_jrf_bw", "knee_jrf_ci90"),
        ("cns_fatigue_index", "cns_fatigue_ci90"),
        ("systemic_inflammation_index", "inflammation_ci90"),
    ):
        assert metric_key in sample_pt
        assert isinstance(sample_pt[ci_key], list) and len(sample_pt[ci_key]) == 2
        assert sample_pt[ci_key][0] <= sample_pt[ci_key][1]


def test_dashboard_populated_store_readonly_and_zero_phi_basenames(tmp_path: Path) -> None:
    store_dir = _make_populated_store(tmp_path, add_drift=True, add_escalation=True, add_mesh=True)
    json_path = store_dir / "twin_state.json"
    sqlite_path = store_dir / "twin_store.sqlite"
    before_json = json_path.read_bytes()
    before_sqlite = sqlite_path.read_bytes()

    payload = build_dashboard_payload(store_dir=store_dir, mode="hybrid", days=5)

    # Strictly read-only: persisted bytes unchanged
    assert json_path.read_bytes() == before_json
    assert sqlite_path.read_bytes() == before_sqlite

    assert payload["subject"]["has_store"] is True
    assert payload["subject"]["subject_pseudonym"] == "SUBJ-DASH001"
    assert payload["subject"]["observations_count"] > 0
    assert payload["safety"]["drift_status"] == "RECALIBRATION_REQUIRED"
    assert len(payload["safety"]["drift_alerts"]) >= 1
    assert payload["safety"]["drift_alerts"][0]["recalibration_checklist"] == list(RECALIBRATION_CHECKLIST)
    assert len(payload["safety"]["clinical_escalations"]) == 1
    assert payload["vvuq"]["drift_flag"] == "RECALIBRATION_REQUIRED"
    assert len(payload["vvuq"]["residuals"]) >= 4
    assert "fasting_glucose_mg_dl" in payload["vvuq"]["by_metric"]
    assert any(s["calibration_status"] == "Subject-Calibrated" for s in payload["body_systems"])

    # Zero-PHI basename enforcement: temp path must NOT leak anywhere in HTML
    html_text = build_dashboard_html(payload, mode="hybrid")
    assert verify_zero_cdn_html(html_text) == []
    assert str(tmp_path) not in html_text
    for src_row in payload["lineage"]["ingested_sources"]:
        assert "/" not in src_row["source"] and "\\" not in src_row["source"]
    for mesh_row in payload["anatomical_meshes"]:
        assert "/" not in mesh_row["filename"] and "\\" not in mesh_row["filename"]


@pytest.mark.parametrize("mode", ["2d", "3d", "hybrid"])
def test_dashboard_all_three_modes_zero_cdn_and_valid_html(tmp_path: Path, mode: str) -> None:
    out_file = tmp_path / f"twin_{mode}.html"
    dest, payload = write_dashboard_html(
        out_file,
        store_dir=tmp_path / "empty_store",
        mode=mode,
        days=5,
    )
    assert dest == out_file and out_file.is_file()
    html_text = out_file.read_text(encoding="utf-8")
    assert verify_zero_cdn_html(html_text) == []
    assert payload["mode"] == mode
    assert "<!DOCTYPE html>" in html_text
    if mode == "3d":
        assert "hwm-gl-canvas" in html_text
    elif mode == "2d":
        assert "hwm-trajectory-svg" in html_text
        assert '"hasStudio3d": false' in html_text
    else:
        assert "hwm-trajectory-svg" in html_text
        assert '"hasStudio3d": true' in html_text
        assert '"studio3dHtml":' in html_text
        # Static srcdoc must NEVER be emitted in initial HTML
        assert 'srcdoc="' not in html_text


def test_dashboard_custom_scenarios_pareto_and_benchmark_json(tmp_path: Path) -> None:
    store_dir = _make_populated_store(tmp_path)

    # 1) Custom scenarios JSON combining intervention spec + cycling schedule + precomputed trajectory
    scenarios_path = tmp_path / "custom_scenarios.json"
    scenarios_path.write_text(
        json.dumps(
            {
                "zone2_endurance": {
                    "exercise_minutes": 60.0,
                    "exercise_intensity": 0.62,
                    "resistance_load_bw": 0.35,
                    "sleep_hours": 8.2,
                    "carbohydrate_grams": 220.0,
                    "protein_grams": 130.0,
                    "stress_index": 0.2,
                },
                "alternating_microcycle": [
                    {"exercise_minutes": 70.0, "exercise_intensity": 0.78, "resistance_load_bw": 0.85, "sleep_hours": 8.0},
                    {"exercise_minutes": 25.0, "exercise_intensity": 0.4, "resistance_load_bw": 0.0, "sleep_hours": 8.5},
                ],
                "external_reference_curve": [
                    {
                        "step_index": 1,
                        "timestamp": "2026-12-01T00:00:00+00:00",
                        "whole_body_resilience_score": 74.5,
                        "resilience_ci90": [71.0, 78.0],
                        "fasting_glucose_mg_dl": 89.0,
                        "glucose_ci90": [84.0, 94.0],
                    },
                    {
                        "step_index": 2,
                        "timestamp": "2026-12-02T00:00:00+00:00",
                        "whole_body_resilience_score": 76.2,
                        "resilience_ci90": [72.5, 79.9],
                        "fasting_glucose_mg_dl": 87.5,
                        "glucose_ci90": [82.5, 92.5],
                    },
                ],
            }
        ),
        encoding="utf-8",
    )

    # 2) Real Pareto report JSON from CounterfactualParetoOptimizer
    opt = CounterfactualParetoOptimizer(registry=BioPluginRegistry.with_builtin_pack())
    pareto_rep = opt.optimize(days=5, budget=10, seed=42).to_dict()
    pareto_path = tmp_path / "pareto.json"
    pareto_path.write_text(json.dumps(pareto_rep), encoding="utf-8")

    # 3) Real EvolutionArena benchmark JSON
    arena = EvolutionArena()
    bench_rep = arena.run_benchmark(slot_id="all", seed=42).to_dict()
    bench_path = tmp_path / "arena.json"
    bench_path.write_text(json.dumps(bench_rep), encoding="utf-8")

    out_html = tmp_path / "full_report.html"
    rc = cli_main(
        [
            "dashboard",
            "--store",
            str(store_dir),
            "--out",
            str(out_html),
            "--mode",
            "2d",
            "--days",
            "5",
            "--scenarios-json",
            str(scenarios_path),
            "--pareto-json",
            str(pareto_path),
            "--benchmark-json",
            str(bench_path),
        ]
    )
    assert rc == 0
    assert out_html.is_file()
    html_text = out_html.read_text(encoding="utf-8")
    assert verify_zero_cdn_html(html_text) == []
    assert "zone2_endurance" in html_text
    assert "alternating_microcycle" in html_text
    assert "external_reference_curve" in html_text
    assert bench_rep["reproducibility_hash"] in html_text

    # Also verify direct loader functions
    plans, precomp = load_scenarios_json(scenarios_path, days=5)
    assert set(plans.keys()) == {"zone2_endurance", "alternating_microcycle"}
    assert len(plans["alternating_microcycle"]) == 5
    assert "external_reference_curve" in precomp
    assert len(load_pareto_json(pareto_path)["pareto_front"]) == len(pareto_rep["pareto_front"])
    assert len(load_benchmark_json(bench_path)["slots"]) == 7


@pytest.mark.parametrize("mode", ["2d", "3d", "hybrid"])
def test_dashboard_adversarial_xss_urls_and_nel_pass_zero_cdn(tmp_path: Path, mode: str) -> None:
    adversarial_pseudo = (
        'SUBJ-ADV</script><script src="https://evil.example/x.js"></script>'
        "<!--c-->\u2028\u2029\u0085https://evil.example/p"
    )
    payload = build_dashboard_payload(store_dir=tmp_path / "missing", mode=mode, days=4)
    payload["subject"]["subject_pseudonym"] = adversarial_pseudo
    payload["safety"]["extrapolation_warnings"] = [
        'warn</script><img src="https://evil.example/a.png">\u0085line2',
    ]
    payload["world_state"]["scales"]["physiology"]["nan_probe"] = float("nan")
    payload["world_state"]["scales"]["physiology"]["inf_probe"] = float("inf")

    html_text = build_dashboard_html(
        payload,
        mode=mode,
        title='Dashboard </title><script>alert(1)</script>',
    )
    assert verify_zero_cdn_html(html_text) == []
    assert "</script><script src=" not in html_text
    assert "&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;" in html_text


# ---------------------------------------------------------------------------
# 2. CLI Fail-Fast Validation & Error Handling
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "bad_out",
    ["", "   ", ".", "..", "sub/", "sub/.", "sub/..", "bad\x00file.html"],
)
def test_cli_dashboard_rejects_invalid_out_fail_fast(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], bad_out: str
) -> None:
    rc = cli_main(["dashboard", "--store", str(tmp_path / "missing"), "--out", bad_out, "--mode", "2d"])
    assert rc == 1
    captured = capsys.readouterr()
    assert "Error:" in captured.err


def test_cli_dashboard_rejects_dir_file_ancestor_broken_symlink_and_bad_inputs(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # Existing directory as --out
    existing_dir = tmp_path / "adir"
    existing_dir.mkdir()
    assert cli_main(["dashboard", "--store", str(tmp_path / "none"), "--out", str(existing_dir)]) == 1
    assert "Error:" in capsys.readouterr().err

    # Non-directory ancestor as --out
    blocker = tmp_path / "not_a_dir"
    blocker.write_text("x", encoding="utf-8")
    assert cli_main(["dashboard", "--store", str(tmp_path / "none"), "--out", str(blocker / "rep.html")]) == 1
    assert "Error:" in capsys.readouterr().err

    # Broken symlink ancestor
    broken_link = tmp_path / "broken_link"
    broken_link.symlink_to(tmp_path / "nonexistent_target")
    assert cli_main(["dashboard", "--store", str(tmp_path / "none"), "--out", str(broken_link / "rep.html")]) == 1
    assert "Error:" in capsys.readouterr().err

    # Invalid --days
    out_ok = tmp_path / "rep.html"
    assert cli_main(["dashboard", "--store", str(tmp_path / "none"), "--out", str(out_ok), "--days", "0"]) == 1
    assert "Error:" in capsys.readouterr().err
    assert cli_main(["dashboard", "--store", str(tmp_path / "none"), "--out", str(out_ok), "--days", "91"]) == 1
    assert "Error:" in capsys.readouterr().err
    assert not out_ok.exists()

    # Missing/corrupt JSON files
    corrupt_json = tmp_path / "corrupt.json"
    corrupt_json.write_text("{not valid json", encoding="utf-8")
    for flag in ("--scenarios-json", "--pareto-json", "--benchmark-json"):
        assert cli_main(["dashboard", "--out", str(out_ok), "--mode", "2d", flag, str(tmp_path / "missing.json")]) == 1
        assert "Error:" in capsys.readouterr().err
        assert cli_main(["dashboard", "--out", str(out_ok), "--mode", "2d", flag, str(corrupt_json)]) == 1
        assert "Error:" in capsys.readouterr().err

    # File path passed as --store
    assert cli_main(["dashboard", "--store", str(blocker), "--out", str(out_ok), "--mode", "2d"]) == 1
    assert "Error:" in capsys.readouterr().err
    assert not out_ok.exists()


# ---------------------------------------------------------------------------
# 3. Static Asset Security & Node.js Syntax + Pure-JS Unit Tests
# ---------------------------------------------------------------------------


def test_dashboard_assets_static_security_and_node_syntax() -> None:
    for fname in DASHBOARD_ASSET_FILES:
        text = read_dashboard_asset(fname)
        assert "http://" not in text.lower(), f"Forbidden http:// found in {fname}"
        assert "https://" not in text.lower(), f"Forbidden https:// found in {fname}"

    js_text = read_dashboard_asset("dashboard.js")
    assert ".innerHTML" not in js_text
    assert ".outerHTML" not in js_text
    assert "insertAdjacentHTML" not in js_text

    # Asset allowlist traversal rejection
    with pytest.raises(ValueError):
        read_dashboard_asset("../generator.py")
    with pytest.raises(ValueError):
        read_dashboard_asset("unknown.js")

    node_bin = shutil.which("node")
    assert node_bin is not None, "node binary must be available to check dashboard.js"
    js_path = DASHBOARD_ASSETS_DIR / "dashboard.js"
    chk = subprocess.run([node_bin, "--check", str(js_path)], capture_output=True, text=True, check=False)
    assert chk.returncode == 0, f"node --check failed:\n{chk.stderr}"


def test_dashboard_js_pure_unit_tests_in_node() -> None:
    node_bin = shutil.which("node")
    assert node_bin is not None
    js_path = DASHBOARD_ASSETS_DIR / "dashboard.js"
    node_script = f"""
    const assert = require('assert');
    const D = require({json.dumps(str(js_path))});

    assert.strictEqual(D.TRAJECTORY_METRICS.length, 10);
    assert.strictEqual(D.DEFAULT_RECALIBRATION_CHECKLIST.length, 4);

    // computeAxisDomain edge cases
    const dNorm = D.computeAxisDomain([10, 20, 30], 0.1);
    assert(dNorm.min < 10 && dNorm.max > 30);
    const dFlat = D.computeAxisDomain([50, 50, null, NaN], 0.1);
    assert(dFlat.max > dFlat.min);
    const dEmpty = D.computeAxisDomain([null, undefined, NaN], 0.1);
    assert.deepStrictEqual(dEmpty, {{ min: 0, max: 1 }});

    // buildTrajectoryPlotModel
    const trajs = {{
      sedentary_short_sleep: [
        {{ step_index: 1, whole_body_resilience_score: 68, resilience_ci90: [64, 72] }},
        {{ step_index: 2, whole_body_resilience_score: 65, resilience_ci90: [61, 69] }},
      ],
      structured_training_recovery: [
        {{ step_index: 1, whole_body_resilience_score: 72, resilience_ci90: [69, 75] }},
        {{ step_index: 2, whole_body_resilience_score: 76, resilience_ci90: [73, 79] }},
      ],
    }};
    const modelAll = D.buildTrajectoryPlotModel(trajs, D.TRAJECTORY_METRICS[0], {{}});
    assert.strictEqual(modelAll.series.length, 2);
    assert(modelAll.series[0].pathD.startsWith('M '));
    assert(modelAll.series[0].ribbonPoints.split(' ').length === 4);
    const modelOne = D.buildTrajectoryPlotModel(trajs, D.TRAJECTORY_METRICS[0], {{ sedentary_short_sleep: false }});
    assert.strictEqual(modelOne.series.length, 1);

    // buildWaveformPlotModel
    const wf = D.buildWaveformPlotModel(
      {{ hours: [0, 1, 2], glucose_mg_dl: [90, 130, 105] }},
      [{{ key: 'glucose_mg_dl', label: 'Gluc', color: '#38BDF8' }}],
      null
    );
    assert.strictEqual(wf.series.length, 1);
    assert(wf.series[0].pathD.startsWith('M '));
    assert.strictEqual(wf.series[0].max, 130);

    // buildParetoPlotModel
    const pModel = D.buildParetoPlotModel(
      [
        {{ feasible: true, objectives: {{ whole_body_resilience_score: 75, biological_aging_pace: 0.94, structural_injury_risk_index: 0.18 }} }},
        {{ feasible: false, objectives: {{ whole_body_resilience_score: 82, biological_aging_pace: 0.91, structural_injury_risk_index: 0.52 }} }},
      ],
      {{ recommended_balanced: {{ objectives: {{ whole_body_resilience_score: 82, biological_aging_pace: 0.91 }} }} }}
    );
    assert.strictEqual(pModel.points.length, 2);
    assert.strictEqual(pModel.recommendedIndex, 1);
    assert.strictEqual(D.computeInjuryColor(0.15), '#34D399');
    assert.strictEqual(D.computeInjuryColor(0.32), '#FCD34D');
    assert.strictEqual(D.computeInjuryColor(0.45), '#FB7185');
    assert.strictEqual(D.truncateHash('abcdef1234567890', 8), 'abcdef12…');
    assert.strictEqual(D.formatNum(null, 2), '--');
    assert.strictEqual(D.formatNum(3.14159, 2), '3.14');
    console.log('NODE_UNIT_OK');
    """
    proc = subprocess.run([node_bin, "-e", node_script], capture_output=True, text=True, check=False)
    assert proc.returncode == 0, f"Node unit tests failed:\n{proc.stderr}"
    assert "NODE_UNIT_OK" in proc.stdout


# ---------------------------------------------------------------------------
# 4. Headless Chrome / Playwright Verification (2D, Hybrid WebGL2 & Empty)
# ---------------------------------------------------------------------------


def test_dashboard_headless_chrome_2d_populated_xss_and_interactivity(tmp_path: Path) -> None:
    py_bin = _find_playwright_python()
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    assert py_bin is not None, "Playwright Python interpreter must be available"
    assert chrome_bin is not None, "Headless Chrome binary must be available"

    xss_pseudo = 'SUBJ-XSS</script><img id="pwn" src="https://evil.test/x.png" onerror="window.__XSS__=1">'
    store_dir = _make_populated_store(
        tmp_path,
        subject_pseudonym=xss_pseudo,
        add_drift=True,
        add_escalation=True,
        add_mesh=True,
    )
    bench_rep = EvolutionArena().run_benchmark(slot_id="all", seed=42).to_dict()
    bench_path = tmp_path / "arena.json"
    bench_path.write_text(json.dumps(bench_rep), encoding="utf-8")

    out_html = tmp_path / "dash_2d_full.html"
    dest, _ = write_dashboard_html(
        out_html,
        store_dir=store_dir,
        mode="2d",
        days=5,
        optimize=True,
        optimize_budget=12,
        benchmark_json=bench_path,
    )
    assert verify_zero_cdn_html(dest.read_text(encoding="utf-8")) == []

    script = f"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

dest_path = Path({json.dumps(str(dest))})
page_errors, console_errors, ext_reqs = [], [], []
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path={json.dumps(chrome_bin)},
        headless=True,
        args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={{"width": 1280, "height": 900}})
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: ext_reqs.append(r.url) if not r.url.startswith(("file://", "data:", "about:", "blob:")) else None)

    open_dashboard(page, dest_path)
    stats = page.evaluate("() => window.__HWM_DASHBOARD_API__.getRenderedStats()")
    xss_check = page.evaluate("() => ({{ xss: typeof window.__XSS__, pwn: document.querySelector('#pwn') === null, meta: document.querySelector('#hwm-dash-subject-meta').textContent }})")

    # Test metric pill clicks
    page.click('button[data-metric-key="fasting_glucose_mg_dl"]')
    page.click('button[data-metric-key="peak_knee_jrf_bw"]')
    page.click('button[data-metric-key="systemic_inflammation_index"]')
    after_metric = page.evaluate("() => ({{ lines: document.querySelectorAll('#hwm-trajectory-svg path.traj-line').length, ribbons: document.querySelectorAll('#hwm-trajectory-svg polygon.ci90-ribbon').length }})")

    # Test scenario checkbox toggle
    cb = page.locator('input[data-scenario-toggle="sedentary_short_sleep"]')
    cb.uncheck()
    after_uncheck = page.evaluate("() => window.__HWM_DASHBOARD_API__.getRenderedStats().trajectorySeriesCount")
    cb.check()
    after_recheck = page.evaluate("() => window.__HWM_DASHBOARD_API__.getRenderedStats().trajectorySeriesCount")

    # Test Pareto circle click -> inspector updates
    pareto_btn = page.locator('#hwm-pareto-svg circle[data-pareto-idx]').first
    pareto_btn.click()
    inspector_txt = page.locator('#hwm-pareto-inspector').text_content()

    # Check 3 24h waveform SVGs
    wf_paths = page.evaluate("() => [document.querySelectorAll('#hwm-wf-glucose path').length, document.querySelectorAll('#hwm-wf-cardio path').length, document.querySelectorAll('#hwm-wf-bio path').length]")
    browser.close()

print(json.dumps({{
    "page_errors": page_errors,
    "console_errors": console_errors,
    "ext_reqs": ext_reqs,
    "stats": stats,
    "xss_check": xss_check,
    "after_metric": after_metric,
    "after_uncheck": after_uncheck,
    "after_recheck": after_recheck,
    "inspector_txt": inspector_txt,
    "wf_paths": wf_paths,
}}))
"""
    res = _run_playwright_script(py_bin, script)
    assert res["page_errors"] == []
    assert res["console_errors"] == []
    assert res["ext_reqs"] == []
    assert res["xss_check"]["xss"] == "undefined"
    assert res["xss_check"]["pwn"] is True
    assert "SUBJ-XSS" in res["xss_check"]["meta"]

    stats = res["stats"]
    assert stats["mode"] == "2d"
    assert stats["bodySystemsCount"] == 10
    assert stats["evolutionSlotsCount"] == 7
    assert stats["trajectorySeriesCount"] >= 2
    assert stats["ci90RibbonsCount"] >= 2
    assert stats["paretoPointsCount"] >= 1
    assert stats["lineageSourcesCount"] >= 1
    assert stats["posteriorParamsCount"] == 18
    assert stats["driftBannerVisible"] is True
    assert stats["escalationBannerVisible"] is True

    assert res["after_metric"]["lines"] >= 2
    assert res["after_metric"]["ribbons"] >= 2
    assert res["after_uncheck"] == stats["trajectorySeriesCount"] - 1
    assert res["after_recheck"] == stats["trajectorySeriesCount"]
    assert "Exercise" in res["inspector_txt"] and "Sleep" in res["inspector_txt"]
    assert res["wf_paths"][0] >= 1 and res["wf_paths"][1] >= 2 and res["wf_paths"][2] >= 3


def test_dashboard_headless_chrome_hybrid_lazy_3d_webgl2_and_empty_2d(tmp_path: Path) -> None:
    py_bin = _find_playwright_python()
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    assert py_bin is not None
    assert chrome_bin is not None

    hybrid_out = tmp_path / "dash_hybrid.html"
    write_dashboard_html(hybrid_out, store_dir=tmp_path / "missing", mode="hybrid", days=5)
    assert verify_zero_cdn_html(hybrid_out.read_text(encoding="utf-8")) == []

    empty_2d_out = tmp_path / "dash_empty_2d.html"
    write_dashboard_html(empty_2d_out, store_dir=tmp_path / "missing", mode="2d", days=5)

    script = f"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

hybrid_out_path = Path({json.dumps(str(hybrid_out))})
empty_2d_out_path = Path({json.dumps(str(empty_2d_out))})
page_errors, console_errors, ext_reqs = [], [], []

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path={json.dumps(chrome_bin)},
        headless=True,
        args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={{"width": 1280, "height": 800}})
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: ext_reqs.append(r.url) if not r.url.startswith(("file://", "data:", "about:", "blob:")) else None)

    # 1) Hybrid lazy 3D WebGL2 mount + tab switching
    open_dashboard(page, hybrid_out_path)
    before_tab = page.evaluate("() => ({{ mode: window.__HWM_DASHBOARD_API__.getMode(), tab: window.__HWM_DASHBOARD_API__.getActiveTab(), mounted: window.__HWM_DASHBOARD_API__.isStudio3DMounted() }})")

    page.click("#tab-btn-3d")
    page.wait_for_function("() => {{ const api = window.__HWM_DASHBOARD_API__.getStudio3DAPI(); return Boolean(api && api.getDiagnostics().frameCount >= 1); }}", timeout=25000)

    diag_initial = page.evaluate("() => window.__HWM_DASHBOARD_API__.getStudio3DAPI().getDiagnostics()")
    scale_l2 = page.evaluate("() => {{ const api = window.__HWM_DASHBOARD_API__.getStudio3DAPI(); api.setScale(2, true); api.renderFrameNow(); return api.getDiagnostics().activeScale; }}")
    scale_l5 = page.evaluate("() => {{ const api = window.__HWM_DASHBOARD_API__.getStudio3DAPI(); api.setScale(5, true); api.renderFrameNow(); return api.getDiagnostics().activeScale; }}")

    page.click("#tab-btn-2d")
    tab1_ok = page.evaluate("() => ({{ tab: window.__HWM_DASHBOARD_API__.getActiveTab(), svgLines: document.querySelectorAll('#hwm-trajectory-svg path.traj-line').length }})")
    page.click("#tab-btn-3d")
    tab2_again = page.evaluate("() => ({{ tab: window.__HWM_DASHBOARD_API__.getActiveTab(), mounted: window.__HWM_DASHBOARD_API__.isStudio3DMounted() }})")

    # 2) Empty 2D graceful states
    open_dashboard(page, empty_2d_out_path)
    empty_state = page.evaluate("() => ({{ paretoEmptyVisible: !document.querySelector('#hwm-pareto-empty').classList.contains('hidden'), driftVisible: window.__HWM_DASHBOARD_API__.getRenderedStats().driftBannerVisible, residualsText: document.querySelector('#hwm-vvuq-residuals-tbody').textContent }})")
    browser.close()

print(json.dumps({{
    "page_errors": page_errors,
    "console_errors": console_errors,
    "ext_reqs": ext_reqs,
    "before_tab": before_tab,
    "diag_initial": diag_initial,
    "scale_l2": scale_l2,
    "scale_l5": scale_l5,
    "tab1_ok": tab1_ok,
    "tab2_again": tab2_again,
    "empty_state": empty_state,
}}))
"""
    res = _run_playwright_script(py_bin, script)
    assert res["page_errors"] == []
    assert res["console_errors"] == []
    assert res["ext_reqs"] == []

    assert res["before_tab"] == {"mode": "hybrid", "tab": "2d", "mounted": False}
    diag = res["diag_initial"]
    assert diag["workspace"] == "world"
    assert diag["frameCount"] >= 1
    assert diag["webgl2"] is True
    assert diag["contextLost"] is False
    assert diag["shaderErrors"] == []
    assert diag["viewport"][0] >= 800 and diag["viewport"][1] >= 400
    assert diag["drawCalls"] > 0
    assert diag["triangleCount"] > 50000
    assert res["scale_l2"] == 2
    assert res["scale_l5"] == 5
    assert res["tab1_ok"]["tab"] == "2d" and res["tab1_ok"]["svgLines"] >= 2
    assert res["tab2_again"] == {"tab": "3d", "mounted": True}

    assert res["empty_state"]["paretoEmptyVisible"] is True
    assert res["empty_state"]["driftVisible"] is False
    assert "No prospective/retrospective VVUQ residuals" in res["empty_state"]["residualsText"]


# ---------------------------------------------------------------------------
# 5. Global Documentation, ADR & README Completeness and Integrity Tests
# ---------------------------------------------------------------------------


def test_docs_adr_and_readme_exist_and_nonempty() -> None:
    for rel in M5_DOC_FILES:
        path = REPO_ROOT / rel
        assert path.is_file(), f"Missing required documentation file: {rel}"
        text = path.read_text(encoding="utf-8")
        assert len(text) >= 1000, f"Documentation file {rel} is unexpectedly short ({len(text)} chars)"

    # Verify docs/01..06 remain present
    for prefix in ("01-", "02-", "03-", "04-", "05-", "06-"):
        matches = list((REPO_ROOT / "docs").glob(f"{prefix}*.md"))
        assert len(matches) == 1, f"Expected baseline doc matching docs/{prefix}*.md"


def test_all_markdown_relative_links_resolve() -> None:
    md_files: list[Path] = [REPO_ROOT / "README.md"]
    md_files.extend(sorted((REPO_ROOT / "docs").glob("*.md")))
    md_files.extend(sorted((REPO_ROOT / "docs" / "adr").glob("*.md")))

    fenced_re = re.compile(r"(```.*?```|~~~.*?~~~)", re.S)
    inline_code_re = re.compile(r"`[^`\n]+`")
    link_re = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")

    broken: list[str] = []
    for md_path in md_files:
        raw = md_path.read_text(encoding="utf-8")
        cleaned = fenced_re.sub("", raw)
        cleaned = inline_code_re.sub("", cleaned)
        for match in link_re.finditer(cleaned):
            target = match.group(1).strip()
            if not target or target.startswith("#"):
                continue
            low = target.lower()
            if low.startswith(("http://", "https://", "mailto:", "tel:", "data:")):
                continue
            # Strip optional markdown title and #anchor
            path_part = target.split()[0].split("#", 1)[0].strip("<>")
            if not path_part:
                continue
            resolved = (md_path.parent / path_part).resolve()
            if not resolved.exists():
                broken.append(f"{md_path.relative_to(REPO_ROOT)} -> {target}")
            try:
                resolved.relative_to(REPO_ROOT.resolve())
            except ValueError:
                broken.append(f"{md_path.relative_to(REPO_ROOT)} escapes repo root -> {target}")

    assert broken == [], f"Broken relative Markdown links detected: {broken}"


def test_docs_and_adrs_not_gitignored_or_forbidden() -> None:
    forbidden_substrings = ("patient", "phi", "secret")
    forbidden_suffixes = FORBIDDEN_EXTENSIONS | {".hdr", ".raw", ".img", ".pdf", ".sqlite"}

    for rel in M5_DOC_FILES:
        name_low = Path(rel).name.lower()
        for bad in forbidden_substrings:
            assert bad not in name_low, f"Filename trap '{bad}' found in {rel}"
        assert Path(rel).suffix.lower() not in forbidden_suffixes

    git_bin = shutil.which("git")
    if git_bin and (REPO_ROOT / ".git").exists():
        chk = subprocess.run(
            [git_bin, "check-ignore", "-v", *M5_DOC_FILES],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        assert chk.returncode == 1, f"One or more doc/ADR files are matched by .gitignore:\n{chk.stdout}"
        assert chk.stdout.strip() == ""

    assert cli_main(["audit-repo", "--root", str(REPO_ROOT)]) == 0


def test_docs_guardrails_and_cli_api_mesh_parity() -> None:
    readme_text = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
    doc08_text = (REPO_ROOT / "docs" / "08-3d-multiscale-studio-spec.md").read_text(encoding="utf-8")
    doc09_text = (REPO_ROOT / "docs" / "09-api-reference.md").read_text(encoding="utf-8")
    doc10_text = (REPO_ROOT / "docs" / "10-contributor-researcher-guide.md").read_text(encoding="utf-8")
    adr01_text = (REPO_ROOT / "docs" / "adr" / "ADR-001-local-first-privacy-preserving-data-lake.md").read_text(encoding="utf-8")
    adr06_text = (REPO_ROOT / "docs" / "adr" / "ADR-006-honest-l0-l5-fidelity-and-abstract-surrogate-contract.md").read_text(encoding="utf-8")

    # README links all 10 docs and all 6 ADRs
    for doc_path in sorted((REPO_ROOT / "docs").glob("*.md")):
        assert f"docs/{doc_path.name}" in readme_text, f"README missing link to docs/{doc_path.name}"
    for adr_path in sorted((REPO_ROOT / "docs" / "adr").glob("ADR-*.md")):
        assert f"docs/adr/{adr_path.name}" in readme_text, f"README missing link to docs/adr/{adr_path.name}"

    # Zero-PHI, ALARA, and Non-Diagnostic guardrails across core docs
    for label, text in (
        ("README.md", readme_text),
        ("docs/08", doc08_text),
        ("docs/10", doc10_text),
        ("ADR-001", adr01_text),
        ("ADR-006", adr06_text),
    ):
        assert "Zero-PHI" in text, f"{label} missing Zero-PHI notice"
        assert "ALARA" in text, f"{label} missing ALARA notice"
        assert "Non-Diagnostic" in text or "비진단" in text, f"{label} missing Non-Diagnostic notice"

    # Honest Fidelity contract terms in docs/08 and ADR-006
    for label, text in (("docs/08", doc08_text), ("ADR-006", adr06_text)):
        for token in ("L0", "L5", "Abstract / Surrogate", "Subject-Calibrated"):
            assert token in text, f"{label} missing Honest Fidelity token {token!r}"

    # Require each command by name so a missing entry cannot hide behind a new one.
    parser = build_parser()
    sub_actions = [a for a in parser._actions if getattr(a, "choices", None) and a.dest == "command"]
    assert len(sub_actions) == 1
    cli_commands = sorted(sub_actions[0].choices.keys())
    assert cli_commands == [
        "atlas", "audit-repo", "bio", "cohort", "dashboard", "evolution", "ingest",
        "optimize", "plugin", "plugins", "simulate", "simulate-demo", "status",
        "store", "studio", "trial",
    ]
    for cmd in cli_commands:
        assert f"`hwm {cmd}`" in doc09_text, f"docs/09 missing CLI command 'hwm {cmd}'"
        assert f"hwm {cmd}" in readme_text, f"README.md missing CLI command 'hwm {cmd}'"

    # Exact 15 anatomical mesh slots in docs/08
    for slot_id in EXPECTED_MESH_SLOTS:
        assert slot_id in doc08_text, f"docs/08 missing mesh slot ID {slot_id!r}"

    # Exact 7 REST routes in docs/09
    for route in EXPECTED_REST_ROUTES:
        assert route in doc09_text, f"docs/09 missing REST route {route!r}"

    # Exact human_worldmodel.dashboard exports in docs/09
    for sym in dashboard_pkg.__all__:
        assert sym in doc09_text, f"docs/09 missing dashboard export {sym!r}"

    assert VALID_DASHBOARD_MODES == frozenset({"2d", "3d", "hybrid"})


# ---------------------------------------------------------------------------
# 6. Iteration 2 Regression Tests (All 12 Consolidated Fixes)
# ---------------------------------------------------------------------------


def test_populated_store_preserves_uncertainty_provenance_and_baseline_intervention_alignment(
    tmp_path: Path,
) -> None:
    store_dir = _make_populated_store(tmp_path)

    # Inject adversarial POSIX/Windows/UNC paths into persisted provenance alongside normal tags
    state_file = store_dir / "twin_state.json"
    raw_state = json.loads(state_file.read_text(encoding="utf-8"))
    raw_state["latest_world_state"]["provenance"].extend(
        [
            "/home/secret_clinician/patient_checkup.csv",
            "C:\\Users\\PatientKim\\lab_panel.csv",
            "\\\\snuh-nas-01\\clinical_share\\liver_scan.nii.gz",
        ]
    )
    state_file.write_text(json.dumps(raw_state, indent=2), encoding="utf-8")

    payload = build_dashboard_payload(store_dir=store_dir, mode="2d", days=5)

    # 1) Populated TwinStore preserves uncertainty and provenance
    uq = payload["world_state"]["uncertainty"]
    assert len(uq) > 0
    assert "physiology.whole_body_resilience_score" in uq
    assert "physiology.fasting_glucose_mg_dl" in uq
    assert uq["physiology.fasting_glucose_mg_dl"]["ci90_low"] <= uq["physiology.fasting_glucose_mg_dl"]["ci90_high"]

    prov = payload["world_state"]["provenance"]
    assert len(prov) >= 9
    assert any(p.startswith("bio.metabolic_hepatic") for p in prov)
    # Zero-PHI directory stripping on provenance entries
    html_text = build_dashboard_html(payload, mode="2d")
    for forbidden_dir in ("secret_clinician", "PatientKim", "snuh-nas-01", "clinical_share"):
        assert forbidden_dir not in html_text
        assert all(forbidden_dir not in p for p in prov)

    # 2) Physical alignment between payload["intervention"], intraday_waveforms & L2_musculoskeletal
    iv = payload["intervention"]
    assert iv["exercise_minutes"] == pytest.approx(45.0)
    assert iv["exercise_intensity"] == pytest.approx(0.65)
    assert iv["resistance_load_bw"] == pytest.approx(0.5)
    assert max(payload["intraday_waveforms"]["muscle_activation"]) > 0.4
    assert payload["scale_views"]["L2_musculoskeletal"]["muscle_group_activation"]["quadriceps"] > 0.4

    # 3) Empty persisted uncertainty hydrates cleanly from probe_rec.state.uncertainty
    raw_state["latest_world_state"]["uncertainty"] = {}
    state_file.write_text(json.dumps(raw_state, indent=2), encoding="utf-8")
    payload_hydrated = build_dashboard_payload(store_dir=store_dir, mode="2d", days=5)
    uq_hydrated = payload_hydrated["world_state"]["uncertainty"]
    assert len(uq_hydrated) > 0
    assert "physiology.whole_body_resilience_score" in uq_hydrated
    assert "physiology.fasting_glucose_mg_dl" in uq_hydrated


def test_evolution_arena_real_contract_loader_and_playwright_rendering(tmp_path: Path) -> None:
    py_bin = _find_playwright_python()
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    assert py_bin is not None
    assert chrome_bin is not None

    # 1) Real EvolutionArena report (has summary.rejected_count & challenger_passed_safety)
    real_rep = EvolutionArena().run_benchmark(slot_id="all", seed=42).to_dict()
    assert "rejected_count" in real_rep["summary"]
    assert real_rep["summary"]["rejected_count"] >= 1

    # Inject a realistic safety-veto slot using ONLY real EvolutionArena fields (no safety_veto key)
    veto_rep = json.loads(json.dumps(real_rep))
    veto_rep["slots"][0]["promoted"] = False
    veto_rep["slots"][0]["challenger_passed_safety"] = False
    veto_rep["slots"][0].pop("safety_veto", None)
    veto_rep["slots"][0]["decision_reason"] = "Safety invariant breach: negative glucose excursion"
    veto_rep["decisions"][0]["promoted"] = False
    veto_rep["decisions"][0]["challenger"]["passed_safety"] = False
    veto_rep["decisions"][0]["decision_reason"] = veto_rep["slots"][0]["decision_reason"]
    veto_rep["summary"]["promoted_count"] = sum(1 for s in veto_rep["slots"] if s["promoted"])
    veto_rep["summary"]["rejected_count"] = sum(1 for s in veto_rep["slots"] if not s["promoted"])
    veto_rep["summary"]["safety_veto_count"] = sum(
        1 for s in veto_rep["slots"] if not s["challenger_passed_safety"]
    )
    veto_rep["summary"].pop("retained_count", None)

    bench_path = tmp_path / "arena_real_veto.json"
    bench_path.write_text(json.dumps(veto_rep), encoding="utf-8")

    # Loader derives safety_veto=True from challenger_passed_safety=False
    loaded = load_benchmark_json(bench_path)
    assert loaded["slots"][0]["safety_veto"] is True
    assert loaded["summary"]["rejected_count"] >= 1

    # Also test decisions-only fallback extraction of nested champion/challenger dicts
    dec_only = {
        "decisions": veto_rep["decisions"],
        "reproducibility_hash": veto_rep["reproducibility_hash"],
    }
    dec_only_path = tmp_path / "arena_decisions_only.json"
    dec_only_path.write_text(json.dumps(dec_only), encoding="utf-8")
    loaded_dec = load_benchmark_json(dec_only_path)
    assert len(loaded_dec["slots"]) == 7
    assert loaded_dec["slots"][0]["safety_veto"] is True
    assert loaded_dec["slots"][0]["champion_value"] == pytest.approx(
        veto_rep["decisions"][0]["champion"]["slot_metric_value"]
    )
    assert loaded_dec["slots"][0]["challenger_value"] == pytest.approx(
        veto_rep["decisions"][0]["challenger"]["slot_metric_value"]
    )
    assert loaded_dec["slots"][0]["benchmark_metric"] != ""
    assert loaded_dec["summary"]["safety_veto_count"] >= 1
    assert loaded_dec["summary"]["rejected_count"] == loaded_dec["summary"]["retained_count"]

    # 2) Render populated dashboard with real+veto benchmark and verify in Playwright
    store_dir = _make_populated_store(tmp_path)
    out_html = tmp_path / "arena_ui.html"
    write_dashboard_html(
        out_html,
        store_dir=store_dir,
        mode="2d",
        days=5,
        benchmark_json=bench_path,
    )
    html_text = out_html.read_text(encoding="utf-8")
    # Fix 12 checks: <code> tags instead of literal backticks & :focus-visible rules
    assert "<code>configs/body_systems_10yr.yaml</code>" in html_text
    assert "<code>configs/ai_evolution_slots.yaml</code>" in html_text
    assert "(`configs/body_systems_10yr.yaml`)" not in html_text
    assert "(`configs/ai_evolution_slots.yaml`)" not in html_text
    assert ".tab-btn:focus-visible" in html_text
    assert ".metric-pill:focus-visible" in html_text
    assert ".pareto-point:focus-visible" in html_text

    expected_retained = str(veto_rep["summary"]["rejected_count"])
    script = f"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

out_html_path = Path({json.dumps(str(out_html))})
page_errors, console_errors = [], []
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path={json.dumps(chrome_bin)},
        headless=True,
        args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={{"width": 1280, "height": 900}})
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    open_dashboard(page, out_html_path)

    arena_cards = page.evaluate('''() => {{
        const out = {{}};
        document.querySelectorAll('#hwm-arena-summary .vvuq-kpi').forEach(el => {{
            const k = el.querySelector('.vvuq-kpi-label')?.textContent?.trim();
            const v = el.querySelector('.vvuq-kpi-val')?.textContent?.trim();
            if (k) out[k] = v;
        }});
        return out;
    }}''')
    veto_pills = page.evaluate('''() => Array.from(
        document.querySelectorAll('#hwm-evolution-tbody span.status-pill.pill-rose')
    ).map(el => el.textContent.trim())''')
    kpi_cis = page.evaluate('''() => Array.from(
        document.querySelectorAll('#hwm-kpi-strip .kpi-ci')
    ).map(el => el.textContent.trim())''')
    browser.close()

print(json.dumps({{
    "page_errors": page_errors,
    "console_errors": console_errors,
    "arena_cards": arena_cards,
    "veto_pills": veto_pills,
    "kpi_cis": kpi_cis,
}}))
"""
    res = _run_playwright_script(py_bin, script)
    assert res["page_errors"] == []
    assert res["console_errors"] == []
    assert res["arena_cards"]["Retained"] == expected_retained
    assert int(res["arena_cards"]["Retained"]) > 0
    assert "SAFETY VETO" in res["veto_pills"]
    # Panel 1 Executive KPI cards on populated store show genuine 90% CI intervals
    assert any(txt.startswith("90% CI [") for txt in res["kpi_cis"])


@pytest.mark.parametrize(
    "corrupt_content",
    [
        "[]",
        '"abc"',
        "42",
        "null",
        "true",
        json.dumps({"subject_pseudonym": "SUBJ-1", "plugin_states": "bad"}),
        json.dumps({"subject_pseudonym": "SUBJ-1", "plugin_states": {"bio.metabolic_hepatic": "bad"}}),
        json.dumps({"subject_pseudonym": "SUBJ-1", "latest_world_state": {"scales": "bad"}}),
        json.dumps({"subject_pseudonym": "SUBJ-1", "ingested_sources": "not_a_list"}),
        json.dumps({"subject_pseudonym": "SUBJ-1", "vvuq_residuals": 123}),
    ],
)
def test_corrupt_twin_state_json_rejected_cleanly_zero_traceback(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], corrupt_content: str
) -> None:
    store_dir = tmp_path / "corrupt_store"
    store_dir.mkdir()
    (store_dir / "twin_state.json").write_text(corrupt_content, encoding="utf-8")
    out_html = tmp_path / "should_not_exist.html"

    rc = cli_main(["dashboard", "--store", str(store_dir), "--out", str(out_html), "--mode", "2d"])
    captured = capsys.readouterr()
    assert rc == 1
    assert "Error:" in captured.err
    assert "Traceback" not in captured.err
    assert not out_html.exists()


def test_corrupt_twin_state_json_subprocess_zero_traceback(tmp_path: Path) -> None:
    store_dir = tmp_path / "corrupt_subproc"
    store_dir.mkdir()
    (store_dir / "twin_state.json").write_text("[]", encoding="utf-8")
    out_html = tmp_path / "out.html"

    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "human_worldmodel.cli",
            "dashboard",
            "--store",
            str(store_dir),
            "--out",
            str(out_html),
            "--mode",
            "2d",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 1
    assert "Error:" in proc.stderr
    assert "Traceback" not in proc.stderr
    assert not out_html.exists()


def test_broken_symlink_passed_directly_as_out_rejected_fail_fast(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    broken_sym = tmp_path / "broken_out.html"
    target = tmp_path / "nonexistent_target.html"
    broken_sym.symlink_to(target)
    assert broken_sym.is_symlink() and not broken_sym.exists()

    # 1) CLI rejects fail-fast and preserves broken symlink untouched
    rc = cli_main(
        ["dashboard", "--store", str(tmp_path / "missing_store"), "--out", str(broken_sym), "--mode", "2d"]
    )
    err = capsys.readouterr().err
    assert rc == 1
    assert "Error:" in err
    assert "broken symlink" in err.lower()
    assert broken_sym.is_symlink() and not broken_sym.exists()
    assert not target.exists()

    # 2) Direct Python API write_dashboard_html() rejects fail-fast and preserves symlink
    with pytest.raises(ValueError, match="broken symlink"):
        write_dashboard_html(broken_sym, store_dir=tmp_path / "missing_store", mode="2d")
    assert broken_sym.is_symlink() and not broken_sym.exists()
    assert not target.exists()


def test_pareto_and_scenarios_loader_hardening(tmp_path: Path) -> None:
    # 1) Bare empty Pareto list rejected
    empty_list = tmp_path / "pareto_empty_list.json"
    empty_list.write_text("[]", encoding="utf-8")
    with pytest.raises(ValueError, match="at least one solution"):
        load_pareto_json(empty_list)

    # Structured empty report dict remains allowed
    empty_report = tmp_path / "pareto_empty_report.json"
    empty_report.write_text(json.dumps({"status": "NO_FEASIBLE", "pareto_front": []}), encoding="utf-8")
    loaded_empty = load_pareto_json(empty_report)
    assert loaded_empty["pareto_front"] == []
    assert loaded_empty["feasible_count"] == 0

    # 2) Non-dict protocol / safety_metrics / objectives rejected
    for bad_name, bad_payload in (
        (
            "bad_protocol",
            {
                "pareto_front": [
                    {
                        "objectives": {"whole_body_resilience_score": 75.0, "biological_aging_pace": 0.95},
                        "protocol": "not_a_dict",
                    }
                ]
            },
        ),
        (
            "bad_safety_metrics",
            {
                "pareto_front": [
                    {
                        "objectives": {"whole_body_resilience_score": 75.0, "biological_aging_pace": 0.95},
                        "safety_metrics": "not_a_dict",
                    }
                ]
            },
        ),
        (
            "bad_objectives",
            {"pareto_front": [{"objectives": "not_a_dict"}]},
        ),
        (
            "sleep_out_of_range",
            {
                "pareto_front": [
                    {
                        "objectives": {"whole_body_resilience_score": 75.0, "biological_aging_pace": 0.95},
                        "protocol": {"sleep_hours": 99.0},
                    }
                ]
            },
        ),
        (
            "stress_out_of_range",
            {
                "pareto_front": [
                    {
                        "objectives": {"whole_body_resilience_score": 75.0, "biological_aging_pace": 0.95},
                        "protocol": {"stress_index": -1.0},
                    }
                ]
            },
        ),
    ):
        p = tmp_path / f"{bad_name}.json"
        p.write_text(json.dumps(bad_payload), encoding="utf-8")
        with pytest.raises(ValueError):
            load_pareto_json(p)

    # 3) Valid raw top-level Pareto list accurately computes feasible_count and infeasible_count
    valid_list = tmp_path / "pareto_valid_list.json"
    valid_list.write_text(
        json.dumps(
            [
                {
                    "feasible": True,
                    "objectives": {"whole_body_resilience_score": 76.0, "biological_aging_pace": 0.94},
                    "protocol": {"exercise_minutes": 45.0, "sleep_hours": 8.0, "stress_index": 0.2},
                },
                {
                    "feasible": True,
                    "objectives": {"whole_body_resilience_score": 78.0, "biological_aging_pace": 0.93},
                    "protocol": {"exercise_minutes": 60.0, "sleep_hours": 7.5, "stress_index": 0.3},
                },
                {
                    "feasible": False,
                    "objectives": {"whole_body_resilience_score": 82.0, "biological_aging_pace": 0.91},
                    "protocol": {"exercise_minutes": 90.0, "sleep_hours": 6.0, "stress_index": 0.4},
                },
            ]
        ),
        encoding="utf-8",
    )
    loaded_list = load_pareto_json(valid_list)
    assert loaded_list["feasible_count"] == 2
    assert loaded_list["infeasible_count"] == 1
    assert len(loaded_list["pareto_front"]) == 3

    # 4) load_scenarios_json() rejects empty scenario dicts
    for idx, bad_scen in enumerate(
        (
            {"s1": {}},
            {"s1": {"intervention": {}}},
            {"s1": [{}]},
        )
    ):
        sp = tmp_path / f"empty_scen_{idx}.json"
        sp.write_text(json.dumps(bad_scen), encoding="utf-8")
        with pytest.raises(ValueError, match="at least one valid intervention field"):
            load_scenarios_json(sp, days=5)


def test_sparse_null_day_trajectory_alignment_in_node_and_playwright(tmp_path: Path) -> None:
    node_bin = shutil.which("node")
    py_bin = _find_playwright_python()
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    assert node_bin is not None
    assert py_bin is not None
    assert chrome_bin is not None

    # 1) Node.js unit check on pointsByDay lookup for sparse null-day trajectory
    js_path = DASHBOARD_ASSETS_DIR / "dashboard.js"
    node_script = f"""
    const assert = require('assert');
    const D = require({json.dumps(str(js_path))});
    const trajs = {{
      toString: [
        {{ step_index: 1, whole_body_resilience_score: 68.0, resilience_ci90: [65.0, 71.0] }},
        {{ step_index: 2, whole_body_resilience_score: null, resilience_ci90: null }},
        {{ step_index: 3, whole_body_resilience_score: 88.0, resilience_ci90: [85.0, 91.0] }},
      ],
    }};
    const model = D.buildTrajectoryPlotModel(trajs, D.TRAJECTORY_METRICS[0], {{}});
    assert.strictEqual(model.series.length, 1);
    const s = model.series[0];
    assert.strictEqual(s.points.length, 2);
    assert.strictEqual(s.points[0].dayIndex, 0);
    assert.strictEqual(s.points[1].dayIndex, 2);
    assert.strictEqual(s.pointsByDay[0].value, 68.0);
    assert.strictEqual(s.pointsByDay[1], undefined);
    assert.strictEqual(s.pointsByDay[2].value, 88.0);
    console.log('SPARSE_NODE_OK');
    """
    nproc = subprocess.run([node_bin, "-e", node_script], capture_output=True, text=True, check=False)
    assert nproc.returncode == 0, f"Node sparse check failed:\n{nproc.stderr}"
    assert "SPARSE_NODE_OK" in nproc.stdout

    # 2) Playwright live click verification across Day 1, Day 2 (null), and Day 3
    scenarios_path = tmp_path / "sparse_scenarios.json"
    scenarios_path.write_text(
        json.dumps(
            {
                "toString": [
                    {
                        "step_index": 1,
                        "timestamp": "2026-12-01T00:00:00+00:00",
                        "whole_body_resilience_score": 68.0,
                        "resilience_ci90": [65.0, 71.0],
                    },
                    {
                        "step_index": 2,
                        "timestamp": "2026-12-02T00:00:00+00:00",
                        "whole_body_resilience_score": None,
                        "resilience_ci90": None,
                    },
                    {
                        "step_index": 3,
                        "timestamp": "2026-12-03T00:00:00+00:00",
                        "whole_body_resilience_score": 88.0,
                        "resilience_ci90": [85.0, 91.0],
                    },
                ]
            }
        ),
        encoding="utf-8",
    )
    out_html = tmp_path / "sparse_traj.html"
    write_dashboard_html(
        out_html,
        store_dir=tmp_path / "missing_store",
        mode="2d",
        days=3,
        scenarios_json=scenarios_path,
    )

    script = f"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

out_html_path = Path({json.dumps(str(out_html))})
page_errors, console_errors = [], []
with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path={json.dumps(chrome_bin)},
        headless=True,
        args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={{"width": 1280, "height": 900}})
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    open_dashboard(page, out_html_path)

    results = {{}}
    for day_idx in (0, 1, 2):
        page.locator(f'#hwm-trajectory-svg rect[data-day-idx="{{day_idx}}"]').click(force=True)
        tip = page.locator('#hwm-traj-tooltip').text_content()
        radii = page.evaluate('''() => {{
            const out = {{}};
            document.querySelectorAll('#hwm-trajectory-svg circle[data-scenario="toString"]').forEach(c => {{
                out[c.getAttribute('data-day-index')] = c.getAttribute('r');
            }});
            return out;
        }}''')
        results[str(day_idx)] = {{"tooltip": tip, "radii": radii}}
    browser.close()

print(json.dumps({{
    "page_errors": page_errors,
    "console_errors": console_errors,
    "results": results,
}}))
"""
    res = _run_playwright_script(py_bin, script)
    assert res["page_errors"] == []
    assert res["console_errors"] == []

    # Day 1 (idx 0): toString=68.0, circle 0 enlarged (5.2), circle 2 normal (3.4)
    assert "toString=68.0" in res["results"]["0"]["tooltip"]
    assert res["results"]["0"]["radii"] == {"0": "5.2", "2": "3.4"}

    # Day 2 (idx 1, null): toString must NOT appear (never displays Day 3's 88.0), neither circle enlarged
    assert "toString=" not in res["results"]["1"]["tooltip"]
    assert "88.0" not in res["results"]["1"]["tooltip"]
    assert res["results"]["1"]["radii"] == {"0": "3.4", "2": "3.4"}

    # Day 3 (idx 2): toString=88.0, circle 2 enlarged (5.2), circle 0 normal (3.4)
    assert "toString=88.0" in res["results"]["2"]["tooltip"]
    assert res["results"]["2"]["radii"] == {"0": "3.4", "2": "5.2"}


def test_docs_slot_id_and_metadata_parity() -> None:
    import yaml

    slots_yaml = yaml.safe_load(
        (REPO_ROOT / "configs" / "ai_evolution_slots.yaml").read_text(encoding="utf-8")
    )
    valid_slots = {s["slot_id"] for s in slots_yaml["slots"]} | {"all"}

    doc_paths = [
        REPO_ROOT / "README.md",
        REPO_ROOT / "docs" / "07-plugin-sdk-guide.md",
        REPO_ROOT / "docs" / "08-3d-multiscale-studio-spec.md",
        REPO_ROOT / "docs" / "09-api-reference.md",
        REPO_ROOT / "docs" / "10-contributor-researcher-guide.md",
        *sorted((REPO_ROOT / "docs" / "adr").glob("ADR-*.md")),
    ]
    found_slots: list[tuple[str, str]] = []
    for p in doc_paths:
        txt = p.read_text(encoding="utf-8")
        for m in re.finditer(r"--slot\s+([A-Za-z0-9_.\-]+)", txt):
            slot_ref = m.group(1)
            found_slots.append((p.name, slot_ref))
            assert slot_ref in valid_slots, (
                f"{p.relative_to(REPO_ROOT)} references unknown --slot '{slot_ref}'; "
                f"valid slots: {sorted(valid_slots)}"
            )
    assert len(found_slots) >= 2

    # Verify docs/07 ConformanceCheckResult.name & metabolic_timeseries
    doc07 = (REPO_ROOT / "docs" / "07-plugin-sdk-guide.md").read_text(encoding="utf-8")
    assert "`check_name`" not in doc07
    assert "(`name`)" in doc07
    assert "--slot metabolic_timeseries" in doc07
    assert "metabolic_minimal_model" not in doc07

    # Verify docs/10 [ml] extra comment matches pyproject.toml
    doc10 = (REPO_ROOT / "docs" / "10-contributor-researcher-guide.md").read_text(encoding="utf-8")
    assert "torch, pydantic" in doc10
    assert "onnxruntime" not in doc10


# ---------------------------------------------------------------------------
# 7. Iteration 3 Surgical Hardening Regression Tests (4 Backend/Security Fixes)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("list_key", "bad_elem"),
    [
        ("vvuq_residuals", "not_a_dict"),
        ("ingested_sources", 123),
        ("anatomical_meshes", "bad_mesh"),
        ("drift_alerts", 42),
        ("clinical_escalations", "bad"),
    ],
)
def test_corrupt_twin_state_non_dict_list_elements_rejected_cleanly(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    list_key: str,
    bad_elem: object,
) -> None:
    store_dir = tmp_path / f"corrupt_{list_key}"
    store_dir.mkdir()
    (store_dir / "twin_state.json").write_text(
        json.dumps({"subject_pseudonym": "SUBJ-1", list_key: [bad_elem]}),
        encoding="utf-8",
    )
    out_html = tmp_path / f"out_{list_key}.html"

    rc = cli_main(["dashboard", "--store", str(store_dir), "--out", str(out_html), "--mode", "2d"])
    captured = capsys.readouterr()
    assert rc == 1
    assert "Error:" in captured.err
    assert f"{list_key}[0]" in captured.err
    assert "Traceback" not in captured.err
    assert not out_html.exists()

    # Subprocess verification for zero uncaught AttributeError traceback
    if list_key == "vvuq_residuals":
        proc = subprocess.run(
            [
                sys.executable,
                "-m",
                "human_worldmodel.cli",
                "dashboard",
                "--store",
                str(store_dir),
                "--out",
                str(out_html),
                "--mode",
                "2d",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 1
        assert "Error:" in proc.stderr
        assert "Traceback" not in proc.stderr
        assert not out_html.exists()


def test_provenance_zero_phi_directory_stripping_all_path_forms(tmp_path: Path) -> None:
    from human_worldmodel.dashboard.generator import (
        _sanitize_provenance_entry,
        _world_state_from_store_dict,
    )

    cases: list[tuple[str, str]] = [
        ("C:/Users/Patient Kim/SNUH Clinical/labs.csv", "labs.csv"),
        (
            "ingested:/home/secret_clinician/Patient Records/snuh_labs.csv",
            "ingested:snuh_labs.csv",
        ),
        ("secret_clinician/patient_kim/labs.csv", "labs.csv"),
        ("file:///home/secret_clinician/Patient Kim/labs.csv", "labs.csv"),
        ("\\\\snuh-nas-01\\clinical share\\Patient Kim\\labs.csv", "labs.csv"),
        ("ingested:C:\\Users\\Patient Kim\\labs.csv", "ingested:labs.csv"),
        ("bio.metabolic_hepatic(L1)", "bio.metabolic_hepatic(L1)"),
        ("multirate_step:day_1", "multirate_step:day_1"),
    ]

    for raw_entry, expected in cases:
        sanitized = _sanitize_provenance_entry(raw_entry)
        assert sanitized == expected
        assert "/" not in sanitized
        assert "\\" not in sanitized

    ws = _world_state_from_store_dict(
        {"scales": {}, "provenance": [raw for raw, _ in cases]},
        "SUBJ-TEST",
    )
    assert ws.provenance == [exp for _, exp in cases]
    assert all("/" not in p and "\\" not in p for p in ws.provenance)

    # End-to-end check inside populated TwinStore -> dashboard HTML
    store_dir = _make_populated_store(tmp_path)
    state_file = store_dir / "twin_state.json"
    raw_state = json.loads(state_file.read_text(encoding="utf-8"))
    raw_state["latest_world_state"]["provenance"].extend([raw for raw, _ in cases])
    state_file.write_text(json.dumps(raw_state, indent=2), encoding="utf-8")

    payload = build_dashboard_payload(store_dir=store_dir, mode="2d", days=3)
    html_text = build_dashboard_html(payload, mode="2d")
    prov = payload["world_state"]["provenance"]
    assert all("/" not in p and "\\" not in p for p in prov)
    assert "ingested:snuh_labs.csv" in prov
    assert "bio.metabolic_hepatic(L1)" in prov
    assert "multirate_step:day_1" in prov

    for forbidden_token in (
        "secret_clinician",
        "Patient Kim",
        "Patient Records",
        "SNUH Clinical",
        "patient_kim",
        "snuh-nas-01",
        "clinical share",
    ):
        assert forbidden_token not in html_text
        assert all(forbidden_token not in p for p in prov)


@pytest.mark.parametrize(
    ("bad_payload", "expected_field"),
    [
        (
            {
                "decisions": [
                    {
                        "slot_id": "s1",
                        "champion": "not_a_dict",
                        "challenger": {"slot_metric_value": 5.0},
                    }
                ]
            },
            "decisions[0].champion",
        ),
        (
            {
                "decisions": [
                    {
                        "slot_id": "s1",
                        "champion": {"slot_metric_value": 5.0},
                        "challenger": [1, 2, 3],
                    }
                ]
            },
            "decisions[0].challenger",
        ),
        (
            {
                "decisions": [
                    {
                        "slot_id": "s1",
                        "champion": 42,
                        "challenger": 99,
                    }
                ]
            },
            "decisions[0].champion",
        ),
        (
            {
                "slots": [{"slot_id": "s1", "promoted": False}],
                "decisions": [
                    {
                        "slot_id": "s1",
                        "champion": {"slot_metric_value": 5.0},
                        "challenger": "bad_challenger",
                    }
                ],
            },
            "decisions[0].challenger",
        ),
    ],
)
def test_load_benchmark_json_rejects_non_dict_champion_and_challenger(
    tmp_path: Path,
    bad_payload: dict[str, object],
    expected_field: str,
) -> None:
    bench_path = tmp_path / "bad_benchmark.json"
    bench_path.write_text(json.dumps(bad_payload), encoding="utf-8")
    with pytest.raises(ValueError, match=re.escape(expected_field)):
        load_benchmark_json(bench_path)


def test_world_state_resilient_optional_uncertainty_bounds_sanitization(tmp_path: Path) -> None:
    from human_worldmodel.dashboard.generator import _world_state_from_store_dict

    corrupt_uncertainty = {
        "m_inverted_ci50": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "ci50_low": 95.0,
            "ci50_high": 85.0,
        },
        "m_ci50_outside_ci90": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "ci50_low": 70.0,
            "ci50_high": 110.0,
        },
        "m_ci95_inside_ci90": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "ci95_low": 85.0,
            "ci95_high": 95.0,
        },
        "m_neg_epistemic": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "epistemic_std": -1.5,
            "aleatoric_std": 1.2,
        },
        "m_neg_aleatoric": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "epistemic_std": 2.0,
            "aleatoric_std": -0.5,
        },
        "m_partial_and_bool": {
            "ci90_low": 80.0,
            "ci90_high": 100.0,
            "ci50_low": 85.0,
            "ci95_low": True,
            "ci95_high": 110.0,
            "epistemic_std": False,
        },
        "m_valid_with_swapped_ci90": {
            "ci90_low": 100.0,
            "ci90_high": 80.0,
            "ci50_low": 85.0,
            "ci50_high": 95.0,
            "ci95_low": 75.0,
            "ci95_high": 105.0,
            "epistemic_std": 2.5,
            "aleatoric_std": 1.5,
        },
    }

    ws = _world_state_from_store_dict(
        {"scales": {}, "uncertainty": corrupt_uncertainty},
        "SUBJ-UQ-TEST",
    )

    assert len(ws.uncertainty) == len(corrupt_uncertainty)
    for key, u in ws.uncertainty.items():
        assert u.ci90_low == pytest.approx(80.0), key
        assert u.ci90_high == pytest.approx(100.0), key

    assert ws.uncertainty["m_inverted_ci50"].ci50_low is None
    assert ws.uncertainty["m_inverted_ci50"].ci50_high is None
    assert ws.uncertainty["m_ci50_outside_ci90"].ci50_low is None
    assert ws.uncertainty["m_ci50_outside_ci90"].ci50_high is None
    assert ws.uncertainty["m_ci95_inside_ci90"].ci95_low is None
    assert ws.uncertainty["m_ci95_inside_ci90"].ci95_high is None
    assert ws.uncertainty["m_neg_epistemic"].epistemic_std is None
    assert ws.uncertainty["m_neg_epistemic"].aleatoric_std == pytest.approx(1.2)
    assert ws.uncertainty["m_neg_aleatoric"].epistemic_std == pytest.approx(2.0)
    assert ws.uncertainty["m_neg_aleatoric"].aleatoric_std is None
    assert ws.uncertainty["m_partial_and_bool"].ci50_low is None
    assert ws.uncertainty["m_partial_and_bool"].ci50_high is None
    assert ws.uncertainty["m_partial_and_bool"].ci95_low is None
    assert ws.uncertainty["m_partial_and_bool"].ci95_high is None
    assert ws.uncertainty["m_partial_and_bool"].epistemic_std is None

    valid_u = ws.uncertainty["m_valid_with_swapped_ci90"]
    assert valid_u.ci50_low == pytest.approx(85.0)
    assert valid_u.ci50_high == pytest.approx(95.0)
    assert valid_u.ci95_low == pytest.approx(75.0)
    assert valid_u.ci95_high == pytest.approx(105.0)
    assert valid_u.epistemic_std == pytest.approx(2.5)
    assert valid_u.aleatoric_std == pytest.approx(1.5)

    # End-to-end build_dashboard_payload() succeeds without crashing on corrupt optional UQ
    store_dir = _make_populated_store(tmp_path)
    state_file = store_dir / "twin_state.json"
    raw_state = json.loads(state_file.read_text(encoding="utf-8"))
    raw_state["latest_world_state"]["uncertainty"].update(corrupt_uncertainty)
    state_file.write_text(json.dumps(raw_state, indent=2), encoding="utf-8")

    payload = build_dashboard_payload(store_dir=store_dir, mode="2d", days=3)
    assert payload["world_state"]["uncertainty"]["m_inverted_ci50"]["ci90_low"] == pytest.approx(80.0)
    assert payload["world_state"]["uncertainty"]["m_inverted_ci50"]["ci90_high"] == pytest.approx(100.0)


# ---------------------------------------------------------------------------
# 8. Iteration 4 Regression Tests (Canonical ScaleLevel.value Keys & KPIs)
# ---------------------------------------------------------------------------


def test_populated_store_world_state_scale_keys_and_schema_compliance(tmp_path: Path) -> None:
    store_dir = _make_populated_store(tmp_path)
    expected_scales = {"musculoskeletal", "tissue_fem", "physiology", "neural", "cellular"}

    for mode in ("2d", "3d", "hybrid"):
        payload = build_dashboard_payload(store_dir=store_dir, mode=mode, days=3)
        ws_dict = payload["world_state"]
        assert set(ws_dict["scales"].keys()) == expected_scales
        assert validate_against_schema(ws_dict, "world_state") == []

        serialized = json.dumps(payload)
        assert "ScaleLevel." not in serialized
        assert "FidelityLevel." not in serialized

        html_text = build_dashboard_html(payload, mode=mode)
        assert verify_zero_cdn_html(html_text) == []
        assert "ScaleLevel." not in html_text
        assert "FidelityLevel." not in html_text


def test_populated_store_playwright_kpis_safety_guard_and_hybrid_3d_state(tmp_path: Path) -> None:
    py_bin = _find_playwright_python()
    chrome_bin = shutil.which("google-chrome") or shutil.which("chromium")
    assert py_bin is not None
    assert chrome_bin is not None

    store_dir = _make_populated_store(tmp_path)

    out_2d = tmp_path / "pop_2d.html"
    _, payload_2d = write_dashboard_html(out_2d, store_dir=store_dir, mode="2d", days=3)
    injury_risk = payload_2d["world_state"]["scales"]["tissue_fem"]["structural_injury_risk_index"]
    assert isinstance(injury_risk, (int, float)) and injury_risk < 0.45

    out_hybrid = tmp_path / "pop_hybrid.html"
    write_dashboard_html(out_hybrid, store_dir=store_dir, mode="hybrid", days=3)

    script = f"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

out_2d_path = Path({json.dumps(str(out_2d))})
out_hybrid_path = Path({json.dumps(str(out_hybrid))})
page_errors, console_errors, ext_reqs = [], [], []

extract_kpis_js = '''() => Array.from(document.querySelectorAll('#hwm-kpi-strip .kpi-card')).map(card => {{
    const label = card.querySelector('.kpi-label')?.textContent?.trim() || '';
    const valEl = card.querySelector('.kpi-value');
    const rawNum = valEl && valEl.firstChild ? String(valEl.firstChild.textContent || '').trim() : '';
    const unit = card.querySelector('.kpi-unit')?.textContent?.trim() || '';
    const ci = card.querySelector('.kpi-ci')?.textContent?.trim() || '';
    return {{ label, rawNum, unit, ci }};
}})'''

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path={json.dumps(chrome_bin)},
        headless=True,
        args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page(viewport={{"width": 1280, "height": 900}})
    page.on("pageerror", lambda e: page_errors.append(str(e)))
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: ext_reqs.append(r.url) if not r.url.startswith(("file://", "data:", "about:", "blob:")) else None)

    # 1) Populated --mode 2d
    open_dashboard(page, out_2d_path)
    kpis_2d = page.evaluate(extract_kpis_js)

    # 2) Populated --mode hybrid (Tab 1 KPIs + Tab 2 3D Studio iframe state)
    open_dashboard(page, out_hybrid_path)
    kpis_hybrid = page.evaluate(extract_kpis_js)

    page.click("#tab-btn-3d")
    page.wait_for_function(
        "() => {{ const api = window.__HWM_DASHBOARD_API__.getStudio3DAPI(); return Boolean(api && api.getDiagnostics().frameCount >= 1); }}",
        timeout=25000,
    )
    tab2_state = page.evaluate('''() => {{
        const frame = document.getElementById('hwm-studio3d-frame');
        const fw = frame && frame.contentWindow ? frame.contentWindow : null;
        const init = fw ? fw.__HWM_INITIAL_STATE__ : null;
        const scales = init && init.world_state ? init.world_state.scales : null;
        return {{
            scaleKeys: scales ? Object.keys(scales) : [],
            resilience: scales && scales.physiology ? scales.physiology.whole_body_resilience_score : null,
            injuryRisk: scales && scales.tissue_fem ? scales.tissue_fem.structural_injury_risk_index : null,
        }};
    }}''')
    browser.close()

print(json.dumps({{
    "page_errors": page_errors,
    "console_errors": console_errors,
    "ext_reqs": ext_reqs,
    "kpis_2d": kpis_2d,
    "kpis_hybrid": kpis_hybrid,
    "tab2_state": tab2_state,
}}))
"""
    res = _run_playwright_script(py_bin, script)
    assert res["page_errors"] == []
    assert res["console_errors"] == []
    assert res["ext_reqs"] == []

    for mode_label, kpis in (("2d", res["kpis_2d"]), ("hybrid", res["kpis_hybrid"])):
        assert len(kpis) == 6, f"{mode_label}: expected 6 Panel 1 KPI cards, got {len(kpis)}"
        for card in kpis:
            assert card["rawNum"] != "--", f"{mode_label}: KPI {card['label']!r} rendered '--'"
            val = float(card["rawNum"])
            assert math.isfinite(val), f"{mode_label}: KPI {card['label']!r} is non-finite ({card['rawNum']!r})"
        injury_card = kpis[5]
        assert injury_card["label"] == "Structural Injury Risk"
        assert float(injury_card["rawNum"]) < 0.45
        assert injury_card["ci"] == "Guard OK (< 0.45 cap)"
        assert "Safety Guard Caution" not in injury_card["ci"]

    tab2 = res["tab2_state"]
    assert set(tab2["scaleKeys"]) == {"musculoskeletal", "tissue_fem", "physiology", "neural", "cellular"}
    assert isinstance(tab2["resilience"], (int, float)) and not isinstance(tab2["resilience"], bool)
    assert math.isfinite(float(tab2["resilience"]))
    assert tab2["resilience"] == pytest.approx(
        payload_2d["world_state"]["scales"]["physiology"]["whole_body_resilience_score"]
    )
    assert isinstance(tab2["injuryRisk"], (int, float)) and not isinstance(tab2["injuryRisk"], bool)
    assert math.isfinite(float(tab2["injuryRisk"])) and tab2["injuryRisk"] < 0.45



