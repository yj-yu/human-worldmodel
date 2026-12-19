"""Wave 7 Milestone 1 backend tests: BodyParts3D 4.0 atlas manager, local HTTP API,
CLI `hwm atlas`, TwinStore FMA/slot SQLite migration, StudioStatePayload Zero-PHI,
.gitignore hygiene, and ATTRIBUTION.md compliance.

All tests are 100% offline and isolated to pytest tmp_path.
"""

from __future__ import annotations

import gzip
import hashlib
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import shutil
import sqlite3
import struct
import subprocess
import sys
import threading
from typing import Any

import pytest

from human_worldmodel.cli import AUDIT_SKIP_DIRS, main as cli_main
from human_worldmodel.studio3d import (
    ANATOMICAL_SYSTEM_IDS,
    ATLAS_ATTRIBUTION_SUMMARY,
    ATLAS_UPSTREAM_BASE_URL,
    ATLAS_UPSTREAM_COMMIT,
    EXPECTED_CHUNK_COUNT,
    FMA_TO_SLOT_ID,
    HONEST_CALIBRATION_SUBJECT,
    STUDIO_PAYLOAD_SCHEMA_VERSION,
    TOTALSEGMENTATOR_AND_SLOT_TO_FMA,
    build_studio_html,
    build_studio_payload,
    build_synthetic_test_atlas,
    create_studio_server,
    dumps_strict_json,
    fetch_atlas_pack,
    inspect_atlas_status,
    resolve_atlas_dir,
    resolve_organ_fma_and_slot,
    validate_chunk_index,
    verify_atlas_pack,
    verify_zero_cdn_html,
)
from human_worldmodel.twin.store import TwinStore

REPO_ROOT = Path(__file__).resolve().parents[1]

CANONICAL_MESH_SLOTS: tuple[str, ...] = (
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


def _start_mock_atlas_server(
    origin_dir: Path,
    *,
    corrupt_chunk_paths: set[str] | None = None,
) -> tuple[ThreadingHTTPServer, threading.Thread, str, dict[str, int]]:
    counts: dict[str, int] = {}
    corrupt_set = set(corrupt_chunk_paths or ())

    class MockAtlasHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            name = self.path.lstrip("/")
            counts[name] = counts.get(name, 0) + 1
            if name in corrupt_set:
                payload = b"\x1f\x8btruncated-corrupt-bytes"
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
                return
            fpath = origin_dir / name
            if not fpath.is_file():
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            data = fpath.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), MockAtlasHandler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    return srv, th, url, counts


def _start_studio_server(
    store_dir: Path,
    *,
    atlas_dir: Path | None = None,
) -> tuple[Any, threading.Thread, int]:
    srv = create_studio_server(store_dir, host="127.0.0.1", port=0, quiet=True, atlas_dir=atlas_dir)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv, th, srv.actual_port


def _raw_http_request(
    port: int,
    method: str,
    path: str,
    body: bytes | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], bytes]:
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    try:
        conn.request(method, path, body=body, headers=headers or {})
        resp = conn.getresponse()
        data = resp.read()
        hdrs = {k.lower(): v for k, v in resp.getheaders()}
        return resp.status, hdrs, data
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Group 1: Constants, FMA/Slot Mapping & Synthetic Atlas Binary Layout
# ---------------------------------------------------------------------------


def test_atlas_constants_and_fma_slot_mapping() -> None:
    assert len(ANATOMICAL_SYSTEM_IDS) == 15
    assert EXPECTED_CHUNK_COUNT == 15
    assert ATLAS_UPSTREAM_COMMIT in ATLAS_UPSTREAM_BASE_URL
    assert "http://" not in ATLAS_ATTRIBUTION_SUMMARY.lower()
    assert "https://" not in ATLAS_ATTRIBUTION_SUMMARY.lower()

    for slot_id in CANONICAL_MESH_SLOTS:
        assert slot_id in TOTALSEGMENTATOR_AND_SLOT_TO_FMA, f"Missing slot {slot_id}"
        entry = TOTALSEGMENTATOR_AND_SLOT_TO_FMA[slot_id]
        assert isinstance(entry["fma_id"], str) and entry["fma_id"].startswith("FMA")
        assert entry["slot_id"] == slot_id
        assert FMA_TO_SLOT_ID[entry["fma_id"]] == slot_id

    expected_resolutions = [
        ("liver", "FMA7197", "organ_liver"),
        ("heart", "FMA7088", "organ_heart"),
        ("brain", "FMA50801", "brain_cortex"),
        ("femur_left", "FMA24475", "skeleton_femur_knee"),
        ("vertebrae_l4", "FMA13075", "fem_l4_l5_disc"),
        ("disc_l4_l5", "FMA16036", "fem_l4_l5_disc"),
        ("quadriceps", "FMA22428", "muscles_lower_limb"),
        ("aorta", "FMA3734", "organ_heart"),
        ("kidney_left", "FMA7205", "organ_kidneys"),
        ("spleen", "FMA7196", None),
        ("FMA7197", "FMA7197", "organ_liver"),
        ("fma7088", "FMA7088", "organ_heart"),
    ]
    for organ, exp_fma, exp_slot in expected_resolutions:
        got_fma, got_slot = resolve_organ_fma_and_slot(organ)
        assert got_fma == exp_fma, f"organ={organ}: expected {exp_fma}, got {got_fma}"
        assert got_slot == exp_slot, f"organ={organ}: expected {exp_slot}, got {got_slot}"


def test_synthetic_atlas_layout_and_odd_vertex_padding(tmp_path: Path) -> None:
    synth_dir = tmp_path / "synth_atlas"
    summary = build_synthetic_test_atlas(synth_dir)

    assert (synth_dir / "atlas.json").is_file()
    assert (synth_dir / "body-0.bin.gz").is_file()
    assert (synth_dir / "checksums.sha256.json").is_file()
    assert summary["parts_count"] == 18
    assert summary["concepts_count"] == 23
    assert summary["systems_count"] == 15
    assert summary["chunks_count"] == 1

    ver = verify_atlas_pack(synth_dir)
    assert ver["valid"] is True
    assert ver["errors"] == []
    assert ver["checksums_verified"] is True
    assert ver["phi_clean"] is True
    assert ver["chunks_verified"] == 1
    assert ver["parts_verified"] == 18
    assert ver["mesh_count"] == 18
    assert ver["concepts_verified"] == 23
    assert ver["concept_count"] == 23
    assert ver["systems_count"] == 15

    manifest = json.loads((synth_dir / "atlas.json").read_text(encoding="utf-8"))
    present_systems = {p["system"] for p in manifest["parts"]}
    assert present_systems == set(ANATOMICAL_SYSTEM_IDS)

    concept_map = {c["id"]: c for c in manifest["concepts"]}
    for required_fma in ("FMA7088", "FMA7197", "FMA50801", "FMA9611", "FMA13075", "FMA22428", "FMA3734"):
        assert required_fma in concept_map
    assert any(len(c["elements"]) >= 2 for c in manifest["concepts"])
    assert len(concept_map["FMA9611"]["elements"]) == 2
    assert len(concept_map["FMA62955"]["elements"]) == 18

    gz_bytes = (synth_dir / "body-0.bin.gz").read_bytes()
    raw = gzip.decompress(gz_bytes)
    assert len(gz_bytes) == manifest["chunks"][0]["gzipBytes"]
    assert len(raw) == manifest["chunks"][0]["bytes"]

    odd_parts = [p for p in manifest["parts"] if p["vertexCount"] % 2 == 1]
    assert len(odd_parts) >= 5

    for part in manifest["parts"]:
        v_cnt = part["vertexCount"]
        i_cnt = part["indexCount"]
        pos_off = part["positions"]
        nrm_off = part["normals"]
        idx_off = part["indices"]

        assert pos_off % 4 == 0
        assert nrm_off % 4 == 0
        assert idx_off % 4 == 0
        assert nrm_off == pos_off + v_cnt * 12
        assert idx_off == nrm_off + v_cnt * 6 + (v_cnt % 2) * 2
        if v_cnt % 2 == 1:
            assert raw[nrm_off + v_cnt * 6 : nrm_off + v_cnt * 6 + 2] == b"\x00\x00"

        pos_vals = struct.unpack_from(f"<{3 * v_cnt}f", raw, pos_off)
        assert all(math.isfinite(x) for x in pos_vals)

        nrm_vals = struct.unpack_from(f"<{3 * v_cnt}h", raw, nrm_off)
        assert all(-32767 <= n <= 32767 for n in nrm_vals)

        assert i_cnt % 3 == 0
        idx_vals = struct.unpack_from(f"<{i_cnt}I", raw, idx_off)
        assert all(0 <= idx < v_cnt for idx in idx_vals)


# ---------------------------------------------------------------------------
# Group 2: Corruption & Zero-PHI Detection in verify_atlas_pack
# ---------------------------------------------------------------------------


def _clone_synth(src: Path, dst: Path) -> Path:
    shutil.copytree(src, dst)
    return dst


def test_verify_atlas_pack_detects_all_corruptions(tmp_path: Path) -> None:
    base = tmp_path / "base_synth"
    build_synthetic_test_atlas(base)

    # (a) Missing directory & missing atlas.json
    res_missing = verify_atlas_pack(tmp_path / "does_not_exist")
    assert res_missing["valid"] is False
    assert res_missing["errors"]

    no_manifest = _clone_synth(base, tmp_path / "no_manifest")
    (no_manifest / "atlas.json").unlink()
    assert verify_atlas_pack(no_manifest)["valid"] is False

    # (b) Truncated gzip
    trunc_gz = _clone_synth(base, tmp_path / "trunc_gz")
    gz_orig = (trunc_gz / "body-0.bin.gz").read_bytes()
    (trunc_gz / "body-0.bin.gz").write_bytes(gz_orig[: len(gz_orig) // 2])
    assert verify_atlas_pack(trunc_gz)["valid"] is False

    # (c) Wrong uncompressed byte length
    wrong_raw = _clone_synth(base, tmp_path / "wrong_raw")
    raw_orig = gzip.decompress((wrong_raw / "body-0.bin.gz").read_bytes())
    re_gz = gzip.compress(raw_orig + b"\x00\x00\x00\x00", mtime=0)
    (wrong_raw / "body-0.bin.gz").write_bytes(re_gz)
    m = json.loads((wrong_raw / "atlas.json").read_text(encoding="utf-8"))
    m["chunks"][0]["gzipBytes"] = len(re_gz)
    (wrong_raw / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (wrong_raw / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(wrong_raw)["valid"] is False

    # (d) Wrong gzipBytes in atlas.json
    wrong_gz_meta = _clone_synth(base, tmp_path / "wrong_gz_meta")
    m = json.loads((wrong_gz_meta / "atlas.json").read_text(encoding="utf-8"))
    m["chunks"][0]["gzipBytes"] += 7
    (wrong_gz_meta / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (wrong_gz_meta / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(wrong_gz_meta)["valid"] is False

    # (e) Unaligned indices offset
    unaligned = _clone_synth(base, tmp_path / "unaligned")
    m = json.loads((unaligned / "atlas.json").read_text(encoding="utf-8"))
    m["parts"][0]["indices"] += 2
    (unaligned / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (unaligned / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(unaligned)["valid"] is False

    # (f) NaN vertex position
    nan_dir = _clone_synth(base, tmp_path / "nan_pos")
    raw_mut = bytearray(gzip.decompress((nan_dir / "body-0.bin.gz").read_bytes()))
    m = json.loads((nan_dir / "atlas.json").read_text(encoding="utf-8"))
    struct.pack_into("<f", raw_mut, m["parts"][0]["positions"], float("nan"))
    new_gz = gzip.compress(bytes(raw_mut), mtime=0)
    (nan_dir / "body-0.bin.gz").write_bytes(new_gz)
    m["chunks"][0]["gzipBytes"] = len(new_gz)
    (nan_dir / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (nan_dir / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(nan_dir)["valid"] is False

    # (g) +Inf vertex position
    inf_dir = _clone_synth(base, tmp_path / "inf_pos")
    raw_mut = bytearray(gzip.decompress((inf_dir / "body-0.bin.gz").read_bytes()))
    m = json.loads((inf_dir / "atlas.json").read_text(encoding="utf-8"))
    struct.pack_into("<f", raw_mut, m["parts"][0]["positions"], float("inf"))
    new_gz = gzip.compress(bytes(raw_mut), mtime=0)
    (inf_dir / "body-0.bin.gz").write_bytes(new_gz)
    m["chunks"][0]["gzipBytes"] = len(new_gz)
    (inf_dir / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (inf_dir / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(inf_dir)["valid"] is False

    # (h) Out-of-range vertex index
    bad_idx = _clone_synth(base, tmp_path / "bad_idx")
    raw_mut = bytearray(gzip.decompress((bad_idx / "body-0.bin.gz").read_bytes()))
    m = json.loads((bad_idx / "atlas.json").read_text(encoding="utf-8"))
    struct.pack_into("<I", raw_mut, m["parts"][0]["indices"], m["parts"][0]["vertexCount"])
    new_gz = gzip.compress(bytes(raw_mut), mtime=0)
    (bad_idx / "body-0.bin.gz").write_bytes(new_gz)
    m["chunks"][0]["gzipBytes"] = len(new_gz)
    (bad_idx / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (bad_idx / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(bad_idx)["valid"] is False

    # (i) Non-multiple-of-3 indexCount
    bad_icnt = _clone_synth(base, tmp_path / "bad_icnt")
    m = json.loads((bad_icnt / "atlas.json").read_text(encoding="utf-8"))
    m["parts"][0]["indexCount"] -= 1
    (bad_icnt / "atlas.json").write_text(json.dumps(m), encoding="utf-8")
    (bad_icnt / "checksums.sha256.json").unlink()
    assert verify_atlas_pack(bad_icnt)["valid"] is False

    # (j) Tampered checksums.sha256.json
    bad_sha = _clone_synth(base, tmp_path / "bad_sha")
    chk = json.loads((bad_sha / "checksums.sha256.json").read_text(encoding="utf-8"))
    chk["files"]["body-0.bin.gz"] = "0" * 64
    (bad_sha / "checksums.sha256.json").write_text(json.dumps(chk), encoding="utf-8")
    res_sha = verify_atlas_pack(bad_sha)
    assert res_sha["valid"] is False
    assert res_sha["checksums_verified"] is False

    # (k) Forbidden PHI extensions & symlinks inside atlas dir
    for fname in ("scan.nii", "slice.dcm", "raw.nii.gz"):
        phi_dir = _clone_synth(base, tmp_path / f"phi_{fname.replace('.', '_')}")
        (phi_dir / fname).write_bytes(b"dummy")
        res_phi = verify_atlas_pack(phi_dir)
        assert res_phi["valid"] is False
        assert res_phi["phi_clean"] is False

    sym_dir = _clone_synth(base, tmp_path / "sym_phi")
    outside_vcf = tmp_path / "outside.vcf"
    outside_vcf.write_text("##fileformat=VCFv4.2\n", encoding="utf-8")
    (sym_dir / "linked.vcf").symlink_to(outside_vcf)
    res_sym = verify_atlas_pack(sym_dir)
    assert res_sym["valid"] is False
    assert res_sym["phi_clean"] is False


# ---------------------------------------------------------------------------
# Group 3: Strict validate_chunk_index & inspect_atlas_status Privacy
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("raw_idx,expected", [("0", 0), ("1", 1), ("14", 14)])
def test_validate_chunk_index_valid(raw_idx: str, expected: int) -> None:
    assert validate_chunk_index(raw_idx) == expected
    assert validate_chunk_index("99", max_chunks=100) == 99


@pytest.mark.parametrize(
    "bad_idx",
    [
        "",
        " ",
        " 0",
        "0 ",
        "0\n",
        "00",
        "01",
        "014",
        "-1",
        "-0",
        "+0",
        "+1",
        "15",
        "99",
        "999",
        "0.0",
        "1.0",
        "../0",
        "0/..",
        "0/1",
        "..\\0",
        "0\x00",
        "abc",
        "\u0660",
        "\uff10",
        "\uff11",
        True,
        0,
    ],
)
def test_validate_chunk_index_strict_rejection(bad_idx: Any) -> None:
    with pytest.raises(ValueError):
        validate_chunk_index(bad_idx)


def test_validate_chunk_index_bad_max_chunks() -> None:
    with pytest.raises(ValueError):
        validate_chunk_index("0", max_chunks=0)
    with pytest.raises(ValueError):
        validate_chunk_index("0", max_chunks=True)  # type: ignore[arg-type]


def test_inspect_atlas_status_readonly_and_privacy(tmp_path: Path) -> None:
    missing = tmp_path / "missing_atlas"
    assert not missing.exists()
    status = inspect_atlas_status(missing)
    assert not missing.exists(), "inspect_atlas_status must NEVER create directories"
    assert status["available"] is False
    assert status["complete"] is False
    assert status["atlas_dir_name"] == "missing_atlas"
    serialized = json.dumps(status)
    assert str(tmp_path) not in serialized
    assert "http://" not in serialized.lower()
    assert "https://" not in serialized.lower()


# ---------------------------------------------------------------------------
# Group 4: Offline Mocked HTTP fetch_atlas_pack
# ---------------------------------------------------------------------------


def test_fetch_atlas_pack_loopback_atomic_and_caching(tmp_path: Path) -> None:
    origin = tmp_path / "origin"
    build_synthetic_test_atlas(origin)
    dest = tmp_path / "cached_dest"

    srv, _th, url, counts = _start_mock_atlas_server(origin)
    try:
        r1 = fetch_atlas_pack(dest, base_url=url, force=False)
        assert r1["fetched"] is True
        assert r1["skipped"] is False
        assert r1["downloaded_count"] == 2
        assert r1["chunks_count"] == 1
        assert r1["mesh_count"] == 18
        assert r1["checksums_written"] is True
        assert r1["verification"]["valid"] is True
        assert list(dest.glob("*.tmp")) == []
        assert counts["body-0.bin.gz"] == 1

        chk = json.loads((dest / "checksums.sha256.json").read_text(encoding="utf-8"))
        assert len(chk["files"]["body-0.bin.gz"]) == 64
        assert chk["files"]["body-0.bin.gz"] == hashlib.sha256((dest / "body-0.bin.gz").read_bytes()).hexdigest()

        # Second call with force=False skips download completely
        r2 = fetch_atlas_pack(dest, base_url=url, force=False)
        assert r2["fetched"] is False
        assert r2["skipped"] is True
        assert r2["downloaded_count"] == 0
        assert r2["skipped_count"] >= 2
        assert counts["body-0.bin.gz"] == 1

        # Third call with force=True re-downloads
        r3 = fetch_atlas_pack(dest, base_url=url, force=True)
        assert r3["fetched"] is True
        assert r3["downloaded_count"] == 2
        assert counts["body-0.bin.gz"] == 2
    finally:
        srv.shutdown()
        srv.server_close()

    # Corrupt upstream on force=True preserves existing valid cache and cleans up .tmp files
    bad_srv, _th2, bad_url, _ = _start_mock_atlas_server(origin, corrupt_chunk_paths={"body-0.bin.gz"})
    try:
        with pytest.raises(ValueError):
            fetch_atlas_pack(dest, base_url=bad_url, force=True)
        assert verify_atlas_pack(dest)["valid"] is True
        assert [p for p in dest.iterdir() if ".tmp" in p.name] == []
    finally:
        bad_srv.shutdown()
        bad_srv.server_close()

    # Reject unsafe URL schemes and invalid timeouts
    for bad_u in ("file:///etc/passwd", "ftp://example.com/models/", "", "   ", "http://127.0.0.1/\n"):
        with pytest.raises(ValueError):
            fetch_atlas_pack(tmp_path / "bad_u_dest", base_url=bad_u)
    for bad_t in (0, -1.0, float("nan"), float("inf"), True):
        with pytest.raises(ValueError):
            fetch_atlas_pack(tmp_path / "bad_t_dest", base_url="http://127.0.0.1:9/", timeout=bad_t)  # type: ignore[arg-type]


# ---------------------------------------------------------------------------
# Group 5: CLI hwm atlas & hwm studio --atlas-dir
# ---------------------------------------------------------------------------


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "human_worldmodel.cli", *args],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )


def test_cli_atlas_subcommands_and_studio_flag(tmp_path: Path) -> None:
    empty_dir = tmp_path / "empty_atlas"
    synth_dir = tmp_path / "synth_atlas"
    build_synthetic_test_atlas(synth_dir)

    # status uncached --json
    p = _run_cli("atlas", "status", "--dir", str(empty_dir), "--json")
    assert p.returncode == 0
    st_empty = json.loads(p.stdout)
    assert st_empty["available"] is False
    assert str(tmp_path) not in p.stdout

    # status cached text + --json
    p_txt = _run_cli("atlas", "status", "--dir", str(synth_dir))
    assert p_txt.returncode == 0
    assert "BodyParts3D 4.0" in p_txt.stdout

    p_js = _run_cli("atlas", "status", "--dir", str(synth_dir), "--json")
    assert p_js.returncode == 0
    st_ok = json.loads(p_js.stdout)
    assert st_ok["available"] is True
    assert st_ok["complete"] is True

    # verify cached text + --json
    pv_txt = _run_cli("atlas", "verify", "--dir", str(synth_dir))
    assert pv_txt.returncode == 0
    assert "PASSED" in pv_txt.stdout

    pv_js = _run_cli("atlas", "verify", "--dir", str(synth_dir), "--json")
    assert pv_js.returncode == 0
    assert json.loads(pv_js.stdout)["valid"] is True

    # verify uncached -> rc=1, zero traceback
    pv_fail = _run_cli("atlas", "verify", "--dir", str(empty_dir))
    assert pv_fail.returncode == 1
    assert "Traceback" not in pv_fail.stderr
    assert "Error:" in pv_fail.stderr

    pv_fail_js = _run_cli("atlas", "verify", "--dir", str(empty_dir), "--json")
    assert pv_fail_js.returncode == 1
    assert "Traceback" not in pv_fail_js.stderr
    assert json.loads(pv_fail_js.stdout)["valid"] is False

    # fetch from mock loopback server
    fetch_dest = tmp_path / "cli_fetched"
    srv, _th, mock_url, _ = _start_mock_atlas_server(synth_dir)
    try:
        pf = _run_cli("atlas", "fetch", "--dir", str(fetch_dest), "--source-url", mock_url, "--json")
        assert pf.returncode == 0
        pf_data = json.loads(pf.stdout)
        assert pf_data["fetched"] is True
        assert pf_data["verification"]["valid"] is True
    finally:
        srv.shutdown()
        srv.server_close()

    # fetch rejects file:// cleanly
    pf_bad = _run_cli("atlas", "fetch", "--dir", str(fetch_dest), "--source-url", "file:///etc/passwd")
    assert pf_bad.returncode == 1
    assert "Error:" in pf_bad.stderr
    assert "Traceback" not in pf_bad.stderr

    # status rejects regular file as --dir cleanly
    reg_file = tmp_path / "not_a_dir.txt"
    reg_file.write_text("hi", encoding="utf-8")
    p_file = _run_cli("atlas", "status", "--dir", str(reg_file))
    assert p_file.returncode == 1
    assert "Error:" in p_file.stderr
    assert "Traceback" not in p_file.stderr

    # hwm studio --help includes --atlas-dir and rejects file path cleanly
    p_help = _run_cli("studio", "--help")
    assert p_help.returncode == 0
    assert "--atlas-dir" in p_help.stdout

    p_studio_bad = _run_cli("studio", "--atlas-dir", str(reg_file), "--no-browser")
    assert p_studio_bad.returncode == 1
    assert "Error:" in p_studio_bad.stderr
    assert "Traceback" not in p_studio_bad.stderr


# ---------------------------------------------------------------------------
# Group 6: HTTP Server /api/atlas/* Routes, Fallback & Security Guards
# ---------------------------------------------------------------------------


def test_studio_server_atlas_routes_uncached_cached_and_security(tmp_path: Path) -> None:
    store_dir = tmp_path / "store"
    empty_atlas = tmp_path / "empty_atlas"

    # 1. Uncached server
    srv_empty, _th1, port_empty = _start_studio_server(store_dir, atlas_dir=empty_atlas)
    try:
        sc, hdrs, body = _raw_http_request(port_empty, "GET", "/api/atlas/status")
        assert sc == 200
        assert hdrs.get("x-content-type-options") == "nosniff"
        assert hdrs.get("cache-control") == "no-store"
        st = json.loads(body.decode("utf-8"))
        assert st["available"] is False
        assert str(tmp_path) not in body.decode("utf-8")
        assert not empty_atlas.exists()

        sc_h, hdrs_h, body_h = _raw_http_request(port_empty, "HEAD", "/api/atlas/status")
        assert sc_h == 200
        assert body_h == b""
        assert int(hdrs_h["content-length"]) == len(body)

        # CRITICAL: uncached /api/atlas/manifest MUST return HTTP 200 (NEVER 404)
        sc_m, hdrs_m, body_m = _raw_http_request(port_empty, "GET", "/api/atlas/manifest")
        assert sc_m == 200
        assert hdrs_m.get("cache-control") == "no-store"
        assert hdrs_m.get("x-content-type-options") == "nosniff"
        mf = json.loads(body_m.decode("utf-8"))
        assert mf == {
            "available": False,
            "reason": "atlas_not_downloaded",
            "install_command": "hwm atlas fetch",
            "fallback": "procedural_41_node",
        }

        sc_mh, hdrs_mh, body_mh = _raw_http_request(port_empty, "HEAD", "/api/atlas/manifest")
        assert sc_mh == 200
        assert body_mh == b""
        assert int(hdrs_mh["content-length"]) == len(body_m)

        sc_c, _hdrs_c, body_c = _raw_http_request(port_empty, "GET", "/api/atlas/chunk/0")
        assert sc_c == 404
        assert str(tmp_path) not in body_c.decode("utf-8")
    finally:
        srv_empty.shutdown()
        srv_empty.server_close()

    # 2. Cached synthetic server
    synth_dir = tmp_path / "synth_atlas"
    build_synthetic_test_atlas(synth_dir)
    expected_chunk = (synth_dir / "body-0.bin.gz").read_bytes()

    srv_ok, _th2, port_ok = _start_studio_server(store_dir, atlas_dir=synth_dir)
    try:
        sc, hdrs, body = _raw_http_request(port_ok, "GET", "/api/atlas/status")
        assert sc == 200
        st = json.loads(body.decode("utf-8"))
        assert st["available"] is True
        assert st["complete"] is True
        assert st["atlas_dir_name"] == "synth_atlas"
        assert str(tmp_path) not in body.decode("utf-8")

        sc_m, hdrs_m, body_m = _raw_http_request(port_ok, "GET", "/api/atlas/manifest")
        assert sc_m == 200
        assert "max-age=3600" in hdrs_m.get("cache-control", "")
        assert hdrs_m.get("x-content-type-options") == "nosniff"
        mf = json.loads(body_m.decode("utf-8"))
        assert mf["available"] is True
        assert len(mf["parts"]) == 18
        assert len(mf["chunks"]) == 1

        sc_c, hdrs_c, body_c = _raw_http_request(port_ok, "GET", "/api/atlas/chunk/0")
        assert sc_c == 200
        assert hdrs_c.get("content-type") == "application/octet-stream"
        assert "max-age=86400" in hdrs_c.get("cache-control", "")
        assert hdrs_c.get("x-content-type-options") == "nosniff"
        assert body_c[:2] == b"\x1f\x8b"
        assert body_c == expected_chunk
        assert len(gzip.decompress(body_c)) == mf["chunks"][0]["bytes"]

        sc_ch, hdrs_ch, body_ch = _raw_http_request(port_ok, "HEAD", "/api/atlas/chunk/0")
        assert sc_ch == 200
        assert body_ch == b""
        assert int(hdrs_ch["content-length"]) == len(expected_chunk)
        assert hdrs_ch.get("content-type") == "application/octet-stream"

        # Method 405 enforcement on ALL /api/atlas/* routes
        for route in ("/api/atlas/status", "/api/atlas/manifest", "/api/atlas/chunk/0"):
            for verb in ("POST", "PUT", "DELETE", "PATCH", "OPTIONS"):
                sc_v, hdrs_v, _ = _raw_http_request(port_ok, verb, route)
                assert sc_v == 405, f"{verb} {route} expected 405, got {sc_v}"
                assert hdrs_v.get("allow") == "GET"

        # Traversal & encoded chunk paths -> 403
        for bad_path in (
            "/api/atlas/chunk/..%2f..%2fpyproject.toml",
            "/api/atlas/chunk/%2e%2e/atlas.json",
            "/api/atlas/chunk/../../pyproject.toml",
            "/api/atlas/chunk/0/nested",
            "/api/atlas/chunk/0\\evil",
            "/api/atlas/chunk/%30",
            "/api/atlas/chunk/0%00",
        ):
            sc_b, _, body_b = _raw_http_request(port_ok, "GET", bad_path)
            assert sc_b == 403, f"{bad_path} expected 403, got {sc_b}"
            assert str(tmp_path) not in body_b.decode("utf-8")

        # Invalid syntax & out-of-range chunk indices -> 400
        for bad_idx_path in (
            "/api/atlas/chunk/",
            "/api/atlas/chunk/-1",
            "/api/atlas/chunk/01",
            "/api/atlas/chunk/abc",
            "/api/atlas/chunk/1",
            "/api/atlas/chunk/15",
            "/api/atlas/chunk/99",
        ):
            sc_b, _, _ = _raw_http_request(port_ok, "GET", bad_idx_path)
            assert sc_b == 400, f"{bad_idx_path} expected 400, got {sc_b}"

        # Escaping symlink (both existing target and dangling target) -> 403
        outside_file = tmp_path / "outside_data.bin"
        outside_file.write_bytes(b"outside")
        (synth_dir / "body-0.bin.gz").unlink()
        (synth_dir / "body-0.bin.gz").symlink_to(outside_file)
        sc_sym, _, _ = _raw_http_request(port_ok, "GET", "/api/atlas/chunk/0")
        assert sc_sym == 403
        # Manifest also degrades gracefully to 200 unavailable when chunk escapes
        sc_msym, _, body_msym = _raw_http_request(port_ok, "GET", "/api/atlas/manifest")
        assert sc_msym == 200
        assert json.loads(body_msym.decode("utf-8"))["available"] is False

        outside_file.unlink()  # Now dangling symlink outside atlas_dir
        sc_dang, _, _ = _raw_http_request(port_ok, "GET", "/api/atlas/chunk/0")
        assert sc_dang == 403

        # Missing chunk in range -> 404, and manifest degrades gracefully to 200 unavailable
        (synth_dir / "body-0.bin.gz").unlink()
        sc_miss, _, _ = _raw_http_request(port_ok, "GET", "/api/atlas/chunk/0")
        assert sc_miss == 404
        sc_mmiss, _, body_mmiss = _raw_http_request(port_ok, "GET", "/api/atlas/manifest")
        assert sc_mmiss == 200
        assert json.loads(body_mmiss.decode("utf-8"))["available"] is False
    finally:
        srv_ok.shutdown()
        srv_ok.server_close()


# ---------------------------------------------------------------------------
# Group 7: TwinStore FMA/Slot Migration, Persistence & Import-Order Safety
# ---------------------------------------------------------------------------


def test_twinstore_fma_slot_migration_and_inference(tmp_path: Path) -> None:
    store_dir = tmp_path / "legacy_v2_store"
    store_dir.mkdir(parents=True)
    db_path = store_dir / "twin_store.sqlite"

    # Manually construct a legacy pre-Wave-7 SQLite DB (9 columns in anatomical_meshes; no fma_id/slot_id)
    conn = sqlite3.connect(str(db_path))
    try:
        conn.executescript(
            """
            CREATE TABLE subject_manifest (
                subject_pseudonym TEXT PRIMARY KEY,
                schema_version TEXT NOT NULL DEFAULT '1.0.0',
                coordinate_frame TEXT NOT NULL DEFAULT 'subject_ras_v1',
                clinical_partner TEXT NOT NULL DEFAULT 'SNUH',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                plugin_states_json TEXT NOT NULL DEFAULT '{}',
                system_fidelities_json TEXT NOT NULL DEFAULT '{}',
                anthropometrics_json TEXT NOT NULL DEFAULT '{}'
            );
            INSERT INTO subject_manifest (subject_pseudonym, created_at, updated_at)
            VALUES ('SUBJ-LEGACY01', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00');

            CREATE TABLE anatomical_meshes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                organ_id TEXT NOT NULL,
                mesh_path TEXT NOT NULL,
                modality TEXT NOT NULL DEFAULT 'mri',
                fmt TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                volume_ml REAL,
                fidelity TEXT NOT NULL DEFAULT 'L2',
                registered_at TEXT NOT NULL,
                UNIQUE(organ_id, sha256)
            );
            INSERT INTO anatomical_meshes (
                organ_id, mesh_path, modality, fmt, sha256, volume_ml, fidelity, registered_at
            ) VALUES (
                'organ_liver', '/tmp/legacy_liver.stl', 'mri', 'stl', 'abc123', 1420.5, 'L2', '2026-01-01T00:00:00+00:00'
            );
            """
        )
        conn.commit()
    finally:
        conn.close()

    # Opening TwinStore twice exercises idempotent ALTER TABLE migration
    store = TwinStore(store_dir)
    store2 = TwinStore(store_dir)
    assert store.subject_pseudonym == "SUBJ-LEGACY01"
    assert store2.subject_pseudonym == "SUBJ-LEGACY01"

    with sqlite3.connect(str(db_path)) as c2:
        cols = {row[1] for row in c2.execute("PRAGMA table_info(anatomical_meshes)").fetchall()}
    assert "fma_id" in cols
    assert "slot_id" in cols

    legacy_rows = store.list_mesh_assets()
    assert len(legacy_rows) == 1
    assert legacy_rows[0]["organ_id"] == "organ_liver"
    assert legacy_rows[0]["fma_id"] is None
    assert legacy_rows[0]["slot_id"] is None

    # Register meshes exercising auto-inference & explicit overrides
    stl_a = tmp_path / "mesh_a.stl"
    stl_b = tmp_path / "mesh_b.stl"
    stl_c = tmp_path / "mesh_c.stl"
    stl_a.write_bytes(b"solid a\nendsolid a\n")
    stl_b.write_bytes(b"solid b\nendsolid b\n")
    stl_c.write_bytes(b"solid c\nendsolid c\n")

    rec_liver = store.register_mesh_asset("liver", stl_a)
    assert rec_liver["fma_id"] == "FMA7197"
    assert rec_liver["slot_id"] == "organ_liver"

    rec_heart = store.register_mesh_asset("FMA7088", stl_b)
    assert rec_heart["fma_id"] == "FMA7088"
    assert rec_heart["slot_id"] == "organ_heart"

    rec_custom = store.register_mesh_asset("custom_patch", stl_c, fma_id="FMA50801", slot_id="brain_cortex")
    assert rec_custom["fma_id"] == "FMA50801"
    assert rec_custom["slot_id"] == "brain_cortex"
    store.save()

    # Reload and confirm persistence in both SQLite and twin_state.json + export_snapshot + validate()
    reloaded = TwinStore(store_dir)
    by_org = {m["organ_id"]: m for m in reloaded.list_mesh_assets()}
    assert by_org["liver"]["fma_id"] == "FMA7197"
    assert by_org["liver"]["slot_id"] == "organ_liver"
    assert by_org["FMA7088"]["fma_id"] == "FMA7088"
    assert by_org["FMA7088"]["slot_id"] == "organ_heart"
    assert by_org["custom_patch"]["fma_id"] == "FMA50801"
    assert by_org["custom_patch"]["slot_id"] == "brain_cortex"

    snap = reloaded.export_snapshot()
    snap_by_org = {m["organ_id"]: m for m in snap["anatomical_meshes"]}
    assert snap_by_org["custom_patch"]["fma_id"] == "FMA50801"
    assert reloaded.validate() == []


def test_zero_circular_import_both_orders() -> None:
    p1 = subprocess.run(
        [
            sys.executable,
            "-c",
            "from human_worldmodel.twin.store import TwinStore; "
            "from human_worldmodel.studio3d import build_studio_payload, create_studio_server",
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert p1.returncode == 0, p1.stderr

    p2 = subprocess.run(
        [
            sys.executable,
            "-c",
            "from human_worldmodel.studio3d import build_studio_payload, create_studio_server; "
            "from human_worldmodel.twin.store import TwinStore",
        ],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert p2.returncode == 0, p2.stderr


# ---------------------------------------------------------------------------
# Group 8: StudioStatePayload v1.0.0 Zero-PHI, Zero-URL & FMA Fidelity
# ---------------------------------------------------------------------------


def test_studio_payload_atlas_and_fma_mesh_zero_phi(tmp_path: Path) -> None:
    missing_store = tmp_path / "no_store"
    missing_atlas = tmp_path / "no_atlas"
    p_empty = build_studio_payload(missing_store, mode="standalone_export", days=5, atlas_dir=missing_atlas)
    assert not missing_store.exists()
    assert not missing_atlas.exists()
    assert p_empty["schema_version"] == STUDIO_PAYLOAD_SCHEMA_VERSION == "1.0.0"
    assert p_empty["atlas"]["available"] is False
    assert str(tmp_path) not in dumps_strict_json(p_empty)

    standalone_html = build_studio_html(p_empty, standalone=True)
    verify_zero_cdn_html(standalone_html)
    assert "http://" not in standalone_html.lower()
    assert "https://" not in standalone_html.lower()

    # Register FMA-only meshes (liver -> L3, brain -> L4) and verify fidelity elevation + zero mesh_path
    store_dir = tmp_path / "fma_store"
    synth_dir = tmp_path / "synth_atlas"
    build_synthetic_test_atlas(synth_dir)

    store = TwinStore(store_dir)
    mesh_liver = tmp_path / "seg_001.stl"
    mesh_brain = tmp_path / "seg_002.stl"
    mesh_liver.write_bytes(b"solid seg1\nendsolid seg1\n")
    mesh_brain.write_bytes(b"solid seg2\nendsolid seg2\n")
    store.register_mesh_asset("FMA7197", mesh_liver, fidelity="L2")
    store.register_mesh_asset("FMA50801", mesh_brain, fidelity="L2")
    store.save()

    payload = build_studio_payload(store_dir, mode="live_studio", days=5, atlas_dir=synth_dir)
    assert payload["schema_version"] == "1.0.0"
    assert payload["atlas"]["available"] is True
    assert payload["atlas"]["complete"] is True
    assert payload["atlas"]["atlas_dir_name"] == "synth_atlas"

    serialized = dumps_strict_json(payload)
    assert str(tmp_path) not in serialized

    meshes_by_id = {m["organ_id"]: m for m in payload["anatomical_meshes"]}
    assert meshes_by_id["FMA7197"]["fma_id"] == "FMA7197"
    assert meshes_by_id["FMA7197"]["slot_id"] == "organ_liver"
    assert meshes_by_id["FMA7197"]["filename"] == "seg_001.stl"
    assert "mesh_path" not in meshes_by_id["FMA7197"]
    assert meshes_by_id["FMA50801"]["fma_id"] == "FMA50801"
    assert meshes_by_id["FMA50801"]["slot_id"] == "brain_cortex"
    assert "mesh_path" not in meshes_by_id["FMA50801"]

    assert payload["scale_views"]["L3_organs_fem"]["fidelity_tier"] == "L2"
    assert payload["scale_views"]["L3_organs_fem"]["calibration_status"] == HONEST_CALIBRATION_SUBJECT
    assert payload["scale_views"]["L4_neural"]["fidelity_tier"] == "L2"
    assert payload["scale_views"]["L4_neural"]["calibration_status"] == HONEST_CALIBRATION_SUBJECT


# ---------------------------------------------------------------------------
# Group 9: .gitignore, AUDIT_SKIP_DIRS & ATTRIBUTION.md Compliance
# ---------------------------------------------------------------------------


def test_gitignore_blocks_atlas_cache_and_attribution_notices() -> None:
    assert AUDIT_SKIP_DIRS == {".git", ".venv", ".agents"}

    ig_atlas = subprocess.run(
        ["git", "check-ignore", "data/atlas/bodyparts3d/body-0.bin.gz"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
    )
    assert ig_atlas.returncode == 0

    ig_attr = subprocess.run(
        ["git", "check-ignore", "ATTRIBUTION.md"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
    )
    assert ig_attr.returncode == 1

    attr_path = REPO_ROOT / "ATTRIBUTION.md"
    assert attr_path.is_file()
    text = attr_path.read_text(encoding="utf-8")
    for required_token in (
        "BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.",
        "Mitsuhashi",
        "10.1093/nar/gkn613",
        "https://creativecommons.org/licenses/by/4.0/",
        "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html",
        "ashemag/human-atlas",
        "MIT",
        "Foundational Model of Anatomy",
        "HuBMAP",
        "CCF-HRA",
        "Non-Diagnostic",
    ):
        assert required_token in text, f"ATTRIBUTION.md missing required token: {required_token!r}"

    assert resolve_atlas_dir().name == "bodyparts3d"
    assert cli_main(["audit-repo", "--root", str(REPO_ROOT)]) == 0


# ---------------------------------------------------------------------------
# Group 10: Iteration 2 Hardening Regression Tests (All 8 Consolidated Fixes)
# ---------------------------------------------------------------------------


def test_fetch_atlas_pack_semantic_failure_preserves_valid_cache_byte_for_byte(tmp_path: Path) -> None:
    """Fix 1: Semantically invalid upstream pack (NaN vertex / OOB index with matching
    bytes/gzipBytes) must abort BEFORE os.replace() and leave existing cache intact.
    """
    cache_dir = tmp_path / "valid_cache"
    build_synthetic_test_atlas(cache_dir)
    assert verify_atlas_pack(cache_dir)["valid"] is True

    tracked_files = ("atlas.json", "body-0.bin.gz", "checksums.sha256.json")
    before_hashes = {
        fname: hashlib.sha256((cache_dir / fname).read_bytes()).hexdigest()
        for fname in tracked_files
    }

    for mode in ("nan_vertex", "oob_index"):
        bad_origin = _clone_synth(cache_dir, tmp_path / f"bad_origin_{mode}")
        manifest = json.loads((bad_origin / "atlas.json").read_text(encoding="utf-8"))
        raw_mut = bytearray(gzip.decompress((bad_origin / "body-0.bin.gz").read_bytes()))
        p0 = manifest["parts"][0]
        if mode == "nan_vertex":
            struct.pack_into("<f", raw_mut, p0["positions"], float("nan"))
        else:
            struct.pack_into("<I", raw_mut, p0["indices"], p0["vertexCount"])
        new_gz = gzip.compress(bytes(raw_mut), mtime=0)
        (bad_origin / "body-0.bin.gz").write_bytes(new_gz)
        manifest["chunks"][0]["gzipBytes"] = len(new_gz)
        manifest["chunks"][0]["bytes"] = len(raw_mut)
        (bad_origin / "atlas.json").write_text(json.dumps(manifest), encoding="utf-8")

        srv, _th, bad_url, _ = _start_mock_atlas_server(bad_origin)
        try:
            with pytest.raises(ValueError, match="failed verification"):
                fetch_atlas_pack(cache_dir, base_url=bad_url, force=True)
        finally:
            srv.shutdown()
            srv.server_close()

        assert verify_atlas_pack(cache_dir)["valid"] is True
        after_hashes = {
            fname: hashlib.sha256((cache_dir / fname).read_bytes()).hexdigest()
            for fname in tracked_files
        }
        assert after_hashes == before_hashes, f"Cache mutated on semantic failure ({mode})"
        assert [p.name for p in cache_dir.iterdir() if ".tmp" in p.name or ".stage-" in p.name] == []


def test_symlink_loops_handled_cleanly_across_atlas_server_and_cli(tmp_path: Path) -> None:
    """Fix 2: Python 3.12 Path.resolve() RuntimeError on ELOOP never leaks tracebacks or HTTP 500."""
    # (a) Self-referential directory symlink loop
    loop_dir = tmp_path / "loop_dir"
    loop_dir.symlink_to(loop_dir)

    with pytest.raises(ValueError, match="symlink loop") as exc_info:
        resolve_atlas_dir(loop_dir)
    assert str(tmp_path) not in str(exc_info.value)

    for cli_args in (
        ("atlas", "status", "--dir", str(loop_dir)),
        ("atlas", "status", "--dir", str(loop_dir), "--json"),
        ("atlas", "verify", "--dir", str(loop_dir)),
        ("atlas", "verify", "--dir", str(loop_dir), "--json"),
        ("atlas", "fetch", "--dir", str(loop_dir), "--source-url", "http://127.0.0.1:1/"),
        ("studio", "--atlas-dir", str(loop_dir), "--no-browser", "--port", "0"),
    ):
        proc = _run_cli(*cli_args)
        assert proc.returncode == 1, f"{cli_args}: expected rc=1, got {proc.returncode}"
        assert "Traceback" not in proc.stderr
        assert "Traceback" not in proc.stdout
        if "--json" not in cli_args:
            assert "Error:" in proc.stderr

    # Programmatic server pointed at a symlink-loop atlas_dir degrades cleanly (never HTTP 500)
    store_dir = tmp_path / "store_loop"
    srv_loop, _th_l, port_loop = _start_studio_server(store_dir, atlas_dir=loop_dir)
    try:
        sc_s, _, body_s = _raw_http_request(port_loop, "GET", "/api/atlas/status")
        assert sc_s == 200
        assert json.loads(body_s.decode("utf-8"))["available"] is False

        sc_m, _, body_m = _raw_http_request(port_loop, "GET", "/api/atlas/manifest")
        assert sc_m == 200
        assert json.loads(body_m.decode("utf-8"))["available"] is False

        sc_st, _, body_st = _raw_http_request(port_loop, "GET", "/api/state")
        assert sc_st == 200
        assert json.loads(body_st.decode("utf-8"))["atlas"]["available"] is False

        sc_c, _, _ = _raw_http_request(port_loop, "GET", "/api/atlas/chunk/0")
        assert sc_c == 403
    finally:
        srv_loop.shutdown()
        srv_loop.server_close()

    # (b) Self-loop atlas.json and body-0.bin.gz inside an otherwise valid atlas_dir
    atlas_loop_files = tmp_path / "atlas_loop_files"
    build_synthetic_test_atlas(atlas_loop_files)
    (atlas_loop_files / "atlas.json").unlink()
    (atlas_loop_files / "atlas.json").symlink_to(atlas_loop_files / "atlas.json")
    assert inspect_atlas_status(atlas_loop_files)["available"] is False
    assert verify_atlas_pack(atlas_loop_files)["valid"] is False

    srv_f, _th_f, port_f = _start_studio_server(store_dir, atlas_dir=atlas_loop_files)
    try:
        sc_m, _, body_m = _raw_http_request(port_f, "GET", "/api/atlas/manifest")
        assert sc_m == 200
        assert json.loads(body_m.decode("utf-8"))["available"] is False

        # Restore valid atlas.json and create self-loop body-0.bin.gz
        (atlas_loop_files / "atlas.json").unlink()
        build_synthetic_test_atlas(atlas_loop_files)
        (atlas_loop_files / "body-0.bin.gz").unlink()
        (atlas_loop_files / "body-0.bin.gz").symlink_to(atlas_loop_files / "body-0.bin.gz")

        assert inspect_atlas_status(atlas_loop_files)["available"] is False
        assert verify_atlas_pack(atlas_loop_files)["valid"] is False

        sc_m2, _, body_m2 = _raw_http_request(port_f, "GET", "/api/atlas/manifest")
        assert sc_m2 == 200
        assert json.loads(body_m2.decode("utf-8"))["available"] is False

        sc_c2, _, _ = _raw_http_request(port_f, "GET", "/api/atlas/chunk/0")
        assert sc_c2 == 403
    finally:
        srv_f.shutdown()
        srv_f.server_close()


def test_twinstore_mesh_reregistration_stays_synced_and_readonly_legacy_loads(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Fix 3: Duplicate (organ_id, sha256) re-registration with fma_id=None, slot_id=None
    preserves SQLite values in return dict, store.data, and twin_state.json; read-only
    legacy 9-column DB still loads cleanly.
    """
    store_dir = tmp_path / "sync_store"
    mesh_file = tmp_path / "custom_organ.stl"
    mesh_file.write_bytes(b"solid custom\nendsolid custom\n")

    store = TwinStore(store_dir)
    r1 = store.register_mesh_asset("legacy_custom_organ", mesh_file)
    assert r1["fma_id"] is None and r1["slot_id"] is None

    r2 = store.register_mesh_asset("legacy_custom_organ", mesh_file, fma_id="FMA7088")
    assert r2["fma_id"] == "FMA7088"
    assert r2["slot_id"] == "organ_heart"

    r3 = store.register_mesh_asset("legacy_custom_organ", mesh_file, fma_id=None, slot_id=None)
    store.save()

    assert r3["fma_id"] == "FMA7088"
    assert r3["slot_id"] == "organ_heart"
    assert store.data["anatomical_meshes"][0]["fma_id"] == "FMA7088"
    assert store.data["anatomical_meshes"][0]["slot_id"] == "organ_heart"

    json_state = json.loads((store_dir / "twin_state.json").read_text(encoding="utf-8"))
    assert json_state["anatomical_meshes"][0]["fma_id"] == "FMA7088"
    assert json_state["anatomical_meshes"][0]["slot_id"] == "organ_heart"

    sql_rows = store.list_mesh_assets()
    assert sql_rows[0]["fma_id"] == "FMA7088"
    assert sql_rows[0]["slot_id"] == "organ_heart"

    # Legacy 9-column DB with simulated read-only OperationalError during _migrate_schema
    ro_dir = tmp_path / "ro_legacy_store"
    ro_dir.mkdir(parents=True)
    ro_db = ro_dir / "twin_store.sqlite"
    conn = sqlite3.connect(str(ro_db))
    try:
        conn.executescript(
            """
            CREATE TABLE subject_manifest (
                subject_pseudonym TEXT PRIMARY KEY,
                schema_version TEXT NOT NULL DEFAULT '1.0.0',
                coordinate_frame TEXT NOT NULL DEFAULT 'subject_ras_v1',
                clinical_partner TEXT NOT NULL DEFAULT 'SNUH',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                plugin_states_json TEXT NOT NULL DEFAULT '{}',
                system_fidelities_json TEXT NOT NULL DEFAULT '{}',
                anthropometrics_json TEXT NOT NULL DEFAULT '{}'
            );
            INSERT INTO subject_manifest (subject_pseudonym, created_at, updated_at)
            VALUES ('SUBJ-RO01', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00');
            CREATE TABLE anatomical_meshes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                organ_id TEXT NOT NULL,
                mesh_path TEXT NOT NULL,
                modality TEXT NOT NULL DEFAULT 'mri',
                fmt TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                volume_ml REAL,
                fidelity TEXT NOT NULL DEFAULT 'L2',
                registered_at TEXT NOT NULL,
                UNIQUE(organ_id, sha256)
            );
            INSERT INTO anatomical_meshes (
                organ_id, mesh_path, modality, fmt, sha256, volume_ml, fidelity, registered_at
            ) VALUES (
                'organ_liver', '/tmp/ro_liver.stl', 'mri', 'stl', 'def456', 1350.0, 'L2', '2026-01-01T00:00:00+00:00'
            );
            """
        )
        conn.commit()
    finally:
        conn.close()

    def _raise_readonly(self: TwinStore, _conn: sqlite3.Connection) -> None:
        raise sqlite3.OperationalError("attempt to write a readonly database")

    monkeypatch.setattr(TwinStore, "_migrate_schema", _raise_readonly)
    ro_store = TwinStore(ro_dir)
    assert ro_store.subject_pseudonym == "SUBJ-RO01"
    assert len(ro_store.data["anatomical_meshes"]) == 1
    assert ro_store.data["anatomical_meshes"][0]["organ_id"] == "organ_liver"
    assert ro_store.data["anatomical_meshes"][0]["fma_id"] is None


def test_server_atlas_parity_internal_symlinks_empty_concepts_and_size_cap(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Fix 4: server.py rejects internal symlinks, empty concepts: [], and oversized atlas.json."""
    store_dir = tmp_path / "parity_store"
    atlas_dir = tmp_path / "parity_atlas"
    build_synthetic_test_atlas(atlas_dir)

    srv, _th, port = _start_studio_server(store_dir, atlas_dir=atlas_dir)
    try:
        # (a) Internal symlink body-0.bin.gz -> atlas.json -> 403 on chunk, 200 available=False on manifest
        (atlas_dir / "body-0.bin.gz").unlink()
        (atlas_dir / "body-0.bin.gz").symlink_to(atlas_dir / "atlas.json")

        sc_c, _, _ = _raw_http_request(port, "GET", "/api/atlas/chunk/0")
        assert sc_c == 403
        sc_m, _, body_m = _raw_http_request(port, "GET", "/api/atlas/manifest")
        assert sc_m == 200
        assert json.loads(body_m.decode("utf-8"))["available"] is False
        sc_s, _, body_s = _raw_http_request(port, "GET", "/api/atlas/status")
        assert sc_s == 200
        assert json.loads(body_s.decode("utf-8"))["available"] is False

        # (b) Internal symlink atlas.json -> real_atlas.json -> 200 available=False
        (atlas_dir / "body-0.bin.gz").unlink()
        build_synthetic_test_atlas(atlas_dir)
        (atlas_dir / "atlas.json").rename(atlas_dir / "real_atlas.json")
        (atlas_dir / "atlas.json").symlink_to(atlas_dir / "real_atlas.json")
        sc_m2, _, body_m2 = _raw_http_request(port, "GET", "/api/atlas/manifest")
        assert sc_m2 == 200
        assert json.loads(body_m2.decode("utf-8"))["available"] is False

        # (c) Empty concepts: [] -> 200 available=False matching inspect_atlas_status & verify_atlas_pack
        (atlas_dir / "atlas.json").unlink()
        (atlas_dir / "real_atlas.json").unlink()
        build_synthetic_test_atlas(atlas_dir)
        mf_obj = json.loads((atlas_dir / "atlas.json").read_text(encoding="utf-8"))
        mf_obj["concepts"] = []
        (atlas_dir / "atlas.json").write_text(json.dumps(mf_obj), encoding="utf-8")

        assert inspect_atlas_status(atlas_dir)["available"] is False
        assert verify_atlas_pack(atlas_dir)["valid"] is False
        sc_m3, _, body_m3 = _raw_http_request(port, "GET", "/api/atlas/manifest")
        assert sc_m3 == 200
        assert json.loads(body_m3.decode("utf-8"))["available"] is False

        # (d) MAX_MANIFEST_BYTES cap enforced in server._load_valid_atlas_manifest
        build_synthetic_test_atlas(atlas_dir)
        import human_worldmodel.studio3d.server as studio_server_mod

        monkeypatch.setattr(studio_server_mod, "MAX_MANIFEST_BYTES", 64)
        sc_m4, _, body_m4 = _raw_http_request(port, "GET", "/api/atlas/manifest")
        assert sc_m4 == 200
        assert json.loads(body_m4.decode("utf-8"))["available"] is False
    finally:
        srv.shutdown()
        srv.server_close()


def test_url_schemes_stripped_in_atlas_status_and_studio_payload(tmp_path: Path) -> None:
    """Fix 5: http://, https://, ws://, wss:// (and nested attempts) stripped in both
    inspect_atlas_status() and build_studio_payload().
    """
    atlas_dir = tmp_path / "url_version_atlas"
    build_synthetic_test_atlas(atlas_dir)
    mf = json.loads((atlas_dir / "atlas.json").read_text(encoding="utf-8"))
    mf["version"] = (
        "BodyParts3D 4.0 https://evil.example.com/a.js "
        "http://bad.local ws://sock.local wss://secure.sock hthttps://tp://nested"
    )
    (atlas_dir / "atlas.json").write_text(json.dumps(mf), encoding="utf-8")

    st_json = json.dumps(inspect_atlas_status(atlas_dir)).lower()
    for scheme in ("http://", "https://", "ws://", "wss://"):
        assert scheme not in st_json

    payload = build_studio_payload(tmp_path / "no_store", mode="standalone_export", days=3, atlas_dir=atlas_dir)
    payload_json = dumps_strict_json(payload).lower()
    for scheme in ("http://", "https://", "ws://", "wss://"):
        assert scheme not in payload_json

    html = build_studio_html(payload, standalone=True)
    verify_zero_cdn_html(html)


def test_trailing_non_gzip_garbage_rejected_by_verify_atlas_pack(tmp_path: Path) -> None:
    """Fix 6: Trailing non-gzip bytes after valid gzip member must fail verification."""
    base = tmp_path / "base_trail"
    build_synthetic_test_atlas(base)

    for suffix_label, garbage in (("text", b"EVIL_TRAILING_GARBAGE_PAYLOAD"), ("nul", b"\x00")):
        tdir = _clone_synth(base, tmp_path / f"trail_{suffix_label}")
        gz_orig = (tdir / "body-0.bin.gz").read_bytes()
        gz_tainted = gz_orig + garbage
        (tdir / "body-0.bin.gz").write_bytes(gz_tainted)
        mf = json.loads((tdir / "atlas.json").read_text(encoding="utf-8"))
        mf["chunks"][0]["gzipBytes"] = len(gz_tainted)
        (tdir / "atlas.json").write_text(json.dumps(mf), encoding="utf-8")
        (tdir / "checksums.sha256.json").unlink()

        res = verify_atlas_pack(tdir)
        assert res["valid"] is False
        assert any("Trailing non-gzip" in e for e in res["errors"]), res["errors"]


def test_fetch_atlas_pack_blocks_ftp_redirect(tmp_path: Path) -> None:
    """Fix 7: HTTP 302 redirect to ftp:// must be blocked before opening any FTP connection."""

    class RedirectToFTPHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_GET(self) -> None:  # noqa: N802
            self.send_response(302)
            self.send_header("Location", "ftp://127.0.0.1:1/atlas.json")
            self.send_header("Content-Length", "0")
            self.end_headers()

    srv = ThreadingHTTPServer(("127.0.0.1", 0), RedirectToFTPHandler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    try:
        with pytest.raises(ValueError, match="non-HTTP\\(S\\)"):
            fetch_atlas_pack(tmp_path / "ftp_redir_dest", base_url=url, timeout=2.0)
    finally:
        srv.shutdown()
        srv.server_close()


def test_verify_atlas_pack_rejects_non_contiguous_odd_vertex_nonzero_padding(tmp_path: Path) -> None:
    """Fix 8: Non-zero 2-byte normal padding on odd-vertexCount parts must be rejected even
    when indices start after a non-contiguous 4-byte-aligned gap (idx_off == nrm_end + 6).
    """
    pack_dir = tmp_path / "noncontig_pad"
    pack_dir.mkdir(parents=True)

    # Single V=5 (odd) part: positions (60B), normals (30B), 2B NON-ZERO pad, 4B extra zero gap, indices (12B)
    pos_bytes = struct.pack(
        "<15f",
        0.0, 0.0, 0.0,
        1.0, 0.0, 0.0,
        0.0, 1.0, 0.0,
        0.0, 0.0, 1.0,
        1.0, 1.0, 1.0,
    )
    nrm_bytes = struct.pack("<15h", *([0, 32767, 0] * 5))
    bad_pad = b"\x01\x00"  # non-zero padding right after normals
    extra_gap = b"\x00\x00\x00\x00"
    idx_bytes = struct.pack("<3I", 0, 1, 2)
    raw = pos_bytes + nrm_bytes + bad_pad + extra_gap + idx_bytes
    gz = gzip.compress(raw, mtime=0)
    (pack_dir / "body-0.bin.gz").write_bytes(gz)

    manifest = {
        "version": "BodyParts3D 4.0 Test",
        "chunks": [{"gzip": "body-0.bin.gz", "bytes": len(raw), "gzipBytes": len(gz)}],
        "parts": [
            {
                "id": "PAD0001",
                "conceptId": "FMA7088",
                "system": "cardiac",
                "chunk": 0,
                "vertexCount": 5,
                "indexCount": 3,
                "positions": 0,
                "normals": 60,
                "indices": 60 + 30 + 6,  # non-contiguous gap: nrm_end + 6
                "bounds": [[0.0, 0.0, 0.0], [1.0, 1.0, 1.0]],
            }
        ],
        "concepts": [{"id": "FMA7088", "name": "heart", "elements": ["PAD0001"]}],
    }
    (pack_dir / "atlas.json").write_text(json.dumps(manifest), encoding="utf-8")

    res = verify_atlas_pack(pack_dir)
    assert res["valid"] is False
    assert any("odd-vertexCount normal padding bytes are non-zero" in e for e in res["errors"]), res["errors"]


# ---------------------------------------------------------------------------
# Group 11: Iteration 3 Read-Only Legacy 9-Column SQLite Regression Tests
# ---------------------------------------------------------------------------


def _create_legacy_9col_sqlite_store(
    store_dir: Path,
    *,
    journal_mode: str,
    with_state_json: bool = False,
) -> Path:
    store_dir.mkdir(parents=True, exist_ok=True)
    db_path = store_dir / "twin_store.sqlite"
    conn = sqlite3.connect(str(db_path))
    try:
        mode_row = conn.execute(f"PRAGMA journal_mode={journal_mode};").fetchone()
        assert mode_row is not None and str(mode_row[0]).lower() == journal_mode.lower()
        conn.executescript(
            """
            CREATE TABLE subject_manifest (
                subject_pseudonym TEXT PRIMARY KEY,
                schema_version TEXT NOT NULL DEFAULT '1.0.0',
                coordinate_frame TEXT NOT NULL DEFAULT 'subject_ras_v1',
                clinical_partner TEXT NOT NULL DEFAULT 'SNUH',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                plugin_states_json TEXT NOT NULL DEFAULT '{}',
                system_fidelities_json TEXT NOT NULL DEFAULT '{}',
                anthropometrics_json TEXT NOT NULL DEFAULT '{}'
            );
            INSERT INTO subject_manifest (subject_pseudonym, created_at, updated_at)
            VALUES ('SUBJ-LEGACY01', '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00');

            CREATE TABLE anatomical_meshes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                organ_id TEXT NOT NULL,
                mesh_path TEXT NOT NULL,
                modality TEXT NOT NULL DEFAULT 'mri',
                fmt TEXT NOT NULL,
                sha256 TEXT NOT NULL,
                volume_ml REAL,
                fidelity TEXT NOT NULL DEFAULT 'L2',
                registered_at TEXT NOT NULL,
                UNIQUE(organ_id, sha256)
            );
            INSERT INTO anatomical_meshes (
                organ_id, mesh_path, modality, fmt, sha256, volume_ml, fidelity, registered_at
            ) VALUES (
                'organ_liver', '/tmp/legacy_ro_liver.stl', 'mri', 'stl',
                'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
                1420.5, 'L2', '2026-01-01T00:00:00+00:00'
            );
            """
        )
        conn.commit()
        if journal_mode.upper() == "WAL":
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
    finally:
        conn.close()

    if with_state_json:
        state_json = {
            "schema_version": "1.0.0",
            "subject_pseudonym": "SUBJ-LEGACY01",
            "coordinate_frame": "subject_ras_v1",
            "clinical_partner": "SNUH",
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-01T00:00:00+00:00",
            "plugin_states": {},
            "system_fidelities": {},
            "anthropometrics": {},
            "observations_count": 0,
            "ingested_sources": [],
            "vvuq_residuals": [],
            "latest_world_state": None,
            "anatomical_meshes": [],
        }
        (store_dir / "twin_state.json").write_text(json.dumps(state_json), encoding="utf-8")

    return db_path


@pytest.mark.parametrize(
    "case_name,dir_suffix,journal_mode,with_state_json,readonly_dir",
    [
        ("delete_ro_file_no_json", "ro_delete_no_json", "DELETE", False, False),
        ("delete_ro_file_with_json", "ro_delete_with_json", "DELETE", True, False),
        ("delete_ro_file_ro_dir", "ro_delete_ro_dir", "DELETE", False, True),
        ("wal_ro_file_ro_dir", "ro_wal_ro_dir", "WAL", False, True),
        ("wal_ro_file_writable_dir", "ro_wal_rw_dir", "WAL", False, False),
        ("uri_special_chars_ro_dir", "ro store #1?%20", "DELETE", False, True),
    ],
)
def test_readonly_legacy_9col_sqlite_loads_across_store_payload_and_http_api(
    tmp_path: Path,
    case_name: str,
    dir_suffix: str,
    journal_mode: str,
    with_state_json: bool,
    readonly_dir: bool,
) -> None:
    """Iteration 3: Read-only legacy 9-column SQLite DBs (DELETE or WAL, 0444 file, 0555 dir,
    with or without twin_state.json, and special URI path characters) must load cleanly without
    OperationalError across TwinStore, list_mesh_assets, build_studio_payload, and GET /api/state.
    """
    ro_dir = tmp_path / dir_suffix
    db_path = _create_legacy_9col_sqlite_store(
        ro_dir,
        journal_mode=journal_mode,
        with_state_json=with_state_json,
    )
    empty_atlas = tmp_path / f"empty_atlas_{case_name}"

    os.chmod(db_path, 0o444)
    if readonly_dir:
        os.chmod(ro_dir, 0o555)

    try:
        store = TwinStore(ro_dir)
        assert store.subject_pseudonym == "SUBJ-LEGACY01"
        assert len(store.data["anatomical_meshes"]) == 1
        assert store.data["anatomical_meshes"][0]["organ_id"] == "organ_liver"
        assert store.data["anatomical_meshes"][0]["fma_id"] is None
        assert store.data["anatomical_meshes"][0]["slot_id"] is None

        # Pure-read TwinStore APIs must all succeed cleanly on read-only DBs
        meshes = store.list_mesh_assets()
        assert len(meshes) == 1
        assert meshes[0]["organ_id"] == "organ_liver"
        assert meshes[0]["fma_id"] is None
        assert meshes[0]["slot_id"] is None
        assert store.query_observations() == []
        assert store.query_vvuq_residuals() == []
        assert store.query_state_history() == []
        assert store.list_ingested_sources() == []
        assert store.has_ingested_sha256("0" * 64) is False
        assert store.replay_events() == []
        assert store.validate() == []

        snap = store.export_snapshot()
        assert snap["subject_pseudonym"] == "SUBJ-LEGACY01"
        assert len(snap["anatomical_meshes"]) == 1

        # build_studio_payload must succeed with legacy mesh present and Zero-PHI preserved
        payload = build_studio_payload(
            store_dir=ro_dir,
            mode="live_studio",
            days=3,
            atlas_dir=empty_atlas,
        )
        assert payload["subject"]["subject_pseudonym"] == "SUBJ-LEGACY01"
        assert len(payload["anatomical_meshes"]) == 1
        pm = payload["anatomical_meshes"][0]
        assert pm["organ_id"] == "organ_liver"
        assert pm["filename"] == "legacy_ro_liver.stl"
        assert pm["fma_id"] == "FMA7197"
        assert pm["slot_id"] == "organ_liver"
        assert "mesh_path" not in pm
        serialized_payload = dumps_strict_json(payload)
        assert str(tmp_path) not in serialized_payload
        assert "/tmp/legacy_ro_liver.stl" not in serialized_payload

        # Live loopback GET /api/state must return HTTP 200 (never 500)
        srv, _th, port = _start_studio_server(ro_dir, atlas_dir=empty_atlas)
        try:
            sc, _hdrs, body = _raw_http_request(port, "GET", "/api/state")
            assert sc == 200, f"{case_name}: GET /api/state returned {sc}: {body.decode('utf-8', 'replace')}"
            body_text = body.decode("utf-8")
            assert str(tmp_path) not in body_text
            assert "/tmp/legacy_ro_liver.stl" not in body_text
            state_doc = json.loads(body_text)
            assert state_doc["subject"]["subject_pseudonym"] == "SUBJ-LEGACY01"
            assert len(state_doc["anatomical_meshes"]) == 1
            assert state_doc["anatomical_meshes"][0]["organ_id"] == "organ_liver"
            assert "mesh_path" not in state_doc["anatomical_meshes"][0]
        finally:
            srv.shutdown()
            srv.server_close()
    finally:
        # Always restore permissions so pytest tmp_path cleanup succeeds
        if ro_dir.exists():
            os.chmod(ro_dir, 0o755)
        if db_path.exists():
            os.chmod(db_path, 0o644)
        for sidecar in (
            ro_dir / "twin_store.sqlite-wal",
            ro_dir / "twin_store.sqlite-shm",
            ro_dir / "twin_store.sqlite-journal",
        ):
            if sidecar.exists():
                os.chmod(sidecar, 0o644)


