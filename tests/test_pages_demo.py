"""The Pages artifact must stay synthetic and reproduce the local geometry."""

from __future__ import annotations

import base64
import csv
import gzip
import hashlib
import io
import json
import math
import re
import runpy
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread

import pytest

from human_worldmodel.studio3d import STUDIO_JS_ASSETS, verify_zero_cdn_html
from human_worldmodel.studio3d.bundle import read_studio_asset


@pytest.fixture(scope="module")
def demo(tmp_path_factory):
    directory = tmp_path_factory.mktemp("pages") / "demo"
    build = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["build"]
    build(directory, "a123456")
    # Never publish extra files from a previous build or an unrelated folder.
    with pytest.raises(FileExistsError):
        build(directory, "a123456")
    return directory


def test_pack_backfills_gaps_and_preserves_utf8_module_order(tmp_path):
    script_packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    large = b"g" * 1048576
    scripts = [
        ("first.js", "전".encode() * 307200),
        ("geometry.js", large),
        ("second.js", b"x" * 921600),
        ("third.js", "호흡".encode() * 102400),
        ("fourth.js", b"y" * 614400),
    ]
    files, modules = script_packs(tmp_path, scripts)
    assert [row[1] for row in modules] == [0, 1, 2, 0, 2]
    assert len(files) == 3 and files[1][0] == "geometry.js"
    blobs = [(tmp_path / (stem + ".js")).read_bytes() for _, stem, _, _ in files]
    assert blobs[1] == large and max(map(len, blobs)) <= 1536 * 1024
    assert [(k, blobs[i][a:a + n]) for k, i, a, n in modules] == scripts


def test_late_controllers_fit_without_splitting_code_or_reordering_execution(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    unit = 256 * 1024
    geometry = [(f"shape{i}.js", bytes(4 * unit)) for i in range(10)]
    scripts = geometry + [
        (f"controller{i}.js", bytes([i]) * (n * unit)) for i, n in enumerate((1, 2, 3, 3, 3, 3))
    ]
    files, manifest = packs(tmp_path, scripts)
    assert len(files) == 12
    assert max(row[2] for row in files) == 8 * unit
    contents = [(tmp_path / (stem + ".js")).read_bytes() for _, stem, _, _ in files]
    assert [(k, contents[i][a:a + n]) for k, i, a, n in manifest] == scripts


def test_pack_growth_bounds_retry_cost_and_keeps_geometry_cache_keys(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    geometry = [(f"geometry{i}.js", b"x" * (1024 * 1024)) for i in range(6)]
    scripts = [(f"data{i}.js", b"s" * (256 * 1024)) for i in range(60)]
    initial, _ = packs(tmp_path, geometry + scripts[:40])
    assert len(initial) == 12
    assert max(row[2] for row in initial) == 1792 * 1024
    large, _ = packs(tmp_path, geometry + scripts)
    assert initial[:6] == large[:6]
    assert max(row[2] for row in large) == 2048 * 1024


def test_only_complete_json_profiles_share_the_cache_with_study_tables(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    slow = b'// source\n(globalThis.HWMStudio ||= {}).Walkway = {"speed":3.5};'
    model = b'/* paired */\nglobalThis.HWMStudio.Repeat = Object.freeze([1,2,3,5,8]);'
    scripts = [
        ("profile.js", slow),
        ("view.js", slow + b"\nshow();"),
        ("model.js", model),
        ("computed.js", b"globalThis.HWMStudio.Other = [calculate()];"),
        ("invalid.js", b"/* interrupted"),
    ]
    before, order = packs(tmp_path, scripts)
    assert len(before) == 2 and before[0][0].startswith("hwm_tables_")
    assert [row[1] for row in order] == [0, 1, 0, 1, 1]
    scripts[1] = ("view.js", b"draw();")
    after, _ = packs(tmp_path, scripts)
    assert before[0] == after[0] and before[1] != after[1]


def test_table_packs_share_spare_space_and_survive_ui_edits(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    scripts = [
        ("first_data.js", "열".encode() * 200000),
        ("view.js", b"old"),
        ("hwm_atlas_details.js", b"g" * 1400000),
        ("big_data.js", b"G" * 2100000),
        ("last_data.js", b"e" * 97000),
    ]
    initial, order = packs(tmp_path, scripts)
    assert [row[1] for row in order] == [0, 1, 0, 2, 0]
    assert len(initial) == 3 and initial[2][0] == "big_data.js"
    assert initial[0][2] == 2097000
    scripts[1] = ("view.js", b"changed")
    files, modules = packs(tmp_path, scripts)
    assert files[0] == initial[0] and files[1] != initial[1] and files[2] == initial[2]
    blobs = [(tmp_path / (stem + ".js")).read_bytes() for _, stem, _, _ in files]
    assert [(k, blobs[i][a:a + n]) for k, i, a, n in modules] == scripts


def test_generated_relief_and_weights_share_static_table_cache_across_motion_edits(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    scripts = [
        ("hwm_han_relief.js", b"e" * 49152),
        ("hwm_han_walkers.js", b"old"),
        ("sites_data.js", b"t" * 2_000_000),
        ("hwm_reach_weights.js", b"r" * 43008),
    ]
    files, order = packs(tmp_path, scripts)
    assert [slot for _, slot, _, _ in order] == [0, 1, 0, 0]
    assert files[0][2] == 2_092_160
    scripts[1] = ("hwm_han_walkers.js", b"new animation")
    edited, rows = packs(tmp_path, scripts)
    assert edited[0] == files[0] and edited[1] != files[1]
    blobs = [(tmp_path / (stem + ".js")).read_bytes() for _, stem, _, _ in edited]
    assert [(k, blobs[i][a:a + n]) for k, i, a, n in rows] == scripts


def test_small_table_tail_can_share_a_code_pack_at_the_request_limit(tmp_path):
    packs = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/pages/build.py"))["script_packs"]
    unit = 256 * 1024
    geometry = [(f"shape{i}.js", bytes(4 * unit)) for i in range(9)]
    tables = [
        ("large_data.js", b"a" * (6 * unit)),
        ("medium_data.js", b"b" * (2 * unit)),
        ("small_data.js", b"c" * unit),
        ("tiny_data.js", b"d" * 2048),
    ]
    ui = [(f"ui{i}.js", b"e" * unit) for i in range(12)]
    initial, _ = packs(tmp_path, geometry + tables + ui[:4])
    scripts = geometry + tables + ui
    files, order = packs(tmp_path, scripts)
    assert files[:10] == initial[:10] and len(files) == 12
    assert max(row[2] for row in files) == 8 * unit
    blobs = [(tmp_path / (stem + ".js")).read_bytes() for _, stem, _, _ in files]
    assert [(k, blobs[i][a:a + n]) for k, i, a, n in order] == scripts


def test_demo_contains_only_the_synthetic_studio_and_verified_assets(demo):
    html = (demo / "index.html").read_text(encoding="utf-8")
    assert '<html lang="ko" data-revision="a123456">' in html

    def embedded(label):
        return json.loads(re.search(re.escape(label) + r" = (.+);\n", html).group(1))

    assert embedded("window.__HWM_STUDIO_CONFIG__") == {"standalone": True, "apiBase": ""}
    subject = embedded("window.__HWM_INITIAL_STATE__")["subject"]
    assert not subject["has_store"] and not subject["observations_count"]
    assert subject["subject_pseudonym"] == "demo" and subject["clinical_partner"] == ""
    files = embedded("const files")
    meshes = embedded("const meshes")
    modules = embedded("const modules")
    assert len(set(STUDIO_JS_ASSETS)) == len(STUDIO_JS_ASSETS)
    assert [name for name, *_ in modules] == list(STUDIO_JS_ASSETS)
    assert len(files) <= 12 and len(files) < len(modules) / 4
    sources = {name: files[slot][0] for name, slot, *_ in modules}
    for name in ("gait_data", "walkway_motion", "achilles_data", "achilles_speeds", "achilles_mesh"):
        assert sources["hwm_" + name + ".js"] == "hwm_body_geometry.js"
    for name in ("hand_data", "hand_mesh", "muscle_oxygen_data", "muscle_oxygen_mesh", "arch_mesh"):
        assert sources["hwm_" + name + ".js"] == "hwm_body_geometry.js"
    assert sources["hwm_urinary_data.js"] == "hwm_body_geometry.js"
    for name in ("hwm_islet_data.js", "hwm_glomerulus_data.js", "hwm_sglt2_data.js"):
        assert sources[name] == "hwm_micro_geometry.js"
    for name in ("hwm_liver_mesh.js", "hwm_liver_detail.js", "hwm_glycogen_mesh.js",
                 "hwm_liver_lens.js", "hwm_villus_geometry.js", "hwm_glucan_data.js",
                 "hwm_glucan.js", "hwm_glucan_render.js", "hwm_micro_spheres.js", "hwm_micro_render.js"):
        assert sources[name] == "hwm_micro_geometry.js"
    for name in ("hwm_swallow_mesh.js", "hwm_bolus_mesh.js", "hwm_mouth_mesh.js"):
        assert sources[name] == "hwm_body_geometry.js"
    assert sources["hwm_liver_view.js"].startswith("hwm_pack_")
    assert sources["hwm_glucan_view.js"].startswith("hwm_pack_")
    assert sources["hwm_glucopyranose_data.js"] == sources["hwm_plasma_render.js"] == "hwm_micro_geometry.js"
    assert sources["hwm_appearance_data.js"].startswith("hwm_tables_")
    assert sources["hwm_plasma_lab.js"].startswith("hwm_pack_")
    assert sources["hwm_glucan_marks.js"].startswith("hwm_pack_")
    for suffix in ("", "_data", "_mesh", "_camera", "_cpu", "_gpu"):
        assert sources[f"hwm_glut3{suffix}.js"] == "hwm_micro_geometry.js"
    for suffix in ("_marks", "_scene", "_files", "_lab"):
        assert sources[f"hwm_glut3{suffix}.js"].startswith("hwm_pack_")
    for suffix in ("volume", "mri", "mesh", "cast", "gpu"):
        assert sources[f"hwm_neuro_{suffix}.js"] == "hwm_micro_geometry.js"
    for suffix in ("builder", "marks", "view", "input", "response", "plot", "files", "markup", "signals", "lab"):
        assert sources[f"hwm_neuro_{suffix}.js"].startswith("hwm_pack_")
    assert sources["hwm_neuro_study_data.js"].startswith("hwm_tables_")
    for suffix in ("maps", "render", "time_pixels", "time_render"):
        assert sources[f"hwm_motor_{suffix}.js"] == "hwm_micro_geometry.js"
    for suffix in ("foot", "effector", "sequence", "sequence_scene", "sequence_files", "sequence_markup", "sequence_lab"):
        assert sources[f"hwm_motor_{suffix}.js"] == "hwm_micro_geometry.js"
    for suffix in ("data", "repeat_data", "time_data", "sequence_data"):
        assert sources[f"hwm_motor_{suffix}.js"].startswith("hwm_tables_")
    assert sources["hwm_motor_time_lab.js"].startswith("hwm_pack_")
    for suffix in ("geometry", "physics", "scan", "pixels", "pipeline", "model", "markup",
                   "drawing", "input", "files", "read", "lab"):
        assert sources[f"hwm_projection_{suffix}.js"] == "hwm_micro_geometry.js"
    assert sources["hwm_oral_view.js"] != "hwm_micro_geometry.js"
    for name in ("hwm_studies.js", "hwm_meal_sample.js", "hwm_dynamics_example.js", "hwm_lab_art.js",
                 "hwm_sole_data.js", "hwm_sole_predict_data.js", "hwm_sway_tasks.js"):
        assert sources[name].startswith("hwm_tables_")
    assert sources["hwm_hand_view.js"] != "hwm_body_geometry.js"
    assert sources["hwm_stance_pair_view.js"] != "hwm_body_geometry.js"
    assert [(m["key"], m["field"]) for m in meshes] == [
        ("body", "REF_DATA"), ("lung", "LUNG_DATA"), ("renal", "RENAL_DATA"),
    ]
    pages = [page["file"] for mesh in meshes for page in mesh["pages"]]
    assert len({p[0] for p in pages}) == len(pages)
    reports = demo / "research"
    assert set(demo.iterdir()) == {demo / "index.html", demo / "assets", reports}
    assert set(reports.iterdir()) == {
        reports / "pulse.html", reports / "meals.html", reports / "memory.html",
        reports / "renal.html", reports / "plasma.html", reports / "intake.html",
        reports / "arrival.html", reports / "rhythm.html", reports / "passage.html",
        reports / "destination.html", reports / "duration.html", reports / "standing.html",
        reports / "pupil.html", reports / "outdoor.html", reports / "wrist.html",
        reports / "flow.html", reports / "night.html", reports / "turn.html",
        reports / "nocturnal.html", reports / "daytime.html", reports / "achilles.html",
        reports / "hand.html", reports / "oxygen.html", reports / "thermal.html",
        reports / "scapula.html", reports / "void.html", reports / "gas.html",
        reports / "clamp.html", reports / "tracer.html", reports / "recovery.html",
        reports / "pressure.html", reports / "pace.html", reports / "sitting.html",
        reports / "incline.html", reports / "bite.html", reports / "breakfast.html",
        reports / "liver.html", reports / "glycogen.html", reports / "appearance.html",
        reports / "brain.html", reports / "motor.html", reports / "sequence.html", reports / "index.html",
    }
    manuscripts = Path(__file__).resolve().parents[1] / "docs" / "research"
    for report in reports.iterdir():
        assert report.read_bytes() == (manuscripts / report.name).read_bytes()
    poster = demo / "assets" / "atlas.jpg"
    data = poster.read_bytes()
    assert data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9") and len(data) < 500_000
    version = hashlib.sha256(data).hexdigest()[:12]
    url = f"https://yj-yu.github.io/human-worldmodel/assets/atlas.jpg?v={version}"
    assert f'<meta property="og:image" content="{url}"' in html
    assert 'name="twitter:card" content="summary_large_image"' in html
    field = demo / "assets" / embedded("studio.isletResource")
    raw_field = field.read_bytes()
    meta = json.loads(
        read_studio_asset("hwm_islet_native_meta.js")
        .split(".IsletNativeMeta = ", 1)[1]
        .removesuffix(";\n")
    )
    assert field.name == "islet-" + meta["sha256"][:16] + ".pack"
    assert hashlib.sha256(raw_field).hexdigest() == meta["sha256"]
    assert len(raw_field) == meta["bytes"] < 11_000_000
    assert len(gzip.decompress(raw_field)) == meta["expanded"]
    expected = {poster, field}
    resources = {}
    pancreas = embedded("const pancreasFile")
    assert pancreas[0] == "hwm_pancreas.parts" and pancreas[2] == 156_526
    for name, stem, size, packed in [*files, *pages, pancreas]:
        raw = demo / "assets" / (stem + Path(name).suffix)
        expected.add(raw)
        data = raw.read_bytes()
        assert len(data) == size
        assert stem == Path(name).stem + "-" + hashlib.sha256(data).hexdigest()[:16]
        if packed:
            compressed = raw.with_suffix(".bin")
            expected.add(compressed)
            assert gzip.decompress(compressed.read_bytes()) == data
        resources[name] = data
    assert set((demo / "assets").iterdir()) == expected

    # Check exact coverage of the UTF-8 byte ranges, even when adjacent
    # scripts are served from different packs.
    offsets = [0] * len(files)
    for name, slot, start, size in modules:
        assert 0 <= slot < len(files) and start == offsets[slot] and size > 0
        chunk = resources[files[slot][0]][start:start + size]
        assert len(chunk) == size and chunk.decode("utf-8")
        resources[name] = chunk
        offsets[slot] += size
    assert offsets == [size for _, _, size, _ in files]

    # Reassemble every script in memory. The details asset shares two
    # streams so both placeholders must be restored before snapshotting.
    for m in meshes:
        name = m["script"]
        stub = "const {field}=studio.{key}Stream;".format(**m).encode()
        assert resources[name].count(stub) == 1
        blocks = {}
        for page in m["pages"]:
            data = resources[page["file"][0]]
            pos = 0
            for _, start, end in page.get("ranges", [(None, 0, len(data))]):
                assert 0 <= start < end and start not in blocks
                blocks[start] = data[pos:pos + end - start]
                pos += end - start
            assert pos == len(data)
        raw = bytearray()
        for start in sorted(blocks):
            assert start == len(raw)
            raw.extend(blocks[start])
        if m["key"] == "body":
            index = json.loads(resources[name].split(b"const REF_INDEX=", 1)[1].split(b";\n", 1)[0])
            ids = re.search(rb"const pancreaticIds\s*=\s*'([0-9 /]+)'", resources["hwm_pancreas.js"])
            keys = {"FJ" + k for k in ids.group(1).decode().replace("/", " ").split()}
            assert len(keys) == 24
            offset = 0
            study = bytearray()
            for row in index:
                if row[0] in keys:
                    study.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            assert not keys and study == resources[pancreas[0]]
            module = "hwm_digestive_data.js"
            digest = resources[module]
            ids = re.search(rb"const digestiveIds\s*=\s*'([0-9 ]+)'", digest)
            assert ids
            keys = {"FJ" + k for k in ids.group(1).decode().split()}
            assert len(keys) == 26 and "FJ3082" not in keys
            offset = 0
            native = bytearray()
            for row in index:
                if row[0] in keys:
                    native.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            packed = re.search(rb"const digestiveRecords = '([A-Za-z0-9+/=]+)';", digest)
            assert packed and not keys and len(native) == 234668
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = digest.replace(packed.group(0), b"const digestiveRecords = '';")
            module = "hwm_cardiac_data.js"
            cardiac = resources[module]
            groups = {"heart", "chamber", "valves", "coronary", "cardiac vein"}
            offset = 0
            native = bytearray()
            selected = set()
            for row in index:
                if row[3] in groups:
                    selected.add(row[0])
                    native.extend(raw[offset:offset + row[8]])
                offset += row[8]
            packed = re.search(rb"const cardiacRecords = '([A-Za-z0-9+/=]+)';", cardiac)
            assert packed and len(selected) == 84 and len(native) == 1_289_257
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = cardiac.replace(packed.group(0), b"const cardiacRecords = '';")
            module = "hwm_pulse_mesh.js"
            arterial = resources[module]
            ids = re.search(rb"const pulseIds\s*=\s*'([0-9 ]+)'", arterial)
            assert ids
            keys = {"FJ" + v for v in ids.group(1).decode().split()}
            assert len(keys) == 33
            native = bytearray()
            offset = 0
            for row in index:
                if row[0] in keys:
                    native.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            packed = re.search(rb"const pulseRecords = '([A-Za-z0-9+/=]+)';", arterial)
            assert packed and not keys and len(native) == 694400
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = arterial.replace(packed.group(0), b"const pulseRecords = '';")
            module = "hwm_achilles_mesh.js"
            calf = resources[module]
            ids = re.search(rb"const achillesIds\s*=\s*'([0-9 ]+)'", calf)
            assert ids
            keys = {"FJ" + v for v in ids.group(1).decode().split()}
            assert len(keys) == 67
            native = bytearray()
            offset = 0
            for row in index:
                if row[0] in keys:
                    native.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            packed = re.search(rb"const achillesRecords = '([A-Za-z0-9+/=]+)';", calf)
            assert packed and not keys and len(native) == 633705
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = calf.replace(packed.group(0), b"const achillesRecords = '';")
            module = "hwm_muscle_oxygen_mesh.js"
            leg = resources[module]
            ids = re.search(rb"const cyclingIds\s*=\s*'([0-9 ]+)'", leg)
            assert ids
            keys = {"FJ" + v for v in ids.group(1).decode().split()}
            assert len(keys) == 82 and {"FJ1395", "FJ1442"} <= keys
            assert not keys.intersection({"FJ1397", "FJ1439"})
            native = bytearray()
            offset = 0
            for row in index:
                if row[0] in keys:
                    native.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            packed = re.search(rb"const cyclingRecords = '([A-Za-z0-9+/=]+)';", leg)
            assert packed and not keys and native
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = leg.replace(packed.group(0), b"const cyclingRecords = '';")
            module = "hwm_hand_mesh.js"
            hand = resources[module]
            ids = re.search(rb"const handIds\s*=\s*'([0-9 ]+)'", hand)
            assert ids
            keys = {"FJ" + v for v in ids.group(1).decode().split()}
            assert len(keys) == 106 and "FJ1469" not in keys
            native = bytearray()
            offset = 0
            for row in index:
                if row[0] in keys:
                    native.extend(raw[offset:offset + row[8]])
                    keys.remove(row[0])
                offset += row[8]
            packed = re.search(rb"const handRecords = '([A-Za-z0-9+/=]+)';", hand)
            assert packed and not keys and len(native) == 956827
            assert base64.b64decode(packed.group(1), validate=True) == native
            resources[module] = hand.replace(packed.group(0), b"const handRecords = '';")
        encoded = base64.b64encode(raw)
        original = b'const ' + m["field"].encode() + b'="' + encoded + b'";'
        resources[name] = resources[name].replace(stub, original)
    for name in STUDIO_JS_ASSETS:
        assert resources[name] == ("\n" + read_studio_asset(name) + "\n").encode("utf-8")


@pytest.fixture
def staged_page(demo):
    """Gate individual streams and record every request made by the hosted UI."""
    playwright = pytest.importorskip("playwright.sync_api")
    # A script and a vertex stream can share the same logical name. Gate
    # only the content-addressed mesh and its compressed representation.
    streams = {p.stem: p.stem.split("-", 1)[0][4:] for p in (demo / "assets").glob("*.mesh")}
    hold = {key: Event() for key in streams.values()}
    for key, release in hold.items():
        if key not in {"body", "lung", "renal"}:
            release.set()
    started = {key: Event() for key in hold}

    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            for stem, key in streams.items():
                if self.path not in (f"/assets/{stem}.mesh", f"/assets/{stem}.bin"):
                    continue
                started[key].set()
                if not hold[key].wait(60):
                    return self.send_error(503)
            super().do_GET()

    with playwright.sync_playwright() as p:
        program = shutil.which("chromium") or shutil.which("google-chrome") or p.chromium.executable_path
        if not Path(program).is_file():
            pytest.skip("Install Chromium for the staged Pages test")
        browser = p.chromium.launch(executable_path=program)
        page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
        page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                return type === 'webgl2' ? null : get.call(this, type, ...args);
            };""")
        errors = []
        page.on("pageerror", errors.append)
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(demo)))
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        base = f"http://127.0.0.1:{server.server_port}/"
        requests = []
        page.on("request", lambda r: requests.append((r.method, r.url)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
        try:
            yield page, base, hold, started
        finally:
            for release in hold.values():
                release.set()
            browser.close()
            server.shutdown()
            server.server_close()
            worker.join()
            assert all(method == "GET" and url.startswith(base) for method, url in requests)
            assert not errors


def test_han_yanghwa_trip_stays_on_the_bank_and_uses_the_shared_clock(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/seonyudo/pier/sunset", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-place=pier] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    tap("route")
    assert "양화 강변길" in page.inner_text("#han-card")
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    tap("shore")
    page.wait_for_selector('#hm-han[data-length="2120.568"]')
    assert "양화 강변길" in page.inner_text("#han-name")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="28"][data-metres="2120.568"]')
    tap("route")
    page.fill("#han-minutes", "35")
    page.locator("#han-minutes").press("Enter")
    page.wait_for_selector('#hm-han[data-metres="0.000"][data-length="2625.000"]')
    assert "양화 강변길" in page.inner_text("#han-name")
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="28"][data-metres="2120.568"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-metres="0.000"][data-length="1893.507"]')
    tap("route")
    tap("place-store")
    tap("visit")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="48.986"]')
    tap("route")
    tap("go-pier")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="6"][data-metres="471.348"]')
    tap("record")
    tap("apply")
    page.wait_for_selector('#hm-root[data-minute="6"]')


def test_han_nodeul_round_trip_and_two_bridge_sidewalks_on_phone(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/nodeul/practice/noon", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-place=practice] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    tap("route")
    assert "노들나루 왕복" in page.inner_text("#han-card")
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    tap("shore")
    page.wait_for_selector('#hm-han[data-length="2223.844"]')
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="29"][data-metres="2223.844"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="0.000"]')
    tap("route")
    tap("place-station")
    tap("visit")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="11"][data-metres="860.804"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="0.000"]')
    tap("route")
    search = page.locator("#han-find")
    search.fill("03341")
    search.press("Enter")
    page.wait_for_selector('#hm-han[data-place="northbus"][data-mode="map"]')
    assert page.locator("#han-service").is_hidden()
    tap("visit")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="5"][data-metres="381.102"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="0.000"]')
    page.set_viewport_size({"width": 360, "height": 748})
    tap("route")
    search.fill("03339 → 어반플랜트 → 실내정원 → 창가")
    tap("use-plan")
    page.wait_for_selector('#hm-han[data-checkpoints="5"][data-length="848.693"]')
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    tap("checkpoint-1")
    page.wait_for_selector('#hm-han[data-place="plantbus"][data-metres="819.438"]')
    assert page.locator("#han-service").is_hidden()
    tap("route")
    tap("checkpoint-4")
    page.wait_for_selector('#hm-han[data-place="gardenview"][data-metres="848.693"][data-minute="11"]')
    tap("share")
    assert page.input_value("#han-url").endswith("#world/nodeul/gardenview/noon")
    tap("dismiss")
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="0.000"]')
    tap("route")
    tap("go-jeong")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="13"][data-metres="984.211"]')
    tap("record")
    tap("apply")
    page.wait_for_selector('#hm-root[data-minute="13"]')


def test_han_wetland_walk_from_home_uses_the_deck_and_keeps_its_stops_off_the_link(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 337, "height": 718})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-input")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    page.fill("#hm-input", "선유도공원에서 수련을 거쳐 정화원 데크와 갈대 수로를 지나 자작나무길까지 산책")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-han[data-checkpoints="5"][data-length="979.873"][data-minute="0"]')
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    stops = page.inner_text("#han-stops")
    assert all(label in stops for label in ("수련 옆", "정화원 데크", "갈대 수로", "자작나무길"))
    tap("checkpoint-1")
    page.wait_for_selector('#hm-han[data-place=lily][data-metres="612.013"]')
    tap("route")
    tap("checkpoint-3")
    page.wait_for_selector('#hm-han[data-place=reed][data-metres="952.945"][data-minute="12"]')
    tap("share")
    assert page.input_value("#han-url").endswith("#world/seonyudo/reed")
    tap("dismiss")
    tap("route")
    tap("checkpoint-4")
    page.wait_for_selector('#hm-han[data-place=birch][data-metres="979.873"][data-minute="13"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="0"][data-metres="0.000"]')


def test_han_itinerary_previews_stops_and_only_saves_when_applied(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 1110, "height": 794})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-input")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    def enter(command):
        page.fill("#hm-input", command)
        page.press("#hm-input", "Enter")
        page.wait_for_selector('#hm-han[data-drawer=route][data-checkpoints="3"] [data-han=orbit]:disabled')
        assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")

    enter("노들섬에서 노들스탠드를 거쳐 한강대교까지 걸어가")
    stops = page.inner_text("#han-stops")
    assert all(label in stops for label in ("잔디마당", "노들스탠드", "한강대교", "bpm", "mg/dL"))
    assert page.locator(".han-waypoint:visible").count() == 3
    tap("arrive-1")
    page.wait_for_selector('#hm-han[data-place=terrace][data-metres="94.938"][data-minute="1"]')
    tap("share")
    assert page.input_value("#han-url").endswith("#world/nodeul/terrace")
    tap("dismiss")
    tap("route")
    tap("checkpoint-2")
    page.wait_for_selector('#hm-han[data-minute="7"][data-metres="568.676"]')
    tap("home")
    page.wait_for_selector('#hm-root[data-minute="0"]')

    page.set_viewport_size({"width": 360, "height": 740})
    enter("선유도공원에서 매점 앞을 지나 양화선착장까지 산책")
    tap("show-route")
    page.wait_for_selector("#han-pop", state="hidden")
    page.wait_for_selector("[data-han=arrive-1]")
    tap("route")
    page.fill("#han-find", "선유도공원 티하우스에서 서편 카페까지 왕복")
    assert "3.67 km" in page.inner_text("#han-proposal")
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    page.wait_for_selector('#hm-han[data-length="471.348"]')
    tap("use-plan")
    page.wait_for_selector('#hm-han[data-length="3667.968"]')
    tap("undo")
    page.wait_for_selector('#hm-han[data-length="471.348"]')
    tap("route")
    tap("checkpoint-2")
    page.wait_for_selector('#hm-han[data-minute="6"][data-place=pier]')
    tap("record")
    tap("apply")
    page.wait_for_selector('#hm-root[data-minute="6"]')


def test_han_place_finder_keeps_indoor_views_separate_from_the_walk(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/seonyudo/tea/morning", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-place=tea] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    tap("route")
    search = page.locator("#han-find")
    rows = page.locator("#han-results > div:visible")
    total = rows.count()
    search.fill("no match <script>")
    assert rows.count() == 0
    search.press("Enter")
    assert page.inner_text("#han-count") == "결과 없음"
    search.press("Escape")
    assert rows.count() == total
    search.fill("cafe")
    assert 1 < rows.count() < total
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    search.fill("창가")
    assert rows.count() == 1
    search.press("Enter")
    page.wait_for_selector('#hm-han[data-place="window"][data-metres="0.000"]')
    tap("share")
    assert page.input_value("#han-url").endswith("#world/seonyudo/window/morning")
    tap("dismiss")
    tap("route")
    assert search.input_value() == ""
    search.fill("서편 coffee")
    search.press("Enter")
    page.wait_for_selector('#hm-han[data-place="coffee"][data-minute="0"]')
    tap("visit")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="15"][data-metres="1195.740"]')
    tap("body")
    readings = page.inner_text("#han-card")
    tap("dismiss")
    tap("route")
    search.fill("동편 카페")
    tap("go-tea")
    # The already walked 1,195.740 m remain in the route.
    page.wait_for_selector('#hm-han[data-length="3029.724"][data-metres="1195.740"]')
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="40"]')
    tap("route")
    tap("undo")
    page.wait_for_selector('#hm-han[data-minute="15"][data-metres="1195.740"]')
    tap("body")
    assert page.inner_text("#han-card") == readings


def test_han_park_settings_keep_the_walk_and_body_clock_separate(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.goto(base + "?p=private#world/nodeul/terrace/night/festival", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-setting=festival][data-place=terrace] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    def check_link(tail):
        tap("share")
        assert page.input_value("#han-url") == base + "#world/" + tail
        tap("dismiss")

    for width, height in [(320, 568), (568, 320), (740, 365), (390, 844)]:
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("""() => {
            const box = key => document.querySelector('#han-' + key).getBoundingClientRect()
            const a = box('title-actions'), nav = box('nav'), tools = box('tools')
            const below = box('cruise').top
            return a.left >= 0 && a.right <= innerWidth && a.bottom <= below &&
              tools.right <= innerWidth && tools.bottom <= nav.top &&
              nav.bottom <= below && (a.right < nav.left || a.bottom < nav.top)
        }"""), (width, height)
    check_link("nodeul/terrace/night/festival")
    tap("event")
    page.wait_for_selector('#hm-han[data-setting=park][data-light="1220"]')
    tap("light")
    assert page.is_disabled("#hm-han [data-han=ambient]")
    tap("scene-quiet")
    check_link("nodeul/terrace/night/quiet")
    tap("light")
    tap("clock-0")
    check_link("nodeul/terrace/quiet")
    tap("event")
    tap("visit")
    tap("end")
    page.wait_for_selector('#hm-han[data-metres="94.938"][data-minute="1"]')
    page.evaluate("location.hash='#world/seonyudo/stage/night/festival'")
    page.wait_for_selector('#hm-han[data-place=stage][data-setting=festival][data-minute="0"]')
    tap("light")
    tap("scene-park")
    tap("event")
    check_link("seonyudo/stage/night/festival")
    page.evaluate("location.hash='#world/nodeul/terrace/sunset/quiet'")
    page.wait_for_selector('#hm-han[data-metres="94.938"][data-minute="1"][data-setting=quiet]')
    tap("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_han_arch_views_switch_within_each_bridge_and_keep_distances(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "?private=walk#world/nodeul/arch/noon", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-mode=map] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    def check(park, place, light):
        page.wait_for_selector(
            f'#hm-han[data-park="{park}"][data-vista="{place}"][data-mode=map]'
            '[data-ambient=false][data-metres="0.000"][data-minute="0"]'
        )
        assert not page.is_visible("#hm-han [data-han=animate]")
        assert not page.is_visible("#han-channel")
        assert not page.get_attribute("#hm-han", "data-tracking")
        tap("share")
        assert page.input_value("#han-url") == base + f"#world/{park}/{place}/{light}"
        tap("dismiss")

    check("nodeul", "arch", "noon")
    for view in ("stone", "pier", "arch"):
        tap("next-view")
        check("nodeul", view, "noon")
    page.evaluate("location.hash='#world/seonyudo/arch/sunset'")
    check("seonyudo", "arch", "sunset")
    tap("prev-view")
    check("seonyudo", "lane", "sunset")
    tap("vistas")
    tap("look-girder")
    check("seonyudo", "girder", "sunset")
    tap("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_han_cruise_map_scrubs_both_channels_without_recording_a_walk(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "?private=walk#world/nodeul/cruise/noon", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-mode=map] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    def check(park, place, sky, metres):
        page.wait_for_selector(
            f'#hm-han[data-park="{park}"][data-vista="{place}"][data-tracking=boat]'
            '[data-ambient=false][data-metres="0.000"][data-minute="0"] #han-sail'
        )
        assert not page.is_visible("#hm-han [data-han=pace]")
        assert not page.is_visible("#hm-han [data-han=animate]")
        assert page.eval_on_selector(
            "#han-channel", "e => e.getBoundingClientRect().right <= innerWidth"
        )
        assert page.input_value("#han-sail") == str(metres)
        tap("share")
        assert page.input_value("#han-url") == base + f"#world/{park}/{place}/{sky}"
        tap("dismiss")

    check("nodeul", "cruise", "noon", 0)
    assert page.get_attribute("#han-sail", "max") == "2415"
    page.press("#han-sail", "End")
    page.wait_for_function("() => +document.querySelector('#hm-han').dataset.visitorTime > 490")
    tap("next-view")
    check("nodeul", "bow", "noon", 2415)
    tap("next-view")
    check("nodeul", "wake", "noon", 2415)
    tap("next-view")
    check("nodeul", "cruise", "noon", 2415)
    page.evaluate("location.hash='#world/seonyudo/bow/sunset'")
    check("seonyudo", "bow", "sunset", 0)
    assert page.get_attribute("#han-sail", "max") == "3239"
    page.press("#han-sail", "ArrowRight")
    page.wait_for_function("() => +document.querySelector('#hm-han').dataset.visitorTime > 0")
    tap("prev-view")
    check("seonyudo", "cruise", "sunset", 1)
    tap("vistas")
    tap("look-wake")
    check("seonyudo", "wake", "sunset", 1)
    tap("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_han_companion_links_keep_a_walk_private_and_the_flat_map_usable(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "?private=walk#world/nodeul/stroll/noon", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-han[data-vista=stroll][data-mode=map] [data-han=orbit]:disabled")
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hm-han [data-han="{key}"]:visible').click()

    def check(place, site="nodeul", sky="noon", metres="0.000"):
        page.wait_for_selector(
            f'#hm-han[data-vista="{place}"][data-tracking=visitor][data-metres="{metres}"][data-ambient=false]'
        )
        assert not page.is_visible("#hm-han [data-han=animate]")
        tap("share")
        assert page.input_value("#han-url") == base + f"#world/{site}/{place}/{sky}"
        tap("dismiss")

    check("stroll")
    tap("prev-view")
    check("stroll-east")
    tap("next-view")
    check("stroll")
    tap("reset")
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="24"]')
    tap("vistas")
    assert page.locator("#han-card [data-han^=look-stroll]").count() == 6
    assert page.eval_on_selector("#han-card", "e => e.scrollWidth <= e.clientWidth")
    tap("look-stroll-west")
    check("stroll-west", metres="1804.400")
    tap("next-view")
    check("stroll-north", metres="1804.400")
    tap("next-view")
    check("stroll-rise", metres="1804.400")
    tap("next-view")
    check("stroll-down", metres="1804.400")
    page.evaluate("location.hash='#world/seonyudo/stroll-garden/morning'")
    check("stroll-garden", "seonyudo", "morning")
    for place in ("stroll-rise", "stroll-down"):
        tap("next-view")
        check(place, "seonyudo", "morning")
    tap("prev-view")
    tap("prev-view")
    tap("light")
    assert page.is_disabled("#hm-han [data-han=stroll]")
    tap("dismiss")
    tap("prev-view")
    check("stroll-deck", "seonyudo", "morning")
    tap("nodeul")
    page.wait_for_selector('#hm-han[data-minute="24"][data-metres="1804.400"]')
    tap("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_han_place_links_keep_the_private_walk_in_the_current_session(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.goto(base + "?source=private#world/seonyudo/worldcup/night", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-han[data-vista=worldcup][data-light="1220"] [data-han=orbit]:disabled')
    page.context.set_offline(True)

    def tap(action):
        page.locator(f'#hm-han [data-han="{action}"]:visible').click()

    def jump(path):
        page.evaluate("path => location.hash = path", "#world/" + path)

    def url():
        tap("share")
        value = page.input_value("#han-url")
        page.keyboard.press("Escape")
        return value

    assert url() == base + "#world/seonyudo/worldcup/night"
    tap("prev-view")
    assert page.url.endswith("#world/seonyudo/seongsan/night")
    jump("seonyudo/bamboo/noon")
    page.wait_for_selector('#hm-han[data-place=bamboo][data-light="780"]')
    assert url() == base + "#world/seonyudo/bamboo/noon"
    tap("route")
    tap("go-brick")
    tap("end")
    page.wait_for_selector('#hm-han[data-metres="581.606"][data-minute="7"]')
    tap("route")
    tap("undo")
    tap("route")
    tap("go-ivy")
    tap("end")
    page.wait_for_selector('#hm-han[data-metres="883.922"][data-minute="11"]')
    jump("nodeul/court/morning")
    page.wait_for_selector('#hm-han[data-place=court][data-light="480"][data-minute="0"]')
    assert url() == base + "#world/nodeul/court/morning"
    jump("nodeul/roof/morning")
    page.wait_for_selector('#hm-han[data-place=roof][data-light="480"]')
    tap("route")
    assert "서식지" in page.inner_text("#han-card")
    tap("go-roof")
    page.wait_for_selector('#hm-han[data-length="348.154"]')
    tap("end")
    tap("route")
    tap("go-wood")
    page.wait_for_selector('#hm-han[data-length="545.512"]')
    tap("end")
    page.wait_for_selector('#hm-han[data-minute="7"]')
    jump("nodeul/view-ichon")
    page.wait_for_selector("#hm-han[data-vista=ichon]")
    jump("nodeul/ichon")
    page.wait_for_selector("#hm-han[data-place=ichon]:not([data-vista])")
    jump("seonyudo/ivy/sunset")
    page.wait_for_selector('#hm-han[data-place=ivy][data-minute="11"][data-metres="883.922"]')
    assert url() == base + "#world/seonyudo/ivy/sunset"
    tap("light")
    tap("clock-0")
    assert url() == base + "#world/seonyudo/ivy"
    jump("seonyudo/missing-stop")
    page.wait_for_function("location.hash === '#world/seonyudo'")
    assert page.locator("#hm-han[data-place]").count() == 0
    tap("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.url.endswith("#world/home")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_han_river_walks_share_the_apartment_clock_and_work_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.goto(base + "#world/nodeul", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-han[data-park="nodeul"] [data-han="orbit"]:disabled')
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-han [data-han="{k}"]:visible').click()

    def state():
        return page.locator("#hm-han").evaluate("e=>({...e.dataset})")

    def download(k):
        with page.expect_download() as saved:
            press(k)
        return list(csv.DictReader(io.StringIO(saved.value.path().read_text(encoding="utf-8-sig"))))

    assert state()["mode"] == "map" and state()["length"] == "1804.400"
    assert "© OpenStreetMap contributors" in page.inner_text("#han-foot")
    press("credits")
    assert "Copernicus" in page.inner_text("#han-card")
    assert "Overture Maps Foundation" in page.inner_text("#han-card")
    assert "ESA WorldCover project 2021" in page.inner_text("#han-card")
    assert "www.openstreetmap.org/copyright" in page.inner_text("#han-card")
    with page.expect_download() as saved:
        press("database")
    database = json.loads(saved.value.path().read_text())
    assert "ODbL 1.0" in database["licence"] and database["nodeul"]["island"] == 270343281
    assert database["blocks"]["format"] == "rect8"
    records = base64.b64decode(database["blocks"]["records"], validate=True)
    assert hashlib.sha256(records).hexdigest() == (
        "0e10ff832d154fa6ef38397d5a30e5781ae347b0d02e3cb0bde14392e74a5f8c"
    )
    assert "stream" not in database["blocks"]
    assert "8174931" in database["blocks"]["credit"]
    assert database["spans"]["bridges"]["worldcup"]["id"] == 19843816
    assert database["spans"]["bridges"]["seongsan"]["id"] == 972539091
    page.keyboard.press("Escape")
    press("route")
    press("go-court")
    page.wait_for_selector('#hm-han[data-length="193.703"]')
    press("end")
    page.wait_for_selector('#hm-han[data-minute="2"]')
    press("route")
    press("loop")
    page.wait_for_selector('#hm-han[data-metres="0.000"]')
    assert state()["minute"] == "0" and state()["length"] == "1804.400"
    press("route")
    press("go-stage")
    page.wait_for_selector('#hm-han[data-length="138.136"]')
    press("end")
    page.wait_for_selector('#hm-han[data-minute="1"]')
    press("seonyudo")
    assert page.url.endswith("#world/seonyudo")
    assert state()["length"] == "1893.507"
    press("nodeul")
    assert state()["metres"] == "138.136"
    press("vistas")
    press("look-yeouido")
    page.wait_for_selector("#hm-han[data-vista=yeouido]")
    press("next-view")
    page.wait_for_selector("#hm-han[data-vista=rail]")
    press("prev-view")
    page.wait_for_selector("#hm-han[data-vista=yeouido]")
    assert state()["metres"] == "138.136" and state()["minute"] == "1"
    press("reset")
    page.wait_for_selector("#hm-han:not([data-vista])")
    press("seonyudo")
    press("vistas")
    press("look-seongsan")
    page.wait_for_selector("#hm-han[data-vista=seongsan]")
    press("next-view")
    page.wait_for_selector("#hm-han[data-vista=worldcup]")
    assert state()["metres"] == "0.000" and state()["minute"] == "0"
    press("reset")
    press("route")
    press("go-ivy")
    press("end")
    page.wait_for_selector('#hm-han[data-metres="883.922"][data-minute="11"]')
    press("route")
    press("loop")
    assert state()["metres"] == "0.000" and state()["length"] == "1893.507"
    press("route")
    press("go-pond")
    press("route")
    page.check("#han-append")
    press("go-pavilion")
    press("route")
    press("undo")
    press("route")
    route = download("csv")
    assert route[0]["sim_distance_m"] == "0.000" and route[-1]["sim_distance_m"] == "594.174"
    assert all(37.53 < float(q["latitude_deg"]) < 37.56 for q in route)
    assert all(126.88 < float(q["longitude_deg"]) < 126.91 for q in route)
    press("end")
    page.wait_for_selector('#hm-han[data-minute="7"]')
    press("body")
    walk = download("vital-csv")
    assert len(walk) == 9
    assert walk[-1]["model_minute"] == "7"
    assert float(walk[-1]["walk_hr"]) > float(walk[-1]["indoor_rest_hr"])
    assert float(walk[-1]["walk_inspiredPM"]) > float(walk[-1]["indoor_rest_inspiredPM"])
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    press("dismiss")
    press("record")
    press("apply")
    page.wait_for_selector('#hm-root[data-minute="7"][data-actions="7"]')
    assert page.url.endswith("#world/home")
    assert page.locator("#hm-han").count() == 0
    page.locator('#hm-root [data-hm="undo"]:visible').first.click()
    page.wait_for_selector('#hm-root[data-minute="0"]')
    page.fill("#hm-input", "선유도공원에서 20분 걷기")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-han[data-park="seonyudo"][data-length="1500.000"]')
    press("end")
    page.wait_for_selector('#hm-han[data-minute="20"]')
    press("home")
    page.wait_for_selector("#hm-han", state="detached")
    assert page.get_attribute("#hm-root", "data-minute") == "0"


def test_overnight_alarm_replays_both_choices_but_only_runs_the_selected_path(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(base + "#world/overnight", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    view = page.locator("#hm-overnight")

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def download(key):
        with page.expect_download() as exported:
            press(key)
        return list(csv.DictReader(io.StringIO(exported.value.path().read_text())))

    assert page.input_value("#hm-on-from") == "22:30"
    assert page.input_value("#hm-on-until") == page.input_value("#hm-on-wake") == "07:00"
    assert root.get_attribute("data-minute") == "0"
    assert view.get_attribute("data-at") == "90"
    press("on-jump-91")
    assert view.get_attribute("data-action") == "void"
    assert "1.969 mg/dL" in page.inner_text("#hm-on-sample")
    press("on-pick-1")
    assert view.get_attribute("data-at") == "91"
    assert view.get_attribute("data-action") == "asleep"
    assert not page.is_visible("#hm-on-sample")
    press("on-jump-313")
    assert page.inner_text("#hm-on-now") == "03:43"
    press("on-pick-0")
    page.fill("#hm-on-level", "90")
    assert not page.is_visible("#hm-on-results")
    assert page.is_visible("#hm-on-problem")
    page.fill("#hm-on-level", "350")
    page.locator(".on-notes summary").click()
    page.check("#hm-on-pulse")
    assert "53.8" in page.inner_text("#hm-on-values")
    planned = download("on-csv")
    assert len(planned) == 1022
    assert planned[91]["threshold_event"] == "wake"
    assert planned[91]["bladder_after_ml"] == "0"
    assert planned[511 + 91]["action"] == "asleep"
    press("task-tour")
    page.wait_for_selector("#hm-journey")
    press("journey-stop-2")
    page.wait_for_selector('#hm-journey[data-at="91"]')
    assert "351 mL" in page.inner_text("#hm-journey-readout")
    press("journey-back")
    assert root.get_attribute("data-actions") == "0"
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    page.click("#hm-on-start")
    page.wait_for_selector(".on-record", timeout=90000)
    assert root.get_attribute("data-minute") == "510"
    actual = download("live-save")
    assert actual == [dict(row, path="actual") for row in planned[:511]]
    press("live-journal")
    press("live-log")
    press("uro-91")
    page.wait_for_selector("#hm-uro")
    press("back")
    press("undo")
    press("journal")
    assert not page.is_visible("[data-hm=live-log]")
    press("back")
    page.fill("#hm-input", "물 한 잔 마시고 1시간 자되 방광이 300mL 차면 화장실 다녀와")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-overnight")
    assert page.input_value("#hm-on-dose") == "250"
    assert page.locator("#hm-on-from").get_attribute("readonly") is not None
    assert page.input_value("#hm-on-level") == "300"
    assert page.input_value("#hm-on-until") == "04:29"
    press("back")
    assert root.get_attribute("data-minute") == "299"
    assert not errors and not requests


@pytest.mark.parametrize("route", ["face", "pupil"])
def test_portrait_link_keeps_the_same_visit_without_webgl(staged_page, route):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/" + route, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat][data-eye=true] #hm-eye")
    page.context.set_offline(True)
    page.on("request", requests.append)
    assert page.is_hidden("#hm-eye-zoom")
    page.click("#hm-eye-B")
    page.fill("#hm-eye-lux", "80")
    assert page.inner_text("#hm-eye-B-mm") == "2.85"
    page.click('[data-hm="eye-close"]')
    page.wait_for_selector("#hm-root[data-eye=false]")
    assert page.url.endswith("#world/home")
    assert page.get_attribute("#hm-root", "data-actions") == "0"
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    assert not requests and not errors


def test_window_breeze_replays_strips_and_only_hands_settings_back_for_review(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/breeze", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    panel = page.locator("#hm-journey.hm-breeze")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-journey.hm-breeze")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")

    def state():
        return root.evaluate(
            "e=>[e.dataset.minute,e.dataset.actions,e.dataset.opening,e.dataset.ach,e.dataset.ppm].map(Number)"
        )

    def tap(key):
        panel.locator(f"[data-breeze={key}]").click()

    start = state()
    assert start == [0, 0, 0, 0.5, 460]
    assert panel.get_attribute("data-playing") == "false"
    assert page.inner_text("#hm-br-ls") == "139 L/s"
    assert page.inner_text("#hm-br-gas") == "447 ppm"
    assert panel.evaluate("e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight")
    assert page.locator("#hm-br-gap").bounding_box()["width"] > 104
    assert panel.get_attribute("data-curtains") == "74"
    page.locator("#hm-br-drape").press("End")
    assert panel.get_attribute("data-curtains") == "100"
    assert page.inner_text("#hm-br-gas") == "447 ppm"
    tap("play")
    page.wait_for_function("Number(document.querySelector('#hm-br-phase').value)>0")
    page.locator("#hm-br-phase").press("End")
    assert panel.get_attribute("data-playing") == "false"
    assert page.inner_text("#hm-br-phase-label") == "12.0 s"
    page.locator("#hm-br-gap").press("Home")
    assert float(panel.get_attribute("data-ach")) == 0.5
    assert page.inner_text("#hm-br-gas") == "482 ppm"
    assert page.inner_text("#hm-br-ls") == "0.0 L/s"
    page.locator("#hm-br-rate").press("ArrowRight")
    page.locator("#hm-br-gap").press("End")
    assert float(panel.get_attribute("data-ach")) == 3.5
    tap("review")
    assert panel.count() == 0
    assert page.input_value("#hm-drape") == "100"
    assert root.get_attribute("data-curtains") == "0"
    assert page.input_value("#hm-max-ach") == "3.5"
    assert page.input_value("#hm-opening") == "100"
    assert state() == start
    page.click("[data-hm=breeze-open]")
    page.locator("#hm-br-gap").press("Home")
    page.locator("#hm-br-drape").press("Home")
    tap("back")
    assert page.input_value("#hm-drape") == "100"
    assert page.input_value("#hm-opening") == "100"
    page.click("#hm-settings button[type=submit]")
    assert root.get_attribute("data-curtains") == "100"
    assert state() == [0, 0, 100, 3.5, 460]
    page.click('#hm-root [data-hm="undo"]')
    assert root.get_attribute("data-curtains") == "0"
    assert state() == start
    assert page.url.endswith("#world/home")
    for text in ["창가 바람 보여 줘", "show me the window breeze"]:
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-journey.hm-breeze")
        page.keyboard.press("Escape")
        page.wait_for_selector("#hm-sheet", state="hidden")
        assert state() == start
    assert not requests and not errors


def test_home_composer_keeps_the_clock_and_the_reference_during_preview(staged_page):
    page, base, _, _ = staged_page
    errors, requests = [], []
    page.set_viewport_size({"width": 320, "height": 568})
    page.on("pageerror", errors.append)
    page.goto(base + "#world/compose", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    pane = page.locator("#hm-root[data-mode=flat] #hm-compose")
    pane.wait_for()
    page.context.set_offline(True)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def button(key):
        return pane.locator(f'[data-co="{key}"]')

    def value(key):
        return float(pane.get_attribute("data-" + key))

    def ready():
        page.wait_for_selector('#hm-compose[data-state="ready"]')
        assert pane.evaluate("e=>e.scrollWidth<=e.clientWidth")

    page.fill("#hc-words", "물 1리터 마시고 1시간 15분간 소파에 앉아 있다가 소변 보기")
    ready()
    assert value("duration") == 77
    assert page.locator("#hc-slots input").count() == 2
    assert page.input_value("#hc-slot-1") == "75"
    page.locator("#hc-slot-0").press("ArrowLeft")
    ready()
    page.locator("#hc-slot-1").press("ArrowLeft")
    ready()
    assert page.input_value("#hc-words") == "물 990mL 마시고 74분간 소파에 앉아 있다가 소변 보기"
    assert value("duration") == 76
    page.fill("#hc-words", "초코파이 한 상자 먹고 한 시간 뒤 소변")
    ready()
    assert value("duration") == 81
    assert value("void") == pytest.approx(0.00597533)
    button("pin").click()
    page.locator("#hc-slot-0").press("Home")
    ready()
    assert page.input_value("#hc-words") == "초코파이 1개 먹고 한 시간 뒤 소변"
    assert value("duration") == 66 and value("horizon") == 81
    assert value("value") == pytest.approx(99.86502)
    assert value("reference") == pytest.approx(137.58761)
    assert page.locator("#hc-warning").is_visible()
    with page.expect_download() as item:
        button("csv").click()
    rows = list(csv.DictReader(io.StringIO(item.value.path().read_text(encoding="utf-8-sig"))))
    assert len(rows) == 164
    assert sum(int(q["added_rest"]) for q in rows) == 15
    assert [q["elapsed_min"] for q in rows if q["void_mL"]] == ["80", "65"]
    assert float(rows[-1]["glucose_mg_dL"]) == value("value")
    button("key-bladder").click()
    page.locator("#hc-seek").press("ArrowLeft")
    assert value("elapsed") == 80
    assert rows[80]["bladder_glucose_after_pct_w_v"] == ""
    assert rows[79]["urine_glucose_mg"] == ""
    assert rows[80]["bladder_glucose_before_mg"] == rows[80]["urine_glucose_mg"]
    button("key-urinePct").click()
    assert value("reference") == float(rows[80]["urine_glucose_pct_w_v"])
    assert value("value") == float(rows[-2]["bladder_glucose_before_pct_w_v"])
    assert page.locator("#hc-lines circle").count() == 2
    assert "164 mL" in page.inner_text("#hc-mix")
    button("key-urineMass").click()
    assert value("reference") == pytest.approx(9.79954)
    button("key-bladder").click()
    page.select_option("#hc-layer", "sample")
    button("preview").click()
    page.wait_for_selector("#hm-journey-trace")
    page.locator('[data-hm="journey-back"]').click()
    ready()
    assert value("elapsed") == 80
    assert value("reference") == float(rows[80]["bladder_mL"])
    assert page.locator('#hm-root[data-actions="0"][data-minute="0"]').count() == 1
    button("clear").click()
    assert page.locator("#hc-result").is_hidden()
    assert button("preview").is_hidden()
    button("undo").click()
    ready()
    button("release").click()
    assert value("horizon") == 66
    assert button("csv").is_hidden()
    button("review").click()
    page.wait_for_selector('[data-hm="run"]')
    assert page.evaluate("location.hash") == "#world/home"
    assert not errors and not requests


def test_home_sweep_edits_real_quantities_and_does_not_extend_finished_cells(staged_page):
    page, base, _, _ = staged_page
    errors, requests = [], []
    page.set_viewport_size({"width": 320, "height": 568})
    page.on("pageerror", errors.append)
    page.goto(base + "#world/compose", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-compose")
    page.context.set_offline(True)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
    original = "물 250mL 마시고 1시간 뒤 소변"
    page.fill("#hc-words", original)
    page.wait_for_selector('#hm-compose[data-state="ready"]')
    page.click('[data-co="sweep"]')
    study = page.locator("#hxs-study")

    def ready():
        page.wait_for_selector('#hxs-study[data-state="ready"]')
        assert study.evaluate("e=>e.clientWidth>=e.scrollWidth")

    ready()
    assert study.locator("#hxs-table button").count() == 25
    page.click('#hxs-table [data-cell="13"]')
    assert float(study.get_attribute("data-value")) == pytest.approx(0.0020637)
    assert "500" in page.inner_text("#hxs-plan")
    with page.expect_download() as item:
        page.click('[data-xs="csv"]')
    text = item.value.path().read_text(encoding="utf-8-sig")
    assert "소변" not in text
    rows = list(csv.DictReader(io.StringIO(text)))
    assert len(rows) == 25
    assert rows[11]["original"] == rows[13]["selected"] == "1"
    assert float(rows[13]["value"]) == pytest.approx(2.06369974)
    assert float(rows[13]["void_glucose_pct_w_v"]) == pytest.approx(0.00206369974)
    assert rows[11]["void_glucose_mg"] == rows[13]["void_glucose_mg"]
    assert float(rows[11]["void_mL"]) < float(rows[13]["void_mL"])
    page.click('[data-xs="compare"]')
    page.wait_for_selector('#hm-journey.hp[data-rendered="60"]')
    page.click('[data-hp="back"]')
    ready()
    assert study.get_attribute("data-pick") == "13"
    assert page.input_value("#hc-words") == original
    page.select_option("#hxs-mode", "clock")
    page.locator("#hxs-seek").evaluate(
        "e=>{e.value=75;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert page.locator('#hxs-table [data-missing="true"]').count() == 15
    assert study.get_attribute("data-value") == ""
    assert page.locator('[data-xs="compare"]').is_disabled()
    page.locator('#hxs-table [data-cell="13"]').press("ArrowDown")
    assert study.get_attribute("data-pick") == "18"
    assert page.locator('[data-xs="compare"]').is_enabled()
    page.click('[data-xs="apply"]')
    page.wait_for_selector('#hm-compose[data-state="ready"]')
    assert page.input_value("#hc-words") == "물 500mL 마시고 75분 뒤 소변"
    page.click('[data-co="undo"]')
    page.wait_for_selector('#hm-compose[data-state="ready"]')
    assert page.input_value("#hc-words") == original
    page.click('[data-co="sweep"]')
    page.click('[data-xs="back"]')
    assert study.count() == 0
    assert page.locator('#hm-root[data-actions="0"][data-minute="0"]').count() == 1
    assert not errors and not requests


@pytest.mark.parametrize("webgl", [False, True], ids=["map", "posed"])
def test_home_pair_scrubs_two_plans_with_one_clock_and_keeps_the_day(staged_page, webgl):
    fallback, base, _, _ = staged_page
    page = fallback
    if webgl:
        page = fallback.context.browser.new_page(
            reduced_motion="reduce", viewport={"width": 880, "height": 630}
        )
        if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
            page.close()
            pytest.skip("WebGL 2 is unavailable")
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort())
    else:
        page.set_viewport_size({"width": 320, "height": 568})
    page.set_default_timeout(65000)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/compose", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-lit=true]" if webgl else "#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)
    page.fill("#hc-words", "초코파이 한 상자 먹고 한 시간 뒤 소변")
    page.wait_for_selector('#hm-compose[data-duration="81"]')
    page.click('[data-co="pin"]')
    page.locator("#hc-slot-0").press("Home")
    page.wait_for_selector('#hm-compose[data-duration="66"]')
    page.click('[data-co="pair"]')
    pane = page.locator("#hm-journey.hp")

    def rendered(m, layer):
        page.wait_for_selector(f'#hm-journey.hp[data-rendered="{m}"][data-layer="{layer}"]')
        assert pane.evaluate("e=>e.clientWidth>=e.scrollWidth && e.clientHeight>=e.scrollHeight")
        for letter in ["A", "B"]:
            assert page.get_attribute("#hp-" + letter, "data-at") == str(m)

    initial = "actor" if webgl else "map"
    rendered(12, initial)
    assert page.get_attribute("#hp-A", "data-action") == "table"
    assert page.get_attribute("#hp-B", "data-action") == "sofa"
    assert float(pane.get_attribute("data-delta")) == pytest.approx(-7.2106194)
    if webgl:
        page.click('[data-hp="mode-3"]')
        rendered(12, "3")
        for key, stomach in [("A", 170.955757), ("B", 22.419541)]:
            panel = page.locator("#hp-" + key)
            assert float(panel.get_attribute("data-scale")) == 300
            assert float(panel.get_attribute("data-stomach")) == pytest.approx(stomach)
        assert page.evaluate("document.querySelector('#hm-surface').getContext('webgl2').getError()") == 0
    # Both canvases contain distinct room views. Detect a cleared WebGL
    # buffer or a second candidate overwriting the first one.
    assert pane.evaluate("""panel=>{
        const [a,b]=Array.from(panel.querySelectorAll('canvas'),c=>{
          const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          return Array.from(new Uint32Array(p.buffer).filter((_,i)=>i%149===0));
        });
        return new Set(a).size>50 && new Set(b).size>50 && a.some((v,i)=>b[i]!==v);
    }""")
    if not webgl:
        page.click('[data-hp="peak"]')
        rendered(45, "map")
        page.select_option("#hp-metric", "bladder")
        page.click('[data-hp="sample"]')
        rendered(65, "map")
        assert page.locator("#hp-B .hp-extra").is_visible()
        page.click('[data-hp="sample"]')
        rendered(80, "map")
        assert page.get_attribute("#hp-B", "data-action") == "padding"
    page.select_option("#hp-metric", "urinePct")
    if webgl:
        page.click('[data-hp="mode-4"]')
    page.click('[data-hp="sample"]')
    rendered(65, "4" if webgl else "map")
    assert page.locator("#hp-curves circle").count() == 2
    assert float(pane.get_attribute("data-delta")) == pytest.approx(-0.00171974337)
    assert "6.33 mg" in page.inner_text("#hp-B .hp-mix")
    assert "0 mL" in page.inner_text("#hp-B .hp-extra")
    if webgl:
        page.click('[data-hp="zoom"]')
        page.wait_for_selector('#hm-journey.hp[data-rendered-zoom="true"]')
        assert page.evaluate("document.querySelector('#hm-surface').getContext('webgl2').getError()") == 0
    else:
        page.click('[data-hp="peak"]')
        rendered(81, "map")
        assert "0.8 mL" in page.inner_text("#hp-A .hp-mix")
        page.select_option("#hp-metric", "urineMass")
        assert float(pane.get_attribute("data-delta")) == pytest.approx(0.53833175)
        page.click('[data-hp="sample"]')
        rendered(65, "map")
    page.click('[data-hp="back"]')
    edit = page.locator("#hm-compose")
    edit.wait_for()
    assert edit.get_attribute("data-elapsed") == "65"
    assert edit.get_attribute("data-reference")
    assert page.locator('#hm-root[data-minute="0"][data-actions="0"]').count() == 1
    assert not errors and not requests
    if webgl:
        page.close()


def test_inspired_air_keeps_the_route_when_the_fixed_sampler_moves(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/air-trace", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-journey-air[data-complete=true]")
    page.context.set_offline(True)
    page.on("request", requests.append)
    pane = page.locator("#hm-journey-air")

    def number(key):
        return float(pane.get_attribute("data-" + key))

    def select(key):
        page.locator(f'[data-hm="journey-air-{key}"]').click()
        page.wait_for_selector(f'#hm-journey-air[data-key="{key}"]')

    assert pane.get_attribute("data-key") == "inspired"
    assert pane.evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert number("at") == 11
    assert number("litres") == pytest.approx(405.247, abs=0.001)
    assert number("plan") == pytest.approx(4.45614, abs=0.00001)
    assert number("alt") == pytest.approx(3.86991, abs=0.00001)
    assert number("fixed") == pytest.approx(9.55334, abs=0.00001)
    page.select_option("#haf-site", "bed")
    page.wait_for_selector("#hm-journey-air[data-site=bed]")
    assert number("plan") == pytest.approx(4.45614, abs=0.00001)
    assert number("fixed") < 4
    with page.expect_download() as item:
        page.locator('[data-hm="journey-air-csv"]').click()
    data = list(csv.DictReader(io.StringIO(item.value.path().read_text())))
    assert len(data) == 62
    assert data[0]["path_pm25_ug_step"] == ""
    for name, attr in [
        ("air_L_cumulative", "litres"),
        ("path_pm25_ug_step", "passed"),
        ("path_pm25_ug", "plan"),
        ("fixed_probe_pm25_ug", "fixed"),
        ("one_room_pm25_ug", "box"),
    ]:
        assert float(data[22][name]) == pytest.approx(number(attr))
    assert float(data[23]["path_pm25_ug"]) == pytest.approx(number("alt"))
    fixed = number("fixed")
    for method, expected in (("cell", 4.456144), ("blend", 4.425342)):
        page.select_option("#haf-method", method)
        page.wait_for_selector(f"#hm-journey-air[data-method={method}]")
        assert number("plan") == pytest.approx(expected, abs=1e-6)
        assert number("fixed") == fixed
    assert page.locator("#haf-live").is_hidden()
    assert pane.evaluate("e=>e.scrollWidth<=e.clientWidth")
    with page.expect_download() as item:
        page.locator('[data-hm="journey-air-csv"]').click()
    posed = list(csv.DictReader(io.StringIO(item.value.path().read_text())))
    assert posed[0]["sampler"] == "blend"
    assert posed[0]["face_x_m"] == ""
    assert float(posed[22]["face_blended_pm25_ug"]) == pytest.approx(number("plan"))
    assert float(posed[22]["face_blended_pm25_ug_step"]) == pytest.approx(number("passed"))
    assert float(posed[60]["face_cell_pm25_ug"]) == pytest.approx(7.842975)
    assert float(posed[60]["face_blended_pm25_ug"]) == pytest.approx(7.767847)
    assert all(all(b[key] == v for key, v in a.items()) for a, b in zip(data, posed, strict=True))
    select("co2")
    assert page.locator("#haf-reference").is_hidden()
    select("inspired")
    assert page.locator("#haf-reference").is_visible()
    page.locator("#haf-time").press("Home")
    page.wait_for_selector('#hm-journey-air[data-at="0"]')
    assert number("plan") == number("fixed") == number("litres") == 0
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-journey-air", state="hidden")
    page.click("[data-hm=journey-back]")
    assert page.locator("#hm-root").get_attribute("data-actions") == "0"
    assert not requests and not errors


def test_room_flow_preview_moves_a_probe_and_never_commits_the_forecast(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/airflow", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-journey-air[data-complete=true]")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    pane = page.locator("#hm-journey-air")

    def act(key):
        page.locator(f'[data-hm="journey-air-{key}"]').click()

    def wait(key, value):
        page.wait_for_selector(f'#hm-journey-air[data-{key}="{value}"]')

    def number(key):
        return float(pane.get_attribute("data-" + key))

    def export():
        with page.expect_download() as item:
            act("csv")
        return list(csv.DictReader(io.StringIO(item.value.path().read_text())))

    wait("at", 10)
    wait("render", "canvas")
    wait("key", "pm")
    assert number("plan") == pytest.approx(25.717, abs=0.005)
    assert number("alt") == pytest.approx(10.038, abs=0.005)
    data = export()
    assert len(data) == 62
    assert data[0]["preceding_activity"] == ""
    assert data[20]["preceding_activity"] == "bike"
    assert data[22]["preceding_activity"] == "sofa"
    assert data[20]["outdoor_pm25_ug_m3"] == "32.64"
    assert float(data[20]["pm25_ug_m3"]) == pytest.approx(number("plan"))
    page.select_option("#haf-site", "bed")
    wait("site", "bed")
    assert number("plan") < 11
    page.select_option("#haf-site", "bike")
    act("co2")
    wait("key", "co2")
    assert number("plan") == pytest.approx(1651.64, abs=0.1)
    page.locator("#haf-time").press("End")
    wait("at", 30)
    assert number("plan") < 600
    prior = number("plan")
    act("set-50")
    wait("opening", 50)
    wait("complete", "true")
    assert number("plan") == prior
    page.locator("#haf-height").press("Home")
    wait("height", 0)
    pane.locator("summary").click()
    page.select_option("#haf-inlet", "high")
    wait("reverse", "true")
    page.select_option("#haf-mix", "0.036")
    wait("diffusion", "0.036")
    wait("complete", "true")
    updated = export()
    assert updated[21]["opening_pct"] == "50"
    assert updated[21]["inlet"] == "upper"
    assert float(updated[21]["sensor_y_m"]) < 0.3
    assert updated[20]["co2_emitted_L"] == data[20]["co2_emitted_L"]
    page.set_viewport_size({"width": 320, "height": 568})
    assert pane.evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert page.locator("#haf-height").bounding_box()["width"] >= 60
    page.click("[data-hm=journey-trace-open]")
    assert pane.is_hidden()
    act("open")
    assert page.is_hidden("#hm-journey-trace")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-journey-air", state="hidden")
    page.click("[data-hm=journey-back]")
    assert page.url.endswith("#world/home")
    assert root.get_attribute("data-actions") == "0"
    assert root.get_attribute("data-minute") == "0"
    assert not requests and not errors


def test_motility_mri_cycle_and_exports_leave_the_intake_and_home_frozen(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/motility", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode=flat] #hg-study[data-index="4"]')
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    study = page.locator("#hg-study")
    food = page.locator("#hm-journey-food")
    before = food.evaluate("e=>[e.dataset.at,e.dataset.stomach,e.dataset.absorbed]")

    def act(key):
        study.locator(f'[data-hm="journey-food-gas-{key}"]').click()

    def wait(key, number):
        page.wait_for_selector(f'#hg-study[data-{key}="{number}"]')

    def number(key):
        return float(study.get_attribute("data-" + key))

    def export():
        with page.expect_download() as item:
            act("save")
        return list(csv.DictReader(io.StringIO(item.value.path().read_text())))

    assert number("phase") == 0.5
    assert number("area") == pytest.approx(3.813736858)
    assert page.locator("#hg-img-1").evaluate(
        """c=>c.getContext("2d").getImageData(0,0,c.width,c.height)
        .data.filter((v,i)=>i%4===3&&v>0).length>2000"""
    )
    assert page.is_hidden('[data-hm="journey-food-gas-cut"]')
    assert "real-time MRI" in page.text_content("#hg-paper")
    assert "10.1016/j.ijpx.2026.100557" in page.text_content("#hg-cite")
    rows = export()
    assert len(rows) == 603
    assert rows[301]["study_meal"] == "solid"
    assert rows[301]["scan_start_min_after_capsule"] == "82"
    assert rows[301]["scan_end_min_after_capsule"] == "85"
    assert rows[301]["timing_source"] == "text"
    assert rows[300]["occlusion_source"] == "text"
    assert rows[301]["occlusion_source"] == "figure"
    assert float(rows[301]["study_mean_occlusion_pct"]) == 42.7
    assert float(rows[301]["area_cm2"]) == pytest.approx(number("area"))
    assert float(rows[301]["reduction_pct"]) == pytest.approx(number("reduction") * 100)
    assert rows[0]["area_cm2"] == rows[-3]["area_cm2"]
    act("s0")
    act("peak")
    wait("mark", 1)
    wait("phase", 0.755)
    assert number("seconds") == pytest.approx(14.852459, abs=1e-5)
    page.select_option("#hg-window", "2")
    wait("index", 2)
    assert export()[0]["timing_source"] == "figure"
    page.select_option("#hg-window", "0")
    act("liquid")
    wait("index", 5)
    act("relax")
    wait("phase", 0)
    act("speed")
    act("play")
    page.wait_for_function("Number(document.querySelector('#hg-study').dataset.phase) > .03")
    act("play")
    wait("playing", "false")
    assert number("speed") == 2
    assert export()[0]["study_meal"] == "liquid"
    page.set_viewport_size({"width": 320, "height": 568})
    assert food.evaluate("e=>e.scrollWidth<=e.clientWidth")
    page.locator("#hg-t").press("End")
    wait("phase", 1)
    assert number("seconds") == pytest.approx(60 / 3.14)
    page.keyboard.press("Escape")
    page.wait_for_selector("#hg-study", state="hidden")
    assert food.evaluate("e=>[e.dataset.at,e.dataset.stomach,e.dataset.absorbed]") == before
    page.click("[data-hm=journey-food-gas-open]")
    act("play")
    page.click("[data-hm=journey-earlier]")
    assert study.is_hidden()
    page.click("[data-hm=journey-back]")
    assert page.url.endswith("#world/home")
    assert root.get_attribute("data-actions") == "0"
    assert root.get_attribute("data-minute") == "0"
    assert not requests and not errors


def test_food_trace_compares_bites_minutes_and_a_whole_sample_offline(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/food-trace", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode=flat] #hm-journey-food[data-at="80"]')
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    pane = page.locator("#hm-journey-food")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def value(name):
        return float(pane.get_attribute("data-" + name))

    def export():
        with page.expect_download() as item:
            press("journey-food-save")
        return list(csv.DictReader(io.StringIO(item.value.path().read_text())))

    def leave():
        press("journey-back")
        press("back")
        assert page.url.endswith("#world/home")
        assert root.get_attribute("data-actions") == "0"
        assert root.get_attribute("data-minute") == "0"

    assert (value("number"), value("total"), value("comparison")) == (1, 36, 36)
    assert value("absorbed") == pytest.approx(3.398133554)
    first = export()
    assert len(first) == 82
    assert first[80]["local_time"] == "09:20"
    assert float(first[80]["systemic_g"]) == pytest.approx(2.71850684)
    assert float(first[80]["declared_sugars_g"]) == pytest.approx(14 / 3)
    assert float(first[80]["available_g"]) == pytest.approx(300 / 36)
    press("journey-food-swap")
    page.wait_for_selector('#hm-journey-food[data-number="36"]')
    assert value("at") == 80 and value("absorbed") == pytest.approx(2.458866394)
    last = export()
    for a, b in zip(first, last, strict=True):
        assert a["comparison_absorbed_g"] == b["absorbed_g"]
        assert a["whole_body_glucose_mg_dL"] == b["whole_body_glucose_mg_dL"]
    page.set_viewport_size({"width": 320, "height": 568})
    press("journey-food-more")
    page.wait_for_selector('[data-hm="journey-food-more"][data-back="true"]')
    assert pane.evaluate("e=>e.scrollTop>0 && e.scrollWidth<=e.clientWidth")
    press("journey-food-peak")
    page.wait_for_selector('#hm-journey-food[data-at="73"]')
    press("journey-food-void")
    page.wait_for_selector("#hm-journey-sample[data-ml]")
    assert pane.is_hidden()
    sample = page.locator("#hm-journey-sample")
    assert float(sample.get_attribute("data-ml")) == pytest.approx(164)
    assert float(sample.get_attribute("data-mg-dl")) == pytest.approx(5.97533156)
    press("journey-food-open")
    assert pane.is_visible() and value("number") == 36
    assert sample.is_hidden()
    page.select_option("#hi-unit", "4")
    page.select_option("#hi-compare", "2")
    page.locator("#hi-t").press("Home")
    page.wait_for_selector('#hm-journey-food[data-at="0"]')
    assert value("comparison") == 2 and value("absorbed") == 0
    press("journey-food-hour")
    page.wait_for_selector('#hm-journey-food[data-at="80"]')
    page.keyboard.press("Escape")
    page.wait_for_selector("[data-hm=journey-food-open][aria-expanded=false]")
    leave()
    page.set_viewport_size({"width": 1240, "height": 830})
    page.fill("#hm-input", "실내 24도, 사과 한 개 먹고 30분 쉬기, 마지막 한입 추적")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-journey-food[data-at]")
    assert value("total") > 1 and value("number") == value("total")
    assert page.is_disabled("[data-hm=journey-food-hour]")
    assert page.is_hidden("[data-hm=journey-food-void]")
    assert export()[0]["portion_unit"] == "minute"
    leave()
    page.fill("#hm-input", "초코파이 두 개 먹고 20분 휴식하고 라면 한 개 먹고 1시간 휴식, 5번째 한입 추적")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-journey-food[data-number="5"]')
    assert value("total") == 6 and value("meal") == 1
    page.select_option("#hi-dish", "1")
    page.wait_for_selector('#hm-journey-food[data-meal="2"]')
    assert value("number") == 1 and value("total") > 1
    assert export()[0]["meal_number"] == "2"
    leave()
    assert not requests and not errors


def test_swallow_replays_one_bite_and_a_water_sip_with_the_household_clock_frozen(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/swallow", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-sw[data-isolate=true]")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    card = page.locator("#hm-sw")
    canvas = page.locator("#hm-sw-projection")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def download():
        with page.expect_download() as export:
            press("sw-csv")
        return list(csv.DictReader(io.StringIO(export.value.path().read_text())))

    def uncommitted():
        assert root.get_attribute("data-actions") == "0"
        assert root.get_attribute("data-minute") == "0"

    uncommitted()
    assert card.get_attribute("data-texture") == "jelly"
    assert float(card.get_attribute("data-amount")) == pytest.approx(13)
    assert page.is_hidden("#hm-motion")
    assert canvas.is_visible()
    assert canvas.evaluate(
        """c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data
        .filter((x,i)=>i%4===3&&x>0).length>20000"""
    )
    angle = canvas.get_attribute("data-angle")
    canvas.press("ArrowRight")
    assert canvas.get_attribute("data-angle") != angle
    press("sw-view")
    assert canvas.get_attribute("data-angle") == angle
    original = download()
    assert len(original) == 1171
    assert float(original[-1]["stomach_amount"]) == pytest.approx(11.7)
    assert float(original[-1]["esophagus_amount"]) == pytest.approx(1.3)
    press("sw-end")
    page.select_option("#hm-sw-select", "35")
    assert "36 / 36" in page.inner_text("#hm-sw-name")
    page.select_option("#hm-sw-select", "1")
    assert page.inner_text("#hm-sw-in") == "11.7 g"
    assert page.inner_text("#hm-sw-left") == "1.3 g"
    press("sw-clock-2")
    assert float(card.get_attribute("data-time")) == pytest.approx(11.7)
    assert float(card.get_attribute("data-entered")) < 0.9
    press("sw-clock-0")
    assert page.input_value("#hm-sw-time") == "8"
    assert len(download()) == 801
    press("sw-clock-1")
    press("sw-jump-1")
    assert 0 < float(card.get_attribute("data-time")) < 11.7
    assert download() == original
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.locator("#hm-sw-board").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("sw-info")
    assert page.is_visible("#hm-sw-notes")
    press("sw-info")
    page.press("#hm-sw-time", "Escape")
    assert card.is_hidden()
    assert float(page.get_attribute("#hm-serving", "data-grams")) == pytest.approx(13)
    uncommitted()
    press("bite-next")
    press("sw-open")
    assert "3 / 36" in page.inner_text("#hm-sw-name")
    press("sw-close")
    press("stop")
    page.wait_for_selector("#hm-root[data-stage=idle]")
    assert page.url.endswith("#world/home")

    # Use a real user-specified amount. No changes to the retained action
    # or to the day when opening and unwinding this separate timeline.
    page.fill("#hm-input", "냉장고 열어 줘")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-use[data-kind=meal]")
    press("mode-water")
    page.fill("#hm-amount", "370")
    page.check("#hm-manual")
    page.click("#hm-use button[type=submit]")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    press("sw-open")
    assert card.get_attribute("data-texture") == "liquid"
    assert page.inner_text("#hm-sw-left") == "15 mL"
    press("sw-end")
    assert page.inner_text("#hm-sw-in") == "13.5 mL"
    water = download()
    assert len(water) == 931 and water[-1]["unit"] == "mL"
    page.select_option("#hm-sw-select", "24")
    assert card.get_attribute("data-portion") == "25"
    assert page.inner_text("#hm-sw-in") == "9 mL"
    assert page.inner_text("#hm-sw-left") == "1 mL"
    last_sip = download()
    assert last_sip[-1]["portion_number"] == "25"
    assert last_sip[-1]["portion"] == "10"
    assert last_sip[-1]["cup_number"] == "1"
    page.select_option("#hm-sw-select", "0")
    assert download() == water
    press("sw-close")
    assert page.input_value("#hm-seek") == "0"
    uncommitted()
    press("stop")
    assert not requests and not errors


def test_bite_preview_follows_the_same_plate_without_writing_a_visit(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/bite", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-stage=review][data-mode=flat] #hm-serving")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    serving = root.locator("#hm-serving")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def portion(grams):
        assert float(serving.get_attribute("data-grams")) == pytest.approx(grams)
        assert float(serving.get_attribute("data-left")) == pytest.approx(468 - grams)
        assert root.get_attribute("data-actions") == "0"
        assert root.get_attribute("data-minute") == "0"

    portion(13)
    assert page.is_hidden('[data-hm="chew-open"]')
    assert page.is_hidden("#hm-chew")
    press("bite-next")
    portion(26)
    assert root.get_attribute("data-shown") == "1"
    press("bite-prev")
    portion(13)
    page.press("#hm-seek", "End")
    portion(468)
    assert root.get_attribute("data-shown") == "20"
    press("stop")
    page.wait_for_selector("#hm-root[data-stage=idle][data-minute='0'][data-actions='0']")
    assert page.url.endswith("#world/home")
    assert not errors and not requests


def test_mealtime_switch_replays_the_selected_equations_and_exports_each_minute(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 320, "height": 658})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/meal-time", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-on-clock")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    view = page.locator("#hm-overnight")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def export(key):
        with page.expect_download() as saving:
            press(key)
        return list(csv.DictReader(io.StringIO(saving.value.path().read_text())))

    assert root.get_attribute("data-fixed-insulin-clock") == "false"
    assert view.get_attribute("data-vary") == "clock"
    assert view.locator('a[href="./research/daytime.html"]').count() == 1
    assert view.get_attribute("data-at") == "80"
    assert page.inner_text("#hm-on-now") == "23:30"
    assert "41.642" in page.inner_text("#hm-on-compare")
    assert "14.114" in page.inner_text("#hm-on-compare")
    assert "0.81×" in page.inner_text("#hm-on-gain")
    assert page.locator("#hm-sheet").evaluate("e => e.scrollWidth <= e.clientWidth")
    press("on-am")
    assert page.inner_text("#hm-on-now") == "09:20"
    assert page.input_value("#hm-on-until") == "16:50"
    assert "5.975" in page.inner_text("#hm-on-compare")
    assert "14.114" in page.inner_text("#hm-on-compare")
    assert "1.22×" in page.inner_text("#hm-on-gain")
    press("on-key-insulin")
    press("on-later")
    assert view.get_attribute("data-at") == "81"
    press("on-edit")
    page.select_option("#hm-on-vary", "water")
    assert page.is_hidden("#hm-on-clock")
    assert page.is_hidden("#hm-on-label-b")
    page.select_option("#hm-on-vary", "food")
    assert page.is_visible("#hm-on-mass-b")
    page.select_option("#hm-on-vary", "clock")
    assert page.is_hidden("#hm-on-mass-b")
    page.fill("#hm-on-until", "08:02")
    assert page.is_visible("#hm-on-problem")
    press("on-pm")
    assert page.input_value("#hm-on-until") == "07:00"
    press("on-pick-1")
    press("back")
    assert root.get_attribute("data-fixed-insulin-clock") == "false"
    assert root.get_attribute("data-minute") == "0"
    page.fill("#hm-input", "식사 시각 비교")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-on-clock")
    assert page.inner_text("#hm-on-now") == "23:30"
    press("on-pick-1")
    planned = export("on-csv")
    assert len(planned) == 1062
    assert planned[80]["action"] == "void"
    assert planned[80]["void_ml"] == planned[531 + 80]["void_ml"] == "164"
    assert planned[80]["fixed_insulin_clock"] == "0"
    assert all(row["fixed_insulin_clock"] == "1" for row in planned[531:])
    assert all(row["insulin_time_multiplier_at_minute"] == "1" for row in planned[531:])
    assert root.get_attribute("data-fixed-insulin-clock") == "false"
    page.click("#hm-on-start")
    page.wait_for_selector(".on-record", timeout=90000)
    assert root.get_attribute("data-minute") == "530"
    assert root.get_attribute("data-fixed-insulin-clock") == "true"
    actual = export("live-save")
    assert actual == [dict(row, path="actual") for row in planned[531:]]
    press("back")
    press("time")
    assert page.is_checked("#hm-fixed-insulin-clock")
    page.uncheck("#hm-fixed-insulin-clock")
    page.locator("#hm-settings button[type=submit]").click()
    assert root.get_attribute("data-fixed-insulin-clock") == "false"
    assert not requests and not errors


def test_trace_follows_the_requested_route_and_the_live_drain_offline(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    tour = page.locator("#hm-journey")
    marker = page.locator("#hm-journey-tracer")
    sample = page.locator("#hm-journey-sample")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def submit(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    def download(key):
        with page.expect_download() as item:
            press(key)
        return item.value.path().read_bytes()

    def state():
        press("time")
        data = download("checkpoint")
        press("back")
        return data

    def number(node, key):
        return float(node.get_attribute("data-" + key))

    def stage(name):
        page.wait_for_selector(f"#hm-journey-tracer[data-stage={name}]")

    initial = state()
    submit("초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지")
    stage("out")
    assert tour.get_attribute("data-at") == "80"
    assert page.is_hidden("[data-hm=journey-trace-lens]")
    assert "0.00598% w/v" in sample.inner_text()
    assert number(sample, "ml") == pytest.approx(164)
    concentration = number(sample, "mg-dl")
    mass = number(sample, "mg")
    assert concentration == pytest.approx(mass * 100 / 164)
    assert number(marker, "volume") == 0
    assert number(marker, "origin") == 46
    assert number(marker, "arrival") == 51
    assert tour.evaluate("e => e.scrollWidth <= e.clientWidth")
    assert page.locator("#hm-journey-trace").evaluate(
        "e => e.scrollWidth <= e.clientWidth"
    )
    page.fill("#hm-journey-flow", "500")
    stage("partial")
    marked = number(marker, "left") + number(marker, "voided")
    out = number(sample, "ml")
    assert 0 < out < 164
    assert number(marker, "volume") + out == pytest.approx(164)
    assert number(sample, "mg-dl") == pytest.approx(concentration)
    assert marked * out / 164 == pytest.approx(number(marker, "voided"))
    flow = download("journey-trace-flow-csv")
    rate = list(csv.DictReader(io.StringIO(flow.decode())))
    assert all(int(r["sim_sample_minute"]) == 80 for r in rate)
    assert float(rate[0]["voided_ml"]) == 0
    assert float(rate[-1]["voided_glucose_mg"]) == pytest.approx(mass)
    assert float(rate[-1]["bladder_ml"]) == 0
    first = download("journey-trace-save")
    values = list(csv.DictReader(io.StringIO(first.decode())))
    assert len(values) == 82
    assert float(values[80]["void_tag_glucose_mg"]) == pytest.approx(marked)
    assert float(values[80]["void_mg"]) == pytest.approx(mass)
    press("journey-trace-mark")
    stage("moving")
    assert number(marker, "origin") == 80
    assert number(sample, "ml") == pytest.approx(out)
    assert not page.locator("[data-hm=journey-trace-arrival]").is_enabled()
    press("journey-trace-peak")
    page.wait_for_selector('#hm-journey-tracer[data-age="2"]')
    press("journey-trace-arrival")
    stage("mixed")
    assert number(marker, "left") == pytest.approx(marked)
    press("journey-trace-sample")
    stage("out")
    assert first == download("journey-trace-save")
    page.keyboard.press("Escape")
    page.wait_for_selector("[data-hm=journey-trace-open][aria-expanded=false]")
    assert number(tour, "at") == 80
    press("journey-back")
    press("back")
    assert state() == initial
    submit("물 한 잔 마시고 1시간 뒤에 소변 보고 30분 뒤에 또 소변 봐, 요당 추적")
    page.wait_for_selector("#hm-journey-visits button")
    assert page.locator("#hm-journey-visits button").count() == 2
    press("journey-visit-1")
    page.wait_for_selector('#hm-journey[data-at="90"]')
    second = download("journey-trace-flow-csv")
    latest = next(csv.DictReader(io.StringIO(second.decode())))
    assert int(latest["sim_sample_minute"]) == 90
    press("journey-trace-close")
    press("journey-back")
    press("back")
    submit("물 한 잔 마시기, 요당 추적")
    stage("moving")
    assert page.is_hidden("#hm-journey-drain")
    assert page.is_disabled("[data-hm=journey-trace-sample]")
    page.set_viewport_size({"width": 1024, "height": 768})
    press("journey-trace-prev")
    stage("before")
    assert tour.evaluate("e => e.scrollWidth <= e.clientWidth")
    assert not errors and not requests


def test_renal_marker_tracks_one_minute_through_the_same_void_in_both_paths(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 320, "height": 658})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/urine-trace", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-on-tracer[data-stage=moving]")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    view = page.locator("#hm-overnight")
    marker = page.locator("#hm-on-tracer")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def tag(key):
        return marker.get_attribute("data-" + key)

    assert page.locator("#hm-sheet").evaluate("e => e.scrollWidth <= e.clientWidth")
    assert view.get_attribute("data-at") == "52"
    assert (tag("origin"), tag("arrival"), tag("age")) == ("50", "55", "2")
    assert float(tag("mg-dl")) == pytest.approx(16.709504)
    assert page.locator("#hm-on-packets button").count() == 5
    assert page.locator("#hm-on-packets [aria-pressed=true] i").bounding_box()["width"] > 16
    assert page.is_hidden('[data-hm="on-trace-lens"]')
    press("on-trace-prev")
    assert tag("age") == "1"
    press("on-trace-next")
    assert tag("age") == "2"
    press("on-trace-cell-0")
    assert (tag("origin"), tag("age")) == ("52", "0")
    press("on-trace-peak")
    press("on-trace-origin")
    assert tag("age") == "0"
    press("on-earlier")
    assert tag("stage") == "before"
    press("on-trace-arrival")
    assert tag("stage") == "mixed"
    assert float(tag("volume")) == pytest.approx(144)
    assert float(tag("left")) == pytest.approx(3.812125)
    press("on-trace-sample")
    assert tag("stage") == "partial"
    assert float(tag("left")) + float(tag("voided")) == pytest.approx(3.812125)
    assert float(tag("mg-dl")) == pytest.approx(41.641808)
    assert "5.58%" in page.inner_text("#hm-on-tag-share")
    press("on-pick-1")
    assert tag("origin") == "50" and view.get_attribute("data-at") == "80"
    assert float(tag("mg-dl")) == pytest.approx(14.1136)
    assert "5.40%" in page.inner_text("#hm-on-tag-share")
    press("on-later")
    assert tag("stage") == "out"
    assert float(tag("left")) == 0
    with page.expect_download() as saving:
        press("on-trace-save")
    assert saving.value.suggested_filename == "home-urine-trace.csv"
    rows = list(csv.DictReader(io.StringIO(saving.value.path().read_text())))
    assert len(rows) == 1062 and len(rows[0]) == 26
    assert rows[0]["formed_tag_ml"] == ""
    assert rows[52]["tag_stage"] == "moving"
    assert rows[55]["tag_stage"] == "mixed"
    for i, mass in enumerate([3.812125, 1.249983]):
        row = rows[531 * i + 80]
        assert row["path"] == "AB"[i]
        assert row["origin_elapsed_min"] == "50"
        assert row["arrival_elapsed_min"] == "55"
        assert row["void_ml"] == "164"
        assert float(row["void_tag_glucose_mg"]) == pytest.approx(mass)
        assert row["bladder_mg_dl"] == "" and row["bladder_ml"] == "0"
        assert float(row["tag_pct_of_void_glucose"]) == pytest.approx(100 * mass / float(row["void_mg"]))
    press("on-trace-peak")
    assert tag("origin") == "48"
    press("on-trace-close")
    assert marker.is_hidden()
    press("on-trace-open")
    assert marker.is_visible()
    press("back")
    assert root.get_attribute("data-fixed-insulin-clock") == "false"
    assert root.get_attribute("data-minute") == "0"
    page.fill("#hm-input", "소변 1분치 추적")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-on-tracer[data-stage=moving]")
    assert tag("origin") == "50"
    assert not errors and not requests


def test_dinner_link_replays_edited_food_and_bladder_samples_on_the_same_clock(staged_page):
    page, base, _, _ = staged_page
    page.set_viewport_size({"width": 390, "height": 844})
    page.emulate_media(reduced_motion="reduce")
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/dinner", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-on-recipe")
    page.context.set_offline(True)
    page.on("request", requests.append)
    root = page.locator("#hm-root")
    view = page.locator("#hm-overnight")

    def press(key):
        root.locator(f'[data-hm="{key}"]:visible').first.click()

    def export(key):
        with page.expect_download() as saving:
            press(key)
        return list(csv.DictReader(io.StringIO(saving.value.path().read_text())))

    assert view.get_attribute("data-action") == "meal"
    assert view.get_attribute("data-at") == "10"
    assert page.input_value("#hm-on-from") == "22:10"
    assert page.is_hidden("#hm-on-config")
    assert page.is_visible("#hm-on-caution")
    assert "168 g" in page.inner_text("#hm-on-recipe")
    press("on-key-stomach")
    assert "143.4" in page.inner_text("#hm-on-compare")
    press("on-key-urine")
    press("on-jump-105")
    assert "19.884" in page.inner_text("#hm-on-compare")
    assert "2.224" in page.inner_text("#hm-on-compare")
    press("on-pick-1")
    assert view.get_attribute("data-at") == "105"
    assert "2.224 mg/dL" in page.inner_text("#hm-on-sample")
    assert "14 g" in page.inner_text("#hm-on-recipe")
    press("on-edit")
    page.fill("#hm-on-mass-b", "0")
    assert page.is_visible("#hm-on-problem")
    assert page.is_hidden("#hm-on-results")
    page.fill("#hm-on-mass-b", "78")
    assert "28 g" in page.inner_text("#hm-on-recipe")
    page.select_option("#hm-on-vary", "water")
    assert page.is_hidden("#hm-on-mass-b")
    assert "168 g" in page.inner_text("#hm-on-recipe")
    page.select_option("#hm-on-vary", "food")
    assert page.input_value("#hm-on-mass-b") == "78"
    assert page.locator("#hm-sheet").evaluate("e => e.scrollWidth <= e.clientWidth")
    press("back")
    assert root.get_attribute("data-minute") == "0"
    page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변 보고 아침까지 자")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-overnight")
    press("on-jump-80")
    assert view.get_attribute("data-action") == "void"
    assert page.inner_text("#hm-on-now") == "23:30"
    assert page.input_value("#hm-on-dose") == "0"
    press("back")
    page.fill(
        "#hm-input",
        "밤 10시 10분, 초코파이 한 상자 먹고 물 400mL 마시고 "
        "방광이 350mL 차면 깨서 화장실 갔다가 아침 7시까지 다시 자",
    )
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-overnight")
    press("on-edit")
    page.fill("#hm-on-mass-b", "78")
    press("on-edit")
    press("on-pick-1")
    planned = export("on-csv")
    assert len(planned) == 1062
    assert planned[0]["meal_at_start_g"] == "468"
    assert planned[531]["meal_at_start_g"] == "78"
    assert planned[531 + 20]["drink_at_start_ml"] == "400"
    assert planned[531 + 105]["threshold_event"] == "wake"
    assert root.get_attribute("data-minute") == "0"
    page.click("#hm-on-start")
    page.wait_for_selector(".on-record", timeout=90000)
    assert root.get_attribute("data-minute") == "530"
    actual = export("live-save")
    assert actual == [dict(row, path="actual") for row in planned[531:]]
    assert not requests and not errors


def test_bed_link_compares_a_temporary_pulse_without_changing_the_day(staged_page):
    page, base, _, started = staged_page
    page.goto(base + "#world/bed", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-stage=review][data-shown='10'] #hm-bp")
    page.context.set_offline(True)
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().frames") == 0
    root = page.locator("#hm-root")

    def press(key):
        page.locator('[data-hm="' + key + '"]:visible').first.click()

    def metric(key):
        return float(page.inner_text("#hm-bp-" + key + " b").split()[0])

    for w, h in [(390, 844), (320, 568), (568, 320), (1280, 760)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-motion").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        assert page.locator("#hm-bp").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 390, "height": 844})
    assert root.get_attribute("data-minute") == "0"
    assert root.get_attribute("data-sleep-pulse") == "true"
    lower = metric("hr")
    press("bp-0")
    assert metric("hr") - lower == pytest.approx(3.45, abs=0.06)
    reference = metric("hr")
    assert root.get_attribute("data-sleep-pulse") == "false"
    press("bp-up")
    assert metric("hr") == pytest.approx(reference + 1)
    press("bp-1")
    page.press("#hm-bp-seek", "Home")
    assert root.get_attribute("data-shown") == "0"
    assert metric("hr") == pytest.approx(reference + 1)
    page.press("#hm-bp-seek", "ArrowRight")
    assert root.get_attribute("data-shown") == "1"
    assert metric("hr") == pytest.approx(reference + 1 - 1.32, abs=0.06)
    press("bp-stroke")
    assert metric("1") > metric("0")
    press("bp-o2Pulse")
    assert metric("1") > metric("0")
    assert page.locator("#hm-bp-sleep").get_attribute("d").count("L") == 15
    with page.expect_download() as message:
        press("bp-csv")
    file = message.value
    assert file.suggested_filename == "sleep-pulse.csv"
    with file.path().open(encoding="utf-8-sig") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 481
    assert rows[180]["minute_of_day"] == "90"
    assert float(rows[180]["resting_bpm"]) == pytest.approx(reference + 1)
    assert float(rows[180]["sleep_bpm"]) == pytest.approx(reference + 1 - 3.475235407)
    for row in rows:
        for key in ("stroke_ml", "o2_ml_per_beat"):
            assert float(row["base_bpm"]) * float(row["base_" + key]) == pytest.approx(
                float(row["sleep_bpm"]) * float(row["sleep_" + key]), abs=0.0002
            )
    press("bp-help")
    assert "ODC-By" in page.inner_text("#hm-bp-note")
    assert page.locator("#hm-bp-note a").evaluate_all(
        "links => links.map(a => a.getAttribute('href'))"
    ) == ["./research/nocturnal.html", "./research/turn.html"]
    press("bp-toggle")
    assert page.is_hidden("#hm-bp")
    assert root.get_attribute("data-shown") == "1"
    press("move-cover")
    assert page.get_attribute("#hm-bed-phase", "data-stage") == "cover"
    press("stop")
    assert page.url == base + "#world/home"
    assert root.get_attribute("data-actions") == root.get_attribute("data-minute") == "0"
    assert root.get_attribute("data-sleep-pulse") == "false"
    press("time")
    assert not page.is_checked("#hm-sleep-pulse")
    page.check("#hm-sleep-pulse")
    page.locator("#hm-settings button[type=submit]").first.click()
    assert root.get_attribute("data-sleep-pulse") == "true"
    press("time")
    press("bed-preview")
    press("bp-0")
    press("stop")
    assert root.get_attribute("data-sleep-pulse") == "true"
    press("undo")
    assert root.get_attribute("data-sleep-pulse") == "false"
    assert not any(e.is_set() for e in started.values())


def test_bedroom_link_and_exact_half_minute_entry_keep_the_day_offline(staged_page):
    page, base, _, started = staged_page
    page.goto(base + "#world/night", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-night=true]")
    page.context.set_offline(True)
    query = """()=>['clock','room','vitals'].map(k=>document.querySelector('#hm-'+k).textContent)"""
    before = page.evaluate(query)

    def hit(key):
        page.locator('[data-hm="night-' + key + '"]:visible').first.click()

    assert page.input_value("#hn-seek") == "310"
    assert page.is_hidden("#hn-branch")
    assert page.inner_text("#hn-at") == "01:05:00"
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().frames") == 0
    for w, h in [(390, 844), (320, 568), (568, 320), (1280, 760)]:
        page.set_viewport_size({"width": w, "height": h})
        hit("goto")
        assert page.input_value("#hn-minute") == "155"
        assert page.locator("#hn-panel").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
        page.fill("#hn-minute", "12.5")
        page.press("#hn-minute", "Escape")
        assert page.is_hidden("#hn-jump") and page.is_visible("#hn-plot")
    hit("goto")
    for value in ["360", "-0.5", "3.25", ""]:
        page.fill("#hn-minute", value)
        page.press("#hn-minute", "Enter")
        assert page.is_visible("#hn-jump") and page.input_value("#hn-seek") == "310"
    page.fill("#hn-minute", "120.5")
    page.press("#hn-minute", "Enter")
    assert page.inner_text("#hn-at") == "00:30:30"
    assert page.input_value("#hn-seek") == "241"
    hit("goto")
    page.fill("#hn-minute", "155")
    hit("jump")
    hit("wake")
    assert "01:05:00" in page.inner_text("#hn-range")
    for w, h in [(320, 568), (568, 320), (390, 844), (1280, 760)]:
        page.set_viewport_size({"width": w, "height": h})
        hit("meter")
        assert page.get_attribute("#hm-night", "data-pulse") == "true"
        assert page.locator("#hn-panel").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
        assert page.locator("#hn-curve").evaluate("""e=>{
            const r=e.getBoundingClientRect();
            const h=document.querySelector('#hn-panel header').getBoundingClientRect();
            return r.y>=h.bottom && r.bottom<=innerHeight;
        }""")
        hit("meter")
    hit("pulse")
    assert page.input_value("#hn-baseline") == "57.3"
    hit("zoom")
    hit("peak")
    assert page.input_value("#hn-seek") == "315"
    assert page.text_content("#hn-at") == "01:07:30"
    assert page.text_content("#hn-read") == "57.2"
    hit("rate-a")
    assert page.text_content("#hn-read") == "53.8"
    page.select_option("#hn-response", "stages")
    assert page.text_content("#hn-read") == "52.4"
    page.fill("#hn-baseline", "100")
    page.press("#hn-baseline", "Tab")
    assert page.text_content("#hn-read") == "95.1"
    hit("reset-rate")
    page.select_option("#hn-response", "sleep")
    page.press("#hn-bpm-seek", "Home")
    for _ in range(10):
        page.press("#hn-bpm-seek", "ArrowRight")
    hit("rate-b")
    hit("trials")
    hit("resume")
    page.wait_for_selector("#hn-results:visible")
    hit("max")
    assert "+76.5" in page.inner_text("#hn-values")
    hit("replay")
    assert "+76.5" in page.inner_text("#hn-sum")
    hit("return")
    hit("study")
    assert page.get_attribute("#hn-study a", "href") == "./research/night.html"
    assert page.get_attribute("#hn-study a", "rel") == "noopener noreferrer"
    assert page.get_attribute("#hn-caution a", "href") == "./research/nocturnal.html"
    hit("close")
    assert page.url == base + "#world/home"
    assert before == page.evaluate(query)
    assert page.is_hidden("#hm-night")
    assert not any(e.is_set() for e in started.values())


def test_skin_is_interactive_before_any_geometry_and_export_waits_for_all(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#system-integumentary", wait_until="domcontentloaded")
    page.wait_for_selector(".callout:visible")
    assert any(event.is_set() for event in started.values())
    assert page.evaluate("window.__HWM_STUDIO_API__.explorer.isSkinStudy()")
    assert page.is_hidden("#opening")
    assert "공개 데모" in page.inner_text("#hwm-mode-chip")
    page.click("#btn-export-html")
    page.click("#resume-demo")
    assert page.is_hidden("#opening")
    assert not page.evaluate("document.getElementById('hwm-studio-root').inert")
    with page.expect_download(timeout=60_000) as saved:
        page.click("#btn-export-html")
        page.wait_for_selector("#opening:visible")
        for release in hold.values():
            release.set()
    snapshot = saved.value.path().read_text(encoding="utf-8")
    assert "data-demo" not in snapshot
    assert '"publicDemo":true' not in snapshot
    assert "yj-yu.github.io" not in snapshot and "og:image" not in snapshot
    assert "const REF_DATA=studio.bodyStream;" not in snapshot
    assert read_studio_asset("hwm_atlas_data.js") in snapshot
    assert read_studio_asset("hwm_atlas_details.js") in snapshot
    assert not verify_zero_cdn_html(snapshot)


def test_renal_view_switches_to_lungs_while_body_download_is_stalled(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    hold["renal"].set()
    page.goto(base + "#kidney-interior", wait_until="domcontentloaded")
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    assert started["renal"].is_set()
    page.evaluate("window.view=__HWM_STUDIO_API__.explorer")
    renal = page.evaluate("view.getViewCode()")
    assert "/kidney-interior/" in renal
    page.evaluate("location.hash='lungs-tree'")
    page.wait_for_selector("#opening:visible")
    assert page.evaluate("document.getElementById('hwm-studio-root').inert")
    hold["lung"].set()
    page.wait_for_selector(".callout[data-key=lung-vein]:visible")
    assert page.is_hidden("#opening")
    assert page.evaluate("view.getLungMode()") == "tree"
    assert page.evaluate("s => view.openViewCode(s)", renal)
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    assert not page.evaluate("document.getElementById('hwm-studio-root').inert")
    for release in hold.values():
        release.set()
    page.wait_for_selector("[data-demo]", state="detached")
    assert page.evaluate("view.getViewCode()") == renal


def test_public_gallery_loads_only_the_chosen_geometry_on_data_saver(staged_page):
    page, base, hold, started = staged_page
    page.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}})")
    hold["renal"].clear()
    page.goto(base + "#atlas", wait_until="domcontentloaded")
    page.wait_for_selector("#atlas-dialog:visible")
    # The loader removes the cover after the first two animation frames.
    # The gallery DOM can already be visible behind it.
    page.wait_for_selector("#opening", state="hidden", timeout=10_000)
    assert not any(event.is_set() for event in started.values())
    page.click("[data-plate=kidney-layers]")
    assert started["renal"].wait(10)
    assert page.url == base + "#kidney-layers"
    assert page.is_hidden("#atlas-dialog")
    assert page.is_visible("#opening")
    hold["renal"].set()
    page.wait_for_selector(".callout[data-key=renal-l-capsule]:visible")
    page.click("#open-atlas")
    page.click("[data-plate=skin-root]")
    assert page.url == base + "#skin-root"
    assert page.evaluate("window.__HWM_STUDIO_API__.explorer.getSkinView()") == "skin-root"
    assert {key for key, event in started.items() if event.is_set()} == {"renal"}


def test_gallery_search_hint_fits_in_both_languages(staged_page):
    page, base, _, _ = staged_page
    page.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}})")
    page.goto(base + "#atlas", wait_until="domcontentloaded")
    for lang in ("ko", "en"):
        if lang == "en":
            page.click("#close-atlas")
            page.click("#language")
            page.keyboard.press("g")
        page.wait_for_selector("#atlas-dialog:visible")
        assert page.locator("html").get_attribute("lang") == lang
        for width, height in [(480, 320), (568, 320), (671, 920), (320, 620)]:
            page.set_viewport_size({"width": width, "height": height})
            # A search input clips its placeholder without increasing scrollWidth.
            # Measure the text in the actual font and allow for the clear button.
            assert page.locator("#atlas-query").evaluate("""input => {
                const style = getComputedStyle(input, '::placeholder');
                const g = document.createElement('canvas').getContext('2d');
                g.font = style.fontSize + ' ' + style.fontFamily;
                return input.clientWidth >= g.measureText(input.placeholder).width + parseFloat(style.fontSize);
            }"""), (lang, width, height)
            assert page.locator("#close-atlas").evaluate("el => el.getBoundingClientRect().right <= innerWidth")


def test_data_saver_requests_only_the_selected_specimen(staged_page):
    page, base, hold, started = staged_page
    page.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}})")
    page.goto(base + "#system-integumentary", wait_until="domcontentloaded")
    page.wait_for_selector(".callout:visible")
    assert not any(event.is_set() for event in started.values())
    page.evaluate("location.hash='kidney-layers'")
    page.wait_for_selector("#opening:visible")
    assert started["renal"].wait(10)
    hold["renal"].set()
    page.wait_for_selector(".callout[data-key=renal-l-capsule]:visible")
    assert page.is_hidden("#opening") and page.is_hidden("#body-track")
    assert not started["lung"].is_set() and not started["body"].is_set()
    page.evaluate("location.hash='lungs-tree'")
    page.wait_for_selector("#opening:visible")
    assert started["lung"].wait(10)
    page.click("#resume-demo")
    page.wait_for_selector("#opening", state="hidden")
    assert page.evaluate("window.__HWM_STUDIO_API__.explorer.isSkinStudy()")
    assert not started["body"].is_set()


def test_public_link_opens_the_same_section_without_query_or_subject(staged_page):
    page, base, hold, started = staged_page
    page.add_init_script("""Object.defineProperty(navigator,'connection',{value:{saveData:true}});
        Object.defineProperty(navigator,'clipboard',{value:{
            writeText:async value=>{window.copied=value}
        }});""")
    hold["renal"].set()
    page.goto(base + "?source=private-test#kidney-interior", wait_until="domcontentloaded")
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    page.fill("#slice-depth", "47")
    page.click("[data-sheet=inspect]")
    page.click("#show-code")
    page.click("#copy-code")
    link = page.evaluate("window.copied")
    code = page.evaluate("__HWM_STUDIO_API__.explorer.getViewCode()")
    assert link == base + code
    assert code.startswith("#atlas/1/L3/") and "/kidney-interior/" in code
    assert "3,47," in code and "private-test" not in link
    assert "demo" not in link and page.input_value("#view-code") == link
    assert page.inner_text("#copy-kind") == "링크 복사"
    page.click("#as-code")
    page.click("#copy-code")
    assert page.evaluate("window.copied") == code
    assert page.inner_text("#copy-kind") == "코드 복사"
    page.click("#as-link")
    assert page.input_value("#view-code") == link
    # Navigate to the copied address after discarding the whole document.
    page.goto("about:blank")
    page.goto(link, wait_until="domcontentloaded")
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    page.evaluate("window.view=__HWM_STUDIO_API__.explorer")
    assert page.evaluate("view.getViewCode()") == code
    assert page.input_value("#slice-depth") == "47"
    assert page.evaluate("s=>view.openViewCode(s)", link)
    assert not page.evaluate("s=>view.openViewCode(s)", base + "other/" + code)
    assert not started["body"].is_set() and not started["lung"].is_set()


def test_heart_and_brain_links_skip_unrelated_meshes_and_reuse_verified_ranges(staged_page):
    page, base, hold, started = staged_page
    page.add_init_script("Object.defineProperty(navigator,'connection',{value:{saveData:true}})")
    page.goto(base + "#heart-four-chamber", wait_until="domcontentloaded")
    page.wait_for_selector(".callout:visible")
    page.evaluate("window.view=__HWM_STUDIO_API__.explorer")
    original = page.evaluate("view.getViewCode()")
    assert "/heart-four-chamber/" in original
    assert {key for key, event in started.items() if event.is_set()} == {"heart"}

    hold["brain"].clear()
    page.evaluate("location.hash='brain-arbor'")
    page.wait_for_selector("#opening:visible")
    assert started["brain"].wait(10)
    hold["brain"].set()
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector(".callout:visible")
    assert page.evaluate("view.getBrainMode()") == "brain-arbor"
    assert {key for key, event in started.items() if event.is_set()} == {"heart", "brain"}
    page.context.set_offline(True)
    assert page.evaluate("s=>view.openViewCode(s)", original)
    page.wait_for_selector(".callout:visible")
    assert page.evaluate("view.getViewCode()") == original


def test_whole_body_before_optional_downloads_with_mobile_layers_and_atlas_return(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    urls = []
    page.on("request", lambda r: urls.append(r.url))
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    info = page.evaluate(diag)
    assert info["active"] and info["parts"] > 2100 and info["frames"] > 0
    assert info["minute"] == 45 and info["model"] == "idle"
    assert page.locator("#w-pins button:visible").count() == 4
    assert page.locator("#w-list .w-metric").count() == 27
    page.click('[data-w=tab-layers]:visible')
    assert page.locator("[data-opacity]").count() == 8
    assert page.evaluate("""() => document.querySelector('#w-surface').getBoundingClientRect().bottom
        <= document.querySelector('.w-left').getBoundingClientRect().top""")
    page.click('[data-w=difference]')
    page.fill('[data-opacity="0"]', "21")
    assert page.inner_text('[data-tissue-row="0"] output') == "21%"
    page.click('[data-w=tab-entry]:visible')
    page.fill("#w-prompt", "탄수화물 70g 먹고 30분 후 시속 5km로 25분 걷기")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-feature:visible")
    assert page.evaluate(diag)["metric"] == "glucose"
    assert "70 g" in page.text_content("#w-events")
    assert page.locator(".w-event").count() == 2
    assert not any(e.is_set() for e in started.values())
    assert not any("/assets/e5-" in url for url in urls)
    page.click("[data-w=atlas]")
    page.wait_for_selector("#atlas-dialog:visible")
    page.click("[data-plate=skin-root]")
    page.wait_for_selector(".callout:visible")
    page.click("#open-world")
    page.wait_for_selector("#hwm-world:visible")
    assert "70 g" in page.text_content("#w-events")
    assert page.url == base + "#world"


def test_whole_body_regions_observe_the_same_day_and_resolve_view_requests_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-regions:visible")
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def say(line):
        if not page.locator("#w-prompt").is_visible():
            click("tab-entry")
        page.fill("#w-prompt", line)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")
        return page.evaluate(api)

    def check_controls():
        assert page.evaluate("""() => {
          const nav = document.getElementById('w-regions');
          return nav.clientWidth >= nav.scrollWidth && nav.children.length === 8 &&
            [...nav.children].every(b => {
              const r = b.getBoundingClientRect();
              return r.left >= 0 && r.right <= innerWidth && r.height >= 26 &&
                b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
            });
        }""")

    for w, h in [(320, 586), (390, 844), (844, 390), (980, 720), (1120, 774), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        check_controls()
    # Constrain the actual stage, whose width also varies with the side panels.
    # Inspect the outer controls too, including the full camera bar in state mode.
    assert page.evaluate("""() => {
        const stage=document.querySelector('#hwm-world .w-stage');
        const original=stage.getAttribute('style'), w=stage.getBoundingClientRect().width;
        try {
            for (const width of [305,370,490,570,580,605,625,665,723,734,795,805,890,970]) {
                stage.style.width=width+'px';
                const r=stage.getBoundingClientRect();
                for(const id of ['w-regions','w-camera']){
                    const area=document.getElementById(id),box=area.getBoundingClientRect();
                    if(box.left<r.left||box.right>r.right)return false;
                    for(const el of area.querySelectorAll('button')) {
                        if(el.offsetWidth && ![...el.children].some(child=>child.getBoundingClientRect().width>1))
                            return false;
                    }
                }
            }
            return w>0;
        } finally {
            if(original===null)stage.removeAttribute('style');
            else stage.setAttribute('style',original);
        }
    }""")
    original = page.text_content("#w-events")
    for key in ("chest", "digest", "tract", "state"):
        click("region-" + key)
        assert page.evaluate(api + ".minute") == 45
        assert page.url == base + "#world" + ("" if key == "state" else "/" + key)
        assert page.locator("#w-regions [aria-pressed=true]").get_attribute("data-w") == "region-" + key
        check_controls()
    click("difference")
    click("stride")
    page.fill("#w-position", "75")
    page.wait_for_selector("#w-regions:visible")
    assert page.evaluate(api + ".stride") is None
    page.fill("#w-position", "45")
    click("region-chest")
    assert page.locator(".w-guide i").is_visible()
    click("views")
    page.fill('[data-opacity="0"]', "21")
    assert page.url == base + "#world"
    assert not page.locator("#w-regions [aria-pressed=true]").count()
    click("region-state")
    click("difference")
    click("views")
    initial = say("위 내벽 보여줘")["digest"]
    assert initial["section"]["site"] == 2
    assert say("위 내벽을 보여줘")["digest"] == initial
    assert say("10분 뒤에 심장 보여줘")["minute"] == 55
    assert say("오전 9시 20분에 췌관 보여줘")["digest"]["mode"] == "duct"
    assert page.text_content("#w-events") == original
    page.fill("#w-prompt", "25시에 방광 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-message:visible")
    assert page.evaluate(api + ".minute") == 80
    assert page.text_content("#w-events") == original
    pie = say("초코파이 한 상자 먹고 1시간 뒤에 소변, 위 내벽 보여줘")["digest"]
    assert pie["minute"] == 80 and pie["consumed"] == pytest.approx(300) and pie["section"]
    after = page.text_content("#w-events")
    full = say("배뇨 전 방광 보여줘")["tract"]
    assert full["volume"] == pytest.approx(full["before"]) and full["mass"] > 0
    cut = say("방광 단면 보여줘")
    assert cut["section"] and cut["tract"]["volume"] == full["volume"]
    assert not page.is_visible("#w-regions")
    assert say("show me the pancreatic duct")["digest"]["mode"] == "duct"
    assert page.text_content("#w-events") == after
    assert say("20분 걷고 10분 뒤 심장 보여줘")["minute"] == 30
    absolute = say("물 400mL 마시고 9시에 방광 단면 보기")
    relative = say("물 400mL 마시고 1시간 뒤에 방광 단면 보여줘")
    assert absolute["minute"] == relative["minute"] == 60
    assert absolute["tract"] == relative["tract"]
    assert say("전신으로 돌아가")["minute"] == 60
    check_controls()
    assert not any(event.is_set() for event in started.values())


def test_whole_body_digest_and_void_follow_the_same_meal_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/digest", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-digest=true] #wg-total:visible")
    page.context.set_offline(True)
    info = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def gut():
        return page.evaluate(info + ".digest")

    first = gut()
    assert first["minute"] == 45 and first["mode"] == "route"
    assert first["consumed"] == pytest.approx(60)
    assert first["stomach"] + first["intestine"] + first["absorbed"] == pytest.approx(60)
    pool = sum(float(s.split()[0]) for s in page.locator("#wg-legend b").all_text_contents())
    assert pool == pytest.approx(60)
    assert not page.locator("#wg-caution").is_visible()
    click("digest-wall")
    page.select_option("#wg-study", "7")
    page.fill("#wg-cycle", "510")
    moving = gut()
    assert moving["wave"]["phase"] == 0.51 and moving["wave"]["index"] == 7
    assert moving["wave"]["period"] == pytest.approx(60 / 3.05)
    assert moving["minute"] == 45 and moving["stomach"] == first["stomach"]
    click("digest-play")
    page.wait_for_function(info + ".digest.wave.phase !== 0.51")
    click("digest-play")
    assert not gut()["wave"]["playing"]
    click("digest-open")
    wall = gut()
    assert wall["section"]["site"] == 2
    assert wall["section"]["x"] == pytest.approx(4.2)
    assert not wall["wave"]["playing"] and wall["wave"]["index"] == 7
    assert wall["minute"] == first["minute"] and wall["absorbed"] == first["absorbed"]
    outline = page.locator("#wg-live").get_attribute("d")
    assert outline.count("M") > 50 and "NaN" not in outline
    assert not page.locator("#wg-islet").is_visible()
    for site in (1, 2, 3):
        click(f"digest-site-{site}")
        click("digest-peak")
        peak = gut()
        trace = peak["section"]
        assert trace["site"] == site and 0 < trace["cm2"] < trace["ref"]
        assert peak["wave"]["phase"] == trace["peak"] and not peak["wave"]["playing"]
        assert float(page.inner_text("#wg-area")) == pytest.approx(trace["cm2"], abs=0.0051)
        assert trace["reduction"] == pytest.approx(1 - trace["cm2"] / trace["ref"])
        assert peak["minute"] == 45 and peak["glucose"] == first["glucose"]
    page.set_viewport_size({"width": 390, "height": 844})
    page.fill("#wg-cycle", "25")
    assert page.locator("#wg-live").get_attribute("d") != outline
    assert page.evaluate("""() => {
        const button = document.querySelector('#wg-open').getBoundingClientRect();
        const panel = document.querySelector('#wg-slice').getBoundingClientRect();
        return panel.bottom < button.top;
    }""")
    click("views")
    click("section-1")
    assert gut()["section"] is None and page.is_hidden("#wg-open")
    click("section-off")
    assert gut()["section"]["site"] == 3
    click("views")
    click("digest-open")
    assert gut()["section"] is None and page.is_visible("#wg-islet")
    page.set_viewport_size({"width": 1280, "height": 800})
    for name in ("portal", "pancreas", "duct", "route"):
        click("digest-" + name)
        assert gut()["mode"] == name and gut()["wave"] is None
    assert gut() == first
    page.fill("#w-prompt", "초코파이 한 상자 먹고 1시간 뒤에 소변")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wg-caution:visible")
    pie = gut()
    assert pie["minute"] == 80 and pie["consumed"] == pytest.approx(300)
    assert pie["stomach"] == pytest.approx(164.255, abs=0.001)
    assert pie["bladder"] == 0 and pie["voided"] > 0
    assert pie["absorbed"] > pie["systemic"] > 0
    assert page.locator("#wg-blood #wg-reached").text_content() == "84.2 g"
    assert page.locator("#wg-islet #wg-trend").text_content().endswith(" µU/mL")
    page.set_viewport_size({"width": 320, "height": 586})
    click("digest-bladder")
    assert page.url == base + "#world/tract" and gut() is None
    assert page.evaluate(info + ".tract.output") == pytest.approx(pie["voided"])
    page.set_viewport_size({"width": 390, "height": 844})
    click("views")
    click("preset-digest")
    assert gut() == pie
    click("section-1")
    assert page.evaluate(info + ".section.mm") == 1175
    click("section-to-1120")
    assert page.locator('#w-cross-part option[value="870"]').count() == 1
    click("section-off")
    click("digest-edit")
    assert page.locator('.w-event .w-fields').first.is_visible()
    assert not any(event.is_set() for event in started.values())


def test_whole_body_hand_glove_peel_replay_and_edits_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/hand/b14", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-hand=true] #wfg-dock:visible")
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def data():
        return page.evaluate(diag + ".hand")

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def reachable():
        page.wait_for_function("""() => {
          const nav = document.querySelector("#w-regions").getBoundingClientRect();
          const dock = document.querySelector("#wfg-dock");
          const controls = [...document.querySelectorAll("#w-hand :is(button,input,select,a)")]
            .filter(b => b.offsetWidth);
          return controls.length >= 18 && dock.clientWidth >= dock.scrollWidth && controls.every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
              [0.25, 0.5, 0.75].every(y => b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height*y)));
          });
        }""")

    assert page.locator('#w-hand a[href="./research/hand.html"]').is_visible()
    original = page.text_content("#w-events")
    assert data()["key"] == "B14" and data()["target"] < -60
    assert page.url == base + "#world/hand/b14"
    assert page.locator("#wfg-action option").count() == 40
    assert data()["accepted"] is False
    assert data()["trace"] == 22
    click("hand-recal")
    assert data()["trace"] == 20 and data()["target"] > 15
    for w, h in [(320, 586), (390, 844), (568, 320), (844, 390), (940, 680), (976, 726), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        reachable()
    click("hand-offset")
    page.select_option("#wfg-action", "B6")
    assert data()["target"] == pytest.approx(69.84)
    assert page.url == base + "#world/hand/b6"
    before = data()["source"]
    for mode in ("skin", "deep", "blood", "bone", "cut"):
        click("hand-mode-" + mode)
        assert data()["mode"] == mode and data()["triangles"] > 60000
        assert data()["source"] == before
    page.fill("#wfg-skin", "68")
    page.fill("#wfg-number", "15")
    assert data()["target"] == 15 and data()["source"] == before
    page.select_option("#wfg-finger", "2")
    click("hand-joint-0")
    page.fill("#wfg-angle", "42")
    assert data()["edits"] == {"5": 15, "7": 42}
    page.fill("#wfg-position", "488")
    click("hand-play")
    page.wait_for_function(diag + ".hand.time === " + diag + ".hand.end")
    assert not data()["playing"] and data()["target"] == 42
    click("hand-reset")
    assert not data()["edits"] and data()["target"] == pytest.approx(data()["source"])
    click("hand-peak")
    click("hand-zoom")
    assert data()["focal"]
    page.keyboard.press("Escape")
    assert not data()["focal"]
    page.select_option("#wfg-action", "C9")
    assert data()["end"] == pytest.approx(395 / 39.6)
    assert data()["time"] < 6
    click("region-state")
    assert data() is None
    assert page.evaluate(diag + ".minute") == 45
    click("region-hand")
    assert data()["key"] == "B5" and page.url == base + "#world/hand"
    page.fill("#w-prompt", "오른손으로 브이 해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".hand?.key === 'B2'")
    assert page.text_content("#w-events") == original
    click("region-achilles")
    assert data() is None and page.evaluate(diag + ".achilles")
    click("region-hand")
    page.fill("#w-prompt", "20분 걷고 1분 뒤에 주먹 쥐어줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".hand?.key === 'B6'")
    assert page.evaluate(diag + ".minute") == 21
    click("region-state")
    assert page.url == base + "#world" and data() is None
    assert page.evaluate(diag + ".minute") == 21
    assert requests == []
    assert not any(event.is_set() for event in started.values())


def test_whole_body_heat_uses_the_day_and_keeps_its_study_clock_separate_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/thermal", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-thermal[data-compact=false] #wht-site:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def read():
        return page.evaluate(api)

    def thermal():
        return read()["thermal"]

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    original = page.text_content("#w-events")
    first = thermal()
    assert first["site"] == 2 and first["mode"] == "layers" and read()["columns"] == 2
    assert first["values"] == pytest.approx([32.11249, 36.71688], abs=1e-4)
    assert page.locator('#w-thermal a[href="./research/thermal.html"]').is_visible()
    assert page.locator('#w-regions [aria-pressed=true]').get_attribute("data-w") == "region-thermal"
    # Pick an unlabelled mesh point from the left leg under a projected guide.
    marker = page.locator("#wht-line2 circle").bounding_box()
    page.mouse.click(marker["x"] + marker["width"] / 2, marker["y"] + marker["height"] / 2)
    assert thermal()["site"] == 12
    click("ht-ref-0")
    assert thermal()["site"] == 1
    page.select_option("#wht-site", "2")
    assert first["values"] == thermal()["values"]
    click("ht-play")
    page.wait_for_function(api + ".thermal.phase !== 12")
    click("ht-play")
    assert thermal()["anchor"] != first["anchor"] and read()["minute"] == 45
    assert first["values"] == thermal()["values"]
    box = page.locator("#w-surface").bounding_box()
    for side in (1, 0):
        x = box["x"] + box["width"] * (0.25 + side / 2)
        y = box["y"] + box["height"] * 0.37
        yaw = thermal()["yaw"]
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x - 32, y + 7)
        page.mouse.up()
        assert (thermal()["yaw"] != yaw) == (side == 0)
    click("ht-mode-vessels")
    click("ht-change")
    assert thermal()["delta"]
    page.fill("#wht-seek", "0")
    assert thermal()["values"] == [0, 0]
    click("ht-mode-exchange")
    assert thermal()["blocked"] == "start"
    page.fill("#wht-seek", "45")
    assert thermal()["values"][0] > 0 and not thermal()["blocked"]
    click("ht-mode-fan")
    assert page.url == base + "#world/thermal/fan"
    assert thermal()["site"] == 1 and thermal()["values"][0]-thermal()["values"][1] > 1
    page.select_option("#wht-site", "2")
    assert thermal()["region"] == 1
    chest = thermal()["values"]
    page.select_option("#wht-scope", "-1")
    assert thermal()["region"] == -1 and thermal()["values"][1] < chest[1]
    assert thermal()["values"][0] == chest[0]
    click("ht-pulse")
    assert read()["minute"] == 50 and thermal()["fans"]["at"] == 45
    click("ht-mode-records")
    assert page.url == base + "#world/thermal/records"
    assert thermal()["values"] == [-1.4923, -0.2719]
    page.select_option("#wht-hypothesis", "collar")
    assert thermal()["values"] == [-1.4923, -1.7276]
    click("ht-next")
    assert thermal()["study"]["minute"] == 50
    page.select_option("#wht-room", "1 Cool")
    assert thermal()["site"] == 2 and thermal()["study"]["n"] == 20
    page.fill("#wht-seek", "18")
    assert thermal()["study"]["minute"] == 120 and read()["minute"] == 50
    assert page.text_content("#w-events") == original
    click("ht-mode-layers")
    page.fill("#wht-seek", "45")
    click("ht-configure")
    page.select_option("#wht-sex", "female")
    page.select_option("#wht-fat", "25")
    assert thermal()["values"] != first["values"]
    click("ht-climate")
    page.fill("#wht-degrees", "29.5")
    page.fill("#wht-duration", "18")
    for w, h in [(320, 586), (390, 844), (441, 308), (568, 320), (980, 720), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function(api + f".columns === {1 if h <= 320 else 2}")
        page.wait_for_function("""() => {
            const el=[...document.querySelectorAll('#w-thermal :is(input,button,a,select)')]
              .filter(e=>e.offsetWidth);
            const nav=document.querySelector('#w-regions').getBoundingClientRect();
            const d=document.querySelector('#wht-dock');
            return el.length>=12 && d.scrollWidth<=d.clientWidth+1 && el.every(e=>{
              const r=e.getBoundingClientRect();
              return r.left>=0 && r.right<=innerWidth && r.bottom<=nav.top &&
                [.25,.5,.75].every(t=>e.contains(document.elementFromPoint(r.x+r.width/2,r.top+r.height*t)));
            });
        }""")
        if h <= 320:
            click("ht-side")
            assert page.locator("#wht-last").is_visible()
            click("ht-side")
    click("ht-apply")
    assert read()["minute"] == 63 and thermal()["appended"]
    assert thermal()["budget"]["room"]["temperature"] == 29.5
    click("ht-climate")
    assert not thermal()["appended"] and read()["minute"] == 45
    assert page.text_content("#w-events") == original
    click("region-state")
    assert read()["thermal"] is None
    page.fill("#w-prompt", "기온 32도 습도 60% 30분, 피부 온도 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".thermal?.minute === 30")
    room = thermal()["budget"]["room"]
    assert room["humidity"] == 60 and room["temperature"] == 32
    assert page.url == base + "#world/thermal"
    click("region-chest")
    assert read()["thermal"] is None and read()["minute"] == 30
    assert not read()["shaderErrors"]
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_sweat_tracks_skin_and_separates_patch_calibration_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/thermal/sweat", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wht-skin:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def heat():
        return page.evaluate(api + ".thermal")

    def tap(key):
        page.locator(f'#w-thermal [data-w="ht-{key}"]:visible').click()

    def sample():
        return heat()["sweat"]

    def patch():
        return sample()["patch"]

    first = page.text_content("#w-events")
    assert heat()["mode"] == "sweat" and heat()["site"] == 3
    assert sample()["demand"] == 0 and sample()["total"]["reference"] > 0
    assert page.locator('#w-thermal a[href="./research/scapula.html"]').is_visible()
    tap("g-peak")
    assert heat()["minute"] == 61 and sample()["demand"] > 0
    page.fill("#wht-seek", "45")
    tap("climate")
    for key, value in [("degrees", "33"), ("rh", "70"), ("velocity", "0.2"), ("duration", "15")]:
        page.fill("#wht-" + key, value)
    tap("apply")
    assert heat()["appended"] and heat()["minute"] == 60
    demand, limit = heat()["values"]
    assert demand == pytest.approx(0.357245, abs=1e-5)
    assert demand > limit > 0 and sample()["effective"] == pytest.approx(limit)
    total = sample()["total"]
    assert total["liquid"] > total["sweat"]
    tap("play")
    page.wait_for_function(api + ".thermal.sweat.time > 0")
    tap("play")
    assert sample()["total"] == total and heat()["minute"] == 60
    tap("g-detail1")
    page.focus("#wht-skin")
    yaw = sample()["yaw"]
    page.press("#wht-skin", "ArrowLeft")
    assert sample()["yaw"] < yaw and heat()["minute"] == 60
    tap("g-layer2")
    tap("g-detail3")
    assert sample()["layer"] == 2 and sample()["detail"] == 3
    page.select_option("#wht-site", "12")
    assert 0 < sample()["effective"] == sample()["demand"] < heat()["values"][1]
    assert sample()["total"] == total
    tap("g-patch")
    assert page.url == base + "#world/thermal/patch"
    assert patch()["people"] == 9 and patch()["stage"] == 3
    assert patch()["mean"] == pytest.approx(2.2343434)
    assert patch()["spots"] == pytest.approx(6948.22222)
    assert heat()["values"] == [None, None]
    for i in (0, 1):
        assert len(page.get_attribute("#wht-perimeter" + str(i), "d")) > 100
    tap("lab-stage1")
    assert patch()["mean"] == pytest.approx(1.0464646)
    tap("lab-fit")
    page.fill("#wht-low", "1.85")
    assert patch()["estimates"] == pytest.approx([2.3671717, 2.8843434])
    tap("lab-slope")
    assert patch()["learned"] and patch()["estimates"][1] > 3.2
    assert heat()["minute"] == 60 and heat().get("budget") is None
    page.set_viewport_size({"width": 390, "height": 844})
    tap("lab-close")
    assert page.url == base + "#world/thermal/sweat"
    assert heat()["site"] == 12 and sample()["total"] == total and sample()["layer"] == 2
    tap("g-reset")
    assert sample()["layer"] == 0 and sample()["detail"] == 0
    tap("climate")
    assert page.text_content("#w-events") == first and heat()["minute"] == 45
    for w, h in [(320, 586), (441, 308), (390, 844), (980, 720), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("""() => {
            const frame = document.querySelector('#wht-skin');
            const dock = document.querySelector('#wht-dock');
            const controls = [...document.querySelectorAll('#w-thermal :is(button,a,select,input)')]
                .filter(e => e.offsetWidth);
            return frame.clientWidth > 100 && frame.clientHeight > 40 &&
                dock.scrollWidth <= dock.clientWidth + 1 && controls.length > 15 &&
                controls.every(e => {
                    const b = e.getBoundingClientRect();
                    return b.left >= 0 && b.right <= innerWidth &&
                        e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
                });
        }""")
    page.fill("#wht-seek", "0")
    assert heat()["blocked"] == "start" and sample()["total"] is None
    tap("mode-layers")
    assert page.evaluate(api + ".columns") == 2
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_response_replays_inputs_at_one_clock_and_keeps_the_void_sample_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/response", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wrx-factor:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def response():
        return page.evaluate(api + ".response")

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def say(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    original = page.text_content("#w-events")
    body = response()
    assert body["progress"] == {"ready": True, "done": 4, "total": 4}
    assert body["minute"] == 45 and body["track"] and body["key"] == "glucose"
    assert not body["grouped"] and not body["extrapolated"] and body["count"] == 2
    result = body["values"]
    assert result["actual"] == pytest.approx(119.21, abs=0.01)
    meal, walk = result["parts"]
    assert meal["share"] > 0 > walk["share"]
    assert result["delta"] == pytest.approx(meal["share"] + walk["share"])
    assert walk["removal"] < walk["share"] < walk["alone"]
    assert page.locator("#wrx-key option").count() == 22
    tap("rx-part-1")
    assert response()["values"]["change"] == walk["share"]
    assert page.input_value("#wrx-factor") == "1"
    tap("rx-anatomy")
    before = response()
    assert before["natural"] and page.locator("#wrx-scale").is_hidden()
    tap("locale")
    assert response() == before
    assert page.text_content('[data-w="rx-anatomy"]') == "Anatomy"
    tap("locale")
    tap("rx-signals")
    assert response()["values"] == before["values"]
    tap("rx-motion")
    page.wait_for_function(api + ".response.phase !== 16")
    tap("rx-motion")
    assert response()["minute"] == 45 and not response()["playing"]
    tap("rx-peak")
    assert response()["minute"] == before["peak"] == 56
    assert page.input_value("#wrx-seek") == "56"
    tap("rx-focus")
    assert response()["focus"] and page.locator("#wrx-pins").is_hidden()
    page.select_option("#wrx-key", "insulin")
    assert response()["marker"] != before["marker"]
    tap("rx-focus")
    tap("rx-pin-3")
    assert response()["key"] == "hr" and response()["index"] == 1
    page.select_option("#wrx-key", "glucose")
    with page.expect_download() as saved:
        tap("rx-csv")
    with saved.value.path().open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 722 and all(r["source"] == "simulation" for r in rows)
    assert rows[91]["type"] == "activity" and rows[91]["minute"] == "45"
    assert float(rows[91]["share"]) == pytest.approx(walk["share"])
    assert page.text_content("#w-events") == original
    tap("rx-close")
    assert not response() and page.evaluate(api + ".minute") == 56
    tap("rx-open")
    assert response()["minute"] == 56 and response()["index"] == -1
    say("초코파이 한 상자 먹고 한 시간 뒤에 소변, 몸의 반응 보여줘")
    body = response()
    assert body["minute"] == 80 and body["key"] == "concentration"
    assert body["extrapolated"] and page.locator("#wrx-warning").is_visible()
    assert body["values"]["actual"] == pytest.approx(5.975, abs=0.001)
    assert body["values"]["parts"][1]["share"] == 0
    assert body["bladder"] == pytest.approx(164)
    assert "164.0 mL" in page.text_content(".wrx-sample")
    assert "0.00598% w/v" in page.text_content(".wrx-sample")
    assert "0.00598% w/v" in page.text_content("#wrx-note")
    for w, h in [(320, 586), (390, 844), (635, 360), (963, 720)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("""() => {
          const root = document.getElementById("w-rx");
          return __HWM_STUDIO_API__.world.diagnostics().response.frame.width === root.clientWidth;
        }""")
        for selector in ("#wrx-factor", "#wrx-key", "[data-w=rx-detail]", "[data-w=rx-close]"):
            page.locator(selector).click(trial=True, timeout=5000)
        if page.locator("#wrx-seek").is_visible():
            page.locator("#wrx-seek").click(trial=True, timeout=5000)
        assert page.locator("#wrx-note").is_visible()
    page.select_option("#wrx-key", "bladder")
    assert response()["values"]["actual"] == 0 and response()["bladder"] == 0
    tap("rx-detail")
    assert not response() and page.evaluate(api + ".minute") == 80
    assert page.evaluate(api + ".tract") and page.locator("#w-responseBoard").is_hidden()
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_world_readings_scrub_one_day_and_reconcile_void_pools_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-readout:visible")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics()"

    def readings():
        return page.locator("#w-pins [data-w-spark]").evaluate_all(
            "arr=>Object.fromEntries(arr.map(e=>[e.dataset.wSpark,e.valueAsNumber]))"
        )

    def open_detail(key, site, channel):
        page.locator(f'#w-pins a[data-reading="{key}"]').click()
        page.wait_for_function(api + ".depth?.key === " + repr(site))
        assert page.url == base + "#world/depth/" + site
        view = page.evaluate(api + ".depth")
        assert view["live"]["key"] == channel
        assert view["minute"] == 80 and page.text_content("#w-events") == entered
        return view["live"]

    def clear_head():
        return page.evaluate("""() => {
          const f=document.querySelector('#w-surface').getBoundingClientRect()
          const x=f.left+f.width/2
          const half=Math.min(f.width/.795,f.height/1.825)*.10
          return [...document.querySelectorAll('.w-stage-top button')].every(e=>{
            const b=e.getBoundingClientRect()
            return !b.width || b.right<=x-half || b.left>=x+half
          })
        }""")

    def close():
        page.locator("[data-w=dp-close]:visible").first.click()
        page.wait_for_selector("#w-readout:visible")
        assert page.evaluate(api + ".minute") == 80

    assert readings() == {"hr": 45, "breaths": 45, "glucose": 45, "oxygen": 45}
    assert clear_head() and page.locator("#w-readout option").count() == 10
    pulse = page.locator('#w-pins [data-w-spark="hr"]')
    pulse.press("ArrowRight")
    assert set(readings().values()) == {46}
    assert "08:46" in pulse.get_attribute("aria-valuetext")
    page.locator('#w-pins [data-w-spark="glucose"]').click()
    assert abs(page.evaluate(api + ".minute") - 180) <= 3
    assert len(set(readings().values())) == 1
    pulse.press("Home")
    assert set(readings().values()) == {0}
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 배뇨 지표 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".minute===80")
    entered = page.text_content("#w-events")
    assert readings() == {"bladder": 80, "glucoseLoss": 80, "diuresis": 80, "voided": 80}
    page.locator(".w-void-balance summary").click()
    assert page.inner_text('[data-budget=formed] td:last-child') == "5.894"
    assert page.inner_text('[data-budget=released] td:last-child') == "9.800"
    assert page.inner_text('[data-budget=transit] td:last-child') == "0.255"
    sample = open_detail("voided", "FJ3149", "voided")
    assert sample["current"] == pytest.approx(164) and sample["prior"] == 0
    assert sample["scope"] == "voids_total"
    page.locator("[data-w=dp-pre]:visible").first.click()
    assert page.evaluate(api + ".depth.live.current") == 0
    close()
    renal = open_detail("glucoseLoss", "FJ3145", "glucoseLoss")
    assert renal["scope"] == "kidneys_total" and renal["current"] == pytest.approx(5.8940106126)
    close()
    page.select_option("#w-readout", "metabolism")
    assert readings() == {"glucose": 80, "insulin": 80, "gut": 80, "glucoseLoss": 80}
    assert open_detail("insulin", "FJ2629", "insulin")["scope"] == "whole_body"
    close()
    assert page.input_value("#w-readout") == "metabolism"
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_function("document.querySelector('#w-surface').offsetWidth<=390")
    assert clear_head()
    page.select_option("#w-readout", "urine")
    assert open_detail("bladder", "FJ3149", "stored")["current"] == 0
    close()
    page.set_viewport_size({"width": 480, "height": 320})
    page.locator('[data-w="locale"]:visible').first.click()
    page.wait_for_selector('[data-w="natural"][aria-label="Anatomy"]:visible')
    assert clear_head() and page.evaluate(api + ".minute") == 80
    assert page.locator(".w-specimen-grid:visible small").evaluate_all("""labels => {
      const rows=labels.map(e=>e.getBoundingClientRect().top)
      return labels.length === 4 && rows[0] === rows[1] && rows[1] < rows[2] && rows[2] === rows[3]
        && labels.every(e=>e.clientWidth >= e.scrollWidth)
    }""")
    assert not requests


def test_world_motion_reuses_the_same_day_clock_on_each_layer(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1280, "height": 820})
    page.goto(base + "#world/motion", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-move:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".liveMotion?.posed")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def view():
        return page.evaluate(api + ".liveMotion")

    def tap(k):
        page.locator(f'#hwm-world [data-w="{k}"]:visible').first.click()

    def seek(selector, value):
        page.locator(selector).evaluate(
            "(el,v)=>{el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    first = view()
    assert not first["motion"] and first["layer"] == "state"
    assert first["seconds"] == first["range"]["zero"] - 6
    tap("mv-layer-muscle")
    assert view()["state"] == first["state"]
    assert page.locator("#wmv-bars>div").count() == len(view()["channels"]) == 8
    tap("mv-metric-breaths")
    assert view()["signal"] == "breaths"
    page.select_option("#wmv-signal", "stroke")
    assert view()["signal"] == "stroke"
    tap("mv-back")
    assert page.url == base + "#world"
    seek("#w-position", 45)
    tap("mv-here")
    assert view()["seconds"] == 2700 and view()["activity"] == "walk"
    tap("mv-back")
    seek("#w-position", 3)
    tap("mv-here")
    assert view()["seconds"] == 180 and view()["index"] is None and not view()["posed"]
    tap("mv-back")
    page.fill("#w-prompt", "시속 5km로 5분 걷고 10분 뒤 3분 달리고 전신 움직임 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".liveMotion?.activity === 'run'")
    assert page.url == base + "#world/motion"
    assert not view()["channels"] and view()["range"]["zero"] == 18 * 60
    page.select_option("#wmv-bout", "0")
    assert view()["seconds"] == 294 and view()["activity"] == "walk"
    seek("#wmv-graph", 299.4)
    assert view()["transition"] == "stop" and view()["posed"] and not view()["channels"]
    tap("play")
    page.wait_for_function(api + ".minute >= 5")
    if page.evaluate(api + ".backend") in {"Canvas 2D", "WebGL 2 · software"}:
        page.wait_for_function(api + ".liveMotion.pipeline?.presented > 0")
        assert not view()["pipeline"]["disabled"]
    tap("mv-play")
    assert view()["pipeline"] is None
    assert not view()["motion"] and not view()["posed"]
    tap("mv-at-60")
    assert view()["state"]["hr"] == pytest.approx(77.826049670609)
    assert view()["state"]["breaths"] < 18 and view()["state"]["cadence"] == 0
    assert page.evaluate(api + ".minute") == 6
    assert page.inner_text("#wmv-total-airL") == "17.15 L"
    tap("mv-layer-chest")
    tap("mv-speed")
    tap("locale")
    page.wait_for_function(api + ".liveMotion?.layer === 'chest'")
    assert view()["seconds"] == 360 and view()["speed"] == 4 and not view()["motion"]
    assert "Heart rate" in page.inner_text("#w-move")
    seek("#w-position", 16)
    assert view()["seconds"] == 960 and view()["activity"] == "run" and view()["index"] is None
    page.select_option("#wmv-bout", "0")
    tap("mv-layer-state")
    for w, h in [(320, 640), (390, 844), (480, 320)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("document.querySelector('#w-move').clientWidth < 500")
        page.wait_for_function("document.querySelector('#wmv-field').offsetHeight > 64")
        assert page.locator("#w-move").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        for key in ("mv-play", "mv-layer-muscle", "mv-fit"):
            assert page.locator(f'[data-w="{key}"]').is_visible()
        assert page.locator(".wmv-oxygen button").evaluate(
            "e=>e.ariaLabel.includes('Oxygen uptake') && e.scrollWidth <= e.clientWidth+1"
        )
    tap("mv-layer-muscle")
    assert page.locator("#wmv-layers [aria-pressed=true] b:visible").inner_text() == "Muscles"
    assert page.locator("#wmv-layers button:visible").evaluate_all(
        """items => items.every(e => {
          const r=e.getBoundingClientRect(), p=e.parentNode.getBoundingClientRect()
          return e.ariaLabel && r.width>=23.9 && r.height>=24 && r.left>=p.left-1 && r.right<=p.right+1
        })"""
    )
    tap("mv-layer-state")
    page.set_viewport_size({"width": 768, "height": 963})
    assert page.locator(".wmv-top>b").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 1280, "height": 820})
    tap("mv-compare")
    assert page.url == base + "#world/recovery" and page.evaluate(api + ".recovery.event") == 0
    tap("rt-back")
    tap("mv-event-1")
    assert view()["activity"] == "run"
    tap("mv-at-0")
    tap("mv-back")
    assert page.evaluate(api + ".minute") == 18
    assert not [url for url in requests if not url.startswith(f"blob:{base}")]


def test_world_layers_move_the_divider_and_follow_a_selected_structure(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    url = base + "#world/motion/layers"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    api = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    page.wait_for_function(api + "?.split?.first")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def live():
        return page.evaluate(api)

    def split():
        return live()["split"]

    def tap(k):
        page.locator(f'#hwm-world [data-w="mv-{k}"]:visible').first.click()

    original = live()["state"]
    assert split() == {"first": "muscle", "second": "skeleton", "at": 0.5, "axis": "x", "pin": None}
    handle = page.locator("#wmv-split-0")
    grip = handle.locator("span").bounding_box()
    x = grip["x"] + grip["width"] / 2
    y = grip["y"] + grip["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 39, y, steps=3)
    page.mouse.up()
    assert 0.53 < split()["at"] < 0.58
    handle.press("Home")
    assert split()["at"] == 0
    handle.press("End")
    assert split()["at"] == 1
    tap("split-center")
    assert split()["at"] == 0.5 and live()["state"] == original
    field = page.locator("#wmv-field").bounding_box()
    page.mouse.click(field["x"] + field["width"] / 2 - 31, field["y"] + 0.29 * field["height"])
    page.wait_for_selector("#wms-pin:visible")
    chosen = split()["pin"]
    assert chosen["layer"] == 1 and not chosen["follow"]
    assert chosen["ko"] in page.locator("#wms-pin").inner_text()
    tap("split-focus")
    tap("duo")
    tap("duo-at-run")
    assert page.url == base + "#world/motion/compare/layers"
    tap("at-0")
    assert live()["seconds"] == 3600
    assert split()["pin"] == {**chosen, "follow": True}
    tap("split-clear")
    assert split()["pin"] is None
    tap("split-swap")
    assert split()["first"] == "skeleton"
    page.select_option("#wmv-split-second", "circulation")
    tap("split-axis")
    second = page.locator("#wmv-split-1")
    second.press("Shift+ArrowDown")
    assert split()["axis"] == "y" and split()["at"] == 0.6
    assert handle.get_attribute("aria-valuenow") == "60"
    assert second.get_attribute("aria-orientation") == "vertical"
    page.set_viewport_size({"width": 320, "height": 712})
    assert page.locator("#wms-tools").evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.clientWidth>0")
    tap("duo")
    assert page.url == url and split()["second"] == "circulation"
    tap("split-off")
    assert page.url == base + "#world/motion" and split() is None
    tap("back")
    if not page.locator("#w-prompt").is_visible():
        page.locator('#hwm-world [data-w="tab-entry"]:visible').first.click()
    page.fill("#w-prompt", "시속 5km로 5분 걷고 근육과 뼈 비교해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wms-lines:visible")
    assert live()["seconds"] == 294 and split()["at"] == 0.5
    assert not [u for u in requests if not u.startswith(f"blob:{base}")]


def test_world_finds_and_isolates_anatomy_without_resetting_the_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    pair = base + "#world/motion/compare/layers"
    page.goto(pair + "/FJ3147", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    api = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    page.wait_for_function(api + "?.split?.pin?.key === 'FJ3147'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def live():
        return page.evaluate(api)

    def pin():
        return live()["split"]["pin"]

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-{key}"]:visible').first.click()

    assert page.url == pair + "/FJ3147"
    assert pin()["side"] == "first" and pin()["follow"]
    tap("duo-at-run")
    before = live()["comparison"]
    tap("split-swap")
    assert pin()["side"] == "second"
    page.locator("#wmv-split-1").press("Home")
    assert live()["split"]["at"] == 0
    tap("split-solo")
    assert pin()["side"] is None
    tap("split-find")
    query = page.locator("#wms-query")
    query.fill("missing structure")
    assert page.locator("#wms-hits [role=option]").count() == 0
    query.press("Escape")
    assert query.is_hidden() and pin()["key"] == "FJ3147"
    tap("split-find")
    query.fill("FMA13884")
    query.press("Enter")
    assert pin()["key"] == "FJ2428"
    assert page.url == pair + "/FJ2428"
    assert live()["comparison"] == before
    page.set_viewport_size({"width": 320, "height": 712})
    tap("split-find")
    query.fill("홍채")
    query.press("ArrowDown")
    query.press("Enter")
    assert pin()["key"] == "FJ1348" and "홍채" in pin()["ko"]
    assert live()["comparison"] == before
    for sel in (".wmv-top", "#wms-tools"):
        assert page.locator(sel).evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.clientWidth>0")
    tap("split-clear")
    assert page.url == pair and pin() is None
    page.set_viewport_size({"width": 1472, "height": 942})
    tap("back")
    page.fill("#w-prompt", "시속 5km로 5분 걷고 두 전신에서 오른쪽 대퇴골을 따라가 줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + "?.split?.pin?.key === 'FJ3365'")
    assert page.url == pair + "/FJ3365"
    assert live()["seconds"] == 294
    assert live()["comparison"]["option"] == {"kind": "walk", "amount": 3.5}
    assert not [u for u in requests if not u.startswith(f"blob:{base}")]


def test_world_adds_walks_to_a_custom_day_and_preserves_the_sample_on_both_bodies(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    url = base + "#world/motion/compare/day"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wwd-card:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    clock = api + ".liveMotion"
    args = clock + ".comparison.breaks"
    assert page.evaluate(args + ".day")
    assert not page.locator('#wcmp-board rect[width="NaN"]').count()
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def levels():
        return tuple(page.locator("#wwd-" + key).inner_text() for key in ("a", "b"))

    tap("walk-day-example")
    assert "초코파이 한 상자" in page.input_value("#w-prompt")
    assert page.evaluate(args + ".samples") == []
    page.press("#w-prompt", "Enter")
    page.wait_for_function(args + ".samples[0]===80")
    initial = page.evaluate(args)
    assert initial["count"] == 11 and initial["skipped"] == []
    assert initial["options"]["speed"] == 4 and initial["options"]["grade"] == 0
    assert levels() == ("5.98", "5.29")
    assert "160 g" in page.inner_text("#wwd-limit")
    assert "0.005975" in page.inner_text("#wwd-table")
    assert page.locator("#wmb-observed").is_hidden()
    assert page.locator("#wmv-break-num-carbs").is_hidden()
    tap("mv-duo-day-jump")
    assert page.evaluate(clock + ".seconds") == 4800
    with page.expect_download() as download:
        tap("mv-duo-day-sample-csv")
    with download.value.path().open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert [r["condition"] for r in rows] == ["original", "added_walks"]
    assert [r["added_walks_before_void"] for r in rows] == ["0", "2"]
    assert all(r["source"] == "simulation" for r in rows)
    assert float(rows[1]["glucose_mg"]) == pytest.approx(8.669250485)
    assert float(rows[1]["first_meal_label_mg"]) == pytest.approx(3.024187499)
    page.select_option("#wmv-break-anchor", "80")
    assert page.evaluate(args + ".count") == 9 and levels() == ("5.98", "5.98")
    page.select_option("#wmv-break-anchor", "0")
    for minute, values in ((79, ("5.97", "5.28")), (80, ("5.98", "5.29")), (81, ("6.49", "6.47"))):
        page.locator("#wmv-break-read").evaluate(
            "(e,t)=>{e.value=String(t);e.dispatchEvent(new Event('input',{bubbles:true}))}", minute
        )
        assert page.evaluate(clock + ".seconds") == 60 * minute
        assert levels() == values and page.input_value("#wmv-break-sample") == "live"
    edit = page.locator("#wmv-break-num-interval")
    edit.fill("40")
    edit.press("Enter")
    assert page.evaluate(args + ".skipped") == [{"at": 80, "kind": "void"}]
    page.set_viewport_size({"width": 320, "height": 740})
    for selector in ("#wmb-header", "#wcmp-panels", "#wmb-board", "#wwd-card", "#wwd-table"):
        assert page.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.clientWidth>0")
    page.set_viewport_size({"width": 1472, "height": 942})
    page.evaluate("location.hash='world/motion/compare/day/layers/FJ3147'")
    page.wait_for_function(clock + ".split?.pin?.key==='FJ3147'")
    assert page.evaluate(args + ".options.interval") == 40
    tap("mv-duo-break-return")
    assert page.evaluate(api + ".minute") == 80
    assert page.locator("#wwd-card").is_hidden()
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_world_pairs_the_bladder_at_the_same_minute_and_exports_frozen_void_frames(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    url = base + "#world/motion/compare/day"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wwd-card:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    clock = api + ".liveMotion"
    args = clock + ".comparison.breaks"
    assert page.evaluate(args + ".day")
    assert not page.locator('#wcmp-board rect[width="NaN"]').count()
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    state = clock + ".urinary"
    tap("walk-day-example")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(args + ".samples[0]===80")
    tap("mv-layer-tract")
    assert page.url == url + "/tract"
    page.locator("#wmv-tract [data-w=mv-drain-begin]").click()
    page.wait_for_selector("#wmv-drain:visible")
    page.locator("#wmv-drain").evaluate(
        "(e)=>{e.value='8';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_function(state + ".elapsed===8")
    assert page.url == url + "/bladder"
    assert not page.evaluate(clock + ".motion")
    assert page.evaluate(clock + ".seconds") == 4800
    replay = page.evaluate(state)
    assert replay["cut"] and replay["playingTime"] and not replay["outside"]
    assert replay["choices"] == [80]
    assert replay["duration"] == pytest.approx(16.168520768)
    assert [r["left"] for r in replay["rows"]] == pytest.approx([72.643294214] * 2)
    assert [r["mass"] for r in replay["rows"]] == pytest.approx([4.340677685, 3.840017766])
    assert "0.953 mg/s" in page.inner_text("#wdr-out-a")
    assert "0.843 mg/s" in page.inner_text("#wdr-out-b")
    tap("mv-drain-rate")
    assert "15.9 mL/s" in page.inner_text("#wdr-out-b")
    assert page.evaluate(state + ".elapsed") == 8
    tap("mv-drain-tract")
    assert page.url == url + "/tract"
    assert not page.evaluate(state + ".cut")
    tap("mv-drain-bladder")
    with page.expect_download() as download:
        tap("mv-drain-csv")
    with download.value.path().open(encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    assert all(r["source"] == "simulation" for r in rows)
    at8 = [r for r in rows if float(r["seconds"]) == 8]
    assert [r["side"] for r in at8] == ["A", "B"]
    for actual, expected in zip(at8, replay["rows"], strict=True):
        assert float(actual["remaining_ml"]) == pytest.approx(expected["left"])
        assert float(actual["voided_glucose_mg"]) == pytest.approx(expected["glucose"])
    assert rows[-1]["bladder_mg_dl"] == "" and rows[-1]["geometry_ml"] == "40"
    page.set_viewport_size({"width": 320, "height": 740})
    for selector in ("#wdr-info", "#wmv-tract", "#wmv-controls", "#wmv-layers"):
        assert page.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.clientWidth>0")
    page.set_viewport_size({"width": 1472, "height": 942})
    tap("mv-drain-end")
    page.wait_for_selector("#wmv-second:visible")
    assert not page.evaluate(state + ".playingTime")
    assert page.evaluate(state + ".rows.map(r=>r.left)") == [0, 0]
    assert page.evaluate(clock + ".seconds") == 4800
    tap("mv-layer-state")
    assert page.url == url and page.locator("#wdr-info").is_hidden()
    page.evaluate("location.hash='world/motion/compare/day/bladder'")
    page.wait_for_function(state + "?.cut")
    assert not page.evaluate(state + ".playingTime")
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_world_compares_water_dilution_and_closes_the_water_budget_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    url = base + "#world/motion/compare/day"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wwd-card:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    clock = api + ".liveMotion"
    args = clock + ".comparison.breaks"
    assert page.evaluate(args + ".day")
    assert not page.locator('#wcmp-board rect[width="NaN"]').count()
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    tap("mv-duo-day-mode-water")
    tap("water-day-example")
    assert "물 400mL" in page.input_value("#w-prompt")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(args + ".drink?.at===20")
    assert page.evaluate(args + ".count") == 0
    assert page.evaluate(clock + ".seconds") == 4740
    assert page.input_value("#wmv-break-sample") == "80"
    assert page.inner_text("#wwd-a") == "5.98"
    assert page.inner_text("#wwd-b") == "3.56"
    assert "−2.41" in page.inner_text("#wwa-terms")
    assert "111.1" in page.inner_text("#wwa-voided")
    assert "400.0" in page.inner_text("#wwa-intake")
    assert page.locator("#wsip-card").is_visible()
    assert page.locator("#wmv-sip").is_hidden()
    tap("mv-sip-contact")
    sip = clock + ".sip"
    page.wait_for_function(sip + "?.active && " + sip + ".right?.contact===1")
    assert page.evaluate(sip + ".left") is None
    assert page.evaluate(sip + ".right.stage") == "sip"
    assert page.evaluate(sip + ".right.grip") == 1
    assert page.evaluate(clock + ".seconds") == pytest.approx(1203.4443)
    assert page.evaluate(args + ".samples") == [80]
    assert page.locator("#wmv-second").is_hidden()
    assert page.locator("#wmv-sip").is_visible()
    tap("mv-sip-zoom")
    assert page.evaluate(sip + ".detail")
    tap("mv-layer-skeleton")
    assert page.evaluate(sip + ".right.contact") == 1
    assert page.evaluate(clock + ".layer") == "skeleton"
    tap("mv-layer-state")
    tap("mv-sip-grasp")
    assert page.evaluate(sip + ".right.phase") == pytest.approx(0.17)
    tap("mv-sip-release")
    assert page.evaluate(sip + ".right.phase") == pytest.approx(0.71)
    tap("mv-sip-replay")
    page.locator("#wmv-sip").evaluate(
        "(e)=>{e.value='2.8';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert not page.evaluate(clock + ".motion")
    assert page.evaluate(sip + ".right.elapsed") == pytest.approx(2.8)
    assert page.evaluate(sip + ".right.stage") == "carry"
    tap("mv-sip-exit")
    assert not page.evaluate(sip + ".active")
    assert page.evaluate(clock + ".seconds") == pytest.approx(1202.8)
    assert page.locator("#wmv-second").is_visible()
    assert page.evaluate(args + ".drink.amount") == 400
    tap("mv-duo-day-drink")
    assert page.evaluate(clock + ".seconds") == 1200
    assert page.inner_text("#wwa-intake") == "0.0 mL"
    tap("mv-duo-day-before")
    assert page.evaluate(clock + ".seconds") == 4740
    assert page.inner_text("#wwa-intake") == "+400.0 mL"
    with page.expect_download() as download:
        tap("mv-duo-day-water-csv")
    with download.value.path().open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 3 * 361
    assert all(row["source"] == "simulation" for row in rows)
    at80 = rows[3 * 80 + 2]
    assert at80["condition"] == "B-A"
    assert float(at80["voided_ml"]) == pytest.approx(111.11943606)
    cols = ("gut", "retained", "sweat", "transit", "stored", "voided")
    assert sum(float(at80[c + "_ml"]) for c in cols) == pytest.approx(400)
    page.locator(".wwa-evidence summary").click()
    assert page.locator(".wwa-evidence tbody tr").count() == 3
    tap("water-studies")
    page.wait_for_selector("#w-dialog:visible")
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-dialog", state="hidden")
    page.locator("#wwd-card [data-w=mv-drain-begin]").click()
    page.wait_for_selector("#wmv-drain:visible")
    page.locator("#wmv-drain").evaluate(
        "(e)=>{e.value='18';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_function(clock + ".urinary.elapsed===18")
    remaining = page.evaluate(clock + ".urinary.rows.map(r=>r.left)")
    assert remaining[0] == 0 and 8 < remaining[1] < 9
    tap("mv-drain-end")
    tap("mv-duo-day-mode-both")
    assert page.evaluate(args + ".count") == 11
    assert page.inner_text("#wwd-b") == "3.26"
    amount = page.locator("#wmv-break-num-water")
    amount.fill("550")
    amount.press("Enter")
    assert page.evaluate(args + ".drink.amount") == 550
    minute = page.locator("#wmv-break-num-drinkAt")
    minute.fill("80")
    minute.press("Enter")
    assert page.evaluate(args + ".blocked") == "void"
    assert page.evaluate(args + ".drink") is None
    assert "5.29" in page.inner_text("#wwd-b")
    page.set_viewport_size({"width": 320, "height": 740})
    for selector in (".wwa-mobile", ".wwa-mobile .wwa-row >> nth=0", "#wwa-ledger", "#wwd-card"):
        assert page.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1 && e.clientWidth>0")
    minute = page.locator("#wmv-break-mini-drinkAt")
    minute.fill("20")
    minute.press("Enter")
    assert page.evaluate(args + ".drink.at") == 20
    tap("mv-duo-day-mode-walk")
    assert page.evaluate(args + ".drink") is None
    assert page.locator("#wsip-card").is_hidden()
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_bite_tracer_links_the_same_meal_time_and_void_in_both_schedules_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    day = base + "#world/motion/compare/day"
    route = day + "/digestion"
    page.goto(route, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wbt-overlay:visible")
    clock = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    trace = clock + ".trace"
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-bt-{key}"]:visible').first.click()

    assert page.locator("#wbt-select").is_hidden()
    assert page.locator("[data-w=mv-bt-void]").is_disabled()
    page.locator("#wbt-card [data-w=trace-day-example]").click()
    assert page.input_value("#w-prompt").endswith("첫 한입 몸속 경로 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(trace + "?.mapped && " + trace + ".minute===50")
    assert page.url == route
    tap("first-last")
    f = page.evaluate(trace)
    assert (f["a"], f["b"], f["peaks"]) == (0, 35, [1, 20])
    left, right = f["rows"]
    assert left["portions"][1] == pytest.approx(5.58634, abs=1e-5)
    assert right["portions"][1] > left["portions"][1]
    assert right["portions"][3] < left["portions"][3]
    assert page.inner_text("#wbt-table tbody tr:nth-child(2) td:first-of-type") == "5.586"
    tap("site-1")
    tap("peak-a")
    assert page.evaluate(trace + ".minute") == 59
    tap("peak-b")
    assert page.evaluate(trace + ".minute") == 73
    tap("zoom")
    tap("void")
    f = page.evaluate(trace)
    assert (f["minute"], f["site"], f["depth"]) == (80, 5, 2)
    left, right = f["rows"]
    assert left["scheduled"] and right["scheduled"] and left["stored"] == 0
    assert left["urine"]["mg"] == pytest.approx(right["urine"]["mg"])
    assert left["released"] > right["released"] > 0
    assert left["urine"]["ml"] < right["urine"]["ml"]
    assert "배뇨 검체" in page.inner_text("#wbt-urine")
    with page.expect_download() as saved:
        tap("csv")
    assert saved.value.suggested_filename == "meal-path-0-1-36.csv"
    with saved.value.path().open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 722
    for row, frame in zip(rows[160:162], (left, right), strict=True):
        assert row["minute"] == "80" and row["scheduled_void"] == "1"
        assert float(row["tagged_withdrawn_mg"]) == pytest.approx(frame["released"])
        assert float(row["sample_or_bladder_mg_dL"]) == pytest.approx(frame["urine"]["mgDl"])
        assert float(row["sample_or_bladder_pct_w_v"]) == pytest.approx(frame["urine"]["pct"])
        assert float(row["void_feasible_tag_high_mg"]) == pytest.approx(frame["limits"][1])
    amount = page.locator("#wmv-break-num-water")
    amount.fill("560")
    amount.press("Enter")
    page.wait_for_function(clock + ".comparison.breaks.drink.amount===560")
    updated = page.evaluate(trace)
    for key in ("a", "b", "minute", "site", "depth"):
        assert updated[key] == f[key]
    assert updated["rows"][1]["urine"]["ml"] > right["urine"]["ml"]
    tap("link")
    page.select_option("#wmv-bt-a", "17")
    assert page.evaluate(trace + ".b") == 17
    tap("later")
    assert page.evaluate(trace + ".minute") == 50
    page.locator("#wmv-bt-minute").press("ArrowLeft")
    page.wait_for_function(trace + ".minute===49")
    tap("natural")
    page.locator("#hwm-world [data-w=locale]:visible").first.click()
    page.wait_for_function(trace + "?.natural && " + trace + ".minute===49")
    assert "Bite 18/36" in page.inner_text("#wcmp-a-title")
    for width, height in [(390, 844), (320, 680), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        tap("site-2")
        for sel in ("#w-move", "#wbt-tools", "#wbt-actions", "#wbt-labels", "#wmv-controls"):
            assert page.locator(sel).evaluate("e=>e.clientWidth>0 && e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 1472, "height": 942})
    tap("mouth")
    page.wait_for_function(clock + ".bite?.active")
    assert page.evaluate(clock + ".bite.i") == 17
    tap("open")
    page.wait_for_function(trace + "?.a===17")
    tap("leave")
    assert page.url == day
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_meal_tempo_compares_both_clocks_and_exports_timed_samples_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1502, "height": 948})
    route = base + "#world/motion/compare/day/tempo"
    page.goto(route, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wtm-box:visible")
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)
    live = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    tempo = live + ".tempo"

    def tap(key):
        page.locator(f'#wtm-box [data-w="mv-tm-{key}"]').click()

    def example(key, second):
        page.locator(f'#wtm-box [data-w="{key}-day-example"]').click()
        assert page.input_value("#w-prompt").endswith(f"{second}분 비교해줘")
        page.press("#w-prompt", "Enter")
        page.wait_for_function(f"{tempo}?.second==={second} && {tempo}.now?.minute===30")

    assert page.locator("#wtm-specimen").is_hidden()
    example("twopies", 20)
    assert page.url == route
    d = page.evaluate(tempo)
    assert [row["minute"] for row in d["after"]] == [35, 50]
    assert d["now"]["since"] == [25, 10]
    assert d["now"]["delta"] < -7
    assert d["now"]["sensorDelta"] == pytest.approx(-1.431629, abs=1e-5)
    assert d["change"] == [46, 47] and d["sensorChange"] == [35, 40]
    assert "−7.4" in page.inner_text("#wtm-values")
    for key, at in (("post-a", 35), ("post-b", 50), ("change", 47), ("60", 60)):
        tap(key)
        page.wait_for_function(f"{live}.trace?.minute==={at}")
    assert page.evaluate(tempo + ".now.delta") > 3
    tap("swap")
    page.wait_for_function(tempo + ".first===20 && " + tempo + ".now.delta<0")
    tap("match")
    page.wait_for_function(tempo + ".second===20 && " + tempo + ".now.delta===0")
    assert page.locator("[data-w=mv-tm-change]").is_disabled()
    second = page.locator("#wmv-tm-second")
    for value in ["12", "66", "1.5", ""]:
        second.fill(value)
        second.press("Enter")
        assert second.input_value() == "12"
    page.locator("#wmv-tm-minute").press("ArrowRight")
    page.wait_for_function(live + ".trace?.minute===61")
    assert page.evaluate(tempo + ".now.cgm") is None
    example("piebox", 40)
    assert page.evaluate(tempo + ".reason") == "limit"
    assert "학습 식사량 범위 밖" in page.inner_text("#wtm-status")
    tap("sample")
    page.wait_for_function(live + ".trace?.site===5 && " + live + ".trace.minute===80")
    a, b = page.evaluate(tempo + ".now.sample.values")
    assert a["ml"] == pytest.approx(b["ml"])
    assert a["mg"] > b["mg"] > 0
    assert f"{a['pct']:.5f}%" in page.inner_text("#wtm-percent")
    with page.expect_download() as data:
        tap("csv")
    assert data.value.suggested_filename == "meal-tempo-0-20-40.csv"
    rows = list(csv.DictReader(data.value.path().read_text().splitlines()))
    assert rows[79]["a_sample_mg_dL"] == ""
    assert rows[80]["trained_unavailable"] == "limit"
    assert float(rows[80]["b_sample_percent_w_v"]) == pytest.approx(b["pct"])
    assert rows[80]["from_finish_b_min"] == "40"
    page.locator("#hwm-world [data-w=locale]:visible").first.click()
    page.wait_for_function(tempo + "?.now?.minute===80")
    assert "CGM omitted" in page.inner_text("#wtm-status")
    for width, height in [(390, 844), (320, 680), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        for sel in ("#wtm-box", "#wtm-values", "#wmv-tm-first", "#wmv-tm-second", "#wtm-specimen"):
            assert page.locator(sel).evaluate("e=>e.clientWidth>0 && e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 1502, "height": 948})
    tap("leave")
    page.wait_for_selector("#wtm-box", state="hidden")
    page.locator("#wtm-entry button").click()
    page.wait_for_function(tempo + "?.second===40")
    page.locator("#hwm-world [data-w=mv-duo-day-mode-water]:visible").first.click()
    page.wait_for_selector("#wtm-box", state="hidden")
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_motion_inspection_uses_the_two_draw_scales_and_saves_the_paused_frame_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1476, "height": 984})
    route = base + "#world/motion/compare/day/bolus"
    page.goto(route, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wbp-actions:visible")
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)
    probe = "__HWM_STUDIO_API__.world.diagnostics()"
    live = probe + ".liveMotion"
    quality = live + ".inspection"

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-{key}"]:visible').first.click()

    tap("bp-half")
    tap("wide")
    page.wait_for_function("document.querySelector('#w-frame').clientWidth > 1300")
    low = page.evaluate(probe)
    assert not low["liveMotion"]["inspection"]["enabled"]
    assert page.locator("#wmv-scale-a").is_hidden()
    tap("hd")
    page.wait_for_selector("#wmv-scale-b:visible")
    d = page.evaluate(probe)
    frame = d["liveMotion"]["inspection"]["frame"]
    assert not d["liveMotion"]["motion"]
    assert (frame["width"], frame["height"]) == (d["w"], d["h"])
    assert d["w"] * d["h"] > 2 * low["w"] * low["h"]
    a, b = frame["bars"]
    assert a["mm"] / a["pixels"] > 2 * b["mm"] / b["pixels"]
    for key, bar in zip(("a", "b"), frame["bars"], strict=True):
        scale = page.locator("#wmv-scale-" + key)
        assert scale.inner_text() == bar["text"]
        assert scale.bounding_box()["width"] == pytest.approx(bar["pixels"], abs=0.1)
    with page.expect_download() as download:
        tap("png")
    assert re.fullmatch(r"body-\d{6}\.png", download.value.suggested_filename)
    data = download.value.path().read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    assert int.from_bytes(data[16:20], "big") == frame["width"]
    assert 500 < int.from_bytes(data[20:24], "big") < 3000 and len(data) > 50000
    assert page.evaluate(live + ".bite.passage") == low["liveMotion"]["bite"]["passage"]
    assert page.evaluate(live + ".seconds") == low["liveMotion"]["seconds"]
    tap("hd")
    assert page.locator("#wmv-scale-a").is_hidden()
    assert page.evaluate(quality + ".frame") is None
    assert page.evaluate(probe + ".w") == low["w"]
    for width, height in [(320, 680), (390, 844), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        assert page.locator("[data-w=mv-png]").is_visible()
        assert page.locator(".wmv-top").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    tap("wide")
    assert page.url == route
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_bite_passage_keeps_the_food_and_day_when_changing_the_transit_clock_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    day = base + "#world/motion/compare/day"
    route = day + "/bolus"
    page.goto(route, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wbp-actions:visible")
    live = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    bite = live + ".bite"
    passage = bite + ".passage"
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-bp-{key}"]:visible').first.click()

    assert page.evaluate(passage + ".sample.grams") is None
    assert page.inner_text("#wbp-card tbody tr:first-child td:last-child") == "—"
    page.locator("[data-w=bolus-day-example]").click()
    assert page.input_value("#w-prompt").endswith("첫 한입이 위로 내려가는 과정 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(passage + "?.sample?.grams === 13")
    state = page.evaluate(live)
    assert page.url == route
    assert state["bite"]["i"] == 0
    assert state["seconds"] == state["bite"]["passage"]["at"]
    assert state["comparison"]["breaks"]["drink"]["amount"] == 400
    tap("half")
    tr = page.evaluate(passage)
    assert tr["clock"] == pytest.approx(9.5559496367)
    assert tr["sample"]["inTube"] == pytest.approx(6.5)
    assert tr["sample"]["inStomach"] == pytest.approx(6.5)
    assert "6.50 g" in page.inner_text("#wbite-gap")
    tap("end")
    assert page.inner_text("#wbp-card tbody tr:last-child td:last-child") == "11.70"
    tap("zoom")
    assert page.evaluate(passage + ".zoom")
    page.select_option("#wmv-bp-q", "2")
    assert page.evaluate(passage + ".clock") == 16.7
    page.select_option("#wmv-bp-q", "0")
    assert page.evaluate(passage + ".clock") == 8
    page.locator("#wmv-bite").press("Home")
    page.wait_for_function(passage + ".clock===0")
    assert page.evaluate(passage + ".sample.inTube") == 13
    page.locator("#wmv-bite").press("End")
    page.wait_for_function(passage + ".clock===8")
    assert page.evaluate(live + ".seconds") == state["seconds"]
    with page.expect_download() as saved:
        tap("csv")
    assert saved.value.suggested_filename == "bolus-0-1-q1.csv"
    with saved.value.path().open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 801
    assert rows[-1]["portion_count"] == "36"
    assert float(rows[-1]["esophagus_amount"]) == pytest.approx(1.3)
    assert float(rows[-1]["stomach_amount"]) == pytest.approx(11.7)
    page.select_option("#wmv-bite-index", "35")
    assert page.evaluate(passage + ".clock") == 0
    tap("half")
    before = page.evaluate(passage)
    amount = page.locator("#wmv-break-num-water")
    amount.fill("560")
    amount.press("Enter")
    page.wait_for_function(live + ".comparison.breaks.drink.amount===560")
    assert page.evaluate(passage) == before
    assert page.evaluate(bite + ".i") == 35
    page.locator("#hwm-world [data-w=locale]:visible").first.click()
    page.wait_for_function(bite + "?.i===35 && " + passage + "?.q===0")
    assert page.evaluate(passage) == before
    assert page.locator("#wsip-card").is_hidden()
    for width, height in [(390, 844), (320, 680), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        tap("end")
        for sel in ("#w-move", "#wbp-actions", "#wbite .wbite-line", "#wbp-card", "#wmv-controls"):
            assert page.locator(sel).evaluate("e=>e.clientWidth>0 && e.scrollWidth<=e.clientWidth+1")
        tap("back")
        assert page.url == day + "/bite"
        assert page.locator("#wbite-hand").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
        assert page.evaluate(bite + ".i") == 35
        tap("open")
    page.set_viewport_size({"width": 1472, "height": 942})
    page.locator("#wbite-card [data-w=mv-bt-open]").click()
    page.wait_for_function(live + ".trace?.a===35")
    assert page.url == day + "/digestion"
    page.locator("[data-w=mv-bt-leave]").first.click()
    page.fill("#w-prompt", "eat a box of choco pies and pee one hour later, follow the last bite to the stomach")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(bite + "?.i===35 && " + passage + "?.clock===0")
    assert page.url == route
    tap("leave")
    assert page.url == day
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_one_bite_stays_on_one_clock_when_turning_the_jaw_and_rewinding_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    day = base + "#world/motion/compare/day"
    page.goto(day + "/bite", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wbite:visible")
    clock = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    bite = clock + ".bite"
    compare = clock + ".comparison.breaks"
    page.wait_for_function(bite + "?.state?.stage==='bite'")
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-bite-{key}"]:visible').first.click()

    # Without explicit duration or a recipe, no per-bite amount or horizon.
    assert page.evaluate(bite + ".dose") is None
    assert page.locator('[data-w="mv-bite-later"]').is_disabled()
    assert page.locator("#wbite-ledger").is_hidden()
    for paper in ("bite", "breakfast"):
        link = page.locator(f'#wbite-card a[href="./research/{paper}.html"]')
        assert link.count() == 1 and link.get_attribute("rel") == "noopener noreferrer"
    page.locator("#wbite-card [data-w=bite-day-example]").click()
    line = page.input_value("#w-prompt")
    assert "초코파이" in line and "400" in line and line.endswith("한입 추적해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(bite + "?.count===36 && " + bite + ".state?.stage==='bite'")
    assert page.evaluate(compare + ".drink.amount") == 400
    assert page.evaluate(compare + ".samples") == [80]
    assert page.evaluate(bite + ".dose.sugars") == pytest.approx(168 / 36)
    assert page.evaluate(bite + ".state.held") == 13
    assert page.evaluate(bite + ".post.minute") == 50
    tap("chew")
    t = page.evaluate(clock + ".seconds")
    assert page.evaluate(bite + ".state.mouth") == 13
    tap("dental")
    assert page.evaluate(bite + ".dental")
    assert page.evaluate(clock + ".seconds") == t
    tap("swallow")
    assert not page.evaluate(bite + ".dental")
    assert 0 < page.evaluate(bite + ".state.transit") < 1
    slider = page.locator("#wmv-bite")
    slider.press("End")
    page.wait_for_function(bite + ".state?.taken===13")
    slider.press("Home")
    page.wait_for_function(bite + ".state?.held===13")
    tap("chew")
    assert page.evaluate(clock + ".seconds") == t
    tap("next")
    assert page.evaluate(bite + ".dose.portion") == 2
    page.select_option("#wmv-bite-index", "35")
    page.select_option("#wmv-bite-pace", "2")
    assert page.evaluate(bite + ".dose.piece") == 12
    assert page.evaluate(bite + ".dose.rest") == pytest.approx(0)
    assert page.evaluate(bite + ".state.cycle") == pytest.approx(0.85535)
    t = page.evaluate(clock + ".seconds")
    page.locator("#hwm-world [data-w=locale]:visible").first.click()
    page.wait_for_function(bite + "?.state?.cycle===0.85535")
    assert page.evaluate(clock + ".seconds") == pytest.approx(t)
    assert "Bite 36/36" in page.inner_text("#wbite-which")
    for width, height in [(390, 844), (320, 680), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        for sel in ("#wbite", "#wbite-hand", "#wmv-layers", "#wmv-controls"):
            assert page.locator(sel).evaluate("e=>e.clientWidth>0 && e.scrollWidth<=e.clientWidth+1")
        tap("dental")
        tap("touch")
        assert page.evaluate(bite + ".state.stage") == "bite"
    page.set_viewport_size({"width": 1472, "height": 942})
    tap("later")
    page.wait_for_function(clock + ".seconds===3000 && !" + bite + ".active")
    assert page.url == day
    assert page.evaluate(compare + ".samples") == [80]
    assert page.evaluate(compare + ".drink.at") == 20
    page.fill("#w-prompt", "eat a box of choco pies and pee one hour later, follow a bite")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(bite + "?.state?.held===13 && " + bite + ".i===0")
    assert page.url == day + "/bite"
    tap("leave")
    assert page.url == day
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_seated_swallow_deep_links_and_intake_clocks_stay_separate_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    day = base + "#world/motion/compare/day"
    page.goto(day + "/transit", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wsip-transit:visible")
    clock = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"
    sip = clock + ".sip"
    trial = clock + ".comparison.breaks"
    bolus = sip + ".bolus"
    page.wait_for_function(bolus + "?.right?.entered > 7")
    seen = []
    page.on("request", lambda req: seen.append(req.url))
    page.context.set_offline(True)

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-sip-{key}"]:visible').first.click()

    def run(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")

    assert page.evaluate(trial + ".drink.amount") == 400
    assert page.evaluate(bolus + ".left") is None
    assert page.evaluate(bolus + ".right.remaining") == pytest.approx(7.5)
    page.evaluate("location.hash='world/motion/compare/day/sip'")
    page.wait_for_function(sip + ".right?.contact === 1")
    assert not page.evaluate(sip + ".transit")
    page.evaluate("location.hash='world/motion/compare/day'")
    page.wait_for_function("!" + sip + ".active")

    run("초코파이 한 상자 먹고 한 시간 뒤에 소변, 시작 20분 후 물 400mL 추가해서 비교해줘, 식도 통과 보여줘")
    page.wait_for_function(sip + ".transit && " + sip + ".at === 20")
    assert page.url == day + "/transit"
    assert page.evaluate(trial + ".samples") == [80]
    assert page.evaluate(clock + ".seconds") == pytest.approx(1210.04015379)
    tap("stomach")
    assert page.evaluate(sip + ".stomach")
    assert page.evaluate(bolus + ".right.entered") == pytest.approx(7.5)
    tap("t90")
    assert page.evaluate(bolus + ".right.remaining") == pytest.approx(1.5)
    assert "90%" in page.inner_text("#wcmp-b-title")
    tap("reference")
    assert page.evaluate(bolus + ".q") == 2
    assert page.evaluate(bolus + ".elapsed") == pytest.approx(9.3)
    assert page.evaluate(bolus + ".right.entered") == pytest.approx(7.21251745)
    tap("half")
    assert page.evaluate(bolus + ".right.entered") == pytest.approx(7.5)
    page.locator("#wmv-sip").evaluate(
        "(e)=>{e.value='3';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert page.evaluate(bolus + ".elapsed") == pytest.approx(3)
    assert page.evaluate(bolus + ".right.entered") == 0
    page.set_viewport_size({"width": 320, "height": 690})
    for key in ("#wsip-transit", "#wmv-controls", "#wsip-card", ".wsip-traces"):
        assert page.locator(key).evaluate("e=>e.clientWidth && e.scrollWidth<=e.clientWidth+1")
    tap("vessel")
    assert page.url == day + "/sip"
    assert page.evaluate(sip + ".right.contact") == 1
    tap("through")
    tap("t90")
    tap("leave")
    assert page.url == day
    assert page.evaluate(trial + ".drink.amount") == 400
    assert page.evaluate(trial + ".samples") == [80]
    assert not page.evaluate(sip + ".active")
    page.set_viewport_size({"width": 1420, "height": 918})
    run("compare my day with 0.35 L of water at minute 25, show one sip")
    page.wait_for_function(sip + "?.at === 25")
    assert page.evaluate(clock + ".seconds") == pytest.approx(1503.4443)
    assert page.evaluate(trial + ".drink.amount") == 350
    run("초코파이 한 상자 먹고 한 시간 뒤에 소변, 시작 80분 후 물 400mL 추가해서 비교해줘, 한 모금 보여줘")
    page.wait_for_function(trial + ".blocked === 'void'")
    assert page.evaluate(trial + ".drink") is None
    assert page.evaluate(sip) is None
    assert page.locator("#wsip-card").is_hidden()
    assert not [u for u in seen if not u.startswith(f"blob:{base}")]


def test_world_meal_breaks_keeps_trial_and_counterfactual_separate_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1472, "height": 942})
    url = base + "#world/motion/compare/breaks"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wmb-observed:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".liveMotion?.comparison?.breaks")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def pair():
        return page.evaluate(api + ".liveMotion.comparison")

    def tap(k):
        page.locator(f'#hwm-world [data-w="mv-duo-break-{k}"]:visible').first.click()

    def set_number(k, n):
        editor = page.locator(f"#wmv-break-num-{k}")
        editor.fill(str(n))
        editor.press("Enter")
        return float(editor.input_value())

    initial = pair()["breaks"]
    minute = page.evaluate(api + ".minute")
    assert initial["count"] == 11 and initial["posture"] == "walk" and initial["leftPosture"] == "seated"
    assert initial["reference"] == 4.32 and initial["options"]["speed"] == 5
    assert page.locator(".w-time").is_hidden() and page.locator("#w-events").is_hidden()
    assert page.locator('#wmb-board a[href="./research/sitting.html"]').count()
    observed = page.locator("#wmb-observed").inner_text()
    for key, value in dict(interval=45, duration=4, grade=5.5, speed=3.6, carbs=128, gi=50).items():
        assert set_number(key, value) == value
    assert set_number("duration", 27) == 4
    page.locator("#wmv-break-side-grade").press("ArrowRight")
    page.wait_for_function(api + ".liveMotion.comparison.breaks.options.grade===6")
    edited = pair()["breaks"]
    assert edited["count"] == 7 and edited["reference"] == 3.6
    assert edited["options"]["gi"] == 0.50
    assert edited["changes"]["insulin"] == pytest.approx(-4.28989261)
    assert edited["changes"]["glucose"] == pytest.approx(-0.86143998)
    assert page.locator("#wmb-observed").inner_text() == observed
    tap("walk")
    tap("reset")
    assert pair()["breaks"]["options"] == initial["options"]
    page.set_viewport_size({"width": 390, "height": 844})
    for sel in ("#wmv-layers", "#wcmp-panels", "#wmb-board", "#wmb-person"):
        assert page.locator(sel).evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.clientWidth>0")
    page.set_viewport_size({"width": 1472, "height": 942})
    tap("return")
    assert not pair() and page.url == base + "#world/motion"
    assert page.evaluate(api + ".minute") == minute and page.locator("#wmb-dock").is_hidden()
    page.locator('[data-w="mv-back"]:visible').first.click()
    page.fill("#w-prompt", "식사 후 45분마다 3분씩 시속 4km로 경사 5% 걷고 혈당 비교해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".liveMotion?.comparison?.breaks?.count===7")
    assert pair()["breaks"]["options"]["grade"] == 5
    assert page.locator("#wmv-duo-fast").input_value() == "glucose"
    assert not [u for u in requests if not u.startswith(f"blob:{base}")]


def test_world_treadmill_study_uses_a_local_clock_and_a_separate_reference_group(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    url = base + "#world/motion/compare/evidence"
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wpp-panel:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".liveMotion?.comparison?.windowMean")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def live():
        return page.evaluate(api + ".liveMotion")

    def pair():
        return live()["comparison"]

    def tap(k):
        page.locator(f'#hwm-world [data-w="mv-duo-{k}"]:visible').first.click()

    def signal(k):
        page.select_option("#wmv-duo-fast", k)

    original = page.evaluate(api + ".minute")
    assert page.url == url
    assert page.locator(".w-time").is_hidden()
    assert page.locator("#wcmp-to").inner_text() == "08:00"
    assert pair()["evidence"] == {"pair": "primary", "band": "middle"}
    assert pair()["seconds"] == 225 and pair()["option"] == {"kind": "walk", "amount": 4.828032}
    assert "n = 76" in page.locator("#wpp-report").inner_text()
    assert pair()["windowMean"]["change"] == pytest.approx(7.38115924)
    body = pair()
    tap("study-older")
    assert pair()["left"] == body["left"] and pair()["right"] == body["right"]
    assert "n = 44" in page.locator("#wpp-report").inner_text()
    tap("study-secondary")
    assert "n = 36" in page.locator("#wpp-report").inner_text()
    assert pair()["option"]["amount"] == 5.632704
    signal("oxygen")
    assert "n = 47" in page.locator("#wpp-report").inner_text()
    assert pair()["windowMean"]["change"] == pytest.approx(3.98747202)
    tap("study-285")
    assert pair()["seconds"] == 285 and page.evaluate(api + ".minute") == original
    assert page.locator('#wpp-panel a[href="./research/pace.html"]').is_visible()
    page.set_viewport_size({"width": 320, "height": 740})
    for sel in ("#wmv-layers", "#wcmp-panels", "#wcmp-board", "#wpp-panel"):
        assert page.locator(sel).evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.clientWidth>0")
    page.set_viewport_size({"width": 1440, "height": 900})
    tap("evidence")
    assert page.url == base + "#world/motion"
    page.locator('[data-w="mv-duo"]:visible').first.click()
    tap("at-run")
    signal("glucose")
    tap("half")
    saved = pair()
    tap("evidence")
    assert page.url == url and pair()["seconds"] == 225
    tap("study-secondary")
    tap("evidence")
    assert page.url == base + "#world/motion/compare"
    assert page.locator(".w-time").is_visible()
    assert pair() == saved
    assert not [u for u in requests if not u.startswith(f"blob:{base}")]


def test_world_replays_two_paces_at_one_time_and_can_remove_only_the_effort(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 873})
    page.goto(base + "#world/motion/compare", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wcmp-panels:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".liveMotion?.comparison?.posed")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def view():
        return page.evaluate(api + ".liveMotion")

    def comparison():
        return view()["comparison"]

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-{key}"]:visible').first.click()

    def set_value(key, x):
        page.locator("#wmv-duo-" + key).evaluate(
            "(el,x)=>{el.value=x; el.dispatchEvent(new Event('input',{bubbles:true}))}", x
        )

    def end():
        return int(page.locator("#wmv-duo-seek").get_attribute("max"))

    original = view()
    assert page.evaluate(api + ".columns") == 2
    assert end() == 3780
    assert comparison()["option"] == {"kind": "walk", "amount": 3.5}
    assert comparison()["delta"]["hr"] < 0
    tap("duo-at-run")
    assert view()["state"] == original["state"]
    assert comparison()["delta"]["hr"] > 0
    tap("layer-chest")
    assert view()["layer"] == "chest" and comparison()["option"]["kind"] == "run"
    assert comparison()["seconds"] == view()["seconds"] == original["seconds"]
    tap("layer-state")
    tap("duo-at-rest")
    assert not comparison()["posed"] and comparison()["right"]["steps"] == 0
    tap("duo-key-glucose")
    assert end() == 10800
    tap("duo-zero")
    assert 6.8 < comparison()["delta"]["glucose"] < 6.9
    set_value("seek", 3659.9)
    assert comparison()["minute"] == 60
    assert 6.8 < comparison()["delta"]["glucose"] < 6.9
    tap("duo-half")
    assert -0.7 < comparison()["delta"]["glucose"] < -0.6
    with page.expect_download() as export:
        tap("duo-csv")
    rows = list(csv.DictReader(io.StringIO(export.value.path().read_text())))
    at = next(r for r in rows if float(r["day_seconds"]) == 5400)
    assert at["alternative_kind"] == "rest" and at["original_kmh"] == "5.5"
    assert at["signal"] == "glucose" and at["unit"] == "mg/dL"
    assert abs(float(at["alternative_minus_original"]) - comparison()["delta"]["glucose"]) < 1e-6
    tap("duo-range")
    assert end() == 3780 and view()["seconds"] == 3600
    tap("at--6")
    tap("duo-walk")
    set_value("speed", 5.5)
    assert all(x == 0 for x in comparison()["delta"].values())
    set_value("speed", 4.2)
    assert comparison()["option"]["amount"] == 4.2 and view()["state"] == original["state"]
    set_value("fast", "hr")
    assert comparison()["key"] == "hr"
    page.set_viewport_size({"width": 320, "height": 740})
    for selector in ("#wmv-layers", "#wcmp-panels", "#wcmp-board"):
        assert page.locator(selector).evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.clientWidth>0")
    page.set_viewport_size({"width": 1440, "height": 873})
    tap("duo-close")
    assert page.url == base + "#world/motion" and not comparison()
    assert page.evaluate(api + ".columns") == 1
    tap("duo")
    assert page.url == base + "#world/motion/compare"
    tap("sole")
    assert view()["support"] and not comparison()
    tap("back")
    page.fill("#w-prompt", "시속 5km로 5분 걷고 휴식과 비교해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wcmp-panels:visible")
    assert comparison()["option"] == {"kind": "rest"}
    assert end() == 480
    tap("duo-hour")
    assert comparison()["seconds"] == 3900 and end() == 7500
    assert not [url for url in requests if not url.startswith(f"blob:{base}")]


def test_world_follow_uses_the_selected_phase_on_the_same_moving_body(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1390, "height": 870})
    page.goto(base + "#world/motion/FJ1437", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wmv-site:visible")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"

    def view():
        return page.evaluate(api)

    def tap(k):
        page.locator(f'#hwm-world [data-w="mv-{k}"]:visible').first.click()

    def follow():
        return view()["following"]

    assert follow()["key"] == "FJ1437" and follow()["isolated"]
    assert page.locator("#wmv-site option").count() == 16
    tap("peak")
    assert follow()["emg"]["phase"] == pytest.approx(39)
    assert follow()["emg"]["microvolts"] == pytest.approx(86.44)
    tap("isolate")
    assert not follow()["isolated"]
    before = view()["state"]
    for k in ["skeleton", "circulation", "state", "muscle"]:
        tap("layer-" + k)
        assert follow()["key"] == "FJ1437"
        assert view()["state"] == before
    page.select_option("#wmv-site", "FJ1439M")
    assert page.url == base + "#world/motion/FJ1439M"
    assert follow()["emg"] is None and follow()["knee"] > 0
    assert not page.locator("#wmv-stride").is_visible()
    tap("pick-FJ1439")
    tap("peak")
    assert follow()["emg"]["value"] == pytest.approx(104.7)
    assert follow()["emg"]["n"] == 40
    assert page.inner_text("#wmv-amplitude") == "104.7%"
    page.locator("#wmv-stride").evaluate(
        "el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert view()["phase"] == pytest.approx(0, abs=1e-6)
    assert follow()["stance"]
    tap("at-0")
    assert not view()["posed"] and follow()["emg"] is None
    tap("steady")
    assert view()["posed"] and follow()["emg"] is not None
    page.set_viewport_size({"width": 320, "height": 640})
    page.wait_for_function("document.querySelector('#w-move').clientWidth < 340")
    assert page.locator("#w-move").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    tap("unfollow")
    assert page.url == base + "#world/motion" and not follow()
    page.set_viewport_size({"width": 1390, "height": 870})
    tap("back")
    page.fill("#w-prompt", "시속 5km로 5분 걷고 오른쪽 가자미근을 추적해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + "?.following?.key==='FJ1437'")
    assert view()["seconds"] == 294
    assert not requests


def test_world_sole_tracks_a_foot_in_stance_without_replacing_the_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1390, "height": 870})
    page.goto(base + "#world/motion/foot/right", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wmv-foot:visible")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"

    def view():
        return page.evaluate(api)

    def tap(k):
        page.locator(f'#hwm-world [data-w="mv-{k}"]:visible').first.click()

    def foot():
        return view()["support"]

    def set_percent(key, value):
        page.locator("#wmv-" + key).evaluate(
            "(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    assert foot()["side"] == "R" and foot()["percent"] == pytest.approx(50)
    assert page.locator('#wfs-board a[href="./research/pressure.html"]').is_visible()
    assert foot()["value"]["forward"] == pytest.approx(91.219)
    assert foot()["reference"]["people"] == 41 and foot()["reference"]["contacts"] == 106
    assert page.locator("#wfs-map canvas").evaluate("el=>el.width===960 && el.height===408")
    assert page.locator("#wfs-load path").count() == 11
    tap("load-peak")
    assert foot()["percent"] == pytest.approx(23)
    assert foot()["value"]["vertical"] == pytest.approx(118.569)
    assert foot()["newtons"] == pytest.approx(1.18569 * 71.92 * 9.80665)
    before, location = view()["state"], foot()["point"]
    assert location[1] == 0 and foot()["tip"][1] > 0.18
    for k in ["foot-bottom", "foot-top", "layer-state", "layer-muscle", "load-axis-medial"]:
        tap(k)
        assert view()["state"] == before and foot()["point"] == location
    assert foot()["upper"] and not foot()["lower"] and foot()["axis"] == "medial"
    set_percent("load", 37.6)
    assert foot()["percent"] == pytest.approx(37.6)
    before = view()["seconds"]
    tap("foot-L")
    assert page.url == base + "#world/motion/foot/left"
    assert view()["seconds"] == before and foot()["side"] == "L"
    assert foot()["reason"] == "swing" and foot()["point"] is None and foot()["value"] is None
    assert not page.locator("#wfs-load").is_visible()
    assert not page.locator("#wfs-force").is_visible()
    times = []
    for percent in [10, 50, 80, 90]:
        set_percent("foot", percent)
        times.append(view()["seconds"])
        assert foot()["percent"] == pytest.approx(percent)
        assert page.locator("#wfs-load").is_visible()
    assert times == sorted(times) and 0.3 < times[-1] - times[0] < 0.7
    tap("at-0")
    assert foot()["reason"] == "idle" and foot()["reference"] is None
    assert not page.locator("#wmv-foot").is_visible()
    tap("foot-resume")
    assert foot()["percent"] == pytest.approx(50)
    tap("load-peak")
    assert foot()["percent"] == pytest.approx(24)
    page.set_viewport_size({"width": 320, "height": 640})
    page.wait_for_function("document.querySelector('#w-move').clientWidth < 340")
    for selector in ["#w-move", "#w-moveBoard", "#wfs-buttons", "#wfs-tools", "#wfs-transport"]:
        assert page.locator(selector).evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    tap("follow")
    assert foot() is None and view()["following"]
    tap("sole")
    assert not view()["following"] and foot()
    tap("foot-off")
    assert page.url == base + "#world/motion" and not foot()
    page.set_viewport_size({"width": 1390, "height": 870})
    for text, side in [
        ("시속 5km로 5분 걷고 오른발 압력중심을 보여줘", "R"),
        ("시속 3.5km로 5분 걷고 오른발 압력중심 보여줘", "R"),
        ("시속 1.8km로 2분 걷고 왼발 하중 보여줘", "L"),
    ]:
        tap("back")
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function(api + f"?.support?.side==='{side}'")
        if side == "R":
            assert abs(view()["seconds"] - 294) < 1.0 and foot()["percent"] == pytest.approx(50)
            if "3.5km" in text:
                assert foot()["reference"]["condition"] == "C3"
                assert "박자 보행" in page.inner_text("#wfs-caption")
                assert foot()["value"]["forward"] == pytest.approx(77.11)
                tap("load-peak")
                assert foot()["percent"] == pytest.approx(78)
                assert foot()["value"]["vertical"] == pytest.approx(107.608)
        else:
            assert foot()["reason"] == "unsupported"
            assert foot()["value"] is None and foot()["newtons"] is None
            assert not page.locator("#wfs-details").is_visible()
    assert not requests


def test_world_predicts_pressure_at_the_same_time_without_committing_inputs(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1420, "height": 920})
    page.goto(base + "#world/motion/foot/right/predict", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wfp-3d:visible")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics().liveMotion"

    def live():
        return page.evaluate(api)

    def prediction():
        return live()["support"]["prediction"]

    def tap(key):
        page.locator(f'#hwm-world [data-w="mv-{key}"]:visible').first.click()

    def set_value(key, x):
        page.locator("#wmv-" + key).evaluate(
            "(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))}", x
        )

    assert page.url.endswith("/right/predict")
    assert not page.locator("#wfs-load").is_visible()
    assert not page.locator("#wfs-force").is_visible()
    assert prediction()["target"] == "fast"
    assert prediction()["error"] == pytest.approx(6.885556)
    before = live()
    tap("pf-slow")
    box = page.locator("#wfp-map").bounding_box()
    x, y = box["x"] + 0.5 * box["width"], box["y"] + 0.5 * box["height"]
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 6, y + 5, steps=2)
    page.mouse.up()
    assert prediction()["forward"] > 0 and prediction()["medial"] > 0
    set_value("pf-forward", 10)
    set_value("pf-medial", 2)
    one = prediction()
    assert one["coefficient"] == pytest.approx(0.65078515916)
    assert one["values"]["predicted"][0] == pytest.approx(82.953736)
    tap("pf-k-8")
    assert prediction()["coefficient"] == pytest.approx(0.94375919)
    assert prediction()["values"]["predicted"][0] == pytest.approx(85.528959)
    assert prediction()["values"]["source"] == one["values"]["source"]
    page.select_option("#wmv-pf-rule", "copy")
    assert prediction()["values"]["source"] == prediction()["values"]["predicted"]
    assert live()["state"] == before["state"]
    assert live()["seconds"] == before["seconds"]
    set_value("diff", 64.8)
    assert live()["support"]["percent"] == pytest.approx(64.8)
    tap("load-peak")
    assert live()["support"]["percent"] == pytest.approx(50)
    page.locator("#wfp details summary").first.click()
    with page.expect_download() as action:
        tap("pf-template")
    template = action.value.path().read_text(encoding="utf-8")
    rows = template.splitlines()
    assert len(rows) == 82
    data = template + "\n".join("2," + s[2:] for s in rows[1:])

    def load_csv(doc):
        page.locator("#wfp-file").set_input_files(
            {"name": "test.csv", "mimeType": "text/csv", "buffer": doc.encode()}
        )

    load_csv(data)
    page.wait_for_function(api + ".support.prediction.local")
    assert prediction()["k"] == 2 and prediction()["values"] is None
    assert not page.locator("#wfp-edit").is_visible()
    assert page.locator("#wfp-file").input_value() == ""
    load_csv(data.replace("2,33,", "2,32,"))
    page.wait_for_function("document.querySelector('#wfp-status').textContent.includes('이전 입력')")
    with page.expect_download() as action:
        tap("pf-export")
    report = list(csv.DictReader(io.StringIO(action.value.path().read_text(encoding="utf-8"))))
    assert len(report) == 81 and report[40]["input"] == "local_mean"
    assert report[40]["comfortable_passes"] == "2"
    assert float(report[40]["input_forward_pct"]) == pytest.approx(82.422)
    tap("foot-L")
    assert page.url == base + "#world/motion/foot/left/predict"
    assert not prediction()["local"]
    assert prediction()["values"] is None
    tap("load-peak")
    assert prediction()["values"] is not None
    page.set_viewport_size({"width": 320, "height": 640})
    page.wait_for_function("document.querySelector('#w-move').clientWidth < 340")
    for sel in ["#w-move", "#w-moveBoard", "#wfp", "#wfp-map", "#wfp-bars", "#wfp-curves"]:
        assert page.locator(sel).evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    tap("pf-plate")
    assert page.url == base + "#world/motion/foot/left"
    assert prediction() is None and page.locator("#wfs-load").is_visible()
    assert not requests


def test_world_recovery_has_its_own_clock_and_never_fits_on_the_readings(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1220, "height": 760})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-prompt:visible")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)
    api = "__HWM_STUDIO_API__.world.diagnostics()"

    def view():
        return page.evaluate(api + ".recovery")

    def tap(k):
        page.locator(f'#hwm-world [data-w="{k}"]:visible').first.click()

    def seek(selector, value):
        page.locator(selector).evaluate(
            "(el,v)=>{el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")
        page.wait_for_selector("#w-return:visible")

    prompt("5분 걷고 10분 뒤 3분 달리고, 회복 비교해줘")
    page.wait_for_function(api + ".recovery?.event === 1")
    assert page.url == base + "#world/recovery"
    assert page.evaluate(api + ".columns") == 2
    assert view()["minute"] == view()["source"]["stop"] == 18
    assert view()["elapsed"] == 60
    page.select_option("#wrt-event", "0")
    assert view()["source"]["stop"] == 5
    tap("rt-at-0")
    assert all(row["beats"] == row["litres"] == 0 for row in view()["rows"])
    tap("rt-play")
    page.wait_for_function(api + ".recovery.elapsed > 0.1")
    backend = page.evaluate(api + ".backend")
    if backend in ("Canvas 2D", "WebGL 2 · software"):
        page.wait_for_function(api + ".recovery.playback?.presented > 0")
        assert 1 <= view()["playback"]["workers"] <= (1 if backend.endswith("software") else 3)
    tap("rt-speed")
    tap("rt-play")
    assert not view()["motion"] and view()["minute"] == 18 and view()["playback"] is None
    seek("#wrt-clock", 179.8)
    tap("rt-play")
    page.wait_for_function(api + ".recovery.elapsed === 180")
    assert not view()["motion"] and view()["playback"] is None
    seek("#wrt-seek1", 90)
    assert view()["elapsed"] == 90
    assert view()["rows"][1]["hr"] < view()["rows"][0]["hr"]
    page.select_option("#wrt-method", "custom")
    seek("#wrt-tau0", 120)
    page.fill("#wrt-before0", "60")
    page.fill("#wrt-end0", "110")
    page.press("#wrt-end0", "Enter")
    current = view()
    assert current["manual"] and current["rows"][1]["tau"][0] == 120
    assert current["rows"][1]["hr"] == pytest.approx(60 + 50 * math.exp(-0.75))
    tap("rt-match")
    tap("rt-copy")
    assert view()["compatible"]["fromModel"]
    assert view()["compatible"]["single"] < 1e-5
    page.fill("#wrt-test60", "75")
    page.fill("#wrt-test90", "80")
    page.press("#wrt-test90", "Enter")
    assert not view()["compatible"]["fromModel"]
    assert view()["compatible"]["mixture"] == pytest.approx(2.5)
    assert view()["rows"] == current["rows"]
    tap("locale")
    page.wait_for_function(api + ".recovery?.tab === 'match'")
    assert view()["compatible"]["mixture"] == pytest.approx(2.5)
    assert view()["rows"] == current["rows"]
    page.select_option("#wrt-signal", "1")
    assert view()["compatible"] is None and not page.input_value("#wrt-test60")
    tap("rt-study")
    assert page.locator("#wrt-study table:visible").count() == 2
    assert page.locator("#wrt-study details table").count() == 2
    assert page.locator('#wrt-study a[href="./research/recovery.html"]').is_visible()
    tap("rt-view")
    assert view()["view"] == "heart"
    tap("rt-view")
    assert view()["view"] == "body"
    seek("#w-position", 26)
    assert view()["rows"] == current["rows"] and view()["minute"] == 26
    tap("rt-back")
    assert view() is None and page.evaluate(api + ".minute") == 26
    assert page.url == base + "#world"
    assert page.locator("#wrt-test60").count() == 0
    tap("rt-event-0")
    assert view()["event"] == 0 and not view()["manual"] and view()["source"]["end"][0] != 110
    tap("rt-jump")
    assert view() is None and page.evaluate(api + ".minute") == 5
    prompt("물 300ml 마시고 회복 보여줘")
    assert view()["event"] is None and view()["source"]["before"] == view()["source"]["end"]
    assert page.locator("#wrt-event").is_disabled()
    assert page.locator('[data-w="rt-jump"]').is_hidden()
    for width, height in [(320, 640), (390, 844), (480, 320)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("document.querySelector('#hwm-world').dataset.tab==='results'")
        page.wait_for_function("document.querySelector('#w-return').clientWidth < 400")
        assert page.locator('[data-w="rt-match"]').is_visible()
        assert page.locator("#wrt-field").bounding_box()["height"] > 65
        assert page.locator("#w-return").evaluate("el=>el.clientWidth>=el.scrollWidth")
    # A local worker can report its same-origin in-memory URL even when offline.
    assert all(url.startswith(f"blob:{base}") for url in requests), requests


def test_world_depth_uses_live_surfaces_without_losing_the_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/depth/FJ3149", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-depth:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".depth?.key==='FJ3149'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api + ".depth")

    def tap(k):
        page.locator(f'#hwm-world [data-w="{k}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    def seek(k, value):
        page.locator("#wdp-" + k).evaluate(
            "(el,v)=>{el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    assert state()["siteCount"] == 2145 and state()["minute"] == 45
    assert page.evaluate(api + ".surfaceBackend") == "Canvas 2D · deferred"
    assert page.locator("#w-regions button").count() == 8
    prompt("초코파이 한 상자 먹고 한 시간 뒤에 소변, 방광 깊이 보여줘")
    original = page.text_content("#w-events")
    start = state()
    assert start["minute"] == 80 and start["key"] == "FJ3149"
    live = start["live"]
    assert live["key"] == "stored" and live["pair"] and live["active"] == "post"
    assert live["outline"] and live["changes"] == ["filling"]
    assert live["current"] == 0 and live["prior"] == pytest.approx(164)
    assert live["movementMm"] > 10
    assert page.is_visible("#wdp-bound")
    page.select_option("#wdp-channel", "ratio")
    assert state()["live"]["current"] is None and state()["live"]["delta"] is None
    tap("dp-pre")
    pre = state()["live"]
    assert pre["active"] == "pre" and pre["current"] == pytest.approx(0.00597533156)
    assert pre["prior"] is None and pre["event"]["mg"] == pytest.approx(9.79954375824)
    assert "0.00598 % w/v" in page.inner_text("#wdp-current")
    tap("dp-ghost")
    assert not state()["live"]["outline"]
    tap("dp-ghost")
    tap("dp-hold")
    seek("clock", 110)
    assert state()["live"]["ref"] == pre["at"]
    tap("dp-restore")
    assert state()["live"]["at"] == pre["at"]
    assert state()["live"]["movementMm"] == 0
    tap("dp-post")
    assert state()["live"]["held"] and state()["live"]["outline"]
    page.select_option("#wdp-channel", "stored")
    tap("dp-only")
    seek("size", 121)
    assert state()["mode"] == "only" and state()["diameter"] == 121
    tap("dp-more")
    assert page.url == base + "#world/void"
    assert page.evaluate(api + ".minute") == 80
    tap("dp-return")
    assert state()["anchor"] == start["anchor"]
    assert state()["live"]["ref"] == pre["at"] and state()["live"]["held"]
    tap("dp-hold")
    assert state()["mode"] == "only" and state()["diameter"] == 121
    assert state()["depth"] == pytest.approx(start["depth"], abs=1e-5)
    assert page.text_content("#w-events") == original
    tap("dp-cut")
    page.fill("#wdp-find", "FMA13884")
    assert page.locator("#wdp-hits button").count() == 1
    page.press("#wdp-find", "Enter")
    heart = state()
    assert page.url == base + "#world/depth/FJ2428"
    assert heart["key"] == "FJ2428" and heart["mode"] == "cut"
    assert heart["minute"] == 80 and 30 < heart["depth"] < 160
    assert heart["rows"][0][1] == 0
    assert len(heart["rows"]) >= 6 and 0 < heart["which"] < len(heart["rows"]) - 1
    tap("dp-list")
    assert page.locator("#wdp-stack button:visible").count() == len(heart["rows"])
    assert not page.is_visible("#wdp-signal")
    tap("dp-graph")
    assert page.is_visible("#wdp-signal") and not page.is_visible("#wdp-stack")
    assert all(a[1] <= b[1] for a, b in zip(heart["rows"], heart["rows"][1:]))
    page.press("#wdp-position", "ArrowRight")
    assert state()["which"] == heart["which"] + 1
    assert page.url == base + "#world/depth/" + state()["key"]
    tap("dp-prev")
    assert state()["key"] == heart["key"]
    tap("dp-flip")
    assert state()["depth"] != pytest.approx(heart["depth"], abs=5)
    tap("dp-flip")
    assert state()["depth"] == pytest.approx(heart["depth"], abs=1e-5)
    with page.expect_download() as saved:
        tap("dp-csv")
    with saved.value.path().open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert [r["atlas_id"] for r in rows] == [r[0] for r in heart["rows"]]
    assert [r["atlas_id"] for r in rows if r["selected"] == "1"] == ["FJ2428"]
    assert all(r["minute"] == "80" for r in rows)
    assert all(r["selected_signal"] == ("hr" if r["selected"] == "1" else "") for r in rows)
    info = rows[heart["which"]]
    assert info["signal_scope"] == "heart" and info["reference_minute"] == "0"
    assert float(info["value"]) == pytest.approx(heart["live"]["current"])
    assert [float(r["from_nearest_mm"]) for r in rows] == pytest.approx([r[1] for r in heart["rows"]])
    tap("dp-cycle")
    systole = state()["live"]
    assert systole["outline"] and systole["changes"] == ["contraction"]
    assert systole["current"] == systole["prior"] and systole["delta"] == 0
    assert systole["cycle"]["current"] < systole["cycle"]["prior"]
    assert systole["at"]["breath"] == systole["ref"]["breath"]
    seek("phase", 0)
    assert not state()["live"]["outline"]
    tap("dp-hold")
    tap("dp-motion")
    page.wait_for_function(api + ".depth?.beat !== " + str(heart["beat"]))
    tap("dp-motion")
    assert state()["minute"] == 80 and not state()["motion"]
    assert state()["key"] == heart["key"]
    page.select_option("#wdp-site", "lung-right-upper")
    assert state()["key"] == "lung-right-upper"
    page.select_option("#wdp-channel", "tidal")
    tap("dp-cycle")
    breath = state()["live"]
    assert breath["changes"] == ["breathing"] and breath["cycle"]["prior"] == 0
    assert breath["at"]["beat"] == breath["ref"]["beat"]
    assert breath["cycle"]["current"] == pytest.approx(breath["current"])
    tap("dp-hold")
    page.select_option("#wdp-site", "FJ3147")
    assert state()["live"]["current"] == pytest.approx(167.03756285)
    seek("clock", 0)
    assert state()["live"]["current"] is None
    tap("dp-peak")
    peak = state()["live"]
    assert peak["current"] == peak["peak"]["x"] and peak["at"]["t"] > 0
    page.select_option("#wdp-site", "FJ3149")
    tap("dp-visit")
    assert state()["minute"] == 80 and state()["live"]["active"] == "pre"
    tap("dp-post")
    page.select_option("#wdp-site", "lung-right-upper")
    seek("position", 0)
    assert state()["which"] == 0
    tap("dp-focus")
    assert state()["full"]
    tap("dp-focus")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_function(api + ".depth?.size[0] <= 390")
    assert page.is_visible("#wdp-site") and page.is_visible("#wdp-mode")
    assert page.locator("#wdp-field").bounding_box()["height"] > 180
    tap("dp-close")
    assert not state() and page.url == base + "#world"
    assert page.evaluate(api + ".surfaceBackend") == "Canvas 2D"
    assert page.text_content("#w-events") == original
    tap("dp-open")
    assert state()["minute"] == 80 and state()["key"] == "FJ2428"
    tap("dp-close")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_function("document.querySelector('#w-surface').clientWidth > 500")
    surface = page.locator("#w-surface").bounding_box()
    page.mouse.click(
        surface["x"] + surface["width"] * 0.5, surface["y"] + surface["height"] * 0.255
    )
    tap("dp-here")
    clicked = state()
    assert clicked["fromTap"] and 1.18 < clicked["point"][1] < 1.5
    assert clicked["minute"] == 80 and page.text_content("#w-events") == original
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests


def test_whole_body_meal_tracer_distinguishes_origin_and_effect_in_one_void(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/label", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-oral:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".oral?.site === 'blood'")
    assert page.locator('#w-oralBoard a[href="./research/tracer.html"]').is_visible()
    requests = []
    errors = []
    page.on("request", lambda req: requests.append(req.url))
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api + ".oral")

    def tap(k):
        page.locator(f'#hwm-world [data-w="{k}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    def seek(k, value):
        page.locator("#wol-" + k).evaluate(
            "(el,v)=>{el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    original = page.text_content("#w-events")
    assert state()["minute"] == 45 and state()["track"]
    tap("ol-motion")
    page.wait_for_function(api + ".oral?.phase !== 16")
    tap("ol-motion")
    assert state()["minute"] == 45 and not state()["motion"]
    assert page.text_content("#w-events") == original
    prompt("초코파이 한 상자 먹고 한 시간 뒤에 소변, 포도당 추적 보여줘")
    f = state()
    assert f["minute"] == 80 and f["site"] == "sample"
    assert f["meals"] == 1 and f["bites"] == 12
    assert f["sample"]["mgDl"] == pytest.approx(5.97533155990429)
    assert f["marked"]["mg"] == pytest.approx(3.91955577662416)
    assert f["difference"] == pytest.approx(3.23872375824308)
    assert f["high"] == pytest.approx(5.63902375824306)
    assert f["low"] == pytest.approx(0)
    assert f["fraction"] == pytest.approx(0.3999732919532)
    assert page.is_visible("#wol-warning") and page.is_visible("#wol-caution")
    assert page.url == base + "#world/label"
    original = page.text_content("#w-events")
    tap("ol-piece-0")
    first = state()
    assert first["marked"]["mg"] == pytest.approx(0.458003951732)
    assert first["to"] == pytest.approx(1 / 12)
    tap("ol-piece-11")
    assert state()["marked"]["mg"] < first["marked"]["mg"]
    assert int(page.input_value("#wol-from")) == 91
    assert int(page.input_value("#wol-to")) == 100
    tap("ol-all")
    assert int(page.input_value("#wol-from")) == 0
    assert int(page.input_value("#wol-to")) == 100
    seek("rate", 5)
    assert state()["marked"]["mg"] == pytest.approx(3.2774136709)
    assert state()["sample"] == f["sample"] and state()["difference"] == f["difference"]
    tap("ol-reset")
    tap("ol-lumen")
    page.wait_for_function(api + ".oral?.probe?.visible")
    inside = state()["probe"]
    assert inside["origin"] == 46 and inside["arrival"] == 51 and inside["last"] == 75
    assert inside["counts"] == [80, 85, 35]
    assert inside["marked"] == pytest.approx(0.227511277225)
    assert inside["total"] == pytest.approx(0.284987491931)
    seek("bin", 33)
    assert state()["probe"]["origin"] == 33 and state()["minute"] == 80
    tap("ol-source-before")
    assert state()["probe"]["arrival"] is None
    assert state()["probe"]["total"] == pytest.approx(4.16052)
    tap("ol-source-max")
    with page.expect_download() as saved:
        tap("ol-csv")
    with saved.value.path().open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 81
    assert sum(float(row["marked_to_target_mg"]) for row in rows) == pytest.approx(f["marked"]["mg"])
    assert float(rows[-1]["whole_meal_delta_mg"]) == pytest.approx(f["difference"])
    assert page.text_content("#w-events") == original
    seek("bin", 37)
    tap("ol-piece-11")
    pinned = state()
    assert pinned["probe"]["origin"] == 37
    tap("locale")
    page.wait_for_function(api + ".oral?.probe?.visible")
    assert state()["minute"] == 80 and state()["marked"] == pinned["marked"]
    assert state()["probe"] == pinned["probe"]
    assert "Meal tracer" in page.text_content("#wol-top")
    tap("ol-all")
    assert state()["probe"]["origin"] == 37 and state()["marked"] == f["marked"]
    tap("ol-source-max")
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_function(api + ".oral?.size[0] <= 390")
    assert page.is_visible("#wol-bars") and state()["probe"]["visible"]
    tap("ol-source-go")
    assert state() is None and page.evaluate(api + ".minute") == 46
    assert page.url == base + "#world/tubule"
    assert not errors and not requests and not any(event.is_set() for event in started.values())


def test_liver_sites_micrographs_and_protein_edits_preserve_meals_and_specimens(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/liver", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#whv-scene canvas:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".liver?.mode === 'lobule'")
    paper = page.locator('#hwm-world a[href="./research/liver.html"]')
    assert paper.count() == 1 and paper.get_attribute("target") == "_blank"
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api + ".liver")

    def tap(k):
        page.locator(f'#hwm-world [data-w="{k}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    def download():
        with page.expect_download() as saved:
            tap("hv-csv")
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    initial = state()
    assert initial["render"]["backend"] == "cpu" and initial["minute"] == 45
    tap("hv-distance")
    box = page.locator("#whv-field").bounding_box()
    for x, y in [(0.4, 0.56), (0.68, 0.42)]:
        page.mouse.click(box["x"] + x * box["width"], box["y"] + y * box["height"])
    measured = state()
    assert len(measured["sites"]) == 2 and measured["span"]["distance"] > 100
    assert measured["span"]["delta"] == pytest.approx(measured["selected"][1] - measured["selected"][0])
    tap("hv-play")
    page.wait_for_function(api + ".liver.time > " + str(measured["time"]))
    tap("hv-play")
    assert state()["span"] == measured["span"] and state()["flux"] == initial["flux"]
    tap("hv-distance")
    tap("hv-zone-0")
    assert page.url == base + "#world/liver/glul"
    assert state()["assay"]["cells"] == 49
    table = download()
    assert len(table) == 40 and table[0]["protein"] == "GLUL"
    assert float(table[0]["local_log2_mean"]) == state()["assay"]["mean"]
    tap("hv-tab-position")
    before = state()["estimate"]
    page.fill("#whv-weight0", "-2.25")
    assert state()["estimate"]["value"] != before["value"]
    assert state()["flux"] == initial["flux"]
    page.select_option("#whv-ref", "portal")
    assert page.text_content("#whv-local") == "0.195"
    tap("hv-reset")
    assert state()["estimate"] == before
    tap("hv-tab-map")
    tap("hv-color")
    for mode in ("vessels", "sinusoid", "cell"):
        tap("hv-" + mode)
        assert state()["mode"] == mode
        assert state()["flux"] == initial["flux"]
    with page.expect_download() as saved:
        tap("hv-png")
    image = saved.value.path().read_bytes()
    assert image.startswith(b"\x89PNG") and int.from_bytes(image[16:20], "big") > 1200
    tap("hv-section")
    assert not state()["section"]
    tap("hv-close")
    prompt("초코파이 한 상자 먹고 한 시간 뒤에 소변, 간소엽 보여줘")
    page.wait_for_function(api + ".liver?.minute === 80")
    tap("hv-tab-meal")
    assert page.is_visible("#whv-caution")
    sample = state()["flux"]
    assert sample["systemic"] == pytest.approx(84.1869355)
    ledger = download()
    assert float(ledger[80]["systemic_g"]) == pytest.approx(sample["systemic"])
    assert float(ledger[80]["unassigned_g"]) == pytest.approx(sample["other"])
    tap("hv-peak")
    assert state()["minute"] == 67
    tap("hv-return")
    assert state()["flux"] == sample
    tap("tu-open")
    assert page.evaluate(api + ".tubule.sample.mgDl") == pytest.approx(5.97533156)
    page.evaluate("location.hash = 'world/depth/FJ2824'")
    page.wait_for_selector('[data-w="dp-more"]:visible')
    tap("dp-more")
    page.wait_for_function(api + ".liver?.minute === 80")
    tap("dp-return")
    assert page.url == base + "#world/depth/FJ2824"
    prompt("간 CYP3A4 분포 보여줘")
    assert page.url == base + "#world/liver/cyp3a4"
    tap("locale")
    prompt("show me a hepatocyte")
    assert state()["mode"] == "cell" and state()["flux"] == sample
    page.select_option("#whv-protein", "1")
    assert page.url == base + "#world/liver/cell/cyp2e1"
    for width, height in [(320, 586), (480, 320), (963, 720), (390, 844)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
            const root = document.querySelector('#w-liver');
            return root.scrollWidth <= root.clientWidth + 1 &&
              [...root.querySelectorAll('button,select,input')].filter(e=>e.offsetWidth).every(e=>{
                const b=e.getBoundingClientRect();
                return b.left>=0 && b.right<=innerWidth &&
                    e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
              });
        }""")
    assert not requests


def test_projection_uses_one_pose_for_ray_cut_and_void_comparison(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1210, "height": 834})
    page.goto(base + "#world/projection", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden", timeout=65000)
    root = page.locator("#w-projection")

    def attr(k):
        return root.get_attribute("data-" + k)

    def ready():
        page.wait_for_selector('#w-projection[data-pending="false"][data-quality="full"]')
        assert attr("excluded") == "0"

    def press(k):
        root.locator(f'[data-pj="{k}"]').click()
        ready()

    def export(k):
        with page.expect_download() as saved:
            press(k)
        return saved.value.path()

    def samples():
        with export("csv").open(encoding="utf-8") as stream:
            return [row for row in csv.DictReader(stream) if row["probe"] == "1"]

    ready()
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    original = page.evaluate(stats + ".minute")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)
    assert (attr("place"), attr("mode"), attr("pair"), attr("worker")) == ("whole", "film", "true", "true")
    (a,) = samples()
    assert float(a["lung_mm"]) > 30
    assert float(a["occupied_mm"]) == pytest.approx(float(page.inner_text("#pj-total")), abs=0.051)
    assert math.exp(-float(a["optical_depth"])) == pytest.approx(float(a["primary_fraction"]))
    press("options")
    page.select_option("#pj-energy", "100")
    ready()
    info = json.loads(export("json").read_text(encoding="utf-8"))
    q = info["current"]["probe"]
    assert info["settings"]["energy"] == 100
    assert q["total"] == pytest.approx(float(a["occupied_mm"]))
    assert q["primary"] > float(a["primary_fraction"])
    press("done")
    press("cycle")
    now, ref = samples()
    assert float(now["inhaled_ml"]) > 100 and float(ref["inhaled_ml"]) == 0
    assert now["heartbeat_phase"] == ref["heartbeat_phase"]
    assert page.evaluate(stats + ".minute") == original
    press("pin")
    assert page.inner_text("#pj-diff").startswith("0.00")
    press("at-head")
    press("mode-bone")
    page.locator("#pj-glass").press("ArrowRight")
    ready()
    assert page.inner_text("#pj-angle") != "0° / 0°"
    col = int(attr("col"))
    page.locator("#pj-glass").press("d")
    ready()
    assert int(attr("col")) > col
    assert export("png").read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"
    page.set_viewport_size({"width": 320, "height": 568})
    ready()
    assert root.evaluate("""e=>[e,...e.querySelectorAll('.pj-head,nav,.pj-files,button')]
       .every(b=>b.scrollWidth<=b.clientWidth+2)""")
    page.press("#pj-glass", "Escape")
    page.wait_for_selector("#w-projection", state="detached")
    assert page.evaluate(stats + ".minute") == original
    link = page.locator("#w-projection-link")
    link.click()
    ready()
    page.press("#pj-glass", "Escape")
    page.wait_for_selector("#w-projection", state="detached")
    page.set_viewport_size({"width": 1080, "height": 802})
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    page.evaluate("() => { window.Worker = undefined }")
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 방광 투과")
    page.press("#w-prompt", "Enter")
    ready()
    assert (attr("worker"), attr("minute"), attr("place"), attr("pre")) == ("false", "80", "pelvis", "true")
    assert float(attr("volume")) == pytest.approx(164)
    press("mode-delta")
    pre, post = samples()
    assert pre["clock"] == post["clock"] == "09:20"
    assert float(pre["water_mm"]) > 60 and float(post["water_mm"]) == 0
    assert float(pre["occupied_mm"]) == pytest.approx(float(post["occupied_mm"]), abs=0.001)
    assert float(pre["urine_glucose_mg_dl"]) == pytest.approx(5.975332, abs=0.00001)
    assert float(pre["urine_glucose_percent_w_v"]) == pytest.approx(float(pre["urine_glucose_mg_dl"]) / 1000)
    assert float(post["bladder_ml"]) == 0 and not post["urine_glucose_mg_dl"]
    press("after")
    assert attr("pre") == "false" and float(attr("volume")) == 0
    page.locator("#pj-minute").evaluate(
        "(e)=>{e.value=46;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    ready()
    assert attr("minute") == "46" and page.evaluate(stats + ".minute") == 80
    root.locator('[data-pj="apply"]').click()
    page.wait_for_selector("#w-projection", state="detached")
    assert page.evaluate(stats + ".minute") == 46
    assert not requests


def test_motor_sequence_links_poses_and_separates_edits_from_scans(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1280, "height": 839})
    page.goto(base + "#world/brain/motor/sequence", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden", timeout=65000)
    root = page.locator("#w-motor-sequence")
    page.wait_for_selector('#w-motor-sequence[data-quality="full"]')
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    original = page.evaluate(stats + ".minute")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def attr(k):
        return root.get_attribute("data-" + k)

    def press(k):
        root.locator(f'[data-sq="{k}"]').click()

    def export(k):
        with page.expect_download() as saved:
            press(k)
        return saved.value.path()

    def signals():
        with export("csv").open(encoding="utf-8") as stream:
            return list(csv.DictReader(stream))

    def seek(tick):
        page.locator("#msq-cursor").evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}", tick
        )

    assert (attr("mode"), attr("frame"), attr("tick"), attr("code")) == ("replay", "8", "181", "1")
    assert page.inner_text("#msq-a") == "+0.790"
    assert page.inner_text("#msq-b") == "+1.046"
    rows = signals()
    assert len(rows) == 104 and rows[8]["selected"] == "1"
    assert rows[8]["observed_left_minus_right_hand_pp"] == "0.79000000"
    assert not any(r["local_method"] for r in rows)
    press("body3")
    press("bone")
    page.wait_for_selector('#msq-part[data-mode="bone"][data-side="left"]')
    assert attr("code") == "3"
    press("body5")
    page.wait_for_selector('#msq-part[data-side="midline"]')
    assert root.locator('[data-sq="blood"]').is_hidden()
    press("skin")
    press("auto")
    press("area3")
    press("predict")
    press("study")
    assert page.locator('#msq-study a[href="./research/sequence.html"]').is_visible()
    audit = json.loads(export("audit").read_text(encoding="utf-8"))
    assert audit["frozen"]["main"]["paired"]["fixed"]["improved"] == 4
    assert audit["responseShape"]["main"]["paired"]["flexible"]["improved"] == 10
    press("edit")
    assert attr("side") == "2" and int(attr("unseen")) > 0
    rows = signals()
    assert not any(r["observed_people"] or r["heldout_learned_left_hand_pct"] for r in rows)
    assert all(r["source"] == "simulation" and r["local_left_hand_pct"] for r in rows)
    press("mirror")
    assert attr("side") == "1"
    press("copy")
    assert all(float(r["edit_minus_reference_left_minus_right_hand_pp"]) == 0 for r in signals())
    page.fill("#msq-text", "left hand 12 reps, rest 5s, right foot 8 reps")
    press("apply")
    seek(154)
    assert attr("code") == "0" and attr("side") == "1"
    seek(226)
    assert attr("code") == "4" and attr("side") == "4"
    page.select_option("#msq-alpha", "1")
    press("fit")
    model = json.loads(export("model").read_text(encoding="utf-8"))
    assert model["penalty"] == 1 and len(model["symmetric"]["weights"]) == 13
    assert model["blocks"][-1] == {"start": 204, "duration": 110, "code": 4}
    page.fill("#msq-text", "left hand 2s")
    press("apply")
    assert page.locator("#msq-note.sq-warn").is_visible() and attr("tick") == "226"
    page.set_viewport_size({"width": 320, "height": 568})
    assert root.evaluate("e=>e.scrollWidth-e.clientWidth") <= 1
    press("time")
    page.wait_for_selector('#w-motor-time[data-ready="true"]')
    page.click('[data-w="dismiss"]:visible')
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    text = "오른손 12번, 휴식 5초, 왼발 8번"
    page.fill("#w-prompt", text)
    page.press("#w-prompt", "Enter")
    page.wait_for_selector('#w-motor-sequence[data-ready="true"][data-mode="edit"]')
    assert page.input_value("#msq-text") == text
    assert attr("code") == "2"
    assert page.evaluate(stats + ".minute") == original
    assert not requests


def test_motor_time_refits_offline_and_never_attaches_observations_to_edits(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/brain/motor/time", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden", timeout=65000)
    root = page.locator("#w-motor-time")
    page.wait_for_selector('#w-motor-time[data-quality="full"]')
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    original = page.evaluate(stats + ".minute")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def attr(k):
        return root.get_attribute("data-" + k)

    def press(k):
        root.locator(f'[data-mtx="{k}"]').click()

    def export(k):
        with page.expect_download() as saved:
            press(k)
        return saved.value.path()

    def seek(frame):
        page.locator("#mtx-time").evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}", frame
        )

    assert (attr("frame"), attr("visit"), attr("source")) == ("8", "1", "recorded")
    assert page.inner_text("#mtx-actual") == "+0.684"
    assert page.inner_text("#mtx-expected") == "+0.339"
    with export("csv").open(encoding="utf-8") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 184 and rows[8]["selected"] == "1"
    assert rows[0]["observed_median_hand_minus_foot_pp"] == ""
    assert rows[8]["model_hand_minus_foot_pp"].startswith("0.339")
    press("region2")
    seek(20)
    assert attr("point") == "6,-25,82"
    press("predicted")
    press("v0")
    assert attr("visit") == "0" and attr("source") == "predicted"
    press("study")
    assert page.locator('#mtx-validation a[href="./research/motor.html"]').is_visible()
    audit = json.loads(export("audit").read_text(encoding="utf-8"))
    assert audit["adjusted"][1]["paired"]["fixed"]["improved"] == 5
    press("edit")
    press("example")
    press("run")
    seek(8)
    assert attr("source") == "predicted" and attr("frame") == "8"
    assert attr("matches") == "47" and attr("unseen") == "16"
    page.click("#mtx-same")
    page.wait_for_selector("#mtx-balance svg")
    assert "18" in page.inner_text("#mtx-description")
    assert "0.396" in page.inner_text("#mtx-description")
    press("gap")
    assert attr("frame") == "10" and attr("matches") == "0"
    press("gap")
    assert attr("frame") == "16" and attr("matches") == "0"
    page.select_option("#mtx-method", "fixed")
    assert attr("unseen") == "21"
    page.select_option("#mtx-method", "current")
    assert attr("unseen") == "0" and root.locator('[data-mtx="gap"]').is_hidden()
    page.select_option("#mtx-method", "learned")
    seek(8)
    assert "90" in page.inner_text("#mtx-window")
    press("scope")
    assert "460" in page.inner_text("#mtx-window")
    with export("csv").open(encoding="utf-8") as stream:
        simulated = list(csv.DictReader(stream))
    assert all(not v for row in simulated for k, v in row.items() if "observed" in k)
    assert simulated[8]["cue"] == "Rest"
    assert simulated[8]["first_visit_matching_frames"] == "47"
    assert sum(row["first_visit_matching_frames"] == "0" for row in simulated) == 16
    for row in simulated:
        contributions = sum(float(v) for k, v in row.items() if k.startswith("lag_"))
        assert float(row["edit_minus_rest_pp"]) == pytest.approx(contributions, abs=6e-6)
    assert float(simulated[8]["edit_minus_rest_pp"]) == pytest.approx(-0.396, abs=0.001)
    assert float(simulated[-1]["edit_minus_rest_pp"]) == 0
    page.select_option("#mtx-alpha", "100")
    press("fit")
    assert attr("alpha") == "100" and page.inner_text("#mtx-actual") == "+0.067"
    weights = json.loads(export("weights").read_text(encoding="utf-8"))
    assert weights["edited"] and weights["lambda"] == 100
    assert weights["trainingMatrices"]["gram"][0][0] == 1771
    press("write2")
    assert attr("frame") == "14"
    press("undo")
    assert attr("frame") == "8"
    page.fill("#mtx-prompt", "foot 10 seconds, unknown 2.5s")
    press("run")
    assert page.inner_text("#mtx-status") and attr("frame") == "8"
    press("view")
    assert attr("frame") == "20" and attr("source") == "recorded"
    press("atlas")
    page.wait_for_selector('#w-motor[data-ready="true"]')
    page.click('[data-w="dismiss"]:visible')
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    text = "발 10초, 휴식 5초, 손가락 10초"
    page.fill("#w-prompt", "운동 신호 실험 " + text)
    page.press("#w-prompt", "Enter")
    page.wait_for_selector('#w-motor-time[data-page="edit"][data-ready="true"]')
    assert page.input_value("#mtx-prompt") == text
    assert attr("cue") == "2"
    assert page.evaluate(stats + ".minute") == original
    assert not requests


def test_motor_contrasts_keep_their_grid_across_mri_coverage_and_offline_exports(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/brain/motor/right-foot", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    root = page.locator("#w-motor")
    ready = '#w-motor[data-quality="full"]'
    page.wait_for_selector(ready)
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    original = page.evaluate(stats + ".minute")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def attr(k):
        return root.get_attribute("data-" + k)

    def press(k):
        root.locator(f'[data-mx="{k}"]').click()

    def export(k):
        with page.expect_download() as saved:
            press(k)
        return saved.value.path()

    def position():
        return attr("task"), attr("point"), page.inner_text("#mx-z")

    # Both foot peaks sit above the T1 mask. Their coordinates must never
    # snap down to the nearest tissue or to an integer number of millimetres.
    foot = "right_foot", "-6,-20.5,82", "5.24"
    assert attr("background") == "reference" and position() == foot
    ref_faces = int(attr("faces"))
    assert ref_faces > 200_000 and page.is_visible("#mx-caution")
    press("shell")
    page.wait_for_selector(ready + '[data-background="shell"][data-faces="123492"]')
    assert position() == foot and not page.is_visible("#mx-caution")
    press("shell")
    assert attr("background") == "off" and position() == foot
    press("reference")
    page.wait_for_selector(ready + f'[data-faces="{ref_faces}"]')
    assert position() == foot
    page.select_option("#mx-axis", "1")
    press("next")
    assert attr("point") == "-6,-19,82" and page.input_value("#mx-slice") == "62"
    press("peak")
    assert position() == foot
    press("t0")
    assert position() == ("left_hand", "33,-28,55", "4.36")
    assert attr("threshold") == "200"
    with export("save").open(encoding="utf-8", newline="") as file:
        voxels = list(csv.DictReader(file))
    assert len(voxels) == 618
    assert sum(v["task"] == "left_hand" for v in voxels) == 310
    assert [(v["task"], v["x_mm"], v["z_mm"]) for v in voxels if v["selected"] == "1"] == [
        ("left_hand", "33", "55")
    ]
    mobile = export("png").read_bytes()
    assert mobile[:8] == b"\x89PNG\r\n\x1a\n"
    assert mobile[16:24] == (2520).to_bytes(4, "big") + (1980).to_bytes(4, "big")
    press("v1")
    assert attr("primary") == "1"
    page.press("#mx-level", "ArrowRight")
    assert attr("threshold") == "225" and attr("point") == "33,-28,55"
    press("study")
    assert page.is_visible("#mx-validation")
    results = json.loads(export("results").read_text(encoding="utf-8"))
    assert results["transfer"]["scores"]["peak"]["correct"] == 38
    assert results["transfer"]["scores"]["region"]["correct"] == 40
    assert results["development"]["participants"] == 12
    press("map")
    press("mri")
    page.wait_for_selector('#w-brain[data-quality="full"]')
    page.locator("#nr-minute").evaluate(
        "e=>{e.value=68;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.locator('[data-nr="axis-2"]').click()
    page.locator("#nr-coord").evaluate(
        "e=>{e.value=27;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.locator('[data-nr="layer-wm"]').click()
    page.locator('#w-brain [data-nr="motor"]').click()
    page.wait_for_selector('#w-motor[data-ready="true"]')
    press("t4")
    assert attr("task") == "tongue" and root.locator('[data-mx="pair"]').is_disabled()
    press("mri")
    page.wait_for_selector('#w-brain[data-layer="wm"][data-point="0,-82,27"]')
    assert page.input_value("#nr-minute") == "68"
    assert page.evaluate(stats + ".minute") == original
    assert page.evaluate(stats + ".bodyFrames") == 0
    assert not requests


def test_brain_mri_sections_and_response_share_coordinates_and_keep_day_private(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/brain/slices", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#w-brain[data-primary="0"][data-quality="full"]')
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    assert page.evaluate(stats + ".bodyFrames") == 0
    assert page.evaluate(stats + ".brainFrames") > 0
    original = page.evaluate(stats + ".minute")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def attr(k):
        return page.get_attribute("#w-brain", "data-" + k)

    def button(k):
        return page.locator(f'#w-brain [data-nr="{k}"]')

    def press(k):
        button(k).click()

    def export(k):
        with page.expect_download() as saved:
            press(k)
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    def set_slider(key, n):
        page.locator("#nr-" + key).evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}", n
        )

    assert attr("point") == "0,-82,13"
    page.press('[data-nr-screen="0"]', "ArrowRight")
    assert attr("point") == "0,-83,13"
    press("centre")
    press("cut")
    assert attr("primary") == "3" and attr("cut") == "true"
    side = attr("side")
    press("flip")
    assert attr("side") != side
    press("axis-2")
    set_slider("coord", 27)
    assert attr("point") == "0,-82,27"
    press("layer-wm")
    page.wait_for_selector('#w-brain[data-layer="wm"][data-quality="full"]')
    assert int(attr("faces")) > 600_000
    press("anatomy")
    assert page.input_value("#nr-x2") == "27"
    press("study")
    assert page.input_value("#nr-group") == "t1d"
    paper = page.locator('#nr-study a[href="./research/brain.html"]')
    assert paper.is_visible() and paper.get_attribute("target") == "_blank"
    assert "0.2732" in page.inner_text("#nr-row-lag")
    page.select_option("#nr-group", "week12")
    assert page.is_visible("#nr-visit") and page.input_value("#nr-scale") == "printed"
    page.select_option("#nr-scale", "times10")
    page.select_option("#nr-match", "split")
    rows = export("study-csv")
    assert len([r for r in rows if r["series"] == "mrs"]) == 13
    matches = [r for r in rows if r["series"] == "matched"]
    assert len(matches) == 12 and matches[0]["mrs_minutes"] == "5+10"
    press("day")
    baseline = page.inner_text("#nr-change")
    page.click("#nr-fit summary")
    set_slider("gain", 0)
    assert page.inner_text("#nr-change") == "0.000" != baseline
    press("restore")
    assert page.inner_text("#nr-change") == baseline
    set_slider("minute", 70)
    press("plasma")
    assert "09:10" in page.inner_text("#pm-when")
    page.click('#w-plasma [data-pm="plus"]')
    page.click('#w-plasma [data-pm="brain"]')
    assert page.input_value("#nr-minute") == "71"
    assert attr("point") == "0,-82,27" and attr("layer") == "wm"
    assert page.evaluate(stats + ".minute") == original
    assert page.evaluate(stats + ".bodyFrames") == 0
    day = export("day-csv")
    assert len(day) == 361 and day[71]["selected"] == "1"
    assert float(day[0]["change_mmol_l"]) == 0
    assert float(day[71]["plasma_mg_dl"]) == pytest.approx(float(page.inner_text("#nr-mg")), abs=0.051)
    assert not requests
    press("apply")
    page.wait_for_function(stats + ".minute === 71 && " + stats + ".bodyFrames > 0")
    assert page.evaluate(stats + ".metric") == "glucose" and not requests
    # The link follows the brain on the body. It must be a real click target
    # on a phone and must reopen the viewer at the applied time offline.
    link = page.locator("#w-brain-link")
    link.wait_for(state="visible")
    assert link.evaluate("""e => {
        const {x,y,width,height} = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(x+width/2,y+height/2))
    }""")
    page.click('[data-w="labels"]')
    assert link.is_hidden()
    page.click('[data-w="labels"]')
    link.click()
    assert page.input_value("#nr-minute") == "71"
    assert page.evaluate(stats + ".minute") == 71 and not requests


def test_glut3_distances_contacts_and_plasma_roundtrip_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/glut3/compare", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#g3-canvas[data-layout="1-2"]')
    stats = "__HWM_STUDIO_API__.world.diagnostics()"
    assert page.evaluate(stats + ".bodyFrames") == 0
    assert page.evaluate(stats + ".moleculeFrames") > 0
    state = stats + ".minute"
    before = page.evaluate(state)
    requests = []
    page.on("request", lambda request: requests.append(request.url))
    page.context.set_offline(True)

    def press(k):
        page.click(f'#w-glut3 [data-g3="{k}"]')

    def exported():
        with page.expect_download() as saved:
            press("table")
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    assert "+3.79 Å" in page.inner_text("#g3-gap")
    assert [float(row["gap_A"]) for row in exported()] == pytest.approx([8.84645, 12.63513, 12.49422])
    press("copyB")
    assert "+3.65 Å" in page.inner_text("#g3-gap")
    page.fill("#g3-a", "290")
    press("measure")
    assert page.is_visible("#g3-error")
    press("example")
    press("pocket")
    assert page.inner_text("#g3-value") == "2.84 Å"
    rows = exported()
    o1 = [r["ligand"] for r in rows if r["sugar_O"] == "O1"]
    assert (len(rows), o1.count("alpha"), o1.count("beta")) == (25, 2, 5)
    press("map")
    press("beta")
    press("overlay")
    assert "1.798 Å" in page.inner_text("#g3-structure")
    assert page.is_visible("#g3-sigma")
    press("expand")
    assert not page.is_visible("#g3-contact")
    press("expand")
    press("back")
    page.click('#w-plasma [data-pm="manual"]')
    page.fill("#pm-value", "138.64")
    page.locator("#pm-value").blur()
    page.click('#w-plasma [data-pm="single"]')
    page.wait_for_selector("#pm-detail:visible")
    page.click('#w-plasma [data-pm="BGC"]')
    page.click('#w-plasma [data-pm="glut3"]')
    page.wait_for_selector('#g3-canvas[data-layout="0"]')
    assert "BGC 505" in page.inner_text("#g3-structure")
    assert not page.is_visible(".pm-panes")
    press("back")
    assert page.input_value("#pm-zoom") == "1000" and page.input_value("#pm-value") == "138.64"
    assert page.is_visible(".pm-panes")
    assert page.get_attribute('[data-pm="BGC"]', "aria-pressed") == "true"
    assert page.evaluate(state) == before and not requests
    assert page.evaluate(stats + ".bodyFrames") == 0
    page.click('[data-w="dismiss"]:visible')
    page.wait_for_function(stats + ".bodyFrames > 0")
    assert page.evaluate(state) == before and not requests


def test_plasma_control_study_and_meal_share_only_the_view(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1320, "height": 920})
    page.goto(base + "#world/appearance", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#pm-arm:visible")
    state = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def tap(name):
        page.click(f'#w-plasma [data-pm="{name}"]')

    def exported():
        with page.expect_download() as saved:
            tap("csv")
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    article = page.locator('#pm-paper a[href="./research/appearance.html"]')
    assert article.is_visible() and article.get_attribute("target") == "_blank"
    assert page.inner_text("#pm-c") == "9.838"
    assert page.inner_text("#pm-count") == "741"
    tap("estimate")
    assert page.inner_text("#pm-c") == "8.486"
    page.select_option("#pm-model", "erlang")
    assert page.is_disabled('#w-plasma [data-pm="estimate"]')
    assert page.inner_text("#pm-count") == "741"
    tap("scores")
    assert article.is_visible() and len(exported()) == 91

    tap("day")
    assert not article.is_visible()
    tap("manual")
    page.fill("#pm-value", "138.64")
    page.locator("#pm-value").blur()
    assert page.inner_text("#pm-count") == "579"
    manual, = exported()
    assert manual["mg_dL"] == "138.64" and manual["minute"] == manual["void_ml"] == ""
    tap("side-20")
    assert page.inner_text("#pm-count") == "37"
    assert page.evaluate(state + ".minute") == 45
    page.click('[data-w="dismiss"]:visible')
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 혈장 확대")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#pm-food:visible")
    assert page.inner_text("#pm-count") == "579"
    assert "0.00598" in page.inner_text("#pm-food")
    assert page.evaluate(state + ".minute") == 80
    body = exported()
    assert float(body[80]["urine_mg_dL"]) == pytest.approx(5.97533156)
    assert body[79]["void_ml"] == ""
    tap("start")
    assert page.evaluate(state + ".minute") == 80
    page.click('[data-w="plasma-time"]:visible')
    page.wait_for_function(state + ".minute === 0 && " + state + ".metric === 'glucose'")
    assert page.is_hidden("#w-dialog")
    assert not requests


def test_glycogen_study_and_tunable_response_leave_a_single_body_clock(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 918})
    page.goto(base + "#world/liver/glycogen", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#whv-scene canvas:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics().liver"
    page.wait_for_function(api + "?.display === 'glycogen'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api)

    def tap(k):
        page.locator(f'#hwm-world [data-w="hv-{k}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    def download():
        with page.expect_download() as saved:
            tap("csv")
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    assert page.evaluate("""()=>{
      const ids=[...document.querySelectorAll('[id^="whv-"]')].map(e=>e.id);
      return new Set(ids).size===ids.length;
    }""")
    assert state()["mode"] == "glycogen"
    article = page.locator('#hwm-world a[href="./research/glycogen.html"]')
    assert article.is_visible() and article.get_attribute("target") == "_blank"
    assert not page.is_visible('#hwm-world a[href="./research/liver.html"]')
    assert state()["glycogen"]["early"] and "nm" in page.inner_text("#whv-bar")
    tap("spread")
    assert state()["glycogen"]["spread"]
    tap("branch")
    assert state()["display"] == "chain" and page.url.endswith("#world/liver/glycogen/chain")
    tap("section")
    assert not state()["section"]
    tap("cell")
    assert state()["tab"] == "glycogen" and page.url.endswith("#world/liver/cell/glycogen")
    assert "µm" in page.inner_text("#whv-bar")
    tap("close")
    prompt("초코파이 한 상자 먹고 한 시간 뒤에 소변, 간 글리코겐 보여줘")
    page.wait_for_function(api + "?.minute === 80")
    shot = state()
    assert shot["mode"] == "glycogen" and shot["glycogen"]["large"]
    assert shot["glycogen"]["delta"] == pytest.approx(30.60409098)
    assert page.is_visible("#whv-domain")
    assert "09:20" in page.inner_text("#whv-when")
    rows = download()
    assert float(rows[80]["model_delta_mmol_per_L_liver"]) == pytest.approx(shot["glycogen"]["delta"])
    assert rows[80]["clock_min"] == "560" and rows[80]["over_training_dose"] == "1"
    tap("highest")
    assert state()["minute"] == shot["glycogen"]["peak"]
    tap("hour")
    assert state()["flux"] == shot["flux"]
    page.fill("#whv-tau", "99")
    page.fill("#whv-scale", "136")
    probe = state()["glycogen"]
    assert (probe["tau"], probe["scale"]) == (99, 136)
    assert probe["delta"] != probe["fitted"] and state()["flux"] == shot["flux"]
    page.locator('#hwm-world [data-w="detail-hepatic"]:visible').first.click()
    page.wait_for_selector("#w-pins [data-hepatic=glycogen]:visible")
    assert page.url.endswith("#world/liver/body") and page.input_value("#w-readout") == "hepatic"
    assert page.inner_text("#w-pins [data-hepatic=glycogen]") == f"{probe['delta']:.1f}"
    assert page.inner_text("#w-pins [data-hepatic=arrival]") == f"{shot['flux']['rate']:.2f}"
    page.locator('#w-pins [data-w="detail-glycogen"]:visible').first.click()
    page.wait_for_function(api + "?.display === 'glycogen'")
    assert page.url.endswith("#world/liver/glycogen")
    assert state()["glycogen"]["delta"] == probe["delta"] and state()["minute"] == 80
    tap("refStudy")
    assert "8.53" in page.inner_text("#whv-delayError")
    assert "14.76" in page.inner_text("#whv-stepError")
    assert page.is_visible("#whv-glycoBaseline")
    assert page.locator("#whv-glycoBaseline").evaluate("e=>getComputedStyle(e).position") == "static"
    page.press("#whv-scan", "ArrowRight")
    assert state()["glycogen"]["dinner"] == 9 and state()["minute"] == 80
    rows = download()
    assert len(rows) == 29 and rows[-1]["summary"] == "window_mean"
    assert float(rows[-1]["prediction_minus_observation_mmol_per_L_liver"]) == pytest.approx(14.11516)
    tap("switchStudy")
    assert "5.30" in page.inner_text("#whv-delayError")
    tap("day")
    assert state()["glycogen"]["delta"] == probe["delta"]
    tap("resetProbe")
    assert state()["glycogen"]["delta"] == shot["glycogen"]["delta"]
    page.locator('#hwm-world [data-w="locale"]:visible').first.click()
    prompt("show me glycogen chains")
    page.wait_for_function(api + "?.display === 'chain'")
    assert state()["flux"] == shot["flux"]
    page.set_viewport_size({"width": 390, "height": 844})
    tap("read")
    page.wait_for_selector("#whv-delta:visible")
    assert page.text_content("#whv-delta") == "+30.6"
    assert not requests


def test_liver_zoom_tracks_a_selected_cell_across_physical_scales_at_fixed_body_time(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 918})
    page.goto(base + "#world/liver/zoom", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#whv-zoom:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics().liver"
    page.wait_for_function(api + "?.mode === 'lens'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api)

    def tap(key):
        page.locator(f'#hwm-world [data-w="hv-{key}"]:visible').first.click()

    first = state()
    assert first["lens"]["widthNm"] > 1_000_000
    rect = page.locator("#whv-field").bounding_box()
    page.mouse.click(rect["x"] + rect["width"] * 0.6, rect["y"] + rect["height"] * 0.44)
    page.wait_for_function(api + ".sites.length === 1")
    selected = state()["lens"]["site"]
    assert selected != first["lens"]["site"]
    assert str(selected + 1) in page.inner_text("#whv-zoomSite")
    spans = [first["lens"]["widthNm"]]
    for step in range(1, 5):
        tap(f"target{step}")
        reading = state()
        assert reading["lens"]["site"] == selected
        assert reading["lens"]["step"] == step
        assert reading["minute"] == first["minute"] and reading["flux"] == first["flux"]
        assert reading["glycogen"]["delta"] == first["glycogen"]["delta"]
        assert reading["lens"]["widthNm"] < spans[-1]
        spans.append(reading["lens"]["widthNm"])
    assert spans[-1] < 60 and "nm" in page.inner_text("#whv-bar")
    assert reading["render"]["particles"] > 1800
    tap("section")
    assert not state()["section"]
    tap("section")
    page.fill("#whv-zoom", "1680")
    tap("sweep")
    page.wait_for_function(api + ".lens.level > 17.29 && !" + api + ".playing")
    assert state()["lens"]["site"] == selected
    assert state()["minute"] == first["minute"]
    page.press("#whv-zoom", "ArrowLeft")
    assert state()["lens"]["level"] == pytest.approx(17.29)
    with page.expect_download() as download:
        tap("png")
    assert download.value.path().read_bytes().startswith(b"\x89PNG")
    tap("lens")
    assert page.url.endswith("#world/liver")
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 간 연속 확대")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + "?.lens && " + api + ".minute === 80")
    assert page.url.endswith("#world/liver/zoom")
    assert state()["glycogen"]["delta"] == pytest.approx(30.60409098)
    page.set_viewport_size({"width": 320, "height": 654})
    tap("target3")
    assert state()["lens"]["step"] == 3
    assert page.is_visible("#whv-rail")
    tap("lens")
    tap("cell")
    tap("lens")
    assert state()["lens"]["step"] == 1 and state()["minute"] == 80
    assert not requests


def test_glucan_reference_keeps_distances_and_returns_to_the_liver_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 918})
    page.goto(base + "#world/liver/atoms", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    api = "__HWM_STUDIO_API__.world.diagnostics().liver"
    page.wait_for_function(api + "?.crystal?.points?.length === 67")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def tap(name):
        page.locator(f'#hwm-world [data-w="hv-{name}"]:visible').first.click()

    def state():
        return page.evaluate(api)

    def pick(atom):
        rect = page.locator("#whv-aScene").bounding_box()
        x, y, _ = state()["crystal"]["points"][atom]
        page.mouse.click(rect["x"] + x, rect["y"] + y)

    first = state()
    assert first["crystal"]["render"]["segments"] == 8974
    assert first["crystal"]["bridge"]["position"] == 6
    assert page.locator("#whv-aTo").is_disabled()
    pick(23)
    pick(22)
    assert state()["crystal"]["distance"] == pytest.approx(1.439309, abs=1e-6)
    page.fill("#whv-aSigma", "20")
    assert state()["crystal"]["render"]["segments"] == 5760
    assert state()["crystal"]["fit"] == [0.952, 0.06]
    assert state()["crystal"]["picks"] == [23, 22]
    tap("aPair")
    assert state()["crystal"]["render"]["atoms"] == 22
    tap("aLink4")
    assert state()["crystal"]["bridge"]["position"] == 4
    assert state()["crystal"]["bridge"]["acceptor"] == 2
    page.select_option("#whv-aFrom", "56")
    page.select_option("#whv-aTo", "20")
    assert state()["crystal"]["distance"] == pytest.approx(1.425622, abs=1e-6)
    tap("aStylesticks")
    tap("aSpin")
    page.wait_for_function(api + ".view.yaw > 0.01")
    tap("aSpin")
    assert not state()["playing"]
    assert state()["crystal"]["picks"] == [56, 20]
    tap("aRing5")
    assert state()["crystal"]["fit"] == [0.9, 0.109]
    assert not state()["crystal"]["pair"]
    assert state()["minute"] == first["minute"]
    assert state()["flux"] == first["flux"]
    assert state()["glycogen"] == first["glycogen"]
    tap("aBack")
    page.wait_for_function(api + "?.lens?.level > 17")
    assert page.url.endswith("#world/liver/zoom")
    tap("target0")
    rect = page.locator("#whv-field").bounding_box()
    page.mouse.click(rect["x"] + rect["width"] * 0.6, rect["y"] + rect["height"] * 0.44)
    page.fill("#whv-zoom", "1730")
    original = state()
    page.mouse.click(rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2)
    page.wait_for_function(api + "?.mode === 'atoms'")
    assert page.url.endswith("#world/liver/atoms")
    tap("aBack")
    assert state()["lens"] == original["lens"] and state()["sites"] == original["sites"]
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 포도당 결합")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + "?.crystal?.points && " + api + ".minute === 80")
    assert state()["glycogen"]["delta"] == pytest.approx(30.60409098)
    page.set_viewport_size({"width": 320, "height": 654})
    tap("aPair")
    assert state()["crystal"]["pair"] and page.is_visible("#whv-aSigma")
    tap("aClose")
    assert state() is None and not requests


def test_whole_body_tubule_links_tissue_and_transporter_to_one_conserved_sample(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/tubule/cell", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wtu-scene canvas:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".tubule?.mode === 'cell'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def state():
        return page.evaluate(api + ".tubule")

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    def download():
        with page.expect_download() as saved:
            tap("tu-csv")
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    assert state()["render"]["backend"] == "cpu"
    assert state()["minute"] == 45
    prompt("초코파이 한 상자 먹고 한 시간 뒤에 소변, 재흡수 보여줘")
    page.wait_for_function(api + ".tubule?.minute === 80")
    assert page.url.endswith("#world/tubule")
    assert page.locator('#w-tubuleBoard a[href="./research/clamp.html"]').is_visible()
    before = page.text_content("#w-events")
    q = state()
    target = q["sample"]
    assert q["mode"] == "tube" and q["first"] == 39 and q["peak"] == 46
    assert q["trace"] and not q["spill"] and target["scheduled"]
    assert target["ml"] == pytest.approx(164)
    assert target["mgDl"] == pytest.approx(5.97533156)
    assert target["pct"] == pytest.approx(0.00597533156)
    assert target["overflow"] == pytest.approx(1.536607159)
    assert page.is_visible("#wtu-warn")
    assert "160 g" in page.text_content("#wtu-warn")
    rows = download()
    assert len(rows) == 82 and rows[-1]["selection"] == "void"
    assert sum(float(r["target_total_mg"]) for r in rows) == pytest.approx(target["mg"])
    assert sum(float(r["target_water_ml"]) for r in rows) == pytest.approx(target["ml"])
    assert float(rows[-1]["fraction_in_target"]) == 0
    tap("tu-source")
    assert state()["minute"] == target["largest"] == 46
    assert state()["spill"]
    tap("tu-return")
    assert state()["sample"] == target
    tap("tu-first")
    assert state()["minute"] == 39
    tap("tu-sample")
    page.select_option("#wtu-depth", "1")
    tap("tu-section")
    assert state()["section"] and state()["depth"] == 1 and not state()["markers"]
    tap("tu-section")
    tap("tu-play")
    page.wait_for_function(api + ".tubule.phase !== 0.11")
    tap("tu-play")
    assert not state()["playing"]
    tap("tu-next")
    assert state()["mode"] == "cell"
    tap("tu-next")
    assert state()["mode"] == "sglt2" and state()["pdb"] == "9KKQ"
    page.select_option("#wtu-pdb", "9KMN")
    tap("tu-tint")
    tap("tu-maximum")
    assert state()["difference"] and state()["site"] == 420
    for pdb in ["9KKW", "9KL0", "9KKQ"]:
        page.select_option("#wtu-pdb", pdb)
        assert state()["site"] == 420 and state()["sample"] == target
    tap("tu-binding")
    assert page.url.endswith("#world/tubule/binding")
    assert state()["flux"] == q["flux"]
    page.keyboard.press("Escape")
    assert state()["mode"] == "sglt2"
    tap("tu-tube")
    page.fill("#wtu-set-threshold", "171")
    assert state()["preview"]
    assert state()["sample"]["mgDl"] == pytest.approx(28.856643946)
    assert download()[0]["threshold_mg_dl"] == "171"
    page.fill("#wtu-set-trace", "0")
    assert not state()["trace"] and state()["sample"]["trace"] == 0
    page.fill("#wtu-set-filtration", "136")
    test = state()
    tap("locale")
    assert state()["settings"] == test["settings"] and state()["sample"] == test["sample"]
    assert page.text_content("#wtu-guard") == "Extrapolated"
    page.locator("#wtu-groups summary").click()
    tap("tu-band-11")
    assert state()["band"] == 11

    for width, height in [(320, 586), (441, 308), (963, 720), (390, 844)]:
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
            const root = document.querySelector('#w-tubule');
            const dock = document.querySelector('#wtu-dock');
            return dock.scrollWidth <= dock.clientWidth + 1 &&
              [...root.querySelectorAll('button,select,input')].filter(e=>e.offsetWidth).every(e=>{
                const b=e.getBoundingClientRect();
                return b.left>=0 && b.right<=innerWidth &&
                    e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
              });
        }""")
    tap("tab-results")
    page.wait_for_selector('#hwm-world[data-tall="true"]')
    assert page.evaluate("""() => document.querySelector('#wtu-dock').getBoundingClientRect().bottom
        <= document.querySelector('#hwm-world .w-right').getBoundingClientRect().top""")
    page.set_viewport_size({"width": 1440, "height": 900})
    tap("tu-reset")
    tap("locale")
    assert page.text_content("#w-events") == before
    assert state()["sample"] == target
    tap("vo-open")
    assert not state() and page.evaluate(api + ".minute") == 80
    tap("tu-open")
    assert state()["sample"] == target
    tap("tu-close")
    prompt("SGLT2 결합부 보여줘")
    assert state()["mode"] == "binding" and state()["sample"] == target
    page.fill("#wtu-seek", "0")
    assert state()["arrival"] is None and page.text_content("#wtu-units") == "mg/min"
    assert len(download()) == 2
    tap("tu-close")
    assert not state() and not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_gas_tracks_one_cycle_and_keeps_scale_changes_local(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/gas/cell", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wga-scene canvas:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    page.wait_for_function(api + ".gas?.mode === 'cell'")
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def gas():
        return page.evaluate(api + ".gas")

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def download(key):
        with page.expect_download() as saved:
            tap(key)
        with saved.value.path().open(encoding="utf-8", newline="") as stream:
            return list(csv.DictReader(stream))

    before = page.text_content("#w-events")
    first = gas()
    assert first["minute"] == 45 and first["render"]["backend"] == "cpu"
    assert page.locator('#w-gasBoard a[href="./research/gas.html"]').is_visible()
    assert first["micro"] and first["mode"] == "cell"
    tap("expand")
    page.wait_for_function("document.querySelector('#wga-field').clientWidth > 1300")
    tap("expand")
    page.wait_for_function("document.querySelector('#wga-field').clientWidth < 1100")
    assert first["row"]["flow"]["uptake"] == pytest.approx(40.46364)
    assert first["row"]["outside"] == []
    tap("ga-profile")
    assert gas()["profile"] and page.locator("#wga-lines").is_visible()
    assert gas()["render"]["triangles"] < first["render"]["triangles"]
    page.fill("#wga-seek", "603")
    page.select_option("#wga-method", "manual")
    page.fill("#wga-set-ratio", "1.06")
    page.fill("#wga-set-uptake", "119")
    page.fill("#wga-set-frequency", "85")
    page.fill("#wga-set-ventilation", "93")
    trial = gas()
    assert trial["row"]["ve"] == pytest.approx(0.93 * first["row"]["ve"])
    assert trial["row"]["c"] == pytest.approx(1.06 * 1.19 * first["row"]["u"])
    assert trial["row"]["rr"] == pytest.approx(0.85 * first["row"]["rr"])
    tap("locale")
    assert gas()["profile"] and gas()["row"] == trial["row"]
    assert gas()["state"] == trial["state"]
    for mode in ("sac", "vessel", "chest"):
        tap("ga-" + mode)
        frame = gas()
        assert frame["mode"] == mode and frame["state"]["phase"] == pytest.approx(0.603)
        assert frame["micro"] is (mode != "chest")
        assert frame["state"]["balance"] == trial["state"]["balance"]
        assert frame["minute"] == 45 and not frame["render"]["error"]
    tap("ga-end")
    end = gas()
    for key in ("storedO", "storedC", "storedInert"):
        assert end["state"]["balance"][key] == pytest.approx(0)
    series, cycle = download("ga-csv"), download("ga-balance")
    assert len(series) == 361 and len(cycle) == 101
    assert all(q["source"] == "simulation" for q in series + cycle)
    assert float(series[45]["selected_vco2_ml_min"]) == pytest.approx(trial["row"]["c"])
    assert float(cycle[-1]["uptake_ml"]) == pytest.approx(end["row"]["flow"]["uptake"])
    assert float(cycle[-1]["delta_co2_ml"]) == pytest.approx(0)
    page.fill("#wga-set-ventilation", "40")
    page.fill("#wga-set-uptake", "160")
    page.fill("#wga-set-ratio", "1.40")
    assert "co2" in gas()["row"]["outside"] and page.locator("#wga-warn").is_visible()
    tap("ga-restore")
    tap("locale")
    assert gas()["row"] == first["row"] and not gas()["preview"]
    assert page.text_content("#w-events") == before
    page.fill("#w-prompt", "모세혈관 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".gas?.mode === 'vessel'")
    assert page.url.endswith("#world/gas")
    tap("ga-peak")
    assert gas()["state"]["phase"] == pytest.approx(0.41)
    assert gas()["state"]["volume"] == pytest.approx(first["row"]["tidal"])
    tap("ga-play")
    page.wait_for_function(api + ".gas.state.phase !== .41")
    tap("ga-play")
    tap("ga-dots")
    assert not gas()["markers"] and not gas()["playing"]
    def check_controls(width, height):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
          const root = document.getElementById('w-gas');
          return [...root.querySelectorAll('button,select,input')].filter(e=>e.offsetWidth).every(e=>{
            const b=e.getBoundingClientRect();
            return b.left>=0 && b.right<=innerWidth &&
                e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
          });
        }""")

    for width, height in [(320, 586), (390, 844), (768, 1024), (844, 390), (963, 720)]:
        check_controls(width, height)
    check_controls(390, 844)
    tap("tab-results")
    page.wait_for_selector('#hwm-world[data-tall="true"]')
    for width, height in [(320, 541), (768, 1024), (390, 844)]:
        check_controls(width, height)
        assert page.evaluate("""() => document.querySelector('#wga-dock').getBoundingClientRect().bottom
            <= document.querySelector('#hwm-world .w-right').getBoundingClientRect().top""")
    tap("ga-peak")
    tap("ga-play")
    page.wait_for_function(api + ".gas.state.phase !== .41")
    tap("ga-play")
    tap("ga-end")
    assert gas()["state"]["balance"]["storedO"] == pytest.approx(0)
    tap("ga-close")
    assert not gas() and page.evaluate(api + ".minute") == 45
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_gas_transit_links_flow_timing_and_blood_totals_without_changing_breath(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(base + "#world/gas/transit", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wga-scene canvas:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics().gas"
    page.wait_for_function(api + "?.mode === 'transit'")
    page.wait_for_selector('#hwm-world[data-tab="results"]')
    page.context.set_offline(True)

    def gas():
        return page.evaluate(api)

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    start = gas()
    assert start["row"]["bed"]["seconds"] == pytest.approx(0.7088, abs=1e-4)
    assert start["speed"] == 0.25 and not start["playing"]
    day = page.text_content("#w-events")
    tap("tab-results")
    tap("ga-start")
    before = gas()
    assert before["transit"]["phase"] == 0
    x0 = float(page.get_attribute("#wga-ring circle", "cx"))
    tap("ga-play")
    page.wait_for_function(api + ".transit.phase===1 && !" + api + ".playing")
    end = gas()
    assert float(page.get_attribute("#wga-ring circle", "cx")) > x0
    seconds = end["transit"]["seconds"]
    assert end["transit"]["blood"] == pytest.approx(end["row"]["bed"]["vc"])
    assert end["transit"]["uptake"] == pytest.approx(seconds * end["row"]["u"] / 60)
    assert end["state"]["phase"] == pytest.approx(
        (before["state"]["phase"] + seconds / end["row"]["breath"]["seconds"]) % 1
    )
    tap("ga-peak")
    half = gas()
    assert half["transit"]["phase"] == 0.5
    page.fill("#wga-set-perfusion", "145")
    page.fill("#wga-set-pool", "78")
    trial = gas()
    assert trial["state"] == half["state"] and half["row"]["flow"] == trial["row"]["flow"]
    assert trial["row"]["bed"]["o2"] == pytest.approx(half["row"]["bed"]["o2"] / 1.45)
    assert trial["transit"]["seconds"] < half["transit"]["seconds"]
    assert not trial["row"]["bed"]["edge"]
    tap("locale")
    assert gas()["transit"] == trial["transit"] and gas()["row"] == trial["row"]
    with page.expect_download() as got:
        tap("ga-transitCSV")
    with got.value.path().open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 101 and all(r["source"] == "simulation" for r in rows)
    assert float(rows[50]["blood_ml"]) == pytest.approx(trial["transit"]["blood"])
    assert float(rows[50]["co2_output_ml"]) == pytest.approx(trial["transit"]["output"])
    tap("ga-undo")
    assert gas()["row"] == start["row"]
    tap("ga-track")
    assert gas()["mode"] == "vessel" and gas()["transit"] == half["transit"]
    tap("locale")
    assert day == page.text_content("#w-events")
    tap("ga-close")
    assert not gas() and not any(event.is_set() for event in started.values())


def test_whole_body_void_replay_keeps_the_same_mixture_across_clocks_and_languages(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/void", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wvo-chart:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda req: requests.append(req.url))
    page.context.set_offline(True)

    def replay():
        return page.evaluate(api + ".voidReplay")

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def csv_rows(key):
        with page.expect_download() as saved:
            tap(key)
        with saved.value.path().open(encoding="utf-8", newline="") as f:
            return list(csv.DictReader(f))

    initial = replay()
    assert initial["minute"] == 45 and initial["sample"]["preview"]
    assert initial["frame"]["out"] == 0 and initial["frame"]["left"] == pytest.approx(136)
    assert page.locator("#w-voidBoard").is_visible()
    assert page.locator('#w-voidBoard a[href="./research/void.html"]').is_visible()
    events_before = page.text_content("#w-events")
    page.fill("#wvo-percent", "75")
    assert page.text_content("#w-events") == events_before
    tap("vo-apply")
    assert not replay()["sample"]["preview"]
    assert replay()["sample"]["ml"] == pytest.approx(102)
    assert page.text_content("#w-events") != events_before
    tap("vo-undo")
    assert replay()["sample"] == initial["sample"]
    assert page.text_content("#w-events") == events_before
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤에 소변, 배뇨 과정 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".voidReplay?.minute === 80")
    case = replay()
    sample = case["sample"]
    assert case["view"] == "cut" and not sample["preview"] and case["extrapolated"]
    assert sample["mgDl"] == pytest.approx(5.97533156)
    assert sample["ml"] == pytest.approx(164)
    assert case["total"] == pytest.approx(164 / 11.47)
    assert "0.00598% w/v" in page.text_content("#wvo-wv")
    assert page.locator("#wvo-warning").is_visible()
    original = page.text_content("#w-events")
    start, before, early, window, later = case["sources"]
    assert start["ml"] == pytest.approx(100)
    assert before["ml"] == pytest.approx(4)
    assert early["ml"] == pytest.approx(40)
    assert window["ml"] == pytest.approx(20) and later["ml"] == 0
    assert window["massShare"] > window["volumeShare"]
    tap("vo-window-15")
    assert replay()["sources"][3]["ml"] == pytest.approx(8)
    tap("vo-peak")
    peak = replay()
    assert peak["frame"]["rate"] == pytest.approx(22.94)
    assert peak["frame"]["out"] == pytest.approx(0.35 * sample["ml"])
    page.select_option("#wvo-clock", "root")
    page.select_option("#wvo-shape", "pooled")
    changed = replay()
    assert changed["central"] == pytest.approx(0.88737497 * 164**0.5)
    assert changed["cursor"] != peak["cursor"]
    for key in ("left", "mass", "out", "glucose"):
        assert changed["frame"][key] == pytest.approx(peak["frame"][key])
    tap("vo-shell")
    tap("locale")
    assert replay()["view"] == "shell" and replay()["sample"] == sample
    assert replay()["frame"] == changed["frame"]
    assert page.text_content("#wvo-badge") == "Scheduled"
    english_events = page.text_content("#w-events")
    page.select_option("#wvo-clock", "firstRoot")
    page.fill("#wvo-v0", "175")
    page.fill("#wvo-q0", "14")
    assert replay()["total"] == pytest.approx((164 * 175) ** 0.5 / 14)
    page.fill("#wvo-percent", "50")
    assert replay()["sample"]["preview"]
    tap("vo-end")
    left = replay()["frame"]
    assert left["left"] == pytest.approx(82)
    assert left["glucose"] == pytest.approx(sample["mg"] / 2)
    assert left["cup"] == pytest.approx(sample["mgDl"])
    rates = csv_rows("vo-csv")
    assert rates[0]["sample_mg_dl"] == "" and rates[-1]["calibration_ml"] == "175"
    assert float(rates[-1]["out_ml"]) == pytest.approx(82)
    assert float(rates[-1]["left_glucose_mg"]) == pytest.approx(sample["mg"] / 2)
    parts = csv_rows("vo-rows")
    assert len(parts) == 81 and parts[-1]["formed_end_min"] == "75"
    assert sum(float(row["scheduled_glucose_mg"]) for row in parts) == pytest.approx(sample["mg"] / 2)
    assert page.locator("#wvo-caution").is_visible()
    assert page.text_content("#w-events") == english_events
    tap("vo-apply")
    updated = replay()["sample"]
    assert not updated["preview"] and updated["percent"] == 50
    assert updated["mgDl"] == pytest.approx(sample["mgDl"])
    assert updated["remaining"] == pytest.approx(82)
    assert page.locator("#wvo-event option").count() == 1
    tap("vo-undo")
    assert replay()["sample"] == sample
    assert page.text_content("#w-events") == english_events
    tap("vo-reset")
    assert replay()["sample"] == sample
    tap("vo-fill")
    page.fill("#wvo-seek", "5000")
    fill = replay()
    assert fill["mode"] == "fill" and fill["playingAt"] == 40 and fill["minute"] == 80
    assert fill["frame"]["left"] == pytest.approx(132)
    tap("vo-end")
    assert replay()["frame"]["left"] == pytest.approx(164)
    page.fill("#wvo-seek", "9900")
    tap("vo-play")
    page.wait_for_function(api + ".voidReplay.mode === 'out' && " + api + ".voidReplay.cursor > 0")
    tap("vo-play")
    assert replay()["view"] == "cut" and not replay()["playing"]
    tap("vo-end")
    empty = replay()
    assert empty["frame"]["bladder"] is None and empty["frame"]["left"] == 0
    assert empty["geometry"] == 40 and page.locator("#wvo-limit").is_visible()
    tap("locale")
    assert page.text_content("#w-events") == original
    tap("vo-whole")
    assert page.evaluate(api + ".response.key") == "concentration"
    tap("vo-open")
    assert replay()["sample"] == sample
    tap("vo-anatomy")
    assert page.evaluate(api + ".tract") and not replay()
    tap("vo-open")
    assert replay()["sample"] == sample
    for width, height in ((320, 586), (390, 844), (635, 360), (963, 720)):
        page.set_viewport_size({"width": width, "height": height})
        page.wait_for_function("""() => {
          const root = document.getElementById('w-void');
          return [...root.querySelectorAll('button,select,input')].filter(e=>e.offsetWidth).every(e=>{
            const b=e.getBoundingClientRect();
            return b.left>=0 && b.right<=innerWidth &&
                e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
          });
        }""")
    tap("vo-close")
    assert not replay() and page.evaluate(api + ".minute") == 80
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_climates_preview_replay_and_undo_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/thermal/compare", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wht-abField:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def heat():
        return page.evaluate(api + ".thermal")

    def compare():
        return heat()["comparison"]

    def tap(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def say(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_function("!document.querySelector('#w-prompt').value")

    original = page.text_content("#w-events")
    assert heat()["mode"] == "compare" and heat()["minute"] == 60 and heat()["site"] == 3
    assert heat()["values"] == pytest.approx([-0.06188559, 0.13576582])
    assert compare()["experiment"]["apply"] == "add"
    assert page.locator("#w-abBoard button").count() == 10
    tap("ht-ab-view-skin")
    assert page.input_value("#wht-abField") == "skin"
    assert heat()["values"] == pytest.approx([34.45658, 35.05019])
    # Both halves of the surface control the same camera.
    box = page.locator("#w-surface").bounding_box()
    for fraction in (0.25, 0.75):
        yaw = heat()["yaw"]
        x, y = box["x"] + box["width"] * fraction, box["y"] + box["height"] * 0.37
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + 32, y - 5)
        page.mouse.up()
        assert heat()["yaw"] != yaw
    tap("ht-ab-start")
    assert heat()["minute"] == 45 and heat()["values"][0] == heat()["values"][1]
    tap("ht-ab-later")
    assert heat()["minute"] == 65
    assert heat()["values"] == pytest.approx([33.17143, 33.293556])
    assert all(row["room"]["temperature"] == 22 for row in compare()["details"])
    tap("ht-ab-end")
    page.fill("#wht-abRh", "40")
    assert heat()["values"][0] == heat()["values"][1]
    assert page.locator('[data-w="ht-ab-max"]').is_disabled()
    page.fill("#wht-abRh", "68")
    page.select_option("#wht-abField", "artery")
    tap("ht-ab-max")
    assert heat()["site"] == compare()["largest"]
    before = heat()
    tap("locale")
    assert heat() == before
    tap("locale")
    assert heat() == before
    assert page.text_content("#w-events") == original
    tap("ht-ab-edit")
    page.fill("#wht-abLength", "400")
    tap("ht-ab-solve")
    assert compare()["editing"] and heat()["minute"] == 60
    tap("ht-ab-copy")
    page.fill("#wht-ab1amount", "35")
    page.fill("#wht-ab1humidity", "90")
    page.fill("#wht-abLength", "15")
    tap("ht-ab-solve")
    assert compare()["reasons"] == [None, "vapor"]
    assert heat()["values"][0] is not None and heat()["values"][1] is None
    assert page.locator("#wht-alert").is_visible()
    with page.expect_download() as saved:
        tap("ht-ab-csv")
    with saved.value.path().open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 722 and rows[121]["status"] == "vapor"
    assert rows[121]["skin_C"] == "" and rows[120]["arm"] == "A"
    assert float(rows[120]["arterial_C"]) == pytest.approx(heat()["values"][0])
    page.fill("#wht-abRh", "55")
    assert not heat()["blocked"]
    for w, h in [(320, 586), (390, 844), (568, 320), (768, 1024), (1440, 900)]:
        page.set_viewport_size({"width": w, "height": h})
        for action in ("edit", "cancel"):
            tap("ht-ab-" + action)
            assert page.evaluate("""() => {
                const dock = document.getElementById('wht-dock');
                const tools = [...document.querySelectorAll('#w-thermal :is(input,button,select)')]
                    .filter(e => e.offsetWidth && e.offsetHeight);
                return dock.scrollWidth <= dock.clientWidth + 1 && tools.length > 12 &&
                    tools.every(e => {
                        const r = e.getBoundingClientRect();
                        return r.left >= 0 && r.right <= innerWidth &&
                          e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
                    });
            }""")
    demand = compare()["details"][1]["demand"]
    tap("ht-ab-apply")
    assert heat()["appended"] and heat()["sweat"]["demand"] == pytest.approx(demand)
    assert page.text_content("#w-events") != original and page.locator("#w-abBoard").is_hidden()
    tap("ht-climate")
    assert page.text_content("#w-events") == original
    say("전신으로 돌아가")
    say("32.5도에서 습도 35%와 55%를 풍속 0.7m/s 10분 비교해줘")
    pair = compare()["experiment"]
    assert pair["at"] == 60 and heat()["minute"] == 70
    assert [e["humidity"] for e in pair["events"]] == [35, 55]
    assert pair["events"][1]["air"] == 0.7 and page.text_content("#w-events") == original
    tap("ht-ab-apply")
    first = page.text_content("#w-events")
    tap("ht-mode-compare")
    assert compare()["experiment"]["apply"] == "replace"
    tap("ht-ab-edit")
    page.fill("#wht-abLength", "12")
    tap("ht-ab-solve")
    assert compare()["experiment"]["apply"] == "overlap"
    assert page.locator('[data-w="ht-ab-apply"]').is_disabled()
    tap("ht-ab-edit")
    page.fill("#wht-abLength", "10")
    tap("ht-ab-solve")
    page.fill("#wht-abRh", "75")
    tap("ht-ab-apply")
    assert heat()["appended"] and page.text_content("#w-events") != first
    tap("ht-climate")
    assert page.text_content("#w-events") == first
    assert not page.evaluate(api + ".shaderErrors")
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_muscle_oxygen_keeps_crank_measurement_and_day_separate_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/oxygen", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-oxygen[data-dual=true] #wmo-load:visible")
    api = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)

    def read():
        return page.evaluate(api)

    def oxygen():
        return read()["oxygen"]

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    original = page.text_content("#w-events")
    first = oxygen()
    assert first["count"] == 149 and first["index"] == 3 and first["site"] == 0
    assert [d[1] for d in first["delta"]] == [-16.117, 3.3, 6.383, -3.583]
    assert read()["columns"] == 2
    assert page.locator('#w-oxygen a[href="./research/oxygen.html"]').is_visible()
    assert page.locator('#w-regions [aria-pressed=true]').get_attribute("data-w") == "region-oxygen"
    # Independent orbits, common pose.
    box = page.locator("#w-surface").bounding_box()
    for side in (1, 0):
        x = box["x"] + box["width"] * (0.25 + side / 2)
        y = box["y"] + box["height"] * 0.37
        yaw = oxygen()["yaw"]
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x - 32, y + 7)
        page.mouse.up()
        assert (oxygen()["yaw"] != yaw) == (side == 0)
    page.fill("#wmo-crank", "66.7")
    crank = oxygen()
    assert crank["phase"] == 66.7 and crank["angle"] != first["angle"]
    assert crank["anchors"] != first["anchors"] and crank["revision"] == first["revision"]
    click("oxy-play")
    page.wait_for_function(api + ".oxygen.phase !== 66.7")
    click("oxy-play")
    paused = oxygen()
    assert not paused["playing"] and paused["delta"] == first["delta"]
    for mode in ("blood", "bone", "muscle", "sites"):
        click("oxy-mode-" + mode)
        assert oxygen()["mode"] == mode and oxygen()["anchors"] == paused["anchors"]
    click("oxy-site-2")
    click("oxy-focus")
    assert oxygen()["focus"] and oxygen()["site"] == 2
    click("oxy-trace")
    page.fill("#wmo-seek", "1")
    assert oxygen()["bin"] == 1 and oxygen()["lactate"] == first["lactate"]
    assert oxygen()["delta"] != first["delta"]
    click("oxy-trace")
    page.fill("#wmo-load", "3.5")
    assert oxygen()["lactate"][1] == 5.6
    click("oxy-fixed")
    assert oxygen()["lactate"][1] == 3.9
    assert page.locator('[data-w="oxy-append"]').is_disabled()
    page.fill("#wmo-load", "2.5")
    assert page.text_content("#w-events") == original and read()["minute"] == 45
    click("oxy-append")
    assert oxygen()["appended"] and read()["minute"] == 72
    assert oxygen()["work"]["watts"] == pytest.approx(179.8)
    page.fill("#wmo-seek", "1")
    assert read()["minute"] == 66 and oxygen()["work"]["index"] == 1
    click("oxy-trace")
    page.fill("#wmo-seek", "4")
    assert read()["minute"] == 66 and oxygen()["bin"] == 4
    for w, h in [(320, 586), (390, 844), (441, 308), (568, 320), (980, 720), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function(api + f".columns === {1 if h <= 320 else 2}")
        page.wait_for_function("""() => {
            const elements=[...document.querySelectorAll('#w-oxygen :is(input,button,a)')]
               .filter(e=>e.offsetWidth);
            const nav=document.querySelector('#w-regions').getBoundingClientRect();
            return elements.length>=20 && document.getElementById('wmo-space').clientHeight>95 &&
              elements.every(el=>{
                const r=el.getBoundingClientRect();
                return r.left>=0 && r.right<=innerWidth && r.bottom<=nav.top &&
                  [.25,.5,.75].every(t=>el.contains(document.elementFromPoint(r.x+r.width/2,r.top+r.height*t)));
              });
        }""")
        if h <= 320:
            click("oxy-context")
            assert oxygen()["avatar"] and oxygen()["phase"] == paused["phase"]
            click("oxy-context")
            assert not oxygen()["avatar"]
    click("oxy-append")
    assert not oxygen()["appended"] and read()["minute"] == 45
    assert page.text_content("#w-events") == original
    click("region-state")
    assert read()["oxygen"] is None
    page.fill("#w-prompt", "실내 자전거 150W 90rpm 12분, 종아리 산소 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(api + ".oxygen?.locked")
    assert read()["minute"] == 12 and oxygen()["site"] == 2
    assert oxygen()["work"]["watts"] == 150 and oxygen()["work"]["rpm"] == 90
    assert oxygen()["power"] == 2 and not oxygen()["appended"]
    click("region-hand")
    assert read()["oxygen"] is None and read()["hand"] and read()["minute"] == 12
    click("region-oxygen")
    assert oxygen()["work"]["watts"] == 150 and page.url == base + "#world/oxygen"
    assert not read()["shaderErrors"]
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_hand_two_orbits_share_the_same_articulation_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/hand/b2/body", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#w-hand[data-dual=true] #wfg-arm:visible")
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)
    original = page.text_content("#w-events")

    def read():
        return page.evaluate(diag)

    def hand():
        target = read()["hand"]
        if target["arm"]:
            assert target["gap"] == pytest.approx(target["arm"]["gap"], abs=1e-5)
        return target

    def press(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    assert hand()["key"] == "B2" and hand()["arm"]["dual"]
    assert read()["columns"] == 2
    assert page.url == base + "#world/hand/b2/body"
    original_gap = hand()["gap"]
    before = hand()["arm"]
    press("hand-upper")
    page.fill("#wfg-lift", "75")
    page.fill("#wfg-bend", "97")
    page.fill("#wfg-roll", "51")
    arm = hand()["arm"]
    assert arm["upper"] and arm["wrist"] != before["wrist"]
    assert (arm["lift"], arm["bend"], arm["roll"]) == (75, 97, 51)
    assert hand()["gap"] == original_gap
    # Drag each viewport. Only the orbit on that side may change.
    box = page.locator("#w-surface").bounding_box()
    for side in (1, 0):
        x, y = box["x"] + box["width"] * (0.25 + side / 2), box["y"] + box["height"] * 0.38
        previous = hand()["arm"]["yaw"]
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x - 30, y + 10)
        page.mouse.up()
        assert (hand()["arm"]["yaw"] != previous) == (side == 0)
    press("hand-arm-reset")
    assert hand()["arm"] == {**before, "upper": True}
    page.select_option("#wfg-action", "B6")
    assert page.url == base + "#world/hand/b6/body"
    press("hand-mode-bone")
    source = hand()["source"]
    page.fill("#wfg-number", "29")
    assert hand()["target"] == 29 and hand()["source"] == source
    page.fill("#wfg-position", "468")
    press("hand-play")
    page.wait_for_function(diag + ".hand.time === " + diag + ".hand.end")
    assert hand()["target"] == 29 and not hand()["playing"]
    press("hand-body")
    assert read()["columns"] == 1 and not hand()["arm"]
    assert hand()["target"] == 29 and page.url == base + "#world/hand/b6"
    press("hand-body")
    assert hand()["target"] == 29 and hand()["arm"]["upper"]
    page.select_option("#wfg-action", "B14")
    assert hand()["target"] < -60 and not hand()["edits"]
    press("hand-recal")
    assert hand()["target"] > 15
    for w, h in [(320, 586), (390, 844), (568, 320), (940, 680), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function(
            """() => {
            const inputs=[...document.querySelectorAll('#w-hand :is(input,button,a,select)')]
                .filter(el=>el.offsetWidth);
            const nav=document.querySelector('#w-regions').getBoundingClientRect();
            return inputs.length>=28 && inputs.every(el=>{
                const r=el.getBoundingClientRect();
                return r.left>=0 && r.right<=innerWidth && r.bottom<=nav.top &&
                    [0.25,0.5,0.75].every(t=>el.contains(
                        document.elementFromPoint(r.left+r.width/2,r.top+r.height*t)));
            });
            }"""
        )
        page.wait_for_function(diag + f".columns === {1 if h == 320 else 2}")
        assert hand()["target"] > 15 and hand()["arm"]["upper"]
    press("region-state")
    assert read()["hand"] is None and read()["minute"] == 45
    assert original == page.text_content("#w-events")
    page.fill("#w-prompt", "전신에서 오른손으로 브이 해줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".hand?.arm?.dual")
    assert hand()["key"] == "B2" and read()["minute"] == 45
    assert original == page.text_content("#w-events")
    page.keyboard.press("Escape")
    assert hand()["arm"] is None and page.url == base + "#world/hand/b2"
    assert not requests and not any(event.is_set() for event in started.values())


def test_whole_body_achilles_speeds_compare_equal_phase_and_elapsed_time_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/achilles/speeds", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-paces=true] #wsp-dock:visible")
    requests = []
    page.on("request", lambda r: requests.append(r.url))
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def data():
        return page.evaluate(diag + ".speeds")

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def reachable():
        page.wait_for_function("""() => {
          const nav = document.querySelector("#w-regions").getBoundingClientRect();
          const dock = document.querySelector("#wsp-dock");
          const controls = [...document.querySelectorAll("#w-paces :is(button,input,a)")]
            .filter(b => b.offsetWidth);
          return controls.length >= 21 && dock.clientWidth >= dock.scrollWidth && controls.every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
              [0.25, 0.5, 0.75].every(y => b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height*y)));
          });
        }""")

    assert page.locator('#w-paces a[href="./research/achilles.html"]').is_visible()
    original = page.text_content("#w-events")
    assert page.evaluate(diag + ".achilles") is None
    assert data()["phase"] == 72
    assert data()["prior"] is None
    slow, normal = data()["records"]
    assert slow["phase"] == normal["phase"]
    assert slow["ms"] > normal["ms"]
    assert normal["force"] == pytest.approx(2086.061, abs=0.001)
    click("pace-time")
    assert data()["records"][1]["ended"]
    assert page.text_content("#wsp-value1") == "—"
    assert not page.locator("#wsp-dot1").is_visible()
    page.fill("#wsp-phase", "50")
    slow, normal = data()["records"]
    assert slow["ms"] == pytest.approx(normal["ms"]) and slow["phase"] < normal["phase"]
    click("pace-end")
    assert not data()["records"][1]["ended"] and data()["records"][1]["phase"] == 100
    click("pace-end")
    assert data()["records"][1]["ended"] and data()["phase"] == 100
    click("pace-start")
    assert [q["length"] for q in data()["records"]] == [0, 0]
    click("pace-normalized")
    for mode, triangles in [("deep", 247258), ("chain", 74730), ("bone", 178880), ("calf", 285272)]:
        click("pace-mode-" + mode)
        assert data()["mode"] == mode and all(p["triangles"] == triangles for p in data()["poses"])
    for key, peak, phase in [("energy", 8.47118, 72), ("length", 9.73375, 73), ("strain", 4.26584, 73)]:
        click("pace-value-" + key)
        click("pace-peak-1")
        assert data()["channel"] == key and data()["phase"] == phase
        assert data()["records"][1][key] == pytest.approx(peak, abs=1e-5)
    click("pace-zoom")
    click("pace-prior")
    click("pace-peak-0")
    page.press("#wsp-peak", "End")
    high = data()
    assert high["prior"] == 3590 and high["phase"] == 74 and high["focal"]
    assert high["records"][1]["estimate"] > high["records"][1]["force"]
    page.press("#wsp-peak", "Home")
    low = data()
    assert low["prior"] == 609 and low["records"][1]["estimate"] < low["records"][1]["force"]
    assert high["poses"] == low["poses"]
    assert high["records"][0] == low["records"][0] and low["records"][0]["estimate"] is None
    for i, pose in enumerate(low["poses"]):
        assert abs(pose["span"] - low["records"][i]["distance"]) < 0.00004
    for w, h in [(390, 844), (320, 586), (844, 390), (568, 320), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("w => innerWidth === w", arg=w)
        reachable()
        if w == 568:
            click("pace-wide")
            reachable()
            click("pace-wide")
    page.press("#wsp-peak", "Escape")
    assert data()["prior"] is None and data()["focal"]
    click("pace-single")
    assert data() is None and page.url == base + "#world/achilles"
    single = page.evaluate(diag + ".achilles")
    assert single["focal"] and single["phase"] == 74 and single["prior"] is None
    click("pace-open")
    assert data()["phase"] == 74 and data()["focal"]
    page.fill("#wsp-phase", "96")
    click("pace-play")
    page.wait_for_function(diag + ".speeds?.phase === 100")
    assert not data()["playing"]
    click("region-state")
    assert data() is None
    assert page.evaluate(diag + ".minute") == 45 and page.text_content("#w-events") == original
    page.fill("#w-prompt", "20분 걷고 1분 뒤에 아킬레스건 탄성 에너지 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".speeds?.channel === 'energy'")
    assert page.evaluate(diag + ".minute") == 21
    assert not any(event.is_set() for event in started.values())
    assert not requests


def test_whole_body_achilles_stance_connects_to_the_same_stride_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/achilles", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-achilles=true] #wat-dock:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def calf():
        return page.evaluate(diag + ".achilles")

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()


    def reachable():
        page.wait_for_function("""() => {
          const nav = document.querySelector("#w-regions").getBoundingClientRect();
          const dock = document.querySelector("#wat-dock");
          const controls = [...document.querySelectorAll("#w-achilles button,#w-achilles input")]
            .filter(b => b.offsetWidth);
          return controls.length >= 14 && dock.clientWidth >= dock.scrollWidth && controls.every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
              [0.25, 0.5, 0.75].every(y => b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height*y)));
          });
        }""")

    original = page.text_content("#w-events")
    current = calf()
    assert current["linked"] and current["channel"] == "force"
    assert current["force"] == pytest.approx(1931.571)
    assert current["span"] == pytest.approx(current["distance"])
    assert current["estimate"] is None and current["prior"] is None
    assert current["speed"] == pytest.approx(5.602)
    assert current["studySpeed"] == pytest.approx(3.96)
    assert page.evaluate(diag + ".minute") == 45
    for mode, triangles in [("deep", 247258), ("chain", 74730), ("bone", 178880), ("calf", 285272)]:
        click("achilles-mode-" + mode)
        layer = calf()
        assert layer["mode"] == mode and layer["triangles"] == triangles
        assert layer["revision"] == current["revision"]
    click("achilles-focus")
    assert calf()["focal"]
    click("achilles-peak-length")
    assert calf()["length"] == pytest.approx(9.3327)
    click("achilles-peak-emg")
    assert calf()["phase"] == pytest.approx(6200 / 99)
    click("achilles-prior")
    page.press("#wat-peak", "End")
    upper = calf()
    assert upper["estimate"] > upper["force"] and upper["prior"] == 2767
    page.press("#wat-peak", "Home")
    lower = calf()
    assert lower["estimate"] < lower["force"] and lower["prior"] == 1235
    for k in ("force", "length", "span", "phase", "gait", "emg", "revision"):
        assert upper[k] == lower[k]
    for w, h in [(390, 844), (320, 586), (844, 390), (568, 320), (1360, 860)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("w => innerWidth === w", arg=w)
        reachable()
    page.press("#wat-peak", "Escape")
    assert calf()["estimate"] is None and calf()["focal"]
    click("achilles-start")
    assert calf()["length"] == 0 and calf()["force"] < 0 and calf()["span"] == pytest.approx(191.3)
    page.fill("#wat-phase", "95")
    click("achilles-play")
    page.wait_for_function(diag + ".achilles?.phase === 100")
    assert not calf()["playing"] and calf()["gait"] == pytest.approx(calf()["stance"])
    click("achilles-play")
    page.wait_for_function(diag + ".achilles?.playing")
    click("achilles-play")
    page.fill("#wat-phase", "66.6")
    gait = calf()["gait"]
    click("achilles-body")
    stride = page.evaluate(diag + ".stride")
    assert calf() is None and page.url == base + "#world"
    assert not stride["playing"] and stride["current"]["phase"] == pytest.approx(gait)
    click("achilles-open")
    assert calf()["phase"] == pytest.approx(66.6) and calf()["gait"] == pytest.approx(gait)
    assert page.text_content("#w-events") == original
    assert page.evaluate(diag + ".minute") == 45
    page.evaluate("location.hash = '#world/heart'")
    page.wait_for_function(diag + ".heart?.mode === 'four'")
    assert calf() is None
    click("region-achilles")
    assert page.url == base + "#world/achilles"
    page.fill("#w-prompt", "가자미근 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".achilles?.mode === 'deep'")
    page.fill("#w-prompt", "20분 걷고 1분 뒤에 아킬레스건 길이 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".achilles?.channel === 'length'")
    assert page.evaluate(diag + ".minute") == 21 and not calf()["linked"]
    assert calf()["speed"] == pytest.approx(4.158)
    click("achilles-body")
    assert page.evaluate(diag + ".stride") is None and calf() is None
    assert page.evaluate(diag + ".minute") == 21
    assert not any(event.is_set() for event in started.values())


def test_whole_body_perfusion_partitions_flow_and_preserves_probe_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/perfusion", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-heart=true] #wpf-dock:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def regional():
        return page.evaluate(diag + ".perfusion")

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def same_instant(before, after):
        for key in ("minute", "phase", "breath", "stroke", "hr"):
            assert before[key] == pytest.approx(after[key])

    def reachable():
        page.wait_for_function("""() => {
          const nav = document.querySelector("#w-regions").getBoundingClientRect();
          const dock = document.querySelector("#wpf-dock");
          const buttons = [...document.querySelectorAll("#w-perfusion button")].filter(b => b.offsetWidth);
          return buttons.length === 11 && dock.clientWidth >= dock.scrollWidth && buttons.every(b => {
            const r = b.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
              b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
          });
        }""")

    current = regional()
    assert current["minute"] == 45 and current["selected"] == 5 and current["enabled"]
    assert current["activity"] == "gait" and not current["recovering"]
    assert sum(r["litres"] for r in current["regions"]) == pytest.approx(current["output"])
    assert sum(r["share"] for r in current["regions"]) == pytest.approx(1)
    assert current["after"] > current["before"] > 0
    assert current["after"] == pytest.approx(current["regions"][5]["litres"])
    assert page.get_attribute("#wpf-origin", "data-high") == "false"
    reachable()
    click("perfusion-fixed")
    fixed = regional()
    same_instant(current, fixed)
    assert not fixed["enabled"] and fixed["output"] == current["output"]
    assert fixed["after"] == pytest.approx(current["after"])
    assert fixed["regions"][5]["litres"] == pytest.approx(current["before"])
    click("pulse-open-current")
    assert page.url == base + "#world/pulse" and regional() is None
    leg = page.evaluate(diag + ".pulse")
    same_instant(fixed, leg)
    assert leg["id"] == 44 and leg["key"] == "FJ3466" and not leg["regional"]
    assert leg["mean"] * 0.12 == pytest.approx(fixed["before"])
    assert page.get_attribute("#wpl-map", "data-fixed") == "true"
    click("pulse-arrive")
    arrival = page.evaluate(diag + ".pulse")
    click("pulse-open-map")
    assert page.url == base + "#world/perfusion"
    same_instant(regional(), arrival)
    click("perfusion-auto")
    click("pulse-open-current")
    changed = page.evaluate(diag + ".pulse")
    same_instant(arrival, changed)
    assert changed["arrival"] == pytest.approx(arrival["arrival"])
    assert changed["regional"] and changed["mean"] * 0.12 == pytest.approx(current["after"])
    click("pulse-open-map")
    click("perfusion-pick-3")
    click("perfusion-focus")
    assert regional()["focus"] and regional()["selected"] == 3
    click("pulse-open-current")
    assert page.evaluate(diag + ".pulse.id") == 36
    click("pulse-site-6")
    assert page.evaluate(diag + ".pulse.key") == "FJ1846" and page.is_disabled("#wpl-side")
    click("pulse-open-map")
    assert regional()["selected"] == 2
    for w, h in [(390, 844), (320, 586), (844, 390), (568, 320)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("w => innerWidth === w", arg=w)
        reachable()
        click("perfusion-pick-4")
        assert regional()["selected"] == 4
    page.set_viewport_size({"width": 1360, "height": 860})
    click("perfusion-heart")
    assert regional() is None and page.url == base + "#world/heart"
    same_instant(page.evaluate(diag + ".heart"), arrival)
    page.fill("#w-prompt", "20분 걷고 1분 뒤에 다리 혈류 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".perfusion?.selected === 5")
    recovery = regional()
    assert recovery["minute"] == 21 and recovery["recovering"]
    assert recovery["before"] < recovery["after"] < current["after"]
    page.fill("#w-prompt", "신장 혈류 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".perfusion?.selected === 3")
    same_instant(regional(), recovery)
    click("region-state")
    assert regional() is None and page.url == base + "#world"
    assert not any(event.is_set() for event in started.values())


def test_whole_body_pulse_tracks_one_beat_and_mapped_arteries_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/pulse", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-heart=true] #wpl-dock:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def pulse():
        return page.evaluate(diag + ".pulse")

    def click(key):
        page.locator(f'#hwm-world [data-w="{key}"]:visible').first.click()

    def controls():
        page.wait_for_function("""() => {
          const dock = document.getElementById("wpl-dock");
          const nav = document.getElementById("w-regions").getBoundingClientRect();
          const buttons = [...document.querySelectorAll("#w-pulse button,#w-pulse input")]
            .filter(b => b.offsetWidth);
          return buttons.length >= 12 && dock.clientWidth >= dock.scrollWidth &&
            buttons.every(b => {
              const r = b.getBoundingClientRect();
              return r.x >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
                b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
            });
        }""")

    first = pulse()
    assert first["minute"] == 45 and first["id"] == 22 and first["key"] == "FJ2242"
    assert first["slow"] and not first["playing"] and first["emphasis"]
    assert first["arrival"] == pytest.approx(107.156, abs=0.001)
    assert first["output"] == pytest.approx(first["stroke"] * first["hr"] / 1000)
    controls()
    click("pulse-arrive")
    arrival = pulse()
    assert arrival["elapsed"] == pytest.approx(first["arrival"])
    click("pulse-peak")
    peak = pulse()
    assert peak["elapsed"] == pytest.approx(first["peak"])
    assert peak["pressureChange"] > arrival["pressureChange"]
    assert peak["phase"] > arrival["phase"] > first["phase"]
    click("pulse-focus")
    assert pulse()["focus"]
    click("pulse-side")
    assert pulse()["id"] == 8 and pulse()["arrival"] < first["arrival"]
    click("pulse-site-3")
    click("pulse-settings")
    page.fill("#wpl-speed", "75")
    click("pulse-boost")
    click("pulse-branches")
    controls()
    click("pulse-settings")
    click("pulse-arrive")
    ankle = pulse()
    assert ankle["id"] == 54 and ankle["arrival"] == pytest.approx(179.00776 / 0.75, abs=0.001)
    assert ankle["elapsed"] == pytest.approx(ankle["arrival"])
    assert ankle["scale"] == 0.75 and ankle["branches"] and not ankle["emphasis"]
    assert page.inner_text("#wpl-scale") == "0.75×" and page.is_visible("#wpl-scale")
    click("pulse-heart")
    heart = page.evaluate(diag + ".heart")
    assert pulse() is None and page.url == base + "#world/heart"
    for key in ("minute", "phase", "breath", "hr", "stroke"):
        assert heart[key] == pytest.approx(ankle[key])
    click("heart-es")
    click("heart-pulse")
    assert page.url == base + "#world/pulse"
    assert pulse()["id"] == ankle["id"] and pulse()["scale"] == ankle["scale"]
    assert pulse()["phase"] == pytest.approx(0.325)
    click("pulse-settings")
    click("pulse-default")
    assert pulse()["scale"] == 1
    click("pulse-settings")
    page.fill("#wpl-phase", "435")
    assert pulse()["phase"] == pytest.approx(0.435)
    click("pulse-zero")
    click("pulse-play")
    page.wait_for_function(diag + ".pulse.phase > 0")
    click("pulse-play")
    assert pulse()["minute"] == 45 and not pulse()["playing"]
    for w, h in [(844, 390), (390, 844), (320, 586)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("w => innerWidth === w", arg=w)
        controls()
        click("pulse-settings")
        controls()
        click("pulse-settings")
    click("tab-entry")
    page.fill("#w-prompt", "20분 걷고 10분 뒤 발목 맥파 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".pulse?.id === 48")
    assert pulse()["minute"] == 30
    click("region-state")
    assert pulse() is None and page.url == base + "#world"
    assert not any(event.is_set() for event in started.values())


def test_whole_body_heart_sections_measure_the_same_beat_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 860})
    page.goto(base + "#world/heart", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-heart=true] #wh-dock:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def heart():
        return page.evaluate(diag + ".heart")

    def check_controls():
        assert page.evaluate("""() => {
          const dock = document.getElementById("wh-dock");
          const f = document.getElementById("w-frame").getBoundingClientRect();
          const nav = document.getElementById("w-regions").getBoundingClientRect();
          const buttons = [...dock.querySelectorAll("button, input")].filter(x => x.offsetWidth);
          return buttons.length >= 10 && dock.clientWidth >= dock.scrollWidth &&
            dock.getBoundingClientRect().top - f.top > 125 &&
            buttons.every(b => {
              const r = b.getBoundingClientRect();
              return r.x >= 0 && r.right <= innerWidth && r.bottom <= nav.top &&
                b.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
            });
        }""")

    check_controls()
    first = heart()
    assert first["mode"] == "four" and first["minute"] == 45 and not first["playing"]
    assert first["phase"] == first["pump"] == first["depth"] == 0
    assert first["areas"] == pytest.approx([24.2363, 20.8517, 12.8167, 13.2444], abs=0.001)
    assert page.locator(".wh-tag:visible").count() == 4
    assert float(page.inner_text("#wh-ml")) == pytest.approx(first["full"], abs=0.051)
    canvas = page.locator("#w-surface canvas:visible")
    rect = canvas.bounding_box()
    page.mouse.click(rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] * 0.42)
    assert heart()["part"] == "FJ2428" and "FJ2428" in page.inner_text("#wh-part")
    page.click("#wh-part")
    assert heart()["part"] is None
    click("heart-es")
    last = heart()
    assert last["pump"] == pytest.approx(1) and last["phase"] == pytest.approx(0.325)
    assert first["ventricle"] - last["ventricle"] == pytest.approx(first["stroke"])
    assert last["ventricle"] == pytest.approx(first["full"] * last["ratio"], abs=0.001)
    assert first["areas"][0] > last["areas"][0] and last["areas"][2] > first["areas"][2]
    page.fill("#wh-depth", "8")
    cut = heart()
    assert cut["areas"] != last["areas"] and cut["cast"] == last["cast"] and cut["depth"] == 8
    page.fill("#wh-phase", "666")
    moved = heart()
    assert moved["phase"] == pytest.approx(0.666) and not moved["playing"]
    assert moved["minute"] == first["minute"]
    assert moved["ventricle"] == pytest.approx(first["full"] * moved["ratio"], abs=0.001)
    click("heart-short")
    click("heart-ed")
    assert heart()["areas"] == pytest.approx([16.878, 21.898, 0, 0], abs=0.001)
    assert heart()["breath"] == pytest.approx(first["breath"])
    for key in ("valves", "surface", "casts"):
        click("heart-" + key)
        assert heart()["mode"] == key and heart()["areas"] is None
        assert page.locator("#wh-depth").is_hidden()
    click("heart-slow")
    click("heart-play")
    page.wait_for_function(diag + ".heart.phase > 0")
    click("heart-play")
    saved = heart()
    assert saved["slow"] and not saved["playing"] and saved["minute"] == first["minute"]
    click("region-chest")
    chest = page.evaluate(diag + ".chest")
    assert chest["beat"] == saved["phase"] and chest["phase"] == saved["breath"]
    assert heart() is None and page.url == base + "#world/chest"
    click("chest-inside")
    assert page.url == base + "#world/heart"
    for w, h in [(390, 844), (320, 586)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("document.querySelector('#w-frame').offsetWidth < 390")
        check_controls()
    click("tab-entry")
    page.fill("#w-prompt", "20분 걷고 10분 뒤 심장 판막 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_function(diag + ".heart?.mode === 'valves'")
    assert heart()["minute"] == 30
    click("region-state")
    assert heart() is None and page.url == base + "#world"
    assert not any(event.is_set() for event in started.values())


def test_whole_body_chest_shares_one_breath_and_keeps_time_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/chest", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-chest=true] #wc-card:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def lungs():
        return page.evaluate(diag + ".chest")

    assert not lungs()["playing"]
    click("chest-out")
    first = lungs()
    assert first["minute"] == 45 and first["inspired"] == 0
    assert first["rate"] > 14 and first["depth"] > 500
    click("chest-in")
    top = lungs()
    assert top["phase"] == top["peak"] == 0.41
    assert top["inspired"] == pytest.approx(top["depth"])
    assert top["beat"] == pytest.approx((first["beat"] + top["elapsed"] * top["hr"] / 60) % 1)
    assert top["ventilation"] == pytest.approx(top["depth"] * top["rate"] / 1000)
    assert top["output"] == pytest.approx(top["stroke"] * top["hr"] / 1000)
    page.fill("#wc-phase", "800")
    falling = lungs()
    assert falling["airflow"] < 0 and not falling["rising"]
    assert falling["origin"] == pytest.approx(first["origin"])
    assert falling["minute"] == first["minute"]
    click("chest-airway")
    assert lungs()["airwayOnly"]
    click("chest-heart")
    click("chest-heart")
    assert lungs()["airwayOnly"]
    click("chest-slow")
    assert lungs()["slow"] and not lungs()["playing"]
    click("chest-play")
    page.wait_for_function(diag + ".chest.phase !== 0.8")
    click("chest-play")
    assert not lungs()["playing"] and lungs()["minute"] == first["minute"]
    click("chest-airway")
    page.set_viewport_size({"width": 320, "height": 586})
    click("chest-out")
    assert lungs()["inspired"] == 0 and not lungs()["airwayOnly"]
    page.set_viewport_size({"width": 390, "height": 844})
    click("views")
    click("section-1")
    assert page.evaluate(diag + ".section.mm") == 1298
    click("chest-in")
    assert lungs()["inspired"] == pytest.approx(first["depth"])
    click("section-off")
    click("pair")
    assert page.evaluate(diag + ".columns") == 2 and lungs() is None
    click("pair")
    click("preset-tract")
    assert page.url == base + "#world/tract" and lungs() is None
    assert page.evaluate(diag + ".tract.volume") > 0
    click("preset-state")
    assert page.url == base + "#world"
    assert not any(event.is_set() for event in started.values())


def test_whole_body_tract_holds_inventory_through_void_and_plane_offline(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/tract", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hwm-world[data-tract=true] #wt-volume:visible")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def inventory():
        return page.evaluate(diag + ".tract")

    assert inventory()["minute"] == 45
    page.fill("#w-prompt", "초코파이 한 상자 먹고 1시간 뒤에 소변")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wt-progress:visible")
    end = inventory()
    assert end["minute"] == 80 and end["volume"] == 0
    assert end["bladder"] is None and end["mass"] == 0 and end["shell"] == 40
    assert "40 mL" in page.inner_text("#wt-limit")
    assert "mL" in page.inner_text("#wt-withdrawal")
    assert "mg/dL" in page.inner_text("#wt-sample")
    assert "% w/v" in page.inner_text("#wt-sample")
    click("tract-before")
    full = inventory()
    assert full["volume"] == end["output"] > 40
    assert full["mass"] == pytest.approx(end["glucose"])
    assert full["percent"] == pytest.approx(full["bladder"] / 1000)
    assert page.inner_text("#wt-fraction") == f"{full['percent']:.5f}% w/v"
    assert not page.locator("#wt-limit").is_visible()
    page.fill("#wt-progress", "55")
    middle = inventory()
    assert middle["minute"] == 80 and middle["output"] == pytest.approx(full["volume"] * 0.55)
    assert middle["mass"] + middle["glucose"] == pytest.approx(full["mass"])
    assert middle["bladder"] == pytest.approx(full["bladder"])
    click("tract-bladder")
    page.set_viewport_size({"width": 320, "height": 586})
    page.locator("#w-surface").click()
    assert "FJ3149" in page.inner_text("#w-part")
    assert page.evaluate("""() => document.querySelector('#wt-event').getBoundingClientRect().bottom
        <= document.querySelector('#w-part').getBoundingClientRect().top + 1""")
    click("tract-after")
    assert inventory() == end
    click("deselect")
    page.set_viewport_size({"width": 390, "height": 844})
    click("home")
    click("tract-slice")
    click("tract-before")
    assert page.evaluate(diag + ".section.plane") == [0, -1, 0, 0.896]
    axial = inventory()
    cut = axial.pop("section")
    assert axial == {k: v for k, v in full.items() if k != "section"}
    assert cut["fluid"] > cut["wall"] > 0
    assert page.inner_text("#wt-held") == f"{cut['left']:.1f} mL"
    click("section-flip")
    other = inventory()["section"]
    assert other["left"] + cut["left"] == pytest.approx(full["volume"])
    assert other["leftMass"] + cut["leftMass"] == pytest.approx(full["mass"])
    assert other["wall"] == pytest.approx(cut["wall"])
    page.fill("#w-section-depth", "925")
    assert inventory()["section"]["fluid"] > 0
    click("section-to-1106")
    assert inventory()["section"]["fluid"] == 0
    assert page.locator("#wt-section-info").is_visible()
    click("section-0")
    assert page.evaluate(diag + ".section.mm") == 0
    assert inventory()["section"]["wall"] > 0
    click("tract-after")
    assert inventory()["section"] is None
    assert not page.locator("#wt-held").is_visible()
    click("tract-slice")
    assert page.evaluate(diag + ".section") is None
    click("preset-state")
    assert inventory() is None and page.url == base + "#world"
    assert not any(event.is_set() for event in started.values())


def test_lens_reprojects_selects_and_restores_without_loading_atlas(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    diag = "__HWM_STUDIO_API__.world.diagnostics().lens"
    assert page.evaluate(diag) is None
    page.click("[data-w=lens]")
    assert page.evaluate(diag)["index"] == 2
    assert not page.locator("#w-pins button:visible").count()
    page.select_option("#w-lens-layer", value="6")
    page.click("[data-w=lens-aim]")
    page.click("[data-w=lens-power]")
    assert page.evaluate(diag)["power"] == 3
    box = page.locator("#w-lens").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    # The lens is drawn over the normal scene, but this ID comes from the
    # magnified camera, even at a point where a different tissue is visible.
    page.mouse.click(x, y)
    assert "FJ2428" in page.inner_text("#w-part")
    page.click("[data-w=deselect]")
    page.select_option("#w-lens-layer", value="2")
    page.mouse.click(x, y)
    assert "뼈와 힘줄" in page.inner_text("#w-part")
    before = page.evaluate(diag)
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 20, y + 65, steps=2)
    page.mouse.up()
    assert page.evaluate(diag)["y"] > before["y"]
    page.focus("#w-surface")
    page.keyboard.press("ArrowLeft")
    page.keyboard.press("Escape")
    assert page.evaluate(diag) is None
    assert page.locator("#w-pins button:visible").count() == 4
    page.keyboard.press("l")
    page.select_option("#w-lens-layer", value="3")
    page.click("[data-w=lens-aim]")
    page.click("[data-w=lens-more]")
    box = page.locator("#w-lens").bounding_box()
    stage = page.locator(".w-stage").bounding_box()
    assert box["y"] > stage["y"]
    assert box["y"] + box["height"] < stage["y"] + stage["height"]
    assert not any(event.is_set() for event in started.values())


def test_whole_body_comparisons_editing_and_private_inputs_excluded_from_snapshot(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 1360, "height": 820})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.click("[data-w=profile]")
    assert not page.locator("#w-dialog input:invalid").count()
    page.fill("#w-val-hr", "64.2")
    page.check("#w-anchor-on")
    assert page.locator("#w-dialog input:invalid").count() == 3
    page.fill("#w-anchor-speed", "4.1")
    page.fill("#w-anchor-slope", "2")
    page.fill("#w-anchor-pulse", "117.543219")
    assert "bpm" in page.inner_text("#w-adjust")
    page.click("[data-w=profile-save]")
    assert "보행 보정" in page.inner_text("#w-safety")
    page.click("[data-w=pin]")
    page.click("[data-w=edit-1]")
    page.fill("#w-val-grade", "5")
    page.fill("#w-val-amount", "4.3")
    page.press("#w-val-amount", "Enter")
    assert "4.3" in page.inner_text("#w-events")
    assert "5.5" in page.inner_text("#w-reference")
    page.click("[data-w=swap]")
    assert "4.3" in page.inner_text("#w-reference")
    page.click("[data-w=undo]")
    assert "4.3" in page.inner_text("#w-events")
    page.click("[data-w=measure]")
    page.fill("#w-observed", "minute,hr,glucose\n0,62,94\n45,91.123456,120")
    page.click("[data-w=csv-save]")
    assert page.locator("#w-dialog .w-residual").count() == 2
    assert "MAE" in page.inner_text("#w-dialog")
    page.keyboard.press("Escape")
    page.click("[data-w=measure]")
    page.fill("#w-observed", "minute,hr,glucose,breaths,oxygen\n0,62,94,13,3.5\n10,,,14,\n45,91.123456,120,19.314159,19.2151")
    page.click("[data-w=csv-save]")
    assert page.locator("#w-dialog .w-residual").count() == 4
    page.click("[data-w=reading-graph-oxygen]")
    assert "19.22" in page.inner_text("#w-reading-value")
    page.click("[data-w=reading-before]")
    assert "3.5" in page.inner_text("#w-reading-value")
    assert page.is_disabled("[data-w=reading-before]")
    page.click("[data-w=reading-largest]")
    assert page.inner_text("#w-graph-clock") == "08:45"
    assert page.is_disabled("[data-w=reading-after]")
    page.click("[data-w=reading-graph-breaths]")
    page.click("[data-w=reading-before]")
    assert page.inner_text("#w-graph-clock") == "08:10"
    page.click("[data-w=choose-gut]")
    assert not page.locator("#w-reading-step").count()
    page.keyboard.press("Escape")
    page.click("[data-w=measure]")
    assert "19.314159" in page.input_value("#w-observed")
    page.click("[data-w=csv-save]")
    page.click("#w-dialog [data-w=effects]")
    assert page.locator(".w-effect-row").count() == 2
    page.keyboard.press("Escape")
    page.fill("#w-prompt", "demo-sentinel-0089")
    page.click("[data-w=export]")
    assert not page.locator('path[d="undefined"]').count()
    with page.expect_download(timeout=60_000) as saved:
        page.click("[data-w=html-download]")
    html = saved.value.path().read_text(encoding="utf-8")
    assert "demo-sentinel-0089" not in html
    assert "91.123456" not in html and "117.543219" not in html
    assert "19.314159" not in html
    assert '"world":true' in html
    assert '"languagePack":true' not in html
    assert "data-demo" not in html
    assert not verify_zero_cdn_html(html)


def test_public_study_charts_replay_and_undo_are_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    def chart_positions(expected):
        coords = page.locator("[data-study-tick]").evaluate_all("""nodes => nodes.map(node=>{
          const plot = node.parentElement.getBoundingClientRect();
          const marker = node.querySelector('u').getBoundingClientRect();
          return (marker.left + marker.width/2 - plot.left)/plot.width;
        })""")
        assert coords == pytest.approx(expected, abs=0.002)
        assert page.locator(".w-dialog-body").evaluate("n=>n.scrollWidth<=n.clientWidth+1")

    page.fill("#w-prompt", "private draft")
    original = page.text_content("#w-events")
    click("evidence")
    assert "1,266" in page.inner_text("#w-studies")
    assert "60.3%" in page.inner_text("#w-studies")
    click("study-tab-meal")
    chart_positions([i / 7 for i in range(8)])
    assert "21.79" in page.inner_text("#w-meal-compare")
    assert "25.77" in page.inner_text("#w-meal-compare")
    page.fill("#w-meal-tick", "7")
    assert page.locator('[data-study-tick="7"] > b').count() == 1
    assert "19.00" in page.inner_text("#w-meal-compare")
    click("study-breakfast")
    assert "12.07" in page.inner_text("#w-meal-compare")
    click("study-external")
    assert "120끼" in page.inner_text("#w-studies") and "18.71" in page.inner_text("#w-studies")
    assert not page.locator("[data-w=study-apply]").count()
    click("study-CF")
    chart_positions([i / 7 for i in range(8)])
    page.fill("#w-meal-tick", "2")
    assert page.locator('[data-study-tick="2"] > s').count() == 1
    assert "42.61" in page.inner_text("#w-meal-compare")
    click("study-PB")
    click("study-apply")
    assert "식이섬유 12 g" in page.text_content("#w-events")
    assert "식이섬유" not in page.text_content("#w-reference")
    assert page.input_value("#w-position") == "45"
    assert page.locator(".w-sample").count() == 0
    click("tab-entry")
    click("edit-0")
    assert "39 g" in page.inner_text(".w-ingredients output")
    page.fill("#w-val-fiber", "5")
    assert "46 g" in page.inner_text(".w-ingredients output")
    page.fill("#w-val-fat", "17")
    assert "지방 17 g" in page.text_content("#w-events")
    click("edit-0")
    for _ in range(3):
        click("undo")
    assert page.text_content("#w-events") == original
    assert page.input_value("#w-prompt") == "private draft"
    click("evidence")
    for key in ["gas", "activity"]:
        click("study-tab-" + key)
        assert page.locator(".w-study-bars > div").count() == 3
    click("study-tab-trial")
    for index in range(6):
        click(f"study-protocol-{index}")
        chart_positions([0, 0.25, 0.625, 1])
        assert page.locator(".w-study-chart i").count() == 4
    before = page.text_content(".w-study-table")
    click("study-anchor")
    assert before != page.text_content(".w-study-table")
    click("study-apply")
    assert page.input_value("#w-position") == "8"
    assert page.get_attribute("#w-position", "max") == "18"
    assert "평지 걷기" in page.inner_text("#w-feature")
    assert page.locator(".w-event").count() == 3
    assert "12.5%" in page.text_content("#w-events")
    assert "12.5%" not in page.text_content("#w-reference")
    assert page.locator(".w-sample").count() == 0
    click("tab-entry")
    click("undo")
    assert page.text_content("#w-events") == original
    assert page.input_value("#w-prompt") == "private draft"
    assert page.input_value("#w-position") == "45"
    click("evidence")
    click("study-tab-trial")
    click("study-cooldown")
    assert "1,177" in page.inner_text("#w-studies")
    for index in range(6):
        click(f"study-protocol-{index}")
        chart_positions([0, 50 / 120, 110 / 120])
        assert page.locator(".w-study-chart i").count() == 3
    click("study-apply")
    assert page.locator(".w-event").count() == 4
    assert "8분 후 정지" in page.inner_text("#w-feature")
    assert "3.22" in page.text_content("#w-events")
    assert "3.22" not in page.text_content("#w-reference")
    assert page.input_value("#w-position") == "10"
    assert page.get_attribute("#w-position", "max") == "18"
    assert "12.5%" in page.text_content("#w-reference")
    click("tab-entry")
    click("undo")
    assert page.text_content("#w-events") == original
    assert page.input_value("#w-prompt") == "private draft"


def test_peak_report_and_single_event_counterfactual_work_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1350, "height": 820})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    initial = page.inner_text("#w-events")
    assert page.locator(".w-brief-button time").count() == 2
    click("report")
    times = page.locator(".w-impact time").all_inner_texts()
    assert len(times) == 21
    assert page.locator("[data-w=report-go-glucoseLoss]").count() == 1
    for k in ("bladder", "voided"):
        assert not page.locator(f"[data-w=report-go-{k}]").count()
    # Walking changes the net water balance via sweat. With no drinking,
    # there is no positive surplus to trigger extra urine production.
    assert not page.locator("[data-w=report-go-diuresis]").count()
    for k in ("retained", "tidal", "ventilation", "steps", "stepRate"):
        assert page.locator(f"[data-w=report-go-{k}]").count() == 1
    assert page.locator("[data-w=report-go-sbp]").count() == 1
    assert page.locator("[data-w=report-go-sweatRate]").count() == 1
    assert page.locator("[data-w=report-go-o2Pulse]").count() == 1
    assert page.locator("[data-w=report-go-stroke]").count() == 1
    assert page.locator("[data-w=report-go-evap]").count() == 1
    assert not page.locator("[data-w=report-go-ceiling]").count()
    assert times == sorted(times)
    assert page.locator(".w-delta-curve").count() == len(times)
    assert "NaN" not in page.inner_html(".w-impact-list")
    target = page.inner_text("[data-w=report-go-glucose] time")
    page.set_viewport_size({"width": 320, "height": 667})
    assert page.locator(".w-dialog-body").evaluate("n=>n.scrollWidth<=n.clientWidth+1")
    click("report-go-glucose")
    assert page.inner_text("#w-now") == target
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "glucose"
    assert page.get_attribute("[data-w=difference]", "aria-pressed") == "true"
    click("report")
    click("omit-1")
    click("tab-entry")
    assert "5.5" not in page.inner_text("#w-reference")
    assert "60 g" in page.inner_text("#w-reference")
    assert initial == page.inner_text("#w-events")
    click("undo")
    assert page.inner_text("#w-now") == target
    assert page.locator("[data-w=unpin]").count() == 0
    click("pin")
    assert page.locator(".w-brief-button").count() == 0
    click("tab-results")
    click("report")
    assert page.locator(".w-impact").count() == 0
    assert "0/27" in page.inner_text(".w-report-title")
    click("omit-0")
    click("tab-entry")
    assert "5.5" in page.inner_text("#w-reference")
    assert "60 g" not in page.inner_text("#w-reference")
    click("undo")
    assert "60 g" in page.inner_text("#w-reference")


def test_ergometer_power_and_optional_cadence_across_languages(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    def enter(prompt):
        page.fill("#w-prompt", prompt)
        page.press("#w-prompt", "Enter")

    enter("실내 자전거 100W 90rpm으로 20분")
    assert "90 rpm" in page.text_content("#w-events")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "oxygen"
    click("tab-entry")
    click("pin")
    click("edit-0")
    page.fill("#w-val-rpm", "50")
    page.press("#w-val-rpm", "Enter")
    assert "50 rpm" in page.text_content("#w-events")
    assert "90 rpm" in page.text_content("#w-reference")
    page.wait_for_selector("#w-brief .w-brief-button")
    assert "−4.6" in page.inner_text("#w-brief")
    click("edit-0")
    page.uncheck("#w-use-rpm")
    assert "rpm" not in page.text_content(".w-event-text")
    assert not page.locator("#w-val-rpm").count()
    page.check("#w-use-rpm")
    assert page.input_value("#w-val-rpm") == "75"
    page.fill("#w-val-amount", "120")
    page.press("#w-val-amount", "Enter")
    assert "120 W" in page.inner_text("#w-events")
    click("locale")
    enter("cycle 100 watts at 20 km/h")
    assert "one measure" in page.inner_text("#w-message")
    assert "120 W" in page.inner_text("#w-events")
    enter("stationary bike at 150 W for 15 minutes")
    assert "150 W" in page.text_content("#w-events")
    assert "rpm" not in page.text_content(".w-event-text")


def test_cycling_studies_use_measured_groups_and_separate_six_minute_replays(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1240, "height": 790})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    original = page.text_content("#w-events")
    click("evidence")
    click("study-tab-bike")
    assert "0.102" in page.inner_text("#w-studies")
    assert "0.069–0.138" in page.inner_text("#w-studies")
    click("study-cycle-minute6")
    assert "0.103" in page.inner_text("#w-studies")
    click("study-cycle-breaths")
    click("study-power-200")
    assert "21.75" in page.inner_text("#w-studies")
    assert page.locator('[data-study-tick="3"] b').count() == 1
    click("study-apply")
    assert page.input_value("#w-position") == "6"
    assert page.get_attribute("#w-position", "max") == "18"
    assert "200 W" in page.inner_text("#w-events")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "breaths"
    assert not page.locator("[data-w=unpin]").count()
    click("evidence")
    click("study-stockholm")
    assert "0.177" in page.inner_text("#w-studies") and "0.026" in page.inner_text("#w-studies")
    assert not page.locator("[data-w=study-power-200]").count()
    click("study-power-100")
    page.set_viewport_size({"width": 320, "height": 667})
    assert page.locator(".w-dialog-body").evaluate("n=>n.scrollWidth<=n.clientWidth+1")
    click("study-apply")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "oxygen"
    click("tab-entry")
    assert "100 W · 50 rpm" in page.inner_text("#w-events")
    assert "100 W" in page.inner_text("#w-reference") and "rpm" not in page.inner_text("#w-reference")
    click("undo")
    assert "200 W" in page.inner_text("#w-events")
    click("undo")
    assert page.text_content("#w-events") == original


def test_linked_body_cameras_match_on_identical_schedules_and_switch_to_lens(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1280, "height": 820})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    def difference_count():
        return page.locator("#w-surface canvas:visible").evaluate("""canvas=>{
            const w = canvas.width, h = canvas.height;
            const pixels=canvas.getContext("2d").getImageData(0,0,w,h).data;
            let distinct=0, painted=0;
            for(let y=0;y<h;y++)for(let x=0;x<w/2;x++){
              const p=4*(x+w*y);
              if(pixels[p+3]) painted++;
              if(pixels[p]!==pixels[p+2*w]) distinct++;
            }
            return painted>2000 ? distinct : -1;
        }""")

    def reading(role):
        return float(page.inner_text("#w-pair-" + role).replace("−", "-"))

    page.keyboard.press("c")
    assert page.evaluate(diag + ".columns") == 2
    assert reading("after") - reading("before") == pytest.approx(reading("change"))
    assert difference_count() > 5000
    click("pin")
    assert difference_count() == 0
    assert reading("change") == 0
    click("unpin")
    click("pair-choose")
    click("choose-glucose")
    assert page.inner_text("#w-pair-name") == "혈당"
    page.fill("#w-position", "41")
    assert reading("after") - reading("before") == pytest.approx(reading("change"))
    box = page.locator("#w-surface").bounding_box()
    hits = []
    for fraction in (0.25, 0.75):
        page.mouse.click(box["x"] + fraction * box["width"], box["y"] + 0.44 * box["height"])
        hits.append(page.inner_text("#w-part small"))
        click("deselect")
    assert hits[0] == hits[1] and "FMA" in hits[0]
    page.set_viewport_size({"width": 320, "height": 667})
    assert page.evaluate("""() => {
        const frame = selector => document.querySelector(selector).getBoundingClientRect();
        return frame(".w-switch").left >= frame(".w-preset").right &&
               frame(".w-pair-choose").bottom <= frame("#w-frame").top;
    }""")
    page.keyboard.press("l")
    assert page.evaluate(diag + ".columns") == 1
    assert page.locator("#w-lens").is_visible()
    click("pair")
    assert page.locator("#w-lens").is_hidden()
    page.keyboard.press("Escape")
    assert not page.evaluate(diag + ".paired")
    assert page.locator("#w-pair-head").is_hidden()


def test_profile_reference_bins_are_optional_and_age_matched(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 320, "height": 670})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.click("[data-w=profile]")
    original = page.input_value("#w-val-fitness")
    for age in ("18", "80", "", "39.2"):
        page.fill("#w-val-age", age)
        assert not page.locator("#w-fitness-options button").count()
    for age, label, mean, count in (
        (19, "19–29", "42.3", "209"),
        (29, "19–29", "34.3", "110"),
        (30, "30–39", "42.0", "170"),
        (70, "70–79", "23.9", "195"),
        (79, "70–79", "27.2", "83"),
    ):
        page.fill("#w-val-age", str(age))
        assert label in page.inner_text("#w-fitness-band")
        assert mean in page.inner_text("#w-fitness-options")
        assert "n = " + count in page.inner_text("#w-fitness-options")
        assert page.input_value("#w-val-fitness") == original
    page.click("[data-w=fitness-women]")
    assert page.input_value("#w-val-fitness") == "23.9"
    assert page.input_value('input[type=range][data-value=fitness]') == "23.9"
    page.click("[data-w=survey-us]")
    assert "70+" in page.inner_text("#w-age-band")
    assert page.locator("#w-stats .w-distribution:visible").count() == 4
    page.click("[data-w=survey-korea]")
    assert page.locator(".w-dialog-body").evaluate("n => n.scrollWidth <= n.clientWidth + 1")
    page.keyboard.press("Escape")
    page.click("[data-w=profile]")
    assert page.input_value("#w-val-fitness") == original


def test_compare_profiles_matches_new_events_swaps_inputs_and_restores_history(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    def values():
        return [float(page.inner_text("#w-pair-" + side)) for side in ("before", "after")]

    click("pin")
    click("profile")
    assert page.is_disabled("[data-w=profile-compare]")
    page.fill("#w-val-fitness", "25")
    assert "VO₂max" in page.inner_text("#w-profile-changes")
    click("profile-compare")
    assert page.inner_text("#w-pair-ref") == "설정 A"
    assert page.get_attribute('[data-w=pair]', "aria-pressed") == "true"
    assert page.get_attribute('[data-w=difference]', "aria-pressed") == "true"
    assert values()[1] > values()[0]
    click("report")
    assert "VO₂max" in page.inner_text("#w-dialog .w-ab")
    page.keyboard.press("Escape")
    page.fill("#w-prompt", "실내 자전거 150W로 20분")
    page.press("#w-prompt", "Enter")
    assert "설정 B" in page.inner_text("#w-flags")
    assert "설정 A" not in page.inner_text("#w-flags")
    # A power prompt selects oxygen uptake. Both curves show exercise,
    # with a 95% oxygen-reserve cap on profile B only.
    assert "산소" in page.inner_text("#w-pair-name")
    assert values() == pytest.approx([29.5, 23.9], abs=0.2)
    before = values()
    click("swap")
    assert values() == before[::-1]
    assert "설정 A" in page.inner_text("#w-flags")
    click("unpin")
    assert not page.is_visible("#w-pair-head")
    click("undo")
    assert values() == before[::-1]
    click("undo")
    assert values() == before
    click("undo")
    assert "VO₂max" in page.inner_text("#w-reference")
    click("undo")
    assert not page.is_visible("#w-pair-head")
    assert page.is_visible("[data-w=unpin]")
    assert "VO₂max" not in page.inner_text("#w-reference")


def test_chamber_replay_and_air_controls_change_surface_cooling_only(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    page.fill("#w-prompt", "기온 35도 습도 75% 풍속 1.5m/s에서 실내 자전거 100W로 30분")
    page.press("#w-prompt", "Enter")
    assert "75% RH" in page.inner_text("#w-events")
    assert "1.5 m/s" in page.inner_text("#w-events")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "ceiling"
    old = page.inner_text("#w-feature .w-limit b")
    sweat = page.inner_text("#w-list [data-w-read=sweat]")
    click("edit-0")
    page.fill("#w-val-humidity", "35")
    page.wait_for_function("v=>document.querySelector('#w-feature .w-limit b').textContent!==v", arg=old)
    assert int(page.inner_text("#w-feature .w-limit b").split()[0]) > int(old.split()[0])
    assert page.inner_text("#w-list [data-w-read=sweat]") == sweat
    click("evidence")
    assert "36.68" in page.inner_text("#w-studies")
    click("study-heat-loss")
    assert "406.20" in page.inner_text("#w-studies")
    click("study-heat-flux")
    click("study-apply")
    assert page.locator(".w-event").count() == 10
    assert "37.62" in page.inner_text("#w-events")
    assert "37.62" not in page.inner_text("#w-reference")
    assert "105분" in page.inner_text("#w-elapsed")
    assert float(page.inner_text("#w-pair-change")) > 0
    click("heat-chart")
    assert page.locator(".w-heat-duo .w-heat-side").count() == 2
    assert "37.72°C" in page.inner_text(".w-heat-duo")
    assert "22°C" in page.inner_text(".w-heat-duo")
    page.set_viewport_size({"width": 320, "height": 620})
    assert page.locator(".w-dialog-body").evaluate("n => n.scrollWidth <= n.clientWidth + 1")
    page.keyboard.press("Escape")
    click("tab-entry")
    click("undo")
    assert page.locator(".w-event").count() == 2


def test_sections_follow_camera_and_both_bodies_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def plane():
        return page.evaluate(diag + ".section.plane")

    assert page.evaluate(diag + ".section") is None
    page.keyboard.press("s")
    assert plane() == [0, -1, 0, 1.298]
    assert page.locator("#w-cross-part option").count() > 150
    page.select_option("#w-cross-part", "960")
    assert "FJ2428" in page.inner_text("#w-part")
    assert page.locator("#w-cross-part").input_value() == "960"
    page.click("[data-map=in]")
    page.press("#w-cross", "ArrowUp")
    page.click("[data-map=fit]")
    click("deselect")
    assert page.locator("#w-cross-part").input_value() == ""
    click("toggle-6")
    assert not page.locator('#w-cross-part option[value="960"]').count()
    click("toggle-6")
    assert page.locator('#w-cross-part option[value="960"]').count()
    assert not page.locator("#w-pins button:visible").count()
    click("section-to-1108")
    page.press("#w-section-depth", "ArrowLeft")
    assert page.inner_text("#w-section-pos") == "1107 mm"
    assert plane() == [0, -1, 0, 1.107]
    click("pair")
    click("section-0")
    click("section-to--88")
    assert plane() == [-1, 0, 0, -0.088]
    click("section-flip")
    assert plane() == [1, 0, 0, 0.088]
    click("section-2")
    click("turn")
    click("zoom-in")
    click("section-fit")
    assert plane() == [0, 0, -1, 0.02]
    assert page.evaluate(diag + ".columns") == 2
    page.keyboard.press("Escape")
    assert page.evaluate(diag + ".section") is None
    assert page.evaluate(diag + ".paired")
    click("pair")
    page.set_viewport_size({"width": 390, "height": 844})
    click("section-1")
    assert page.locator("#w-section-depth").is_visible()
    click("section-to-1618")
    click("lens")
    assert plane() == [0, -1, 0, 1.618]
    assert page.locator("#w-lens").is_visible()
    page.press("#w-surface", "0")
    assert page.evaluate(diag + ".section") is None
    assert page.locator("#w-section-depth").count() == 0
    assert page.locator("#w-lens").is_hidden()
    assert page.evaluate(diag + ".minute") == 45


def test_coffee_times_profile_and_oral_study(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    page.fill("#w-prompt", "커피 120mg을 20분 동안 마시고 2시간 후 커피 80mg")
    page.press("#w-prompt", "Enter")
    assert "10:20" in page.inner_text("#w-events")
    assert "20분" in page.inner_text("#w-events")
    click("evidence")
    assert page.locator('[data-w="study-tab-coffee"]').get_attribute("aria-pressed") == "true"
    assert page.locator("#w-studies [data-study-tick]").count() == 7
    click("study-coffee-day")
    assert page.locator("#w-studies [data-study-tick]").count() == 10
    assert "13.05" in page.inner_text("#w-studies")
    click("study-apply")
    assert page.inner_text("#w-pair-name") == "카페인 농도"
    assert page.inner_text("#w-pair-change").startswith("−")
    assert page.inner_text("#w-feature [data-change=caffeine]") == page.inner_text("#w-pair-change")
    click("tab-entry")
    assert "96.34" in page.inner_text("#w-events")
    click("undo")
    assert "10:20" in page.inner_text("#w-events")
    click("profile")
    # The profile shows the bolus peak. The paper used a one-minute drink.
    assert "80" in page.inner_text("#w-coffee-peak")
    click("coffee-quick")
    assert "39" in page.inner_text("#w-coffee-peak")
    page.fill("#w-val-caffeineHalf", "3.5")
    click("profile-compare")
    click("tab-entry")
    assert "흡수" in page.inner_text("#w-reference")
    assert "반감기" in page.inner_text("#w-reference")
    assert page.is_visible("#w-pair-head")


def test_public_skin_maps_link_bodies_without_changing_profile_or_time(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def act(k):
        page.click(f'#w-region [data-rg="{k}"]')

    before = page.inner_text("#w-events")
    page.keyboard.press("m")
    page.wait_for_selector(".w-rg-marker:visible")
    assert page.input_value("#w-rg-site") == "8"
    assert "−97.9 g/m²/h" in page.inner_text(".w-rg-diff")
    assert page.locator("[data-rg-site]").count() == 28
    act("delta")
    act("skin")
    assert page.input_value("#w-rg-site") == "7"
    assert page.locator("[data-rg-site]").count() == 16
    act("periods")
    assert "−1.3 °C" in page.inner_text(".w-rg-diff")
    act("swap")
    assert "+1.3 °C" in page.inner_text(".w-rg-diff")
    page.select_option('[data-rg-phase="1"]', "3")
    assert "0.0 °C" in page.inner_text(".w-rg-diff")
    page.set_viewport_size({"width": 390, "height": 844})
    act("sweat")
    act("periods")
    page.select_option("#w-rg-site", "15")
    assert "중복" in page.inner_text(".w-rg-flag")
    page.click('[data-rg-site="24"]')
    assert page.locator(".w-rg-flag").count() == 0
    assert page.input_value("#w-rg-site") == "24"
    page.wait_for_selector(".w-rg-marker:visible")
    assert page.locator("#w-region").evaluate("(n) => n.scrollWidth <= n.clientWidth")
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-region", state="detached")
    page.set_viewport_size({"width": 1320, "height": 850})
    assert page.inner_text("#w-events") == before
    page.click('[data-w="evidence"]:visible')
    page.click('#w-dialog [data-w="regions"]')
    assert page.input_value("#w-rg-site") == "8"
    page.click('[data-w="dismiss"]:visible')
    assert page.locator("#w-rg-canvas").count() == 0


def test_time_questions_and_per_beat_measurements(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def ask(text, minute, key):
        if not page.is_visible("#w-prompt"):
            page.click('[data-w="tab-entry"]:visible')
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        assert page.input_value("#w-position") == str(minute)
        assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == key

    ask("커피 100mg을 마시고 14시간 뒤 카페인 농도", 840, "caffeine")
    ask("식후 2시간 혈당", 120, "glucose")
    ask("실내 자전거 100W로 20분 타고 5분 뒤 1회 박출량", 25, "stroke")
    ask("실내 자전거 100W 10분 후 산소맥", 10, "o2Pulse")
    page.set_viewport_size({"width": 1400, "height": 900})
    page.click('[data-w="tab-entry"]:visible')
    assert "08:00" in page.inner_text("#w-events")
    page.click("[data-w=profile]")
    page.fill("#w-val-flowGain", "6")
    assert "6.0" in page.inner_text("#w-flow-info")
    page.click("[data-w=profile-compare]")
    assert page.inner_text("#w-feature [data-change=o2Pulse]") in {"0", "0.0", "±0"}
    page.click("#w-list [data-w=metric-stroke]")
    assert page.inner_text("#w-feature [data-change=stroke]").startswith("+")
    page.click("[data-w=measure]")
    page.fill("#w-observed", "minute,flow,stroke,o2Pulse\n0,4.8,80,4.2\n10,11.5,98,14.3")
    page.click("[data-w=csv-save]")
    assert page.locator("#w-dialog .w-residual").count() == 3
    page.click("[data-w=reading-graph-o2Pulse]")
    assert "14.3" in page.inner_text("#w-reading-value")


def test_prior_cycling_breaths_exclude_the_input_workload(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    page.fill("#w-prompt", "실내 자전거 100W 5분 후 호흡수")
    page.press("#w-prompt", "Enter")
    click("profile")
    page.check("#w-cycle-on")
    assert page.is_disabled("[data-w=profile-compare]")
    page.fill("#w-cycle-rest", "12")
    page.fill("#w-cycle-active", "26")
    assert "+" in page.inner_text("#w-cycle-adjust")
    click("profile-compare")
    assert page.inner_text("#w-pair-name") == "호흡수"
    assert page.inner_text("#w-pair-change").startswith("+")
    click("tab-entry")
    assert "호흡 보정" in page.inner_text("#w-reference")
    page.fill("#w-prompt", "실내 자전거 50W 5분 후 호흡수")
    page.press("#w-prompt", "Enter")
    assert page.inner_text("#w-pair-change") in {"0", "0.0", "±0"}
    click("profile")
    assert page.input_value("#w-cycle-active") == "26"
    page.uncheck("#w-cycle-on")
    click("profile-save")
    click("profile")
    assert not page.is_checked("#w-cycle-on")


def test_exercise_lab_shows_observations_and_replays_only_exposures(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    page.keyboard.press("t")
    lab = page.locator("#w-exercise")
    lab.wait_for()
    assert "−29.2" in page.inner_text(".w-lab-numbers")
    assert "−16.1" in page.inner_text(".w-lab-change")
    assert page.locator(".w-lab-spread em").count() == 0
    box = page.locator("#w-lab-canvas").bounding_box()
    assert box
    for fraction in (0.25, 0.75):
        page.mouse.click(box["x"] + box["width"] * fraction, box["y"] + box["height"] / 2)
        assert "FJ1442" in page.inner_text(".w-lab-legend")
    page.click('[data-lab-key="breaths"]')
    assert "15/20" in page.inner_text(".w-lab-notes")
    assert "25.4" in page.inner_text(".w-lab-legend")
    assert page.locator(".w-lab-spread em").count() == 2
    assert lab.evaluate("(n) => n.scrollWidth <= n.clientWidth")
    page.click('[data-lab-key="muscle"]')
    page.click('[data-w="lab-replay"]')
    lab.wait_for(state="detached")
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".minute") == 5
    assert page.evaluate(diag + ".metric") == "oxygen"
    page.set_viewport_size({"width": 1320, "height": 850})
    assert "100 W" in page.inner_text("#w-events")
    page.click('[data-w="evidence"]:visible')
    page.click('#w-dialog [data-w="trial-lab"]')
    page.click('[data-lab-group="0"]')
    assert "141.0" in page.inner_text(".w-lab-numbers")
    assert "16.4" in page.inner_text(".w-lab-notes")
    page.click('[data-lab-group="1"]')
    page.click('[data-lab-key="flow"]')
    assert "17.30" in page.inner_text(".w-lab-numbers")
    page.click('[data-w="lab-replay"]')
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".minute") == 32
    assert page.evaluate(diag + ".metric") == "flow"
    events = page.inner_text("#w-events")
    assert all(k in events for k in ("90 W", "123.6 W", "34.1 °C", "48.1% RH"))
    page.click('[data-w="undo"]:visible')
    assert page.evaluate(diag + ".minute") == 5
    assert "100 W" in page.inner_text("#w-events")


def test_heat_based_sweat_and_walking_study_are_reversible(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.set()
    page.set_viewport_size({"width": 1366, "height": 820})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    page.fill("#w-prompt", "기온 35도 습도 75%에서 실내 자전거 100W로 30분 타고 10분 후 발한율")
    page.press("#w-prompt", "Enter")
    assert page.evaluate(diag + ".metric") == "sweatRate"
    assert page.evaluate(diag + ".minute") == 40
    standard = page.inner_text("#w-feature .w-sweat-now")
    assert "기본" in standard and "mL/h" in standard
    click("heat-chart")
    click("compare-sweat")
    assert page.evaluate(diag + ".paired")
    assert "기본 → 열수지" in page.inner_text("#w-reference")
    assert "열수지" in page.inner_text("#w-feature .w-sweat-now")
    assert page.inner_text("#w-pair-change") != "0"
    click("undo")
    assert page.inner_text("#w-feature .w-sweat-now") == standard
    click("profile")
    page.check("#w-thermal-on")
    assert page.is_enabled('[data-w="profile-compare"]')
    click("profile-save")
    assert "열수지" in page.inner_text("#w-feature .w-sweat-now")
    click("evidence")
    click("study-heat-pair")
    assert "213.83" in page.inner_text("#w-studies")
    assert "9/9" in page.inner_text("#w-studies")
    click("study-apply")
    assert page.input_value("#w-position") == "120"
    assert "기본 → 열수지" in page.inner_text("#w-reference")
    click("evidence")
    click("study-heat-walk")
    assert "467.13" in page.inner_text("#w-studies")
    page.set_viewport_size({"width": 320, "height": 620})
    assert page.locator(".w-dialog-body").evaluate("n => n.scrollWidth <= n.clientWidth + 1")
    click("study-apply")
    assert page.evaluate(diag + ".minute") == 122
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".metric") == "sweat"
    assert "30.3°C" in page.inner_text("#w-feature .w-thermal-top")
    assert "직전 1분" in page.inner_text("#w-feature .w-thermal-top")
    click("tab-entry")
    assert "77.4% RH" in page.inner_text("#w-events")
    assert "4.8%" in page.inner_text("#w-events")
    click("undo")
    assert page.evaluate(diag + ".minute") == 120


def test_aorta_comparison_and_single_subject_mri_remain_separate_and_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    before = page.evaluate(diag)
    page.keyboard.press("a")
    page.wait_for_selector("#w-arch-canvas canvas:visible")

    def control(k):
        page.click(f'#w-arch [data-arch="{k}"]')

    assert page.locator("#w-arch").evaluate("(n) => n.scrollWidth <= n.clientWidth")
    assert "118.1" in page.inner_text(".ar-summary")
    assert "13.7" in page.inner_text(".ar-summary")
    assert page.locator(".ar-flow").is_hidden()
    site = page.locator(".ar-trace circle").nth(2).bounding_box()
    page.mouse.click(site["x"] + site["width"] / 2, site["y"] + site["height"] / 2)
    assert "FJ3413" in page.inner_text(".ar-part")
    control("method2")
    control("mean")
    assert "21.6 ms" in page.inner_text(".ar-arrivals")
    control("arrive1")
    assert "10.2 ms" in page.inner_text(".ar-timeline")
    control("flow")
    assert page.locator(".ar-groups").is_hidden()
    assert "378" in page.inner_text(".ar-values")
    assert "22.5 ms" in page.inner_text(".ar-reported")
    control("peak1")
    assert page.input_value("#w-arch-ms") == "180"
    assert "242" in page.inner_text(".ar-values")
    control("averaged")
    control("peak0")
    assert "348" in page.inner_text(".ar-values")
    assert "20.2 ms" in page.inner_text(".ar-reported")
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-arch", state="detached")
    after = page.evaluate(diag)
    assert all(before[k] == after[k] for k in ["minute", "metric", "paired"])
    page.set_viewport_size({"width": 1320, "height": 850})
    page.click('[data-w="evidence"]:visible')
    page.click('#w-dialog [data-w="arch-lab"]')
    assert "28.8 ms" in page.inner_text(".ar-arrivals")


def test_walking_pressure_scope_profile_protocol_and_error_panel(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    page.fill("#w-prompt", "경사 4%로 8분 걷고 2분 후 혈압")
    page.press("#w-prompt", "Enter")
    assert page.evaluate(diag + ".metric") == "sbp"
    assert page.evaluate(diag + ".minute") == 10
    assert page.locator('[data-anchor="FJ2219"]').count() == 1
    assert "13.2 mmHg" in page.inner_text(".w-bp-note")
    click("profile")
    page.fill("#w-val-sbp", "123")
    click("survey-us")
    assert "113.3" in page.inner_text("#w-stats")
    click("profile-save")
    page.click(".w-right .w-bp-note")
    assert "161.71" in page.inner_text("#w-studies")
    assert "15.07" in page.inner_text(".w-study-table")
    click("study-bp-errors")
    assert "13.23" in page.inner_text(".w-study")
    assert "28.61" in page.inner_text(".w-study")
    assert page.locator('[data-w="study-apply"]').count() == 0
    click("study-bp-rest")
    assert "68.08" in page.inner_text(".w-study")
    page.set_viewport_size({"width": 390, "height": 844})
    click("study-bp-curve")
    click("study-bp-group-5")
    assert "181.93" in page.inner_text(".w-study")
    assert page.locator("#w-studies").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    click("study-bp-cool")
    click("study-apply")
    assert page.evaluate(diag + ".metric") == "sbp"
    assert page.evaluate(diag + ".minute") == 10
    assert page.evaluate(diag + ".paired")
    assert float(page.inner_text("#w-pair-before")) < float(page.inner_text("#w-pair-after"))
    click("tab-entry")
    click("undo")
    assert not page.evaluate(diag + ".paired")


def test_time_windows_preserve_measurement_coordinates_and_full_timeline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(k, prefix=""):
        page.locator(f'{prefix} [data-w="{k}"]:visible').first.click()

    def bounds():
        return page.locator("[data-key-plot]").evaluate_all(
            "els=>els.map(e=>[+e.dataset.first,+e.dataset.last,+e.querySelector('input').value])"
        )

    page.fill("#w-prompt", "경사 4%로 8분 걷고 2분 후 혈압")
    page.press("#w-prompt", "Enter")
    assert bounds() == [[0, 30, 10]]
    assert page.get_attribute("#w-position", "max") == "360"
    click("zoomtime-next")
    assert bounds() == [[24, 54, 39]]
    assert page.input_value("#w-position") == "39"
    click("graph")
    click("zoomtime-120", "#w-dialog")
    assert bounds() == [[0, 120, 39]] * 2
    click("zoomtime-next", "#w-dialog")
    assert bounds() == [[96, 216, 156]] * 2
    page.fill(".w-large-chart .w-scrub", "200")
    assert page.input_value("#w-position") == "200"
    assert page.inner_text("#w-graph-clock") == "11:20"
    click("zoomtime-all", "#w-dialog")
    assert bounds() == [[0, 360, 200]] * 2
    page.keyboard.press("Escape")
    page.fill("#w-position", "10")
    click("zoomtime-auto")
    assert bounds() == [[0, 30, 10]]
    click("measure")
    page.fill("#w-observed", "minute,sbp\n10,135\n70,120\n400,118")
    click("csv-save")
    assert page.locator(".w-large-chart .w-sample").count() == 2
    assert bounds()[0][1] >= 70
    page.set_viewport_size({"width": 320, "height": 568})
    click("zoomtime-30", "#w-dialog")
    assert page.locator(".w-large-chart .w-sample").count() == 1
    click("reading-after", "#w-dialog")
    assert bounds() == [[55, 85, 70]] * 2
    assert page.locator(".w-large-chart .w-sample").evaluate("el=>el.style.left") == "50%"
    assert page.inner_text("#w-graph-clock") == "09:10"
    assert page.locator("#w-dialog .w-timeview").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    click("tab-results")
    assert page.locator(".w-right").evaluate("e=>e.scrollWidth<=e.clientWidth+1")


def test_ventricular_beat_separates_cmr_manual_and_scenario(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def lv(k):
        page.click(f'[data-lv="{k}"]')

    def ask(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#w-lv:visible")

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    before = page.evaluate(diag)
    ask("심장이 어떻게 뛰는지 보여줘")
    assert page.evaluate(diag + ".minute") == before["minute"]
    assert page.evaluate(diag + ".metric") == before["metric"]
    lv("pair")
    assert page.locator(".lv-live strong").count() == 2
    lv("cmr")
    assert page.locator(".lv-live strong").count() == 1
    assert page.locator(".lv-curves i").count() == 39
    lv("min")
    assert "43.2" in page.inner_text(".lv-live")
    assert "260" in page.inner_text("#lv-clock")
    lv("max")
    assert "127.1" in page.inner_text(".lv-live")
    lv("manual")
    page.fill("#lv-hr", "124")
    page.fill("#lv-stroke", "100")
    page.fill("#lv-ef", "50")
    assert "12.40" in page.inner_text(".lv-values")
    assert "200.0" in page.inner_text(".lv-live")
    lv("min")
    assert "100.0" in page.inner_text(".lv-live")
    page.set_viewport_size({"width": 320, "height": 568})
    lv("pool")
    lv("young")
    assert "124.61" in page.inner_text("#lv-mesh")
    page.fill("#lv-slice", "78")
    assert "78%" in page.inner_text("#lv-depth")
    assert page.locator("#lv-contours path").count() == 3
    assert page.locator("#w-lv").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    assert page.locator("#lv-canvas").evaluate("e=>e.getBoundingClientRect().top>=0")
    page.keyboard.press("Escape")
    assert page.evaluate(diag + ".minute") == before["minute"]
    page.set_viewport_size({"width": 1360, "height": 810})
    ask("실내 자전거 100W로 10분 타고 5분 후 좌심실 단면")
    assert page.input_value("#lv-minute") == "15"
    assert page.evaluate(diag + ".metric") == "stroke"
    assert page.input_value("#lv-ef") == "66"
    page.fill("#lv-minute", "9")
    page.click('[data-w="lv-time"]')
    assert page.evaluate(diag + ".minute") == 9
    assert page.evaluate("document.activeElement.id") == "w-surface"
    page.keyboard.press("h")
    lv("shell")
    assert page.input_value("#lv-minute") == "9"
    lv("exercise")
    lv("max")
    assert page.locator(".lv-live strong").all_inner_texts() == ["133.5", "133.6"]
    lv("min")
    assert page.locator(".lv-live strong").all_inner_texts() == ["54.5", "44.0"]
    page.select_option("#lv-cohort", "1")
    lv("step1")
    lv("policy2")
    assert "−1.96" in page.inner_text(".lv-comparison")
    page.select_option("#lv-cohort", "2")
    assert "+5.52" in page.inner_text(".lv-comparison")
    page.locator(".lv-evidence summary").click()
    t = page.inner_text(".lv-evidence")
    assert "9.08 → 3.49" in t and "+4.11" in t
    page.set_viewport_size({"width": 320, "height": 568})
    lv("step2")
    lv("policy1")
    page.select_option("#lv-cohort", "3")
    assert page.get_attribute('[data-lv="policy1"]', "aria-pressed") == "true"
    assert "−8.00" in page.inner_text(".lv-comparison")
    lv("max")
    assert page.locator(".lv-live strong").all_inner_texts() == ["223.7", "199.0"]
    assert page.locator(".lv-research").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    lv("now")
    assert page.input_value("#lv-minute") == "9"


def test_respiratory_volumes_profile_and_workload_replay(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    page.fill("#w-prompt", "실내 자전거 100W로 5분 후 1회 호흡량")
    page.press("#w-prompt", "Enter")
    assert page.evaluate(diag + ".metric") == "tidal"
    assert page.evaluate(diag + ".minute") == 5
    click("profile")
    page.fill("#w-val-tidal", "640")
    click("profile-compare")
    assert page.inner_text("#w-feature [data-change=tidal]").startswith("+")
    click("evidence")
    assert page.get_attribute('[data-w="study-tab-air"]', "aria-pressed") == "true"
    assert "1936.78" in page.inner_text(".w-study")
    click("study-loc-toronto")
    assert "204.16" in page.inner_text(".w-study")
    click("study-loc-knoxville")
    click("study-air-ventilation")
    assert "6.12" in page.inner_text(".w-study")
    page.set_viewport_size({"width": 320, "height": 600})
    assert page.locator("#w-studies").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    click("study-loc-walk")
    assert "2.31" in page.inner_text(".w-study")
    click("study-loc-seoul")
    assert "77.09" in page.inner_text(".w-study")
    click("study-air-breaths")
    assert "39.80" in page.inner_text(".w-study")
    click("study-air-ventilation")
    click("study-apply")
    assert page.evaluate(diag + ".minute") == 10
    assert page.evaluate(diag + ".metric") == "ventilation"
    page.set_viewport_size({"width": 1360, "height": 820})
    click("undo")
    assert page.evaluate(diag + ".minute") == 5
    click("measure")
    page.fill("#w-observed", "minute,ventilation,tidal\n0,7.2,520\n5,36.5,1400")
    click("csv-save")
    assert page.locator("#w-dialog .w-residual").count() == 2
    click("reading-graph-tidal")
    assert "520" in page.inner_text("#w-reading-value") or "1400" in page.inner_text("#w-reading-value")


def test_lung_deformation_controls_and_mri_are_local(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def key(k):
        page.locator(f'[data-lung="{k}"]').click()

    def values():
        return page.locator("#lung-values b").all_inner_texts()

    page.fill("#w-prompt", "실내 자전거 100W로 5분 타고 3분 뒤 폐 움직임")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#lung-canvas canvas:visible")
    assert page.evaluate(diag + ".minute") == 8
    key("peak")
    original = values()[-1]
    key("manual")
    page.fill("#lung-depth", "1800")
    page.fill("#lung-rate", "27")
    key("peak")
    assert values() == [original, "1800"]
    assert "48.6" in page.inner_text("#lung-measures")
    key("stretch")
    assert page.inner_text("#lung-ceiling") == "60%+"
    key("start")
    assert values() == ["0", "0"]
    page.fill("#lung-phase", "410")
    assert values() == [original, "1800"]
    key("mri")
    assert values() == ["455", "397"]
    assert "40.1%" in page.inner_text(".lung-gravity")
    assert "37%" in page.inner_text(".lung-gravity")
    assert "125 ± 41" in page.inner_text("#lung-parts")
    key("front")
    assert values() == ["397", "455"]
    assert "15.0%" in page.inner_text(".lung-gravity")
    key("lobes")
    key("split")
    assert page.locator("[data-lung=airway]").is_disabled()
    key("lobe-2")
    assert "7337" in page.inner_text("#lung-part")
    page.fill("#lung-opacity", "0")
    page.wait_for_selector('[data-lung=split][aria-pressed=false]')
    assert page.locator("[data-lung=airway]").is_enabled()
    key("tissue")
    key("run")
    key("speed-4")
    assert values() == ["1937", "1600"]
    assert "77.1" in page.inner_text("#lung-run-values")
    page.set_viewport_size({"width": 320, "height": 568})
    key("mri")
    assert page.locator("#w-lung").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    assert page.locator(".lung-panel").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    key("now")
    page.fill("#lung-minute", "7")
    page.locator('[data-w="lung-time"]').click()
    assert page.evaluate(diag + ".minute") == 7
    assert page.evaluate(diag + ".metric") == "tidal"
    page.keyboard.press("b")
    page.wait_for_selector("#lung-canvas canvas:visible")
    assert page.input_value("#lung-minute") == "7"
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-lung", state="hidden")


def test_breathing_base_is_identical_and_refinement_is_nonblocking(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.add_init_script(
        "Object.defineProperty(navigator,'connection',{value:{saveData:true}})"
    )
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.keyboard.press("b")
    page.wait_for_selector("#lung-canvas canvas:visible")
    assert not any(event.is_set() for event in started.values())
    page.evaluate("""() => {
        const {AtlasRenderer} = window.HWMStudio;
        window.lobes = AtlasRenderer.pulmonaryStudy(true);
        window.refining = Promise.all([lobes.refine(),lobes.refine()]);
    }""")
    page.click("[data-lung=mri]")
    assert started["lung"].wait(10)
    assert page.is_hidden("#opening")
    assert page.inner_text(".lung-gravity").endswith("40.1%")
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-lung", state="hidden")
    hold["lung"].set()
    assert page.evaluate("refining") == [True, True]
    assert page.evaluate("""() => {
        const full = HWMStudio.AtlasRenderer.pulmonaryStudy(true);
        return !full.refine && full.parts.length === 9 && full.parts.every(p => {
            const a=full.motion.get(p.group).geometry;
            const b=lobes.motion.get(p.group).geometry;
            return ['positions','indices','uvs'].every(key =>
                a[key].length === b[key].length && a[key].every((v,i) => v===b[key][i]));
        });
    }""")
    assert {key for key, flag in started.items() if flag.is_set()} == {"lung"}


def test_timed_meals_compare_study_walks_and_restore_profile_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1360, "height": 820})
    diag = "__HWM_STUDIO_API__.world.diagnostics()"


    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()


    page.fill("#w-prompt", "탄수화물 75g을 10분 동안 먹고 5분 뒤 시속 5.7km로 30분 걷기")
    page.press("#w-prompt", "Enter")
    before = page.inner_text("#w-events")
    assert page.evaluate(diag + ".metric") == "glucose"
    click("edit-0")
    assert page.input_value("#w-val-duration") == "10"
    click("edit-0")
    click("meal-walk")
    panel = page.locator(".w-meal-walk")
    assert "−32.8" in page.inner_text("#w-pw-observed")
    click("study-pw-mode-quick")
    assert "−27.8" in page.inner_text("#w-pw-observed")
    for i in range(6):
        click(f"study-pw-food-{i}")
        assert panel.locator("[data-study-tick]").count() == 9
    click("study-pw-food-2")
    click("study-pw-line-walk")
    panel.locator(".w-study-chart").click()
    assert page.input_value("#w-pw-tick") == "4"
    assert "60분" in page.inner_text("#w-pw-observed")
    panel.locator("details summary").last.click()
    # Rows are timed and timed + early. The current solver uses only
    # delivered food. The earlier sensor result (3.93) is archived.
    rows = panel.locator("details").last.locator("table").first.locator("tbody tr")
    assert rows.count() == 2
    assert rows.nth(0).locator("td").all_inner_texts() == ["6.65", "5.84"]
    assert rows.nth(1).locator("td").all_inner_texts() == ["3.90", "3.91"]
    click("study-apply")
    assert page.evaluate(diag + ".paired") and page.evaluate(diag + ".minute") == 60
    assert page.evaluate(diag + ".metric") == "glucose"
    assert "5.7" in page.inner_text("#w-events")
    click("profile")
    assert page.is_checked("#w-walk-glucose")
    page.keyboard.press("Escape")
    click("undo")
    assert page.inner_text("#w-events") == before
    click("profile")
    assert not page.is_checked("#w-walk-glucose")
    page.locator("#w-walk-glucose").check()
    click("profile-compare")
    click("graph")
    page.locator("#w-dialog [data-w=meal-walk]").click()
    page.set_viewport_size({"width": 360, "height": 740})
    page.fill("#w-pw-tick", "0")
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    click("study-apply")
    assert page.evaluate(diag + ".minute") == 0


def test_offline_scenario_files_round_trip_profiles_and_preserve_csv(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1360, "height": 820})
    diag = "__HWM_STUDIO_API__.world.diagnostics()"


    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()


    def download(k):
        with page.expect_download() as info:
            click(k)
        return info.value.path().read_bytes()


    def upload(data):
        page.set_input_files("#w-scenario-file", {
            "name": "a.json",
            "mimeType": "application/json",
            "buffer": data,
        })


    page.fill("#w-prompt", "탄수화물 75g을 10분 동안 먹고 5분 뒤 시속 5.7km로 30분 걷기")
    page.press("#w-prompt", "Enter")
    click("profile")
    page.fill("#w-val-mass", "62")
    page.locator("#w-walk-glucose").check()
    click("profile-compare")
    assert page.evaluate(diag + ".paired")
    page.fill("#w-prompt", "SENSITIVE TEXT")
    before = page.inner_text("#w-events")
    click("export")
    assert not page.is_checked("#w-save-profile")
    schedule = download("scenario-save")
    template = json.loads(schedule)
    assert "person" not in template and not template["paired"]
    assert "referencePerson" not in template
    assert template["events"][1]["at"] == 15
    page.check("#w-save-profile")
    full = download("scenario-save")
    plan = json.loads(full)
    assert plan["person"]["walkGlucose"] is True
    assert plan["person"]["mass"] == 62 and plan["paired"]
    assert not plan["referencePerson"].get("walkGlucose")
    assert b"SENSITIVE" not in full and b"SENSITIVE" not in schedule
    assert "points" not in plan and "points" not in template
    original = download("csv-download")
    page.check("#w-csv-delta")
    extended = download("csv-download")
    rows = list(csv.DictReader(io.StringIO(extended.decode("utf-8-sig"))))
    assert len(rows[0]) == 3 + 5 * 27
    assert "delta_glucose_mg_per_dL" not in original.decode("utf-8-sig")
    for i in [0, 20, 30, 45, 120, 180]:
        row = rows[i]
        assert abs(float(row["model_glucose_mg_per_dL"]) - float(row["reference_glucose_mg_per_dL"])
                   - float(row["delta_glucose_mg_per_dL"])) < 0.0002
    page.keyboard.press("Escape")
    page.fill("#w-prompt", "커피 100mg")
    page.press("#w-prompt", "Enter")
    after = page.inner_text("#w-events")
    assert before != after
    click("export")
    for broken in [b"[]", b" " * 32001, json.dumps(dict(plan, version=99)).encode()]:
        upload(broken)
        page.wait_for_selector(".w-form-error:visible")
        assert page.inner_text("#w-events") == after
    upload(full)
    page.wait_for_selector("#w-load-profile")
    click("scenario-apply")
    assert page.inner_text("#w-events") == before
    assert page.evaluate(diag + ".paired")
    click("export")
    assert original == download("csv-download")
    page.keyboard.press("Escape")
    click("undo")
    assert page.inner_text("#w-events") == after
    click("export")
    upload(schedule)
    page.wait_for_selector("[data-w=scenario-apply]")
    assert page.locator("#w-load-profile").count() == 0
    click("scenario-apply")
    assert not page.evaluate(diag + ".paired")
    assert page.inner_text("#w-events") == before
    click("profile")
    assert page.input_value("#w-val-mass") == "62"
    page.keyboard.press("Escape")


def test_digestive_lab_clock_motion_volume_and_drink_replay_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1360, "height": 820})
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def gastric(k):
        page.locator(f'[data-gm="{k}"]').click()

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    page.fill("#w-prompt", "포도당 음료 50g을 5분 동안 마시고 30분 후 소화 과정")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#gm-stage canvas")
    assert page.input_value("#gm-minute") == "35"
    assert "50.0 / 50.0" in page.inner_text("#gm-mass")
    assert all(page.get_attribute(f"[data-gm={k}] path", "d") != "undefined" for k in ("out", "in"))
    gastric("in")
    gastric("home")
    box = page.locator("#gm-stage").bounding_box()
    page.mouse.click(box["x"] + 0.64 * box["width"], box["y"] + 0.5 * box["height"])
    assert "위 안쪽" in page.inner_text("#gm-probe")
    page.press("#gm-minute", "ArrowRight")
    click("gas-time")
    assert page.evaluate(diag + ".metric") == "gut"
    assert page.evaluate(diag + ".minute") == 36
    click("edit-0")
    assert page.is_checked("#w-as-liquid")
    assert page.input_value("#w-val-drinkRate") == "2.5"
    page.fill("#w-val-duration", "0")
    assert page.locator(".w-event .w-invalid").is_visible()
    page.fill("#w-val-duration", "5")
    page.fill("#w-val-drinkRate", "3.2")
    page.press("#w-val-drinkRate", "Tab")
    page.wait_for_function("document.getElementById('w-events').innerText.includes('3.2')")
    page.uncheck("#w-as-liquid")
    assert page.input_value("#w-val-gi") == "65"
    page.check("#w-as-liquid")
    assert page.input_value("#w-val-duration") == "5"
    click("edit-0")
    before = page.inner_text("#w-events")
    page.keyboard.press("d")
    gastric("tab-scan")
    assert "429" in page.inner_text("#gm-values")
    assert page.locator(".gm-plot i").count() == 8
    gastric("view-volume")
    assert "900" in page.inner_text("#gm-hint")
    gastric("posture-1")
    gastric("view-outer")
    gastric("arteries")
    assert page.get_attribute("[data-gm=arteries]", "aria-pressed") == "true"
    gastric("scan-2")
    page.press("#gm-minute", "End")
    assert "59" in page.inner_text("#gm-values")
    click("gas-apply")
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".minute") == 380
    assert page.inner_text("#w-now") == "14:20"
    click("undo")
    assert page.inner_text("#w-events") == before
    page.keyboard.press("d")
    gastric("tab-motion")
    assert "240 mL" in page.inner_text("#gm-panel")
    assert "82~85" in page.inner_text("#gm-panel").replace("–", "~")
    gastric("state-1")
    gastric("when-1")
    assert "57.8" in page.inner_text("#gm-panel .gm-stats")
    page.press("#gm-phase", "Home")
    area = page.inner_text("#gm-area")
    page.fill("#gm-phase", "500")
    assert area != page.inner_text("#gm-area")
    page.set_viewport_size({"width": 390, "height": 844})
    gastric("tab-drink")
    gastric("dose-2")
    gastric("cohort-1")
    gastric("outcome-1")
    assert "38.8" in page.inner_text("#gm-panel")
    gastric("route-1")
    gastric("outcome-1")
    assert "66.8" in page.inner_text("#gm-values")
    assert page.evaluate("""() => [...document.querySelectorAll('#gm-info,.gm-top,.gm-header,#gm-panel')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    click("gas-apply")
    assert page.evaluate(diag + ".minute") == 90
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".metric") == "gut"
    assert page.inner_text("#w-now") == "10:30"


def test_lab_selector_shares_body_time_and_keeps_studies_separate(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    page.set_viewport_size({"width": 1360, "height": 800})
    page.keyboard.press("k")
    page.wait_for_selector("#w-labs-time")
    assert page.locator(".wl-card").count() == 13
    assert page.locator("[data-lab-value]").count() == 6
    assert page.inner_text("#w-labs-now") == "08:45"
    assert "+" in page.inner_text("[data-lab-delta=tidal]")
    page.press("#w-labs-time", "Home")
    assert page.inner_text("#w-labs-now") == page.inner_text("#w-now") == "08:00"
    assert page.inner_text("[data-lab-value=tidal]") == "500"
    assert page.inner_text("[data-lab-value=gut]") == "0.0"
    page.fill("#w-labs-time", "45")
    assert page.inner_text("[data-lab-value=gut]") == "47.3"
    assert page.locator(".wl-card img").evaluate_all(
        "(images) => images.every(el => el.complete && el.naturalWidth > 90 && el.src.startsWith('data:image/webp'))"
    )
    page.keyboard.press("d")
    assert page.input_value("#gm-minute") == "45"
    click("lab-list")
    assert page.evaluate("document.activeElement.dataset.w") == "gastric-lab"
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#w-labs,.wl-card,.w-bar')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    for k, canvas in [
        ("lv-lab", "#lv-canvas"),
        ("lung-lab", "#lung-canvas"),
        ("sleep-lab", "#sl-stage"),
        ("water-lab", "#wr-model"),
        ("pathway-lab", "#pf-model"),
        ("reach-lab", "#ar-model"),
        ("gait-lab", "#gt-model"),
        ("run-lab", "#rn-model"),
        ("pedal-lab", "#pd-model"),
        ("arch-lab", "#w-arch-canvas"),
        ("trial-lab", "#w-lab-canvas"),
        ("regions", "#w-rg-canvas"),
    ]:
        page.locator(f'#w-labs [data-w="{k}"]').click()
        page.wait_for_selector(canvas + " canvas:visible")
        click("lab-list")
        assert not page.locator(canvas).count()
        assert page.input_value("#w-labs-time") == "45"
    page.locator('#w-labs [data-w="evidence"]').click()
    assert page.locator(".wl-study-index button").count() >= 10
    assert page.locator(".wl-study button").count() == 13
    click("study-tab-sbp")
    assert page.get_attribute("[data-w=study-tab-sbp]", "aria-pressed") == "true"
    page.keyboard.press("Escape")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().minute") == 45


def test_sleep_replay_keeps_aggregate_clock_separate_and_previews_before_applying(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def step(key):
        page.locator(f'[data-sl="{key}"]:visible').first.click()

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    page.set_viewport_size({"width": 1300, "height": 800})
    page.fill("#w-prompt", "밤사이 뇌파 보여줘")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#sl-stage canvas:visible")
    assert page.inner_text("#sl-now") == "0:20–0:30"
    assert page.inner_text("#sl-uv0") == "246.0 µV²"
    assert page.evaluate(diag + ".minute") == 45
    assert "Fpz" in page.text_content("#sl-guide")
    step("lead1")
    step("age2")
    page.fill("#sl-time", "32")
    page.press("#sl-strip", "ArrowUp")
    assert "5.5 dB" in page.inner_text("#sl-read")
    assert page.inner_text("#sl-uv1") == "30.3 µV²"
    assert "Pz" in page.text_content("#sl-guide")
    step("mode2")
    page.press("#sl-stage", "ArrowRight")
    page.press("#sl-stage", "0")
    step("tab1")
    page.press("#sl-strip", "End")
    assert "21.03" in page.inner_text("#sl-side")
    assert "70.8%" in page.inner_text("#sl-key")
    assert page.evaluate(diag + ".minute") == 45
    step("tab2")
    assert page.input_value("#sl-time") == "45"
    assert page.is_disabled("[data-w=sleep-apply]")
    page.fill("#sl-hours", "13")
    assert page.is_disabled("[data-w=sleep-apply]")
    page.fill("#sl-hours", "4.3")
    page.fill("#sl-time", "35")
    assert float(page.inner_text("#sl-diff-pressure")) == pytest.approx(14.5)
    assert page.inner_text("#sl-clock") == "08:35"
    assert "Pz" not in page.text_content("#sl-guide")
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("""() => [...document.querySelectorAll('#w-sleep,.w-dialog-body,#sl-plot,#sl-side')]
        .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    click("sleep-apply")
    assert page.evaluate(diag + ".metric") == "pressure"
    assert page.evaluate(diag + ".minute") == 35
    assert page.evaluate(diag + ".paired")
    page.set_viewport_size({"width": 1300, "height": 800})
    click("undo")
    assert page.evaluate(diag + ".minute") == 45
    page.fill("#w-prompt", "어제 5시간 자고 수면 단계")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#sl-hours")
    assert page.input_value("#sl-hours") == "5"
    assert page.get_attribute("[data-sl=tab2]", "aria-pressed") == "true"
    page.keyboard.press("Escape")
    # Closing restores focus to the prompt. Typing "n" there must remain text.
    page.press("#w-prompt", "n")
    assert page.input_value("#w-prompt") == "n"
    page.press("#w-surface", "n")
    page.wait_for_selector("#sl-stage canvas:visible")
    assert page.get_attribute("[data-sl=tab0]", "aria-pressed") == "true"
    page.keyboard.press("Escape")


def test_sleep_history_and_glucose_replay(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def step(k):
        page.locator(f'[data-sl="{k}"]:visible').first.click()

    def pick(k):
        page.locator(f'[data-sg="{k}"]:visible').first.click()

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")

    page.set_viewport_size({"width": 1280, "height": 800})
    prompt("수면과 혈당 연구")
    page.wait_for_selector("#sg-chart:visible")
    assert page.inner_text("#sg-change") == "+71.02"
    assert page.inner_text("#sg-contrast") == "+45.27"
    pick("cycle1")
    pick("signal1")
    assert "1856.95" in page.inner_text("#sg-contrast")
    assert page.locator(".sg-pillars div").count() == 14
    pick("group0")
    assert page.is_disabled("[data-w=sleep-apply]")
    pick("group1")
    assert "1472.07" in page.inner_text("#sg-contrast")
    pick("group2")
    pick("signal0")
    pick("reading4")
    assert page.evaluate(diag + ".minute") == 45
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("""() => [...document.querySelectorAll('#w-sleep,.w-dialog-body,#sl-side,#sl-study,.sg-samples')]
        .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    click("sleep-apply")
    assert page.evaluate(diag + ".metric") == "glucose"
    assert page.evaluate(diag + ".minute") == 120
    assert page.evaluate(diag + ".paired")
    page.set_viewport_size({"width": 1290, "height": 800})
    click("edit-0")
    click("sleep-log")
    assert page.input_value("#sl-hours") == "6"
    assert page.locator("#sl-nights button").count() == 14
    assert page.is_disabled("[data-sl=older]")
    step("night12")
    assert page.input_value("#sl-hours") == "4"
    page.fill("#sl-hours", "9")
    assert page.inner_text("#sl-diff-glucose").strip("0.−-+") == ""
    assert page.inner_text("#sl-diff-pressure").strip("0.−-+") != ""
    step("hours3")
    assert page.is_disabled("[data-w=sleep-apply]")
    step("log2")
    step("older")
    step("night2")
    page.fill("#sl-hours", "3.5")
    assert page.locator("#sl-nights button").count() == 6
    assert (
        page.evaluate("document.querySelector('#sl-nights').children[2].innerText")
        == "3.5"
    )
    click("sleep-apply")
    assert page.evaluate(diag + ".metric") == "pressure"
    click("undo")
    assert page.evaluate(diag + ".minute") == 120
    click("undo")
    assert page.evaluate(diag + ".minute") == 45
    prompt("수면 기록 8/4/8/4/6시간, 뇌파 보여줘")
    page.wait_for_selector("#sl-hours")
    assert page.locator("#sl-nights button").count() == 5
    step("tab0")
    page.wait_for_selector("#sl-stage canvas:visible")
    page.keyboard.press("Escape")


def test_world_steps_and_level_cost(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    click("profile")
    page.fill("#w-val-height", "170")
    click("profile-save")
    page.fill("#w-prompt", "시속 4km로 5000보 걷기")
    page.press("#w-prompt", "Enter")
    assert page.evaluate(diag + ".metric") == "steps"
    assert page.evaluate(diag + ".minute") == 47
    click("tab-entry")
    click("edit-0")
    assert page.input_value("#w-val-duration") == "47"
    assert "105.5" in page.inner_text("#w-walk-fields")
    page.fill("#w-step-goal", "999999")
    click("apply-steps")
    assert page.locator(".w-event .w-invalid").is_visible()
    page.fill("#w-step-goal", "2500")
    click("apply-steps")
    assert page.input_value("#w-val-duration") == "24"
    assert page.evaluate(diag + ".minute") == 24
    page.check("#w-use-level")
    page.wait_for_function(diag + ".metric === 'oxygen'")
    page.fill("#w-val-grade", "5")
    assert page.locator(".w-event .w-invalid").is_visible()
    page.fill("#w-val-grade", "0")
    page.uncheck("#w-use-level")
    page.fill("#w-val-grade", "4")
    assert page.locator("#w-use-level").count() == 0
    page.fill("#w-val-grade", "0")
    click("compare-level")
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".metric") == "oxygen"
    click("tab-entry")
    assert page.is_checked("#w-use-level")
    click("undo")
    assert not page.evaluate(diag + ".paired")
    assert "24분" in page.inner_text("#w-events")
    click("profile")
    page.fill("#w-val-height", "190")
    click("profile-save")
    click("tab-entry")
    click("edit-0")
    assert "190 cm" in page.inner_text("#w-walk-fields")
    assert "105.5" not in page.inner_text("#w-walk-fields")
    assert page.input_value("#w-val-duration") == "24"


def test_level_study_speed_and_replay_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    click("evidence")
    click("study-tab-level")
    assert "6.37 → 5.50" in page.inner_text("#w-studies")
    click("study-level-older")
    page.press("#w-level-tick", "End")
    assert "n=17" in page.inner_text("#w-level-point")
    assert "129.4 ± 8.3" in page.inner_text("#w-level-point")
    click("study-level-oxygen")
    assert "19.2 ± 2.4" in page.inner_text("#w-level-point")
    click("study-level-response")
    assert "7.57" in page.inner_text("#w-studies")
    assert "6.23" in page.inner_text("#w-studies")
    assert not page.locator('[data-w="study-apply"]').count()
    click("study-level-cadence")
    click("study-level-belt")
    page.press("#w-level-tick", "Home")
    assert "1.80 km/h" in page.inner_text("#w-level-point")
    assert "6,905" in page.inner_text("#w-studies")
    click("study-apply")
    assert page.evaluate(diag + ".metric") == "steps"
    assert page.evaluate(diag + ".minute") == 5
    assert page.evaluate(diag + ".paired")
    assert page.inner_text("#w-pair-after").isdigit()
    assert "1.8 km/h" in page.inner_text("#w-events")
    click("evidence")
    assert page.get_attribute("[data-w=study-tab-level]", "aria-pressed") == "true"
    click("study-level-oxygen")
    page.press("#w-level-tick", "ArrowRight")
    click("study-apply")
    assert page.evaluate(diag + ".metric") == "oxygen"
    assert page.evaluate(diag + ".minute") == 5
    assert "4.828 km/h" in page.inner_text("#w-events")
    assert "평지 산소식" in page.inner_text("#w-events")
    assert page.inner_text("#w-pair-before") != page.inner_text("#w-pair-after")
    click("tab-entry")
    click("undo")
    assert page.evaluate(diag + ".metric") == "steps"
    assert "1.8 km/h" in page.inner_text("#w-events")


def test_gait_cycle_modal_profiles_csv_and_replay_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    original = page.inner_text("#w-events")
    page.fill("#w-prompt", "시속 1.8km로 걸을 때 왼발 전경골근 근전도")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#gt-model canvas:visible")

    def click(key):
        page.locator(f'#w-gait [data-gt="{key}"]').click()

    assert page.inner_text("#gt-title") == "전경골근"
    assert page.get_attribute("[data-gt=limb1]", "aria-pressed") == "true"
    assert "29%p" in page.inner_text("#gt-details")
    assert "불확실" in page.inner_text("#gt-details")
    assert "52명" in page.inner_text("#gt-count")
    click("peak")
    page.wait_for_function("document.querySelector('#gt-phase').value === '50'")
    assert page.inner_text("#w-events") == original
    click("rate0")
    click("play")
    page.wait_for_function("document.querySelector('#gt-phase').value !== '50'")
    click("play")
    click("speed2")
    click("limb0")
    click("trace1")
    page.press("#gt-phase", "Home")
    page.wait_for_function("document.querySelector('#gt-percent').textContent === '0.0%'")
    assert page.get_attribute("#gt-right", "data-on") == "true"
    assert "50명" in page.inner_text("#gt-count")
    assert page.inner_text("#gt-title") == "외측광근"
    click("mode1")
    page.press("#gt-opacity", "Home")
    assert page.inner_text("#gt-opacity-label") == "0%"
    click("tab1")
    click("legs")
    page.press("#gt-phase", "End")
    page.press("#gt-model", "ArrowLeft")
    assert page.inner_text("#gt-unit") == "°"
    assert "54명" in page.inner_text("#gt-count")
    click("trace2")
    assert "발목" in page.inner_text("#gt-title")
    click("tab2")
    assert "55명" in page.inner_text("#gt-count")
    assert "별도" in page.inner_text(".gt-independent")
    click("foot1")
    assert page.get_attribute("[data-gt=limb1]", "aria-pressed") == "true"
    with page.expect_download() as ref:
        page.locator("#gt-data [data-w=gait-export]").click()
    out = ref.value
    assert out.suggested_filename == "gait-3.6-kmh.csv"
    rows = list(csv.DictReader(io.StringIO(out.path().read_text(encoding="utf-8"))))
    assert len(rows) == 2000
    assert {r["phase_origin"] for r in rows} == {"belt_contact", "adjusted_imu_contact"}
    assert rows[0]["unit"] == "pct_channel_p95"
    assert rows[0]["participants"] == "50"
    assert rows[-1]["series"] == "vertical_grf" and rows[-1]["side"] == "L"
    assert rows[-1]["participants"] == "55"
    click("tab3")
    assert "17.16" in page.inner_text("#gt-proof")
    assert "27.12" in page.inner_text("#gt-proof")
    assert "5.93 → 1.04" in page.inner_text("#gt-proof")
    assert page.evaluate("document.querySelector('#w-gait').scrollWidth <= innerWidth")
    click("speed1")
    page.locator("[data-w=gait-replay]").click()
    assert page.evaluate(diag + ".minute") == 5
    assert page.evaluate(diag + ".metric") == "steps"
    assert "2.7 km/h" in page.inner_text("#w-events")
    page.locator("[data-w=tab-entry]:visible").click()
    page.locator("[data-w=undo]:visible").click()
    assert page.inner_text("#w-events") == original
    page.fill("#w-prompt", "시속 4km로 5분 걷고 무릎 각도")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#gt-model canvas:visible")
    assert "4km" in page.inner_text("#gt-mismatch")
    assert "4.16km" in page.inner_text("#gt-mismatch")
    assert "무릎" in page.inner_text("#gt-title")
    page.keyboard.press("Escape")
    assert page.evaluate(diag + ".metric") == "steps"
    assert "4 km/h" in page.inner_text("#w-events")


def test_gait_walkway_uses_only_observed_channels_and_keeps_scenario_until_replay(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def send(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#gt-model canvas:visible")

    def click(key):
        page.locator(f'[data-gt="{key}"]').click()

    def pressed(key):
        return page.get_attribute(f'[data-gt="{key}"]', "aria-pressed") == "true"

    original = page.inner_text("#w-events")
    send("빠른 걸음의 오른쪽 중둔근 근전도")
    assert pressed("speed4") and pressed("trace7")
    assert page.inner_text("#gt-title") == "중둔근"
    assert page.is_visible("#gt-unilateral") and not page.is_visible(".gt-sides")
    assert "40명" in page.inner_text("#gt-count")
    assert "4.16" in page.inner_text("#gt-key")
    assert "5.60" in page.inner_text("#gt-key")
    click("peak")
    page.wait_for_function("document.querySelector('#gt-phase').value === '4'")
    click("speed3")
    assert pressed("trace7")
    assert "46명" in page.inner_text("#gt-count")
    click("trace1")
    assert "가자미근" in page.inner_text("#gt-title")
    click("tab1")
    click("limb1")
    assert "100회" in page.inner_text("#gt-details")
    click("tab2")
    assert pressed("limb1") and not page.is_visible(".gt-independent")
    assert "31명" in page.inner_text("#gt-count")
    click("axis2")
    assert "좌우" in page.inner_text("#gt-title")
    click("valley")
    page.wait_for_function("document.querySelector('#gt-number').textContent === '−5.2'")
    click("tab0")
    assert not page.is_visible(".gt-sides") and pressed("limb0")
    click("tab3")
    proof = page.inner_text("#gt-proof")
    for label in ["35.77 → 13.20", "12.68 → 27.52", "6.30 → 5.25", "7734767.v8"]:
        assert label in proof
    with page.expect_download() as ref:
        page.locator("#gt-proof [data-w=gait-export]").click()
    out = ref.value
    assert out.suggested_filename == "gait-4.158-kmh.csv"
    rows = list(csv.DictReader(io.StringIO(out.path().read_text(encoding="utf-8"))))
    assert len(rows) == 2000
    assert {r["phase_origin"] for r in rows} == {"annotated_right_contact"}
    volts = [r for r in rows if r["median_mav_uV"]]
    assert len(volts) == 800 and all(r["side"] == "R" and r["participants"] == "46" for r in volts)
    forces = [r for r in rows if r["series"].endswith("_grf")]
    assert len(forces) == 600 and all(r["participants"] == "31" for r in forces)
    assert {r["side"] for r in forces} == {"L", "R"}
    assert min(float(r["centre"]) for r in forces) == -14.83
    assert all("7734767.v8" in r["source"] for r in rows)
    click("speed5")
    assert "박자 보행" in page.inner_text("#gt-mode")
    proof = page.inner_text("#gt-proof")
    for value in ["메트로놈", "45.36 → 16.70", "11.92 → 32.00", "4.86 → 4.04", "21명"]:
        assert value in proof
    click("tab0")
    assert "3.53" in page.inner_text("#gt-key") and "4.16" in page.inner_text("#gt-key")
    assert not page.is_visible(".gt-sides")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == original
    send("빠르게 걸을 때 지면반력 제동과 추진")
    assert pressed("speed4") and pressed("tab2") and pressed("axis1")
    click("crest")
    page.wait_for_function("document.querySelector('#gt-number').textContent === '23.2'")
    click("speed2")
    assert not page.is_visible("#gt-axes")
    assert page.is_visible(".gt-independent")
    assert "수직" in page.inner_text("#gt-title")
    click("speed3")
    page.locator("[data-w=gait-replay]").click()
    assert "4.2 km/h" in page.inner_text("#w-events")


def test_world_stride_matches_active_minute_and_carries_pose_to_study(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    d = "__HWM_STUDIO_API__.world.diagnostics()"

    def status():
        return page.evaluate(d)

    original = page.text_content("#w-events")
    assert status()["stride"] is None
    page.locator("[data-w=stride]").click()
    page.wait_for_function(f"{d}.stride?.current.phase > 10")
    page.keyboard.press("w")
    slider = page.locator("#w-stride-position")
    slider.fill("61.2")
    info = status()
    assert info["minute"] == 45
    state = info["stride"]
    assert not state["playing"]
    assert state["current"]["phase"] == 61.2
    assert state["current"]["speed"] == 5.5
    assert state["current"]["source"] == 5.602

    def ground():
        return page.eval_on_selector(
            "#w-ground",
            """c => {
              const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data
              let total=0
              for(let k=3;k<pixels.length;k+=4) total+=pixels[k]
              return total / (c.width * c.height)
            }""",
        )

    page.wait_for_selector("#w-surface canvas:first-child:visible")
    full = ground()
    assert full > 0
    page.locator('[data-w="tab-layers"]:visible').first.click()
    page.click('[data-w="trail"]')
    assert page.get_attribute('[data-w="trail"]', "aria-pressed") == "false"
    assert 0 < ground() < full
    page.click('[data-w="ground"]')
    assert page.is_hidden("#w-ground")
    page.click('[data-w="trail"]')
    assert page.is_visible("#w-ground")
    page.click('[data-w="ground"]')
    assert status()["stride"] == state
    page.locator('[data-w="tab-entry"]:visible').first.click()
    assert 110 < state["current"]["cadence"] < 125
    assert state["reference"] is None
    page.keyboard.press("g")
    page.wait_for_selector("#gt-model canvas:visible")
    assert page.get_attribute("[data-gt=speed4]", "aria-pressed") == "true"
    assert page.input_value("#gt-phase") == "61.2"
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-dialog", state="hidden")
    page.keyboard.press("c")
    info = status()
    assert info["paired"] and info["stride"] == state
    guide = page.locator(".w-guide").bounding_box()
    body = page.locator("#w-frame").bounding_box()
    assert guide["y"] >= body["y"] + body["height"]
    page.keyboard.press("l")
    info = status()
    assert not info["paired"] and info["lens"] and info["stride"] == state
    page.keyboard.press("Escape")
    page.keyboard.press("s")
    assert status()["section"] and status()["stride"] is None
    page.keyboard.press("Escape")
    assert status()["stride"] == state
    page.locator("[data-w=stride-stop]").click()
    assert status()["stride"] is None
    page.keyboard.press("w")
    assert status()["stride"]["playing"]
    page.fill("#w-position", "60")
    assert status()["stride"]["playing"]
    page.fill("#w-position", "61")
    assert status()["stride"] is None and not page.is_visible("#w-stride")
    assert original == page.text_content("#w-events")
    assert not status()["shaderErrors"]


def test_plain_water_input_numerical_edit_snapshot_and_mass_csv(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    import csv
    import io
    import json

    def click(action):
        page.locator(f'[data-w="{action}"]:visible').first.click()

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    page.fill("#w-prompt", "물 500mL를 20분 동안 나눠 마시고 1시간 후 남은 수분")
    page.press("#w-prompt", "Enter")
    assert page.evaluate(diag + ".metric") == "retained"
    assert page.input_value("#w-position") == "80"
    click("tab-entry")
    click("edit-0")
    assert page.input_value("#w-val-duration") == "20"
    page.fill("#w-val-duration", "241")
    assert page.is_visible(".w-event .w-invalid")
    page.fill("#w-val-duration", "30")
    page.press("#w-val-duration", "Tab")
    assert page.evaluate(diag + ".metric") == "retained"
    click("edit-0")
    click("export")
    with page.expect_download() as report:
        click("csv-download")
    rows = list(csv.DictReader(io.StringIO(report.value.path().read_text(encoding="utf-8-sig"))))
    assert len(rows[0]) == 3 + 4 * 27
    assert list(rows[0])[91] == "model_diuresis_mL"
    assert list(rows[0])[95] == "model_retained_mL"
    assert list(rows[0])[99] == "model_bladder_mL"
    assert list(rows[0])[103] == "model_voided_mL"
    assert list(rows[0])[107] == "model_glucoseLoss_mg"
    assert float(rows[60]["model_bladder_mL"]) > 100
    assert float(rows[60]["model_voided_mL"]) == 0
    assert float(rows[60]["model_retained_mL"]) > 0
    assert float(rows[180]["model_diuresis_mL"]) > float(rows[60]["model_diuresis_mL"])
    for row in rows:
        retained = float(row["model_retained_mL"])
        urine = float(row["model_diuresis_mL"])
        soaked = float(row["model_water_mL"])
        assert abs(retained + urine - soaked) < 0.0002
    with page.expect_download() as plan:
        click("scenario-save")
    data = json.loads(plan.value.path().read_bytes())
    assert data["events"] == [{"kind": "water", "amount": 500, "at": 0, "duration": 30}]


def test_water_lab_separates_collection_shape_and_observations_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def choose(k):
        page.locator(f'[data-wr="{k}"]:visible').first.click()

    def seek(to):
        page.fill("#wr-time", str(to))

    page.fill("#w-prompt", "물 500mL를 20분 동안 마시고 1시간 후 방광 상태")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wr-model canvas:visible")
    assert page.get_attribute("#w-water", "data-mode") == "2"
    assert page.input_value("#wr-time") == "80"
    assert page.inner_text("#wr-net") == "+308 mL"
    assert page.inner_text("#wr-total") == "262"
    assert "NaN" not in page.inner_html("#wr-chart")
    assert "M44." in page.inner_html("#wr-chart")
    choose("void")
    assert page.inner_text("#wr-total") == "0"
    assert "40 mL" in page.inner_text("#wr-clamp")
    seek(30)
    assert page.is_visible("#wr-pending")
    seek(80)
    assert page.inner_text("#wr-total") == "0"
    seek(140)
    assert page.input_value("#wr-empty") == "80"
    unchanged = page.inner_text("#wr-net")
    assert "7,644" in page.inner_text("#wr-survey")
    page.select_option("#wr-age", value="5")
    choose("median")
    assert page.input_value("#wr-rate") == "0.622"
    assert page.inner_text("#wr-net") == unchanged
    choose("mode1")
    page.select_option("#wr-part", value="6")
    assert "FJ2038" in page.inner_text("#wr-id")
    click("water-atlas")
    assert "현재 실험" in page.inner_text("#wr-atlas-note")
    assert page.input_value("#wr-time") == "140"
    choose("vessels")
    assert not page.locator('#wr-part option[value="6"]').count()
    choose("tab1")
    choose("ml338")
    assert "106.8 mm" in page.inner_text("#wr-diameter")
    assert "2.19 mm" in page.inner_text("#wr-wall")
    choose("band1")
    assert page.input_value("#wr-ml") == "140"
    assert "+0.95" in page.inner_text('[data-wr="band1"]')
    choose("doppler")
    page.wait_for_function(
        "document.querySelector('#wr-jet span').textContent.slice(0,4) !== '0.00'"
    )
    choose("jet")
    choose("tab2")
    seek(0)
    assert "수집 전" in page.inner_text("#wr-meter")
    assert "NaN" not in page.inner_html("#wr-plot")
    choose("point0")
    assert page.inner_text("#wr-total") == "180"
    choose("point1")
    assert page.inner_text("#wr-total") == "500"
    assert "680 mL" in page.inner_text("#wr-meter")
    page.select_option("#wr-protocol", value="2")
    assert "295.0 mL" in page.inner_text("#wr-trials")
    choose("alternate")
    assert "118.4 mL" in page.inner_text("#wr-trials .wr-quartiles")
    page.select_option("#wr-protocol", value="4")
    choose("point3")
    assert "1201 mL" in page.inner_text("#wr-meter")
    with page.expect_download() as report:
        click("water-export")
    with report.value.path().open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 28
    assert rows[0]["trial_id"] == "Berry"
    assert rows[-1]["trial_id"] == "repeat2"
    assert rows[5]["berry_reference_ml"] == "255"
    assert rows[10]["other_start_min"] == "-15"
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#w-water,.wr-scroll,#wr-trials')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    page.keyboard.press("Escape")
    assert page.input_value("#w-position") == "80"
    click("tab-entry")
    page.fill("#w-prompt", "방광 140mL 측면")
    page.press("#w-prompt", "Enter")
    assert page.input_value("#wr-ml") == "140"
    choose("tab0")
    assert page.input_value("#wr-time") == "80"
    seek(110)
    click("water-time")
    assert page.input_value("#w-position") == "110"
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric") == "retained"
    page.keyboard.press("r")
    choose("source2")
    page.fill("#wr-duration", "123")
    page.fill("#wr-dose", "460")
    seek(145)
    click("water-apply")
    assert page.input_value("#w-position") == "145"
    assert page.get_attribute("#w-position", "max") == "420"
    click("export")
    with page.expect_download() as file:
        click("scenario-save")
    saved = json.loads(file.value.path().read_bytes())
    assert saved["events"] == [
        {"kind": "water", "amount": 460, "at": 0, "duration": 123}
    ]
    page.keyboard.press("Escape")
    click("tab-entry")
    click("undo")
    assert page.input_value("#w-position") == "110"


def test_exam_distribution_and_paired_outcomes_stay_separate_from_scenarios(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    cursor = page.input_value("#w-position")
    initial = page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric")
    page.fill("#w-prompt", "건강검진 통계")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector(".w-exam")
    assert "2021–23" in page.inner_text(".w-exam .w-study-name")
    assert page.locator("input[data-exam]").count() == 9
    assert "0.00" in page.inner_text("#w-exam-sum")
    page.fill("#w-exam-0", "40")
    assert "+0.37" in page.inner_text("#w-exam-sum")
    click("study-exam-shift")
    assert "+2.60" in page.inner_text("#w-exam-sum")
    assert page.input_value("#w-exam-0") == "41"
    assert page.input_value("#w-exam-6") == "14.21"
    click("study-exam-follow")
    assert "2,179" in page.inner_text(".w-exam")
    assert "0.8992" in page.inner_text(".w-exam")
    click("study-exam-before")
    assert "0.9024" in page.inner_text(".w-exam")
    click("study-exam-serum")
    assert "4,934" in page.inner_text(".w-exam")
    click("study-exam-adjust")
    assert page.input_value("#w-exam-2") == "95"
    assert page.input_value("#w-exam-6") == "13.5"
    assert "0.00" in page.inner_text("#w-exam-sum")
    click("study-exam-E")
    click("study-exam-band-0")
    click("study-exam-distribution")
    assert "1,698" in page.inner_text(".w-exam")
    assert "21.9" in page.inner_text(".w-exam")
    with page.expect_download() as report:
        click("study-download")
    with report.value.path().open(encoding="utf-8-sig") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == 2 * 2 * 3 * 12
    assert rows[0]["measure"] == "age_years"
    assert rows[-1]["measure"] == "gap"
    assert rows[-1]["glucose"] == "serum"
    assert rows[-1]["p50"] == "-2.347"
    assert "SEQN" not in rows[0]
    page.set_viewport_size({"width": 320, "height": 568})
    for mode in ["distribution", "follow", "adjust"]:
        click("study-exam-" + mode)
        assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#w-studies,.w-exam')]
            .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    click("study-up")
    click("study-tab-pulse")
    assert not page.locator(".w-exam").count()
    page.keyboard.press("Escape")
    assert cursor == page.input_value("#w-position")
    assert initial == page.evaluate("__HWM_STUDIO_API__.world.diagnostics().metric")


def test_source_finder_offline_links_corrections_without_recording_search_terms(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def pick():
        page.locator(".ws-pick").first.click()

    def count():
        return int(re.search(r"\d+", page.inner_text(".ws-pagination strong")).group(0))

    cursor = page.input_value("#w-position")
    page.fill("#w-prompt", "문헌 검색 수면 혈당")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-sources")
    assert page.input_value("#w-source-query") == "수면 혈당"
    assert count() >= 2
    assert "Hsu" in page.inner_text("#w-sources")
    page.fill("#w-source-query", "선유도공원")
    assert count() == 2
    assert "WorldCover" in page.inner_text(".ws-results")
    assert "Shi" in page.inner_text(".ws-results")
    page.fill("#w-source-query", "10.18710/KRYLXN")
    assert count() == 1
    page.locator('[data-w^="study-src-group-"]').first.click()
    assert count() == 3
    assert "2023" in page.inner_text(".ws-results")
    assert "사전 공개본" in page.inner_text(".ws-results")
    with page.expect_download() as related:
        click("study-download")
    group = related.value.path().read_text()
    assert group.count("ER  -") == 3 and "10.18710/krylxn" in group
    click("study-src-return")
    assert page.input_value("#w-source-query") == "10.18710/KRYLXN"
    assert count() == 1
    click("study-src-reset")
    page.select_option("#w-source-kind", "chapter")
    page.fill("#w-source-query", "Shapley")
    assert count() == 1 and "A Value for n-Person Games" in page.inner_text("#w-sources")
    with page.expect_download() as chapter:
        click("study-download")
    data = chapter.value.path().read_text("utf-8")
    assert "TY  - CHAP" in data and "T2  - Contributions to the Theory of Games" in data
    click("study-src-reset")
    page.fill("#w-source-query", "PMC11122113")
    assert count() == 1 and "Normal Voiding Standards" in page.inner_text("#w-sources")
    click("study-src-reset")
    page.fill("#w-source-query", "PhenoAge")
    assert count() >= 3
    page.fill("#w-source-query", "PMID:30802240")
    assert count() == 2
    assert "10.1371/journal.pmed.1002760" in page.inner_text("#w-sources")
    pick()
    click("study-src-notices")
    snapshot = Path(__file__).resolve().parents[1] / "tools/evidence/sources.tsv"
    with snapshot.open(encoding="utf-8") as f:
        expected = sum(row["kind"] == "correction" for row in csv.DictReader(f, delimiter="\t"))
    assert count() == expected and expected >= 10
    assert "서지정보만 확인" in page.inner_text("#w-sources")
    click("study-src-next")
    assert page.inner_text(".ws-pages span").strip().startswith("2")
    click("study-src-reset")
    page.select_option("#w-source-topic", "water")
    page.select_option("#w-source-kind", "article")
    page.select_option("#w-source-role", "compare")
    assert count() >= 4
    pick()
    click("study-src-saved")
    assert count() == 2
    with page.expect_download() as report:
        click("study-download")
    assert report.value.suggested_filename == "human-worldmodel-2.ris"
    raw = report.value.path().read_text("utf-8")
    assert "10.1371/journal.pmed.1002760" in raw
    assert raw.count("TY  - JOUR") == 2
    assert raw.count("ER  -") == 2
    assert "수면 혈당" not in raw
    click("study-src-clear")
    page.fill("#w-source-query", "<img src=x onerror=alert(1)>")
    assert count() == 0
    assert not page.locator("#w-sources img").count()
    assert page.is_disabled("[data-w=study-download]")
    click("study-src-all")
    page.fill("#w-source-query", "PREVENT")
    assert count() >= 3
    page.set_viewport_size({"width": 320, "height": 568})
    page.locator(".ws-record summary").first.click()
    pick()
    assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#w-studies,#w-sources,.w-dialog-end')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    click("study-up")
    click("study-tab-exam")
    click("study-up")
    click("study-tab-sources")
    assert page.input_value("#w-source-query") == "PREVENT"
    page.keyboard.press("Escape")
    assert cursor == page.input_value("#w-position")
    click("evidence")
    click("study-tab-sources")
    assert page.input_value("#w-source-query") == ""
    assert page.is_disabled("[data-w=study-src-saved]")
    click("study-up")
    click("study-tab-coffee")
    click("study-topic-sources")
    assert page.input_value("#w-source-topic") == "coffee"
    assert "White" in page.inner_text(".ws-results")
    assert count() >= 4


def test_bootstrap_retries_single_pack_without_replaying_loaded_scripts(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    seen = []

    def once(route):
        seen.append(route.request.url)
        if len(seen) == 1:
            route.fulfill(status=503, headers={"Retry-After": "0"}, body="temporary")
        else:
            route.continue_()

    page.route("**/hwm_pack_1-*.bin", once)
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    assert len(seen) == 2 and seen[0] == seen[1]
    assert page.locator("script[data-hwm-asset]").count() == len(STUDIO_JS_ASSETS)
    assert page.evaluate("HWMStudio.SourcesData.items.length") >= 176
    assert page.is_hidden("#retry-demo")


def test_bootstrap_rejects_corrupt_bytes_and_keeps_other_packs_on_retry(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    attempts = []
    cached = []

    def flaky(route):
        attempts.append(route.request.url)
        if len(attempts) == 1:
            route.fulfill(status=404, body="")
        elif len(attempts) == 2:
            response = route.fetch()
            data = bytearray(response.body())
            data[5] ^= 1
            route.fulfill(response=response, body=bytes(data))
        else:
            route.continue_()

    page.on("request", lambda r: cached.append(r.url) if "hwm_pack_2-" in r.url else None)
    page.route("**/hwm_pack_1-*", flaky)
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#retry-demo:visible")
    assert len(cached) == 1
    assert [Path(url).suffix for url in attempts] == [".bin", ".js"]
    assert not page.locator("script[data-hwm-asset]").count()
    assert page.is_visible("#resume-demo")
    page.click("#retry-demo")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    assert len(cached) == 1
    assert len(attempts) == 3
    assert page.locator("script[data-hwm-asset]").count() == len(STUDIO_JS_ASSETS)
    page.fill("#w-prompt", "문헌 검색 수면")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-sources")


def test_nutrient_sums_and_timed_collection_on_a_phone_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def enter(prompt):
        page.fill("#w-prompt", prompt)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#w-specimen", state="attached")

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    enter("초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지")
    page.wait_for_selector(".w-specimen-row:visible")
    assert page.evaluate(diag + ".minute") == 80
    assert page.evaluate(diag + ".metric") == "voided"
    sample = page.inner_text("#w-specimen")
    assert "164" in sample and "% w/v" in sample and "mg/dL" in sample
    assert "160 g" in page.inner_text("#w-flags")
    assert page.locator(".w-specimen-row").evaluate("e=>e.scrollWidth<=e.offsetWidth+1")
    page.fill("#w-track input", "70")
    assert "다음 배뇨" in page.inner_text("#w-specimen")
    click("sample-time-80")
    assert page.evaluate(diag + ".minute") == 80
    click("tab-entry")
    assert "당류 168 g" in page.inner_text("#w-events")
    assert page.locator(".w-void-sample").evaluate("e=>e.offsetWidth>85 && e.scrollHeight<=e.offsetHeight+1")
    click("edit-0")
    assert "P103-103020500-0053" in page.inner_text(".w-food")
    assert "미기재" in page.inner_text(".w-food")
    page.select_option("#w-food-select", "apple")
    assert page.input_value("#w-food-mass") == "180"
    click("food-more")
    assert page.locator(".w-food-item").count() == 2
    assert "325.1" in page.input_value("#w-val-amount")
    assert page.locator(".w-food").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    click("food-minus-1")
    assert page.input_value("#w-val-amount") == "300"
    page.fill("#w-val-amount", "210")
    assert page.locator(".w-food-item").count() == 0
    page.wait_for_function(
        "s=>document.querySelector('#w-specimen')?.innerText.includes('mg/dL') && "
        "document.querySelector('#w-specimen').innerText!==s", arg=sample
    )
    click("edit-0")
    click("edit-1")
    page.fill("#w-val-amount", "50")
    page.wait_for_function("document.querySelector('.w-void-sample').innerText.includes('82 mL')")
    click("tab-results")
    assert "82" in page.inner_text("#w-specimen")


def test_drink_model_learning_scale_and_history_do_not_change_the_body(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def cmd(key):
        page.locator(f'[data-t75="{key}"]').click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")

    def paths():
        return page.eval_on_selector_all(
            "#t75-charts polyline", "es=>es.map(e=>e.getAttribute('points'))"
        )

    def values(name):
        return page.eval_on_selector_all(
            f'[data-total="{name}"] [data-field]', "es=>es.map(e=>Number(e.innerText))"
        )

    def fits():
        return page.evaluate(
            """()=>[...document.querySelectorAll('.w-dialog-body,#w-pathway,#t75-study,.t75-main,.t75-settings,.t75-top,.t75-more,#t75-study button')]
              .every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+1)"""
        )

    diag = "__HWM_STUDIO_API__.world.diagnostics().minute"
    before = page.evaluate(diag)
    prompt("같은 혈당, 다른 유입량")
    page.wait_for_selector("#t75-study:visible")
    assert page.is_hidden("#pf-model") and page.is_hidden('[data-w="pathway-time"]')
    assert page.input_value("#t75-reference") == "FR"
    assert page.locator("[data-observed]").count() == 2
    assert "51" in page.inner_text("#t75-source")
    a, b, g, h = paths()
    assert a != b and g == h
    assert "0.00" in page.inner_text("#t75-intro") and fits()
    assert values("glucose")[2] == 49.18
    assert values("scaled")[2] == 36.89
    for key in ["glucose", "scaled"]:
        assert sum(values(key)[2:]) == pytest.approx(75, abs=0.02)
    page.fill("#t75-scale", "100")
    assert paths() == [a, a, g, g]
    page.fill("#t75-minute", "30")
    assert "+51.5" in page.inner_text("#t75-obs")
    page.fill("#t75-minute", "45")
    assert "관측값 없음" in page.inner_text("#t75-obs")
    cmd("play")
    page.wait_for_function("document.getElementById('t75-minute').valueAsNumber > 45")
    cmd("play")
    page.select_option("#t75-reference", "BE")
    assert page.locator("[data-observed]").count() == 26
    cmd("fit")
    assert len(paths()) == 6 and page.is_hidden("#t75-scale")
    old = paths()
    page.fill("#t75-meal", "37")
    assert page.locator("[data-observed]").count() == 0
    assert paths() != old and "검증되지" in page.inner_text("#t75-source")
    page.check("#t75-pool")
    pooled = paths()
    page.fill("#t75-bike", "91")
    assert paths() == pooled
    page.uncheck("#t75-pool")
    assert paths() != pooled
    page.locator("#t75-times summary").click()
    page.fill("#t75-lead", "75")
    page.fill("#t75-duration", "42")
    page.locator(".t75-report summary").click()
    assert page.locator(".t75-report tbody tr").count() == 9
    assert "0.153" in page.inner_text(".t75-report") and fits()
    with page.expect_download() as saved:
        page.locator('[data-w="transit-export"]').click()
    assert saved.value.suggested_filename == "glucose-transit-fit.csv"
    with saved.value.path().open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert [int(r["minute"]) for r in rows] == list(range(-180, 121))
    assert all(None not in r and not r["group_source"] for r in rows)
    assert sum(float(r["prior_available_carb_g"]) for r in rows[:180]) == pytest.approx(
        37
    )
    assert sum(float(r["prior_cycling_W"]) for r in rows[:180]) == 91 * 42
    assert sum(float(r["test_glucose_ingested_g"]) for r in rows[180:-1]) == 75
    assert not rows[179]["joint_rate_g_min"] and not rows[-1]["test_glucose_ingested_g"]
    for row in rows[180:]:
        mass = sum(
            float(row["joint_" + k + "_g"])
            for k in ["appeared", "in_transit", "unassigned"]
        )
        assert mass == pytest.approx(min(int(row["minute"]), 5) * 15, abs=1e-8)
    cmd("back")
    assert page.is_visible("#pf-model")
    assert page.input_value("#pf-minute") == str(before)
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == before

    prompt("초코파이 한 상자 먹고 1시간 뒤에 쉬를 할 때 내부 시뮬")
    page.wait_for_selector("#pf-model canvas:visible")
    page.locator('[data-pf="tab3"]').click()
    page.locator('[data-pf="test-scale"]').click()
    assert page.is_disabled('[data-t75="capture"]')
    assert "300.0 g" in page.inner_text("#t75-hint")
    cmd("back")
    page.fill("#pf-minute", "4")
    page.locator('[data-pf="test-scale"]').click()
    cmd("capture")
    assert "60.0 g" in page.inner_text("#t75-hint")
    assert page.input_value("#t75-reference") == "body" and page.is_hidden(
        "#t75-manual"
    )
    assert not page.locator("[data-observed]").count()
    page.set_viewport_size({"width": 1280, "height": 800})
    assert fits()
    page.fill("#t75-minute", "60")
    cmd("back")
    assert page.input_value("#pf-minute") == "4"
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == 80
    prompt("compare glucose tracer fits")
    page.wait_for_selector("#t75-study:visible")
    assert len(paths()) == 6
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == 80


def test_glucose_revisions_exclude_future_inputs_and_preserve_issued_rows(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics().minute"
    before = page.evaluate(diag)

    def prompt(line):
        page.fill("#w-prompt", line)
        page.press("#w-prompt", "Enter")

    def cmd(k):
        page.locator(f'[data-gup="{k}"]').first.click()

    def save():
        with page.expect_download() as saved:
            page.locator('[data-w="transit-export"]').click()
        assert saved.value.suggested_filename == "glucose-updates.csv"
        with saved.value.path().open(encoding="utf-8") as f:
            return list(csv.DictReader(f))

    def fits():
        return page.evaluate(
            """()=>Array.from(document.querySelectorAll(
                '.w-dialog-body,#t75-study,.t75-top,.t75-main,#gup-form,.gup-row,.gup-kpis,.t75-settings,.gup-evidence,#t75-study button'
              )).every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+1)"""
        )

    def paths():
        return page.eval_on_selector_all(
            "#t75-charts polyline", "els=>els.map(el=>el.getAttribute('points'))"
        )

    prompt("혈당 관측 갱신 0분 95, 27분 151, 64분 122")
    page.wait_for_selector("#gup-form:visible")
    assert not page.input_value("#w-prompt")
    values = page.locator("[data-gup-delta]")
    assert values.evaluate_all("es=>es.map(e=>e.valueAsNumber)") == [56, 27]
    assert page.locator("[data-gup-point]").count() == 2
    assert len(paths()) == 2 * (12 + 3) and fits()
    assert page.is_hidden("#t75-pool")
    page.locator(".gup-evidence summary").click()
    assert "0.1639" in page.inner_text(".gup-evidence")
    assert "27.52" in page.inner_text(".gup-evidence")
    cmd("seek")
    assert page.input_value("#t75-minute") == "27"
    assert page.locator("[data-gup-point]").count() == 1
    assert page.locator(".gup-pending").count() == 1
    original = paths()
    early = save()
    values.nth(1).fill("-11.5")
    assert paths() == original and save() == early
    page.fill("#t75-minute", "120")
    full = save()
    assert full[:len(early)] == early
    assert [r["minute"] for r in full[:180]] == [str(i) for i in range(-180, 0)]
    assert all(r["kind"] == "history" and not r["origin_min"] for r in full[:180])
    assert sum(float(r["prior_carb_g"]) for r in full[:180]) == pytest.approx(65)
    assert [(r["origin_min"], r["observation_change_mg_dL"]) for r in full
            if r["kind"] == "estimate"] == [("0", ""), ("27", "56"), ("64", "-11.5")]
    assert len(full) == 180 + 121 * 3 - 27 - 64
    for r in full[180:]:
        assert None not in r
        origin, minute = int(r["origin_min"]), int(r["minute"])
        assert origin <= minute <= 120
        assert (origin == minute) == (r["kind"] == "estimate")
        assert sum(float(r[f"weight_{j}"]) for j in range(1, 13)) == pytest.approx(1)
        mass = sum(float(r[k]) for k in ["appeared_g", "in_transit_g", "unassigned_g"])
        assert mass == pytest.approx(min(minute, 5) * 15, abs=1e-8)
    assert "모든 경로" in page.inner_text("#t75-obs")
    page.set_viewport_size({"width": 1280, "height": 800})
    page.select_option("#gup-noise", "30")
    page.select_option("#gup-method", "glucose")
    assert len(paths()) == 2 * (10 + 3)
    cmd("add")
    page.locator("[data-gup-at]").last.fill("27")
    assert page.is_visible("#gup-invalid") and not paths()
    assert page.is_disabled('[data-w="transit-export"]')
    page.locator("[data-gup-at]").last.fill("52")
    assert page.is_hidden("#gup-invalid") and fits()
    assert [int(r["origin_min"]) for r in save() if r["kind"] == "estimate"] == [0, 27, 52, 64]
    page.locator('[data-t75="scale"]').click()
    assert page.is_hidden("#gup-form") and page.is_visible("#t75-pool")
    page.locator('[data-t75="update"]').click()
    assert values.count() == 3
    page.locator('[data-t75="capture"]').click()
    assert page.is_hidden("#t75-manual")
    assert page.input_value("#t75-reference") == "body"
    copied = paths()
    page.locator('[data-t75="capture"]').click()
    assert paths() != copied
    for _ in range(3):
        cmd("delete")
    assert values.count() == 0
    assert len(paths()) == 2 * (10 + 1)
    cmd("reset")
    assert values.count() == 2 and page.input_value("#gup-method") == "joint"
    page.locator('[data-t75="back"]').click()
    assert page.input_value("#pf-minute") == str(before)
    page.locator('[data-pf="test-update"]').click()
    assert page.is_visible("#gup-form")
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == before
    prompt("update glucose forecast baseline 98.4, 36 min 148.2 mg/dL")
    page.wait_for_selector("#gup-form:visible")
    assert values.count() == 1 and values.first.input_value() == "49.8"
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == before


def test_glucose_action_comparison_shares_observations_without_changing_either_clock(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics().minute"
    before = page.evaluate(diag)

    def prompt(line):
        page.fill("#w-prompt", line)
        page.press("#w-prompt", "Enter")

    def cmd(k):
        page.locator(f'[data-gtp="{k}"]').first.click()

    def save():
        with page.expect_download() as saved:
            page.locator('[data-w="transfer-export"]').click()
        assert saved.value.suggested_filename == "glucose-action-transfer.csv"
        with saved.value.path().open(encoding="utf-8") as f:
            return list(csv.DictReader(f))

    def fits():
        return page.evaluate(
            """()=>Array.from(document.querySelectorAll(
                '.w-dialog-body,#t75-study,#gtp-view,.gtp-main,.gtp-side,.gtp-bar,.gtp-controls,.gtp-readout,.gtp-source,#gtp-view button'
              )).every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+1)"""
        )

    def values():
        return [page.inner_text("#gtp-now-" + k) for k in ["A", "B", "diff"]]

    def enter():
        page.locator('[data-t75="transfer"]').click()
        page.wait_for_selector("#gtp-view:visible")

    prompt("혈당 관측으로 행동 비교 0분 95, 60분 147, 30분 155")
    page.wait_for_selector("#gtp-traces [data-guide]:visible")
    assert page.is_hidden("#gup-form") and fits()
    assert not page.input_value("#w-prompt")
    assert values() == ["+58.5", "+66.7", "+8.2"]
    assert page.locator("[data-gtp-observed]").count() == 26
    assert page.locator('#gtp-plot [data-gtp-line="current"]').count() == 2
    assert page.locator('#gtp-traces [data-guide="rate"]').count() == 2
    saved = save()
    assert len(saved) == 180 + 2 + 121
    assert [int(r["minute"]) for r in saved[:180]] == list(range(-180, 0))
    assert [(r["minute"], r["reference_change_mg_dL"]) for r in saved
            if r["kind"] == "reference"] == [("30", "60"), ("60", "52")]
    for row in saved[182:]:
        assert None not in row and row["kind"] == "target" and row["update"] == "both"
        minute = int(row["minute"])
        assert bool(row["comparison_source"]) == (minute % 10 == 0)
        for when in ["prior", "current"]:
            for side in ["a", "b"]:
                total = sum(float(row[f"{when}_{side}_{key}_g"])
                            for key in ("appeared", "in_transit", "unassigned"))
                assert total == pytest.approx(min(minute, 5) * 15, abs=1e-8)
            delta = float(row[f"{when}_b_glucose_change_mg_dL"]) - float(row[f"{when}_a_glucose_change_mg_dL"])
            assert float(row[f"{when}_b_minus_a_glucose_change_mg_dL"]) == pytest.approx(delta, abs=1e-8)

    cmd("swap")
    assert values() == ["+66.7", "+58.5", "−8.2"]
    cmd("copyB")
    assert values() == ["+58.5", "+58.5", "0.0"]
    cmd("difference")
    assert page.locator("[data-gtp-observed]").count() == 13
    cmd("extreme")
    assert page.input_value("#gtp-clock") == "0"
    cmd("defaults")
    page.fill("#gtp-clock", "60")
    page.select_option("#gtp-policy", "response")
    page.wait_for_function("document.querySelector('#gtp-now-A').innerText==='+56.8'")
    assert values() == ["+56.8", "+64.4", "+7.7"]
    cmd("rate")
    assert values() == ["0.520", "0.549", "+0.028"]
    cmd("appeared")
    assert not page.locator("[data-gtp-observed]").count()
    assert page.inner_text("#gtp-old-A") == values()[0] == "21.89"
    page.fill("#gtp-A-meal", "27")
    cmd("glucose")
    assert not page.locator("[data-gtp-observed]").count()
    page.select_option("#gtp-mix", "1")
    cmd("vessels")
    assert page.inner_text("#gtp-old-A") == values()[0]
    page.set_viewport_size({"width": 1320, "height": 840})
    page.locator(".gtp-findings summary").click()
    assert "22.43" in page.inner_text(".gtp-findings")
    page.locator(".gtp-how summary").click()
    page.locator("#gtp-matrix").press("Home")
    assert page.inner_text("#gtp-weight").startswith("1 × 1")
    page.locator("#gtp-matrix").press("ArrowRight")
    assert "1 × 2 · 0.000%" in page.inner_text("#gtp-weight") and fits()
    cmd("edit")
    assert page.is_visible("#gup-form") and page.input_value("#t75-minute") == "120"
    page.fill("#t75-minute", "35")
    enter()
    assert page.input_value("#gtp-clock") == "60"
    assert page.input_value("#gtp-A-meal") == "27" and page.input_value("#gtp-policy") == "response"
    page.select_option("#gtp-mix", "0")
    early = save()
    assert len(early) == 180 + 1 + 121
    assert all(not row["comparison_source"] for row in early)
    cmd("edit")
    page.locator('[data-gup-delta]').first.fill("-7")
    enter()
    assert save() == early
    cmd("edit")
    page.locator("[data-gup-at]").last.fill("60")
    assert page.is_disabled('[data-t75="transfer"]')
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == before
    prompt("glucose action comparison baseline 95, 30 min 155, 60 min 147")
    page.wait_for_selector("#gtp-view:visible")
    assert values() == ["+58.5", "+66.7", "+8.2"]
    cmd("play")
    page.wait_for_function("document.querySelector('#gtp-clock').valueAsNumber>60")
    page.keyboard.press("Escape")
    assert page.is_hidden("#gtp-view") and page.evaluate(diag) == before


def test_urine_collection_reveals_bounds_and_preserves_body(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def cmd(k):
        page.click(f'[data-ucx="{k}"]')

    def values(k):
        return page.eval_on_selector_all(
            f'#ucx-summary [data-ucx-qty="{k}"]', "a=>a.map(e=>Number(e.textContent))"
        )

    def submit(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")

    def csv_rows(mode):
        with page.expect_download() as saved:
            page.click('[data-w="collection-export"]')
        assert saved.value.suggested_filename == f"urine-collection-{mode}.csv"
        with saved.value.path().open(encoding="utf-8") as f:
            return list(csv.DictReader(f))

    diag = "__HWM_STUDIO_API__.world.diagnostics().minute"
    before = page.evaluate(diag)
    submit("같은 혈당, 다른 요당")
    page.wait_for_selector("#ucx-study:visible")
    assert page.is_hidden("#pf-model") and page.is_hidden('[data-w="pathway-time"]')
    assert values("mg") == [4.07, 22.44]
    assert values("mgDl") == [4.24, 23.37]
    assert page.inner_text("#ucx-interval") == "2.26 – 34.91"
    cmd("observe")
    assert values("mg") == [22.44, 22.44]
    assert page.inner_text("#ucx-interval") == "21.72 – 34.84"
    page.fill("#ucx-speed", "1.5")
    assert "불일치" in page.inner_text("#ucx-interval")
    assert not page.locator("[data-ucx-band]").count()
    cmd("ends")
    assert page.locator("[data-ucx-band]").count() == 2
    assert "벗어" in page.inner_text("#ucx-reason")
    page.fill("#ucx-speed", "2")
    cmd("all")
    assert page.inner_text("#ucx-interval") == "22.44"
    cmd("ends")
    page.fill("#ucx-minute", "30")
    page.fill("#ucx-value", "130")
    assert page.locator("[data-ucx-handle]").count() == 4
    assert values("mg")[1] < 22.44
    cmd("delete")
    assert values("mg") == [4.07, 22.44]
    page.fill("#ucx-flow", "1.6")
    assert values("mg") == [4.07, 22.44]
    assert values("mgDl") == [2.12, 11.69]
    page.check("#ucx-split")
    page.fill("#ucx-percent", "40")
    page.locator("#ucx-shots summary").click()
    assert page.locator("#ucx-specimens .ucx-shot").count() == 2
    rows = csv_rows("manual")
    assert len(rows) == 121 and all(None not in r for r in rows)
    assert rows[60]["void_percent"] == "40"
    assert sum(float(r["void_ml"]) for r in rows) == pytest.approx(192)
    for k in ["lower", "sparse", "path", "upper"]:
        pooled = float(rows[-1][k + "_pooled_mg"])
        assert sum(float(r[k + "_void_mg"]) for r in rows) == pytest.approx(pooled)
        assert float(rows[-1][k + "_pooled_mg_dL"]) == pytest.approx(pooled / 1.92)
    page.select_option("#ucx-duration", "210")
    assert page.input_value("#ucx-split-time") == "105"
    cmd("back")
    assert page.input_value("#pf-minute") == str(before)
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == before
    submit("초코파이 한 상자 먹고 1시간 뒤에 쉬를 할 때 내부 시뮬")
    page.wait_for_selector("#pf-model canvas:visible")
    reading = page.inner_text("#pf-concentration")
    page.click('[data-pf="tab1"]')
    page.click('[data-pf="test-collection"]')
    cmd("copy")
    assert page.is_hidden("#ucx-editor") and page.is_visible("#ucx-import")
    rows = csv_rows("body")
    assert len(rows) == 81
    assert float(rows[-1]["pooled_ml"]) == pytest.approx(164)
    assert float(rows[-1]["body_total_at_end_mg"]) / 1.64 == pytest.approx(
        float(reading), abs=0.01
    )
    page.set_viewport_size({"width": 390, "height": 844})
    cmd("manual")
    page.locator("#ucx-advanced summary").click()
    page.fill("#ucx-initial", "100")
    page.uncheck("#ucx-auto")
    page.fill("#ucx-concentration", "10")
    assert values("mg") == [14.07, 32.44]
    assert page.evaluate("""()=>[...document.querySelectorAll('#ucx-study,.ucx-layout,.ucx-settings,.ucx-main,#ucx-study button')]
        .every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+1)""")
    cmd("back")
    page.click('[data-pf="tab0"]')
    assert page.inner_text("#pf-concentration") == reading
    page.keyboard.press("Escape")
    assert page.evaluate(diag) == 80


def test_pathway_lab_updates_only_on_apply_and_separates_study_clocks(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def click(key):
        page.locator(f'[data-pf="{key}"]:visible').first.click()

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#pf-model canvas:visible")

    def fits():
        return page.evaluate(
            """()=>[...document.querySelectorAll('.w-dialog-body,#w-pathway,#pf-results,.pf-field,.pf-point,#w-pathway button:not([hidden])')].every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+1)"""
        )

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    prompt("초코파이 한 상자 먹고 1시간 뒤에 쉬를 할 때 내부 시뮬")
    assert page.input_value("#pf-minute") == "80"
    assert page.inner_text("#pf-volume") == "164.0"
    specimen = page.inner_text("#pf-concentration")
    assert float(specimen) > 0 and fits()
    click("when1")
    assert page.inner_text("#pf-volume") == "0.0"
    assert page.inner_text("#pf-concentration") == specimen
    click("mode3")
    assert not page.is_visible('[data-pf-point="stomach"]')
    click("tab1")
    assert page.is_disabled("#pf-concentration")
    assert float(page.input_value("#pf-concentration")) > 0
    page.fill("#pf-delay", "0.5")
    assert page.is_disabled('[data-w="pathway-time"]')
    page.fill("#pf-delay", "10")
    page.uncheck("#pf-auto")
    page.fill("#pf-initial", "250")
    page.fill("#pf-concentration", "50")
    assert float(page.inner_text("#pf-preview-urine")) > 30
    page.fill("#pf-threshold", "150")
    assert fits()
    click("tab2")
    assert "150끼" in page.inner_text("#pf-sheet")
    assert "학습 범위" in page.inner_text("#pf-support")
    before = page.inner_text('[data-pf-point="bladder"]')
    page.check("#pf-use-observation")
    page.fill("#pf-sensor", "45")
    assert "+45" in page.inner_text("#pf-sensor-value")
    assert before == page.inner_text('[data-pf-point="bladder"]')
    page.check("#pf-learn-body")
    assert page.is_disabled('[data-w="pathway-time"]')
    assert before != page.inner_text('[data-pf-point="bladder"]')
    click("tab3")
    page.select_option("#pf-arm", "BE")
    assert "100" in page.inner_text("#pf-sheet")
    assert before == page.inner_text('[data-pf-point="bladder"]')
    click("tab0")
    page.fill("#pf-minute", "103")
    page.fill("#pf-fraction", "35")
    click("void")
    assert page.inner_text("#pf-volume") == "18.4"
    click("when1")
    assert page.inner_text("#pf-volume") == "12.0"
    page.set_viewport_size({"width": 320, "height": 568})
    click("tab1")
    assert fits()
    click("compare")
    assert page.evaluate(diag + ".minute") == 103
    assert page.evaluate(diag + ".paired")
    assert page.locator(".w-void-sample").count() == 2
    page.set_viewport_size({"width": 1360, "height": 800})
    page.locator('[data-w="undo"]:visible').first.click()
    assert page.evaluate(diag + ".minute") == 80
    assert not page.evaluate(diag + ".paired")
    assert page.locator(".w-void-sample").count() == 1
    prompt("식후 혈당 학습 모델")
    assert page.is_visible("#pf-meal")
    page.keyboard.press("Escape")
    assert page.locator(".w-void-sample").count() == 1
    assert page.evaluate('document.activeElement.id') == "w-prompt"
    page.focus("#w-surface")
    page.keyboard.press("f")
    page.wait_for_selector("#pf-model canvas:visible")
    assert page.inner_text("#pf-concentration") == specimen
    click("mode1")
    page.click('[data-pf-point="intestine"]')
    assert "소장" in page.inner_text("#pf-sheet")
    click("flux")
    assert "추적자" in page.inner_text("#pf-sheet")
    page.keyboard.press("Escape")
    assert not page.locator("#pf-model").count()


def test_intervene_without_rewriting_history_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    apply = '[data-w="future-apply"]'
    prompt = "지금부터 걷기를 멈추고 물을 250mL 마셔"
    page.fill("#w-prompt", prompt)
    page.press("#w-prompt", "Enter")
    page.wait_for_selector(apply + ":enabled")
    assert page.input_value("#wf-minute") == "45"
    assert page.get_attribute('[data-lane="exercise"]', "aria-pressed") == "true"
    assert "250 mL" in page.inner_text("#wf-events")
    assert "27" in page.inner_text("#wf-status")
    assert not page.evaluate(diag + ".paired")
    page.keyboard.press("Escape")
    assert page.input_value("#w-prompt") == prompt
    assert page.evaluate(diag + ".minute") == 45
    assert page.locator(".w-event").count() == 2

    page.click('[data-w="fork"]')
    page.fill("#wf-input", "걷기 20분")
    page.click("#wf-check")
    assert page.is_visible("#wf-issue") and page.is_disabled(apply)
    page.click('[data-mode="stop"]')
    page.click('[data-lane="exercise"]')
    page.click("#wf-check")
    assert page.is_disabled(apply)
    page.click('[data-lane="exercise"]')
    page.fill("#wf-input", "물 250mL")
    page.check("#wf-outside")
    page.fill("#wf-temp", "34.5")
    page.fill("#wf-air", "0.7")
    page.fill("#wf-rh", "77")
    page.fill("#wf-span", "30")
    page.click("#wf-check")
    page.wait_for_selector(apply + ":enabled")
    assert "77% RH" in page.inner_text("#wf-events")
    page.fill("#wf-rh", "75")
    assert page.is_disabled(apply)
    page.click("#wf-check")
    page.wait_for_selector(apply + ":enabled")
    page.select_option("#wf-key", "hr")
    page.click('[data-jump="5"]')
    assert page.input_value("#wf-tick") == "50"
    assert page.locator("#wf-cards b").nth(0).inner_text() != page.locator("#wf-cards b").nth(1).inner_text()
    assert page.locator("#wf-plot svg circle").count() == 2
    assert page.locator("#wf-table button").count() == 4
    assert page.evaluate(
        """()=>[...document.querySelectorAll('.wf-layout,.wf-edit,.wf-output,.wf-cards>div,.w-dialog-body,.wf-dialog .w-dialog-end')].every(e=>e.scrollWidth<=e.clientWidth+1)"""
    )
    page.click(apply)
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".minute") == 50
    assert page.evaluate(diag + ".metric") == "hr"
    assert page.locator(".w-event").count() == 4
    page.click('[data-w="tab-entry"]:visible')
    page.click('[data-w="undo"]')
    assert page.evaluate(diag + ".minute") == 45
    assert not page.evaluate(diag + ".paired")
    assert page.locator(".w-event").count() == 2

    page.locator("#w-surface").focus()
    page.keyboard.press("y")
    page.fill("#wf-minute", "35")
    page.click('[data-mode="replace"]')
    page.fill("#wf-input", "한 시간 뒤에 방광 80% 비우기")
    page.click("#wf-check")
    page.wait_for_selector(apply + ":enabled")
    assert "09:35" in page.inner_text("#wf-events")
    page.click('[data-jump="60"]')
    page.click(apply)
    assert page.evaluate(diag + ".minute") == 95
    page.locator("#w-surface").focus()
    page.keyboard.press("f")
    assert page.input_value("#pf-minute") == "95"
    assert float(page.inner_text("#pf-volume")) > 0


def test_reach_gesture_and_causal_wrist_experiment_use_independent_clocks(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1360, "height": 820})
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def world(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def arm(k):
        page.locator(f'[data-arm="{k}"]:visible').first.click()

    def download(k):
        with page.expect_download() as d:
            world(k)
        return d.value.path().read_bytes()

    page.fill("#w-prompt", "커피 한 잔 마시는 모습")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-reach-tools:visible")
    assert page.evaluate(diag + ".reach.current.shape") == "cup"
    assert page.evaluate(diag + ".minute") == 0
    page.fill("#w-reach-position", "420")
    gesture = page.evaluate(diag + ".reach")
    assert gesture["current"]["stage"] == "sip"
    assert not gesture["playing"] and gesture["current"]["elbow"] > 105
    clock = page.inner_text("#w-now")
    world("reach-camera")
    assert not page.evaluate(diag + ".reach.upper")
    world("reach-speed")
    assert page.evaluate(diag + ".reach.rate") < 1
    world("pair")
    assert page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".reach.reference") is None
    assert page.inner_text("#w-now") == clock
    world("reach-study")
    page.wait_for_selector("#ar-model canvas:visible")
    assert page.input_value("#ar-object") == "cup"
    page.select_option("#ar-object", "glass")
    page.fill("#ar-index", "15")
    assert "다음 값 가림" in page.inner_text("#ar-graph")
    arm("answer")
    assert "도달" in page.inner_text("#ar-graph")
    arm("axis-2")
    assert "앞뒤" in page.inner_text("#ar-graph")
    assert page.get_attribute('[data-arm="axis-2"]', "aria-pressed") == "true"
    arm("hold")
    assert page.get_attribute("#ar-index", "max") == "65"
    arm("tab-1")
    assert "13.90" in page.inner_text("#ar-validation")
    arm("h-0")
    arm("tab-2")
    template = download("arm-example")
    assert len(template.splitlines()) == 61 + 1

    def select(data):
        page.set_input_files(
            "#ar-file", {"name": "x.csv", "mimeType": "text/csv", "buffer": data}
        )

    select(template.replace(b"t_s", b"invalid"))
    page.wait_for_function(
        "document.querySelector('#ar-file-message').textContent.includes('첫 줄')"
    )
    assert page.get_attribute("#ar-index", "max") == "65"
    select(template)
    page.wait_for_selector('[data-arm="clear"]:visible')
    assert page.get_attribute("#ar-index", "max") == "60"
    assert page.locator("#ar-pace").is_disabled()
    assert page.locator('[data-arm="hold"]').is_disabled()
    rows = list(csv.DictReader(io.StringIO(download("arm-export").decode())))
    assert len(rows) == 294
    assert all(
        round(float(r["target_s"]) - float(r["origin_s"]), 2) == 0.2 for r in rows
    )
    assert all((r["eligible"] == "1") == (float(r["origin_s"]) >= 0.5) for r in rows)
    assert {r["method"] for r in rows} == {
        "action",
        "pooled",
        "clock",
        "hold",
        "velocity",
    }
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate("""() => [...document.querySelectorAll('#ar-lab, .ar-left, .ar-forms, .ar-scroll, #ar-records')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    page.keyboard.press("Escape")
    assert not page.locator("#ar-lab").count()
    assert page.inner_text("#w-now") == clock
    assert page.evaluate(diag + ".reach.current.shape") == "cup"
    page.keyboard.press("j")
    page.wait_for_selector("#ar-model canvas:visible")
    assert page.locator("#ar-pace").is_enabled()
    assert page.input_value("#ar-object") == "cup"
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    assert page.evaluate(diag + ".reach") is None
    page.keyboard.press("u")
    page.wait_for_selector("#w-reach-tools:visible")
    assert page.evaluate(diag + ".reach.current.kind") == "coffee"


def test_sensor_forecast_keeps_future_measurements_out_of_the_chart_and_export(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def sense(k):
        page.locator(f'[data-sense="{k}"]:visible').first.click()

    def download(k):
        with page.expect_download() as d:
            page.locator(f'[data-w="{k}"]:visible').first.click()
        return d.value.path().read_bytes()

    def export_rows():
        return list(csv.DictReader(io.StringIO(download("os-export").decode())))

    def read(data, confirmation):
        page.set_input_files(
            "#os-file", {"name": "record.csv", "mimeType": "text/csv", "buffer": data}
        )
        page.wait_for_function(
            "s=>document.querySelector('#os-message').textContent.includes(s)",
            arg=confirmation,
        )

    clock = page.inner_text("#w-now")
    page.keyboard.press("o")
    page.wait_for_selector("#os-lab:visible")
    assert "전신 모의값" in page.inner_text("#os-source")
    sense("method-action")
    assert "90%" in page.inner_text("#os-band")
    sense("study")
    assert "+0.78" in page.inner_text("#os-study")
    sense("data")
    page.locator("#os-schema summary").click()
    demo = download("os-example")
    read(demo.replace(b"minute", b"x"), "첫 행")
    assert "전신 모의값" in page.inner_text("#os-source")
    read(demo, "이 창에서만")
    assert "가상 기록" in page.inner_text("#os-source")
    page.fill("#os-cut", "19")
    assert page.inner_text("#os-count") == "3"
    assert not page.input_value("#os-value")
    assert "123" not in page.inner_html("#os-readlist")
    assert not page.inner_text("#os-band")
    sense("include-5")
    assert page.input_value("#os-cut") == "30"
    assert page.inner_text("#os-count") == "6"
    graph = page.inner_html("#os-graph")
    forecasts = export_rows()
    assert len(forecasts) == 6
    assert all(not r["observed_min"] for r in forecasts)
    assert all(not r["observed_change_mg_dl"] for r in forecasts)
    # Outlying targets must not affect the scale, predictions or hidden export.
    sense("prior")
    read(demo.replace(b"60,132", b"57.5,539"), "이 창에서만")
    page.wait_for_function("document.querySelector('#os-cut').value==='30'")
    assert graph == page.inner_html("#os-graph")
    updated = export_rows()
    assert all(r["source"] == "file" for r in updated)
    assert updated == [{**r, "source": "file"} for r in forecasts]
    sense("reveal")
    assert "57.5분" in page.inner_text("#os-methods")
    assert "오차" in page.inner_text("#os-methods")
    scored = export_rows()
    assert {r["observed_min"] for r in scored} == {"57.5", "120"}
    assert all(r["absolute_error_mg_dl"] for r in scored)
    page.fill("#os-amount", "500")
    page.press("#os-amount", "Tab")
    assert page.input_value("#os-amount") == "60"
    page.fill("#os-amount", "84")
    page.press("#os-amount", "Tab")
    assert page.locator('[data-sense="reveal"]').is_disabled()
    assert "오차" not in page.inner_text("#os-methods")
    altered = export_rows()
    for x, y in zip(updated, altered, strict=True):
        same = x["predicted_change_mg_dl"] == y["predicted_change_mg_dl"]
        assert same == (x["method"] == "timing")
    sense("undo")
    sense("clear")
    page.fill("#os-minute", "20")
    page.fill("#os-value", "110")
    page.press("#os-value", "Enter")
    assert page.inner_text("#os-count") == "1"
    sense("delete-0")
    assert page.inner_text("#os-count") == "0"
    page.set_viewport_size({"width": 320, "height": 568})
    sense("chart")
    assert page.evaluate("""() => [...document.querySelectorAll('#os-lab, .os-left, #os-graph, .os-scroll, #os-methods')]
        .every(e => e.scrollWidth <= e.clientWidth + 1)""")
    page.keyboard.press("Escape")
    assert not page.locator("#os-lab").count()
    assert page.inner_text("#w-now") == clock
    page.set_viewport_size({"width": 1360, "height": 820})
    page.fill("#w-prompt", "탄수화물 70g 먹고 식전 95, 15분 115, 30분 138 혈당 예측")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#os-lab:visible")
    assert page.inner_text("#os-count") == "2"
    assert page.input_value("#os-amount") == "70"
    assert page.input_value("#os-baseline") == "95"
    assert "문장 입력" in page.inner_text("#os-source")
    assert page.locator('[data-sense="reveal"]').is_disabled()
    page.keyboard.press("Escape")
    page.locator('[data-w="sensor-lab"]:visible').first.click()
    assert "전신 모의값" in page.inner_text("#os-source")
    page.keyboard.press("Escape")


def test_directed_wind_preview_compares_exposures_and_restores_history(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def air():
        return page.evaluate("window.__HWM_STUDIO_API__.world.diagnostics().airflow")

    def hit(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    clock = page.inner_text("#w-now")
    initial = page.inner_text("#w-safety")
    page.keyboard.press("v")
    page.wait_for_selector("#we-apply:visible")
    assert air() is None
    assert not page.locator("#we-apply").is_disabled()
    page.fill("#we-duration", "0")
    assert page.locator("#we-apply").is_disabled()
    page.fill("#we-duration", "12")
    page.check("#we-temp")
    page.check("#we-rh")
    page.fill("#we-humidity", "82")
    page.fill("#we-temperature", "30")
    page.click('[data-we-dir="-1"]')
    page.fill("#we-speed", "4")
    page.select_option("#we-key", "oxygen")
    preview = page.inner_text("#we-readout")
    assert "−" in preview
    assert page.inner_text("#w-now") == clock
    assert air() is None
    page.click("#we-apply")
    page.wait_for_selector("#we-next:visible")
    assert air()["fields"] == [0, -4]
    assert air()["paused"]
    assert air()["lines"][0] == 0 and air()["lines"][1] > 10
    assert preview == page.inner_text("#we-readout")
    assert "30 °C" in page.inner_text("#we-current") and "82%" in page.inner_text(
        "#we-current"
    )
    assert page.locator("canvas.w-airflow:visible").count() == 2
    assert page.evaluate("""() => [...document.querySelectorAll('canvas.w-airflow')].every(c => {
        const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        for(let i=3;i<rgba.length;i+=4) if(rgba[i])return true;
        return false;
    })""")
    changed = page.inner_text("#w-now")
    assert changed != clock
    page.click("#w-air-play")
    page.wait_for_function(
        "window.__HWM_STUDIO_API__.world.diagnostics().airflow.time > 0"
    )
    page.click("#w-air-play")
    assert air()["paused"]
    assert page.inner_text("#w-now") == changed
    page.click("#we-next")
    page.click('[data-we-dir="1"]')
    page.fill("#we-duration", "4")
    page.fill("#we-speed", "6")
    page.click("#we-apply")
    assert air()["fields"] == [-4, 6]
    page.click("#we-undo")
    assert air()["fields"] == [0, -4]
    page.click("#we-undo")
    assert air() is None and page.locator("#w-air-play").is_hidden()
    assert page.inner_text("#w-now") == clock
    assert page.inner_text("#w-safety") == initial
    page.click("#we-source summary")
    page.click("#we-papers")
    page.wait_for_selector("#w-source-query")
    assert "Luciano" in page.inner_text("#w-sources")
    assert "Yamashita" in page.inner_text("#w-sources")
    page.keyboard.press("Escape")
    hit("tab-entry")
    page.fill("#w-prompt", "맞바람 6m/s에서 시속 5.4km로 20분 걷기")
    hit("apply")
    page.wait_for_selector("#w-air-play")
    assert air()["fields"] == [6]
    page.keyboard.press("w")
    page.wait_for_selector("#w-stride-position:visible")
    assert air()["fields"] == [6]
    hit("stride-stop")
    hit("tab-entry")
    page.fill("#w-prompt", "풍동")
    hit("apply")
    page.wait_for_selector("#we-apply:visible")
    assert air()["fields"] == [6]
    page.uncheck("#we-flow")
    page.uncheck("#we-rh")
    page.check("#we-temp")
    page.fill("#we-temperature", "33")
    page.click("#we-apply")
    assert air()["fields"] == [6, 6]
    assert "33 °C" in page.inner_text("#we-current")
    assert page.evaluate("""() => [".w-left","#w-environment",".w-mobile-tabs"].every(
        s=>document.querySelector(s).clientWidth===document.querySelector(s).scrollWidth
    )""")


@pytest.mark.parametrize("motion", ["reduce", "no-preference"])
def test_pages_running_forecast_and_intervention(staged_page, motion):
    page, base, hold, _ = staged_page
    page.emulate_media(reduced_motion=motion)
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    import csv

    def diag():
        return page.evaluate("window.__HWM_STUDIO_API__.world.diagnostics()")

    def hit(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def q(key, i=None):
        index = f'[data-i="{i}"]' if i is not None else ""
        return page.locator(f'[data-rn="{key}"]{index}')

    def download(k):
        with page.expect_download() as d:
            hit(k)
        return d.value.path().read_bytes()

    def upload(raw):
        page.set_input_files(
            "#rn-file", {"name": "prefix.csv", "mimeType": "text/csv", "buffer": raw}
        )

    page.set_viewport_size({"width": 1440, "height": 900})
    minute = diag()["minute"]
    page.keyboard.press("q")
    page.wait_for_selector("#rn-model canvas:visible")
    page.wait_for_selector("#rn-apply:enabled")
    assert page.input_value("#rn-speed") == "12.6"
    assert page.inner_text("#rn-stat0") == "172.1"
    assert q("joint", 1).get_attribute("aria-pressed") == "true"
    assert q("layer", 0).evaluate(
        "e=>getComputedStyle(e).backgroundColor != 'rgba(0, 0, 0, 0)'"
    )
    assert page.locator("#rn-contact").get_attribute("data-side") == "R"
    page.fill("#rn-phase", "43")
    page.wait_for_function(
        "document.querySelector('#rn-load').innerText.startsWith('0.00')"
    )
    page.fill("#rn-phase", "64")
    page.wait_for_selector('#rn-contact[data-side="L"]')
    q("flip").click()
    assert q("flip").get_attribute("data-side") == "L"
    q("flip").click()
    q("tab", 1).click()
    assert not page.locator("#rn-diff").is_visible()
    q("fit").click()
    assert not page.locator("#rn-diff").is_visible()
    template = download("run-template")
    assert template.startswith(b"phase_pct,hip_deg,knee_deg,ankle_deg\r\n")
    assert len(template.splitlines()) == 7
    page.fill("#rn-in-1-2", "48")
    q("fit").click()
    assert "4.6°" in page.inner_text("#rn-diff")
    updated = download("run-template")
    assert updated != template
    upload(updated + b"80,24,19,-4\r\n")
    page.wait_for_function(
        "document.querySelector('#rn-status').innerText.includes('16 KiB')"
    )
    assert page.input_value("#rn-in-1-2") == "48"
    q("clear").click()
    assert page.locator("#rn-diff").is_hidden()
    upload(updated)
    page.wait_for_selector("#rn-diff:visible")
    rows = list(csv.DictReader(download("run-export").decode().splitlines()))
    assert len(rows) == 100
    assert float(rows[10]["observed_knee_deg"]) == 48
    assert all(not r["observed_knee_deg"] for r in rows[26:])
    assert (
        abs(
            float(rows[64]["estimate_knee_deg"])
            - float(rows[64]["speed_knee_deg"])
            - 4.6
        )
        < 0.06
    )
    assert rows[43]["contact_side"] == "flight"
    assert float(rows[43]["vertical_bw"]) == 0
    assert float(rows[64]["vertical_bw"]) > 2.3
    assert diag()["minute"] == minute
    q("tab", 0).click()
    page.fill("#rn-speed", "13.3")
    page.fill("#rn-duration", "0")
    assert page.locator("#rn-apply").is_disabled()
    page.fill("#rn-duration", "8")
    page.wait_for_selector("#rn-apply:enabled")
    assert diag()["minute"] == minute and not diag()["paired"]
    reduced = page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    hit("run-apply")
    page.wait_for_selector("#rn-model", state="detached")
    assert diag()["minute"] == minute + 8 and diag()["paired"]
    if reduced:
        assert diag()["stride"] is None
        page.keyboard.press("w")
    page.wait_for_function(
        "window.__HWM_STUDIO_API__.world.diagnostics().stride?.current?.running"
    )
    stride = diag()["stride"]
    assert stride["current"]["speed"] == 13.3
    assert stride["reference"]["speed"] == 5.5
    page.fill("#w-stride-position", "67")
    hit("stride-study")
    page.wait_for_selector("#rn-model canvas:visible")
    assert page.input_value("#rn-speed") == "13.3"
    assert page.input_value("#rn-phase") == "67"
    assert page.locator("#rn-diff").is_hidden()
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    hit("undo")
    assert diag()["minute"] == minute
    hit("tab-entry")
    page.fill(
        "#w-prompt",
        "10분 걷고 맞바람 6m/s에서 시속 12.6km로 15분 달리기 왼쪽 발목 각도",
    )
    hit("apply")
    page.wait_for_selector("#rn-model canvas:visible")
    assert diag()["minute"] == 11
    assert q("joint", 2).get_attribute("aria-pressed") == "true"
    assert q("flip").get_attribute("data-side") == "L"
    assert "6 m/s" in page.inner_text("#rn-source")
    page.set_viewport_size({"width": 320, "height": 640})
    for i in (0, 1, 2):
        q("tab", i).click()
        assert page.evaluate("""() => [...document.querySelectorAll(
           '.w-dialog-body,#rn-lab,.rn-left,.rn-right,.rn-scroll,.rn-head,.rn-dock,.rn-bottom'
        )].every(e=>e.scrollWidth<=e.clientWidth+1)""")
    page.keyboard.press("Escape")
    assert not diag()["shaderErrors"]


def test_paired_forecast_masks_local_observations_and_action_timing(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    import csv
    import json

    from tools.evidence import rollout_assets

    def hit(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def download(k):
        with page.expect_download() as click:
            hit(k)
        return click.value.path().read_bytes()

    def upload(data):
        page.set_input_files(
            "#pp-upload", {"name": "test.csv", "mimeType": "text/csv", "buffer": data}
        )

    def forecast():
        return list(csv.DictReader(download("roll-export").decode().splitlines()))

    page.set_viewport_size({"width": 1440, "height": 900})
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    assert page.inner_text("#pp-origin") == "08:45"
    assert page.inner_text("#pp-clock") == "09:45"
    assert "75분" in page.inner_text("#pp-note")
    assert page.is_disabled('[data-w="roll-apply"]')
    initial = forecast()
    assert len(initial) == 24
    assert initial[0]["history_source"] == "simulated"
    assert initial[-1]["b_mode"] == "H"
    assert initial[0]["a_pulse_bpm"] != initial[0]["b_pulse_bpm"]
    page.locator('[data-pp-at="30"]').click()
    assert page.input_value("#pp-minute") == "30"
    page.fill("#pp-minute", "95")
    assert page.inner_text("#pp-clock") == "10:20"
    page.locator("#pp-plot-0").click(position={"x": 5, "y": 10})
    assert page.input_value("#pp-minute") == "5"
    for mode in ["A", "T", "M", "H"]:
        page.select_option("#pp-policy", mode)
        out = forecast()
        assert out[0]["b_mode"] == mode
        for i, item in enumerate(out):
            assert item["a_glucose_mg_dl"] == initial[i]["a_glucose_mg_dl"]
            assert item["a_pulse_bpm"] == initial[i]["a_pulse_bpm"]
    page.click('[data-pp-view="study"]')
    assert "58.5%" in page.inner_text("#pp-evidence")
    assert "26.9%" in page.inner_text("#pp-evidence")
    page.click('[data-pp-study="120"]')
    assert "84.5%" in page.inner_text("#pp-evidence")
    page.click("#pp-history")
    template = download("roll-template")
    assert len(template.splitlines()) == 25
    assert template.startswith(b"offset_min,glucose_mg_dl,pulse_bpm\r\n-120,,")
    records = template.replace(b",,", b",110.5,83").replace(
        b"-100,110.5,83", b"-100,,83"
    )
    upload(records)
    page.wait_for_selector("#pp-reset:enabled")
    assert "CSV" in page.inner_text("#pp-history")
    external = forecast()
    assert external[0]["history_source"] == "file"
    assert external[0]["a_pulse_bpm"] != initial[0]["a_pulse_bpm"]
    assert external[0]["a_glucose_mg_dl"] != initial[0]["a_glucose_mg_dl"]
    upload(records + b"0,256,88\r\n")
    page.wait_for_function(
        "document.querySelector('#pp-message').innerText.includes('이전 기록')"
    )
    assert forecast() == external
    page.click('[data-pp-view="study"]')
    assert json.loads(download("roll-weight")) == rollout_assets.model()
    page.click('[data-pp-view="file"]')
    page.click("#pp-reset")
    assert forecast() == initial
    upload(records)
    page.wait_for_selector("#pp-reset:enabled")
    page.keyboard.press("Escape")
    page.keyboard.press("p")
    page.wait_for_selector("#pp-history")
    assert "모의" in page.inner_text("#pp-history")
    assert forecast() == initial
    page.click("#pp-empty")
    page.wait_for_selector('[data-w="roll-apply"]:enabled')
    empty = forecast()
    assert empty[0]["b_mode"] == "changed"
    assert empty[0]["b_pulse_bpm"] != initial[0]["b_pulse_bpm"]
    page.fill("#pp-input", "탄수화물 45g 먹고 30분 뒤 20분 걷기")
    assert page.is_disabled('[data-w="roll-apply"]')
    assert page.is_disabled('[data-w="roll-export"]')
    page.press("#pp-input", "Enter")
    page.wait_for_selector('[data-w="roll-apply"]:enabled')
    assert "09:15" in page.inner_text("#pp-changes")
    assert "45 g" in page.inner_text("#pp-changes")
    assert "GRU" in page.inner_text("#pp-body")
    meal = forecast()
    page.click("#pp-numbers summary")
    page.select_option("#pp-kind", "run")
    page.fill("#pp-delay", "77")
    page.fill("#pp-duration", "16")
    page.check("#pp-stack")
    page.click("#pp-numeric")
    page.wait_for_selector('[data-w="roll-apply"]:enabled')
    both = forecast()
    assert meal[:15] == both[:15]
    assert meal[15]["b_pulse_bpm"] != both[15]["b_pulse_bpm"]
    page.fill("#pp-minute", "90")
    hit("roll-apply")
    page.wait_for_function("__HWM_STUDIO_API__.world.diagnostics().minute===135")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().paired")
    hit("undo")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().minute===45")


def test_paired_forecast_from_intervention_and_timed_urine_sample(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def hit(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def width_ok():
        assert page.evaluate("""() => [...document.querySelectorAll(
          '#pp-lab,#pp-lab *,.w-dialog-body'
        )].every(e=>!e.clientWidth||e.scrollWidth<=e.clientWidth+2)""")

    assert page.locator(".w-jump [data-w=rollout-lab]").is_visible()
    page.fill("#w-prompt", "지금부터 걷기를 멈추고 달리기 15분 혈당과 심박 예측")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector('[data-w="roll-apply"]:enabled')
    assert page.locator("#pp-changes .pp-event").count() == 2
    assert "걷기 중단" in page.inner_text("#pp-changes")
    assert "달리기" in page.inner_text("#pp-changes")
    page.select_option("#pp-mode", "add")
    page.fill("#pp-input", "달리기 20분")
    page.click("#pp-preview")
    assert page.is_visible("#pp-issue")
    assert page.is_disabled('[data-w="roll-apply"]')
    page.keyboard.press("Escape")
    hit("fork")
    page.fill("#wf-input", "탄수화물 53g")
    page.click("#wf-check")
    page.wait_for_selector('[data-w="future-model"]:enabled')
    hit("future-model")
    page.wait_for_selector("#pp-plot-0 svg")
    assert "53 g" in page.inner_text("#pp-changes")
    page.keyboard.press("Escape")
    page.fill("#w-prompt", "초코파이 한 상자 먹고 한 시간 뒤 소변 혈당과 심박 예측")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#pp-samples button:enabled")
    assert "300 → 150 g" in page.inner_text("#pp-warning")
    assert "84 → 60 g" in page.inner_text("#pp-warning")
    assert "10:05" in page.inner_text("#pp-changes")
    assert "+80분" in page.inner_text("#pp-samples")
    assert "% w/v" in page.inner_text("#pp-samples")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().minute===45")
    for width in [390, 320, 768, 1024, 1366]:
        page.set_viewport_size({"width": width, "height": 780})
        for sub in ["study", "file", "edit"]:
            page.locator(f'[data-pp-view="{sub}"]').click()
            width_ok()
    page.set_viewport_size({"width": 390, "height": 844})
    sample = page.inner_text("#pp-samples")
    page.click("#pp-samples button")
    page.wait_for_selector("#pf-specimen")
    assert page.input_value("#pf-minute") == "125"
    assert page.inner_text("#pf-concentration").split()[0] in sample
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().paired")
    page.keyboard.press("Escape")
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().minute===125")


def test_paired_forecast_activity_audit_keeps_group_results_separate(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1440, "height": 900})
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    page.fill("#pp-minute", "95")
    clock = page.inner_text("#pp-clock")
    values = page.inner_text("#pp-value-1")

    def view(k):
        page.locator(f'[data-pp-view="{k}"]').click()

    def choose(k, v):
        page.locator(f'[data-pa-{k}="{v}"]').click()

    def chart():
        return page.inner_text("#pa-display")

    view("gap")
    start = chart()
    assert all(v in start for v in ("91.2%", "24.9%", "−66.3%p"))
    assert page.is_hidden("#pp-forecast")
    assert page.is_hidden('[data-w="roll-apply"]')
    assert "7,350" in page.inner_text("#pp-gap")
    assert page.locator("[data-pa-method]").count() == 6
    choose("method", "oracle")
    assert "86.5%" in chart() and "121.4" in page.inner_text("#pp-gap")
    choose("steps", 400)
    choose("method", "scale")
    assert "−71.4%p" in chart()
    choose("minute", 30)
    assert "−58.8%p" in chart()
    assert page.is_disabled('[data-pa-steps="400"]')
    assert page.get_attribute('[data-pa-steps="300"]', "aria-pressed") == "true"
    page.select_option("#pa-site", "transfer")
    assert page.is_disabled('[data-pa-minute="30"]')
    assert page.locator("[data-pa-method]").count() == 2 and "23.8%" in chart()
    page.select_option("#pa-site", "italy")
    assert "표본 부족" in chart() and page.locator("[data-pa-method]").count() == 0
    assert "56.17" in page.inner_text("#pp-gap")
    choose("steps", 200)
    assert "32.2%" in chart()
    page.select_option("#pa-site", "spain")
    assert "37.0%" in chart()
    page.select_option("#pa-site", "early")
    assert "18.2%" in chart()
    page.set_viewport_size({"width": 320, "height": 690})
    page.select_option("#pa-site", "survey")
    assert chart() == start
    assert page.locator("#pp-audit").evaluate("e=> e.clientWidth >= e.scrollWidth-1")
    assert page.locator(".pa-scale span").last.evaluate("e=> e.clientHeight < 20")
    choose("mode", "cues")
    assert page.is_hidden("#pa-observed")
    assert page.is_hidden("#pa-details")
    assert page.is_visible("#pc-detail")
    assert "3.81%–7.82%" in page.inner_text("#pc-detail")
    summary = page.inner_text("#pc-summary")
    assert all(a in summary for a in ("−1.13", "33.5%", "82.1%"))
    assert page.inner_text("#pc-crossing") == "6.89%"
    assert page.locator("#pp-audit").evaluate("e=> e.clientWidth >= e.scrollWidth-1")
    page.locator("#pc-plot .pc-plane").scroll_into_view_if_needed()
    plane = page.locator("#pc-plot .pc-plane").bounding_box()

    def drag_to(q):
        page.mouse.move(plane["x"] + q * plane["width"], plane["y"] + 40)

    drag_to(0.2)
    page.mouse.down()
    drag_to(2 / 3)
    page.mouse.up()
    assert page.input_value("#pc-f") == "10"
    assert "+1.86" in page.inner_text("#pc-summary")
    assert "82.1%" in page.inner_text("#pc-summary")
    page.fill("#pc-f", "0")
    page.fill("#pc-s", "0")
    assert "—" in page.inner_text("#pc-summary")
    assert "0.00%" == page.inner_text("#pc-crossing")
    page.click("#pc-reset")
    assert page.inner_text("#pc-summary") == summary
    page.set_viewport_size({"width": 1440, "height": 900})
    page.select_option("#pc-site", "development")
    assert "+8.82" in page.inner_text("#pc-summary")
    assert page.inner_text("#pc-crossing") == "0.86%"
    page.locator("[data-pc-minute='120']").click()
    assert page.inner_text("#pc-crossing") == "1.15%"
    page.select_option("#pc-site", "early")
    assert page.inner_text("#pc-crossing") == "5.06%"
    page.click("#pc-reset")
    assert page.inner_text("#pc-summary") == summary
    choose("mode", "observed")
    assert chart() == start
    assert page.is_hidden("#pc-detail")
    view("edit")
    page.wait_for_selector("#pp-plot-1 svg")
    assert (
        page.inner_text("#pp-clock") == clock and page.input_value("#pp-minute") == "95"
    )
    page.set_viewport_size({"width": 1440, "height": 900})
    assert page.inner_text("#pp-value-1") == values
    view("gap")
    page.keyboard.press("Escape")
    page.wait_for_selector("#pp-lab", state="detached")


def test_paired_forecast_learns_only_from_arrived_observations(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1440, "height": 900})
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    original = page.inner_text("#pp-value-0")

    def view(key):
        page.locator(f'[data-pp-view="{key}"]').click()

    def sensor_file(data):
        page.set_input_files(
            "#pr-file",
            {"name": "day.csv", "mimeType": "text/csv", "buffer": data.encode()},
        )
        page.wait_for_selector('#pp-replay[aria-busy="false"]')

    view("train")
    page.wait_for_selector("#pr-plot svg")
    assert page.inner_text("#pr-position") == "45 / 45"
    assert "가상" in page.inner_text("#pr-kind")
    assert page.is_hidden("#pr-use") and page.is_hidden("#pp-forecast")
    assert page.is_hidden('[data-w="roll-apply"]')
    page.click("#pr-play")
    page.wait_for_function("document.querySelector('#pr-cursor').valueAsNumber < 40")
    view("edit")
    assert page.get_attribute("#pr-play", "aria-pressed") == "false"
    assert page.inner_text("#pp-value-0") == original
    view("train")
    with page.expect_download() as d:
        page.locator('[data-w="roll-learn-template"]').click()
    txt = d.value.path().read_text(encoding="utf-8")
    assert txt.startswith("end_min,available_min,glucose_mg_dl,pulse_bpm")
    assert len(txt.splitlines()) == 577
    full = txt.replace(",,", ",112,67")
    sensor_file(full)
    page.wait_for_selector("#pr-use:enabled")
    assert page.inner_text("#pr-position") == "93 / 93"
    assert "91회" in page.inner_text("#pr-n")
    value = page.inner_text("#pr-values")
    sensor_file(full.replace("mg_dl", "mmol_l"))
    page.wait_for_selector("#pr-message.pr-error")
    assert page.inner_text("#pr-values") == value
    assert "이전 기록" in page.inner_text("#pr-message")
    page.fill("#pr-cursor", "0")
    assert "0회" in page.inner_text("#pr-n")
    assert "0.00" in page.inner_text("#pr-values")
    assert page.is_disabled("#pr-use") and page.is_hidden("#pr-progress")
    page.fill("#pr-cursor", "1")
    assert "0회" in page.inner_text("#pr-count")
    page.click('[data-pr-min="30"]')
    assert "1회" in page.inner_text("#pr-count")
    assert page.is_visible("#pr-progress svg")
    page.click("#pr-last")
    assert "92회" in page.inner_text("#pr-n")
    page.click('[data-pr-min="120"]')
    assert "89회" in page.inner_text("#pr-n")
    page.click('[data-pr-signal="1"]')
    assert "bpm" in page.inner_text("#pr-forecast")
    page.set_viewport_size({"width": 320, "height": 690})
    assert page.locator("#pp-replay").evaluate(
        "e => e.clientWidth >= e.scrollWidth - 1"
    )
    assert page.locator("#pp-train").evaluate("e => e.clientWidth >= e.scrollWidth - 1")
    page.click("#pr-use")
    page.wait_for_selector("#pp-plot-1 svg")
    assert page.input_value("#pp-minute") == "120"
    assert "공통 보정" in page.inner_text("#pp-note")
    assert page.inner_text("#pp-note").count("89회") == 2
    assert page.inner_text("#pp-history") == "기록 학습"
    page.set_viewport_size({"width": 1440, "height": 900})
    with page.expect_download() as d:
        page.locator('[data-w="roll-export"]').click()
    forecast = d.value.path().read_text()
    assert forecast.count("local_linear") == 24 and "available_min" not in forecast
    view("file")
    assert page.is_hidden("#pp-past")
    view("train")
    page.click('[data-pr-min="30"]')
    sensor_file(full.replace("-30,-30,112,67", "-30,-30,112,\n-30,-5,,122"))
    page.fill("#pr-cursor", "91")
    assert "건너" in page.inner_text("#pr-info")
    assert page.is_hidden("#pr-plot") and page.locator("#pr-plot svg").count() == 0
    assert "122.0" not in page.inner_text("#pr-latest")
    page.click("#pr-last")
    assert "122.0" in page.inner_text("#pr-latest")
    assert "도착" in page.inner_text("#pr-latest")
    page.click("#pr-use")
    assert page.input_value("#pp-minute") == "30"
    view("file")
    page.click("#pp-reset")
    assert page.inner_text("#pp-history") == "모의 기록"
    assert "공통 보정" not in page.inner_text("#pp-note")
    page.fill("#pp-minute", "60")
    assert page.inner_text("#pp-value-0") == original
    view("train")
    page.wait_for_selector("#pr-plot svg")
    assert page.is_hidden("#pr-use")
    sensor_file(full)
    page.click("#pr-practice")
    page.wait_for_selector("#pr-plot svg")
    assert page.is_hidden("#pr-use")
    assert "가상" in page.inner_text("#pr-kind")
    sensor_file(full)
    page.click("#pr-play")
    page.keyboard.press("Escape")
    page.wait_for_selector("#pp-lab", state="detached")
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    view("train")
    page.wait_for_selector("#pr-plot svg")
    assert page.inner_text("#pr-position") == "45 / 45"
    assert page.is_hidden("#pr-use")
    page.keyboard.press("Escape")
    page.wait_for_selector("#pp-lab", state="detached")


def test_paired_forecast_keeps_proposal_revisions_in_order(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    page.set_viewport_size({"width": 1440, "height": 900})
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    page.click("[data-pp-view=train]")
    page.wait_for_selector("#pr-plot svg")
    page.click("[data-pn-mode=plans]")
    assert page.input_value("#pr-cursor") == "0"
    page.click('[data-pr-signal="1"]')
    assert page.is_hidden("#pr-use") and page.is_hidden("#pr-open")
    assert page.is_disabled("#pn-add")
    assert "예고 없음" in page.inner_text("#pn-summary")

    def say(text):
        page.fill("#pn-input", text)
        assert page.is_enabled("#pn-add")
        return page.inner_text("#pn-preview")

    def finish():
        page.wait_for_selector('#pn-panel[aria-busy="false"]')

    def save():
        with page.expect_download() as d:
            page.click('[data-w="roll-plans"]')
        return d.value.path().read_text(encoding="utf-8")

    def upload(content):
        page.set_input_files(
            "#pn-file",
            {"name": "plans.csv", "mimeType": "text/csv", "buffer": content.encode()},
        )
        finish()

    assert "10:45" in say("45분 뒤 20분 걷기")
    page.click("#pn-add")
    finish()
    first = page.inner_text("#pr-values")
    assert "걷기 20분" in page.inner_text("#pn-summary")
    assert "0.0%" in page.inner_text("#pr-n")
    assert page.locator("#pr-values b").count() == 3
    assert (
        page.locator("#pr-values b").nth(0).inner_text()
        == page.locator("#pr-values b").nth(2).inner_text()
    )
    assert (
        page.locator("#pr-values b").nth(0).inner_text()
        != page.locator("#pr-values b").nth(1).inner_text()
    )
    page.click('[data-pr-min="30"]')
    assert "미반영" in page.inner_text("#pr-n")
    page.click('[data-pr-min="60"]')
    assert page.inner_text("#pr-values") == first
    page.click("#pn-next")
    page.fill("#pn-input", "10분 뒤 30분 달리기")
    assert page.is_disabled("#pn-add") and "겹" in page.inner_text("#pn-preview")
    page.select_option("#pn-target", "1")
    assert "11:10" in say("40분 뒤 15분 달리기")
    page.click("#pn-add")
    finish()
    second = page.inner_text("#pr-values")
    assert "달리기 15분" in page.inner_text("#pn-summary")
    page.click("#pn-next")
    page.select_option("#pn-target", "1")
    page.click("#pn-cancel")
    finish()
    page.click("#pn-journal summary")
    assert page.inner_text("#pn-total") == "3"
    assert all(s in page.inner_text("#pn-releases") for s in ("취소", "걷기", "달리기"))
    assert "예고 없음" in page.inner_text("#pn-summary")
    page.click("#pn-data summary")
    journal = save()
    assert journal.splitlines()[1:] == [
        "-1320,1,1,-1275,walk,20,,,",
        "-1290,1,2,-1250,run,15,,,",
        "-1260,1,3,,cancel,,,,",
    ]
    page.click("#pn-first")
    assert page.inner_text("#pr-values") == first
    assert "취소" not in page.inner_text("#pn-releases")
    assert "달리기" not in page.inner_text("#pn-releases")
    assert save().splitlines() == journal.splitlines()[:2]
    page.click("#pn-next")
    assert page.inner_text("#pr-values") == second
    page.click("#pr-last")
    page.check("#pr-only")
    assert "2회" in page.inner_text("#pr-count")
    assert page.locator("#pr-progress rect").count() == 6
    page.click("#pn-clear")
    finish()
    assert page.inner_text("#pn-total") == "0"
    assert len(save().splitlines()) == 1
    upload(journal)
    assert page.inner_text("#pn-total") == "3"
    upload(journal.replace("walk", "=1+2"))
    assert page.is_visible("#pn-message.pn-error")
    assert save() == journal
    page.click("#pn-first")
    assert page.inner_text("#pr-values") == first
    assert "상한" in say("초코파이 한 상자")
    page.set_viewport_size({"width": 320, "height": 690})
    page.click("#pn-summary")
    assert page.locator("#pp-replay").evaluate(
        "e => e.clientWidth >= e.scrollWidth - 1"
    )
    assert page.locator("#pn-panel").evaluate("e => e.clientWidth >= e.scrollWidth - 1")
    page.click("[data-pn-mode=base]")
    assert page.is_hidden("#pn-panel")
    assert page.is_visible("#pr-open")
    page.click("[data-pn-mode=plans]")
    assert page.inner_text("#pr-values") == first
    page.keyboard.press("Escape")
    page.wait_for_selector("#pp-lab", state="detached")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.keyboard.press("p")
    page.wait_for_selector("#pp-plot-1 svg")
    page.click("[data-pp-view=train]")
    page.wait_for_selector("#pr-plot svg")
    page.click("[data-pn-mode=plans]")
    assert page.inner_text("#pn-total") == "0"
    assert page.input_value("#pn-input") == ""
    page.click("[data-pn-mode=base]")

    def replace_record(sensors):
        page.set_input_files(
            "#pr-file",
            {"name": "test.csv", "mimeType": "text/csv", "buffer": sensors.encode()},
        )
        page.wait_for_selector('#pp-replay[aria-busy="false"]')
        page.click("[data-pn-mode=plans]")
        assert page.inner_text("#pn-total") == "0"

    with page.expect_download() as d:
        page.click('[data-w="roll-learn-template"]')
    sensors = d.value.path().read_text(encoding="utf-8")
    replace_record(
        sensors.replace(",,", ",110,70").replace(
            "-2700,-2700,110,70", "-2700,-2700,110,120"
        )
    )
    page.click('[data-pr-signal="1"]')

    upload(journal.splitlines()[0] + "\n-2760,1,1,-2715,walk,80,,,\n")
    page.fill("#pr-cursor", "2")
    assert float(page.inner_text("#pr-n").split()[1].rstrip("%")) > 0
    assert "1회" in page.inner_text("#pr-n")
    assert "120.0" in page.inner_text("#pr-latest")
    page.click("[data-pn-mode=base]")
    replace_record(sensors.replace(",,", ",40,35"))
    upload(journal.splitlines()[0] + "\n-2760,1,1,-2760,run,100,,,\n")
    page.fill("#pr-cursor", "2")
    assert page.is_visible("#pr-range") and "40–400" in page.inner_text("#pr-range")
    page.click("#pn-first")
    assert page.is_hidden("#pr-range")
    page.keyboard.press("Escape")
    page.wait_for_selector("#pp-lab", state="detached")


def test_indoor_cycle_uses_the_rpm_clock_and_explicit_setting(staged_page):
    page, base, hold, _ = staged_page
    page.set_viewport_size({"width": 1320, "height": 840})
    page.emulate_media(reduced_motion="no-preference")
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    d = "__HWM_STUDIO_API__.world.diagnostics()"

    def state():
        return page.evaluate(d)

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def enter(raw):
        page.fill("#w-prompt", raw)
        page.press("#w-prompt", "Enter")

    click("stride-event-1")
    assert state()["minute"] == 45
    assert state()["stride"]["current"]["speed"] == 5.5
    click("stride-stop")
    enter("실내 자전거 180W 80rpm으로 20분")
    page.wait_for_function(f"{d}.stride?.current.riding")
    assert state()["stride"]["playing"]
    page.locator("#w-stride-position").fill("25")
    current = state()["stride"]["current"]
    assert not state()["stride"]["playing"]
    assert current["watts"] == 180 and current["rpm"] == 80
    assert current["angle"] == pytest.approx(66.773, abs=0.01)
    assert current["moment"] == pytest.approx(-23.742, abs=0.01)
    assert not current["grid"]
    assert page.input_value("#w-position") == "20"
    assert "80 rpm" in page.inner_text("#w-stride")
    click("pin")
    click("edit-0")
    page.fill("#w-val-rpm", "110")
    page.press("#w-val-rpm", "Enter")
    if not state()["paired"]:
        click("pair")
    ride = state()["stride"]
    assert ride["current"]["moment"] is None and ride["current"]["rpm"] == 110
    assert ride["reference"]["moment"] == pytest.approx(current["moment"])
    assert ride["reference"]["rpm"] == 80
    page.fill("#w-position", "0")
    assert state()["stride"] is None
    click("stride-event-0")
    assert state()["minute"] == 10
    assert state()["stride"]["current"]["riding"]
    page.fill("#w-position", "21")
    assert state()["stride"] is None and not page.is_visible("#w-stride")
    page.emulate_media(reduced_motion="reduce")
    enter("실내 자전거 180W 80rpm으로 20분")
    assert state()["stride"] is None
    click("stride-event-0")
    assert state()["stride"]["playing"]
    click("stride-stop")
    assert not state()["shaderErrors"]


def test_pedaling_alignment_personal_transfer_and_local_branch(staged_page):
    page, base, hold, requests = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    seen = len(requests)

    def diag():
        return page.evaluate("__HWM_STUDIO_API__.world.diagnostics()")

    def click(key):
        page.locator(f'[data-w="{key}"]:visible').first.click()

    def button(key, i=None):
        at = f'[data-i="{i}"]' if i is not None else ""
        return page.locator(f'[data-pd="{key}"]{at}')

    def download(key):
        with page.expect_download() as d:
            click(key)
        return d.value.path().read_bytes()

    def export():
        return list(csv.DictReader(download("pedal-export").decode().splitlines()))

    def load(raw):
        page.set_input_files(
            "#pd-file", {"name": "rider.csv", "mimeType": "text/csv", "buffer": raw}
        )

    page.set_viewport_size({"width": 1392, "height": 876})
    page.fill("#w-prompt", "실내 자전거 261W 100rpm 무릎 모멘트")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#pd-model canvas:visible")
    start = diag()["minute"]
    assert start == 45
    assert page.input_value("#pd-watts") == "261"
    assert page.input_value("#pd-rpm") == "100"
    assert page.is_disabled("[data-w=pedal-apply]")
    assert page.inner_text("#pd-time") == "0.600 s"
    button("pin").click()
    button("page", 1).click()
    button("example").click()
    page.wait_for_selector("#pd-refs input:checked")
    assert page.locator("#pd-legend span").count() == 3
    two = export()
    assert len(two) == 360
    assert two[10]["references"] == "2"
    assert two[10]["synthetic_reference"] == "1"
    assert two[10]["observed_setting"] == "0"
    assert two[10]["carry_Nm"] != two[10]["adaptive_Nm"]
    page.uncheck("#pd-ref-1")
    one = export()
    assert one[10]["references"] == "1"
    assert one[10]["adaptive_Nm"] != two[10]["adaptive_Nm"]
    assert one[10]["display_left_knee_deg"] == two[10]["display_left_knee_deg"]
    raw = download("pedal-template")
    assert len(raw.splitlines()) == 721
    button("clear").click()
    assert page.is_hidden("#pd-reference")
    load(raw)
    page.wait_for_selector("#pd-reference:visible")
    assert export() == two
    load(raw.replace(b"80,210,0,", b"80,210,1,"))
    page.wait_for_function("document.querySelector('#pd-status').textContent.length>0")
    assert page.is_visible("#pd-reference")
    assert export() == two
    page.fill("#pd-watts-n", "210")
    page.fill("#pd-rpm-n", "80")
    assert export()[0]["observed_setting"] == "1"
    page.fill("#pd-watts-n", "120")
    assert not export()[90]["adaptive_Nm"]
    assert page.locator("#pd-legend span").count() == 1
    page.fill("#pd-watts", "180")
    page.fill("#pd-phase", "90")
    page.wait_for_function(
        "document.querySelector('#pd-phase-label').textContent==='90.0°'"
    )
    assert page.inner_text("#pd-joint") == "66.8°"
    button("side", 0).click()
    page.wait_for_function("document.querySelector('#pd-joint').textContent!=='66.8°'")
    button("layer", 3).click()
    button("side-on").click()
    button("trace").click()
    assert page.is_hidden(".pd-key")
    button("play").click()
    page.wait_for_function(
        "document.querySelector('#pd-phase-label').textContent!=='90.0°'"
    )
    button("peak").click()
    assert button("play").get_attribute("aria-pressed") == "false"
    button("page", 2).click()
    assert "4.137" in page.inner_text("#pd-study")
    page.set_viewport_size({"width": 320, "height": 568})
    for tab in [2, 1, 0]:
        button("page", tab).click()
        assert page.evaluate(
            """()=>[...document.querySelectorAll('.w-dialog-body,#pd-lab,.pd-left,.pd-right,.pd-scroll,.pd-dock')].every(e=>e.scrollWidth<=e.clientWidth+1)"""
        )
    page.set_viewport_size({"width": 1380, "height": 820})
    page.fill("#pd-duration-n", "0")
    assert page.is_disabled("[data-w=pedal-apply]")
    page.fill("#pd-duration-n", "6")
    page.wait_for_selector("[data-w=pedal-apply]:enabled")
    assert diag()["minute"] == start and not diag()["paired"]
    click("pedal-apply")
    page.wait_for_selector("#pd-lab", state="detached")
    assert diag()["minute"] == start + 6 and diag()["paired"]
    assert diag()["stride"] is None
    page.keyboard.press("w")
    page.fill("#w-stride-position", "25")
    assert diag()["stride"]["current"]["riding"]
    assert (
        page.locator(".w-occurs [aria-current=step]").get_attribute("data-w")
        == "stride-event-2"
    )
    assert not page.locator('.w-occurs [data-w="stride-event-3"]').count()
    assert diag()["stride"]["current"]["moment"] == pytest.approx(-23.742, abs=0.01)
    click("stride-study")
    page.wait_for_selector("#pd-model canvas:visible")
    assert page.input_value("#pd-phase") == "90"
    assert page.is_hidden("#pd-reference")
    assert page.inner_text("#pd-value").startswith("-23.74")
    page.keyboard.press("Escape")
    page.wait_for_selector("#pd-model", state="detached")
    page.keyboard.press("Escape")
    assert diag()["stride"] is None
    assert page.locator('.w-occurs [data-w="stride-event-3"]').count() == 1
    assert not diag()["shaderErrors"]
    assert seen == len(requests)


def test_meal_futures_share_training_with_independent_organ_clocks_and_explicit_apply(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def prompt(text):
        if not page.is_visible("#w-prompt"):
            page.locator("[data-w=tab-entry]:visible").first.click()
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#mw-mesh canvas:visible")

    def diag():
        return page.evaluate("__HWM_STUDIO_API__.world.diagnostics()")

    def cmd(name, tool=""):
        page.locator(f'[data-mw{tool}="{name}"]:visible').first.click()

    def values():
        return [page.inner_text(f"#mw-number-{n}") for n in range(3)]

    def download(key):
        with page.expect_download() as saved:
            page.locator(f'[data-w="meal-{key}"]').click()
        with saved.value.path().open(encoding="utf-8-sig", newline="") as stream:
            return list(csv.DictReader(stream))

    start = diag()["minute"]
    prompt("식사 비교 초코파이 한상자 먹고 한시간 뒤 소변 vs 초코파이 두개 먹고 한시간 뒤 소변")
    assert page.input_value("#mw-key") == "bladder"
    assert page.input_value("#mw-minute") == "80"
    assert page.is_visible("#mw-caution.mw-warning")
    assert page.locator("#mw-samples button").count() == 2
    assert "40–550" in page.inner_text("#mw-caption")
    assert "0.0 mL" in page.inner_text("#mw-secondary-0")
    cmd("before")
    assert "164.0 mL" in page.inner_text("#mw-secondary-0")
    page.select_option("#mw-key", "filled")
    assert values()[0] == "164.0"
    cmd("after")
    assert page.input_value("#mw-key") == "volume" and values()[0] == "0.0"
    assert page.locator("#mw-samples button").first.inner_text().endswith("% w/v")
    page.locator("#mw-samples button").last.click()
    assert page.input_value("#mw-minute") == "65"
    cmd("void")
    assert page.input_value("#mw-minute") == "80"
    page.select_option("#mw-key", "sensor")
    assert values()[0] == values()[2] == "—" and values()[1] != "—"
    table = download("export")
    assert table[80]["sensor_delta_mg_dl"] == ""
    assert table[80]["stop_reason"] == "dose"
    assert table[80]["voided_pct_wv"] and not table[79]["voided_pct_wv"]
    assert page.eval_on_selector("#mw-lab", "e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    assert diag()["minute"] == start and not diag()["paired"]

    page.set_viewport_size({"width": 1250, "height": 860})
    prompt("compare meals 50g carbs vs 30g carbs")
    assert page.input_value("#mw-minute") == "60"
    assert page.locator("#mw-plot [data-eval]").count() == 16
    initial = values()
    body = page.inner_text("#mw-physical-0")
    cmd("train")
    cmd("practice", "t")
    assert page.inner_text("#mw-progress") == "8 / 8"
    assert page.input_value("#mw-method") == "adaptive"
    assert page.locator("#mw-plot [data-eval]").count() == 4
    assert page.inner_text("#mw-physical-0") == body
    assert values()[2] != initial[2]
    practiced = values()
    page.fill("#mw-cursor", "0")
    assert values() == initial
    cmd("end", "t")
    assert values() == practiced
    cmd("back", "t")
    assert page.inner_text("#mw-progress") == "7 / 8"
    cmd("clear", "t")
    assert values() == initial
    assert not page.inner_text("#mw-last")
    data = (
        "start_min,available_min,carb_g,fat_g,protein_g,fiber_g,eat_min,"
        "baseline_mg_dl,cgm60_mg_dl,cgm120_mg_dl\n"
        "0,600,51,8,3,4,0,92,108,100\n"
        "201,401,30,10,15,3,25,86,122,87\n"
        "402,999,78,13,8,2,5,100,181,133\n"
    )

    def upload(text):
        page.set_input_files("#mw-file", {"name": "data.csv", "mimeType": "text/csv", "buffer": text.encode()})

    upload(data)
    page.wait_for_function("document.getElementById('mw-progress').textContent==='3 / 3'")
    replay = values()
    assert replay[2] != initial[2]
    cmd("back", "t")
    assert "#1 " in page.inner_text("#mw-last")
    cmd("next", "t")
    upload(data.replace("201,401", "180,401"))
    page.wait_for_function("document.getElementById('mw-train-message').textContent.includes('180')")
    assert values() == replay
    cmd("evidence")
    assert "1.82" in page.inner_text("#mw-evidence")
    cmd("editor")
    page.fill("[data-mw-field=amount]", "53")
    assert page.is_disabled("#mw-fraction")
    cmd("side0", "e")
    assert page.input_value("[data-mw-field=amount]") == "53"
    page.click("#mw-editor-fields button[type=submit]")
    assert values() != replay
    cmd("undo", "e")
    assert values() == replay
    page.fill("#mw-sentence", "바나나 한 개 먹고 30분 뒤 15분 걷기")
    cmd("enter", "e")
    assert "바나나" in page.inner_text("#mw-name-1")
    assert page.locator("#mw-list .mw-event").count() == 2
    cmd("section")
    page.fill("#mw-depth", "65")
    assert page.is_disabled("[data-mw=color]")
    cmd("section")
    cmd("gap")
    cmd("peak")
    assert diag()["minute"] == start and not diag()["paired"]
    page.locator("[data-w=meal-apply]").click()
    page.wait_for_selector("#mw-lab", state="detached")
    assert diag()["paired"]
    page.keyboard.press("i")
    page.wait_for_selector("#mw-lab")
    assert page.is_hidden("#mw-experience")
    assert page.input_value("#mw-method") == "population"
    assert page.input_value("#mw-file") == ""
    page.keyboard.press("Escape")


def test_crossed_forecast_edits_only_its_sensor_history_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1280, "height": 860})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    if not page.is_visible("#w-prompt"):
        page.locator("[data-w=tab-entry]:visible").first.click()
    page.fill("#w-prompt", "식사 연속 예측 초코파이 두 개 vs 바나나 한 개")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#mf-chart svg:visible")

    def hit(k):
        page.locator(f'[data-mf="{k}"]').click()

    def values():
        return [page.inner_text(f"#mf-value{i}") for i in range(3)]

    def organs():
        return [page.inner_text(f"#mw-physical-{i}") for i in range(2)]

    first = organs()
    page.locator("#mf-manual summary").click()
    for k, v in zip(("00", "01", "10", "11", "20", "21"), (110, 66, 80, 61, 101, 70), strict=True):
        page.fill("#mf-v" + k, str(v))
    page.click("#mf-points button[type=submit]")
    assert page.input_value("#mf-v00") == "110"
    assert values() == ["105.8", "103.2", "−2.6"]
    assert page.is_disabled("#mf-origin")
    page.select_option("#mf-edit-row", "1")
    page.fill("#mf-v00", "96")
    page.fill("#mf-v01", "65")
    page.fill("#mf-v10", "145")
    page.fill("#mf-v11", "95")
    hit("match")
    assert page.input_value("#mf-v20") == "101"
    page.click("#mf-points button[type=submit]")
    assert values() == ["124.1", "120.1", "−3.9"]
    assert first == organs()
    page.select_option("#mf-policy", "H")
    assert values()[2] == "0.0"
    page.select_option("#mf-policy", "F")
    with page.expect_download() as download:
        page.locator("[data-w=meal-fork-csv]").click()
    with download.value.path().open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    assert len(rows) == 192
    assert {r["source"] for r in rows} == {"manual"}
    assert {r["status"] for r in rows} == {"ok"}
    hit("anchor")
    assert [page.input_value(f"#mf-v{i}1") for i in range(3)] == ["66", "61", "70"]
    page.click("#mf-points button[type=submit]")
    page.select_option("#mf-model", "last")
    page.wait_for_function("document.querySelectorAll('#mf-chart circle[data-used=true]').length===1")
    assert values() == ["118.6", "114.2", "−4.4"]
    assert page.input_value("#mf-compare") == "auto"
    assert page.is_disabled("#mf-compare option[value=last]")
    assert "기본 GRU" in page.inner_text("#mf-ref-label")
    assert "혈당 1/24" in page.inner_text("#mf-retained")
    assert first == organs()
    hit("row0")
    assert values() == ["118.6", "114.2", "−4.4"]
    page.locator("#mf-memory summary").click()
    assert "12.97" in page.inner_text("#mf-accuracy")
    assert "13.22" in page.inner_text("#mf-accuracy")
    with page.expect_download() as download:
        page.locator("[data-w=meal-fork-selected]").click()
    model = json.loads(download.value.path().read_bytes())
    assert model["version"] == "hwm-history-last-gru/1" and model["glucose_bins"] == [23]
    assert len(model["net"]) == 2 and model["train"] == {"people": 56, "windows": 22006}
    assert "history" not in model and "readings" not in model
    page.locator("#mf-ref").uncheck()
    page.select_option("#mf-compare", "masked")
    assert page.is_checked("#mf-ref")
    with page.expect_download() as download:
        page.locator("[data-w=meal-fork-csv]").click()
    with download.value.path().open(encoding="utf-8-sig", newline="") as stream:
        pairs = list(csv.DictReader(stream))
    assert len(pairs) == 192
    assert {x["model"] for x in pairs} == {"hwm-history-last-gru/1", "hwm-paired-gru-masked/1"}
    for a, b in zip(pairs[:96], pairs[96:], strict=True):
        assert a.pop("history") == "A" and b.pop("history") == "B"
        assert a == b
    page.select_option("#mf-model", "masked")
    assert page.input_value("#mf-compare") == "auto"
    assert values() == ["117.3", "112.8", "−4.5"]
    page.select_option("#mf-model", "spaced")
    page.wait_for_function("document.querySelectorAll('#mf-chart circle[data-used=true]').length===8")
    assert values() == ["107.2", "102.4", "−4.8"]
    hit("row1")
    assert values() == ["130.0", "125.3", "−4.7"]
    assert "최근 혈당 8개" in page.inner_text("#mf-ref-label")
    assert page.locator("#mf-chart circle[data-used=false]").count() == 16
    hit("axis1")
    page.wait_for_function("document.querySelectorAll('#mf-chart circle[data-used=true]').length===24")
    hit("axis0")
    assert first == organs()
    page.locator("#mf-local summary").click()
    template = "offset_min,glucose_mg_dl,pulse_bpm\n"
    history = template + "".join(f"{i},87,61\n" for i in range(-120, 0, 5))

    def upload(data):
        page.set_input_files("#mf-file0", {"name": "history.csv", "mimeType": "text/csv", "buffer": data})

    upload(history.encode())
    page.wait_for_function("document.getElementById('mf-source').textContent.includes('CSV')")
    upload(b"\xf0\x00\x9f")
    page.wait_for_function("document.getElementById('mf-error').textContent.includes('이전 기록')")
    assert first == organs()
    hit("clear0")
    hit("clear1")
    assert page.is_enabled("#mf-origin")
    page.set_viewport_size({"width": 320, "height": 740})
    assert page.eval_on_selector("#mw-lab", "e => e.scrollWidth <= e.clientWidth + 1")
    page.keyboard.press("Escape")
    assert not page.evaluate("__HWM_STUDIO_API__.world.diagnostics().paired")


def test_action_playback_uses_shared_minutes_real_samples_and_reversible_motion(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    d = "__HWM_STUDIO_API__.world.diagnostics()"

    def seq():
        return page.evaluate(d + ".sequence")

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def seek(m):
        page.fill("#w-position", str(m))
        status = page.evaluate(d)
        assert status["minute"] == status["sequence"]["minute"] == m
        assert not status["sequence"]["playing"] and not status["shaderErrors"]
        return status["sequence"]["current"]

    page.keyboard.press("x")
    assert seq()["minute"] == 0 and not seq()["playing"]
    assert seq()["current"]["shape"] == "food"
    assert seek(29)["posture"] == "seated"
    tap("sequence-later")
    assert seq()["minute"] == 30 and seq()["current"]["posture"] == "walk"
    assert seq()["current"]["cadence"] > 100
    assert seek(60)["posture"] == "standing"
    before = seek(43)
    tap("pair")
    assert seq()["reference"]["posture"] == "standing"
    assert seq()["current"] == before
    tap("pair")
    page.keyboard.press("w")
    assert seq() is None and page.evaluate(d + ".stride.playing")
    tap("stride-stop")
    prompt = "동작 재생 초코파이 한상자 먹고 한시간 뒤에 쉬를 할 때"
    page.fill("#w-prompt", prompt)
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#w-sequence:visible")
    events = page.inner_text("#w-events")
    assert "300 g" in events
    assert not seq()["playing"]
    assert not seek(79)["sample"]
    sample = seek(80)["sample"]
    assert sample["mg"] == pytest.approx(9.79954, abs=0.001)
    assert sample["ml"] == pytest.approx(164)
    assert "0.00598% w/v" in page.inner_text("#wsq-current")
    assert not seek(81)["sample"]
    tap("sequence-earlier")
    assert seq()["minute"] == 80
    tap("speed")
    assert seq()["rate"] == 2
    page.fill("#w-sequence-position", "0")
    assert seq()["minute"] == 0 and seq()["elapsed"] == 0
    tap("play")
    page.wait_for_function(f"{d}.sequence?.minute > 0")
    tap("play")
    assert not seq()["playing"]
    page.fill("#w-sequence-position", "10000")
    assert seq()["elapsed"] == seq()["seconds"]
    tap("sequence-restart")
    page.wait_for_function(f"{d}.sequence?.playing && {d}.sequence?.elapsed > 0")
    seek(5)
    assert page.inner_text("#w-events") == events
    page.keyboard.press("Escape")
    assert seq() is None
    assert page.evaluate(d + ".minute") == 5
    if not page.is_visible("#w-prompt"):
        tap("tab-entry")
    page.fill("#w-prompt", "동작 재생")
    page.press("#w-prompt", "Enter")
    assert seq()["minute"] == 0
    tap("pair")
    for w in (390, 320):
        page.set_viewport_size({"width": w, "height": 690})
        seek(80)
        assert page.evaluate("""() => ['#w-sequence','#w-track','.wsq-bar','#w-sequence-position'].every(k => {
          const el=document.querySelector(k), r=el.getBoundingClientRect();
          return r.width>20 && r.left>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
        })""")
    page.set_viewport_size({"width": 1440, "height": 870})
    tap("pair")
    tap("clear")
    assert seq() is None and page.locator("#w-sequence").is_hidden()


def test_organ_closeup_follows_movement_and_distinguishes_bladder_volume_from_shape(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    seq = "__HWM_STUDIO_API__.world.diagnostics().sequence"

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def detail():
        return page.evaluate(seq + ".inset")

    page.fill("#w-prompt", "동작 재생 초코파이 2개 먹고 30분 걷기, 물 250mL 마시고 1시간 뒤 소변")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wsq-inset:visible")
    assert detail()["triangles"] > 200000
    assert detail()["key"] == "stomach"
    page.fill("#w-position", "9")
    assert detail()["key"] == "glucose"
    tap("organ-view-1")
    assert detail()["selected"] == 1
    assert "위 속 탄수화물" in page.inner_text("#wsq-open")
    path = page.locator(".wsq-leader path")
    initial = path.get_attribute("d")
    tap("turn")
    assert detail()["selected"] == 1 and path.get_attribute("d") != initial
    tap("home")
    tap("organ-view-0")
    page.fill("#w-position", "35")
    assert detail()["key"] == "bladder"
    page.fill("#w-position", "95")
    assert detail()["before"] and not detail()["clipped"]
    assert "176 mL" in page.inner_text("#wsq-open strong")
    sample = page.evaluate(seq + ".current.sample")
    tap("organ-before")
    assert not detail()["before"] and detail()["clipped"]
    assert "0 mL" == page.inner_text("#wsq-open strong")
    assert page.evaluate(seq + ".current.sample") == sample
    assert page.evaluate(seq + ".minute") == 95
    assert "40 mL" in page.get_attribute("#wsq-open strong", "data-shell")
    tap("labels")
    assert detail() is None
    tap("labels")
    tap("pair")
    assert detail() is None
    tap("pair")
    for w, h in ((1280, 720), (820, 695), (390, 844), (320, 645)):
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("""() => {
          const box=k=>document.querySelector(k).getBoundingClientRect(), a=box('#wsq-inset');
          return a.width>=80 && a.bottom<box('#w-sequence').top && a.top>box('.w-stage-top').bottom &&
          [...document.querySelectorAll('.wsq-choices button')].every(b=>b.getBoundingClientRect().right<=a.right);
        }""")
    tap("organ-open")
    page.wait_for_selector("#pf-model:visible")
    page.keyboard.press("Escape")
    assert page.evaluate(seq + ".minute") == 95
    assert not detail()["shaderErrors"]


def test_composition_replays_one_history_then_transfers_only_two_schedules(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    d = "__HWM_STUDIO_API__.world.diagnostics()"

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def download(key):
        with page.expect_download() as capture:
            tap("roll-cx-" + key)
        return capture.value.path().read_text()

    initial = page.inner_text("#w-events")
    page.fill("#w-prompt", "행동 조합 초코파이 두 개 먹고 20분 걷기, 물 250mL, 한시간 뒤 소변")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#cx-graph-0 svg:visible")
    assert page.inner_text("#w-events") == initial
    assert "78 g" in page.inner_text("#cx-actions")
    assert page.get_attribute('[data-cx-ref="M"]', "aria-pressed") == "true"
    page.select_option("#cx-fit", "apart")
    assert "18,587" in page.inner_text("#cx-research")
    page.fill("#cx-size", "150")
    page.fill("#cx-shift", "20")
    assert "117 g" in page.inner_text("#cx-actions")
    assert "09:10" in page.inner_text("#cx-actions")
    assert "+30분" in page.inner_text("#cx-joint")
    page.click('[data-cx-mode="gap"]')
    assert page.locator("#cx-graph-1 rect").count() == 24
    page.fill("#cx-minute", "25")
    assert page.inner_text("#cx-read-0") == "Δ 0.00"
    page.fill("#cx-minute", "35")
    page.click('[data-cx-ref="A"]')
    page.click('[data-cx-mode="values"]')
    assert "09:20" in page.inner_text("#cx-clock")
    model = json.loads(download("model"))
    assert len(model["net"]) == 2 and "history" not in model
    rows = list(csv.DictReader(io.StringIO(download("csv"))))
    assert len(rows) == 24
    assert rows[0]["carb_input_g"] == "75"
    assert all(x["fit"] == "apart" and x["fit_sha256"] == model["source_fit_sha256"] for x in rows)
    assert float(rows[6]["J_glucose_mg_dl"]) == pytest.approx(106.26, abs=0.01)
    for w in (390, 320):
        page.set_viewport_size({"width": w, "height": 690})
        page.wait_for_function("""() => ['#cx-desk','#pp-joint','#cx-graph-0','#cx-path-A','.pp-tabs'].every(k => {
          const el=document.querySelector(k), r=el.getBoundingClientRect();
          return r.width>20 && r.left>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
        })""")
    page.set_viewport_size({"width": 1440, "height": 870})
    tap("roll-cx-pair")
    page.wait_for_selector("#w-sequence:visible")
    assert page.input_value("#w-position") == "80"
    status = page.evaluate(d)
    assert not status["shaderErrors"] and not status["sequence"]["playing"]
    assert status["sequence"]["current"]["posture"] == "walk"
    assert status["sequence"]["reference"]["posture"] == "walk"
    page.fill("#w-position", "47")
    seq = page.evaluate(d + ".sequence")
    assert seq["current"]["shape"] == "food"
    assert seq["reference"]["shape"] != "food"


def _open_memory_panel(staged_page, prompt):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    initial = page.inner_text("#w-events")
    page.fill("#w-prompt", prompt)
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#mx-plot-0 svg:visible")
    page.wait_for_selector('#mx-desk[aria-busy="false"]')
    assert page.inner_text("#w-events") == initial
    return page


def test_memory_uses_the_same_recent_history_and_sends_only_schedules_to_3d(staged_page):
    page = _open_memory_panel(staged_page, "기억 예측 초코파이 두 개 먹고 20분 걷기, 물 250mL, 한시간 뒤 소변")

    def export(key):
        with page.expect_download() as capture:
            page.click(f'[data-w="roll-mx-{key}"]')
        return capture.value.path().read_text()

    def paths():
        return list(csv.DictReader(io.StringIO(export("csv"))))

    def wait():
        page.wait_for_selector('#mx-desk[aria-busy="false"]')

    assert page.input_value("#mx-plans") == "B"
    assert "50.0 g" in page.inner_text("#mx-events") and "20분" in page.inner_text("#mx-events")
    assert "물, 배뇨" in page.inner_text("#mx-caps")
    assert "21,659" in page.inner_text("#mx-public")
    assert "101.11" in page.inner_text("#mx-value-0")
    page.check("#mx-reset")
    start = paths()
    assert len(start) == 24
    page.fill("#mx-level-0", "141")
    page.fill("#mx-level-1", "97")
    wait()
    change = paths()
    assert float(change[11]["stream_glucose_mg_dl"]) == pytest.approx(145.56, abs=0.01)
    for a, b in zip(start, change, strict=True):
        for k in ("glucose_mg_dl", "pulse_bpm"):
            for prefix in ("window_", "reset_"):
                assert a[prefix + k] == b[prefix + k]
            assert a["stream_" + k] != b["stream_" + k]
    page.click('[data-mx-restore="0"]')
    wait()
    assert "60분 전" in page.inner_text("#mx-ready")
    assert "123.07" in page.inner_text("#mx-value-0")
    assert page.locator('#mx-plot-1 path[fill="#d7975a"]').count() == 1
    page.click('[data-mx-restore="3"]')
    wait()
    page.select_option("#mx-plans", "H")
    assert page.is_disabled('[data-w="roll-mx-pair"]')
    page.click('[data-mx-site="duke"]')
    assert "3,695" in page.inner_text("#mx-public")
    models = json.loads(export("model"))
    assert len(models) == 2 and all("history" not in m for m in models)
    final = paths()
    assert len(final) == 24
    for row in final:
        assert row["schedule"] == "H" and row["restored_min"] == "15"
        assert row["stream_sha256"] == models[0]["source_fit_sha256"]
        assert row["window_sha256"] == models[1]["source_fit_sha256"]
        assert not any(k.startswith(("hold_", "actual_", "last_")) for k in row)
    page.click('[data-mx-restore="12"]')
    wait()
    page.fill("#mx-minute", "15")
    page.select_option("#mx-plans", "B")
    page.click('[data-w="roll-mx-pair"]')
    page.wait_for_selector("#w-sequence:visible")
    assert page.input_value("#w-position") == "60"
    status = page.evaluate("__HWM_STUDIO_API__.world.diagnostics()")
    assert not status["shaderErrors"] and not status["sequence"]["playing"]
    assert status["sequence"]["current"]["posture"] == "walk"
    assert status["sequence"]["reference"]["posture"] != "walk"


def test_memory_file_uses_arrival_times_and_can_forget_the_data_offline(staged_page):
    page = _open_memory_panel(staged_page, "memory forecast")

    def upload(text, target="#mx-file"):
        page.set_input_files(
            target, {"name": "input.csv", "mimeType": "text/csv", "buffer": text.encode()}
        )
        page.wait_for_selector('#mx-desk[aria-busy="false"]', state="attached")

    def record(late):
        rows = ["end_min,available_min,glucose_mg_dl,pulse_bpm"]
        for i in range(-2875, 1, 5):
            if i == -55:
                rows.extend([f"{i},{i},103,", f"{i},0,,{late}"])
            else:
                rows.append(f"{i},{i},{100 + i % 11},{65 + i % 9}")
        upload("\n".join(rows))
        page.wait_for_selector("#mx-seek:visible")
        return page.inner_text("#mx-value-1")

    def previous():
        page.click("#mx-prev")
        page.wait_for_selector('#mx-desk[aria-busy="false"]')
        assert page.is_disabled("#mx-plans")
        assert page.is_disabled('[data-mx-restore="0"]')
        return page.inner_text("#mx-value-1")

    before = record(66)
    early = previous()
    after = record(154)
    assert after != before and previous() == early
    page.click("#mx-prev")
    page.check("#mx-truth")
    page.uncheck("#mx-basic")
    page.wait_for_selector('#mx-desk[aria-busy="false"]')
    assert "이후 관측" in page.inner_text("#mx-about-0")
    assert "07:45" in page.inner_text("#mx-stamp")
    keep = page.inner_text("#mx-value-0")
    upload("end_min,available_min,glucose_mg_dl,pulse_bpm\n-5,-5,91,75\n")
    assert page.is_visible("#mx-message.mx-warn") and page.inner_text("#mx-value-0") == keep
    for w in (390, 320):
        page.set_viewport_size({"width": w, "height": 690})
        page.wait_for_function("""() => ['#mx-desk','#pp-memory','#mx-plot-0','#mx-state','.pp-tabs'].every(k => {
          const el=document.querySelector(k), r=el.getBoundingClientRect();
          return r.width>20 && r.left>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth+1;
        })""")
    page.click("#mx-default")
    page.select_option("#mx-hours", "2")
    assert page.is_disabled("#mx-level-0") and not page.is_visible("#mx-seek")
    page.click('[data-pp-view="file"]')
    history = ["offset_min,glucose_mg_dl,pulse_bpm"] + [f"{i},133.7,84" for i in range(-120, 0, 5)]
    upload("\n".join(history), "#pp-upload")
    page.wait_for_selector("#pp-reset:enabled")
    page.click('[data-pp-view="memory"]')
    page.wait_for_selector("#mx-plot-1 svg:visible")
    assert "133.7" in page.inner_text("#mx-state")
    page.click('[data-pp-view="file"]')
    page.click("#pp-reset")
    assert page.text_content("#mx-state") == ""
    assert not page.locator("#mx-plot-0 svg").count()
    page.click('[data-pp-view="memory"]')
    page.wait_for_selector("#mx-plot-1 svg:visible")
    assert "133.7" not in page.inner_text("#mx-state")
    record(112)
    page.keyboard.press("Escape")
    page.wait_for_selector("#mx-desk", state="hidden")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.locator('[data-w="rollout-lab"]:visible').first.click()
    page.click('[data-pp-view="memory"]')
    page.wait_for_selector("#mx-plot-1 svg:visible")
    assert not page.is_visible("#mx-seek")
    assert page.input_value("#mx-hours") == "48"


def _memory_rows(page):
    with page.expect_download() as export:
        page.click('[data-w="roll-mx-csv"]')
    return list(csv.DictReader(io.StringIO(export.value.path().read_text())))


def _memory_ready(page):
    page.wait_for_selector('#mx-desk[aria-busy="false"]')
    page.wait_for_selector("#mx-plot-0 svg:visible")


def test_memory_reissue_holds_targets_and_keeps_real_gaps(staged_page):
    page = _open_memory_panel(staged_page, "센서 복구")
    assert page.get_attribute("#mx-desk", "data-purpose") == "recovery"
    assert page.get_attribute("#mx-minute", "max") == "60"
    assert "+120분 = 지금 +60분" in page.inner_text("#mx-ready")
    muted = _memory_rows(page)
    assert len(muted) == 12
    for row in muted:
        assert row["visibility"] == "none"
        assert int(row["archive_min"]) + int(row["archive_lead_min"]) == int(row["target_min"])
        assert int(row["reissue_min"]) + int(row["reissue_lead_min"]) == int(row["target_min"])
        for k in ["glucose_mg_dl", "pulse_bpm"]:
            assert row["stream_" + k] == row["prior_stream_" + k]
            assert row["continue_" + k] == row["archive_" + k]
    assert muted[-1]["restart_glucose_mg_dl"] != muted[-1]["archive_glucose_mg_dl"]
    page.click("[data-mx-channel=glucose]")
    _memory_ready(page)
    assert "12/12" in page.inner_text("#mx-state") and "0/12" in page.inner_text("#mx-state")
    for now, old in zip(_memory_rows(page), muted, strict=True):
        assert now["visibility"] == "glucose"
        assert now["archive_pulse_bpm"] == old["archive_pulse_bpm"]
        assert now["prior_stream_glucose_mg_dl"] == old["prior_stream_glucose_mg_dl"]
        assert now["stream_pulse_bpm"] != old["stream_pulse_bpm"]
    page.select_option("#mx-method", "stream-prior_stream")
    page.click("[data-mx-site=local]")
    assert "13개 폴더" in page.inner_text("#mx-public")
    page.select_option("#mx-hours", "2")
    assert page.is_visible("#mx-status.mx-warn") and page.is_disabled("[data-w=roll-mx-csv]")
    assert not page.locator("#mx-plot-0 svg").count()
    # The final available issue is one hour back, with silence afterwards.
    data = ["end_min,available_min,glucose_mg_dl,pulse_bpm"]
    data.extend(f"{i},{i},112,76" for i in range(-355, -59, 5))
    page.set_input_files(
        "#mx-file", {"name": "end.csv", "mimeType": "text/csv", "buffer": "\n".join(data).encode()}
    )
    _memory_ready(page)
    assert page.is_disabled('[data-mx-restore="0"]') and page.is_disabled("[data-mx-channel=glucose]")
    assert "원본" in page.inner_text("#mx-gap") and "실험용" in page.inner_text("#mx-ready")
    assert "08:45" in page.inner_text("#mx-stamp")
    real = _memory_rows(page)
    assert all(r["archive_pulse_bpm"] == r["continue_pulse_bpm"] for r in real)
    page.click("[data-mx-purpose=length]")
    _memory_ready(page)
    assert "07:45" in page.inner_text("#mx-stamp")
    page.select_option("#mx-reference", "summary")
    _memory_ready(page)
    assert "summary_glucose_mg_dl" in _memory_rows(page)[0]
    page.uncheck("#mx-basic")
    _memory_ready(page)
    assert page.input_value("#mx-reference") == "window" and page.is_disabled("#mx-reference")


def test_memory_personal_file_only_updates_when_targets_arrive(staged_page):
    page = _open_memory_panel(staged_page, "personal learning")
    data = ["end_min,available_min,glucose_mg_dl,pulse_bpm"]
    for i in range(-355, 1, 5):
        if i == -75:
            data.extend(["-75,-75,122,", "-75,0,,99"])
        else:
            data.append(f"{i},{i},{100 + i % 13},{66 + i % 11}")
    page.set_input_files(
        "#mx-file", {"name": "log.csv", "mimeType": "text/csv", "buffer": "\n".join(data).encode()}
    )
    _memory_ready(page)
    assert page.get_attribute("#mx-desk", "data-purpose") == "personal"
    page.fill("#mx-minute", "15")
    assert "학습 8건" in page.inner_text("#mx-state")
    page.click("#mx-prev")
    _memory_ready(page)
    assert "학습 7건" in page.inner_text("#mx-state") and "학습 6건" in page.inner_text("#mx-state")
    saved = _memory_rows(page)
    assert len(saved) == 24 and saved[0]["base"] == "summary"
    assert not any("actual" in k or "observ" in k for k in saved[0])
    page.check("#mx-truth")
    assert _memory_rows(page) == saved
    page.select_option("#mx-base", "stream")
    _memory_ready(page)
    assert _memory_rows(page)[-1]["raw_glucose_mg_dl"] != saved[-1]["raw_glucose_mg_dl"]
    page.fill("#mx-cut", "0")
    _memory_ready(page)
    assert "결과 대기" in page.inner_text("#mx-observed")
    for row in _memory_rows(page):
        assert row["linear_pulse_bpm"] == row["offset_pulse_bpm"] == row["raw_pulse_bpm"]
    page.set_viewport_size({"width": 320, "height": 670})
    page.wait_for_function("""() => ['#mx-desk','#pp-memory','#mx-observed','#mx-personal-options','#mx-purpose']
      .map(s=>document.querySelector(s)).every(el=>el.clientWidth>20 && el.scrollWidth<=el.clientWidth+1)""")
    page.keyboard.press("Escape")
    page.fill("#w-prompt", "개인 보정")
    page.press("#w-prompt", "Enter")
    _memory_ready(page)
    assert "CSV" not in page.inner_text("#mx-origin") and page.input_value("#mx-base") == "summary"


def test_memory_day_transfers_only_the_schedule_and_exact_event_time(staged_page):
    page = _open_memory_panel(staged_page, "개인 학습 초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    assert "전신 모의 기록" in page.inner_text("#mx-origin")
    assert "초코파이" in page.inner_text("#mx-itinerary") and "10:05" in page.inner_text("#mx-itinerary")
    assert page.input_value("#w-position") == "45"
    original = _memory_rows(page)
    page.select_option("#mx-jump", index=1)
    assert "300 g" in page.inner_text("#mx-body-readout")
    page.select_option("#mx-jump", index=2)
    assert "% w/v" in page.inner_text("#mx-body-readout")
    assert "10:05" in page.inner_text("#mx-transfer") and "12:00" in page.inner_text("#mx-clock")
    assert _memory_rows(page) == original
    page.click("[data-w=roll-mx-pair]")
    page.wait_for_selector("#w-sequence:visible")
    assert page.input_value("#w-position") == "125"
    state = page.evaluate("__HWM_STUDIO_API__.world.diagnostics()")
    assert state["paired"] and not state["shaderErrors"]
    assert "초코파이" in page.inner_text("#w-events")


def test_paired_organs_keep_scale_and_sample_through_void_and_pose_changes(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def pair():
        return page.evaluate(diag + ".organs")

    page.fill(
        "#w-prompt",
        "동작 재생 초코파이 2개 먹고 30분 걷기, 물 250mL 마시고 1시간 뒤 소변",
    )
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wsq-inset:visible")
    tap("pair")
    assert page.is_hidden("#wsq-inset")
    assert pair() is None
    tap("pair-organs")
    page.wait_for_selector("#wd-mesh canvas:visible")
    assert pair()["columns"] == 2 and pair()["views"]
    assert pair()["key"] == "stomach"
    for minute, mode in ((9, 2), (35, 3), (95, 3)):
        page.fill("#w-position", str(minute))
        assert pair()["mode"] == mode
    sample = page.evaluate(diag + ".sequence.current.sample")
    tap("duo-cut")
    start = pair()
    assert start["cut"] and start["focused"] and start["before"]
    assert start["values"][1] == pytest.approx(176)
    page.select_option("#wd-key", "percent")
    pct = pair()
    assert pct["values"][1] == pytest.approx(start["inventory"][1]["mass"] / 1760)
    tap("duo-sample")
    end = pair()
    assert end["minute"] == 95 and end["scale"] == start["scale"]
    assert end["inventory"][1]["volume"] == 0 and end["inventory"][1]["shell"] == 40
    assert end["values"][1] is None and end["delta"] is None
    assert page.inner_text("#wd-now b") == "—"
    assert page.evaluate(diag + ".sequence.current.sample") == sample
    tap("duo-cut")
    tap("duo-sample")
    tap("home")
    tap("natural")
    box = page.locator("#wd-mesh").bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.75, box["y"] + box["height"] * 0.754)
    assert pair()["selected"] == "FJ3149"
    assert pair()["key"] == "bladder"
    tap("turn")
    assert pair()["angles"]["yaw"] != pct["angles"]["yaw"]
    tap("duo-route-1")
    assert pair()["explicit"] == 1 and not pair()["cut"]
    tap("duo-route-3")
    for w, h in [(1024, 728), (390, 844), (320, 645), (844, 390), (568, 320)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function(
            """()=>{
          const box=k=>document.querySelector(k).getBoundingClientRect();
          const panel=box('#wd-panel'), mesh=box('#wd-mesh');
          return mesh.height>52 && panel.bottom<=box('#w-sequence').top &&
            mesh.top>=box('#wd-tools').bottom && mesh.top>box('.w-stage-top').bottom &&
            [...document.querySelectorAll('#wd-tools button,#wd-tools label,#w-camera')].every(n=>
              n.getBoundingClientRect().left>=0 && n.getBoundingClientRect().right<=innerWidth+1);
        }""",
            timeout=7000,
        )
    assert not pair()["views"] and not pair()["shaderErrors"]
    page.keyboard.press("Escape")
    assert pair() is None and page.evaluate(diag + ".paired")
    assert page.evaluate(diag + ".sequence.minute") == 95
    page.keyboard.press("c")
    assert not page.evaluate(diag + ".paired")


def test_learned_walking_response_uses_elapsed_minutes_and_preserves_completed_walk(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    d = "__HWM_STUDIO_API__.world.diagnostics()"

    def tap(k):
        page.locator(f'[data-bk="{k}"]:visible').first.click()

    def main(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    initial = page.inner_text("#w-events")
    page.fill("#w-prompt", "보행 비교 50분마다 시속 3.2km로 5분씩 걷기 vs 50분마다 시속 6km로 5분씩 걷기")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#bk-lab:visible")
    page.wait_for_function(d + ".walking.scene.frames > 0")
    lab = page.evaluate(d + ".walking")
    assert lab["matched"] == [1, 2] and lab["at"] == 45 and lab["tick"] == 60
    assert lab["change"] == pytest.approx(0.42008, abs=0.00001)
    assert lab["scene"]["columns"] == 2 and not lab["scene"]["shaderErrors"]
    assert page.locator("#bk-dots i").count() == 3
    tap("pick-hr")
    assert page.inner_text("#bk-network").strip() == "0.0"
    assert "+5.43" in page.inner_text("#bk-legend")
    tap("study")
    assert "6.397" in page.inner_text("#bk-study")
    tap("change")
    assert page.evaluate(d + ".walking.change") < 0
    page.select_option("#bk-method", "duration")
    assert page.evaluate(d + ".walking.change") == 0
    page.select_option("#bk-method", "light")
    tap("raw")
    tap("edit")
    page.fill("#bk-text", "5분마다 10분 걷기")
    tap("parse")
    assert not page.evaluate(d + ".walking.valid")
    assert page.is_disabled("[data-w=breaks-apply]") and page.is_disabled("[data-w=breaks-csv]")
    tap("cancel")
    page.fill('[data-lane="1"][data-i="1"][data-field="amount"]', "4.7")
    assert page.locator("#bk-dots i").count() == 0
    assert page.inner_text("#w-events") == initial
    tap("trial")
    with page.expect_download() as captured:
        main("breaks-csv")
    rows = list(csv.DictReader(io.StringIO(captured.value.path().read_text())))
    assert len(rows) == 181
    assert rows[60]["brno_b_minus_a_bpm"] == "0" and not rows[125]["brno_b_minus_a_bpm"]
    assert float(rows[60]["b_minus_a_hr_bpm"]) == pytest.approx(0.861, abs=0.001)
    page.set_viewport_size({"width": 320, "height": 620})
    page.wait_for_selector(".bk-mobile:visible")
    if page.locator(".bk-mobile").inner_text().startswith("편집"):
        page.locator(".bk-mobile").click()
    page.wait_for_function("""() => {
      const panel = document.querySelector('#bk-lab');
      return panel.dataset.panel === 'true' && panel.scrollWidth <= panel.clientWidth + 1;
    }""")
    tap("goto-1-1")
    lab = page.evaluate(d + ".walking")
    assert lab["tick"] == 103 and lab["scene"]["active"] == [3.2, 6]
    assert lab["scene"]["camera"] == "legs"
    page.set_viewport_size({"width": 1440, "height": 870})
    main("breaks-apply")
    page.wait_for_selector("#w-sequence:visible")
    assert page.evaluate(d + ".minute") == 148 and page.evaluate(d + ".paired")
    assert page.evaluate(d + ".walking") is None
    assert "15분" in page.inner_text("#w-events")
    main("undo")
    assert page.inner_text("#w-events") == initial


def test_forecast_replay_preserves_first_issue_and_suppresses_future_revisions(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def main(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def tap(k):
        page.locator(f'[data-wi="{k}"]:visible').first.click()

    def diag():
        return page.evaluate("__HWM_STUDIO_API__.world.diagnostics().issued")

    def ask(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector('[data-w="roll-apply"]:enabled')

    def download(method, key):
        with page.expect_download() as event:
            method(key)
        return list(csv.DictReader(io.StringIO(event.value.path().read_text())))

    initial = page.inner_text("#w-events")
    ask("예측 재생 초코파이 두 개 먹고 20분 걷기, 물 250mL, 한시간 뒤 소변")
    assert page.is_checked("#pp-trace")
    original = download(main, "roll-export")
    main("roll-apply")
    page.wait_for_selector("#w-issued:visible")

    def seek(t):
        page.fill("#wi-lead", str(t))

    assert diag()["count"] == 24 and diag()["origin"] == "body"
    seek(35)
    prior = page.text_content("#wi-issued")
    assert "+4.74" in prior
    seek(30)
    tap("revise")
    assert diag()["rev"] == 75 and diag()["active"] == 80
    assert page.text_content("#wi-issued") == prior and "+9.31" in page.text_content("#wi-update")
    page.click("#wi-source")
    rows = download(tap, "save")
    assert len(rows) == len(original) == 24
    for i, (r, ref) in enumerate(zip(rows, original, strict=True)):
        assert r["revision_day_min"] == ("75" if i >= 6 else "")
        assert bool(r["update_b_glucose_mg_dl"]) == (i >= 6)
        for k in ("a_glucose_mg_dl", "a_pulse_bpm", "b_glucose_mg_dl", "b_pulse_bpm"):
            assert abs(float(ref[k]) - float(r["issued_" + k])) <= 0.000051
    for key, expected in [("issued", 4.741537), ("update", 9.306657)]:
        row = rows[6]
        gap = float(row[key + "_b_glucose_mg_dl"]) - float(row[key + "_a_glucose_mg_dl"])
        assert gap == pytest.approx(expected, abs=2e-6)
    seek(25)
    assert diag()["rev"] is None and not page.is_visible("#wi-update")
    assert not any(r["update_b_pulse_bpm"] for r in download(tap, "save"))
    page.click("#wi-source")
    page.fill("#w-position", "20")
    assert not page.is_visible("#wi-plot")
    assert page.is_disabled('[data-wi="save"]')
    tap("return")
    assert diag()["active"] is None and page.is_visible("#wi-plot")
    page.press("#wi-lead", "ArrowRight")
    assert diag()["active"] == 50 and not page.is_visible("#wi-update")
    seek(30)
    assert diag()["rev"] == 75 and "—" in page.inner_text("#wi-update")
    seek(35)
    assert page.text_content("#wi-issued") == prior and "+9.31" in page.text_content("#wi-update")
    tap("key-1")
    tap("col-1")
    assert diag()["column"] == 1 and diag()["key"] == "hr"
    seek(120)
    assert page.is_disabled('[data-wi="revise"]')
    tap("undo")
    assert diag()["rev"] is None
    tap("close")
    assert diag() is None
    main("undo")
    assert page.inner_text("#w-events") == initial

    ask("예측 재생 10분 걷기")
    page.click('[data-pp-view="file"]')
    history = ["offset_min,glucose_mg_dl,pulse_bpm"] + [f"{i},147.2345,91" for i in range(-120, 0, 5)]
    page.set_input_files(
        "#pp-upload", {"name": "test.csv", "mimeType": "text/csv", "buffer": "\n".join(history).encode()}
    )
    page.wait_for_selector("#pp-reset:enabled")
    assert not page.is_checked("#pp-trace")
    page.check("#pp-trace")
    main("roll-apply")
    seek(30)
    assert diag()["origin"] == "csv" and page.is_disabled('[data-wi="revise"]')
    assert "147.2345" not in page.text_content("#w-issued")
    page.click("#wi-source")
    assert "147.2345" not in str(download(tap, "save"))
    main("undo")
    assert diag() is None


def test_meal_quantities_transfer_frozen_and_reissued_values_with_both_bodies(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def main(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    def tap(k):
        page.locator(f'[data-ds="{k}"]:visible').first.click()

    def tap_forecast(k):
        page.locator(f'[data-wi="{k}"]:visible').first.click()

    def diag():
        return page.evaluate("__HWM_STUDIO_API__.world.diagnostics().issued")

    def ask(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#ds-desk[aria-busy=false]:visible")

    ko = "식사량 분석 초코파이 한상자 먹고 한시간뒤에 쉬를 할때"
    initial = page.inner_text("#w-events")
    ask(ko)
    assert page.input_value("#ds-grams") == "300"
    assert "300 → 150" in page.inner_text("#ds-inputs")
    assert "3건 · 2명" in page.inner_text("#ds-support")
    assert "0.80" in page.inner_text("#ds-estimate")
    assert "106.71" in page.inner_text("#ds-table")
    page.select_option("#ds-group", "size")
    assert "234건" in page.inner_text("#ds-count")
    tap("site-1")
    assert "9명" in page.inner_text("#ds-count")
    assert "10명 미만" in page.inner_text("#ds-public")
    assert not page.is_visible("#ds-compare")
    page.select_option("#ds-group", "all")
    page.select_option("#ds-compare", "hold_new")
    assert "−0.32" in page.inner_text("#ds-estimate")
    page.select_option("#ds-ref", "original")
    assert page.is_disabled('[data-w="roll-ds-pair"]')
    tap("amt-50")
    assert not page.is_disabled('[data-w="roll-ds-pair"]')
    assert "78 g" in page.inner_text("#ds-weight")
    assert "573건" in page.inner_text("#ds-support")
    assert page.locator("#ds-axis .ds-line").count() == 3
    page.click('[data-ds-curve="clock"]')
    assert page.locator("#ds-axis .ds-line").count() == 4
    tap("metric-2")
    assert page.locator("#ds-axis .ds-line").count() == 1
    assert not page.locator("#ds-axis .ds-cap").count()
    assert "10:05" in page.inner_text("#ds-title")
    assert "0.00504" in page.inner_text("#ds-table") and "0.00449" in page.inner_text("#ds-table")
    with page.expect_download() as event:
        main("roll-ds-csv")
    rows = list(csv.DictReader(io.StringIO(event.value.path().read_text())))
    assert len(rows) >= 50 and len(rows) % 2 == 0
    portion = next(r for r in rows if r["meal_carb_g"] == "50" and r["lead_min"] == "60")
    assert portion["next_void_lead_min"] == "80"
    assert round(float(portion["void_glucose_percent_w_v"]), 5) == 0.00449
    assert abs(float(portion["void_ml"]) - 200) < 0.1
    box = next(r for r in rows if r["meal_carb_g"] == "300" and r["lead_min"] == "60")
    assert box["bin_fat_g"] == "84" and box["gru_fat_g"] == "60"
    assert box["training_people_count"] == "2" and box["clipped"] == "1"
    assert round(float(box["first_glucose_mg_dl"]), 2) == 106.71
    assert page.inner_text("#w-events") == initial
    main("roll-ds-pair")
    page.wait_for_selector("#w-issued:visible")
    assert diag()["at"] == 45 and diag()["rev"] == 75
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().minute") == 125
    assert "78 g" in page.inner_text("#w-events")
    page.fill("#wi-lead", "60")
    tap_forecast("key-0")
    for mode, k in [("issued", "first"), ("update", "new"), ("body", "body")]:
        bar = page.text_content("#wi-" + mode)
        for r in [portion, box]:
            assert f"{float(r[k + '_glucose_mg_dl']):.2f}" in bar
    main("undo")
    assert diag() is None and page.inner_text("#w-events") == initial


def _trajectory_controls(staged_page):
    page, base_url, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base_url, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def main(k):
        page.locator('[data-w="' + k + '"]:visible').first.click()

    def tap(k):
        page.locator('[data-ds="' + k + '"]:visible').first.click()

    def ready():
        page.wait_for_selector("#ds-desk[aria-busy=false]:visible", timeout=16800)

    def ask(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")
        ready()

    def cd(key):
        page.locator('[data-cd="' + key + '"]:visible').first.click()

    def val(key):
        return page.inner_text("#cd-" + key)

    def update(i):
        page.fill("#cd-arrive", str(i))
        page.dispatch_event("#cd-arrive", "input")

    def cell(i, v):
        k = f'[data-cd-i="{i}"]'
        page.fill(k, str(v))
        page.press(k, "Enter")

    def curves():
        return page.locator("#cd-axis .cd-draw").evaluate_all("(els)=>els.map(v=>v.getAttribute('points'))")

    def download():
        with page.expect_download() as ev:
            main("roll-ds-csv")
        assert ev.value.suggested_filename == "trajectory-intervals.csv"
        return list(csv.DictReader(io.StringIO(ev.value.path().read_text())))

    return page, main, tap, ask, cd, val, update, cell, curves, download


def test_trajectory_masks_chart_inputs_and_download(staged_page):
    page, main, tap, ask, cd, val, update, cell, curves, download = _trajectory_controls(staged_page)
    initial = page.inner_text("#w-events")
    ask("예측 범위 초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    page.wait_for_selector("#cd-table:visible")
    assert "89.7%" in val("empirical") and "72.1%" in val("empirical")
    assert page.input_value("#ds-grams") == "300" and "300 → 150" in page.inner_text("#ds-inputs")
    assert "12" in val("used")
    base = val("table")
    paths = curves()
    assert len(paths) == 8 and len(set(paths)) == 8
    cd("seed")
    assert curves() != paths and base == val("table")
    page.uncheck("#cd-samples")
    assert len(curves()) == 0
    page.check("#cd-samples")
    page.select_option("#cd-group", "activity")
    cd("metric-1")
    assert "63.8%" in val("empirical")
    page.select_option("#cd-plan", "recorded")
    assert "80.7%" in val("empirical")
    assert base != val("table")
    rows = download()
    assert len(rows) == 36
    assert rows[0]["end_min"] == "35" and rows[0]["sensor"] == "glucose"
    assert rows[-1]["policy"] == "recorded"
    assert abs(float(rows[10]["first_gru"]) - 106.71) < 0.01
    cd("site-1")
    assert page.input_value("#cd-group") == "all"
    page.select_option("#cd-group", "size")
    assert "10" in val("caption")
    cd("site-0")
    page.select_option("#cd-group", "all")
    page.select_option("#cd-plan", "index")
    cd("metric-0")
    assert val("table") == base
    cd("edit")
    actual = page.locator("#cd-cells input").evaluate_all(
        "(els)=>els.map(e=>[+e.dataset.cdI,e.valueAsNumber])"
    )
    assert [k for k, v in actual] == list(range(0, 12, 2)) + list(range(1, 12, 2))
    assert all(v > 110 for k, v in actual[:6])
    assert all(v < 75 for k, v in actual[6:])
    assert page.locator("#cd-axis .cd-y").evaluate_all("els=>els.every(e=>e.clientHeight<20)")
    cell(10, 230)
    assert page.input_value('[data-cd-i="10"]') == "230" and page.input_value('[data-cd-i="11"]') == "57.31"
    edited = val("table")
    assert edited != base and "편집" in val("used")
    assert "기준 실험" in val("caution")
    cell(11, "")
    assert "11" in val("used")
    cell(0, 1001)
    assert page.is_visible("#cd-issue")
    cd("reset")
    assert val("table") == base
    for mask, n in [("glucose", 6), ("pulse", 6), ("last", 2), ("both", 12)]:
        page.select_option("#cd-mask", mask)
        assert str(n) + "개" in val("used")
        assert page.locator("#cd-cells input:not([disabled])").count() == n
        ids = page.locator("#cd-cells input:not([disabled])").evaluate_all(
            "(els)=>els.map(e=>+e.dataset.cdI)"
        )
        if n == 6:
            assert all(i % 2 == int(mask == "pulse") for i in ids)
        if n == 2:
            assert ids == [10, 11]
    update(0)
    assert "0개" in val("used")
    assert "90.5%" in val("empirical")
    assert len(download()) == 48
    update(3)
    assert "15분" in val("target")
    update(6)
    assert val("table") == base
    cd("lead-120")
    assert "+120" in val("pick")
    axis = page.locator("#cd-axis")
    axis.press("Home")
    assert "+35" in val("pick")
    axis.press("ArrowRight")
    assert "+40" in val("pick")
    bbox = axis.bounding_box()
    page.mouse.click(bbox["x"] + 0.5 * bbox["width"], bbox["y"] + 0.33 * bbox["height"])
    assert "+60" in val("pick")
    cell(11, 106)
    tap("amt-50")
    assert "12개" in val("used") and "편집" not in val("used")
    assert page.input_value("#ds-grams") == "50"
    tap("view-0")
    assert not page.is_visible("#cd-table")
    tap("metric-2")
    assert "0.00449" in page.inner_text("#ds-table")
    tap("view-1")
    assert page.is_visible("#cd-table")
    page.set_viewport_size({"width": 320, "height": 650})
    cd("edit")
    assert page.locator("#ds-desk").evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert page.locator("#cd-results").evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert page.inner_text("#w-events") == initial
    page.set_viewport_size({"width": 390, "height": 830})
    cd("edit")
    cd("metric-1")
    update(4)
    cell(7, 152.5679)
    page.locator("#cd-axis").press("ArrowRight")
    assert "+65" in val("pick")
    expect = page.locator("#cd-table strong").nth(1).inner_text()
    interval = page.locator("#cd-table .cd-card").nth(1).locator(".ds-row b").nth(1).inner_text()
    page.select_option("#ds-ref", "original")
    main("roll-ds-pair")
    page.wait_for_selector("#w-issued:visible")

    def seek(t):
        page.fill("#wi-lead", str(t))

    def wi(k):
        page.click('[data-wi="' + k + '"]')

    def shade():
        return page.locator("#wi-paths polygon.wi-shade").count()

    assert page.input_value("#wi-lead") == "65"
    assert page.is_visible("#wi-conditional")
    assert expect in page.inner_text("#wi-interval") and interval in page.inner_text("#wi-interval")
    assert "152.5679" not in page.text_content("#w-issued")
    assert shade() == 1
    wi("col-2")
    assert not page.is_visible("#wi-conditional") and shade() == 0
    wi("col-1")
    seek(15)
    assert not page.is_visible("#wi-conditional") and shade() == 0
    seek(20)
    assert not page.is_visible("#wi-conditional") and shade() == 1
    seek(25)
    assert page.is_visible("#wi-conditional")
    assert not page.is_visible("#wi-update")
    seek(65)
    assert page.is_visible("#wi-update")
    wi("undo")
    assert expect in page.inner_text("#wi-interval") and not page.is_visible("#wi-update")
    wi("key-0")
    assert "mg/dL" in page.inner_text("#wi-interval")
    wi("key-1")
    assert expect in page.inner_text("#wi-interval")

    assert page.locator("#wi-conditional").evaluate("e=>e.scrollWidth<=e.clientWidth")
    page.set_viewport_size({"width": 1440, "height": 900})
    main("undo")
    assert not page.is_visible("#w-issued")
    assert page.inner_text("#w-events") == initial


def test_late_reading_and_pulse_width_in_meal_view(staged_page):
    page, main, _, ask, cd, val, update, cell, _, download = _trajectory_controls(staged_page)
    ask("예측 범위 초코파이 두 개 먹고 20분 걷기")
    page.click("#pw-panel summary")

    def pw(k):
        return page.inner_text("#pw-" + k)

    assert page.is_visible("#pw-traces")
    page.select_option("#pw-group", "later_only")
    assert "48.6%" in pw("scores") and "43.6%" in pw("scores")
    assert "99" in pw("n")

    def width_csv():
        with page.expect_download() as event:
            cd("save")
        assert event.value.suggested_filename == "pulse-width.csv"
        return list(csv.DictReader(io.StringIO(event.value.path().read_text())))

    table = width_csv()
    assert [row["scale_method"] for row in table] == ["original", "constant", "pulse"]
    assert len({row["center"] for row in table}) == 1
    page.select_option("#cd-plan", "recorded")
    assert "76.5%" in pw("scores")
    page.select_option("#cd-plan", "index")
    base = val("table")
    page.select_option("#cd-group", "size")
    page.select_option("#cd-mask", "extra_pulse")
    assert page.input_value("#cd-group") == "all"
    assert page.is_visible("#cd-later") and "mg/dL" not in val("later")
    assert "13" in val("used")
    assert "16.0" in val("empirical")
    assert not page.is_visible("#pw-traces")
    assert page.is_disabled("[data-cd=save]")
    assert val("table") != base
    assert page.locator("#cd-axis .cd-reading").count() == 6
    cd("metric-1")
    assert page.locator("#cd-axis .cd-reading").count() == 7
    page.select_option("#cd-mask", "extra_pair")
    assert "14" in val("used") and "mg/dL" in val("later")
    rows = download()
    assert len(rows) == 30
    assert rows[0]["end_min"] == "50" and rows[0]["mask"] == "extra_pair"
    assert rows[0]["observations"] == "14"
    cd("metric-0")
    assert "12.0" in val("empirical")
    cd("site-1")
    assert page.is_disabled("#pw-group")
    assert "12.5" in val("empirical")
    cd("site-0")
    cd("width")
    assert page.input_value("#cd-mask") == "both"
    assert page.is_visible("#pw-traces") and val("table") == base
    cd("edit")
    cell(11, 135.9)
    assert table != width_csv() and page.is_visible("#pw-alert")
    cell(11, "")
    assert not page.is_visible("#pw-traces")
    cd("width")
    assert table == width_csv()
    cd("edit")
    page.select_option("#cd-mask", "extra_pair")
    update(3)
    assert page.input_value("#cd-mask") == "both"
    assert "15" in val("time")
    page.select_option("#cd-mask", "extra_pair")
    assert "45" in val("time")
    assert "45" in page.get_attribute("#cd-arrive", "aria-valuetext")
    page.locator("#cd-axis").press("Home")
    assert "+50" in val("pick")
    target = page.locator("#cd-table strong").nth(1).inner_text()
    main("roll-ds-pair")
    page.wait_for_selector("#w-issued:visible")
    assert page.input_value("#wi-lead") == "50" and target in page.inner_text("#wi-interval")
    page.fill("#wi-lead", "40")
    assert not page.is_visible("#wi-conditional")
    assert page.locator(".wi-shade").count() == 0
    page.fill("#wi-lead", "50")
    assert target in page.inner_text("#wi-interval")
    main("undo")
    assert not page.is_visible("#w-issued")


def test_specimen_trace_keeps_both_clocks_and_decomposes_real_schedule_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def action(name, scope="sp"):
        page.locator(f'[data-{scope}="{name}"]:visible').first.click()

    def drag(name, value):
        page.fill("#" + name, str(value))
        page.dispatch_event("#" + name, "input")

    def records():
        with page.expect_download() as download:
            action("specimen-export", "w")
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    def measure():
        return {
            k: page.inner_text("#sp-" + k)
            for k in ("percent", "concentration", "target", "inBladder-ml", "enRoute-ml", "later-ml")
        }

    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    page.fill("#w-prompt", "검체 추적 초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#rv-mesh:visible")
    assert page.evaluate(diag + ".minute") == 80
    assert "160 g" in page.inner_text("#sp-warning")
    assert page.input_value("#sp-end") == "80"
    assert page.input_value("#sp-minute") == "20"
    defaults = measure()
    assert "164.0 mL" in defaults["target"] and "9.800 mg" in defaults["target"]
    assert defaults["percent"] == "0.00598"
    assert defaults["concentration"] == "5.98"
    action("start")
    at_start = measure()
    assert at_start["inBladder-ml"] == "100.0 mL"
    assert at_start["enRoute-ml"] == "4.0 mL"
    assert at_start["later-ml"] == "60.0 mL"
    action("finish")
    assert page.inner_text("#sp-inBladder-ml") == "164.0 mL"
    assert "배뇨 직전" in page.inner_text("#sp-summary")
    action("mg")
    action("mixed")
    drag("sp-delay", 9)
    rows = records()
    assert len(rows) == 82 and rows[0]["model"] == "mixed" and rows[0]["mean_min"] == "9"
    assert rows[0]["source"] == "opening_bladder" and rows[1]["source"] == "opening_transit"
    assert abs(sum(float(r["share_ml"]) for r in rows) - 164) < 1e-7
    assert abs(sum(float(r["share_glucose_mg"]) for r in rows) - float(rows[0]["target_glucose_mg"])) < 1e-7
    assert all(r["selection"] == "simulated_void" for r in rows)
    assert all("초코파이" not in str(r) for r in rows)
    drag("sp-end", 45)
    assert page.input_value("#sp-minute") == "45"
    assert "배뇨 없이" in page.inner_text("#sp-target")
    assert records()[-1]["selection"] == "bladder_contents"
    page.select_option("#sp-choice", "80")
    action("restore")
    drag("sp-minute", 20)
    assert measure() == defaults
    page.select_option("#rv-focus", "cell")
    assert page.text_content("#rv-factor") == "4.8×"
    page.locator("#rv-mesh").scroll_into_view_if_needed()
    action("cells", "rv")
    action("shell", "rv")
    assert page.locator('[data-rv="blood"]').is_disabled()
    action("reset", "rv")
    drag("rv-slice", 52)
    assert page.inner_text("#rv-depth") == "52%"
    action("tract", "rv")
    assert "mm" in page.inner_text("#rv-tag")
    page.wait_for_function("document.querySelector('#rv-volume').textContent.includes('116.0 mL')")
    page.press("#rv-mesh", "Home")
    page.set_viewport_size({"width": 320, "height": 690})
    assert not page.evaluate("""() => [...document.querySelectorAll('#sp-study, #sp-study button, .sp-grid, .sp-head')]
          .some(e => e.clientWidth>0 && e.scrollWidth>e.clientWidth+2)""")
    action("back")
    page.wait_for_selector("#pf-model:visible")
    assert page.input_value("#pf-minute") == "80"
    action("test-specimen", "pf")
    assert measure() == defaults
    page.keyboard.press("Escape")
    page.wait_for_selector("#w-dialog", state="hidden")
    assert page.evaluate(diag + ".minute") == 80
    action("sample-trace-80", "w")
    page.wait_for_selector("#sp-study:visible")
    assert measure() == defaults
    page.keyboard.press("Escape")
    action("sample-time-80", "w")
    assert page.evaluate(diag + ".minute") == 80


def test_held_trajectory_scores_stay_frozen_through_a_local_fit(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    page.emulate_media(reduced_motion="reduce")

    def tap(name, scope="ht"):
        page.locator(f'[data-{scope}="{name}"]:visible').first.click()

    def save(label):
        with page.expect_download() as download:
            tap("humet-" + label, "w")
        return download.value.path().read_text()

    events = page.inner_text("#w-events")
    page.fill("#w-prompt", "대사 학습법 비교")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#ht-methods:visible")
    report = page.inner_text("#ht-scores")
    assert "15.32" in report and "15.23" in report and "+2.87" in report
    assert "−0.74" in page.inner_text("#ht-metrics")
    rows = list(csv.DictReader(io.StringIO(save("csv"))))
    assert len(rows) == 15 and {r["target"] for r in rows} == {"B_minus_A"}
    assert not rows[0]["hourly_mae"] and float(rows[9]["trajectory_mean"]) < 0
    tap("target-1")
    assert "81.63" in page.inner_text("#ht-metrics")
    tap("view-1")
    assert page.is_visible("#ht-scale")
    tap("sequence")
    assert "288.96" in page.inner_text("#ht-diagnostic")
    tap("editor-2")
    weights = json.loads(save("weights"))
    assert weights["objective"] == "trajectory" and weights["training"]["gradient_max"] <= 1e-5
    assert len(weights["training"]["losses"]) == weights["training"]["iterations"] + 1
    page.select_option("#ht-memory", "0")
    page.select_option("#ht-penalty", "100")
    assert "479.71" in page.inner_text("#ht-diagnostic")
    tap("mode-0")
    tap("target-0")
    assert report == page.inner_text("#ht-scores")
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 320, "height": 650})
    page.fill("#w-prompt", "대사 연속 학습 영양 음료 마시고 두 시간 뒤 자전거")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#ht-lab:visible")
    assert page.input_value("#ht-at-2") == "cycling"
    assert page.eval_on_selector("#ht-root", "e => e.scrollWidth <= e.clientWidth + 1")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == events


def test_humet_external_inputs_and_future_scores_are_separate(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    page.emulate_media(reduced_motion="reduce")

    def tap(name):
        page.locator(f'[data-ht="{name}"]:visible').first.click()

    def export():
        with page.expect_download() as download:
            page.click('[data-w="humet-csv"]')
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    events = page.inner_text("#w-events")
    page.fill("#w-prompt", "대사 외부 시험")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#ht-external:visible")
    assert "28/36" in page.inner_text("#ht-negative")
    assert "+1.67" in page.inner_text("#ht-external-score")
    tap("time-1")
    assert "채점" in page.inner_text("#ht-under")
    values = export()
    assert len(values) == 9 and not values[3]["issued_mae_120"]
    assert values[3]["updated_state_or_mean"] == values[3]["observed_mean"]
    assert abs(float(values[6]["updated_mae_120"]) - 31.511) < 0.001
    tap("gate-1")
    tap("gate-0")
    tap("gate-2")
    assert "0/36" in page.inner_text("#ht-negative")
    assert page.inner_text("#ht-external-score").count("29.84") == 2
    tap("metric-2")
    tap("target-1")
    page.select_option("#ht-trial", "3")
    tap("gate-0")
    tap("gate-1")
    assert "16/32" in page.inner_text("#ht-negative")
    assert page.is_hidden("#ht-gate-2") and page.is_hidden('[data-ht="metric-2"]')
    values = export()
    assert len(values) == 6 and values[0]["view"] == "A"
    assert all(r["included_channels_GIL"] == "mask_11" for r in values)
    page.select_option("#ht-learner", "1")
    assert "0/32" in page.inner_text("#ht-negative")
    tap("view-1")
    assert "경과 시간" in page.inner_text("#ht-scale")
    tap("mode-1")
    tap("time-4")
    tap("mode-0")
    assert page.is_visible("#ht-external") and page.is_hidden('[data-ht="time-4"]')
    tap("question-1")
    assert page.is_visible("#ht-methods") and page.is_visible('[data-ht="time-4"]')
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == events


def test_humet_midcourse_readings_only_change_subsequent_forecasts(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    page.emulate_media(reduced_motion="reduce")

    def tap(name):
        page.locator(f'[data-ht="{name}"]:visible').first.click()

    def export():
        with page.expect_download() as download:
            page.click('[data-w="humet-csv"]')
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    events = page.inner_text("#w-events")
    page.fill("#w-prompt", "대사 학습 영양 음료, 13시 혈당 140, 14시 자전거")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#ht-observe:visible")
    assert page.inner_text("#ht-issued-0") == "116.17"
    assert page.inner_text("#ht-state-0") == "140.00"
    assert "103.05" in page.inner_text("#ht-impact")
    values = export()
    assert float(values[3]["B_reading"]) == 140
    assert not values[4]["B_reading"]
    assert values[3]["B"] == values[3]["B_original_forecast"]
    assert values[6]["B"] != values[6]["B_original_forecast"]
    tap("view-1")
    assert page.locator('[data-correction="B"]').count() == 1
    page.press("#ht-gain", "Home")
    assert all(r["B"] == r["B_original_forecast"] for r in export())
    page.press("#ht-gain", "End")
    tap("objective-1")
    assert "99.65" in page.inner_text("#ht-impact")
    tap("hour-1")
    page.fill("#ht-receive-1", "0")
    assert page.inner_text("#ht-state-1") == "0.00"
    page.fill("#ht-receive-2", "61")
    assert page.is_visible("#ht-unfit")
    page.fill("#ht-receive-2", "19")
    assert page.is_hidden("#ht-unfit")
    tap("side-0")
    tap("copy")
    assert all(float(r["B_minus_A"]) == 0 for r in export())
    tap("jump-3")
    tap("clear")
    assert "B · 13" not in page.inner_text("#ht-impact")
    tap("editor-0")
    page.fill("#ht-entry", "15시 혈당 119, 인슐린 133")
    page.press("#ht-entry", "Enter")
    assert page.is_visible("#ht-error") and not export()[9]["B_reading"]
    page.set_viewport_size({"width": 320, "height": 650})
    page.fill("#ht-entry", "15시 혈당 119, 인슐린 15")
    page.press("#ht-entry", "Enter")
    assert page.inner_text("#ht-state-0") == "119.00"
    assert page.eval_on_selector("#ht-root", "e => e.scrollWidth <= e.clientWidth + 1")
    tap("reset")
    assert not page.is_visible("#ht-revision")
    assert all(not r["A_reading"] and not r["B_reading"] for r in export())
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == events


def test_plain_text_can_run_as_motion_without_an_action_prefix(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()
        if k == "sequence-stop" and not page.is_visible("#w-prompt"):
            tap("tab-entry")

    def seq():
        return page.evaluate("__HWM_STUDIO_API__.world.diagnostics().sequence")

    page.fill("#w-prompt", "얘가 초코파이 한상자 먹고 한시간뒤에 쉬를 할때 상태에 따라 당분 비율까지 맞추고 내부 시뮬까지 되면 재밌겠다")
    tap("animate")
    assert seq()["minute"] == 0 and not seq()["playing"]
    assert "300 g" in page.inner_text("#w-events")
    events = page.text_content("#w-events")
    page.fill("#w-position", "80")
    assert seq()["current"]["sample"]["ml"] == pytest.approx(164)
    tap("sequence-stop")
    tap("animate")
    assert seq()["minute"] == 0 and page.text_content("#w-events") == events
    tap("sequence-stop")
    page.fill("#w-prompt", "지원하지않는입력")
    tap("animate")
    assert seq() is None and page.text_content("#w-events") == events
    page.fill("#w-prompt", "물 310mL 마시고 19분 걷기")
    page.press("#w-prompt", "Control+Enter")
    assert seq()["minute"] == 0 and not seq()["playing"]
    tap("sequence-stop")
    page.locator("#w-append").check()
    page.fill("#w-prompt", "15분 뒤 물 270mL")
    tap("animate")
    events = page.inner_text("#w-events")
    assert "310" in events and "270" in events
    assert seq()["minute"] == 0


def test_two_meal_plot_edits_the_selected_assays_but_never_the_study(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:first-child:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)

    def tap(name, scope="ob"):
        page.locator(f'[data-{scope}="{name}"]:visible').first.click()

    def save():
        with page.expect_download() as download:
            tap("observer-csv", "w")
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    def fill(title):
        page.fill("#w-prompt", title)
        page.press("#w-prompt", "Enter")

    events = page.inner_text("#w-events")
    fill("두 끼 비교 점심 혈당 132 인슐린 47 저녁 혈당 116 인슐린 64")
    page.wait_for_selector("#ob-space[data-mesh]")
    assert "+17.22" in page.inner_text("#ob-compare") and "−5.14" in page.inner_text("#ob-compare")
    first = save()
    assert len(first) == 16 and {r["source"] for r in first} == {"hypothetical"}
    page.press("#ob-space", "ArrowRight")
    assert page.input_value("#ob-n-1-2") == "117"
    tap("side-0")
    page.press("#ob-space", "ArrowDown")
    assert page.input_value("#ob-n-0-3") == "46"
    page.fill("#ob-n-0-0", "42")
    assert page.is_disabled('[data-w="observer-csv"]')
    page.fill("#ob-n-0-0", "94")
    tap("match")
    assert all(float(r["dinner_minus_lunch_120"]) == 0 for r in save())
    tap("reset")
    assert first == save()
    page.select_option("#ob-penalty", "10")
    changed = save()
    for old, new in zip(first, changed, strict=True):
        assert (old["final_120"] == new["final_120"]) == (old["policy"] in ("replace", "preserve"))
    page.fill("#ob-input", "dinner insulin 55 kg")
    page.press("#ob-input", "Enter")
    assert page.is_visible("#ob-message.ob-bad") and changed == save()
    page.fill("#ob-input", "저녁 식전 혈당 92 식후 60분 인슐린 55")
    page.press("#ob-input", "Enter")
    assert page.input_value("#ob-n-1-0") == "92" and page.input_value("#ob-n-1-3") == "55"
    tap("tab-1")
    assert "7.53" in page.inner_text("#ob-principal")
    fixed = save()
    assert len(fixed) == 14 and {r["source"] for r in fixed} == {"Warwick_v1"}
    assert {r["penalty"] for r in fixed} == {"1"}
    assert {r["n"] for r in fixed} == {"11"}
    page.select_option("#ob-period", "lunch_breakfast")
    page.select_option("#ob-diet", "High Fat")
    assert {r["n"] for r in save()} == {"6"}
    page.select_option("#ob-method", "hourly")
    tap("primary")
    assert fixed == save()
    tap("tab-0")
    assert page.input_value("#ob-penalty") == "10"
    page.set_viewport_size({"width": 320, "height": 640})
    tap("target-1")
    assert "µIU/mL" in page.inner_text("#ob-title")
    assert page.eval_on_selector("#ob-root", "e=>e.scrollWidth<=e.clientWidth+1")
    tap("lab-list", "w")
    tap("observer-lab", "w")
    assert first == save()
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == events
    fill("검사값 보정 실측 평가")
    assert page.is_visible("#ob-archive") and fixed == save()
    tap("humet-lab", "w")
    page.wait_for_selector("#ht-root:visible")
    tap("observer-lab", "w")
    page.wait_for_selector("#ob-space[data-mesh]")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == events


def test_pancreas_cut_respects_the_atlas_axis_and_updates_both_halves(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/pancreas-cut", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#pn-stage[data-mode="cut"][data-resolution="full"]')
    page.context.set_offline(True)

    def press(key):
        page.locator(f'[data-pn="{key}"]:visible').click()

    def export():
        with page.expect_download() as handle:
            press("csv")
        return next(csv.DictReader(io.StringIO(handle.value.path().read_text())))

    stage = page.locator("#pn-stage")
    plane = page.locator("#pn-plane")
    assert plane.get_attribute("data-anterior") == "left"
    all_right = export()
    assert all_right["point_kind"] == "surface"
    assert all_right["retained_side"] == "right"
    assert float(all_right["parenchyma_mm3"]) == pytest.approx(65024.751168)
    assert "74%" in page.inner_text("#pn-volume")
    press("flip")
    left = export()
    assert left["retained_side"] == "left"
    assert plane.get_attribute("data-anterior") == "right"
    assert left["plane_x_mm"] == all_right["plane_x_mm"]
    assert left["distance_mm"] == all_right["distance_mm"]
    assert float(left["retained_mm3"]) + float(all_right["retained_mm3"]) == pytest.approx(
        float(left["parenchyma_mm3"]), abs=0.001
    )
    press("align")
    page.click("#pn-image")
    picked = export()
    assert picked["point_kind"] == "cut"
    assert picked["point_x_mm"] == picked["plane_x_mm"]
    page.press("#pn-saw", "Home")
    assert "100%" in page.inner_text("#pn-volume")
    assert page.input_value("#pn-x") == page.input_value("#pn-saw")
    page.press("#pn-saw", "End")
    assert float(export()["retained_mm3"]) == 0
    press("locate")
    assert export() == picked
    page.set_viewport_size({"width": 320, "height": 690})
    for key in ["#pn-card", "#pn-tools", "#pn-strip", "#pn-controls", "#ch-root"]:
        assert page.locator(key).evaluate("n=>n.clientWidth>=n.scrollWidth-1")
    press("reset")
    assert stage.get_attribute("data-mode") == "window"
    assert export()["retained_mm3"] == ""


def test_whole_body_selection_enters_the_same_pancreas_part(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.keyboard.press("s")
    page.click('[data-w="section-to-1108"]')
    for value, key in (("870", "FJ2629"), ("871", "FJ2630")):
        page.select_option("#w-cross-part", value)
        page.click('[data-w="pancreas-study"]')
        page.wait_for_selector('#pn-stage[data-resolution="full"]')
        assert page.input_value("#pn-part") == key
        page.keyboard.press("Escape")
        assert page.input_value("#w-cross-part") == value
    assert page.evaluate("__HWM_STUDIO_API__.world.diagnostics().section.plane") == [0, -1, 0, 1.108]


def test_pancreas_lazy_verified_study_probes_the_same_surface_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    calls = []

    def broken(route):
        # Valid gzip and exact byte count, wrong content. The fallback raw
        # request must also be verified before any reference part is used.
        url = route.request.url
        calls.append(url)
        data = bytes(156_526)
        route.fulfill(body=gzip.compress(data) if url.endswith(".bin") else data)

    def press(key):
        page.locator(f'[data-pn="{key}"]:visible').click()

    def export():
        with page.expect_download() as handle:
            press("csv")
        return next(csv.DictReader(io.StringIO(handle.value.path().read_text())))

    page.route("**/assets/hwm_pancreas-*", broken)
    page.goto(base + "#world/glucose", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    old = page.inner_text("#ch-estimate")
    assert not calls
    page.click('[data-ch="tab4"]')
    stage = page.locator("#pn-stage")
    page.wait_for_selector('[data-pn="retry"]:visible')
    assert any(url.endswith(".parts") for url in calls)
    assert stage.get_attribute("data-renderer") == "cpu"
    assert stage.get_attribute("data-resolution") == "overview"
    assert export()["resolution"] == "overview"
    page.select_option("#pn-part", "FJ3647")
    press("solo")
    page.unroute("**/assets/hwm_pancreas-*", broken)
    press("retry")
    page.wait_for_selector('#pn-stage[data-resolution="full"][data-fast="false"]')
    assert stage.get_attribute("data-solo") == "FJ3647"
    assert stage.get_attribute("data-part") == "FJ3647"
    page.context.set_offline(True)
    requests = []
    page.on("request", requests.append)
    press("reset")
    press("mode0")
    page.click("#pn-image")
    row = export()
    assert row["selected_key"] == "FJ2629" and row["resolution"] == "reference"
    point, other = (
        [float(row[prefix + k + "_mm"]) for k in "xyz"]
        for prefix in ("point_", "nearest_duct_")
    )
    assert math.dist(point, other) == pytest.approx(float(row["distance_mm"]), abs=2e-6)
    assert float(row["plane_x_mm"]) == point[0]
    assert float(row["parenchyma_area_mm2"]) > 100
    assert float(row["duct_area_mm2"]) > 0
    page.press("#pn-image", "ArrowRight")
    page.press("#pn-image", "Shift+ArrowRight")
    assert stage.get_attribute("data-mode") == "window"
    press("in")
    assert export() == row
    page.press("#pn-plane", "ArrowRight")
    shifted = export()
    assert shifted["plane_x_mm"] != row["plane_x_mm"]
    assert shifted["point_x_mm"] == row["point_x_mm"]
    assert shifted["distance_mm"] == row["distance_mm"]
    press("locate")
    assert export() == row
    page.select_option("#pn-part", "FJ2630")
    press("scale2")
    page.click("#pn-plane")
    assert stage.get_attribute("data-part") == "FJ2630"
    assert float(export()["distance_mm"]) == 0
    press("layer1")
    assert not stage.get_attribute("data-part")
    press("islet")
    page.wait_for_selector("#iq-field[data-cell]")
    page.click('[data-ch="tab4"]')
    assert stage.get_attribute("data-scale") == "2"
    press("blood")
    page.wait_for_selector('#ch-root[data-mode="3"]')
    page.click('[data-ch="tab0"]')
    assert page.inner_text("#ch-estimate") == old
    assert not requests


def test_home_aperture_falls_back_to_the_same_duct_without_webgl(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/home-duct", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#pn-stage[data-part="FJ2630"][data-resolution="full"]')
    assert not page.locator("#hm-root").count()
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode]")
    page.fill("#hm-input", "몸속 췌장 투시창")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#pn-stage[data-part="FJ2629"]')


def test_webgl_home_window_picks_the_exposed_part_and_preserves_the_day(staged_page):
    stub, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = stub.context.browser.new_page(
        viewport={"width": 1440, "height": 900}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", errors.append)
    page.set_default_timeout(70000)

    def still(key, size):
        page.wait_for_selector(
            f'#hm-root:not([data-quick]) #hm-section[data-part="{key}"][data-window="{size}"]'
        )

    def day():
        return page.locator("#hm-root").evaluate("""n=>{
            const {minute,x,z,actions}=n.dataset;
            return [minute,x,z,actions,n.querySelector('#hm-vitals').textContent];
        }""")

    try:
        if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
            pytest.skip("WebGL 2 unavailable")
        # Only this optional, content-addressed slice is unavailable.
        url = "**/assets/hwm_pancreas-*"
        page.route(url, lambda route: route.abort())
        page.goto(base + "#world/home-pancreas", wait_until="domcontentloaded")
        page.wait_for_selector("#opening", state="hidden")
        page.wait_for_selector('#hm-section[data-resolution="fallback"]')
        still("FJ2629", 100)
        initial = day()
        page.unroute(url)
        quality = page.locator('[data-hm="section-native"]')
        quality.click()
        page.wait_for_selector('#hm-section[data-resolution="full"]')
        quality.click()
        page.wait_for_selector('#hm-section[data-resolution="overview"]')
        quality.click()
        page.wait_for_selector('#hm-section[data-resolution="full"]')
        still("FJ2629", 100)
        # The ray meets the visible pancreas in the aperture. Picking it
        # again deselects it and closes the window. This same ray must
        # now hit the stomach, which is anterior to the gland.
        page.mouse.click(710, 377)
        still("", 0)
        page.mouse.click(710, 377)
        still("FJ2564", 0)
        page.fill("#hm-input", "몸속 췌관 투시창 80%")
        page.press("#hm-input", "Enter")
        still("FJ2630", 80)
        focus = page.locator('[data-hm="section-frame"]')
        assert focus.get_attribute("aria-pressed") == "true"
        focus.click()
        assert focus.get_attribute("aria-pressed") == "false"
        page.press("#hm-aperture", "ArrowLeft")
        assert page.inner_text("#hm-aperture-value") == "79%"
        page.click('[data-hm="pancreas-study"]')
        page.wait_for_selector('#pn-stage[data-part="FJ2630"][data-resolution="full"]')
        page.keyboard.press("Escape")
        still("FJ2630", 79)
        assert quality.get_attribute("aria-pressed") == "true"
        assert focus.get_attribute("aria-pressed") == "false"
        page.context.set_offline(True)
        page.click('[data-hm="section-solo"]')
        assert page.is_hidden("#hm-aperture")
        page.click('[data-hm="section-solo"]')
        assert page.input_value("#hm-aperture") == "79"
        page.click('[data-hm="section-window"]')
        assert page.input_value("#hm-aperture") == "0"
        page.set_viewport_size({"width": 320, "height": 568})
        page.select_option("#hm-structure", "870")
        still("FJ2629", 100)
        assert page.locator("#hm-section").evaluate("n=>n.scrollWidth<=n.clientWidth")
        assert day() == initial
        assert page.get_attribute("#hm-root", "data-section-error") is None
        assert not errors
    finally:
        page.close()


def test_home_bladder_depth_reconciles_partitions_with_the_running_withdrawal(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home-bladder", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode="flat"] #hm-lumen[data-mass]')
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def read():
        return page.locator("#hm-lumen").evaluate("e=>({...e.dataset})")

    original = read()
    assert float(original["shown"]) + float(original["hidden"]) == pytest.approx(100)
    page.fill("#hm-lm-scan", "-21")
    page.wait_for_selector('#hm-lumen[data-offset="-21"]')
    moved = read()
    assert float(moved["shown"]) > float(original["shown"])
    page.click('[data-sl="flip"]')
    page.wait_for_selector('#hm-slice-map[data-removed="negative"]')
    assert read()["shown"] == moved["hidden"]
    assert read()["mass"] == original["mass"]
    with page.expect_download() as saved:
        page.click("#hm-lm-export")
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert len(rows) > 40
    selected = [r for r in rows if r["cut_selected"] == "1"]
    assert len(selected) == 1 and selected[0]["shown_ml"] == moved["hidden"]
    for row in rows:
        assert row["surface"] == "FJ3149"
        for key, pair in (
            ("volume_ml", ("shown_ml", "hidden_ml")),
            ("glucose_mg", ("shown_mg", "hidden_mg")),
            ("outer_mm2", ("wall_mm2", "urine_mm2")),
        ):
            assert sum(float(row[k]) for k in pair) == pytest.approx(float(row[key]), abs=2e-8)

    # A real preview in the synthetic apartment. The partition must follow
    # the uncommitted volume and mass at this second, even within one minute.
    page.keyboard.press("x")
    page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="0"]')
    for at in (20, 80):
        page.press("#hm-seek", "End")
        press("freeze")
        page.wait_for_selector(f'#hm-root[data-paused=true][data-shown="{at}"]')
    page.keyboard.press("x")
    page.wait_for_selector('#hm-section[data-part="FJ3149"] #hm-lumen[data-mass]')
    start = read()
    assert float(start["shown"]) + float(start["hidden"]) == pytest.approx(164)
    page.locator("#hm-seek").evaluate(
        "e=>{e.value=e.max/2;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_selector(f'#hm-lumen:not([data-mass="{start["mass"]}"])')
    mid = read()
    volume = float(mid["shown"]) + float(mid["hidden"])
    assert 40 < volume < 164
    assert float(mid["mass"]) / volume == pytest.approx(float(start["mass"]) / 164)
    page.press("#hm-seek", "End")
    page.wait_for_selector("#hm-lumen", state="hidden")
    assert "40 mL" in page.inner_text("#hm-slice-msg")
    page.press("#hm-seek", "Home")
    page.wait_for_selector(f'#hm-lumen[data-mass="{start["mass"]}"]')
    assert read() == start
    assert page.get_attribute("#hm-root", "data-minute") == "80"
    assert page.get_attribute("#hm-root", "data-actions") == "2"
    assert not errors


def test_home_fixed_plane_uses_the_same_mesh_offline_in_plan_view(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/home-slice", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode="flat"] #hm-slice-map[data-part="FJ2428"]')
    page.context.set_offline(True)
    section = page.locator("#hm-section")
    n = page.locator("#hm-slice-map")
    initial = n.get_attribute("data-area")
    assert float(initial) > 1000
    assert page.is_hidden('[data-sl="face"]')
    assert page.is_hidden('[data-hm="section-5"]')
    page.press("#hm-slice-map", "Shift+ArrowDown")
    page.wait_for_selector('#hm-slice-map[data-offset="367"]')
    assert n.get_attribute("data-area") != initial
    page.click('[data-hm="section-reset"]')
    page.wait_for_selector(f'#hm-slice-map[data-area="{initial}"]')
    page.keyboard.press("x")
    assert section.is_hidden()
    page.keyboard.press("x")
    assert section.is_visible()
    page.set_viewport_size({"width": 320, "height": 568})
    page.fill("#hm-input", "몸속 폐 가로 단면")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-slice-map[data-part=""][data-offset="398"]')
    assert page.is_hidden("#hm-pad")
    assert section.evaluate("n=>n.scrollWidth<=n.clientWidth")
    rect = n.bounding_box()
    page.mouse.click(rect["x"] + rect["width"] * 0.3, rect["y"] + rect["height"] * 0.5)
    page.wait_for_selector('#hm-slice-map[data-part^="lung-right"]')
    assert float(n.get_attribute("data-area")) > 0
    page.fill("#hm-input", "slice kidney coronal")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-section[data-mode="4"] #hm-slice-map[data-plane="coronal"]')
    page.select_option("#hm-structure", "1952")
    page.wait_for_selector('#hm-slice-map[data-part="FJ3149"]')
    assert float(n.get_attribute("data-area")) > 0
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    assert page.get_attribute("#hm-root", "data-actions") == "0"
    assert not errors


def test_webgl_home_fixed_plane_keeps_pose_area_and_day_in_sync(staged_page):
    stub, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = stub.context.browser.new_page(
        viewport={"width": 1440, "height": 900}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", errors.append)
    page.set_default_timeout(70000)

    def still(conditions):
        return page.wait_for_selector(
            "#hm-root:not([data-quick]) #hm-slice-map" + conditions
        ).evaluate("e=>({...e.dataset})")

    def day():
        return page.locator("#hm-root").evaluate("""n=>{
            const {minute,x,z,actions}=n.dataset;
            return [minute,x,z,actions,n.querySelector('#hm-vitals').textContent];
        }""")

    def click(k):
        page.click(f'#hm-section [data-sl="{k}"]')

    try:
        if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
            pytest.skip("WebGL 2 unavailable")
        page.goto(base + "#world/home-slice", wait_until="domcontentloaded")
        page.wait_for_selector("#opening", state="hidden")
        initial = still('[data-plane="axial"][data-part="FJ2428"]')
        assert int(initial["triangles"]) > 1000
        assert float(initial["area"]) > 1000
        start = day()
        page.context.set_offline(True)
        # A click on the exposed 3D cut face resolves a lung. Switch
        # back using the list and scrub a breath within the same minute.
        page.mouse.click(628, 462)
        picked = still('[data-part^="lung-right"]')
        assert picked["offset"] == initial["offset"]
        page.select_option("#hm-structure", "960")
        assert still('[data-part="FJ2428"]')["area"] == initial["area"]
        page.locator("#hm-cycle-track").evaluate("""e=>{
            e.value=320; e.dispatchEvent(new Event('input'));
        }""")
        page.wait_for_selector('#hm-section[data-cycle="held"]')
        held = still(f':not([data-area="{initial["area"]}"])')
        assert held["offset"] == initial["offset"]
        page.click('[data-hm="section-return"]')
        still(f'[data-area="{initial["area"]}"]')
        # A fixed camera, minute and pose must not freeze the GL
        # cut face. Compare only the chest, excluding the 2D inspector.
        chest = {"x": 574, "y": 412, "width": 288, "height": 138}
        page.focus("#hm-slice-map")
        before_cut = page.screenshot(clip=chest)
        page.press("#hm-slice-map", "ArrowUp")
        still(f'[data-offset="{int(initial["offset"]) + 1}"]')
        assert page.screenshot(clip=chest) != before_cut
        click("center")
        still(f'[data-offset="{initial["offset"]}"]')
        page.fill("#hm-slice-angle", "30")
        oblique = still('[data-tilt="30"]')
        assert float(oblique["area"]) > 0
        click("flip")
        assert still('[data-removed="negative"]')["area"] == oblique["area"]
        with page.expect_download() as saved:
            click("csv")
        assert saved.value.suggested_filename == "home-section-axial.csv"
        rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
        chosen = [r for r in rows if r["selected"] == "1"]
        assert len(chosen) > 50
        for row in chosen:
            assert row["surface"] == "FJ2428" and row["removed_side"] == "negative"
            assert float(row["even_odd_area_mm2"]) == pytest.approx(float(oblique["area"]))
            y = float(row["y0_mm"]) - float(row["hip_y_mm"])
            z = float(row["z0_mm"])
            assert y * math.cos(math.pi / 6) + z / 2 == pytest.approx(
                float(oblique["offset"]), abs=1e-6
            )
        page.fill("#hm-slice-angle", "0")
        assert still('[data-tilt="0"]')["offset"] == initial["offset"]
        click("sagittal")
        still('[data-plane="sagittal"][data-removed="positive"]')
        page.fill("#hm-input", "몸속 방광 정면 단면")
        page.press("#hm-input", "Enter")
        renal = still('[data-plane="coronal"][data-part="FJ3149"]')
        assert float(renal["area"]) > 0
        page.set_viewport_size({"width": 320, "height": 568})
        click("fit")
        assert page.locator("#hm-section").evaluate("""n=>{
            const head=n.querySelector('.hm-section-head').getBoundingClientRect();
            const more=n.querySelector('.hm-section-more').getBoundingClientRect();
            return n.scrollWidth<=n.clientWidth && head.bottom<=more.top;
        }""")
        click("toggle")
        assert page.is_hidden("#hm-slice-tools")
        assert page.is_visible("#hm-peel")
        assert day() == start
        assert not errors
    finally:
        page.close()


def test_webgl_pancreas_and_home_return_to_the_same_cutaway(staged_page):
    stub, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = stub.context.browser.new_page(
        viewport={"width": 1100, "height": 760}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", errors.append)
    page.set_default_timeout(55000)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )

    def home(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def state():
        return page.locator("#hm-root").evaluate("""n=>{
            const {x,z,minute,actions}=n.dataset, el=s=>n.querySelector(s);
            return [x,z,minute,actions,el('#hm-vitals').textContent,el('#hm-peel').value,
                el('#hm-structure').value,el('[data-hm=section-solo]').getAttribute('aria-pressed')];
        }""")

    def image(degrees):
        page.locator("#pn-light").evaluate("""(e,value) => {
            e.value=value; e.dispatchEvent(new Event('input'));
            if (document.querySelector('#pn-stage').hasAttribute('data-fast'))
                throw new Error('Previous frame still marked as ready');
        }""", degrees)
        page.wait_for_function("""v=>{
            const stage=document.querySelector('#pn-stage').dataset;
            return document.querySelector('#pn-angle').textContent===v+'°'
                && stage.light===String(v) && stage.fast==='false';
        }""", arg=degrees)
        return page.locator("#pn-image").evaluate("""n=>{
          const g=n.getContext('2d'), data=g.getImageData(0,0,n.width,n.height).data;
          let light=0, warm=0;
          for(let i=0;i<data.length;i+=64) {
            light+=data[i]+data[i+1]+data[i+2];
            if(data[i]>120 && data[i]>data[i+2]+34)warm++;
          }
          return [light,warm];
        }""")

    try:
        if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
            pytest.skip("WebGL 2 unavailable")
        page.goto(base + "#world/home", wait_until="domcontentloaded")
        page.wait_for_selector("#opening", state="hidden")
        page.wait_for_selector("#hm-root[data-mode=follow]")
        page.keyboard.press("x")
        page.wait_for_selector("#hm-root[data-section=true]")
        home("section-3")
        page.select_option("#hm-structure", "870")
        home("section-solo")
        page.press("#hm-peel", "ArrowRight")
        initial = state()
        home("pancreas-study")
        page.wait_for_selector('#pn-stage[data-renderer="webgl2"][data-resolution="full"]')
        page.context.set_offline(True)
        distance = page.inner_text("#pn-distance")
        first, second = image(0), image(128)
        assert min(first[1], second[1]) > 150 and first[0] != second[0]
        assert page.inner_text("#pn-distance") == distance
        page.click('[data-pn="islet"]')
        page.wait_for_selector("#iq-field[data-cell]")
        page.keyboard.press("Escape")
        page.wait_for_selector('#hm-section[data-mode="3"][data-part="FJ2629"]')
        assert state() == initial
        assert not errors
    finally:
        page.close()


def test_open_blood_panel_from_home_and_return_to_the_same_private_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def home(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def state():
        return page.locator("#hm-root").evaluate("""root => {
            const {x,z,minute,actions,balcony}=root.dataset;
            return [x,z,minute,actions,balcony,root.querySelector('#hm-vitals').textContent]
        }""")

    def submit(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    start = state()
    submit("소파에서 7분 쉬기")
    home("run")
    page.wait_for_selector('#hm-root[data-minute="7"][data-busy="false"]')
    recorded = state()
    assert recorded != start
    home("journal")
    home("blood-study")
    page.wait_for_selector('#ch-root[data-mode="3"]')
    page.press("#br-x0", "End")
    page.click('[data-w="home-return"]')
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("혈액 반응 30분 글루카곤 0.7배")
    page.wait_for_selector('#ch-root[data-mode="3"]')
    assert page.inner_text("#br-read3") == "0.70×"
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("혈액 범위 60분")
    page.wait_for_selector('#br-curve[data-origin="60"][data-bands="true"]')
    page.click('[data-bx="visit"]')
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("혈액 곡선 90분")
    page.wait_for_selector('#br-curve[data-origin="90"]')
    page.fill("#bc-in51", "70")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("이자섬 33번 단면 글루카곤만 보여줘")
    page.wait_for_selector("#iq-field[data-cell='183,174,32']")
    assert page.is_disabled('[data-iq="signal1"]')
    page.click('[data-w="home-return"]')
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("이자섬 연결 50 100% 248 0%")
    page.wait_for_selector('#ig-field[data-a="50"][data-b="248"][data-path="199"]')
    page.press("#ig-at", "Home")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("이자섬 경로 232 25%")
    page.wait_for_selector('#it-field[data-trace="232"][data-arc="24.165497"]')
    page.press("#it-field", "End")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    submit("islet trace 145")
    page.wait_for_selector("#iq-warning")
    assert "145" in page.inner_text("#iq-warning")
    assert page.is_hidden("#it-field")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    assert state() == recorded
    home("undo")
    page.wait_for_selector('#hm-root[data-minute="0"]')
    assert not errors


def test_saved_blood_model_and_separate_scoring_need_no_source_rows(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/blood-training", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#ch-root[data-blood="public"]')
    page.context.set_offline(True)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )

    def click(name):
        page.click(f'[data-br="{name}"]')

    def save(key):
        with page.expect_download() as download:
            click(key)
        return download.value.path().read_text()

    def supply(key, data):
        model = key == "model"
        page.set_input_files(
            f"#br-{key}-file",
            {
                "name": "model.json" if model else "study.csv",
                "mimeType": "application/json" if model else "text/csv",
                "buffer": data.encode(),
            },
        )

    original = save("json")
    template = save("template")
    click("sample")
    weights = save("json")
    click("mode0")
    click("center")
    reading = page.inner_text("#br-value1")
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    page.evaluate("location.hash='world/blood-training'")
    page.wait_for_selector('#ch-root[data-blood="public"]')
    supply("model", weights)
    page.wait_for_selector('#ch-root[data-blood="imported"]')
    restored = save("json")
    assert json.loads(restored)["weights"] == json.loads(weights)["weights"]
    supply("model", json.dumps({**json.loads(weights), "penalty": 0.2}))
    page.wait_for_selector("#br-fit-status.br-error")
    assert restored == save("json")
    click("mode1")
    assert page.is_hidden("#br-pop") and not page.locator("#br-table table").count()
    click("test-demo")
    result = save("test-report")
    score = list(csv.DictReader(io.StringIO(result)))
    assert len(score) == 5 and int(score[0]["evaluated_n"]) == 36
    assert float(score[0]["context_mae_log"]) == pytest.approx(0.16278257)
    assert "test_" not in result
    supply("eval", template + template.splitlines()[1])
    page.wait_for_selector("#br-test-status.br-error")
    assert save("test-report") == result
    click("test-clear")
    assert not page.locator("#br-table table").count()
    supply("eval", template)
    page.wait_for_selector("#br-table table")
    assert "48" in page.inner_text("#br-table")
    click("mode0")
    click("center")
    assert page.inner_text("#br-value1") == reading
    assert not page.locator('#br-plot line[stroke-width="12"]').count()
    report = list(csv.DictReader(io.StringIO(save("csv"))))
    assert all(r["observed_over_predicted_p10"] == "" for r in report)
    page.click("#br-read0")
    page.fill("#br-edit0", "1.6399")
    page.press("#br-edit0", "Enter")
    report = save("csv")
    first = next(csv.DictReader(io.StringIO(report)))
    assert float(first["input_over_fasting"]) == pytest.approx(1.6399, abs=1e-12)
    page.click("#br-read0")
    page.fill("#br-edit0", "1.9")
    page.press("#br-edit0", "Escape")
    assert save("csv") == report
    page.click("#br-read0")
    page.fill("#br-edit0", "10000")
    page.press("#br-edit0", "Enter")
    assert page.is_visible("#br-notice.br-error")
    assert save("csv") == report
    click("mode2")
    assert save("json") == restored
    supply("model", original)
    page.wait_for_selector('#ch-root[data-blood="public"]')
    click("mode1")
    assert page.locator("#br-pop option").count() == 4
    assert page.is_hidden('[data-br="test-clear"]')
    assert not errors and not requests


def test_blood_bands_distinguish_point_and_simultaneous_coverage_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/blood-bands", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#bx-view[data-scope="series"][data-pick="15"]')
    page.wait_for_selector("#bx-plot g")
    page.context.set_offline(True)
    observed = []
    page.on("request", lambda r: observed.append(r.url) if r.url.startswith("http") else None)

    def tap(k):
        page.click(f'[data-bc="{k}"]')

    def rows(when):
        with page.expect_download() as saved:
            page.click('[data-br="csv"]')
        assert saved.value.suggested_filename == f"blood-bands-{when}min.csv"
        return list(csv.DictReader(io.StringIO(saved.value.path().read_text())))

    assert page.is_hidden("#bc-display")
    assert page.locator("#bx-plot g").count() == 6
    assert "60" in page.inner_text("#bx-count") and "31" in page.inner_text("#bx-count")
    assert [page.inner_text(f"#bx-rate-{k}") for k in ("point","visit","series")] == [
        "20.8%", "68.0%", "81.0%"
    ]
    assert page.inner_text("#bx-estimate") == "128.6"
    assert page.inner_text("#bx-range") == "84.0 – 197.1"
    assert page.is_hidden("#bx-observation")
    initial = rows(90)
    assert len(initial) == 18 + 3 * 18
    assert sum(r["selected"] == "1" for r in initial) == 18
    assert all(r["role"] != "comparison_only" for r in initial)
    page.check("#bc-reveal")
    assert page.inner_text("#bx-value") == "137.0"
    page.fill("#bc-in60", "720")
    assert page.is_visible("#bx-off")
    assert page.get_attribute("#bx-observation", "data-hit") == "false"
    assert [r for r in rows(90) if r["role"] != "comparison_only"] == initial
    page.click('[data-bx="point"]')
    assert "80.5%" in page.inner_text("#bx-score")
    assert page.inner_text("#bx-estimate") == "128.6"
    assert page.inner_text("#bx-range") != "84.0 – 197.1"
    page.click('[data-bx-pick="0"]')
    assert page.inner_text("#bx-value") == "193.0"
    forecast = page.inner_text("#bx-estimate")
    page.select_option("#bx-select", "6")
    assert page.inner_text("#bx-value") == "720.0"
    page.uncheck("#bc-reveal")
    assert page.is_hidden("#bx-observation") and page.is_hidden("#bx-off")
    tap("at30")
    assert page.locator("#bx-plot g").count() == 3
    assert page.is_hidden("#bx-known")
    page.select_option("#bx-select", "0")
    assert page.inner_text("#bx-estimate") == forecast
    early = rows(30)
    assert len(early) == 12 + 3 * 9
    assert all(int(r["time_min"]) <= 30 for r in early if r["role"] == "input")
    assert [r["value"] for r in early if r["role"] == "forecast"] == [
        r["value"] for r in initial if r["issued_min"] == "30"
    ]
    page.select_option("#bx-method", "own")
    page.click('[data-bx-marker="1"]')
    page.click('[data-bx="visit"]')
    assert page.get_attribute("#bx-view", "data-pick") == "1"
    assert "µU/mL" in page.inner_text("#bx-unit")
    page.fill("#bc-in31", "0")
    assert page.is_visible("#bx-error") and page.is_hidden("#bx-plot")
    assert page.is_disabled('[data-br="csv"]')
    page.fill("#bc-in31", "112")
    page.select_option("#bc-baseline", "zero")
    assert len(rows(30)) == 6 + 3 * 9
    tap("standard")
    assert page.is_hidden("#bx-view") and page.is_visible("#bc-plot")
    assert page.input_value("#bc-in31") == "112"
    tap("bands")
    assert page.is_visible("#bx-plot") and page.input_value("#bx-method") == "own"
    tap("reset")
    assert page.input_value("#bx-method") == "joint"
    assert page.get_attribute("#bx-view", "data-scope") == "series"
    page.set_viewport_size({"width": 320, "height": 640})
    page.wait_for_function("""() => {const n=document.querySelector('#bx-plot');
        return Math.abs(n.clientWidth-n.viewBox.baseVal.width)<=1}""")
    assert page.locator("#ch-root").evaluate("""n=>[n,n.parentElement,
           n.querySelector('#br-curve'),n.querySelector('#bx-view')]
           .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    assert not observed
    page.context.set_offline(False)


def test_blood_curves_separate_revealed_outcomes_and_update_in_place(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/blood-curve", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#br-curve[data-ready="true"]')
    page.wait_for_selector("#bc-plot polyline")
    page.context.set_offline(True)
    observed = []
    page.on("request", lambda r: observed.append(r.url) if r.url.startswith("http") else None)
    before = page.inner_text("#w-events")

    def tap(key):
        page.click(f'[data-bc="{key}"]')

    def rows():
        with page.expect_download() as saved:
            page.click('[data-br="csv"]')
        return list(csv.DictReader(io.StringIO(saved.value.path().read_text())))

    def levels():
        return [page.inner_text(f"#bc-level{i}") for i in range(3)]

    assert page.is_hidden(".is-stage")
    assert page.is_hidden("#br-transfer")
    assert levels() == ["141.1", "61.7", "14.9"]
    assert page.inner_text("#bc-prev") == "153.6"
    assert page.inner_text("#bc-comp") == "150.3"
    assert page.input_value("#bc-in50") == ""
    assert page.is_disabled('[data-bc="to60"]')
    full = levels()
    tap("at30")
    assert page.inner_text("#bc-level0") == "153.6"
    early = rows()
    assert all(int(r["minute"]) <= 30 for r in early if r["role"] == "input")
    assert all(r["role"] != "comparison_only" for r in early)
    page.check("#bc-reveal")
    page.fill("#bc-in41", "80")
    page.fill("#bc-in60", "250")
    assert page.inner_text("#bc-actual") == "250.0"
    assert [r for r in rows() if r["role"] != "comparison_only"] == early
    page.uncheck("#bc-reveal")
    tap("at60")
    assert page.input_value("#bc-in41") == "80"
    assert levels() != full
    assert page.inner_text("#bc-prev") == "153.6"
    assert page.inner_text("#bc-comp") == "150.3"
    assert page.inner_text("#bc-actual") == ""
    page.click('#bc-plot rect[data-target="90"]')
    assert page.get_attribute("#br-curve", "data-target") == "90"
    tap("at90")
    assert page.get_attribute("#br-curve", "data-target") == "120"
    tap("look2")
    assert page.get_attribute("#br-curve", "data-marker") == "total_glp1"
    page.select_option("#bc-compare", "carry")
    assert page.inner_text("#bc-comp") == "17.0"
    page.check("#bc-band")
    assert page.is_visible("#bc-bound")
    page.fill("#bc-in01", "0")
    assert page.is_visible("#bc-invalid")
    assert page.is_disabled('[data-br="csv"]')
    assert page.is_hidden("#bc-display")
    page.select_option("#bc-baseline", "zero")
    assert page.is_hidden("#bc-row0")
    assert page.is_hidden("#bc-invalid")
    assert page.is_enabled('[data-br="csv"]')
    page.fill("#bc-in52", "76")
    assert page.get_attribute("#bc-note", "data-warn") == "true"
    page.press("#bc-slide", "Home")
    assert page.input_value("#bc-in52") == "6.67"
    assert page.get_attribute("#bc-note", "data-warn") == "false"
    page.press("#bc-slide", "End")
    assert page.input_value("#bc-in52") == "39.51"
    assert page.get_attribute("#bc-note", "data-warn") == "false"
    saved = rows()
    assert not any(int(r["minute"]) < 0 for r in saved)
    assert len([r for r in saved if r["role"] == "forecast"]) == 3 * 7
    assert not observed
    page.click('[data-br="mode3"]')
    assert page.is_hidden("#br-curve")
    assert page.is_visible("#br-transfer")
    page.click('[data-br="mode4"]')
    assert saved == rows()
    page.set_viewport_size({"width": 320, "height": 650})
    tap("reset")
    assert levels() == full
    assert page.locator("#ch-root").evaluate("n=>n.scrollWidth<=n.clientWidth")
    assert page.is_hidden(".is-stage")
    assert page.inner_text("#w-events") == before


def test_blood_transfer_uses_disjoint_references_and_keeps_local_fit(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/blood-transfer", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#bt-chart polyline")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def switch(name):
        page.click(f'[data-br="{name}"]')

    def control(name):
        page.click(f'[data-bt="{name}"]')

    def read():
        return [page.inner_text("#bt-" + k) for k in ("before", "after", "other")]

    assert read() == ["0.3517", "0.2601", "0.2841"]
    assert page.is_hidden("#is-field")
    assert page.locator("#bt-dots .bt-ready").count() == 8
    control("marker1")
    page.select_option("#bt-control", "carry")
    assert read() == ["0.0679", "0.0621", "0.0589"]
    control("fraction0")
    assert read()[1] == "0.0601"
    page.press("#bt-k", "End")
    assert page.input_value("#bt-k") == "56"
    page.select_option("#bt-route", "isaksen_to_bath_a")
    assert page.input_value("#bt-k") == "9"
    assert page.locator("#bt-dots i").count() == 10
    control("reset")
    page.select_option("#bt-route", "sugar_to_bath_v")
    assert read() == ["0.5547", "0.2174", "0.2012"]
    with page.expect_download() as response:
        switch("csv")
    rows = list(csv.DictReader(io.StringIO(response.value.path().read_text())))
    assert len(rows) == 9 * 4 * 3 * 2
    assert {row["route"] for row in rows} == {"sugar_to_bath_v"}

    switch("mode2")
    switch("sample")
    switch("mode0")
    page.press("#br-x0", "Home")
    value = page.inner_text("#br-value0")
    switch("depth")
    page.press("#ip-depth", "ArrowDown")
    depth = page.input_value("#ip-depth")
    switch("mode3")
    assert read()[1] == "0.2174"
    page.set_viewport_size({"width": 320, "height": 690})
    assert page.locator("#ch-root").evaluate("n=>n.scrollWidth<=n.clientWidth")
    page.select_option("#bt-route", "isaksen_to_sugar")
    assert read()[1] == "0.2690"
    switch("mode0")
    assert page.input_value("#ip-depth") == depth
    assert page.inner_text("#br-value0") == value
    assert page.get_attribute("#ch-root", "data-blood") == "synthetic"
    assert page.inner_text("#w-events") == before
    assert not errors


def test_blood_partial_shows_only_selected_readings_and_matching_errors(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/blood-partial", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#br-results[data-mask="1"]')
    page.context.set_offline(True)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )
    original = page.inner_text("#w-events")

    def tap(key):
        page.click(f'[data-br="{key}"]')

    def rows(key):
        with page.expect_download() as saved:
            tap(key)
        return list(csv.DictReader(io.StringIO(saved.value.path().read_text())))

    def selection(mask):
        assert page.get_attribute("#br-results", "data-mask") == str(mask)
        for i in range(4):
            active = bool(mask & (1 << i))
            assert page.is_checked(f"#br-use{i}") == active
            assert page.is_visible(f"#br-x{i}") == active
            assert (page.inner_text(f"#br-read{i}") != "—") == active
        assert page.locator(".br-excluded").count() == 4 - mask.bit_count()

    selection(1)
    assert page.inner_text("#br-read0") == "1.70×"
    tap("pick1")
    assert "미관측" in page.get_attribute("#br-plot", "aria-label")
    assert not page.locator('#br-plot [fill="url(#br-glow)"]').count()
    forecast = rows("csv")
    assert not forecast[1]["input_over_fasting"] and not forecast[1]["own"]
    assert all(row["observed_markers"] == "glucose" for row in forecast)
    page.click("#br-combinations summary")
    assert page.locator(".br-subsets button").count() == 16
    comparisons = rows("combinations")
    assert len(comparisons) == 80
    insulin = comparisons[7]
    assert insulin["target"] == "insulin"
    assert insulin["mae_log"] == forecast[1]["loo_context_mae_log"]
    assert f"{float(insulin['mae_log']):.3f}" in page.inner_text("#br-score")
    tap("mask0")
    selection(0)
    assert all(r["common"] == r["context"] for r in rows("csv"))
    tap("mask8")
    selection(8)
    page.locator("#br-use1").press("Space")
    selection(10)
    assert page.locator('#br-plot [fill="url(#br-glow)"]').count() == 1
    tap("center")
    selection(10)
    tap("reset")
    selection(15)
    tap("pick0")
    page.click("#br-read0")
    page.fill("#br-edit0", "1.7")
    page.press("#br-edit0", "Enter")
    tap("mode1")
    tap("test-demo")
    tap("mode0")
    assert page.get_attribute("#br-combinations", "data-cohort") == "test"
    assert len(rows("combinations")) == 160
    page.select_option("#br-score-set", "fit")
    tap("mask1")
    assert forecast == rows("csv")
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.locator("#ch-root").evaluate("n=>n.scrollWidth<=n.clientWidth")
    assert page.inner_text("#w-events") == original
    assert not errors and not requests


def test_blood_response_fits_locally_and_keeps_the_microscope_independent(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/blood-response", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#ch-root[data-mode="3"][data-blood="public"]')
    page.context.set_offline(True)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )
    original = page.inner_text("#w-events")

    def tap(key):
        page.click(f'[data-br="{key}"]')

    def download(key):
        with page.expect_download() as csv_download:
            tap(key)
        return csv_download.value.path().read_text()

    def upload(raw):
        page.set_input_files(
            "#br-file",
            {"name": "study.csv", "mimeType": "text/csv", "buffer": raw.encode()},
        )

    assert page.inner_text("#br-value0") == "1.64×"
    tap("center")
    for j in range(4):
        assert "0.0%" in page.inner_text(f"#br-change{j}")
    page.press("#br-x1", "Home")
    before = [page.inner_text(f"#br-value{j}") for j in range(4)]
    tap("depth")
    assert page.inner_text("#ip-pct1") == "1.19%"
    page.locator("#ip-depth").evaluate(
        "n=>{n.value=33;n.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_selector('#is-field[data-slab="31-34"]')
    assert page.inner_text("#ip-pct1") == "1.64%"
    page.click('[data-ip="1"]')
    assert page.get_attribute('[data-ip="1"]', "aria-pressed") == "true"
    page.press("#ip-depth", "End")
    page.wait_for_selector('#is-field[data-slab="66-68"]')
    assert "67–68" in page.inner_text("#is-hint")
    page.press("#ip-depth", "Home")
    page.wait_for_selector('#is-field[data-slab="0-2"]')
    assert "1–2" in page.inner_text("#is-hint")
    assert before == [page.inner_text(f"#br-value{j}") for j in range(4)]
    tap("depth")
    rows = list(csv.DictReader(io.StringIO(download("csv"))))
    assert len(rows) == 4 and all(
        r["input_min"] == "30" and r["target_min"] == "120" for r in rows
    )
    for r in rows:
        logs = [float(v) for k, v in r.items() if k.startswith("log_term_")]
        assert float(r["context"]) == pytest.approx(
            float(r["common"]) * math.exp(sum(logs))
        )
    tap("mode1")
    page.select_option("#br-pop", "transfer")
    assert "0.390" in page.inner_text("#br-table")
    tap("mode2")
    assert json.loads(download("json"))["n"] == 93
    sample = download("template")
    assert len(sample.splitlines()) == 49
    upload(sample)
    page.wait_for_selector('#ch-root[data-blood="local"]')
    fit = download("json")
    assert json.loads(fit)["n"] == 48 and "demo_" not in fit
    upload(sample + sample.splitlines()[1])
    page.wait_for_selector("#br-fit-status.br-error")
    assert download("json") == fit
    tap("mode1")
    assert not page.is_visible("#br-pop")
    tap("mode2")
    tap("public")
    tap("mode0")
    assert page.inner_text("#br-value0") == "1.64×"
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.locator("#ch-root").evaluate("n=>n.scrollWidth<=n.clientWidth")
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    page.fill("#w-prompt", "혈액 반응 30분 혈당 1.7배 인슐린 8배")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector('#ch-root[data-mode="3"]')
    assert page.inner_text("#br-read0") == "1.70×"
    assert page.inner_text("#br-read1") == "8.00×"
    assert "입력한 관측값만 사용" in page.inner_text("#br-notice")
    assert page.get_attribute("#br-results", "data-mask") == "3"
    assert not page.is_checked("#br-use2")
    assert page.inner_text("#br-read3") == "—"
    assert page.inner_text("#w-events") == original
    assert not requests and not errors


def test_webgl_islet_crop_light_changes_presentation_only(staged_page):
    stub, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = stub.context.browser.new_page(
        viewport={"width": 390, "height": 844}, reduced_motion="reduce"
    )
    errors = []
    page.on("pageerror", errors.append)
    page.set_default_timeout(45000)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )
    try:
        if not page.evaluate("""() => {
             const c = document.createElement('canvas').getContext('webgl2');
             return !!c && c.getParameter(c.MAX_3D_TEXTURE_SIZE) >= 392;
        }"""):
            pytest.skip("WebGL 2 volume textures are unavailable")
        page.goto(base + "#world/islet-sections", wait_until="domcontentloaded")
        page.wait_for_selector("#opening", state="hidden")
        page.click('[data-ir="fine"]')
        page.wait_for_selector('#iq-field[data-sampling="native"]')
        page.context.set_offline(True)
        page.click('[data-is="local"]')

        def average(degrees):
            image = page.wait_for_selector(
                f'#is-field[data-sampling="native"][data-quality="full"][data-lighting="{degrees}"]'
            )
            assert image.get_attribute("data-renderer") == "volume", (
                image.get_attribute("data-fallback")
            )
            return image.evaluate("""e=>{
             const {width:w,height:h}=e, pixels=e.getContext("2d").getImageData(0,0,w,h).data;
             let total=0;
             for(let i=0;i<w*h;i++) total+=pixels[i*4]+pixels[i*4+1]+pixels[i*4+2];
             return total/(w*h);
            }""")

        first = average(0)
        mark = page.inner_text("#is-point")
        page.press("#is-lighting", "End")
        second = average(180)
        assert mark == page.inner_text("#is-point") and "µm" in mark
        assert min(first, second) > 50 and abs(first - second) > 0.02
        page.click('[data-iq="sections"]')
        page.wait_for_selector('#is-field[data-sampling="binned"]')
        assert page.get_attribute("#iq-field", "data-cell") == "479,461,23"
        assert not errors
    finally:
        page.close()


def test_optional_microscopy_is_verified_before_use_and_never_required(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    seen = []
    delayed = []

    def block(route):
        delayed.append(route)

    page.on(
        "request", lambda r: seen.append(r.url) if r.url.endswith(".pack") else None
    )
    page.route("**/islet-*.pack", block)
    page.goto(base + "#world/islet-sections", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#iq-field[data-sampling="binned"]')

    def request():
        with page.expect_request("**/islet-*.pack"):
            page.click('[data-ir="fine"]')
        page.wait_for_selector("#ir-status:visible")

    def cell():
        return page.get_attribute("#iq-field", "data-cell")

    assert not seen
    assert cell() == "183,174,23"
    page.click('[data-iq="pin"]')
    request()
    assert len(delayed) == 1
    page.click('[data-ir="fine"]')  # Cancel the interrupted transfer
    assert cell() == "183,174,23" and page.is_hidden("#ir-status")
    page.unroute("**/islet-*.pack", block)
    # Right size with a wrong digest. It must never enter the decoder.
    size = page.evaluate("HWMStudio.IsletNativeMeta.bytes")
    page.route(
        "**/islet-*.pack",
        lambda route: route.fulfill(status=200, body=bytes(size)),
        times=1,
    )
    request()
    page.wait_for_function(
        "document.querySelector('[data-ir=fine]').textContent.includes('1,024')"
    )
    assert cell() == "183,174,23" and page.is_visible("#ir-status")
    assert page.inner_text("#iq-distance") == "4.8 µm"
    page.click('[data-ir="fine"]')
    page.wait_for_selector('#iq-field[data-sampling="native"]')
    assert len(seen) == 3
    assert cell() == "479,461,23"
    assert page.inner_text("#iq-distance") == "4.9 µm"
    assert page.inner_text("#iq-ruler") == "0.3 µm"
    assert [page.inner_text(f"#iq-s{i}") for i in range(3)] == ["102", "128", "47"]
    page.context.set_offline(True)
    with page.expect_download() as saved:
        page.click('[data-iq="csv"]')
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert [r["sampling"] for r in rows] == ["binned", "native"]
    assert [r["width_x_um"] for r in rows] == ["0.830266", "0.415133"]
    page.click('[data-ir="base"]')
    assert cell() == "183,174,23"
    page.click('[data-ir="fine"]')
    assert cell() == "479,461,23" and len(seen) == 3
    page.press("#iq-X", "End")
    page.press("#iq-Z", "End")
    assert cell() == "1023,461,67"
    assert page.inner_text("#iq-pos0") == "424.9 µm"
    page.click('[data-iq="reset"]')
    assert cell() == "479,461,23"
    assert page.get_attribute('[data-iq="pin"]', "aria-pressed") == "false"
    page.click('[data-is="local"]')
    page.wait_for_selector('#is-field[data-sampling="native"][data-renderer="projection"]')
    assert page.is_hidden("#is-lamp")
    assert page.is_visible("#is-wire")
    page.click('[data-is="slice2"]')
    page.press("#is-depth", "ArrowRight")
    page.wait_for_selector('#is-field[data-slab="23-26"]')
    page.click('[data-iq="sections"]')
    page.wait_for_selector('#is-field[data-sampling="binned"]')
    assert cell() == "479,461,24"
    assert page.is_visible("#iq-field") and page.is_hidden("#is-wire")
    assert len(seen) == 3
    assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#ch-root,#iq-resolution')]
        .every(e=>e.scrollWidth<=e.clientWidth+1)""")


def test_islet_network_connects_selected_traces_without_new_requests(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    seen = []
    page.on("request", lambda r: seen.append(r.url) if r.url.endswith(".pack") else None)
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/islet-network", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#ig-field[data-paint="still"]')
    page.context.set_offline(True)
    image = page.locator("#ig-field")

    def tap(k):
        page.click(f'[data-ig="{k}"]')

    def state():
        return image.evaluate("n=>({...n.dataset})")

    def rows(ids):
        with page.expect_download() as download:
            page.click('[data-iq="csv"]')
        assert download.value.suggested_filename == f"islet-network-{ids}.csv"
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    def fits():
        assert page.locator("#ch-root").evaluate("""n=>[n,n.parentElement,
            n.querySelector('#ig-main'), n.querySelector('#ig-info'),
            n.querySelector('#iq-tools')].every(e=>e.scrollWidth<=e.clientWidth+1)""")

    assert not seen
    assert page.locator("#ig-trace-b option").count() == 284
    assert page.locator("#ig-trace-a option[value='145']").count() == 0
    assert page.is_visible("#is-wire") and page.is_hidden("#iq-field")
    fits()
    assert state()["gaps"] == "3"
    assert page.inner_text("#ig-length") == "1356.5 µm"
    assert page.inner_text("#ig-straight") == "94.7 µm"
    assert page.inner_text("#ig-gap") == "0.90 µm"
    assert page.locator("#ig-leg option").count() == 34
    start = state()
    data = rows("50-248")
    assert len(data) == 486 and data[1]["trace"] == start["path"] == "199"
    assert data[1]["trace_um"] == start["arc"] == "10.919785"
    assert sum(float(row["gap_before_um"] or 0) for row in data) == pytest.approx(0.901588, abs=2e-6)

    tap("slice")
    page.wait_for_selector('#it-field[data-trace="199"][data-arc="10.919785"]')
    assert page.is_hidden("#ig-field")
    page.click('[data-iq="network"]')
    assert state()["at"] == start["at"]
    page.press("#ig-at", "End")
    assert state()["path"] == "248" and state()["arc"] == "0.000000"
    tap("swap")
    assert state()["a"] == "248" and state()["at"] == "0.000000"
    tap("next")
    assert page.input_value("#ig-leg") == "1"
    page.select_option("#ig-leg", "12")
    keep = state()
    tap("swap")
    assert state()["path"] == keep["path"] and state()["arc"] == keep["arc"]
    for key in ["chord", "junctions", "solo", "fit"]:
        tap(key)
    assert page.get_attribute('[data-ig="solo"]', "aria-pressed") == "true"
    page.select_option("#ig-trace-a", "1")
    assert state()["connected"] == "false" and "path" not in state()
    assert page.is_hidden("#ig-at") and page.is_disabled('[data-ig="slice"]')
    assert page.get_attribute('[data-ig="solo"]', "aria-pressed") == "false"
    a, b = rows("1-248")
    assert a["connected"] == "0" and b["route_traced_um"] == ""
    tap("far")
    assert state()["connected"] == "true" and page.is_visible("#ig-at")

    tap("reset")
    page.press("#ig-field", "=")
    page.wait_for_selector('#ig-field[data-paint="still"][data-zoom="1.250"]')
    # The frame at the previous angle must lose its ready flag before
    # the next animation frame can publish a different tube ID map.
    assert image.evaluate("""n=>{
        n.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
        return n.dataset.paint;
    }""") == "pending"
    page.wait_for_selector('#ig-field[data-paint="still"]')
    # Use the visible tube surface, independently of the guide and labels.
    x, y = image.evaluate("""n=>{
        const {width:w,height:h}=n,ctx=n.getContext('2d');
        const {data}=ctx.getImageData(0,0,w,h), rect=n.getBoundingClientRect();
        for(let y=h>>2;y<h*0.75;y++)for(let x=w>>2;x<w*0.75;x++){
          if([-2*w,-2,0,2,2*w].every(d=>data[4*(x+y*w+d)+3]>230))
            return [rect.x+(x+.5)*rect.width/w,rect.y+(y+.5)*rect.height/h];
        }
    }""")
    page.mouse.move(x, y)
    page.wait_for_selector("#ig-hint")
    path = page.inner_text("#ig-hint").split()[1]
    page.mouse.click(x, y)
    assert state()["b"] == path and state()["edit"] == "a"
    tap("reset")
    page.set_viewport_size({"width": 320, "height": 650})
    fits()
    assert page.is_visible("#ig-profile")
    assert not seen
    page.context.set_offline(False)


def test_islet_trace_oblique_planes_keep_coordinates_and_exclude_outside_values(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    seen = []
    page.on("request", lambda r: seen.append(r.url) if r.url.endswith(".pack") else None)
    page.goto(base + "#world/islet-trace", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    image = page.locator("#it-field")
    page.wait_for_selector('#it-field[data-trace="232"][data-sampling="binned"]')

    def tap(key, family="it"):
        page.locator(f'[data-{family}="{key}"]:visible').first.click()

    def rows():
        with page.expect_download() as download:
            tap("csv", "iq")
        assert download.value.suggested_filename.startswith("islet-trace-")
        return list(csv.DictReader(io.StringIO(download.value.path().read_text())))

    def inside():
        assert page.locator("#ch-root").evaluate("""n=>[n, n.parentElement,
            n.querySelector('#it-info'), n.querySelector('#iq-scan'),
            n.querySelector('#iq-tools')].every(e=>e.scrollWidth<=e.clientWidth+1)""")

    assert not seen
    assert page.locator("#it-line option").count() == 285
    assert page.is_disabled('#it-line option[value="145"]')
    assert page.inner_text("#it-length") == "96.7 µm"
    assert page.inner_text("#it-chord") == "80.3 µm"
    assert page.is_visible("#is-wire") and page.is_hidden("#iq-field")
    inside()
    first, *trace = rows()
    assert first["row"] == "cursor" and first["orientation"] == "segment"
    assert len(trace) == 195 and trace[0]["arc_um"] == "0.00000000"
    assert trace[-1]["arc_um"] == first["length_um"]
    assert float(first["arc_um"]) == pytest.approx(24.165497, abs=1e-6)
    coords = ["arc_um", "x_um", "y_um", "z_um", "annotation_diameter_um"]
    levels = ["interpolated_" + c + "_display" for c in ["collagen_iv", "glucagon", "actin"]]
    tap("smooth")
    page.press("#it-angle", "PageUp")
    shifted = rows()[0]
    assert shifted["orientation"] == "continuous" and shifted["axis_x"] != first["axis_x"]
    assert all(first[k] == shifted[k] for k in coords + levels)
    tap("guide")
    assert page.is_hidden("#is-wire")
    tap("signal1", "iq")
    page.press("#iq-light", "End")
    assert rows()[0] == shifted
    tap("fine", "ir")
    page.wait_for_selector('#it-field[data-sampling="native"]')
    page.context.set_offline(True)
    native = rows()[0]
    assert all(native[k] == first[k] for k in coords)
    assert any(native[k] != first[k] for k in levels)
    assert native["sampling"] == "native"
    image.scroll_into_view_if_needed()
    box = image.bounding_box()
    # Select a point off the axis and return to the same path distance.
    page.mouse.click(box["x"] + box["width"] * 0.41, box["y"] + box["height"] * 0.32)
    off = rows()[0]
    assert off["arc_um"] == native["arc_um"] and abs(float(off["u_um"])) > 1
    tap("origin")
    assert rows()[0] == native
    tap("next")
    assert float(image.get_attribute("data-arc")) > float(first["arc_um"])
    page.press("#it-field", "Shift+ArrowRight")
    tap("sections", "iq")
    assert page.is_visible("#iq-field") and page.is_hidden("#is-wire")
    tap("curve", "iq")
    page.select_option("#it-line", "257")
    page.press("#it-field", "End")
    assert page.is_visible("#it-outside")
    missing = rows()[0]
    assert missing["in_field"] == "0" and all(missing[k] == "" for k in levels)
    assert page.is_disabled('[data-is="local"]')
    assert page.inner_text("#iq-s0") == "—"
    page.select_option("#it-line", "114")
    assert page.is_hidden("#it-outside")
    assert page.is_enabled('[data-is="local"]')
    tap("guide")
    page.set_viewport_size({"width": 320, "height": 568})
    inside()
    tap("local", "is")
    page.wait_for_selector('#is-field[data-sampling="native"]')
    tap("curve", "iq")
    page.wait_for_selector('#it-field[data-trace="114"][data-sampling="native"]')
    tap("base", "ir")
    page.wait_for_selector('#it-field[data-sampling="binned"]')
    inside()
    assert len(seen) == 1


def test_islet_sections_probe_preserves_forecast_and_ruler_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/islet-sections", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#iq-field[data-cell='183,174,23']")
    page.context.set_offline(True)

    def tap(key, scope="iq"):
        page.locator(f'[data-{scope}="{key}"]:visible').first.click()

    def cell():
        return tuple(map(int, page.get_attribute("#iq-field", "data-cell").split(",")))

    assert page.inner_text("#iq-distance") == "4.8 µm"
    assert [page.inner_text(f"#iq-s{i}") for i in range(4)] == ["98", "128", "41", "0"]
    tap("pin")
    page.press("#iq-field", "Shift+ArrowRight")
    page.press("#iq-field", "PageDown")
    assert cell() == (193, 174, 24)
    assert page.inner_text("#iq-ruler") == "8.4 µm"
    tap("zoom4")
    with page.expect_download() as saved:
        tap("csv")
    probes = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert [p["role"] for p in probes] == ["anchor", "probe"]
    assert [p["plane_1based"] for p in probes] == ["24", "25"]
    assert float(probes[1]["distance_to_anchor_um"]) == pytest.approx(
        8.362665, abs=0.001
    )
    assert probes[0]["display_glucagon_u8"] == "128"
    assert probes[0]["trace_1based"] == "232"

    tap("reset")
    tap("signal0")
    tap("signal2")
    assert page.is_disabled('[data-iq="signal1"]')
    assert page.inner_text("#iq-s0") == "98"
    assert page.inner_text("#iq-distance") == "4.8 µm"
    # Compare two directions at an unchanged X and Y. Click the side
    # and bottom views away from the crosshair to select new depths.
    # The layer controls are below the image on a phone.
    image = page.locator("#iq-field")
    image.scroll_into_view_if_needed()
    box = image.bounding_box()

    def pick(x, y):
        page.mouse.click(box["x"] + x * box["width"], box["y"] + y * box["height"])
        return cell()

    x, y, z = pick(0.875, 0.32)
    assert x == 183 and y < 174 and z > 23
    xx, yy, zz = pick(0.4, 0.95)
    assert xx > 183 and yy == y and zz > z
    assert pick(0.94, 0.94) == (xx, yy, zz)
    tap("pin")
    tap("volume")
    assert page.input_value("#is-depth") == str(zz)
    assert page.get_attribute('[data-is="solo1"]', "aria-pressed") == "true"
    tap("sections")
    assert cell() == (xx, yy, zz) and page.inner_text("#iq-ruler") == "0.0 µm"
    tap("tab3", "ch")
    values = page.inner_text("#br-results")
    tap("depth", "br")
    page.locator("#ip-depth").evaluate(
        "e=>{e.value=68;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    tap("sections", "br")
    assert cell()[2] == 67
    page.press("#iq-field", "PageDown")
    assert cell()[2] == 67
    page.set_viewport_size({"width": 320, "height": 650})
    tap("zoom8")
    assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#ch-root,#iq-tools')]
        .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    tap("tab3", "ch")
    assert page.inner_text("#br-results") == values
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")


def test_glucose_cutoff_and_islet_layers_are_independent_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/islet", wait_until="domcontentloaded")
    page.wait_for_selector("#is-field[data-renderer]:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    schedule = page.inner_text("#w-events")
    assert page.get_attribute("#ch-root", "data-mode") == "1"
    assert page.get_attribute("#is-field", "data-renderer") in {"volume", "projection"}

    def tap(name, scope="ch"):
        page.locator(f'[data-{scope}="{name}"]:visible').first.click()

    page.press("#is-field", "Enter")
    assert "µm" in page.inner_text("#is-point")
    tap("target", "is")
    tap("solo3", "is")
    assert page.locator('[data-is^="signal"][aria-pressed=true]').count() == 1
    tap("slice2", "is")
    page.wait_for_selector('#is-field[data-slab="22-25"]')
    page.press("#is-depth", "ArrowRight")
    page.wait_for_selector('#is-field[data-slab="23-26"]')
    tap("tab0")
    page.wait_for_selector("#ch-graph[data-cursor]")
    assert page.inner_text("#ch-estimate") == "137.54"
    tap("at0")
    assert page.inner_text("#ch-estimate") == "131.43"
    page.press("#ch-graph", "ArrowRight")
    assert page.inner_text("#ch-estimate") == "133.76"
    before = page.inner_text("#ch-estimate")
    page.fill("#ch-n-3-0", "381.95")
    page.check("#ch-reveal")
    page.fill("#ch-n-4-0", "379.16")
    assert page.inner_text("#ch-estimate") == before
    page.uncheck("#ch-on-1-1")
    assert not page.is_visible(".ch-bounds")
    with page.expect_download() as csv_download:
        tap("challenge-csv", "w")
    text = csv_download.value.path().read_text()
    out = list(csv.DictReader(io.StringIO(text)))
    assert len(out) == 10 and all(r["issue_min"] == "30" for r in out)
    assert out[3]["input"] == "" and not any(r["input"] for r in out[4:])
    assert "381.95" not in text and "379.16" not in text

    page.select_option("#ch-method", "glucose")
    assert page.is_disabled("#ch-n-1-1")
    page.select_option("#ch-penalty", "1")
    page.fill("#ch-input", "30분 혈당 148 인슐린 50 한 시간 혈당 157")
    tap("apply")
    assert page.input_value("#ch-method") == "full"
    assert page.get_attribute("#ch-root", "data-cut") == "60"
    assert not page.is_checked("#ch-on-2-1")
    selected = page.inner_text("#ch-estimate")
    page.fill("#ch-input", "50g 60분 혈당 140")
    tap("apply")
    assert "75" in page.inner_text("#ch-message")
    assert page.inner_text("#ch-estimate") == selected
    page.set_viewport_size({"width": 320, "height": 668})
    for k in ["tab1", "tab2", "tab0"]:
        tap(k)
        assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#ch-root')]
            .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    tap("tab2")
    assert "21.40" in page.inner_text("#ch-evidence")
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    assert page.inner_text("#w-events") == schedule
    # The default meal is an instantaneous event with no explicit duration.
    page.evaluate("location.hash = 'world/specimen'")
    page.wait_for_selector("#sp-stage")
    page.wait_for_function("document.getElementById('sp-time').textContent.length > 0")
    assert page.input_value("#sp-minute") == "0"
    page.evaluate("location.hash = 'world/language'")
    page.wait_for_selector("#w-pack")
    page.evaluate("location.hash = 'world/glucose-evidence'")
    page.wait_for_selector("#ch-evidence:visible")
    page.go_back()
    page.wait_for_selector("#w-pack")
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")


def test_wrist_dial_slice_and_prompt_share_one_timeline_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/wrist-slice", wait_until="domcontentloaded")
    page.wait_for_selector("#wx-model svg circle")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    schedule = page.inner_text("#w-events")

    def tap(action):
        page.locator(f'[data-wx="{action}"]:visible').first.click()

    assert "187.56 mm²" in page.inner_text("#wx-part-info")
    assert "FJ3349" in page.inner_text("#wx-part-info")
    assert page.input_value("#wx-mm") == "-36"
    # A point in the selected tissue must round-trip through the same
    # projection, even with the canvas-only fallback and a narrow viewport.
    dot = page.locator("#wx-model svg:last-child circle").element_handle()
    tap("axial")
    page.wait_for_function("""() => {
        const g=document.querySelector('#wx-model [data-section]');
        return g && Math.abs(g.getCTM().a) < 0.001 &&
            Math.abs(g.getCTM().d) < 0.001;
    }""")
    # The selected dot survives projection updates, including fast redraws.
    assert dot.evaluate("e => e === document.querySelector('#wx-model svg:last-child circle')")
    marker = dot.bounding_box()
    assert marker is not None
    page.select_option("#wx-list", "")
    assert page.input_value("#wx-list") == ""
    page.mouse.click(
        marker["x"] + marker["width"] / 2, marker["y"] + marker["height"] / 2
    )
    assert "FJ3349" in page.inner_text("#wx-part-info")
    page.locator("#wx-map").click(position={"x": 8, "y": 25})
    assert page.input_value("#wx-mm") == "-150"
    page.press("#wx-mm", "ArrowRight")
    assert page.input_value("#wx-mm") == "-149"
    tap("to-origin")
    assert page.input_value("#wx-mm") == "0"
    tap("scene-bare")
    tap("layer-vessels")
    page.press("#wx-angle", "ArrowRight")
    assert page.input_value("#wx-angle") == "14"
    tap("scene-sensor")
    page.wait_for_selector("#wx-model svg:last-child text")
    assert page.locator("#wx-model svg:last-child text").count() == 2
    tap("scene-watch")
    tap("pick-glucose")
    assert "mg/dL" in page.inner_text("#wx-reading")
    tap("at-0")
    assert page.input_value("#wx-tick") == "0"
    tap("now")
    assert page.input_value("#wx-tick") != "0"
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    assert page.inner_text("#w-events") == schedule
    page.set_viewport_size({"width": 1360, "height": 860})
    page.fill("#w-prompt", "손목 시계 초코파이 한 상자 먹고 한 시간 뒤 소변")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#wx-time:visible")
    assert page.inner_text("#wx-time") == "09:20"
    assert page.input_value("#wx-tick") == "80"
    assert "mg/dL" in page.inner_text("#wx-reading")
    assert "468 g" in page.inner_text("#wx-schedule")
    page.set_viewport_size({"width": 320, "height": 618})
    for mode in ["slice", "sensor", "watch"]:
        tap("scene-" + mode)
        assert page.evaluate("""() => [...document.querySelectorAll('.w-dialog-body,#wx-root')]
            .every(e=>e.scrollWidth<=e.clientWidth+1)""")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") != schedule


def test_paired_visit_forecasts_and_different_route_clocks_work_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/visit-memory", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#vm-overlay [data-trace=portal]")
    page.context.set_offline(True)
    schedule = page.inner_text("#w-events")

    def press(key):
        page.locator(f'[data-vm="{key}"]:visible').first.click()

    assert page.inner_text("#vm-primary") == "155.18"
    assert page.locator("#vm-overlay [data-trace]").count() == 3
    press("cut2")
    assert page.inner_text("#vm-primary") == "151.19"
    page.check("#vm-band")
    page.wait_for_selector("#vm-curves polygon", state="attached")
    press("tab1")
    page.fill("#vm-oral-4-0", "240")
    assert "151.19" in page.inner_text("#vm-preview")
    page.fill("#vm-oral-2-1", "99")
    assert "142.44" in page.inner_text("#vm-preview")
    press("return")
    assert page.inner_text("#vm-primary") == "142.44"
    page.fill(
        "#vm-line",
        "정맥 5분 인슐린 27, 경구 공복 혈당 98 인슐린 11, 30분 혈당 163 인슐린 62",
    )
    press("apply")
    assert page.inner_text("#vm-primary") == "153.16"
    with page.expect_download() as csv_download:
        press("save")
    output = list(csv.DictReader(io.StringIO(csv_download.value.path().read_text())))
    assert len(output) == 6 and {r["issue_min"] for r in output} == {"30"}
    assert {r["target_min"] for r in output} == {"60", "90", "120"}
    assert {r["model"] for r in output} == {"prior", "fasting"}
    # Clicks on missing channels cannot disclose the example medians.
    page.fill("#vm-line", "경구 공복 혈당 98 인슐린 11 30분 혈당 163")
    press("apply")
    before = page.inner_text("#vm-primary")
    page.locator("#vm-use1").click()
    assert page.get_attribute("#vm-root", "data-tab") == "1"
    assert not page.is_checked('[data-enable="oral-1-1"]')
    assert page.input_value("#vm-oral-1-1") == ""
    assert before in page.inner_text("#vm-preview")
    page.fill("#vm-oral-1-1", "77")
    press("tab0")
    assert page.inner_text("#vm-primary") != before
    assert page.is_checked("#vm-use1")
    press("tab3")
    assert "26.60" in page.inner_text("#vm-evidence")
    assert "3.92" in page.inner_text("#vm-evidence")
    with page.expect_download() as points:
        press("save")
    summary = list(csv.DictReader(io.StringIO(points.value.path().read_text())))
    assert len(summary) == 5 and summary[-1]["analysis"] == "post_hoc"
    assert [r["improved"] for r in summary] == ["59", "62", "59", "51", "44"]
    page.set_viewport_size({"width": 320, "height": 668})
    for key in ["tab3", "tab2", "tab1", "tab0"]:
        press(key)
        assert page.get_attribute("#vm-tab [aria-pressed=true]", "data-vm") == key
        assert page.evaluate(
            """()=>[...document.querySelectorAll('.w-dialog-body,#vm-root')].every(n=>n.scrollWidth<=n.clientWidth+1)"""
        )
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    assert page.inner_text("#w-events") == schedule
    page.evaluate("location.hash='world/visit-routes'")
    page.wait_for_selector("#vm-routes")
    press("site0")
    page.wait_for_selector("#vm-overlay [data-trace=portal]", state="detached")
    assert page.locator("#vm-overlay [data-trace=iv]").count() == 1
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    page.evaluate("location.hash='world/visit-evidence'")
    page.wait_for_selector("#vm-evidence")
    assert not page.locator("#vm-canvas canvas").count()


def test_wrist_transfer_forecasts_use_local_history_and_leave_world_untouched(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/wrist-forecast", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wfc-graph[data-cursor]")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def press(k):
        page.locator(f'[data-wfc="{k}"]:visible').first.click()

    def save():
        with page.expect_download() as event:
            press("save")
        return list(csv.DictReader(io.StringIO(event.value.path().read_text())))

    assert page.input_value("#wfc-gap") == "6"
    rows = save()
    assert len(rows) == 24
    assert [row["branch"] for row in rows] == ["A", "B"] * 12
    assert {row["gap_min"] for row in rows} == {"30"}
    assert [row["skin"] for row in rows[:2]] == ["both", "off"]
    assert rows[4]["end_min"] == "15" and rows[4]["pulse_bpm"] != rows[5]["pulse_bpm"]
    press("tab1")
    page.fill("#wfc-x-11-1", "178")
    page.press("#wfc-x-11-1", "Tab")
    press("back")
    assert save() == rows
    page.select_option("#wfc-mode", "gap")
    compared = save()
    assert compared[4]["pulse_bpm"] == rows[4]["pulse_bpm"]
    assert (
        compared[5]["gap_min"] == "0"
        and compared[5]["pulse_bpm"] != compared[4]["pulse_bpm"]
    )

    press("tab1")
    with page.expect_download() as blank:
        press("template")
    data = blank.value.path().read_text().replace(",,,,", ",,76,30.5,0.2")
    page.set_input_files(
        "#wfc-csv",
        {"name": "pulse.csv", "mimeType": "text/csv", "buffer": data.encode()},
    )
    page.wait_for_function(
        "document.getElementById('wfc-origin').textContent.includes('CSV')"
    )
    page.wait_for_selector("#wfc-preview:visible")
    imported = save()
    assert {row["gap_min"] for row in imported} == {"0"}
    assert {row["with_cgm"] for row in imported} == {"0"}
    assert {row["with_log"] for row in imported} == {"0"}
    assert imported[4]["pulse_bpm"] == "79.543438"
    assert imported[5]["pulse_bpm"] == "77.429343"
    page.fill(
        "#wfc-line",
        "피부 온도 33.1 전도도 0.70 맥박 76 초코파이 한 상자 먹고 한 시간 뒤 소변",
    )
    press("apply")
    page.wait_for_selector("#wfc-dose:visible")
    page.press("#wfc-portion", "End")
    page.wait_for_function(
        "document.querySelector('#wfc-percent').textContent==='200%'"
    )
    meal = save()
    assert [row["future_meal_percent"] for row in meal[:2]] == ["100", "200"]
    assert {row["comparison"] for row in meal} == {"plan"}
    assert "150 g" in page.inner_text("#wfc-bound")
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    assert page.inner_text("#w-events") == before
    page.set_viewport_size({"width": 320, "height": 635})
    page.evaluate("location.hash='world/wrist-evidence'")
    page.wait_for_selector("#wfc-study:visible")
    report = page.inner_text("#wfc-study")
    assert "358" in report and "16.59" in report and "16.37" in report
    page.select_option("#wfc-compare", "temperature-masked")
    assert "10 / 10" in page.inner_text("#wfc-study")
    press("try")
    assert page.input_value("#wfc-skin") == "temp"
    assert page.input_value("#wfc-gap") == "6"
    press("tab2")
    page.select_option("#wfc-cohort", "meal")
    page.select_option("#wfc-horizon", "60")
    page.select_option("#wfc-compare", "both-skin")
    assert "-3.67 mg/dL" in page.inner_text("#wfc-study")
    press("try")
    assert page.input_value("#wfc-mode") == "food"
    assert page.input_value("#wfc-tick") == "11"
    assert page.is_checked("#wfc-diary") and page.is_checked("#wfc-glucose")
    assert page.input_value("#wfc-gap") == "0"
    for key in ("tab2", "tab1", "tab0"):
        press(key)
        assert page.evaluate(
            """()=>[...document.querySelectorAll('.w-dialog-body,#wfc-root')].every(n=>n.scrollWidth<=n.clientWidth+1)"""
        )
    assert "CSV" not in page.inner_text("#wfc-origin")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == before


def test_meal_clock_edits_shift_a_real_model_without_changing_the_world(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/meal-clock", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#wfc-clock:visible")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator(f'[data-wfc="{k}"]:visible').first.click()

    assert page.input_value("#wfc-mode") == "clock"
    page.fill("#wfc-line", "맥박 78 혈당 108 초코파이 두 개 먹고 20분 걷기")
    tap("apply")
    page.wait_for_function(
        "document.getElementById('wfc-summary').textContent.includes('50 g')"
    )
    assert "걷기" in page.inner_text("#wfc-alert")
    assert page.inner_text("#wfc-gain") == "18.7%"
    page.press("#wfc-first", "Home")
    for _ in range(4):
        page.press("#wfc-first", "ArrowRight")
    tap("go15")
    assert page.inner_text("#wfc-age") == "식사 전"
    tap("go30")
    assert page.inner_text("#wfc-age") == "10분"
    page.select_option("#wfc-against", "custom")
    page.press("#wfc-custom", "End")
    with page.expect_download() as export:
        tap("save")
    rows = list(csv.DictReader(io.StringIO(export.value.path().read_text())))
    assert len(rows) == 12
    assert all(row["full_mg_dl"] == row["empty_mg_dl"] for row in rows[:4])
    assert rows[4]["since_start_bin_min"] == "5"
    assert rows[4]["full_mg_dl"] != rows[4]["empty_mg_dl"]
    assert rows[4]["elapsed_mg_dl"] != rows[4]["issue_mg_dl"]
    assert all(row["full_mg_dl"] == row["b_mg_dl"] for row in rows)
    tap("audit")
    panel = "#wfc-additional"
    assert all(
        s in page.inner_text(panel) for s in ("5,311", "16.110", "16.097", "+0.013")
    )
    page.select_option("#wfc-part", "next15")
    tap("reuse")
    assert page.input_value("#wfc-tick") == "9"
    assert page.input_value("#wfc-against") == "shared"
    tap("tab2")
    page.select_option("#wfc-study-picker", "meal")
    page.select_option("#wfc-meal-time", "60")
    assert "449" in page.inner_text(panel)
    tap("reuse")
    assert page.input_value("#wfc-mode") == "future"
    page.select_option("#wfc-report", "starts")
    tap("clear")
    assert page.input_value("#wfc-mode") == "future"
    assert page.input_value("#wfc-report") == "past"
    page.set_viewport_size({"width": 320, "height": 635})
    tap("tab2")
    page.select_option("#wfc-study-picker", "pulse")
    assert "11,773" in page.inner_text(panel)
    page.select_option("#wfc-pc-time", "other_temperature")
    assert page.evaluate(
        """()=>[...document.querySelectorAll('.w-dialog-body,#wfc-root')].every(n=>n.scrollWidth<=n.clientWidth+1)"""
    )
    tap("reuse")
    assert page.input_value("#wfc-mode") == "skin"
    assert page.input_value("#wfc-skin") == "temp"
    page.keyboard.press("Escape")
    page.wait_for_url("**#world")
    assert page.inner_text("#w-events") == before


def test_live_forecasts_share_the_body_clock_and_the_large_chart(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#wo-offset")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    assert page.get_attribute("#w-outlook", "data-at") == "45"
    assert page.input_value("#wo-offset") == "30"
    assert page.inner_text("#wo-reading0") == "104.0"
    assert page.inner_text("#wo-other0") == "104.1"
    assert "75분" in page.inner_text("#wo-basis")
    page.press("#wo-offset", "ArrowRight")
    assert page.input_value("#wo-offset") == "35"
    assert "09:20" in page.inner_text("#wo-at")
    tap("look-120")
    page.click("#wo-options summary")
    plain = page.inner_text("#wo-reading0")
    page.select_option("#wo-mode", "A")
    assert plain == page.inner_text("#wo-reading0")
    assert page.inner_text("#wo-other0") != ""
    vals = [
        (page.inner_text(f"#wo-reading{j}"), page.inner_text(f"#wo-other{j}"))
        for j in range(2)
    ]
    tap("look-lab")
    page.wait_for_selector("#pp-minute")
    assert (
        page.input_value("#pp-minute") == "120"
        and page.input_value("#pp-policy") == "A"
    )
    for j, (a, b) in enumerate(vals):
        read = page.inner_text(f"#pp-value-{j}")
        assert f"A {a}" in read and f"B {b}" in read
    page.keyboard.press("Escape")
    assert (
        page.inner_text("#w-now") == "08:45" and page.inner_text("#w-events") == before
    )
    tap("look-start")
    assert page.inner_text("#w-now") == "08:00"
    assert page.inner_text("#wo-reading0") != plain
    page.fill("#w-prompt", "초코파이 한상자 먹고 한시간 뒤 소변")
    tap("apply")
    page.wait_for_function(
        "document.querySelector('#wo-alert').textContent.includes('식사량')"
    )
    assert "배뇨" in page.inner_text("#wo-alert")
    assert "300 → 150" in page.inner_text("#wo-notes")
    assert page.get_attribute("#w-outlook", "data-at") == "80"
    tap("locale")
    page.wait_for_function(
        "document.querySelector('#wo-basis').textContent.includes('history')"
    )
    assert (
        page.input_value("#wo-mode") == "A" and page.input_value("#wo-offset") == "120"
    )
    page.set_viewport_size({"width": 320, "height": 640})
    tap("tab-results")
    assert page.evaluate(
        """()=>[...document.querySelectorAll('#w-outlook,.wo-head,.w-right')].every(el=>el.clientWidth>=el.scrollWidth-1&&el.clientWidth>0)"""
    )


def test_aligned_layers_share_a_pose_and_clock_but_pick_their_own_surfaces(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/layers", wait_until="domcontentloaded")
    page.wait_for_selector("#w-system-0")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    info = page.evaluate(diag)
    before = page.inner_text("#w-events")
    assert info["systems"] == ["muscles", "organs", "skeleton"]
    assert (
        info["columns"] == 3 and info["backend"] == "Canvas 2D" and not info["paired"]
    )
    assert not page.locator("#w-pins button:visible").count()
    assert page.locator("#w-system-head .w-system-number:visible").count() == 2
    assert "119" in page.inner_text("#w-system-head div:nth-child(2) button")
    assert page.locator("#w-system-head button path[d^='M']").count() == 2

    def tap(k):
        page.locator(f'[data-w="{k}"]:visible').first.click()

    r = page.locator("#w-surface").bounding_box()
    w = r["width"] / 3
    y = r["y"] + 0.31 * r["height"]
    for i, tissue in enumerate(("근육", "내장", "뼈와 힘줄")):
        x = r["x"] + (i + 0.5) * w
        page.mouse.move(x, y)
        assert page.get_attribute("#w-matches", "data-mark") == "hover"
        page.mouse.click(x, y)
        assert tissue in page.inner_text("#w-part small")
        assert page.get_attribute("#w-matches", "data-mark") == "part"
        markers = page.locator("#w-matches i").evaluate_all(
            """nodes=>nodes.map(n=>{const b=n.getBoundingClientRect();return [b.x,b.y]})"""
        )
        assert len(markers) == 3
        for j, (left, top) in enumerate(markers):
            assert (
                abs(left - markers[0][0] - j * w) < 0.1
                and abs(top - markers[0][1]) < 0.1
            )
        tap("home")

    page.select_option("#w-system-1", "heart")
    assert "93" in page.inner_text("#w-system-head div:nth-child(2) button")
    tap("stride")
    page.press("#w-stride-position", "Home")
    assert page.evaluate(diag + ".columns") == 3
    tap("stride-stop")
    tap("tab-layers")
    page.fill('[data-opacity="2"]', "75")
    assert page.evaluate(diag + ".systems") == ["muscles", "heart", "custom"]
    tap("tab-entry")
    tap("pair")
    assert page.evaluate(diag + ".columns") == 2
    page.wait_for_url("**#world")
    page.keyboard.press("Shift+l")
    assert page.evaluate(diag + ".systems") == ["muscles", "heart", "custom"]
    assert page.inner_text("#w-now") == "08:45"
    assert page.inner_text("#w-events") == before
    tap("sequence")
    page.press("#w-sequence-position", "Home")
    assert (
        page.inner_text("#w-now") == "08:00" and page.evaluate(diag + ".columns") == 3
    )
    assert "57" in page.inner_text("#w-system-head div:nth-child(2) button")
    for width, height in ((390, 844), (320, 635)):
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("""()=>{
            const frame=document.querySelector('#w-surface').getBoundingClientRect()
            const head=document.querySelector('#w-system-head').getBoundingClientRect()
            return head.bottom<=frame.top+.1&&frame.height>95&&[...document.querySelectorAll('#w-system-head,.w-stage-top')].every(el=>el.scrollWidth<=el.clientWidth+1)
        }""")
    tap("sequence-stop")
    tap("lens")
    assert page.evaluate(diag + ".columns") == 1
    tap("lens-close")
    tap("multi")
    tap("multi")
    assert page.evaluate(diag + ".systems") is None
    assert page.input_value('[data-opacity="2"]') == "75"


def test_continuous_intakes_respect_history_sensor_updates_and_explicit_application(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/intake-evidence", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#ic-study:visible")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator(f'[data-ic="{k}"]:visible').first.click()

    def put(name, x):
        page.fill("#ic-" + name, str(x))
        page.press("#ic-" + name, "Enter")

    def seek(x):
        page.locator("#ic-timebar").evaluate(
            """(el,x)=>{
            el.value=x
            for(const key of ['input','change'])el.dispatchEvent(new Event(key,{bubbles:true}))
        }""",
            x,
        )

    assert all(
        q in page.inner_text("#ic-study")
        for q in ["-0.328", "+0.481", "8.965", "10.13026/hv8f-3w60"]
    )
    tap("tab-plan")
    page.wait_for_selector("#ic-mesh canvas:visible")
    seek(35)
    assert page.get_attribute("#ic-mesh", "data-kind") == "walk"
    assert page.inner_text("#ic-a") != page.inner_text("#ic-b")
    tap("layer-deep")
    page.press("#ic-mesh", "ArrowRight")
    tap("home")
    put("line", "초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    page.wait_for_selector("#ic-blocked")
    assert page.locator('[data-ic="csv"]').is_disabled()
    assert page.is_hidden("#ic-compare") and page.is_hidden("#ic-plot")
    assert "300" in page.inner_text("#ic-dose")
    seek(80)
    assert page.inner_text("#ic-time") == "09:20"
    assert "0.00598% w/v" in page.inner_text("#ic-sample")
    assert page.inner_text("#ic-sugar") == "—"
    tap("split-0")
    assert page.is_visible("#ic-blocked")
    assert before == page.inner_text("#w-events")
    page.keyboard.press("Escape")
    page.fill(
        "#w-prompt",
        "섭취 간격 혈당 100 초코파이 두 개 먹고 30분 뒤 바나나 한 개, 한 시간 뒤 소변",
    )
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#ic-at-1")
    assert page.inner_text("#ic-a") == "100.0"
    assert page.input_value("#ic-at-1") == "35"
    assert page.locator("#ic-amount-1").is_editable() is False
    put("at-1", 3)
    assert page.locator('[data-ic="apply"]').is_disabled()
    assert page.is_hidden("#ic-mesh") and page.is_visible("#ic-plot")
    put("at-1", 35)
    tap("tab-update")
    put("reading", 145)
    assert page.inner_text("#ic-time") == "09:05"
    assert page.inner_text("#ic-delta") == "+5.3"
    assert page.inner_text("#ic-a") == "127.8"
    with page.expect_download() as export:
        tap("csv")
    rows = list(csv.DictReader(io.StringIO(export.value.path().read_text())))
    assert len(rows) == 121
    assert all(r["a_cgm_mg_dl"] == r["through_second_mg_dl"] for r in rows)
    assert all(float(r["correction_mg_dl"]) == 0 for r in rows[:36])
    assert float(rows[36]["correction_mg_dl"]) > 0
    assert sum(int(r["trained_grid"]) for r in rows) == 24
    assert "초코파이" not in export.value.path().read_text()
    tap("tab-past")
    page.fill("#ic-series", "42,85")
    tap("history")
    assert page.is_visible("#ic-error")
    page.fill("#ic-series", "87")
    tap("history")
    seek(0)
    assert page.inner_text("#ic-a") == "87.0"
    tap("tab-update")
    assert page.input_value("#ic-reading") == ""
    tap("tab-plan")
    tap("play")
    page.wait_for_function("Number(document.querySelector('#ic-timebar').value)>0")
    tap("play")
    assert page.get_attribute('[data-ic="play"]', "aria-pressed") == "false"
    page.set_viewport_size({"width": 320, "height": 640})
    for k in ("tab-past", "tab-update", "tab-study", "tab-plan"):
        tap(k)
        assert page.locator("#ic-root").evaluate("el=>el.scrollWidth<=el.clientWidth+1")
    page.set_viewport_size({"width": 1440, "height": 900})
    seek(100)
    assert page.get_attribute("#ic-mesh", "data-kind") == "void"
    assert before == page.inner_text("#w-events")
    tap("apply")
    page.wait_for_selector("#w-system-0")
    assert page.inner_text("#w-now") == "09:40"
    assert "초코파이" in page.inner_text("#w-events")
    assert page.is_visible("#w-sequence")
    page.locator('[data-w="undo"]:visible').first.click()
    assert before == page.inner_text("#w-events")
    page.locator("#w-surface").focus()
    page.keyboard.press("Shift+F")
    page.wait_for_selector("#ic-root")
    assert page.input_value("#ic-line") == ""


def test_editable_clock_replays_a_late_diary_and_preserves_issued_forecasts_offline(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/timeline-evidence", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#tl-tables .ic-line")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator(f'[data-ic="{k}"]:visible').first.click()

    def export(k):
        with page.expect_download() as issued:
            tap(k)
        return issued.value.path().read_bytes()

    def submit():
        page.click("#tl-record button[type=submit]")
        page.wait_for_selector('#ic-root[aria-busy="false"]')

    assert all(
        x in page.inner_text("#tl-tables")
        for x in ("2590 / 2639", "293 / 295", "16.04", "85.8%")
    )
    page.select_option("#tl-delay", "90")
    page.select_option("#tl-signal", "pulse")
    page.select_option("#tl-lead", "60")
    assert "10:30" in page.inner_text("#tl-window")
    assert "bpm" in page.inner_text("#tl-tables")
    page.locator("#ic-study summary").last.click()
    assert (
        hashlib.sha256(export("weights")).hexdigest()
        == "82e99a6606633e472b635be3c662cac0d40114ed822e52abcbfa06a40fde60cf"
    )
    page.keyboard.press("Escape")
    page.fill(
        "#w-prompt",
        "상태 갱신 30분 전 초코파이 두 개 먹고 지금 혈당 112 맥박 76, 10분 뒤 20분 걷기",
    )
    page.press("#w-prompt", "Enter")
    page.wait_for_selector('#ic-root[aria-busy="false"]')
    assert page.input_value("#tl-now") == "30"
    assert page.input_value("#tl-cgm") == "112"
    tap("pulse")
    tap("lead-15")
    assert page.get_attribute("#ic-mesh", "data-kind") == "walk"
    assert page.inner_text("#tl-time") == "08:45"
    tap("layer-muscle")
    tap("lead-0")
    assert page.inner_text("#tl-a") == "76.00"
    tap("glucose")
    tap("lead-30")
    raw = export("save")
    log = json.loads(raw)
    assert log["format"] == "hwm.timeline/1"
    assert log["synthetic_through"] == 150 == log["through"]
    assert log["entries"][-2][3] == {
        "start": 120,
        "duration": 5,
        "carbs": 50,
        "fat": 14,
        "protein": 4,
    }
    assert "초코파이" not in raw.decode()
    tap("copy")
    assert page.locator("#tl-which option").count() == 3
    page.fill("#tl-elapsed", "45")
    page.fill("#tl-age", "15")
    page.fill("#tl-g", "130")
    assert "09:00" in page.inner_text("#tl-arriving")
    submit()
    assert page.inner_text("#tl-receipts").count("130.0") == 2
    page.fill("#tl-report", "15분 전 혈당 134")
    submit()
    assert page.is_visible("#ic-error")
    assert page.inner_text("#tl-receipts").count("130.0") == 2
    page.fill("#tl-report", "15분 전 맥박 86")
    submit()
    tap("pulse")
    assert page.inner_text("#tl-receipts").count("86.0") == 2
    tap("undo")
    assert "86.0" not in page.inner_text("#tl-receipts")
    page.set_input_files(
        "#tl-file",
        {"name": "trial.json", "mimeType": "application/json", "buffer": raw},
    )
    tap("accept")
    assert json.loads(export("save")) == log
    page.set_viewport_size({"width": 320, "height": 714})
    for key in ("tab-journal", "tab-study", "tab-scene"):
        tap(key)
        assert page.locator("#ic-root").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.fill("#tl-line", "초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    page.press("#tl-line", "Enter")
    page.wait_for_selector("#tl-blocked")
    assert page.locator('[data-ic="save"]').is_disabled() and not page.is_visible(
        "#tl-plot"
    )
    page.locator("#tl-scrub").evaluate(
        "el=>{el.value=50;el.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert "0.00598%" in page.inner_text("#ic-sample")
    assert before == page.inner_text("#w-events")
    tap("apply")
    page.wait_for_selector("#w-system-0")
    assert page.inner_text("#w-now") == "09:20" and "초코파이" in page.inner_text(
        "#w-events"
    )
    page.locator('[data-w="undo"]:visible').first.click()
    assert page.inner_text("#w-events") == before
    page.locator("#w-surface").focus()
    page.keyboard.press("Shift+P")
    page.wait_for_selector("#tl-line")
    assert page.input_value("#tl-line") == ""
    assert page.is_visible("#tl-plot")


def test_local_learning_counts_only_arrived_targets_and_preserves_files_offline(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/local-fit", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#lc-sites .lc-bar")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def button(k):
        return page.locator(f'[data-lc="{k}"]')

    def tab(k):
        page.locator(f'[data-ic="tab-{k}"]').click()

    def export(k):
        with page.expect_download() as item:
            button(k).click()
        return item.value.path().read_bytes()

    def upload(k, data):
        page.set_input_files(
            "#lc-" + k,
            {"name": "private.csv", "mimeType": "text/csv", "buffer": data.encode()},
        )

    study = page.inner_text("#lc-sites")
    assert all(
        x in study for x in ("2,649", "303", "16.280", "16.186", "-0.170", "-0.794")
    )
    page.select_option("#lc-channel", "pulse")
    assert page.inner_text("#lc-unit") == "bpm"
    page.select_option("#lc-channel", "glucose")
    button("private").click()
    assert button("fit").is_disabled()
    page.select_option("#lc-source", "csv")
    page.locator("#lc-files summary").click()
    header = export("sensor-template").decode().splitlines()[0]
    diary = export("diary-template").decode().strip()
    page.locator("#lc-files summary").click()

    # An invented pair of traces for exercising the offline controls only.
    data = (
        header
        + "\n"
        + "".join(f"{i},{i},{91 + i % 37},{70 + i % 22}\n" for i in range(-2875, 1, 5))
    )
    upload("sensor", data)
    upload("diary", diary + "\n-900,-930,meal,15,50,20,5\n-495,-505,walk,25,,,\n")
    assert button("fit").is_disabled()
    page.check("#lc-confirm")
    button("fit").click()
    page.wait_for_selector("#lc-plot svg")
    assert page.inner_text("#lc-about").count("✓") == 2
    assert not page.is_checked("#lc-confirm")
    latest = page.inner_text("#lc-errors")
    saved = json.loads(export("download"))
    assert not saved.get("synthetic_through") and saved["through"] == 2880
    assert "private.csv" not in str(saved)
    page.focus("#lc-slide")
    page.keyboard.press("Home")
    assert page.locator("#lc-plot circle").count() == 2
    assert "0건" in page.inner_text("#lc-errors") and button("back").is_disabled()
    button("outcome").click()
    assert "나중에 받은 관측" in page.inner_text("#lc-outcome")
    assert "0건" in page.inner_text("#lc-errors")
    button("next").click()
    assert not page.inner_text("#lc-outcome")
    assert page.locator("#lc-plot circle").count() == 5
    button("end").click()
    assert latest == page.inner_text("#lc-errors")
    page.set_viewport_size({"width": 320, "height": 700})
    assert page.locator("#ic-root").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.set_viewport_size({"width": 1440, "height": 900})
    button("open").click()
    page.wait_for_selector("#tl-record")
    tab("personal")
    page.select_option("#lc-source", "journal")
    assert not page.is_visible("#lc-person")
    page.check("#lc-confirm")
    button("fit").click()
    assert (
        json.loads(export("download")) == saved
        and page.inner_text("#lc-errors") == latest
    )
    button("clear").click()
    assert page.inner_text("#lc-errors") == "" and not page.is_checked("#lc-confirm")
    button("study").click()
    assert page.inner_text("#lc-sites") == study
    tab("scene")
    page.locator('[data-ic="copy"]').click()
    page.locator('[data-ic="accept"]').click()
    tab("personal")
    button("private").click()
    assert page.is_disabled("#lc-confirm") and button("fit").is_disabled()
    assert before == page.inner_text("#w-events")
    page.keyboard.press("Escape")


def test_guided_breathing_forks_at_cursor_and_keeps_the_schedule(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1340, "height": 860})
    page.goto(base + "#world/rhythm", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#rh-lung canvas")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(key):
        page.locator(f'[data-rh="{key}"]').click()

    def prompt(line):
        page.fill("#rh-text", line)
        page.press("#rh-text", "Enter")

    def read():
        return tuple(
            page.get_attribute("#rh-" + key, "data-" + metric)
            for key, metric in (
                ("lung", "volume"),
                ("lung", "phase"),
                ("body", "phase"),
            )
        )

    def seek(value):
        page.locator("#rh-position").evaluate(
            """(el,v)=>{
            el.value=v
            for(const key of ['input','change'])el.dispatchEvent(new Event(key,{bubbles:true}))
        }""",
            value,
        )

    assert page.get_attribute("#rh-lung", "data-backend") == "cpu"
    prompt("시속 3.8 km/h 네 걸음에 한 번 숨 쉬다가 8초 뒤 여섯 걸음, 5초 후 다섯 걸음")
    assert "13 s" in page.inner_text("#rh-tags")
    seek(14)
    original = read()
    seek(11.25)
    here = read()
    prompt("지금부터 여덟 걸음에 한 번 호흡")
    assert read() == here
    assert "13 s" not in page.inner_text("#rh-tags")
    seek(14)
    assert read()[:2] != original[:2]
    assert read()[-1] == original[-1]
    tap("undo")
    assert read() == here
    seek(14)
    assert read() == original
    prompt("12걸음에 한 번 호흡")
    assert page.is_visible("#rh-error") and read() == original
    tap("at-1")
    assert page.inner_text("#rh-n") == "6"
    page.fill("#rh-next", "3.7")
    tap("change")
    assert "3.7" in page.inner_text("#rh-tags") and "13 s" not in page.inner_text(
        "#rh-tags"
    )
    tap("undo")
    tap("baseline")
    for k, x in zip("bqoh", ("22", "25", "12", "99"), strict=True):
        page.fill("#rh-early-" + k, x)
    page.click("#rh-feedback [type=submit]")
    assert page.is_visible("#rh-contrast table")
    page.select_option("#rh-extra", "transfer")
    assert not page.is_visible("#rh-contrast table")
    page.click("#rh-feedback [type=submit]")
    assert "전이" in page.inner_text("#rh-contrast")
    page.fill("#rh-base-cadence", "106")
    page.click("#rh-inputs [type=submit]")
    assert page.is_disabled("#rh-speed")
    assert "직접 입력" in page.inner_text("#rh-free")
    tap("edit")
    tap("restore")
    tap("scene")
    assert not page.is_disabled("#rh-speed")
    page.select_option("#rh-surface", "tree")
    tap("split")
    assert page.input_value("#rh-surface") == "lobe"
    page.select_option("#rh-layer", "deep")
    tap("evidence")
    assert "5.628" in page.inner_text("#rh-results")
    tap("metric-b")
    assert "0.929" in page.inner_text("#rh-results")
    with page.expect_download() as item:
        tap("download")
    params = json.loads(item.value.path().read_bytes())
    assert params["version"] == "hwm-rhythm-1" and "study" not in params
    page.set_viewport_size({"width": 320, "height": 660})
    for tab in ("baseline", "evidence", "scene"):
        tap(tab)
        assert page.locator("#rh-root").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    assert page.inner_text("#w-events") == before
    page.set_viewport_size({"width": 1340, "height": 860})
    page.click('[data-w="tab-entry"]:visible')
    page.fill("#w-prompt", "4걸음마다 한 번 호흡하고 11초 후 6걸음")
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#rh-tags")
    assert "11 s" in page.inner_text("#rh-tags")
    page.keyboard.press("Escape")
    page.focus("#w-surface")
    page.keyboard.press("Shift+B")
    page.wait_for_selector("#rh-plot")
    assert page.input_value("#rh-text") == ""
    page.keyboard.press("Escape")


def test_guidance_observes_the_clock_and_keeps_the_belt_for_local_scoring(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1340, "height": 860})
    page.goto(base + "#world/rhythm-sync", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#rh-consent")
    page.context.set_offline(True)
    import math

    def tap(k):
        page.locator('[data-rh="' + k + '"]').click()

    def load_record(id, header, lines):
        payload = {
            "name": "control.csv",
            "mimeType": "text/csv",
            "buffer": (header + "\n" + "\n".join(lines) + "\n").encode(),
        }
        page.set_input_files("#rh-" + id, payload)
        page.wait_for_function("()=>!document.querySelector('#rh-control').disabled")

    def cue(count):
        load_record(
            "control",
            "time_s,step_frequency_hz,respiratory_signal",
            (
                f"{i / 100},{1.76 if i > 11700 else 1.68},{math.cos(2 * math.pi * 0.352 * i / 100 - 0.43):.7f}"
                for i in range(count)
            ),
        )

    def belt(count):
        load_record(
            "belt",
            "time_s,resp",
            (
                f"{i / 400},{math.cos(2 * math.pi * 0.352 * i / 400 + 0.16):.6f}"
                for i in range(count)
            ),
        )

    assert page.is_disabled("#rh-control") and page.is_disabled("#rh-run")
    assert "48.73%" in page.inner_text("#rh-motivation")
    page.check("#rh-consent")
    load_record("control", "time_s,id,respiratory_signal", ["0,12,3"])
    assert page.is_disabled("#rh-run")
    cue(12001)
    assert page.inner_text("#rh-hz") == "0–120 s"
    page.click("#rh-run")
    assert page.is_visible("#rh-forecasts")
    assert page.locator("[data-path]").count() == 3
    assert not page.is_visible("#rh-forecasts details")
    first = page.get_attribute(".rh-forecast path:nth-child(2)", "d")
    cue(14401)
    assert not page.is_visible("#rh-forecasts")
    belt(57601)
    page.fill("#rh-unpaced", "99.5")
    page.click("#rh-run")
    assert page.get_attribute(".rh-forecast path:nth-child(2)", "d") == first
    assert page.locator("[data-path]").count() == 6
    assert page.is_visible("#rh-forecasts details")
    page.click("[data-path=fresh]")
    assert not page.is_visible("[data-rh=follow]")
    assert page.locator(".rh-forecast circle").count() == 12
    page.click("[data-path=fitted]")
    assert page.is_visible("[data-rh=follow]")
    page.click("[data-path=current]")
    tap("follow")
    page.wait_for_selector("#rh-lung canvas")
    assert page.is_visible("#rh-linked")
    assert "105.60" in page.inner_text("#rh-linked")
    assert page.is_disabled("#rh-speed")
    assert page.get_attribute("[data-rh=play]", "aria-pressed") == "false"
    page.locator("#rh-position").evaluate(
        """e=>{e.value=6.52;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"""
    )

    def phase():
        return tuple(
            page.get_attribute("#rh-" + k, "data-phase") for k in ["lung", "body"]
        )

    origin = phase()
    page.fill("#rh-text", "지금부터 여덟 걸음에 한 번 호흡")
    page.press("#rh-text", "Enter")
    assert not page.is_visible("#rh-error"), page.inner_text("#rh-error")
    assert phase() == origin
    assert page.is_visible("#rh-link")
    tap("step-7")
    assert page.is_visible("#rh-link")
    tap("undo")
    tap("restart")
    tap("step-6")
    assert not page.is_visible("#rh-link") and not page.is_disabled("#rh-speed")
    tap("undo")
    assert page.is_visible("#rh-link")
    tap("record")
    tap("forget")
    assert not page.is_visible("#rh-forecasts") and page.is_disabled("#rh-run")
    assert not page.input_value("#rh-belt") and not page.input_value("#rh-control")
    tap("scene")
    assert not page.is_visible("#rh-link") and not page.is_disabled("#rh-speed")
    tap("evidence")
    assert "77.98%" in page.inner_text("#rh-evidence")
    page.keyboard.press("Escape")
    page.wait_for_selector("#rh-root", state="detached")


def test_interrupted_intake_retains_its_past_and_compares_voids_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"
    apply = '[data-w="future-apply"]'

    def prompt(text):
        page.fill("#w-prompt", text)
        page.press("#w-prompt", "Enter")

    def stop(minute, text):
        page.locator("#w-surface").focus()
        page.keyboard.press("y")
        page.fill("#wf-minute", str(minute))
        page.fill("#wf-input", text)
        page.click("#wf-check")
        page.wait_for_selector(apply + ":enabled")

    prompt("초코파이 한 상자를 20분 동안 먹다가 10분 만에 멈추고 한 시간 뒤 소변")
    page.wait_for_function(diag + ".minute===70")
    assert "234 g" in page.inner_text("#w-events")
    assert "50%" in page.inner_text("#w-events")
    if not page.is_visible("#w-prompt"):
        page.click('[data-w="tab-entry"]:visible')
    prompt("초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    stop(10, "지금부터 그만 먹자")
    assert page.get_attribute('[data-lane="meal"]', "aria-pressed") == "true"
    assert "27" in page.inner_text("#wf-status")
    assert "234 g" in page.inner_text("#wf-taken")
    assert "당류 84 g" in page.inner_text("#wf-taken")
    assert "0.00598%" in page.inner_text("#wf-portions")
    assert "0.00470%" in page.inner_text("#wf-portions")
    assert "150 g" in page.inner_text(".wf-rate")
    assert page.is_hidden("[data-w=future-model]")
    page.click('[data-jump="0"]')
    pools = page.locator(".wf-pools>div>div")
    assert pools.count() == 3
    for row in pools.all():
        values = row.locator("div>span").all_inner_texts()
        assert values[-1][2:] == values[-2][2:]
    page.click('[data-void-time="80"]')
    page.click(apply)
    assert page.evaluate(diag + ".minute") == 80
    assert page.evaluate(diag + ".paired")
    cups = page.inner_text("#w-specimen")
    assert "0.00598%" in cups and "0.00470%" in cups
    assert "−1.271 mg/dL" in cups and "7.715" in cups
    page.click('[data-w="sample-cut-80"]')
    page.wait_for_selector("#wd-mesh canvas:visible")
    organs = page.evaluate(diag + ".organs")
    assert organs["before"] and organs["cut"] and organs["key"] == "percent"
    assert organs["lumen"] == [True, True] and not organs["shaderErrors"]
    assert [f"{v:.5f}%" for v in organs["values"]] == ["0.00598%", "0.00470%"]
    page.fill("#wd-progress", "50")
    middle = page.evaluate(diag + ".organs")
    assert middle["fraction"] == 0.5
    assert middle["values"] == pytest.approx(organs["values"])
    assert "82.0 mL" in page.inner_text("#w-emptying")
    assert middle["scale"] == organs["scale"]
    page.fill("#wd-progress", "90")
    assert page.is_visible("#w-emptying small")
    assert page.evaluate(diag + ".organs.lumen") == [False, False]
    page.click('[data-w="duo-sample"]')
    assert page.evaluate(diag + ".organs.values") == [None, None]
    assert page.evaluate(diag + ".organs.lumen") == [False, False]
    assert "0.00470%" in page.inner_text("#w-specimen")
    assert "0.0 mL" in page.inner_text("#w-emptying")
    page.click('[data-w="pair-organs"]')
    page.click('[data-w="tab-entry"]:visible')
    page.click('[data-w="undo"]')
    prompt("Eat 4 Choco Pies over 20 min, void 60 min later")
    stop(10, "Stop eating and drink 250 mL of water")
    page.click("details.wf-rate summary")
    assert page.locator(".wf-rate tbody tr").count() == 4
    assert "−9.30" in page.inner_text(".wf-rate")
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate(
        """()=>[...document.querySelectorAll('.wf-layout,.wf-gate,.wf-cups,.wf-rate,.wf-pools,.wf-cups button')].every(e=>e.scrollWidth<=e.clientWidth+2)"""
    )
    page.fill("#wf-minute", "20")
    page.click("#wf-check")
    assert page.is_disabled(apply)
    assert page.is_visible("#wf-issue")


def test_state_controls_fire_only_on_valid_measurements_and_keep_fixed_schedules(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def state():
        return page.evaluate(diag)

    def tap(k):
        page.locator('[data-w="' + k + '"]:visible').first.click()

    def prompt(s):
        if not page.is_visible("#w-prompt"):
            tap("tab-entry")
        page.fill("#w-prompt", s)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#wf-check:visible")
        page.wait_for_function("!document.querySelector('#wf-check').disabled")

    def dismiss():
        page.keyboard.press("Escape")
        page.wait_for_selector("#wf-check", state="hidden")

    def marks():
        return page.locator("[data-hit]").evaluate_all(
            "es=>es.map(e=>Number(e.dataset.hit))"
        )

    def preview():
        page.click("#wf-check")
        page.wait_for_function("!document.querySelector('#wf-check').disabled")

    apply = '[data-w="future-apply"]'
    prompt("물 400mL 마시고 방광이 200mL 차면 소변")
    assert marks() == [42] and page.input_value("#wf-tick") == "42"
    assert (
        page.input_value("#wf-limit") == "200"
        and page.input_value("#wf-channel") == "bladder"
    )
    assert page.is_hidden('[data-w="future-model"]')
    assert page.is_enabled(apply)

    page.fill("#wf-limit", "250")
    assert page.is_disabled(apply)
    preview()
    second = marks()[0]
    assert second > 42
    page.fill("#wf-until", str(second - 1))
    preview()
    assert not marks() and page.is_disabled(apply)

    page.fill("#wf-until", str(second))
    preview()
    assert marks() == [second]
    page.fill("#wf-hold", "2")
    preview()
    assert not marks() and page.is_disabled(apply)
    page.fill("#wf-until", "360")
    preview()
    assert marks() == [second + 2]
    page.click(apply)
    assert state()["minute"] == second + 2 and state()["paired"]
    assert "B − A" not in page.inner_text("#w-specimen")

    tap("undo")
    assert state()["minute"] == 45 and not state()["paired"]
    prompt("초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변")
    assert marks() == [10] and page.input_value("#wf-tick") == "70"
    assert "234 g" in page.inner_text("#wf-taken")
    assert "0.00466%" in page.inner_text("#wf-portions")
    assert (
        page.is_hidden('[data-w="future-model"]')
        and page.locator(".wf-rate").count() == 0
    )
    page.click('[data-hit="10"]')
    assert (
        page.input_value("#wf-tick") == "10"
        and page.input_value("#wf-key") == "glucose"
    )

    page.fill("#wf-limit", "105")
    preview()
    assert marks()[0] > 10 and "234 g" not in page.inner_text("#wf-taken")
    page.fill("#wf-limit", "400")
    preview()
    assert not marks() and page.is_disabled(apply)
    dismiss()
    assert not state()["paired"]
    prompt(
        "40분 걷다가 심박수가 87bpm 이상이 3분간 유지되면 걷기를 멈추고; 심박수가 66 미만이면 물 300mL; 방광이 200mL 차면 비워"
    )
    assert marks() == [5, 8, 61]
    for m, k in [(8, "hr"), (61, "bladder"), (5, "hr")]:
        page.click('[data-hit="' + str(m) + '"]')
        assert page.input_value("#wf-tick") == str(m)
        assert page.input_value("#wf-key") == k

    page.set_viewport_size({"width": 320, "height": 568})
    assert page.evaluate(
        """()=>[...document.querySelectorAll('.wf-layout,#wf-monitor,#wf-reactions,#wf-reactions button,.wf-dialog .w-dialog-end')].every(el=>el.scrollWidth<=el.clientWidth+2)"""
    )
    page.set_viewport_size({"width": 1440, "height": 900})
    page.click('[data-hit="61"]')
    tap("future-apply")
    assert state()["minute"] == 61 and state()["paired"]

    tap("undo")
    page.locator("#w-surface").focus()
    page.keyboard.press("y")
    page.fill("#wf-minute", "0")
    page.click('[data-mode="when"]')
    page.select_option("#wf-channel", "steps")
    page.fill("#wf-limit", "500")
    page.fill("#wf-input", "Stop walking")
    preview()
    assert marks()[0] > 30
    page.fill("#wf-input", "Do not stop walking")
    preview()
    assert page.is_visible("#wf-issue") and page.is_disabled(apply)
    dismiss()
    prompt("동작 재생 물 400mL 마시고 방광이 200mL 차면 소변")
    tap("future-apply")
    assert state()["paired"] and state()["sequence"]


def test_sensor_paths_visit_update_and_branch_offline(staged_page):
    import csv

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/passage", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#fp-graph svg:visible")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator('[data-ic="' + k + '"]:visible').first.click()

    def enter(key, value):
        page.fill("#" + key, str(value))
        page.press("#" + key, "Enter")

    def schedule(s):
        enter("ic-line", s)
        page.wait_for_function(
            "!document.querySelector('#ic-root').matches('[aria-busy=true]')"
        )

    def numbers():
        return page.locator("#fp-numbers b").all_text_contents()

    def download():
        with page.expect_download() as info:
            tap("csv")
        result = info.value
        assert result.suggested_filename == "sensor-visits.csv"
        with result.path().open(encoding="utf-8") as f:
            return list(csv.DictReader(f))

    assert page.get_attribute("#ic-timebar", "max") == "60"
    assert page.locator("#fp-bars button").count() == 13
    food = "혈당 100 탄수화물 80g 40분 동안 먹기"
    schedule(food)
    assert numbers() == ["56.5%", "83.1%", "16.9%"]
    assert page.is_disabled("#fp-hit")
    original = download()
    assert len(original) == 13 and original[-1]["minute"] == "60"
    assert (
        sum(float(x["first_probability"]) for x in original)
        + float(original[0]["no_visit_by_60"])
        == 1
    )
    page.click("#fp-example")
    assert page.input_value("#fp-index") == "2"
    page.check("#fp-stop")
    assert page.is_visible("#fp-trace-b")
    assert "30 g" in page.inner_text("#fp-action")
    page.click("#fp-hit")
    assert page.input_value("#ic-timebar") == "25"
    paired = download()
    for row in paired:
        assert row["stop_minute"] == "25"
        if int(row["minute"]) <= 25:
            assert abs(float(row["path_a"]) - float(row["path_b"])) < 1e-8
    assert float(paired[-1]["path_a"]) > float(paired[-1]["path_b"])
    assert page.inner_text("#w-events") == before
    page.click('[data-bin="4"]')
    assert page.input_value("#ic-timebar") == "25"
    page.click('[data-bin="12"]')
    assert page.input_value("#ic-timebar") == "60"
    enter("fp-sensors", "102, 104, 110")
    revised = download()
    assert revised[3]["given_cgm"] == "110" and revised[4]["given_cgm"] == ""
    assert revised[-1]["original_by_probability"] == original[-1]["by_probability"]
    assert revised[-1]["by_probability"] != original[-1]["by_probability"]
    enter("fp-sensors", "105,,110")
    assert page.evaluate("!document.querySelector('#fp-sensors').validity.valid")
    enter("fp-sensors", "128, 105, 110")
    assert numbers() == ["100.0%", "100.0%", "0.0%"]
    assert page.is_hidden("#fp-trace-b")
    assert "08:05" in page.inner_text("#fp-hit")
    for mode in ("adjacent", "independent", "full"):
        page.select_option("#fp-mode", mode)
        assert numbers()[0] == "100.0%"
    page.click("#fp-reset")
    assert numbers() == ["56.5%", "83.1%", "16.9%"]
    page.set_viewport_size({"width": 320, "height": 568})
    page.click("#fp-evidence summary")
    assert "28.7%" in page.inner_text("#fp-evidence")
    assert page.evaluate(
        "()=>[...document.querySelectorAll('#ic-root,#ic-passage,#fp-bars,#ic-passage-tools,#fp-evidence')].every(e=>e.scrollWidth<=e.clientWidth+2)"
    )
    page.set_viewport_size({"width": 1440, "height": 900})
    tap("tab-plan")
    assert page.get_attribute("#ic-timebar", "max") == "120"
    tap("tab-passage")
    schedule("초코파이 한상자 먹고 한시간 뒤 소변")
    assert page.is_hidden("#ic-passage") and page.is_visible("#ic-blocked")
    assert page.is_disabled('[data-ic="csv"]')
    page.keyboard.press("Escape")
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    enter("w-prompt", "센서 경로 " + food)
    page.wait_for_function(
        "document.querySelector('#fp-from')?.textContent.includes('80 g')"
    )
    page.click("#fp-example")
    page.check("#fp-stop")
    tap("apply")
    page.wait_for_selector("#w-system-0")
    events = page.inner_text("#w-events")
    assert "50 g" in events and "62.5%" in events
    page.locator('[data-w="undo"]:visible').first.click()
    assert before == page.inner_text("#w-events")


def test_offline_meal_training_replays_and_clears_private_weights(staged_page):
    from human_worldmodel.learning import meal_training as fit

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/passage", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#fp-graph svg:visible")
    page.context.set_offline(True)
    requests = []
    page.on(
        "request",
        lambda request: (
            requests.append(request.url)
            if request.url.startswith(("https:", "http:"))
            else None
        ),
    )
    initial = page.inner_text("#w-events")

    def fp(name):
        return page.locator("#fp-" + name)

    def save(name):
        with page.expect_download() as result:
            fp(name).click()
        return Path(result.value.path()).read_text(encoding="utf-8")

    def choose(k, name, payload):
        fp(k + "-file").set_input_files(
            {
                "name": "private." + name,
                "mimeType": "application/json" if name == "json" else "text/csv",
                "buffer": payload.encode(),
            }
        )
        page.wait_for_function(
            "document.querySelector('#fp-training').getAttribute('aria-busy')==='false'"
        )

    def chance():
        return fp("numbers").locator("b").nth(1).inner_text()

    page.fill("#ic-line", "혈당 100 탄수화물 80g 40분 동안 먹기")
    page.press("#ic-line", "Enter")
    page.wait_for_function(
        "document.querySelector('#fp-from')?.textContent.includes('80 g')"
    )
    official = fp("source").inner_text()
    assert chance() == "83.1%"
    fp("training-toggle").click()
    demo = save("template")
    assert list(fit.read_csv(io.StringIO(demo))) == list(fit.sample())
    fp("train-demo").click()
    fp("use").wait_for()
    assert chance() == "83.1%" and "0.07876" in fp("result").inner_text()
    scores = json.loads(save("save-report"))
    assert scores["scored_meals"] == 80 and scores["folds"] == 8
    model = fit.SensorModel.loads(save("save-model"))
    assert model.source == "synthetic"
    fp("use").click()
    assert chance() == "99.5%" and "83.1%" in fp("delta").inner_text()
    fp("sensors").fill("102, 104, 110")
    fp("update").click()
    fp("example").click()
    fp("stop").check()
    with page.expect_download() as result:
        page.locator('[data-ic="csv"]').click()
    with Path(result.value.path()).open(encoding="utf-8") as stream:
        rows = list(csv.DictReader(stream))
    assert rows[-1]["model_source"] == "synthetic" and rows[-1]["path_b"]
    assert float(rows[-1]["mean_a"]) == pytest.approx(136.53738, abs=1e-4)
    assert float(rows[-1]["public_by_probability"]) == pytest.approx(0.849, abs=0.0005)
    assert [float(r["path_a"]) for r in rows[:4]] == [100, 102, 104, 110]
    assert [float(r["path_b"]) for r in rows[:4]] == [100, 102, 104, 110]
    fp("stop").uncheck()
    fp("training-toggle").click()
    choose("model", "json", '{"notes":"private"}')
    assert "hwm.cgm-path.v1" in fp("train-note").inner_text()
    choose("meals", "csv", "source,private\nprivate,33")
    assert "private" not in fp("training").inner_text() and chance() == "99.5%"
    fp("restore").click()
    assert chance() == "84.9%"
    fp("training-toggle").click()
    learned, _ = fit.train(fit.sample())
    choose("model", "json", learned.dumps())
    assert not fp("save-report").is_visible()
    fp("use").click()
    assert chance() == "99.5%"
    fp("training-toggle").click()
    single = "\n".join(demo.replace("synthetic,", "local,").splitlines()[:11])
    choose("meals", "csv", single)
    scores = json.loads(save("save-report"))
    assert scores["source"] == "local" and scores["scored_meals"] == 3
    assert scores["rank_warning"] and scores["split"] == "forward"
    page.set_viewport_size({"width": 320, "height": 670})
    assert fp("training").evaluate("e=>e.scrollWidth<=e.clientWidth+2")
    fp("use").click()
    assert page.inner_text("#w-events") == initial
    assert not requests
    page.keyboard.press("Escape")
    page.wait_for_selector("#ic-root", state="hidden")
    page.evaluate("location.hash='#world/passage'")
    page.wait_for_selector("#fp-graph svg:visible")
    assert fp("source").inner_text() == official
    fp("training-toggle").click()
    assert not fp("candidate").is_visible()


def test_repeated_meals_private_fit_and_prompt_offline(staged_page):
    from human_worldmodel.learning import repeat_training as rt

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(base + "#world/repeats", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#rp-chart svg:visible")
    page.context.set_offline(True)
    requests = []
    page.on(
        "request",
        lambda req: (
            requests.append(req.url)
            if req.url.startswith(("https:", "http:"))
            else None
        ),
    )
    initial = page.inner_text("#w-events")

    def rp(key):
        return page.locator("#rp-" + key)

    def download(el):
        with page.expect_download() as done:
            el.click()
        return Path(done.value.path()).read_text(encoding="utf-8")

    def choose(kind, data):
        rp(kind + "-file").set_input_files(
            {
                "name": "local." + kind,
                "mimeType": "text/csv" if kind == "csv" else "application/json",
                "buffer": data.encode(),
            }
        )
        page.wait_for_function(
            "document.querySelector('#rp-training').getAttribute('aria-busy')==='false'"
        )

    def forecast():
        s = download(page.locator('[data-ic="csv"]'))
        return list(csv.DictReader(io.StringIO(s)))

    def enter(key, s):
        page.fill("#" + key, s)
        page.press("#" + key, "Enter")
        page.wait_for_function(
            "document.querySelector('#ic-root')?.getAttribute('aria-busy')==='false'"
        )

    assert "144" in rp("source").inner_text()
    assert "9.22" in rp("scores").inner_text()
    a = forecast()
    assert [int(row["minute"]) for row in a] == list(rt.HORIZONS)
    assert float(a[-1]["direct_change"]) == pytest.approx(-0.385, abs=0.001)
    assert float(a[-1]["subtracted_change"]) == pytest.approx(0.766, abs=0.001)
    rp("point-40").click()
    assert page.input_value("#ic-timebar") == "40"
    rp("swap").click()
    b = forecast()
    assert float(b[-1]["direct_change"]) == pytest.approx(
        -float(a[-1]["direct_change"])
    )
    assert a[1]["day_1_change"] == b[1]["day_2_change"]
    rp("reset").click()
    rp("level").click()
    assert rp("level").get_attribute("aria-pressed") == "true"
    rp("in-5").fill("405")
    assert rp("invalid").is_visible() and not rp("output").is_visible()
    assert page.is_disabled('[data-ic="csv"]')
    rp("in-5").fill("120")
    assert rp("output").is_visible()
    enter("ic-line", "혈당 100 초코파이 두 개 먹기")
    assert rp("in-0").input_value() == rp("in-3").input_value() == "100"
    assert rp("in-5").input_value() == "120"
    rp("in-3").fill("96")
    page.click('[data-ic="tab-past"]')
    page.click('[data-ic="tab-repeats"]')
    assert rp("in-3").input_value() == "96"
    rp("compare").click()
    rp("reset").click()
    c = forecast()
    assert "50 g" in rp("meal").inner_text()
    assert float(c[-1]["day_1_change"]) != pytest.approx(float(a[-1]["day_1_change"]))
    assert c[-1]["direct_change"] == a[-1]["direct_change"]
    rp("open").click()
    demo = download(rp("template"))
    assert list(rt.read_csv(io.StringIO(demo))) == list(rt.sample())
    report = json.loads(download(rp("save-report")))
    assert (report["people"], report["pairs"], report["visits"]) == (12, 72, 144)
    model = rt.RepeatModel.loads(download(rp("save-model")))
    assert model.source == "synthetic"
    choose("csv", demo.replace("synthetic,", "local,"))
    assert json.loads(download(rp("save-report")))["source"] == "local"
    assert forecast()[-1]["model_source"] == "local"
    choose("json", '{"notes":"private"}')
    assert "hwm.cgm-repeat.v1" in rp("note").inner_text()
    choose("csv", "private,unusable")
    assert "private" not in rp("note").inner_text()
    page.evaluate("""()=>{document.querySelector('#rp-example').click()
                        document.querySelector('#rp-cancel').click()}""")
    assert forecast()[-1]["model_source"] == "local"
    rp("clear").click()
    assert not rp("chart").is_visible() and rp("invalid").is_visible()
    learned, _ = rt.train(rt.sample())
    choose("json", learned.dumps())
    assert rp("chart").is_visible() and not rp("save-report").is_visible()
    assert float(forecast()[-1]["direct_change"]) == pytest.approx(
        float(a[-1]["direct_change"])
    )
    page.set_viewport_size({"width": 320, "height": 720})
    assert page.locator("#ic-repeats").evaluate("e=>e.scrollWidth<=e.clientWidth+2")
    rp("open").click()
    enter("ic-line", "초코파이 한 상자 먹기")
    assert rp("invalid").is_visible() and not rp("chart").is_visible()
    enter("ic-line", "초코파이 두 개 먹고 30분 뒤 바나나 한 개")
    assert rp("invalid").is_visible() and not rp("output").is_visible()
    assert page.inner_text("#w-events") == initial
    page.keyboard.press("Escape")
    page.wait_for_selector("#ic-root", state="hidden")
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    enter("w-prompt", "두 날 비교 혈당 103 초코파이 두 개")
    page.wait_for_selector("#rp-chart svg:visible")
    assert "50 g" in rp("meal").inner_text() and rp("in-3").input_value() == "103"
    assert "144" in rp("source").inner_text()
    assert not requests


def test_delayed_reading_keeps_inferred_gaps_out_of_stop_actions(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1380, "height": 900})
    page.goto(base + "#world", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def send(key, value):
        page.fill("#" + key, value)
        page.press("#" + key, "Enter")
        page.wait_for_function(
            "document.querySelector('#ic-root')?.getAttribute('aria-busy')==='false'"
        )

    def output():
        with page.expect_download() as done:
            page.locator('[data-ic="csv"]').click()
        return list(csv.DictReader(io.StringIO(done.value.path().read_text())))

    def chance():
        return page.locator("#fp-numbers b").nth(1).inner_text()

    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    send("w-prompt", "첫 도달 혈당 100 탄수화물 80g 40분 동안 먹기, 센서값 119, ?, 119")
    page.wait_for_selector('#fp-graph [data-missing="10"]')
    assert page.input_value("#ic-timebar") == "15" and chance() == "96.3%"
    assert "80.4%" in page.inner_text("#fp-gap-totals")
    assert "81.0%" in page.inner_text("#fp-gap-totals")
    page.click("#fp-to-input")
    assert page.locator("#fp-sensors").evaluate("e=>e===document.activeElement")
    page.check("#fp-stop")
    # The sampled hidden +10 crosses, but it cannot stop this meal.
    assert "08:10" in page.inner_text("#fp-hit")
    assert not page.is_visible("#fp-trace-b")
    first = output()
    assert first[2]["given_cgm"] == "" and first[2]["bin_source"] == "gap"
    assert float(first[2]["path_a"]) >= 120 and not first[2]["stop_minute"]
    assert first[3]["bin_source"] == "given" and first[3]["given_cgm"] == "119"
    assert first[4]["bin_source"] == "future" and first[4]["given_cgm"] == ""
    assert float(first[-1]["if_no_visit_by_probability"]) == pytest.approx(
        0.810, abs=0.0005
    )
    page.click("#fp-example")
    assert page.is_visible("#fp-trace-b")
    b = output()
    assert int(b[-1]["stop_minute"]) >= 20
    for row in b:
        if int(row["minute"]) <= int(row["stop_minute"]):
            assert float(row["path_b"]) == pytest.approx(float(row["path_a"]))
    page.uncheck("#fp-stop")
    page.set_viewport_size({"width": 320, "height": 660})
    page.click("#fp-gap-times button")
    assert page.input_value("#ic-timebar") == "10"
    page.keyboard.type("118")
    page.keyboard.press("Enter")
    assert not page.is_visible("#fp-gaps")
    assert chance() == "78.9%" and "96.3%" in page.inner_text("#fp-late")
    after = output()
    assert after[2]["bin_source"] == "given" and after[2]["sd_a"] == "0"
    assert after[-1]["previous_by_probability"] == first[-1]["by_probability"]
    assert all(r["issued_minute"] == "15" for r in first + after)
    page.select_option("#fp-mode", "independent")
    assert page.is_hidden("#fp-late")
    page.select_option("#fp-mode", "full")
    send("ic-line", "센서값 119 ? 119")
    assert chance() == "96.3%"
    send("ic-line", "센서값 119 118 119")
    assert chance() == "78.9%" and page.is_visible("#fp-late")
    page.fill("#fp-sensors", "119")
    page.click("#fp-gap-add")
    assert page.input_value("#fp-sensors") == "119, ?"
    send("fp-sensors", ", ".join(["?"] * 12))
    assert chance() == "83.1%" and page.input_value("#ic-timebar") == "60"
    assert page.locator("#fp-gap-times button").count() == 12
    assert page.is_disabled("#fp-gap-add")
    page.click("#fp-evidence summary")
    assert "0.17734" in page.inner_text("#fp-mask-results")
    for selector in (
        "#fp-mask-results",
        "#fp-gaps",
        "#ic-passage-tools",
        "#ic-passage",
    ):
        assert page.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+2")
    page.click("#fp-reset")
    assert page.is_hidden("#fp-gaps") and page.input_value("#fp-sensors") == ""
    assert page.inner_text("#w-events") == before


def test_intestinal_perturbation_and_villus_share_one_clock_without_changing_body(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base, wait_until="domcontentloaded")
    page.wait_for_selector("#w-surface canvas:visible")
    page.wait_for_selector("#opening", state="hidden")
    page.context.set_offline(True)
    diag = "__HWM_STUDIO_API__.world.diagnostics()"

    def tap(key, prefix="va"):
        page.locator(f'#w-dialog [data-{prefix}="{key}"]:visible').first.click()

    def get(k):
        return page.inner_text("#va-" + k)

    def slider(k, v):
        page.fill("#va-" + k, str(v))

    def run(s):
        if not page.is_visible("#w-prompt"):
            page.locator('[data-w="tab-entry"]:visible').first.click()
        page.fill("#w-prompt", s)
        page.press("#w-prompt", "Enter")
        page.wait_for_selector("#vi-mesh[data-backend]")

    run("소장 융모 초코파이 한상자 먹고 한시간뒤에 쉬를 할때")
    assert page.evaluate(diag + ".minute") == 80
    assert "160 g" in get("warn") and "5.98 mg/dL" in get("void")
    assert page.get_attribute('[data-vi="flow"]', "aria-pressed") == "false"
    assert page.get_attribute("#vi-mesh", "data-geometry") == "450/130/145"
    slider("from", 20)
    slider("factor", 50)
    assert "4.83 mg/dL" in get("void") and "0.00483%" in get("void")
    assert "54.84" in get("data")
    with page.expect_download() as download:
        tap("va-csv", "w")
    rows = list(csv.DictReader(io.StringIO(download.value.path().read_text())))
    assert len(rows) == 722
    for r, s in zip(rows[::2], rows[1::2], strict=True):
        m = int(r["minute"])
        assert r["stomach_g"] == s["stomach_g"]
        if m <= 20:
            assert (
                r["glucose_mg_dl"] == s["glucose_mg_dl"]
                and r["absorbed_g"] == s["absorbed_g"]
            )
        if m != 80:
            assert r["void_glucose_mg_dl"] == s["void_glucose_mg_dl"] == ""
        for x in [r, s]:
            total = sum(float(x[k]) for k in ("stomach_g", "intestine_g", "absorbed_g"))
            assert float(x["consumed_g"]) == pytest.approx(total, abs=3e-9)
    assert float(rows[161]["void_glucose_pct_w_v"]) == pytest.approx(0.0048260915)
    before = get("data")
    tap("shape")
    slider("height", 525)
    slider("depth", 115)
    page.wait_for_selector('#vi-mesh[data-geometry="525/115/145"]')
    tap("median")
    tap("skin", "vi")
    page.wait_for_selector('#vi-mesh[data-geometry="450/130/0"]')
    page.locator("#vi-mesh").click()
    assert "상피" in page.inner_text("#vi-selection")
    tap("cut", "vi")
    page.wait_for_selector('#vi-mesh[data-geometry="450/130/145"]')
    tap("lymph", "vi")
    assert page.get_attribute('[data-vi="lymph"]', "aria-pressed") == "false"
    tap("response")
    assert get("data") == before
    slider("clock", 42)
    assert page.evaluate(diag + ".minute") == 80
    tap("va-path", "w")
    assert page.input_value("#pf-minute") == "42"
    tap("absorption-lab", "w")
    assert (
        page.input_value("#va-clock") == "42"
        and page.input_value("#va-factor") == "100"
    )
    tap("va-time", "w")
    assert page.evaluate(diag + ".minute") == 42
    run("소장 융모 초코파이 두 개 먹고 30분 걷고 바나나 한 개 먹기")
    slider("clock", 40)
    tap("account")
    page.select_option("#va-meal", "1")
    assert "바나나" in get("description")
    tap("va-gastric", "w")
    assert "바나나" in page.inner_text("#gm-panel")
    tap("absorption-lab", "w")
    assert page.input_value("#va-clock") == "40" and page.input_value("#va-meal") == "1"
    page.set_viewport_size({"width": 360, "height": 740})
    page.wait_for_selector("#vi-mesh[data-backend]")
    assert page.locator("#w-absorption").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    page.evaluate("location.hash='#world/absorption'")
    page.wait_for_selector("#vi-mesh[data-backend]")
    assert page.locator("#va-meal option").count() == 3
    page.keyboard.press("Escape")
    assert page.evaluate("location.hash") == "#world"


def test_liquid_assignment_training_preserves_the_current_body(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/liquid-order", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_function(
        "Number(document.querySelector('#lo-geometry')?.dataset.triangles)>0"
    )
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k, group="lo"):
        page.locator(f'#w-dialog [data-{group}="{k}"]:visible').first.click()

    def text(k):
        return page.inner_text("#lo-" + k)

    def edit(k, v):
        page.fill("#lo-num-" + k, str(v))
        page.press("#lo-num-" + k, "Tab")

    assert text("g-F") == "2.56 g" and text("g-S") == "3.50 g"
    assert "0.0 mg" in text("gap")
    tap("load-75")
    assert "7.6 mg" in text("gap")
    edit("duration", 120)
    assert "0.0 mg" in text("gap")
    tap("add")
    assert page.input_value("#lo-num-delay") == "135"
    edit("delay", 0)
    assert page.is_visible("#lo-error")
    tap("round")
    tap("tab-fit")
    page.wait_for_selector("#lo-heat svg")
    assert "6.333" in text("fit-info")
    for minute, value in zip(
        [15, 30, 45, 60, 90, 120, 180], [2, 4, 8, 15, 11, 4, 1], strict=True
    ):
        page.fill("#lo-y10-" + str(minute), str(value))
    tap("fit-10")
    assert "0.32" in text("fit-info") and "2.590" in text("fit-info")
    assert page.locator("#lo-plot .pf-isolated").count() == 2
    tap("reset-10")
    tap("free")
    tap("fit-25")
    assert "9.741" in text("ready-25")
    tap("fixed")
    tap("fit-25")
    assert "8.644" in text("ready-25")
    tap("tab-plan")
    tap("load-75")
    page.fill("#lo-clock", "30")
    assert "72.5" in text("selection")
    with page.expect_download() as saved:
        tap("liquid-csv", "w")
    data = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert len(data) == 362
    for f, s in zip(data[::2], data[1::2], strict=True):
        assert f["selected_order"] == s["selected_order"] == "F"
        assert (
            f["selected_glucose_change_mg_dl"]
            == s["selected_glucose_change_mg_dl"]
            == f["glucose_change_mg_dl"]
        )
        for row in [f, s]:
            def g(key, entry=row):
                return float(entry[key])

            assert (
                abs(
                    g("consumed_g")
                    - g("gastric_g")
                    - g("intestinal_g")
                    - g("uptake_cumulative_g")
                )
                < 1e-7
            )
    tap("tab-score")
    assert "−0.038" in text("score")
    page.select_option("#lo-group", "second")
    assert "−0.168" in text("score")
    page.set_viewport_size({"width": 320, "height": 733})
    page.wait_for_function("document.querySelector('#w-liquid').clientWidth<=320")
    assert page.evaluate("""()=>{const r=q=>document.querySelector(q).getBoundingClientRect();
         return r('[data-lo=forward]').right<r('#lo-clock').left&&
         ['#lo-score','#lo-scroll','#w-liquid','.w-dialog-body'].every(q=>{
            const e=document.querySelector(q);return e.scrollWidth<=e.clientWidth+1
         })}""")
    tap("dismiss", "w")
    page.wait_for_selector("#w-liquid", state="detached")
    assert before == page.inner_text("#w-events")
    if not page.is_visible("#w-prompt"):
        page.locator('[data-w="tab-entry"]:visible').first.click()
    page.fill(
        "#w-prompt", "위와 소장 학습 포도당 음료 32g 12분 동안 마시고 4시간 후 인슐린"
    )
    page.press("#w-prompt", "Enter")
    page.wait_for_selector("#lo-stage-S canvas")
    assert page.input_value("#lo-clock") == "252"
    assert page.input_value("#lo-metric") == "insulin"
    assert "32 g" in text("total")
    assert page.inner_text("#w-events") == before


def test_local_recurrent_weights_and_shifted_activity_share_a_private_3d_clock(
    staged_page,
):
    import csv
    import hashlib
    from io import StringIO

    from tools.evidence.dynamics_example import PIN

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1360, "height": 900})
    page.goto(base + "#world/dynamics", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#dx-strips button")
    requests = []
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )
    page.context.set_offline(True)
    before = page.inner_text("#w-events")

    def tap(k):
        page.locator(f'[data-dx="{k}"]:visible').first.click()

    def download(k):
        with page.expect_download() as file:
            tap(k)
        return file.value.path().read_bytes()

    def table():
        return list(csv.DictReader(StringIO(download("save").decode())))

    def upload(raw):
        page.set_input_files(
            "#dx-file",
            {
                "name": "local.hwm-dynamics.json",
                "mimeType": "application/json",
                "buffer": raw,
            },
        )

    page.fill(
        "#tl-line",
        "30분 전 초코파이 두 개 먹고 지금 혈당 112 맥박 76, 10분 뒤 20분 걷기",
    )
    page.press("#tl-line", "Enter")
    page.wait_for_selector('#ic-root[aria-busy="false"]')
    page.locator('[data-dx-seek="15"]').first.click()
    assert [page.get_attribute("#dx-pose-" + k, "data-kind") for k in ("a", "b")] == [
        "walk",
        "rest",
    ]
    initial = table()
    assert len(initial) == 24
    assert initial[0]["pulse_bpm"] == initial[12]["pulse_bpm"]
    assert initial[2]["pulse_bpm"] != initial[14]["pulse_bpm"]
    page.select_option("#dx-mode", "withheld")
    assert all(row["walk"] == "" and row["motion_known"] == "0" for row in table()[12:])
    assert page.get_attribute("#dx-pose-b", "data-kind") == "walk"
    tap("guide")
    weights = download("example")
    assert hashlib.sha256(weights).hexdigest() == PIN
    assert len(download("data").splitlines()) == 10369
    data = json.loads(weights)
    data["source"] = "local"
    data["net"][1]["read.bias"][1] += 0.2
    raw = json.dumps(data).encode()
    pin = hashlib.sha256(raw).hexdigest()
    upload(raw)
    page.wait_for_function(
        "p=>document.querySelector('#dx-hash').textContent.includes(p)", arg=pin
    )
    local = table()
    assert initial[:12] == local[:12]
    assert (
        local[12]["model_sha256"] == pin
        and local[12]["pulse_bpm"] != initial[0]["pulse_bpm"]
    )
    upload(b'{"extra":"private-untrusted"}')
    page.wait_for_function(
        "()=>document.querySelector('#dx-notice').textContent.includes('1 MiB')"
    )
    assert "private-untrusted" not in page.inner_text("#ic-root")
    assert local == table()
    tap("restore")
    assert table()[12]["model_sha256"] == PIN
    tap("guide")
    page.set_viewport_size({"width": 320, "height": 840})
    tap("physical")
    assert page.is_visible("#dx-sugar-b")
    assert page.locator("#ic-root").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    page.wait_for_selector("#ic-root", state="detached")
    assert page.inner_text("#w-events") == before and not requests


@pytest.mark.parametrize("switch_to_lab", [False, True])
def test_home_link_defers_hidden_body_and_reveals_it_offline(staged_page, switch_to_lab):
    page, base, _, _ = staged_page
    pending = []
    page.route("**/assets/hwm_pack_1-*", pending.append)
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening[data-home] img:visible")
    page.wait_for_function("document.querySelector('#opening img').naturalWidth===640")
    assert "집" in page.inner_text("#demo-message")
    for w, h in [(320, 568), (568, 320), (1360, 768)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#opening").evaluate(
            "e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1"
        )
    assert pending
    pending[0].continue_()
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    diagnostics = "__HWM_STUDIO_API__.world.diagnostics()"
    assert page.evaluate(diagnostics + ".frames") == 0
    page.set_viewport_size({"width": 390, "height": 844})
    page.evaluate("__HWM_STUDIO_API__.renderFrameNow(0)")
    assert page.evaluate(diagnostics + ".frames") == 0
    if switch_to_lab:
        page.evaluate("location.hash='world/labs'")
        page.wait_for_selector("#w-dialog.wl-dialog")
        page.wait_for_function(diagnostics + ".frames>0")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root", state="detached")
    page.wait_for_function(diagnostics + ".frames>0")
    assert page.evaluate("location.hash") == "#world"
    page.evaluate("location.hash='world/home'")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.evaluate("location.hash='world/layers'")
    page.wait_for_selector("#hm-root", state="detached")
    page.wait_for_function(diagnostics + ".columns===3")


def test_private_walkable_home_routes_are_cancellable_and_share_the_body_cursor(
    staged_page,
):
    import csv
    from io import StringIO

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode="flat"]')
    page.context.set_offline(True)
    requests = []
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )

    def press(k, region="#hm-root"):
        page.locator(f'{region} [data-hm="{k}"]:visible').first.click()

    def at(n, t):
        page.wait_for_selector(
            f'#hm-root[data-minute="{t}"][data-actions="{n}"][data-busy="false"]',
            timeout=45000,
        )

    def propose():
        page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변")
        page.press("#hm-input", "Enter")
        page.wait_for_selector('[data-hm="run"]')

    at(0, 0)
    assert page.evaluate("""()=>['#hm-root','#hm-dock','.hm-top'].every(s=>{
    const node=document.querySelector(s);return node.clientWidth>=node.scrollWidth;})""")
    before = page.inner_text("#w-events")
    page.keyboard.down("w")
    page.wait_for_function("Number(document.querySelector('#hm-root').dataset.z)<1.75")
    page.keyboard.up("w")
    propose()
    assert page.locator(".hm-bottom").evaluate("e=>e.inert")
    assert page.locator("#hm-sheet ol li").count() == 3
    press("run")
    page.wait_for_selector("#hm-root[data-busy=true]")
    press("stop")
    at(0, 0)
    propose()
    press("run")
    at(3, 81)
    assert "mg/dL" in page.inner_text("#hm-feedback")
    assert page.inner_text("#w-events") == before
    press("journal")
    with page.expect_download() as download:
        press("save")
    rows = list(csv.DictReader(StringIO(download.value.path().read_text())))
    assert len(rows) == 82
    assert [rows[k]["location"] for k in [0, 20, 80]] == ["table", "sofa", "toilet"]
    assert rows[0]["amount"] == "300"
    assert 5.9 < float(rows[80]["void_glucose_mg_dl"]) < 6
    assert not rows[81]["void_glucose_mg_dl"]
    press("back")
    press("undo")
    at(2, 80)
    press("time")
    page.fill("#hm-temp", "31.5")
    page.select_option("#hm-lights", "on")
    page.locator("#hm-settings button[type=submit]").click()
    assert page.get_attribute("#hm-root", "data-lights") == "on"
    press("body")
    press("apply")
    page.wait_for_selector("#hm-root", state="detached")
    assert page.inner_text("#w-events") != before
    assert "300" in page.inner_text("#w-events")
    body = page.evaluate("__HWM_STUDIO_API__.world.diagnostics()")
    assert body["frames"] and body["minute"] == 80
    page.click("[data-w=apartment]")
    at(2, 80)
    press("places")
    press("go-fridge", "#hm-sheet")
    page.wait_for_selector("#hm-use")
    page.select_option("#hm-food", "pie")
    press("box")
    assert page.input_value("#hm-amount") == "12"
    assert "168 g" in page.inner_text("#hm-recipe")
    press("mode-water")
    assert page.get_attribute("#hm-use", "data-kind") == "water"
    page.fill("#hm-amount", "370")
    page.locator("#hm-use button[type=submit]").click()
    at(3, 82)
    press("time")
    page.fill("#hm-start", "21:15")
    page.locator("#hm-new button").click()
    at(0, 0)
    assert page.inner_text("#hm-clock") == "21:15"
    assert not requests


def test_five_minute_window_releases_no_future_measurement_offline(staged_page):
    from tools.evidence.dynamics_example import PIN

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base + "#world/feedback", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#fb-root[aria-busy="false"][data-index="61"]')
    requests = []
    page.on(
        "request",
        lambda req: requests.append(req.url) if req.url.startswith("http") else None,
    )
    page.context.set_offline(True)
    state = page.text_content("#w-events")

    def tap(key):
        page.locator(f'[data-fb="{key}"]:visible').first.click()

    def data(key):
        return page.get_attribute("#fb-root", "data-" + key)

    def save(key):
        with page.expect_download() as file:
            tap(key)
        return file.value.path().read_bytes()

    def rows():
        return list(csv.DictReader(io.StringIO(save("save").decode())))

    def upload(v):
        page.set_input_files(
            "#fb-archive",
            {
                "name": "test.hwm-window.json",
                "mimeType": "application/json",
                "buffer": json.dumps(v).encode(),
            },
        )
        page.wait_for_selector('#fb-root[aria-busy="false"]')

    assert data("minute") == "30" and data("peek") == "false"
    assert page.locator("#fb-chart [data-entry=meal]").count() == 1
    assert page.locator("#fb-chart [data-entry=motion]").count() > 0
    initial = rows()
    assert len(initial) == 60 and initial[0]["model_sha256"] == PIN
    assert {r["mode"] for r in initial} == {"both", "glucose", "pulse", "none", "hold"}
    for r in initial[30:]:
        assert not any(
            r[k]
            for k in (
                "released_glucose_mg_dl",
                "released_pulse_bpm",
                "absolute_error_glucose",
                "absolute_error_pulse",
            )
        )
    svg = page.inner_html("#fb-chart")
    tap("settings")
    window = json.loads(save("download"))
    window["outcomes"][6:] = [[313.5, 141.0]] * 18
    upload(window)
    assert data("index") == "private"
    assert page.inner_html("#fb-chart") == svg
    altered = rows()
    assert altered == [dict(r, data_source="imported") for r in initial]
    upload(dict(window, comment="private-field"))
    page.wait_for_selector("#fb-message:visible")
    assert "private-field" not in page.inner_text("#fb-root")
    assert rows() == altered
    tap("peek")
    visible = rows()
    assert visible[:-5] == altered[:-5]
    for a, b in zip(visible[-5:], altered[-5:], strict=True):
        assert a["released_glucose_mg_dl"] == "313.5"
        assert a["prior_glucose_mg_dl"] == b["prior_glucose_mg_dl"]
        assert float(a["absolute_error_glucose"]) == pytest.approx(
            abs(float(a["prior_glucose_mg_dl"]) - 313.5)
        )
    tap("pulse")
    tap("mask-pulse")
    tap("forward")
    after = rows()
    assert data("minute") == "35" and data("mask") == "pulse"
    assert [r["prior_pulse_bpm"] for r in after[:35]] == [
        r["prior_pulse_bpm"] for r in visible[:35]
    ]
    assert after[35]["prior_pulse_bpm"] != visible[35]["prior_pulse_bpm"]
    page.select_option("#fb-policy", "unplanned")
    assert page.locator("#fb-chart [data-entry=motion]").count() == 0
    page.select_option("#fb-policy", "blind")
    assert not page.locator("#fb-chart [data-entry]").count()
    page.select_option("#fb-horizon", "24")
    assert data("peek") == "false" and len(rows()) == 120
    page.press("#fb-step", "End")
    assert data("minute") == "115"
    page.select_option("#fb-horizon", "12")
    assert data("minute") == "55" and page.input_value("#fb-step") == "11"
    page.set_viewport_size({"width": 320, "height": 690})
    tap("clear")
    page.wait_for_selector('#fb-root[aria-busy="false"][data-index="61"]')
    assert data("minute") == "30" and data("engine") == "example"
    assert page.locator("#ic-root").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.keyboard.press("Escape")
    page.wait_for_selector("#ic-root", state="detached")
    assert state == page.text_content("#w-events") and not requests


def test_webgl_home_overlay_picks_in_place_without_advancing_or_loading_atlas(
    staged_page,
):
    fallback, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page = fallback.context.browser.new_page(
        reduced_motion="reduce", viewport={"width": 1440, "height": 900}
    )
    if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
        page.close()
        pytest.skip("WebGL 2 is unavailable")
    page.set_default_timeout(55000)
    errors = []
    page.on("pageerror", errors.append)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-lit=true]")
    requests = []
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def player():
        return page.locator("#hm-root").evaluate("""e=>[e.dataset.x,e.dataset.z,
        e.dataset.minute,e.dataset.shown,e.dataset.actions,e.dataset.mode]""")

    assert player()[-1] == "follow"
    # Reduced motion holds even with the idle figure explicitly enabled.
    initial = player()
    page.wait_for_selector("#hm-root[data-idle-motion=false]")
    page.click("#hm-clock")
    assert page.input_value("#hm-idle-mode") == "auto"
    page.select_option("#hm-idle-mode", "on")
    page.click("#hm-settings button[type=submit]")
    page.wait_for_selector("#hm-sheet", state="hidden")
    assert page.get_attribute("#hm-root", "data-idle-motion") == "false"
    page.emulate_media(reduced_motion="no-preference")
    page.wait_for_selector("#hm-root[data-idle-motion=true]")
    page.focus("#hm-input")
    page.wait_for_selector("#hm-root[data-idle-motion=false]")
    page.locator("#hm-input").blur()
    page.wait_for_selector("#hm-root[data-idle-motion=true]")
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_selector("#hm-root[data-idle-motion=false]")
    assert player() == initial
    # The frontmost torso and the keyboard shortcut open the same view.
    page.mouse.click(615, 355)
    page.wait_for_selector("#hm-root[data-stance=true] #hm-st-pins i:not([hidden]) span")
    assert page.locator("#hm-st-pins i:not([hidden]) span:visible").count() == 3
    page.click("#hm-st-chart")
    page.wait_for_selector("#hm-root[data-displacement=true] #hm-st-field canvas")
    page.keyboard.press("q")
    page.wait_for_selector("#hm-stance", state="hidden")
    assert player() == initial
    press("camera")
    page.wait_for_selector("#hm-root[data-mode=first]")
    before = player()
    press("portrait")
    page.wait_for_selector("#hm-root[data-portrait=true][data-mode=follow]")
    page.keyboard.press("ArrowLeft")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root[data-portrait=false][data-mode=first]")
    assert player() == before
    page.keyboard.press("b")
    page.wait_for_selector("#hm-root[data-portrait=true][data-mode=follow]")
    page.keyboard.press("x")
    page.wait_for_selector("#hm-root[data-section=true] #hm-section[data-mode='0']")
    assert page.get_attribute("#hm-portrait", "aria-pressed") == "false"
    # Inspect one breath at a fixed minute without running the player.
    # The ordinary starting phase is restored when leaving the trace.
    cycle = page.locator("#hm-cycle")
    at_rest = cycle.get_attribute("data-phase")
    page.locator("#hm-cycle-track").evaluate("""e=>{
    e.value=410;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    page.wait_for_selector(
        "#hm-section[data-cycle=held] #hm-cycle[data-phase='0.41000']"
    )
    assert "+500 mL" in page.inner_text("#hm-cycle-read")
    page.press("#hm-cycle-track", "ArrowLeft")
    page.wait_for_selector("#hm-cycle[data-phase='0.40900']")
    press("section-slow")
    press("section-pulse")
    page.wait_for_selector("#hm-cycle[data-playing=true]")
    assert page.get_attribute("[data-hm=section-slow]", "aria-pressed") == "true"
    press("section-pulse")
    page.wait_for_selector("#hm-cycle[data-playing=false]")
    assert 0.409 <= float(cycle.get_attribute("data-phase")) < 1
    press("section-return")
    # A restored clock can already report the original phase while
    # the last low-resolution motion frame is still on the canvas.
    page.wait_for_selector(
        f"#hm-root:not([data-quick]) #hm-section[data-cycle=ready] #hm-cycle[data-phase='{at_rest}']"
    )
    assert player() == [*before[:5], "follow"]
    # Pick the open patch of ventricular wall away from the fine
    # anterior coronary branches. A miss also exercises the clear path.
    page.mouse.click(727, 404)
    page.wait_for_selector('#hm-section[data-part="FJ2428"]')
    assert page.locator("#hm-structure").input_value() == "960"
    press("section-solo")
    assert page.get_attribute("[data-hm=section-solo]", "aria-pressed") == "true"
    page.mouse.click(132, 518)
    page.wait_for_selector('#hm-section[data-part=""]')
    assert page.locator("[data-hm=section-solo]").is_disabled()
    page.mouse.click(666, 389)
    page.wait_for_selector('#hm-section[data-part="lung-right-upper"]')
    # The selector must work even for a small or covered structure.
    press("section-3")
    page.select_option("#hm-structure", "805")
    page.wait_for_selector('#hm-section[data-part="FJ2564"]')
    press("section-solo")
    page.press("#hm-peel", "Home")
    page.press("#hm-peel", "ArrowRight")
    assert page.inner_text("#hm-peel-value") == "1%"
    # Both the list and a tap resolve the original atlas ID at the
    # displayed pose. Angle values come from this pose, not the day.
    press("section-5")
    page.wait_for_selector('#hm-section[data-mode="5"][data-extended=true]')
    assert page.locator("#hm-section-nums [data-joint] b").all_inner_texts() == [
        "36.4",
        "36.4",
        "8.0",
        "8.0",
    ]
    page.mouse.click(756, 421)
    page.wait_for_selector('#hm-section[data-part="FJ3259"]')
    assert page.input_value("#hm-structure") == "1022"
    press("section-ribs")
    page.wait_for_selector('#hm-section[data-extended=false][data-part=""]')
    assert page.locator('#hm-structure option[value="1022"]').count() == 0
    press("section-6")
    press("section-side")
    page.wait_for_selector(
        '#hm-section[data-mode="6"][data-side="1"][data-muscle=true]'
    )
    assert page.locator("#hm-structure option").count() == 39
    page.select_option("#hm-structure", "1942")
    page.wait_for_selector('#hm-section[data-part="FJ1478M"]')
    press("section-solo")
    assert page.get_attribute("[data-hm=section-solo]", "aria-pressed") == "true"
    press("section-reset")
    press("section-7")
    page.wait_for_selector(
        '#hm-section[data-mode="7"][data-side="0"][data-muscle=true]'
    )
    page.mouse.click(795, 256)
    page.wait_for_selector('#hm-section[data-part="FJ1433M"]')
    assert page.input_value("#hm-structure") == "1711"
    # Scrubbing a real route freezes the live player. The two curves
    # and the height of the swing foot agree with the rendered pose.
    press("section-reset")
    page.wait_for_selector("#hm-section[data-trace=stride][data-cycle=ready]")
    assert page.input_value("#hm-stride-place") == "window"
    assert page.locator("#hm-stride-place option").count() == 12
    assert "4.71 m" in page.inner_text("#hm-stride-span")
    frozen = player()
    page.locator("#hm-cycle-track").evaluate("""e=>{
        e.value=365;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    page.wait_for_selector(
        "#hm-cycle[data-phase='0.36500'][data-support=right]"
    )
    assert page.locator("#hm-section-nums b").all_text_contents() == ["67.2", "11.7"]
    assert "5.8 cm" in page.inner_text("#hm-cycle-read")
    assert "1.74 m" in page.inner_text("#hm-cycle-time")
    assert player() == frozen
    page.select_option("#hm-stride-place", "bed")
    page.wait_for_selector("#hm-section[data-cycle=ready]")
    assert "5.00 m" in page.inner_text("#hm-stride-span")
    page.press("#hm-cycle-track", "End")
    page.wait_for_selector("#hm-cycle[data-phase='1.00000'][data-support=both]")
    assert player() == frozen
    # Observe the first task that publishes 'ready', even if a later
    # animation frame has already drawn by the time Playwright polls.
    page.locator("#hm-section").evaluate("""s=>{
        const observer=new MutationObserver(()=>{
            if(s.dataset.cycle!=='ready')return;
            s.dataset.restored=[...s.querySelectorAll('#hm-section-nums b')]
              .map(n=>n.textContent).join(',');
            observer.disconnect();
        });
        observer.observe(s,{attributes:true,attributeFilter:['data-cycle']});
    }""")
    press("section-return")
    page.wait_for_selector("#hm-section[data-cycle=ready]")
    assert page.get_attribute("#hm-section", "data-restored") == "8.0,8.0"
    assert page.locator("#hm-section-nums b").all_text_contents() == ["8.0", "8.0"]
    assert player() == [*before[:5], "follow"]
    page.keyboard.press("x")
    page.wait_for_selector("#hm-root[data-section=false][data-mode=first]")
    assert player() == before

    page.fill("#hm-input", "초코파이 한 상자 먹기")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    paused = player()
    page.set_viewport_size({"width": 320, "height": 568})
    press("portrait")
    page.wait_for_selector("#hm-root[data-portrait=true][data-paused=true]")
    assert player()[:5] == paused[:5]
    assert page.locator("#hm-portrait").is_visible()
    page.set_viewport_size({"width": 1440, "height": 900})
    press("inside")
    page.wait_for_selector("#hm-root[data-portrait=false]")
    page.click("#hm-section-from")
    page.wait_for_selector("#hm-root[data-section=true]")
    assert page.locator("#hm-organs").is_hidden()
    press("section-3")
    page.locator("#hm-seek").evaluate("""e=>{
    e.value=600;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    page.wait_for_selector('#hm-section[data-mode="3"][data-at="10"]')
    values = page.locator("#hm-section-nums b").all_inner_texts()
    assert sum(float(n) for n in values) == pytest.approx(150, abs=0.2)
    for w, h in [(844, 390), (390, 844), (320, 568)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-section").evaluate("""e=>{
          const a=e.getBoundingClientRect(),b=document.querySelector('#hm-motion').getBoundingClientRect();
          return a.left>=0&&a.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1&&
             (a.left>=b.right||a.bottom<=b.top||a.right<=b.left);
        }""")
    press("section-1")
    press("section-cycle")
    page.wait_for_selector("#hm-section[data-cycle=held] #hm-cycle[data-playing=true]")
    page.press("#hm-cycle-track", "End")
    page.wait_for_selector("#hm-cycle[data-phase='1.00000'][data-playing=false]")
    assert page.locator("#hm-motion").is_visible()
    assert player()[3:5] == ["10", "0"]
    press("section-3")
    page.wait_for_selector('#hm-section[data-mode="3"][data-at="10"]')
    assert cycle.is_hidden()
    press("section-detail")
    page.wait_for_selector('#hm-organs[data-mode="1"][data-at="10"]')
    assert page.locator("#hm-organ-values b").all_inner_texts() == values
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-organs", state="hidden")
    assert player()[:3] == paused[:3]
    assert player()[3:5] == ["10", "0"]
    press("stop")
    page.wait_for_selector(
        '#hm-root[data-stage=idle][data-minute="0"][data-actions="0"]'
    )

    # At a fixed effort and minute, a full crank turn starts and ends
    # on the same pose and the opposite knee follows half a turn later.
    page.set_viewport_size({"width": 920, "height": 780})
    page.fill("#hm-input", "실내 자전거 180W 80rpm으로 10분 타기")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    press("section")
    press("section-7")
    page.locator("#hm-seek").evaluate("""e=>{
    e.value=295;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    page.wait_for_selector('#hm-section[data-trace=pedal][data-at="4"]')
    assert page.locator("#hm-cycle-read b").all_text_contents() == ["135 J", "21.5 N·m"]
    assert "0.75 s" in page.inner_text("#hm-cycle-power")
    original = cycle.get_attribute("data-phase")
    riding = player()

    def knees():
        return page.locator("#hm-section-nums [data-joint] b").all_text_contents()

    angles = knees()
    page.press("#hm-cycle-track", "Home")
    page.wait_for_selector('#hm-cycle[data-phase="0.00000"]')
    upper = knees()
    assert float(upper[0]) > float(upper[1])
    page.locator("#hm-cycle-track").evaluate("""e=>{
    e.value=180;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    page.wait_for_selector('#hm-cycle[data-phase="0.50000"]')
    assert knees() == upper[::-1]
    page.press("#hm-cycle-track", "End")
    page.wait_for_selector('#hm-cycle[data-phase="1.00000"]')
    assert knees() == upper
    press("section-return")
    page.wait_for_selector(f"#hm-cycle[data-phase='{original}']")
    assert knees() == angles
    assert player() == riding and page.input_value("#hm-seek") == "295"
    press("section-1")
    page.wait_for_selector("#hm-section[data-trace=breath]")
    assert page.get_attribute("#hm-cycle-track", "max") == "1000"
    assert page.is_hidden("#hm-cycle-power")
    assert page.locator("#hm-surface").evaluate(
        "e=>e.getContext('webgl2').getError()===0"
    )
    assert not requests
    assert not any(s.is_set() for s in started.values())
    assert not errors
    page.close()


def test_webgl_home_sofa_separates_motion_review_from_the_day(staged_page):
    fallback, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = fallback.context.browser.new_page(
        reduced_motion="reduce", viewport={"width": 320, "height": 568}
    )
    if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
        page.close()
        pytest.skip("WebGL 2 is unavailable")
    page.set_default_timeout(48000)
    errors = []
    page.on("pageerror", errors.append)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-lit=true]")
    requests = []
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def pose(key, value):
        page.locator("#hm-" + key).evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}",
            value,
        )

    def save():
        with page.expect_download() as result:
            press("checkpoint")
        return result.value.path().read_bytes()

    def verify(label):
        page.wait_for_selector(
            "#hm-root[data-chair=true][data-paused=true][data-closeup=true]"
        )
        assert page.locator("#hm-motion").is_hidden()
        assert page.locator("#hm-chair-tools").is_visible()
        assert page.locator("#hm-chair-phase").get_attribute("aria-valuetext")
        assert page.locator(
            "#hm-chair"
        ).evaluate("""e=>Array.from(e.querySelectorAll('.hm-glass')).every(b=>{
            const r=b.getBoundingClientRect();return b.scrollWidth<=b.clientWidth+1&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight})""")
        assert (
            page.locator('[data-hm="chair-' + label + '"]').get_attribute(
                "aria-pressed"
            )
            == "true"
        )

    def clock():
        return page.locator(
            "#hm-root"
        ).evaluate("""e=>[e.dataset.minute,e.dataset.shown,e.dataset.actions,
            e.querySelector('#hm-seek').value,e.querySelector('#hm-vitals').textContent]""")

    press("places")
    page.locator("#hm-sheet [data-hm=go-sofa]").click()
    page.wait_for_selector("#hm-use")
    press("study")
    verify("lower")
    assert clock()[:4] == ["0", "0", "0", "0"]
    pose("chair-phase", 300)
    assert page.inner_text("#hm-chair-predicted") == "80.8 cm"
    page.press("#hm-chair-phase", "End")
    assert page.inner_text("#hm-chair-height") == "62.9 cm"
    page.press("#hm-chair-phase", "Space")
    page.wait_for_function(
        "document.querySelector('#hm-chair-phase').valueAsNumber<1000"
    )
    page.wait_for_selector("[data-hm=chair-play][aria-pressed=false]")
    assert page.input_value("#hm-chair-phase") == "1000"
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-motion")
    assert clock()[:4] == ["0", "0", "0", "0"]
    pose("seek", 450)
    pause = clock()
    assert pause[:4] == ["0", "7", "0", "450"]
    page.set_viewport_size({"width": 568, "height": 320})
    press("chair-open")
    verify("rise")
    pose("chair-phase", 500)
    assert page.inner_text("#hm-chair-height") == "80.7 cm"
    assert page.inner_text("#hm-chair-predicted") == "95.5 cm"
    assert page.inner_text("#hm-chair-actual") == "95.1 cm"
    assert clock() == pause
    press("chair-close")
    assert clock() == pause
    pose("seek", 900)
    press("freeze")
    page.wait_for_selector(
        '#hm-root[data-stage=idle][data-minute="15"][data-actions="1"]'
    )
    page.set_viewport_size({"width": 640, "height": 550})
    press("journal")
    raw = save()
    press("replay-0")
    page.wait_for_selector("#hm-root[data-stage=review]")
    pose("seek", 450)
    before = clock()
    press("chair-open")
    verify("rise")
    press("chair-lower")
    pose("chair-phase", 170)
    assert clock() == before
    page.press("#hm-chair-phase", "z")
    page.wait_for_selector("#hm-root[data-closeup=false][data-stage=review]")
    press("stop")
    press("journal")
    assert save() == raw
    press("back")
    assert page.locator("#hm-surface").evaluate(
        "e=>e.getContext('webgl2').getError()===0"
    )
    assert not requests and not errors
    page.close()


def test_webgl_apartment_orbit_uses_the_same_player_and_stops_moving_offline(
    staged_page,
):
    fallback, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    # The fixture's first page simulates losing GPU support. Open the
    # identical static artifact in a second page with normal WebGL.
    page = fallback.context.browser.new_page(reduced_motion="reduce")
    if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
        pytest.skip("WebGL 2 is unavailable")
    page.set_default_timeout(48000)
    errors = []
    page.on("pageerror", errors.append)
    page.set_viewport_size({"width": 320, "height": 625})
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-lit=true][data-shadows=true][data-gloss="6"]')
    page.context.set_offline(True)

    def view(mode):
        page.wait_for_selector(f'#hm-root[data-mode="{mode}"]')

    def position():
        return page.locator("#hm-root").evaluate(
            "e=>[Number(e.dataset.x),Number(e.dataset.z),Number(e.dataset.minute)]"
        )

    view("follow")
    start = position()
    page.keyboard.press("c")
    view("first")
    assert position() == start
    page.wait_for_selector("#hm-glance:visible")
    # At 320 px, keep the glance out of the shirt and wrist shortcuts.
    assert page.locator("#hm-glance").evaluate("""e=>{
        const r=e.getBoundingClientRect()
        return [4,r.width/2,r.width-4].every(x=>
            e.contains(document.elementFromPoint(r.left+x,r.top+r.height/2)))
    }""")
    page.click("#hm-glance")
    page.wait_for_selector("#hm-root[data-feet=true]")
    assert position() == start
    assert page.locator("#hm-guide").is_hidden()
    page.keyboard.press("l")
    page.wait_for_selector("#hm-root[data-feet=false]")
    assert position() == start
    # An uncommitted preview is visible through the glass, but affects
    # neither the active setting nor the body's clock.
    page.locator('#hm-root [data-hm="time"]:visible').first.click()
    page.locator('#hm-sky [value="rain"]').check()
    page.wait_for_selector("#hm-root[data-outside=rain][data-sky=clear]")
    assert page.locator("#hm-sky").evaluate("e=>e.scrollWidth<=e.clientWidth")
    page.locator('#hm-sheet [data-hm="back"]').first.click()
    page.wait_for_selector("#hm-root[data-outside=clear]")
    before = page.inner_text("#hm-vitals")
    page.fill("#hm-input", "창밖에 눈 내려 줘")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-root[data-outside=snow][data-sky=snow]")
    assert position() == start and before == page.inner_text("#hm-vitals")
    assert int(page.get_attribute("#hm-root", "data-windows")) >= 1
    assert page.locator("#hm-surface").evaluate(
        "e=>e.getContext('webgl2').getError()===0"
    )
    page.keyboard.press("v")
    page.wait_for_selector('#hm-root[data-mode=plan][data-windows="0"]')
    page.keyboard.press("v")
    view("first")
    page.locator('#hm-root [data-hm="undo"]').click()
    page.wait_for_selector("#hm-root[data-outside=clear][data-sky=clear]")
    assert position() == start
    page.keyboard.press("c")
    view("follow")
    assert float(page.get_attribute("#hm-root", "data-arm")) > 1
    page.keyboard.press("v")
    view("plan")
    page.keyboard.press("v")
    view("follow")
    page.mouse.move(224, 217)
    page.mouse.down()
    page.mouse.move(142, 215, steps=4)
    page.mouse.up()
    assert position() == start
    page.locator(".hm-tools [data-hm=camera]").click()
    view("first")
    page.locator(".hm-tools [data-hm=camera]").click()
    view("follow")
    assert page.locator(".hm-top").evaluate("e=>e.clientWidth>=e.scrollWidth")
    page.keyboard.down("w")
    page.wait_for_function(
        "z=>Number(document.querySelector('#hm-root').dataset.z)<z-.035", arg=start[1]
    )
    page.keyboard.up("w")
    assert position()[2] == start[2] == 0
    page.locator("#hm-dock [data-hm=places]").click()
    # Pause at the exact instant of dispatch, even on slow software WebGL.
    page.evaluate("""() => {
        document.querySelector('#hm-sheet [data-hm=go-table]').click();
        document.querySelector('#hm-inspect').click();
    }""")
    page.wait_for_selector("#hm-root[data-stage=walking][data-closeup=true] #hm-stride")
    paused = position(), page.inner_text("#hm-vitals")
    for phase, label in [(26, "오른발"), (61, "양발"), (78, "왼발")]:
        page.locator("#hm-stride").evaluate(
            '(e,p)=>{e.value=p;e.dispatchEvent(new Event("input",{bubbles:true}))}',
            phase,
        )
        page.wait_for_function(
            "v=>document.querySelector('#hm-support').textContent===v",
            arg=f"{label} · {phase}%",
        )
        assert (position(), page.inner_text("#hm-vitals")) == paused
    page.locator("#hm-shoes").click()
    page.wait_for_selector("#hm-shoes[aria-pressed=true]")
    # The small-screen overlay hides the readout. innerText loses the
    # flex layout's line breaks while hidden, so compare the DOM text.
    vitals = page.text_content("#hm-vitals")
    page.keyboard.press("x")
    page.locator("#hm-section [data-hm=section-7]").click()
    page.wait_for_selector("#hm-section[data-trace=stride]")
    assert page.is_disabled("#hm-stride-place")
    assert page.input_value("#hm-stride-place") == "table"
    # The mobile button starts the walk study without resuming the route.
    page.click("#hm-section [data-hm=section-cycle]")
    page.wait_for_selector("#hm-section[data-cycle=held] #hm-cycle-track")
    page.press("#hm-cycle-track", "End")
    page.wait_for_selector("#hm-cycle[data-phase='1.00000']")
    assert position() == paused[0]
    assert page.text_content("#hm-vitals") == vitals
    assert page.is_hidden("#hm-stride")
    page.press("#hm-cycle-track", "x")
    page.wait_for_selector("#hm-stride")
    assert page.is_visible("#hm-shoes[aria-pressed=true]")
    assert (position(), page.inner_text("#hm-vitals")) == paused
    for w, h in [(568, 320), (320, 625)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-motion").evaluate(
            """e=>e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().bottom<=innerHeight"""
        )
    page.press("#hm-stride", "z")
    page.wait_for_selector("#hm-root[data-paused=true][data-closeup=false]")
    assert (position(), page.inner_text("#hm-vitals")) == paused
    page.locator("#hm-freeze").click()
    page.select_option("#hm-food", "pie")
    page.fill("#hm-minutes", "20")
    page.check("#hm-manual")
    page.locator("#hm-use button[type=submit]").click()
    page.wait_for_selector("#hm-root[data-paused=true]")
    page.locator("#hm-seek").evaluate(
        "e=>{e.value=600;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_selector('#hm-root[data-shown="10"]')
    at_table = position(), page.inner_text("#hm-vitals"), page.inner_text("#hm-taken")
    page.locator("#hm-inspect").click()
    page.wait_for_selector("#hm-root[data-closeup=true]")
    page.keyboard.press("ArrowRight")
    page.wait_for_selector('#hm-root[data-orbit="0.140"]')
    page.mouse.move(171, 250)
    page.mouse.down()
    page.mouse.move(99, 261, steps=3)
    page.mouse.up()
    page.wait_for_function("Number(document.querySelector('#hm-root').dataset.orbit)>.3")
    page.mouse.wheel(0, -132)
    page.wait_for_function("Number(document.querySelector('#hm-root').dataset.scale)>1.1")
    assert page.locator(".hm-top").evaluate("e=>e.clientWidth>=e.scrollWidth")
    page.keyboard.press("z")
    page.wait_for_selector("#hm-root[data-closeup=false]")
    view("follow")
    assert at_table == (
        position(),
        page.inner_text("#hm-vitals"),
        page.inner_text("#hm-taken"),
    )
    page.locator("#hm-cancel").click()
    page.wait_for_selector("#hm-root[data-stage=idle]")
    assert page.locator("#hm-inspect").is_hidden()
    assert page.locator("#hm-surface").evaluate(
        "e=>e.getContext('webgl2').getError()===0"
    )
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root", state="detached")
    assert not errors
    page.close()


def test_home_can_resume_a_private_day_after_reload_without_loading_outputs(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 655})
    page.goto(base + "#world/home", wait_until="domcontentloaded")

    def mount():
        page.wait_for_selector("#opening", state="hidden")
        page.wait_for_selector('#hm-root[data-mode=flat][data-minute="0"]')
        page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def save(key):
        with page.expect_download() as file:
            press(key)
        return file.value.path().read_bytes()

    def put(raw):
        page.set_input_files(
            "#hm-file",
            {"name": "day.hwm-home.json", "mimeType": "application/json", "buffer": raw},
        )

    def pos():
        return page.locator("#hm-root").evaluate(
            "e=>[e.dataset.x,e.dataset.z,e.dataset.minute,e.dataset.lights]"
        )

    def done():
        page.wait_for_selector('#hm-root[data-busy=false][data-actions="3"]')

    mount()
    press("time")
    page.fill("#hm-temp", "30")
    page.select_option("#hm-lights", "on")
    page.locator("#hm-settings button[type=submit]").click()
    page.fill("#hm-input", "물 한 잔 마시고 침대에서 25분 쉬고 배뇨")
    page.press("#hm-input", "Enter")
    press("run")
    done()
    press("journal")
    before = pos()
    body = save("save")
    file = save("checkpoint")
    assert len(json.loads(file)["visits"]) == 3 and "물 한 잔".encode() not in file
    assert page.url == base + "#world/home"
    page.context.set_offline(False)
    page.reload(wait_until="domcontentloaded")
    mount()
    reqs = []
    page.on(
        "request",
        lambda req: reqs.append(req.url) if req.url.startswith("http") else None,
    )
    assert pos() != before
    press("time")
    empty = save("checkpoint")
    put(b'{"private":"untrusted"}')
    page.wait_for_selector("#hm-error:visible")
    assert "untrusted" not in page.inner_text("#hm-sheet")
    assert save("checkpoint") == empty
    put(file)
    page.wait_for_selector("[data-hm=resume]")
    assert page.locator("#hm-sheet").evaluate("e=>e.clientWidth>=e.scrollWidth")
    assert pos()[2] == "0"
    page.locator(".hm-heading [data-hm=back]").click()
    press("time")
    assert save("checkpoint") == empty
    put(file)
    press("resume")
    done()
    press("journal")
    assert pos() == before
    assert save("save") == body and save("checkpoint") == file
    press("back")
    press("undo")
    press("time")
    assert save("checkpoint") == empty
    assert not reqs


def test_home_preview_scrubbing_and_replaying_a_visit_never_duplicates_a_meal(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="no-preference")
    page.set_viewport_size({"width": 320, "height": 635})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    reqs = []
    page.on(
        "request",
        lambda req: reqs.append(req.url) if req.url.startswith("http") else None,
    )
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def state(stage, minute, shown):
        page.wait_for_selector(
            f'#hm-root[data-stage={stage}][data-minute="{minute}"][data-shown="{shown}"]'
            + ("" if stage == "idle" else "[data-paused=true]")
        )

    def save(key):
        with page.expect_download() as file:
            press(key)
        return file.value.path().read_bytes()

    def seek(seconds):
        page.locator("#hm-seek").evaluate(
            "(e,s)=>{e.value=s;e.dispatchEvent(new Event('input',{bubbles:true}))}",
            seconds,
        )

    def meal():
        press("places")
        page.locator("#hm-sheet [data-hm=go-table]").click()
        page.select_option("#hm-food", "bibimbap")
        page.fill("#hm-minutes", "20")
        page.locator("#hm-use button[type=submit]").click()
        page.wait_for_selector("#hm-root[data-stage=action]")
        page.keyboard.press("Space")
        page.wait_for_selector("[data-paused=true]#hm-root")
        assert "비빔밥" in page.inner_text("#hm-going")

    meal()
    seek(420)
    state("action", 0, 7)
    seven = page.inner_text("#hm-vitals")
    page.press("#hm-seek", "End")
    state("action", 0, 20)
    assert seven != page.inner_text("#hm-vitals")
    press("stop")
    state("idle", 0, 0)
    meal()
    seek(1100)
    press("freeze")
    state("idle", 20, 20)
    press("places")
    page.locator("#hm-sheet [data-hm=go-sofa]").click()
    page.locator("#hm-use button[type=submit]").click()
    state("idle", 35, 35)
    press("journal")
    checkpoint = save("checkpoint")
    history = save("save")
    press("replay-0")
    seek(420)
    state("review", 35, 7)
    assert seven == page.inner_text("#hm-vitals")
    assert page.locator("#hm-motion").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.press("#hm-seek", "Home")
    state("review", 35, 0)
    page.press("#hm-seek", "End")
    state("review", 35, 20)
    page.press("#hm-seek", "Space")
    page.wait_for_selector("[data-paused=false][data-stage=review]")
    state("review", 35, 20)
    page.keyboard.press("Escape")
    state("idle", 35, 35)
    press("journal")
    assert history == save("save") and checkpoint == save("checkpoint")
    press("back")
    press("undo")
    state("idle", 20, 20)
    press("undo")
    state("idle", 0, 0)
    page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    state("action", 0, 0)
    assert page.locator("#hm-earlier").is_disabled()
    assert page.is_disabled("#hm-bite-prev")
    assert page.is_hidden('#hm-bite [data-hm="chew-open"]')
    assert page.is_visible("#hm-bite > span")
    assert "12개 남음" in page.inner_text("#hm-going")
    assert page.get_attribute("#hm-serving", "data-left") == "468.0000"
    press("bite-next")
    assert page.get_attribute("#hm-serving", "data-grams") == "13.0000"
    assert page.get_attribute("#hm-serving", "data-left") == "455.0000"
    assert page.is_hidden("#hm-until")
    press("bite-next")
    assert page.get_attribute("#hm-serving", "data-grams") == "26.0000"
    assert "1분" in page.inner_text("#hm-taken")
    assert "23.4 g" in page.inner_text("#hm-taken")
    assert page.locator("#hm-motion").evaluate("e=>e.scrollWidth<=e.clientWidth")
    press("bite-prev")
    assert page.get_attribute("#hm-serving", "data-grams") == "13.0000"
    seek(540)
    press("earlier")
    state("action", 0, 8)
    press("later")
    press("later")
    state("action", 0, 10)
    assert "234 g" in page.inner_text("#hm-taken")
    assert page.inner_text("#hm-remaining")
    assert "6개 남음" in page.inner_text("#hm-going")
    assert page.inner_text("#hm-macros") == "탄수화물 150 g · 당류 84 g"
    assert page.inner_text("#hm-elapsed") == "10:00 / 20:00"
    mid = page.inner_text("#hm-vitals")
    press("until")
    state("idle", 10, 10)
    assert mid == page.inner_text("#hm-vitals")
    press("journal")
    kept = json.loads(save("checkpoint"))
    assert len(kept["visits"]) == 1
    cut = kept["visits"][0][-1]
    assert cut["sugars"] == 84 and cut["offer"]["sugars"] == 168
    assert cut["duration"] == 10
    press("replay-0")
    seek(300)
    state("review", 10, 5)
    assert page.locator("#hm-until").is_hidden()
    assert page.get_attribute("#hm-serving", "data-left") == "351.0000"
    seek(600)
    assert page.is_disabled("#hm-bite-next")
    assert "6개 남음" in page.inner_text("#hm-going")
    assert page.get_attribute("#hm-serving", "data-grams") == "234.0000"
    press("stop")
    assert not reqs


def test_home_leftover_meal_resumes_in_place_and_survives_an_offline_checkpoint(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def save(key):
        with page.expect_download() as file:
            press(key)
        return file.value.path().read_bytes()

    def idle(minute, plates):
        page.wait_for_selector(
            f'#hm-root[data-minute="{minute}"][data-plates="{plates}"][data-busy=false]'
        )

    def say(line, pause):
        page.fill("#hm-input", line)
        page.press("#hm-input", "Enter")
        page.locator("#hm-manual").set_checked(pause)
        press("run")

    def seek(seconds, used, left):
        page.wait_for_selector("#hm-root[data-paused=true]")
        page.locator("#hm-seek").evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}",
            seconds,
        )
        assert page.get_attribute("#hm-serving", "data-grams") == f"{used:.4f}"
        assert page.get_attribute("#hm-serving", "data-left") == f"{left:.4f}"

    say("초코파이 한 상자 먹기", True)
    seek(600, 234, 234)
    press("until")
    idle(10, 1)
    say("30분 쉬기", False)
    idle(40, 1)
    press("journal")
    card = page.locator("#hm-leftovers [data-hm=resume-0]")
    assert "6개 · 234 g" in card.inner_text()
    assert "탄수화물 150 g · 당류 84 g" in card.inner_text()
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("resume-0")
    assert page.is_checked("#hm-manual")
    press("run")
    seek(0, 234, 234)
    press("bite-next")
    assert page.get_attribute("#hm-serving", "data-left") == "221.0000"
    press("stop")
    idle(40, 1)
    # Return via the table itself. Starting a fresh meal is still available.
    press("places")
    page.locator("#hm-sheet [data-hm=go-table]").click()
    page.wait_for_selector("#hm-recipe")
    assert card.is_visible() and page.locator("#hm-recipe").is_visible()
    press("resume-0")
    press("run")
    seek(180, 304.2, 163.8)
    assert "70.2 g" in page.inner_text("#hm-taken")
    press("until")
    idle(43, 1)
    press("journal")
    data = save("checkpoint")
    assert json.loads(data)["format"] == "hwm.home/6"
    rows = list(csv.DictReader(io.StringIO(save("save").decode("utf-8-sig"))))
    assert rows[40]["continued_from_minute"] == "0"
    assert rows[0]["continued_from_minute"] == ""
    press("replay-2")
    seek(0, 234, 234)
    seek(180, 304.2, 163.8)
    press("stop")
    idle(43, 1)
    say("남은 초코파이 마저 먹고 한 시간 뒤 소변", False)
    idle(111, 0)
    press("journal")
    assert page.is_hidden("#hm-leftovers")
    assert "mg/dL" in page.inner_text(".hm-spot")
    evidence = page.locator(".hm-urine-evidence")
    evidence.locator("summary").click()
    assert "5.90 mg/min" in evidence.inner_text() and "8.44" in evidence.inner_text()
    assert evidence.locator("a").get_attribute("href") == "./research/renal.html"
    assert evidence.locator("a").get_attribute("rel") == "noopener noreferrer"
    visits = json.loads(save("checkpoint"))["visits"]
    assert sum(row[4]["amount"] for row in visits if row[0] == "table") == 300
    page.set_input_files(
        "#hm-file",
        {"name": "day.hwm-home.json", "mimeType": "application/json", "buffer": data},
    )
    press("resume")
    idle(43, 1)
    press("journal")
    assert "4.2개 · 163.8 g" in card.inner_text()
    assert save("checkpoint") == data
    assert not errors


def test_home_stop_on_a_signal_recalculates_the_plate_and_binds_the_following_visit(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def gate(s):
        page.fill("#hm-input", s)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-trigger[data-during=true][data-ready=true]")

    def idle(minute, plates):
        page.wait_for_selector(
            f'#hm-root[data-busy=false][data-minute="{minute}"][data-plates="{plates}"]'
        )

    def save(key):
        with page.expect_download() as file:
            press(key)
        return json.loads(file.value.path().read_bytes())

    gate(
        "냉장고에서 초코파이 한 상자 꺼내서 식탁에서 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변"
    )
    assert "섭취 234 g · 식탁에 234 g" in page.inner_text("#hm-cut")
    assert "당류 84 g" in page.inner_text("#hm-cut")
    assert page.inner_text("[data-hm-hit=a]") == "08:10"
    assert page.inner_text("[data-hm-hit=b]") == "미도달"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    for level in ["60", "400", ""]:
        page.fill("#hm-limit", level)
        assert page.is_disabled("[data-hm=run]")
        assert page.is_hidden("#hm-cut")
        assert not page.inner_text("#hm-when-steps")
    page.fill("#hm-limit", "95")
    page.fill("#hm-hold", "2")
    assert "12분 뒤 중단" in page.inner_text("#hm-cut")
    assert "식탁에 187.2 g" in page.inner_text("#hm-cut")
    page.fill("#hm-hold", "0")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector('#hm-root[data-stage=walking][data-tray-grams="468"]')
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    assert page.get_attribute("#hm-serving", "data-left") == "468.0000"
    assert page.get_attribute("#hm-seek", "max") == "600"
    page.locator("#hm-seek").evaluate(
        "e=>{e.value=600;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert "95.6" in page.inner_text("#hm-during")
    assert page.get_attribute("#hm-serving", "data-left") == "234.0000"
    press("stop")
    idle(0, 0)
    # Build the same condition from the current station's numeric controls.
    press("places")
    page.locator("#hm-sheet [data-hm=go-table]").click()
    press("box")
    page.fill("#hm-minutes", "20")
    press("watch-action")
    page.wait_for_selector("#hm-trigger[data-ready=true]")
    page.select_option("#hm-observe", "glucose")
    page.select_option("#hm-test", "gt")
    page.fill("#hm-limit", "95")
    page.select_option("#hm-after", "desk")
    assert "10분 뒤 중단" in page.inner_text("#hm-cut")
    press("run")
    page.wait_for_selector("#hm-use[data-kind=rest]")
    assert "책상" in page.inner_text("#hm-heading")
    press("back")
    idle(10, 1)
    press("undo")
    idle(0, 0)
    gate(
        "초코파이 한 상자 먹다가 혈당이 95를 넘으면 그만 먹고 30분 쉬고 남은 거 마저 먹기"
    )
    page.fill("#hm-hold", "2")
    press("run")
    idle(50, 0)
    press("inside")
    page.wait_for_selector("#hm-origin")
    assert page.locator("#hm-origin option").count() == 4
    for i, grams in [(0, 300), (1, 300), (2, 180), (3, 120)]:
        page.select_option("#hm-origin", index=i)
        values = page.locator("#hm-organ-values b").all_inner_texts()
        assert sum(float(x) for x in values) == pytest.approx(grams, abs=0.16)
        assert page.get_attribute("#hm-organs", "data-extrapolated") == "true"
        assert page.locator("#hm-organs").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    assert page.locator("#hm-digest-history svg").is_visible()
    with page.expect_download() as dl:
        press("inside-digest-csv")
    digestion = list(
        csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8-sig")))
    )
    assert [int(r["simulated_minute"]) for r in digestion] == list(range(42, 51))
    assert all(
        r["plate_id"] == "1" and r["visit"] == "2" and r["food_ids"] == "pie"
        for r in digestion
    )
    assert float(digestion[-1]["consumed_available_g"]) == 120
    press("inside-2")
    assert page.is_hidden("#hm-meals")
    assert page.is_hidden("#hm-digest-history")
    press("inside")
    press("journal")
    visits = save("checkpoint")["visits"]
    assert [v[1] for v in visits] == [12, 30, 8]
    assert visits[2][9] == 0
    assert visits[0][4]["amount"] + visits[2][4]["amount"] == 300
    assert not errors


def test_home_window_preview_and_ventilation_follow_accepted_minutes(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def state():
        return page.locator("#hm-root").evaluate(
            "e=>[e.dataset.minute,e.dataset.actions,e.dataset.opening,e.dataset.ach,e.dataset.ppm].map(Number)"
        )

    def arrive():
        press("places")
        press("pin-window")
        page.wait_for_selector("#hm-window-form")
        assert page.locator("#hm-sheet").evaluate("e=>e.clientWidth===e.scrollWidth")

    def plan(request):
        page.fill("#hm-input", request)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-sheet [data-hm=run]")

    def download(k):
        with page.expect_download() as saved:
            press(k)
        return saved.value.path().read_text()

    arrive()
    start = state()
    assert start == [0, 0, 0, 0.5, 460]
    page.click('#hm-window-form [data-open="50"]')
    assert page.inner_text("#hm-ach").startswith("1.75 ")
    page.click(".hm-air-details summary")
    page.focus("#hm-max-ach")
    page.keyboard.press("ArrowRight")
    assert page.inner_text("#hm-ach").startswith("2 ")
    assert state() == start
    press("back")
    assert state() == start
    plan("실내 자전거 100W 30분 타고 창문을 열고 30분 쉬고 창문 닫아")
    assert state() == start
    press("run")
    page.wait_for_selector('#hm-root[data-minute="60"][data-actions="2"][data-busy=false][data-near=window]')
    end = state()
    assert end[:4] == [60, 2, 0, 0.5]
    assert 485 < end[-1] < 495
    press("journal")
    doc = json.loads(download("checkpoint"))
    assert doc["format"] == "hwm.home/5"
    assert doc["opening"] == 0
    assert [v[7] for v in doc["visits"]] == [0, 100]
    rows = list(csv.DictReader(io.StringIO(download("save"))))
    assert [row["window_open_pct"] for row in rows] == ["0"] * 30 + ["100"] * 30 + ["0"]
    assert float(rows[30]["room_co2_ppm"]) > 630
    assert float(rows[60]["room_co2_ppm"]) == pytest.approx(end[-1], abs=0.001)
    assert float(rows[30]["co2_source_l_min"]) > 5 * float(rows[0]["co2_source_l_min"])
    assert float(rows[30]["air_changes_per_hour"]) == 3
    press("back")
    press("time")
    page.click("#hm-window-panel > summary")
    page.click('#hm-settings [data-open="50"]')
    page.click("#hm-settings button[type=submit]")
    assert state() == [60, 2, 50, 1.75, end[-1]]
    press("undo")
    assert state() == end
    arrive()
    page.click('#hm-window-form [data-open="100"]')
    projected = int(page.inner_text("#hm-air-later").split()[0])
    assert projected < int(page.inner_text("#hm-air-other").split()[0])
    page.click('#hm-window-form button[value="wait"]')
    page.wait_for_selector('#hm-root[data-minute="90"][data-actions="3"][data-busy=false]')
    assert state()[:4] == [90, 3, 100, 3]
    assert state()[-1] == pytest.approx(projected, abs=0.501)


def test_seoul_game_hides_targets_and_only_commits_the_selected_controls(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, network = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: network.append(r.url) if r.url.startswith("http") else None)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def submit(prompt):
        page.fill("#hm-input", prompt)
        page.press("#hm-input", "Enter")

    def save(key):
        with page.expect_download() as pending:
            press(key)
        return pending.value.path().read_bytes()

    press("time")
    original = save("checkpoint")
    press("back")
    submit("Seoul PM2.5 challenge 2021-12-07 09:00")
    page.wait_for_selector("#hm-range")
    link = page.locator("#hm-range .w-research-link")
    assert link.get_attribute("href") == "./research/outdoor.html"
    assert "31.44" in page.inner_text("#hm-range-graph")
    assert "36.52" not in page.inner_html("#hm-range")
    assert not page.locator('[data-hm="range-csv"]').count()
    page.fill("#hm-range-center-out", "34.02")
    page.press("#hm-range-center-out", "Enter")
    assert page.input_value("#hm-range-center") == "34.02"
    page.fill("#hm-range-radius-out", "-1")
    press("range-check")
    assert page.locator("#hm-guess").is_visible()
    page.fill("#hm-range-radius", "3.01")
    assert page.input_value("#hm-range-radius-out") == "3.01"
    assert page.inner_text("#hm-range-band") == "31.01 – 37.03"
    assert "36.52" not in page.inner_html("#hm-range")
    press("range-check")
    page.wait_for_selector("#hm-range-score")
    score = page.inner_text("#hm-range-score")
    for value in ("36.52", "6.02", "22.44"):
        assert value in score
    assert not page.locator("#hm-guess").count()
    page.fill("#hm-range-window", "90")
    page.fill("#hm-cadr", "412")
    assert page.inner_text("#hm-range-score") == score
    assert "7.280" in page.inner_text("#hm-range-effect")
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    for _ in range(4):
        press("range-next")
        page.wait_for_selector("#hm-guess")
        press("range-check")
    page.wait_for_selector(".hm-range-final")
    rows = list(csv.DictReader(io.StringIO(save("range-csv").decode())))
    assert len(rows) == len({r["seoul_label"][:10] for r in rows}) == 5
    assert rows[0]["seoul_label"] == "2021-12-07T09:00"
    assert float(rows[0]["spread_score"]) == pytest.approx(22.43781896)
    assert float(rows[0]["user_score"]) == pytest.approx(6.02)
    assert rows[0]["window_pct"] == "90" and rows[0]["cadr_m3_h"] == "412"
    assert float(rows[0]["inspired_ug"]) < float(rows[0]["reference_inspired_ug"])
    press("back")
    press("time")
    assert save("checkpoint") == original
    press("back")
    submit("청정기")
    page.wait_for_selector("#hm-cleaner")
    press("range-play")
    page.wait_for_selector("#hm-range")
    page.fill("#hm-range-window", "77")
    page.fill("#hm-cadr", "512")
    page.click('#hm-range button[type="submit"]')
    page.wait_for_selector('#hm-root[data-minute="0"][data-opening="77"][data-cadr="512"]')
    press("undo")
    press("time")
    assert save("checkpoint") == original
    press("back")
    assert not errors and not network


def test_home_particle_contrast_checkpoint_and_breathing_mass_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 600})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, network = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: network.append(r.url) if r.url.startswith("http") else None)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def submit(prompt):
        page.fill("#hm-input", prompt)
        page.press("#hm-input", "Enter")

    def download(key):
        with page.expect_download() as pending:
            press(key)
        return pending.value.path().read_bytes()

    def reading(key):
        return float(page.inner_text("#hm-" + key).split()[0])

    press("time")
    baseline = download("checkpoint")
    press("back")
    submit("초미세먼지")
    page.wait_for_selector("#hm-pm[open]")
    page.fill("#hm-ambient", "60")
    page.click('#hm-settings button[data-open="100"]')
    assert reading("air-later") < reading("air-other")
    wide = reading("pm-later")
    assert wide > reading("pm-other")
    page.click('#hm-pm button[data-cadr="300"]')
    assert reading("pm-later") < wide and reading("pm-filtered") > 0
    page.select_option("#hm-pm-trace", "2021-12-07")
    assert page.locator("#hm-pm-constant").is_hidden()
    assert "25" in page.inner_text("#hm-pm-record")
    page.click("#hm-pre > summary")
    page.select_option("#hm-pre-mode", "closed")
    assert reading("pm-now") == pytest.approx(17.9)
    assert reading("pre-label") == pytest.approx(17.93)
    later = reading("pm-later")
    page.select_option("#hm-pre-mode", "manual")
    page.fill("#hm-pre-mass", "")
    assert not page.inner_text("#hm-pm-projection")
    page.select_option("#hm-pre-mode", "open")
    assert reading("pm-now") == pytest.approx(28.5)
    assert reading("pre-label") == pytest.approx(28.54)
    assert reading("pm-later") > later
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert download("checkpoint") == baseline
    page.click("#hm-settings button[type=submit]")
    page.wait_for_selector('#hm-root[data-cadr="300"][data-opening="100"]')
    press("undo")
    page.wait_for_selector('#hm-root[data-cadr="0"][data-opening="0"]')
    press("time")
    assert download("checkpoint") == baseline
    press("back")

    submit("Air purifier")
    page.wait_for_selector("#hm-cleaner")
    assert reading("filter-room") > reading("filter-other")
    page.fill("#hm-cadr", "513")
    page.fill("#hm-filter-minute", "0")
    assert reading("filter-room") == reading("filter-other")
    assert reading("filter-caught") == 0
    page.fill("#hm-filter-minute", "12")
    assert reading("filter-room") < reading("filter-other")
    assert reading("filter-caught") > 0
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    press("back")
    press("time")
    assert download("checkpoint") == baseline
    press("back")
    press("places")
    press("device")
    page.click('#hm-cleaner button[data-cadr="600"]')
    expected = reading("filter-room"), reading("filter-in")
    page.click('#hm-cleaner button[value="wait"]')
    page.wait_for_selector('#hm-root[data-cadr="600"][data-minute="30"][data-busy=false]')
    assert float(page.get_attribute("#hm-root", "data-pm")) == pytest.approx(
        expected[0], abs=0.0051
    )
    assert float(page.get_attribute("#hm-root", "data-inspired")) == pytest.approx(
        expected[1], abs=0.00051
    )
    press("undo")
    page.wait_for_selector('#hm-root[data-cadr="600"][data-minute="0"]')
    press("undo")
    page.wait_for_selector('#hm-root[data-cadr="0"][data-minute="0"]')
    press("time")
    assert download("checkpoint") == baseline
    press("back")

    submit("서울 초미세먼지 2021-12-07, 공기청정기 300, 창문 열고 실내 자전거 100W 30분 타기")
    page.wait_for_selector("#hm-sheet [data-hm=run]")
    assert "2021-12-07" in page.inner_text("#hm-room-preview")
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    press("run")
    done = '#hm-root[data-minute="30"][data-busy=false][data-opening="100"]'
    page.wait_for_selector(done)
    press("journal")
    rows = list(csv.DictReader(io.StringIO(download("save").decode("utf-8-sig"))))
    assert len(rows) == 31
    last = rows[-1]
    assert last["pm25_trace_date"] == "2021-12-07"
    assert last["pm25_station_count"] == "25"
    assert last["clean_air_m3_h"] == "300"
    assert float(last["pm25_outdoor_ug_m3"]) == 32.64
    assert float(last["outdoor_origin_pm25_room_ug_m3"]) == pytest.approx(19.155207)
    assert float(last["outdoor_origin_pm25_inspired_ug"]) == pytest.approx(18.908566)
    assert "18.91" in page.inner_text(".hm-pm-history")
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    saved = download("checkpoint")
    assert json.loads(saved)["format"] == "hwm.home/8"
    press("back")
    press("time")
    page.set_input_files(
        "#hm-file", {"name":"day.hwm-home.json","mimeType":"application/json","buffer":saved}
    )
    page.wait_for_selector("[data-hm=resume]")
    press("resume")
    page.wait_for_selector(done)
    press("journal")
    assert saved == download("checkpoint")
    assert rows == list(csv.DictReader(io.StringIO(download("save").decode("utf-8-sig"))))
    assert not errors and not network


def test_home_air_condition_replays_the_preview_and_adjusts_the_window(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 605})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, network = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda req: network.append(req.url) if req.url.startswith("http") else None)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def advance(at):
        page.wait_for_selector(
            f'#hm-root[data-stage=action][data-paused=true][data-minute="{at}"]'
        )
        if at == 30:
            assert "ppm" in page.inner_text("#hm-going")
            assert page.get_attribute("#hm-root", "data-opening") == "100"
        page.press("#hm-seek", "End")
        press("freeze")

    def vent():
        press("places")
        press("pin-window")
        page.wait_for_selector("#hm-window-form")
        page.click('[data-hm="window-preset"][data-open="50"]')
        page.locator("#hm-max-ach").evaluate(
            'e=>{e.value=6;e.dispatchEvent(new Event("input",{bubbles:true}))}'
        )
        press("vent-watch")
        page.wait_for_selector("#hm-trigger[data-ready=true]")
        assert "6 /h" in page.inner_text("#hm-room-preview")
        assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")

    vent()
    press("back")
    assert page.get_attribute("#hm-root", "data-opening") == "0"
    press("wait")
    press("watch")
    page.select_option("#hm-observe", "roomCO2")
    page.select_option("#hm-after", "window-open")
    assert page.inner_text("#hm-tunit") == "ppm"
    press("back")
    page.fill("#hm-input", "실내 자전거 100W 30분 타고 창을 열고 CO₂가 500ppm 아래로 내려가면 닫아")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-trigger[data-ready=true]")
    assert page.inner_text("[data-hm-hit=a]") == "08:56"
    assert page.inner_text("[data-hm-hit=b]") == "미도달"
    page.fill("#hm-limit", "320")
    assert page.is_disabled("[data-hm=run]")
    page.fill("#hm-limit", "500")
    page.fill("#hm-hold", "5")
    assert page.inner_text("[data-hm-hit=a]") == "09:01"
    page.select_option("#hm-observe", "hr")
    assert page.inner_text("#hm-tunit") == "bpm"
    page.select_option("#hm-observe", "roomCO2")
    page.fill("#hm-hold", "0")
    page.click("#hm-trigger details>summary")
    with page.expect_download() as export:
        page.click("#hm-trigger-csv")
    paired = list(csv.DictReader(io.StringIO(export.value.path().read_text())))
    assert len(paired) == 268
    assert paired[26]["first_match"] == "1" and paired[26]["local_time"] == "08:56"
    assert paired[27]["window_open_pct"] == "0"
    assert paired[0]["simulated_value"] == paired[27]["simulated_value"]
    page.check("#hm-manual")
    press("run")
    advance(0)
    advance(30)
    page.wait_for_selector(
        '#hm-root[data-minute="56"][data-opening="0"][data-actions="2"][data-busy=false]'
    )
    press("journal")
    with page.expect_download() as out:
        press("save")
    diary = list(csv.DictReader(io.StringIO(out.value.path().read_text())))
    assert float(diary[55]["room_co2_ppm"]) >= 500 > float(diary[56]["room_co2_ppm"])
    assert float(diary[56]["room_co2_ppm"]) == pytest.approx(
        float(paired[26]["simulated_value"]), abs=0.0001
    )
    press("back")
    vent()
    page.fill("#hm-limit", "490")
    press("run")
    page.wait_for_selector(
        '#hm-root[data-minute="60"][data-opening="0"][data-actions="3"][data-busy=false]'
    )
    assert not errors
    assert not network


def test_home_map_previews_the_actual_distance_and_moves_only_on_selection(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat][data-mapped=true]")
    page.context.set_offline(True)

    def snapshot():
        return page.locator("#hm-root").evaluate(
            "e=>[e.dataset.x,e.dataset.z,e.dataset.minute,e.dataset.actions]"
        )

    start = snapshot()
    page.click("#hm-dock [data-hm=places]")
    page.wait_for_function(
        """()=> {
          const canvas=document.getElementById('hm-locator');
          return canvas&&canvas.getContext('2d').getImageData(50,50,1,1).data[3]===255;
        }"""
    )
    listing = page.locator("#hm-locations")
    assert listing.locator(".hm-pin").count() == 12
    basin = listing.locator("[data-hm=go-basin]")
    basin.focus()
    line = page.get_attribute("#hm-track", "d")
    assert line.count("L") > 1
    assert "5.1 m" in page.inner_text("#hm-distance")
    assert page.get_attribute("[data-hm=pin-basin]", "data-highlight") == "true"
    assert page.get_attribute("#hm-trail", "d") == line
    for width, height in [
        (320, 568),
        (390, 635),
        (568, 320),
        (708, 320),
        (940, 690),
        (1440, 741),
        (1440, 900),
    ]:
        page.set_viewport_size({"width": width, "height": height})
        assert page.locator("#hm-sheet").evaluate(
            """s=>{
              if(s.scrollWidth>s.clientWidth+1||s.scrollHeight>s.clientHeight+1)return false;
              const parks=Array.from(s.querySelectorAll('.hm-park-links button'));
              const pins=[...s.querySelectorAll('.hm-pin'),s.querySelector('[data-hm=device]'),...parks];
              const air=s.querySelector('#hm-place-air').getBoundingClientRect();
              if (parks.length!==2||parks.some(b=>{
                const r=b.getBoundingClientRect();
                return r.top<air.bottom&&r.bottom>air.top&&r.right>air.left;
              }))return false;
              return pins.every(b=>{
                const r=b.getBoundingClientRect();
                return r.width>=24&&r.height>=24&&
                  b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
              });
            }"""
        )
    assert start == snapshot()
    listing.locator("[data-hm=pin-basin]").click()
    page.wait_for_selector("#hm-use[data-kind=wash]")
    assert snapshot() == ["4.1700", "2.9520", *start[2:]]
    page.locator("#hm-sheet [data-hm=back]").click()
    # Between the marker and the headboard. The whole mattress is selectable.
    page.mouse.move(1000, 163)
    page.wait_for_selector("#hm-surface[data-over=bed]")
    page.mouse.click(1000, 163)
    page.wait_for_selector("#hm-use")
    assert snapshot() == ["3.3800", "-1.0000", *start[2:]]


def test_home_can_sleep_through_midnight_and_transfer_pressure(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 630})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(k, where="#hm-root"):
        page.locator(f'{where} [data-hm="{k}"]:visible').first.click()

    press("time")
    page.fill("#hm-start", "22:30")
    page.fill("#hm-wake", "07:00")
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.locator("#hm-new button").click()
    press("places")
    press("go-bed", "#hm-sheet")
    press("mode-asleep")
    press("min-480")
    page.check("#hm-manual")
    page.locator("#hm-use button[type=submit]").click()
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="0"]')
    assert page.locator("#hm-bed-motion").is_visible()
    assert page.locator("#hm-move-speed").inner_text() == "2×"
    for title in ("4×", "0.5×", "1×"):
        press("move-speed")
        assert page.locator("#hm-move-speed").inner_text() == title
    for target, rotation, minute in (("lie", "56%", "0"), ("sit", "49%", "479")):
        press("move-" + target)
        assert page.locator("#hm-bed-phase").get_attribute("data-stage") == target
        assert rotation in page.inner_text("#hm-going")
        assert page.locator("#hm-root").get_attribute("data-shown") == minute
        assert page.locator("#hm-root").get_attribute("data-minute") == "0"
    page.locator("#hm-bed-phase").evaluate(
        "(e)=>{e.value='5000';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert page.locator("#hm-bed-phase").get_attribute("data-stage") == "rest"
    assert page.locator("#hm-motion").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.locator("#hm-seek").evaluate(
        "(e)=>{e.value='10800';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="180"]')
    assert "01:30 +1" in page.inner_text("#hm-clock")
    assert page.locator("#hm-vitals [data-signal=pressure]").count() == 1
    page.press("#hm-seek", "End")
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="480"]')
    press("freeze")
    page.wait_for_selector(
        '#hm-root[data-minute="480"][data-actions="1"][data-busy=false]'
    )
    assert "06:30 +1" in page.inner_text("#hm-clock")
    assert page.locator("#hm-bed-motion").is_hidden()
    press("journal")
    with page.expect_download() as dl:
        press("save")
    rows = list(
        csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8-sig")))
    )
    assert len(rows) == 481
    assert rows[0]["kind"] == "asleep" and rows[0]["amount"] == ""
    k = next(n for n in rows[0] if n.startswith("pressure_"))
    assert 61 < float(rows[0][k]) < 63
    assert float(rows[0][k]) > float(rows[180][k]) > float(rows[480][k])
    press("back")
    press("body")
    press("apply")
    page.wait_for_selector("#hm-root", state="detached")
    page.set_viewport_size({"width": 1380, "height": 880})
    page.locator("[data-w=edit-1]").click()
    assert page.locator(".w-fields #w-val-amount").count() == 0
    assert page.get_attribute("#w-val-duration", "max") == "720"
    page.fill("#w-val-duration", "320")
    page.wait_for_function(
        "document.querySelector('[data-w=edit-1]').innerText.includes('320')"
    )
    page.locator("[data-w=edit-0]").click()
    assert page.input_value("#w-val-awake") == "930"
    page.fill("#w-val-awake", "900")
    page.wait_for_function(
        "document.querySelector('[data-w=edit-0]').innerText.includes('900')"
    )


def test_home_organs_track_food_and_keep_a_future_void_out_of_replay(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 620})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def paused(at):
        page.wait_for_selector(f'#hm-root[data-paused=true][data-shown="{at}"]')

    def organ(mode, at):
        page.wait_for_selector(f'#hm-organs[data-mode="{mode}"][data-at="{at}"]')

    def value(name):
        return page.inner_text(f"#hm-organ-values [data-value={name}] b")

    def checkpoint():
        press("journal")
        with page.expect_download() as dl:
            press("checkpoint")
        return dl.value.path().read_bytes()

    page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    paused(0)
    page.locator("#hm-seek").evaluate(
        "(e)=>{e.value='600';e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    paused(10)
    page.keyboard.press("o")
    organ(1, 10)
    assert page.get_attribute("#hm-organs", "data-extrapolated") == "true"
    assert (
        abs(sum(float(value(k)) for k in ("stomach", "intestine", "systemic")) - 150)
        < 0.16
    )
    assert page.locator("#hm-organs").evaluate(
        "e=>e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().bottom<document.querySelector('#hm-motion').getBoundingClientRect().top"
    )
    press("inside-2")
    organ(2, 10)
    page.press("#hm-organ-model", "ArrowLeft")
    press("inside-auto")
    organ(1, 10)
    for at in (20, 80):
        page.press("#hm-seek", "End")
        press("freeze")
        paused(at)
    organ(3, 80)
    press("inside-before")
    assert "mg/dL" in page.inner_text("#hm-sample-text")
    volume = value("volume")
    assert float(volume) > 0
    press("inside-after")
    assert value("volume") == "0.0" and value("bladder") == "—"
    press("inside-now")
    page.press("#hm-seek", "End")
    press("freeze")
    done = '#hm-root[data-minute="81"][data-actions="3"][data-busy=false]'
    page.wait_for_selector(done)
    organ(3, 81)
    press("inside-before")
    organ(3, 80)
    page.wait_for_selector(done)
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-organs", state="hidden")
    file = checkpoint()
    press("replay-1")
    page.wait_for_selector("#hm-root[data-stage=review]")
    page.keyboard.press("o")
    page.press("#hm-seek", "End")
    paused(80)
    press("inside-3")
    organ(3, 80)
    assert page.locator("#hm-sample").is_hidden()
    assert value("volume") == volume
    press("stop")
    page.wait_for_selector(done)
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-organs", state="hidden")
    assert file == checkpoint()


def test_home_wristwatch_preserves_the_day_and_exports_only_the_shown_window(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )

    def state():
        return page.locator("#hm-root").evaluate("""({dataset:d})=>
            [d.minute,d.shown,d.actions,d.x,d.z,d.mode]""")

    def prompt(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def rows():
        with page.expect_download() as dl:
            press("wrist-csv")
        return list(csv.DictReader(io.StringIO(dl.value.path().read_text())))

    initial = state()
    press("wrist")
    page.wait_for_selector("#hm-wrist-flat")
    assert page.is_hidden("#hm-wrist-at")
    original = page.inner_text("#hm-wrist-hr")
    press("wrist-shake")
    assert page.inner_text("#hm-wrist-bpm") == "114"
    assert page.inner_text("#hm-wrist-hr") == original
    press("wrist-next")
    assert page.get_attribute('[data-hm="wrist-discount"]', "aria-pressed") == "true"
    assert abs(float(page.inner_text("#hm-wrist-bpm")) - float(original)) < 2
    press("wrist-learned")
    press("wrist-power")
    first = rows()
    assert len(first) == 256
    assert first[-1]["sample_seconds"] == "7.96875"
    assert {r["displayed_method"] for r in first} == {"learned"}
    assert {r["motion_per_min"] for r in first} == {"114"}
    assert all(float(r["body_hr_bpm"]) == pytest.approx(float(original), abs=0.05) for r in first)
    press("wrist-study")
    assert page.inner_text("#hm-wrist-val-2") == "18.48"
    assert "29.91%" in page.inner_text("#hm-wrist-limit")
    link = page.locator("#hm-wrist-results .w-research-link")
    assert link.get_attribute("href") == "./research/wrist.html"
    assert link.get_attribute("rel") == "noopener noreferrer"
    assert link.get_attribute("target") == "_blank"
    page.select_option("#hm-wrist-study", "walking")
    assert page.inner_text("#hm-wrist-val-1") == "24.70"
    assert "19.83" in page.inner_text("#hm-wrist-limit")
    for w, h in [(568, 320), (390, 844), (320, 568), (1024, 700)]:
        page.set_viewport_size({"width": w, "height": h})
        page.wait_for_function("""()=>{
          const f=document.querySelector('#hm-wrist-flat').getBoundingClientRect();
          const p=document.querySelector('#hm-wrist-panel'),q=p.getBoundingClientRect();
          return f.x>0 && f.y>0 && f.right<innerWidth && f.bottom<innerHeight &&
                 (f.bottom<q.top || f.right<q.left) && q.right<innerWidth &&
                 q.bottom<innerHeight && p.scrollWidth<=p.clientWidth+1;
        }""")
    page.keyboard.press("Escape")
    assert state() == initial
    prompt("손목시계 분당 114회 흔들림 120%")
    page.wait_for_selector("#hm-wrist-panel")
    press("wrist-learned")
    assert rows() == first
    press("wrist-close")
    prompt("실내 자전거 100W 10분 타기")
    press("run")
    page.wait_for_selector('#hm-root[data-minute="10"][data-busy=false]')
    after = state()
    page.keyboard.press("h")
    page.wait_for_selector("#hm-wrist-at")
    assert float(page.inner_text("#hm-wrist-hr")) > float(original)
    assert page.input_value("#hm-wrist-at") == "10"
    page.press("#hm-wrist-at", "Home")
    assert page.inner_text("#hm-wrist-hr") == original
    assert rows()[0]["simulation_minute"] == first[0]["simulation_minute"]
    page.press("#hm-wrist-at", "End")
    assert int(rows()[0]["simulation_minute"]) == 10 + int(first[0]["simulation_minute"])
    press("wrist-play")
    press("wrist-play")
    page.keyboard.press("h")
    page.wait_for_selector("#hm-wrist-panel", state="hidden")
    assert state() == after

    prompt("손목시계 운동 기록 보여 줘")
    page.wait_for_selector("#hm-wrist-review")
    page.wait_for_selector('[data-hm="wrist-peak"]:enabled')
    series = rows()
    assert len(series) == 11
    assert series[0]["activity"] == "initial"
    assert [int(r["elapsed_minutes"]) for r in series] == list(range(11))
    assert {r["activity"] for r in series[1:]} == {"ergometer"}
    assert {r["power_W"] for r in series[1:]} == {"100"}
    assert {r["assumed_motion_percent"] for r in series[1:]} == {"120"}
    assert all(r["rhythm_source"] in {"rpm", "default_rpm"} for r in series[1:])
    assert int(series[0]["simulation_minute"]) == int(first[0]["simulation_minute"])

    def cursor():
        return int(page.input_value("#hm-wrist-moment"))

    press("wrist-peak")
    assert cursor() == max(range(11), key=lambda i: float(series[i]["body_hr_bpm"]))
    press("wrist-worst")
    i = cursor()
    assert i == max(range(1, 11), key=lambda j: abs(float(series[j]["displayed_minus_body_bpm"])))
    press("wrist-waves")
    wave = rows()
    assert wave[0]["motion_per_min"] == series[i]["assumed_motion_per_min"]
    assert wave[0]["body_hr_bpm"] == series[i]["body_hr_bpm"]
    assert wave[0]["simulation_minute"] == series[i]["simulation_minute"]
    press("wrist-history")
    press("wrist-discount")
    page.press("#hm-wrist-force", "Home")
    quiet = rows()
    assert {r["assumed_motion_percent"] for r in quiet} == {"0"}
    assert {r["displayed_method"] for r in quiet} == {"discount"}
    assert [r["body_hr_bpm"] for r in quiet] == [r["body_hr_bpm"] for r in series]
    page.locator("#hm-wrist-day").click(position={"x": 3, "y": 10})
    assert cursor() == 0
    page.press("#hm-wrist-moment", "ArrowRight")
    assert cursor() == 1
    press("wrist-sweep")
    page.wait_for_function("()=>document.querySelector('#hm-wrist-moment').valueAsNumber>1")
    press("wrist-sweep")
    press("wrist-close")
    assert state() == after
    assert not errors and not requests


def test_window_condensation_links_air_glass_and_body_without_advancing_the_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/dew", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode=flat][data-dew=true] #hm-dew[data-at="20"]')
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def clock():
        return page.locator("#hm-root").evaluate(
            "r=>[r.dataset.minute,r.dataset.shown,r.dataset.actions,r.dataset.busy]"
        )

    def amounts():
        a, b = (float(page.inner_text(f"#hd-{k}-amount")) for k in ("a", "b"))
        assert page.locator("#hm-dew").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
        assert clock() == start
        return a, b

    def set_range(name, value):
        page.locator("#hd-" + name).evaluate(
            "(s,x)=>{s.value=x;s.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    start = clock()
    assert start == ["0", "0", "0", "false"]
    assert page.is_hidden("#hd-zoom")
    assert page.is_hidden("#hm-wrist-start") and page.is_hidden("#hm-shirt-start")
    a, b = amounts()
    assert a > b > 0
    page.click("#hd-rh")
    h, k = amounts()
    assert 100 > h > k > 0 and page.inner_text("#hd-a-unit") == "%"
    page.click("#hd-body")
    u, v = amounts()
    assert v > u > 0 and "bpm" in page.inner_text("#hd-person")
    page.click("#hd-pane")
    page.click("#hd-dry")
    assert amounts()[1] == 0
    assert page.get_attribute("#hm-dew", "data-branch") == "b"
    page.press("#hd-seek", "ArrowLeft")
    assert amounts()[1] > 0
    set_range("seek", 8)
    assert amounts()[0] == amounts()[1]
    page.press("#hd-seek", "ArrowRight")
    assert page.get_attribute("#hm-dew", "data-at") == "9"
    page.click("#hd-peak")
    page.click("#hd-room1")
    assert page.get_attribute("#hm-dew", "data-room") == "kitchen"
    assert amounts()[1] > 0
    page.click("#hd-room0")
    assert amounts()[1] == 0
    page.set_viewport_size({"width": 812, "height": 375})
    page.click("#hd-air summary")
    set_range("supply", 94)
    assert amounts()[1] > amounts()[0]
    assert page.is_hidden("#hd-dry")
    set_range("opening", 0)
    assert amounts()[1] == amounts()[0]
    page.click("#hd-plan summary")
    page.select_option("#hd-dish", "none")
    page.press("#hd-work", "Home")
    assert page.is_disabled("#hd-cover") and page.is_disabled("#hd-watts")
    assert page.get_attribute("#hd-seek", "max") == "20"
    page.click("#hd-history")
    assert page.is_disabled("#hd-play") and amounts() == (0, 0)
    page.click("#hd-close")
    assert page.url.endswith("#world/home")
    page.keyboard.press("y")
    page.wait_for_selector("#hm-root[data-dew=true]")
    page.keyboard.press("Escape")
    page.fill("#hm-input", "window condensation study 13°C 40% 8 min 100%")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-dew[data-at="20"][data-mode=trial]')
    assert amounts() == (a, b)
    with page.expect_download() as download:
        page.click("#hd-save")
    rows = list(csv.DictReader(io.StringIO(download.value.path().read_text(encoding="utf-8"))))
    assert len(rows) == 82
    assert [r["branch"] for r in rows[40:42]] == ["A", "B"]
    for column, expected in (("living_film_um", (a, b)), ("living_rh_pct", (h, k)), ("body_vapour_g", (u, v))):
        assert [float(r[column]) for r in rows[40:42]] == pytest.approx(expected, abs=0.0051)
    page.click("#hd-close")
    page.fill("#hm-input", "실내 22도, 습도 70%, 실내 자전거 100W 12분 타고 소파에서 20분 쉬기, 창문 결로")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-dew[data-at="32"][data-mode=route]')
    assert amounts()[0] > amounts()[1]
    page.click("#hd-balance summary")
    page.wait_for_selector("#hd-ledger table")
    page.click("#hd-trial")
    page.click("#hd-route")
    page.press("#hd-seek", "Home")
    assert amounts() == (0, 0)
    page.click("#hd-play")
    page.wait_for_function("Number(document.querySelector('#hm-dew').dataset.at)>0")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-dew", state="hidden")
    assert clock() == start and not requests and not errors


def test_meal_walks_align_with_the_last_bite_and_compare_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 1280, "height": 800})
    page.goto(base + "#world/walk-timing", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    requests, errors = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def ready(values):
        page.wait_for_selector(f'#hm-wt[data-state=ready][data-schedule="{values}"]')
        assert page.locator("#hm-sheet").evaluate("e=>e.clientWidth>=e.scrollWidth")
        assert page.get_attribute("#hm-root", "data-minute") == "0"

    def move(key, value):
        page.locator("#wt-" + key).evaluate(
            "(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    ready("0-30-10")
    assert page.locator("#wt-summary").count() == 1
    assert "25.0 g" in page.inner_text("#wt-summary")
    page.click("#wt-pair")
    panel = page.wait_for_selector('#hm-journey.hp[data-rendered="10"][data-layer="map"]')
    assert panel.evaluate("e=>e.clientWidth>=innerWidth-4 && e.clientWidth>=e.scrollWidth")
    assert page.get_attribute("#hp-A", "data-action") == "walk"
    assert page.get_attribute("#hp-B", "data-action") == "wait"
    gap = float(panel.get_attribute("data-delta"))
    page.click('[data-hp="back"]')
    ready("0-30-10")
    with page.expect_download() as item:
        page.click("#wt-csv")
    rows = list(csv.DictReader(io.StringIO(item.value.path().read_text())))
    assert len(rows) == 363
    a, b, rest = rows[15:18]
    assert [x["arm"] for x in (a, b, rest)] == ["A", "B", "rest"]
    assert a["minute_after_last_bite"] == "5" and a["day_minute"] == "10"
    assert float(b["glucose_mg_dL"]) - float(a["glucose_mg_dL"]) == pytest.approx(gap, abs=1e-5)
    assert a["walk_distance_m"] == "375" and b["walk_distance_m"] == "0"
    assert b["glucose_mg_dL"] == rest["glucose_mg_dL"]
    page.set_viewport_size({"width": 360, "height": 740})
    page.fill("#wt-text", "물 200mL 마시기")
    page.wait_for_selector("#hm-wt[data-state=error]")
    assert page.is_hidden("#wt-output")
    page.fill("#wt-text", "흰쌀밥 210g 먹기")
    ready("0-30-10")
    assert "78.4 g" in page.inner_text("#wt-summary")
    move("a", 22)
    move("b", 60)
    move("duration", 16)
    ready("22-60-16")
    page.select_option("#wt-metric", "urinePct")
    move("minute", 25)
    page.click("#wt-mode")
    assert page.get_attribute("#wt-mode", "aria-pressed") == "false"
    page.click("#wt-study summary")
    assert "−8.52" in page.inner_text("#wt-research")
    ready("22-60-16")
    page.click("#wt-use-b")
    page.wait_for_selector('[data-hm="run"]:visible')
    assert "1200 m" in page.inner_text("#hm-sheet")
    assert "09:10" in page.inner_text("#hm-sheet")
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    assert not requests and not errors


def test_full_walk_map_moves_waypoints_without_mutating_the_day(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.set_viewport_size({"width": 1280, "height": 820})
    page.goto(base + "#world/walk-path", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    board = page.locator("#hm-root[data-drawing] > #hm-course-space[data-ready] #hm-course-board")
    board.wait_for()
    page.context.set_offline(True)
    root = page.locator("#hm-root")

    def position():
        return [root.get_attribute("data-" + k) for k in ("minute", "x", "z", "actions", "balcony")]

    def split():
        return [page.inner_text("#hm-course-" + k) for k in ("home", "deck")]

    def floor(x, z):
        # Project metres independently for the orthographic camera.
        r = board.bounding_box()
        k = min(r["width"] / 10.6, r["height"] / 9.9)
        return {"x": r["width"] / 2 + (x - 0.1) * k, "y": r["height"] / 2 + (z + 0.85) * k}

    def drag(x, z):
        box = page.locator('#hm-course-pins [data-pin="3"]').bounding_box()
        dest, r = floor(x, z), board.bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(r["x"] + dest["x"], r["y"] + dest["y"], steps=4)
        page.mouse.up()

    original = position()
    for p in [(-3.62, 1.67), (-1.50, -0.53), (2.36, -4.35), (1.11, 1.55)]:
        board.click(position=floor(*p))
    distances = split()
    assert sum(float(d.split()[0]) for d in distances) == pytest.approx(150)
    drag(0.99, -4.66)  # planter
    assert page.get_attribute("#hm-course-help", "data-invalid") == "true"
    assert split() == distances
    drag(-1.74, -4.35)
    assert float(split()[1].split()[0]) < float(distances[1].split()[0])
    page.click("#hm-course-expand")
    page.wait_for_selector("#hm-stroll #hm-course-space")
    page.click("#hm-pin-undo")
    assert split() == distances
    page.set_viewport_size({"width": 320, "height": 568})
    page.click("#hm-course-expand")
    board.wait_for()
    page.click("#hm-pin-clear")
    assert page.locator('#hm-sheet [data-hm="run"]').is_disabled()
    page.click("#hm-pin-undo")
    assert split() == distances
    assert page.locator("#hm-sheet").evaluate("n => n.scrollWidth <= n.clientWidth")
    page.click('#hm-sheet [data-hm="task-tour"]')
    page.wait_for_selector('#hm-journey[data-deck="true"]')
    page.click('[data-hm="journey-back"]')
    board.wait_for()
    assert split() == distances
    assert position() == original
    page.click('#hm-sheet [data-hm="back"]')
    assert page.locator("#hm-course-space, #hm-root[data-drawing]").count() == 0
    assert position() == original
    assert not errors


def test_custom_walk_edits_the_actual_floor_and_keeps_the_draft_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 360, "height": 740})
    page.goto(base + "#world/stroll", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.locator('#hm-stroll label:has(input[value="custom"])').click()
    board = page.locator("#hm-root[data-mode=flat] #hm-course-board")
    board.wait_for()
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def pin(x, z):
        point = page.locator("#hm-course-pins").evaluate(
            """(el,[x,z])=>{
              const p=new DOMPoint(x,z).matrixTransform(el.getScreenCTM());
              const box=el.getBoundingClientRect();
              return {x:p.x-box.x,y:p.y-box.y};
            }""",
            [x, z],
        )
        board.click(position=point)

    run = page.locator('#hm-sheet [data-hm="run"]')
    assert run.is_disabled()
    board.press("ArrowUp")
    board.press("Enter")
    assert run.is_disabled()
    for _ in range(6):
        board.press("ArrowUp")
    board.press("Enter")
    assert run.is_enabled()
    assert page.inner_text("#hm-course-home") == "150.0 m"
    pin(-2.3, -1.42)
    assert page.locator("#hm-course-help").get_attribute("data-invalid") == "true"
    assert page.locator("#hm-course-pins text").all_text_contents() == ["1", "2"]
    page.click("#hm-pin-clear")
    assert run.is_disabled()
    pin(-3.62, 1.67)
    pin(-1.50, -0.53)
    assert page.inner_text("#hm-course-deck") == "0.0 m"
    pin(2.36, -4.35)
    pin(1.11, 1.55)
    page.click("#hm-pin-undo")
    page.locator("#hm-course-min").press("ArrowLeft")
    assert page.locator("#hm-course-pins text").all_text_contents() == ["1", "2", "3"]
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    distances = [page.inner_text("#hm-course-" + k) for k in ("home", "deck")]
    assert min(float(d.split()[0]) for d in distances) > 0
    press("task-tour")
    page.wait_for_selector('#hm-journey[data-deck="true"]')
    press("journey-back")
    board.wait_for()
    press("course-compose")
    page.wait_for_selector('#hm-compose[data-state=ready][data-duration="1"]')
    text = page.input_value("#hc-words")
    assert text.count("→") == 2 and "발코니" in text
    assert page.locator("#hc-slots input").count() == 1
    page.locator("#hc-slot-0").press("ArrowRight")
    page.wait_for_selector('#hm-compose[data-state=ready][data-duration="2"]')
    assert page.input_value("#hc-words") == text.replace("1분", "2분")
    page.locator("#hc-slot-0").press("ArrowLeft")
    page.wait_for_selector('#hm-compose[data-state=ready][data-duration="1"]')
    page.locator('[data-co="review"]').click()
    page.wait_for_selector('#hm-sheet [data-hm="run"]')
    page.locator("#hm-manual").check()
    press("run")
    page.wait_for_selector('#hm-root[data-stroll=custom][data-paused="true"]')
    for _ in range(3):
        press("stroll-speed")
    press("freeze")
    page.wait_for_selector('#hm-root[data-minute="1"][data-busy=false]', timeout=60000)
    assert distances == [page.text_content("#hm-stroll-" + k) for k in ("indoor", "outdoor")]
    press("undo")
    page.wait_for_selector('#hm-root[data-minute="0"][data-x="-0.9650"][data-z="-2.8760"]')
    assert not errors and not requests


def test_timed_stroll_preserves_real_crossings_on_pause_preview_and_undo(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 360, "height": 740})
    page.goto(base + "#world/stroll", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat] #hm-stroll")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def press(name):
        page.locator(f'#hm-root [data-hm="{name}"]:visible').first.click()

    def state():
        return page.locator("#hm-root").evaluate(
            "e=>[e.dataset.minute,e.dataset.x,e.dataset.z,e.dataset.inspired,e.dataset.ppm]"
        )

    start = state()
    assert page.inner_text("#hm-course-deck") == "0.0 m"
    page.click('#hm-stroll label:has([value="both"])')
    assert page.inner_text("#hm-course-deck") == "71.4 m"
    assert page.inner_text("#hm-course-home") == "78.6 m"
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    press("task-tour")
    page.wait_for_selector("#hm-journey")
    for minute in (1, 2):
        press("journey-later")
        page.wait_for_function(
            "m=>document.getElementById('hm-journey-time').textContent.includes(m)", arg=f"08:0{minute}"
        )
    press("journey-back")
    assert state() == start
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-stroll=both][data-paused=true]")
    window = state()
    assert window[0] == "0" and window[1:3] != start[1:3]
    for speed in (4, 12, 24):
        press("stroll-speed")
        assert page.inner_text("#hm-stroll-speed") == f"{speed}×"
    assert state() == window
    press("freeze")
    page.wait_for_function(
        """() => {
          if (parseFloat(document.querySelector('#hm-stroll-outdoor').textContent) <= .3) return false;
          document.querySelector('#hm-freeze').click();
          return true;
        }"""
    )
    page.wait_for_selector('#hm-root[data-paused="true"] #hm-footpath:visible')
    assert page.locator("#hm-markers button:visible").count() == 0
    assert page.locator("#hm-footpath").evaluate(
        """el => {
          const {width:w,height:h} = el;
          const b=el.getContext('2d').getImageData(0,0,w,h).data;
          return w>=360 && h>=740 && b.some((x,i) => i%4===3 && x>120);
        }"""
    )
    assert page.locator("#hm-stroll-distance").evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert page.evaluate(
        """() => {
          const dm=k=>Math.round(10*parseFloat(document.querySelector('#hm-'+k).textContent));
          return dm('stroll-outdoor')>0 && dm('stroll-indoor')>0
            && dm('stroll-indoor')+dm('stroll-outdoor')===dm('going');
        }"""
    )
    press("freeze")
    page.wait_for_selector('#hm-root[data-minute="2"][data-busy=false]', timeout=60000)
    page.wait_for_selector("#hm-footpath", state="hidden")
    assert page.text_content("#hm-stroll-indoor") == "78.6 m"
    assert page.text_content("#hm-stroll-outdoor") == "71.4 m"
    assert page.locator("#hm-markers button:visible").count() > 0
    press("journal")
    with page.expect_download() as record:
        press("save")
    rows = list(csv.DictReader(io.StringIO(record.value.path().read_text())))
    assert len(rows) == 3
    metres = sum(float(x["walk_outdoor_m"] or 0) for x in rows) + float(rows[-1]["pending_outdoor_m"])
    assert round(metres, 1) == 71.4
    press("back")
    press("undo")
    page.wait_for_selector('#hm-root[data-minute="0"]')
    assert state() == window
    assert not errors and not requests


def test_balcony_tracks_the_actual_slider_and_walks_back_before_closing(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 390, "height": 700})
    page.goto(base + "#world/balcony-snow", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def press(name):
        page.locator(f'#hm-root [data-hm="{name}"]:visible').first.click()

    def outside(opening):
        page.wait_for_selector(
            f'#hm-root[data-busy=false][data-balcony=true][data-opening="{opening}"]'
            '[data-x="-0.9600"][data-z="-4.7900"]',
            timeout=45000,
        )
        assert page.inner_text("#hm-room") == "발코니"
        assert "PM₂.₅" in page.text_content("#hm-gas")
        assert "°C" not in page.text_content("#hm-deg")

    def follow(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-sheet [data-hm=run]")
        press("run")

    outside(100)
    assert page.get_attribute("#hm-root", "data-sky") == "snow"
    press("time")
    page.click("#hm-window-panel > summary")
    page.click('#hm-settings [data-open="50"]')
    page.click("#hm-settings button[type=submit]")
    page.wait_for_selector("#hm-error")
    assert "65%" in page.inner_text("#hm-error")
    press("back")
    outside(100)
    press("journal")
    with page.expect_download() as saved:
        press("checkpoint")
    doc = json.loads(saved.value.path().read_text())
    assert doc["metres"] == pytest.approx(6.8288685)
    assert doc["visits"] == [] and doc["opening"] == 100
    assert doc["player"]["p"] == pytest.approx([-0.96, -4.79])
    press("back")
    page.keyboard.press("e")
    page.wait_for_selector("#hm-window-form")
    page.click('#hm-window-form [data-open="50"]')
    page.click('#hm-window-form [value="balcony"]')
    outside(100)
    follow("창문 닫기")
    page.wait_for_selector('#hm-root[data-busy=false][data-opening="0"][data-near=window]')
    assert page.get_attribute("#hm-root", "data-balcony") == "false"
    follow("창문을 65% 열고 발코니로 나가")
    outside(65)
    press("places")
    assert page.get_attribute("#hm-locator", "data-deck") == "true"
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth===el.clientWidth")
    page.click("#hm-locations [data-hm=go-sofa]")
    page.wait_for_selector("#hm-use")
    press("back")
    press("places")
    press("go-balcony")
    outside(65)
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    assert page.get_attribute("#hm-root", "data-actions") == "0"
    assert not errors and not requests


def test_balcony_air_matches_position_in_both_branches_and_the_download(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 390, "height": 795})
    page.goto(base + "#world/balcony", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def press(name):
        page.locator(f'#hm-root [data-hm="{name}"]:visible').first.click()

    def download(name):
        with page.expect_download() as record:
            press(name)
        return list(csv.DictReader(io.StringIO(record.value.path().read_text())))

    def read():
        return page.locator("#hm-root").evaluate("e=>[e.dataset.minute,e.dataset.inspired,e.dataset.ppm]")

    def compare():
        page.wait_for_selector("#hm-root[data-balcony=true][data-busy=false]", timeout=45000)
        press("places")
        press("exposure")
        page.wait_for_selector("#hm-exposure[data-room]")

    compare()
    start = read()
    panel = page.locator("#hm-exposure")
    page.select_option("#hm-ep-series", "2018-05-19")
    assert panel.get_attribute("data-deck") == "0.439600"
    assert panel.get_attribute("data-room") == "0.917108"
    page.select_option("#hm-ep-series", "2021-12-07")
    assert panel.get_attribute("data-deck") == "4.569600"
    assert panel.get_attribute("data-litres") == "140.000"
    page.click("#hm-pre > summary")
    page.select_option("#hm-pre-mode", "closed")
    assert panel.get_attribute("data-room") == "3.145700"
    page.select_option("#hm-pre-mode", "open")
    assert panel.get_attribute("data-room") == "4.057739"
    assert download("exposure-csv")[-1]["prior_minutes"] == "480"
    page.select_option("#hm-ep-series", "2018-10-18")
    assert download("exposure-csv")[-1]["prior_minutes"] == "1440"
    page.select_option("#hm-ep-series", "2021-12-07")
    page.select_option("#hm-pre-mode", "manual")
    page.fill("#hm-pre-mass", "500.1")
    assert not page.inner_text("#hm-ep-chart")
    assert not panel.get_attribute("data-room")
    press("exposure-csv")
    assert page.locator("#hm-pre-mass").evaluate("e=>!e.validity.valid")
    page.fill("#hm-pre-mass", "40")
    assert panel.get_attribute("data-room") == "5.042929"
    assert panel.get_attribute("data-deck") == "4.569600"
    for w, h in [(320, 568), (720, 360), (1390, 840), (390, 795)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    rows = download("exposure-csv")
    assert len(rows) == 21 and rows[0]["stations"] == "25"
    assert rows[0]["prior_window_or_manual"] == "manual"
    assert float(rows[0]["entry_indoor_ug_m3"]) == 40
    assert float(rows[-1]["balcony_inspired_ug"]) == pytest.approx(4.5696)
    assert read() == start
    page.click('#hm-exposure [value="deck"]')
    page.wait_for_selector('#hm-root[data-busy=false][data-minute="20"][data-balcony=true]')
    _, inspired, ppm = read()
    assert float(inspired) == pytest.approx(4.5696)
    assert float(ppm) == pytest.approx(float(rows[-1]["room_empty_co2_ppm"]), abs=0.001)
    press("journal")
    log = download("save")
    assert all(v["location"] == "balcony" for v in log[:-1])
    assert all(float(v["co2_source_l_min"]) == 0 for v in log)
    assert float(log[-1]["outdoor_origin_pm25_inspired_ug"]) == pytest.approx(4.5696)
    press("back")
    compare()
    assert page.input_value("#hm-ep-series") == "2021-12-07"
    assert page.locator("#hm-pre-mode").count() == 0
    assert "40.00" in page.inner_text(".hm-pre-lock")
    rows = download("exposure-csv")
    page.click('#hm-exposure [value="room"]')
    page.wait_for_selector('#hm-root[data-busy=false][data-minute="40"][data-balcony=false]')
    _, inspired, ppm = read()
    assert float(inspired) == pytest.approx(4.5696 + float(rows[-1]["room_inspired_ug"]), abs=1e-6)
    assert float(ppm) == pytest.approx(float(rows[-1]["room_occupied_co2_ppm"]), abs=0.001)
    assert not errors and not requests


def test_window_wiping_replays_the_same_patch_and_holds_the_household_clock(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 1140, "height": 810})
    page.goto(base + "#world/wipe", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode=flat][data-dew=true] #hm-dew[data-at="20"]')
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def text():
        return page.inner_text("#hd-taken")

    def depth(k):
        return float(page.inner_text(f"#hd-{k}-amount"))

    page.wait_for_selector("#hm-root[data-wiping=true]")
    assert page.is_checked("#hd-same") and page.is_hidden("#hd-opening")
    assert depth("a") == depth("b")
    page.mouse.move(135, 320)
    page.mouse.down()
    page.mouse.move(315, 459, steps=4)
    page.mouse.up()
    page.wait_for_function("document.querySelector('#hd-taken').textContent.includes('1/1')")
    first = text()
    assert float(first.split()[1]) > 0
    assert "0.000 g" in first.splitlines()[1]
    assert depth("a") > depth("b")
    page.click("#hd-back")
    assert "0/1" in text() and depth("a") == depth("b")
    page.click("#hd-next")
    assert text() == first
    page.click("#hd-next")
    assert first.splitlines()[0] == text().splitlines()[0] and "0.000 g" not in text().splitlines()[1]
    page.click("#hd-back")
    page.click("#hd-room1")
    page.click("#hd-sweep")
    record = text()
    assert float(record.split()[1]) > float(first.split()[1])
    page.click("#hd-sweep")
    assert text().split()[1] == record.split()[1]
    page.click("#hd-undo")
    assert text() == record
    page.click("#hd-undo")
    page.click("#hd-room0")
    assert text() == first
    with page.expect_download() as download:
        page.click("#hd-save")
    rows = list(csv.DictReader(io.StringIO(download.value.path().read_text(encoding="utf-8"))))
    assert len(rows) == 82
    assert all(float(r["towel_g"]) == 0 for r in rows[::2] + rows[:40])
    assert float(rows[41]["towel_g"]) == pytest.approx(float(first.split()[1]), abs=0.00051)
    assert float(rows[41]["living_wiped_area_m2"]) > 0
    assert float(rows[41]["living_wiped_film_g"]) == 0
    assert float(rows[43]["living_wiped_film_g"]) > 0
    assert max(abs(float(r["residual_g"])) for r in rows) < 1e-6
    page.uncheck("#hd-same")
    assert page.is_visible("#hd-opening") and depth("b") < 3.27
    page.check("#hd-same")
    page.click("#hd-a")
    assert page.get_attribute("#hm-root", "data-wiping") is None
    page.click("#hd-b")
    assert text() == first
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.locator("#hm-dew").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
    page.click("#hd-reset")
    assert page.is_hidden("#hd-clean-tools") and depth("b") == pytest.approx(3.27, abs=0.01)
    page.click("#hd-close")
    assert page.evaluate("location.hash") == "#world/home"
    page.set_viewport_size({"width": 1140, "height": 810})
    page.fill("#hm-input", "실내 22도, 습도 70%, 실내 자전거 100W 12분 타고 창문 닦고 소파에서 20분 쉬기")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-root[data-wiping=true] #hm-dew[data-at="12"][data-mode=route]')
    assert page.input_value("#hd-glass") == "13"
    assert "1/1" in text() and "0.820 g" in text() and depth("a") > depth("b")
    page.click("#hd-back")
    assert "0/1" in text() and depth("a") == depth("b")
    page.click("#hd-next")
    page.click("#hd-next")
    page.locator("#hd-glass").evaluate(
        "node=>{node.value=11;node.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    reread = text()
    assert "1/1" in reread and "0.000 g" not in reread
    page.click("#hd-trial")
    assert page.is_hidden("#hd-clean-tools")
    page.click("#hd-route")
    assert page.get_attribute("#hm-dew", "data-at") == "13"
    assert text() == reread and page.input_value("#hd-glass") == "11"
    page.click("#hd-end")
    assert page.get_attribute("#hm-dew", "data-at") == "32"
    page.click("#hd-close")
    assert page.locator("#hm-root").evaluate(
        "r=>[r.dataset.minute,r.dataset.shown,r.dataset.actions,r.dataset.busy]"
    ) == ["0", "0", "0", "false"]
    assert not requests and not errors


def test_forehead_comparison_holds_the_real_clock_and_exports_both_sides(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/forehead", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat][data-forehead=true] #hf-fan")
    page.context.set_offline(True)
    requests = []
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def clock():
        return page.locator("#hm-root").evaluate(
            "r=>[r.dataset.minute,r.dataset.shown,r.dataset.actions,r.dataset.busy]"
        )

    def number(key):
        return float(page.inner_text("#hf-value-" + key))

    def compare():
        assert page.is_hidden("#hf-zoom") and page.is_hidden("#hf-wipe")
        assert page.is_hidden("#hm-wrist-start") and page.is_hidden("#hm-shirt-start")
        assert number("room") > number("fan") > 0
        assert page.locator("#hm-forehead").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
        assert clock() == start

    start = clock()
    compare()
    page.click("#hf-fan")
    page.wait_for_selector("#hm-forehead[data-branch=fan]")
    page.click("#hf-split-time")
    assert number("fan") == number("room")
    page.press("#hf-seek", "ArrowRight")
    compare()
    page.press("#hf-seek", "Home")
    assert number("room") == number("fan") == 0
    page.click("#hf-history")
    assert page.is_disabled("#hf-play") and page.is_hidden("#hf-fan")
    page.click("#hf-close")
    assert page.url.endswith("#world/home")
    page.keyboard.press("j")
    page.wait_for_selector("#hm-root[data-forehead=true]")
    page.keyboard.press("Escape")
    page.fill("#hm-input", "이마 땀 비교 100W 12분 20분 3m/s")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-forehead[data-compare=true][data-at="15"]')
    compare()
    page.click("#hf-notes summary")
    page.select_option("#hf-model", "even")
    uniform = number("room")
    page.select_option("#hf-model", "site")
    assert number("room") > uniform
    page.click("#hf-balance summary")
    assert float(page.inner_text("#hf-total").split()[0]) > 0
    page.set_viewport_size({"width": 812, "height": 375})
    compare()
    with page.expect_download() as download:
        page.click("#hf-save")
    rows = list(csv.DictReader(io.StringIO(download.value.path().read_text(encoding="utf-8"))))
    assert len(rows) == 66
    assert {r["branch"] for r in rows} == {"room", "fan"}
    for row in rows:
        if int(row["minute"]) == 15:
            assert float(row["retained_ml"]) * 1000 == pytest.approx(number(row["branch"]), abs=0.051)
    page.click("#hf-tune summary")
    page.press("#hf-work", "Home")
    assert number("room") == number("fan") == 0
    page.click("#hf-close")
    page.fill("#hm-input", "compare forehead sweat 80W 10 min 6 min 2.5m/s")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-forehead[data-compare=true][data-at="13"]')
    assert page.input_value("#hf-air") == "2.5"
    page.keyboard.press("Escape")
    assert clock() == start and not requests


def test_home_pupil_comparison_preserves_the_day_and_defaults_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )

    def state():
        return page.locator("#hm-root").evaluate("""({dataset:d})=>
            [d.minute,d.shown,d.actions,d.x,d.z,d.mode]""")

    def prompt(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    before = state()
    page.keyboard.press("i")
    page.wait_for_selector('#hm-root[data-eye=true] #hm-eye[data-selected="A"]')
    ambient = page.inner_text("#hm-eye-A-level")
    assert page.is_hidden("#hm-eye-zoom")
    assert page.is_hidden("#hm-flow")
    page.keyboard.press("Escape")
    prompt("35세 동공 800럭스에서 80럭스")
    page.wait_for_selector('#hm-eye[data-selected="B"]')
    assert page.inner_text("#hm-eye-A-mm") == "2.37"
    assert page.inner_text("#hm-eye-B-mm") == "2.85"
    assert page.inner_text("#hm-eye-B-area") == "6.38 mm²"
    assert "+44%" in page.inner_text("#hm-eye-delta")
    page.click("#hm-eye-A")
    page.fill("#hm-eye-lux", "80")
    assert page.inner_text("#hm-eye-A-mm") == "2.85"
    page.fill("#hm-eye-lux", "10001")
    page.press("#hm-eye-lux", "Enter")
    assert page.input_value("#hm-eye-lux") == "80"
    page.press("#hm-eye-age", "End")
    assert page.input_value("#hm-eye-age") == "80"
    page.press("#hm-eye-slider", "Home")
    assert page.inner_text("#hm-eye-A-level") == "1 lx"
    page.click('[data-hm="eye-home"]')
    assert page.inner_text("#hm-eye-A-level") == ambient
    assert page.input_value("#hm-eye-age") == "35"
    for w, h in [(320, 568), (568, 320), (390, 844), (1024, 700)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-eye").evaluate("""e=>[e,...e.querySelectorAll('*')].every(v=>{
          const r=v.getBoundingClientRect();
          return !r.width || (r.left>=0 && r.right<=innerWidth+1 && r.top>=0 &&
           r.bottom<=innerHeight+1 && v.scrollWidth<=v.clientWidth+2);
        })""")
    page.keyboard.press("q")
    page.wait_for_selector("#hm-stance")
    assert page.is_hidden("#hm-eye")
    page.keyboard.press("i")
    assert page.is_visible("#hm-eye") and page.is_hidden("#hm-stance")
    page.click('[data-hm="eye-close"]')
    prompt("pupils from 800 to 80 lux")
    page.wait_for_selector('#hm-eye[data-selected="B"]')
    assert "+44%" in page.inner_text("#hm-eye-delta")
    page.keyboard.press("Escape")
    assert state() == before
    assert not errors and not requests


def test_home_pupil_trial_uses_the_same_three_series_in_view_and_csv(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    errors, requests = [], []
    page.context.set_offline(True)
    page.on("pageerror", errors.append)
    page.on(
        "request",
        lambda r: requests.append(r.url) if r.url.startswith("http") else None,
    )

    def state():
        return page.locator("#hm-root").evaluate("""({dataset:d})=>
            [d.minute,d.shown,d.actions,d.x,d.z,d.mode]""")

    before = state()
    page.keyboard.press("i")
    page.click('[data-hm="eye-screen"]')
    paper = page.locator("#hm-tr-notice .w-research-link")
    assert paper.is_visible() and paper.get_attribute("href") == "./research/pupil.html"
    assert page.input_value("#hm-tr-seek") == "0"
    page.press("#hm-tr-obs", "Home")
    assert page.input_value("#hm-tr-obs") == "-10"
    assert page.get_attribute("#hm-tr-last", "aria-pressed") == "true"
    assert page.input_value("#hm-tr-seek") == "20"
    page.select_option("#hm-tr-color_mode", "white")
    page.select_option("#hm-tr-frequency", "25")
    page.select_option("#hm-tr-pixel_surface", "30000")
    page.select_option("#hm-tr-layout", "one")
    page.press("#hm-tr-seek", "End")
    assert page.inner_text("#hm-tr-time") == "3.95 s"
    with page.expect_download() as download:
        page.click("#hm-tr-csv")
    rows = list(csv.DictReader(io.StringIO(download.value.path().read_text())))
    assert len(rows) == 80 and rows[10]["hypothetical_pct"] == "-10"
    assert not any(row["learned_pct"] or row["offset_pct"] for row in rows[:20])
    assert rows[-1]["nominal_hz"] == "25" and rows[-1]["layout"] == "one"
    for key, column in [
        ("last", "learned_pct"),
        ("offset", "offset_pct"),
        ("current", "stimulus_pct"),
    ]:
        page.click("#hm-tr-" + key)
        mm = 4 * (1 + float(rows[-1][column]) / 100)
        assert page.inner_text("#hm-tr-size") == f"{mm:.2f} mm"
    page.press("#hm-tr-seek", "Space")
    page.wait_for_function("document.querySelector('#hm-tr-seek').value !== '79'")
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    frozen = page.input_value("#hm-tr-seek")
    for w, h in [(540, 320), (390, 844), (1024, 700)]:
        page.set_viewport_size({"width": w, "height": h})
        assert page.locator("#hm-eye").evaluate("""e=>[e,...e.querySelectorAll('*')].every(v=>{
          const r=v.getBoundingClientRect();
          return !r.width || (r.left>=0 && r.right<=innerWidth+1 && r.top>=0 &&
           r.bottom<=innerHeight+1 && v.scrollWidth<=v.clientWidth+2);
        })""")
    assert page.input_value("#hm-tr-seek") == frozen
    page.click("#hm-eye-back")
    assert page.is_visible("#hm-eye-compare")
    page.keyboard.press("Escape")
    page.fill("#hm-input", "동공 4초 실험 0.5초에 +2.3%")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-eye-trial")
    assert page.input_value("#hm-tr-obs") == "2.3"
    page.keyboard.press("Escape")
    assert state() == before
    assert not errors and not requests


def test_home_standing_scrub_and_export_share_one_clock_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", lambda r: requests.append(r.url) if r.url.startswith("http") else None)

    def press(key):
        page.locator(f'#hm-root [data-hm="stance-{key}"]:visible').first.click()

    def state():
        return page.locator("#hm-root").evaluate("""({dataset:d})=>
            [d.minute,d.shown,d.actions,d.x,d.z,d.mode]""")

    before = state()
    page.fill("#hm-input", "서 있는 자세 보여줘")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-root[data-stance=true] #hm-stance[data-tick="0"]')
    assert page.is_visible("#hm-st-field")
    paper = page.locator("#hm-st-card .w-research-link")
    assert paper.is_visible() and paper.get_attribute("href") == "./research/standing.html"
    assert paper.get_attribute("rel") == "noopener noreferrer"
    assert page.is_disabled('[data-hm="stance-prev"]')
    page.click("#hm-st-chart")
    assert page.is_hidden("#hm-st-field")
    slider = page.locator("#hm-st-position")
    slider.evaluate("""e=>{
        e.value=135;e.dispatchEvent(new Event('input',{bubbles:true}))}""")
    assert page.inner_text("#hm-st-time") == "6.75 s"
    errors_mm = page.locator("#hm-st-error b").all_text_contents()
    assert errors_mm == ["0.08 mm", "0.74 mm"]
    press("next")
    assert slider.input_value() == "140"
    press("prev")
    press("speed")
    assert page.inner_text('[data-hm="stance-speed"]') == "0.25×"
    with page.expect_download() as dl:
        press("csv")
    assert dl.value.suggested_filename == "home-standing.csv"
    rows = list(csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8"))))
    assert len(rows) == 1201 and len(rows[0]) == 14
    assert float(rows[0]["issued_s"]) == -0.25
    assert float(rows[-1]["elapsed_s"]) == 60
    row = rows[int(slider.input_value())]
    assert float(row["elapsed_s"]) == 6.75
    assert float(row["issued_s"]) == 6.50
    assert [
        f"{float(row[k]):.2f} mm" for k in ("joint_error_mm", "axis_error_mm")
    ] == errors_mm
    scale = page.text_content("#hm-st-scale")
    for key, code, speed, observed in [
        ("eyes", "CR", "7.4", "7.4"),
        ("pad", "CF", "19.8", "19.4"),
        ("eyes", "OF", "14.7", "13.9"),
        ("pad", "OR", "6.6", "6.6"),
    ]:
        press(key)
        page.wait_for_selector(f'#hm-stance[data-condition="{code}"][data-tick="135"]')
        page.wait_for_function("v=>document.querySelector('#hm-st-speed').textContent===v", arg=speed)
        assert page.text_content("#hm-st-observed") == observed
        assert page.text_content("#hm-st-scale") == scale
        assert bool(page.get_attribute("#hm-st-trace", "d")) == (code != "OR")
        assert state() == before
    assert page.locator("#hm-st-error b").all_text_contents() == errors_mm
    press("play")
    page.wait_for_function("Number(document.querySelector('#hm-stance').dataset.tick)>136")
    press("play")
    slider.press("End")
    assert page.inner_text("#hm-st-time") == "60.00 s"
    assert page.is_disabled('[data-hm="stance-next"]')
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-stance", state="hidden")
    page.click('[data-hm="inside"]:visible')
    page.click("#hm-stance-from")
    page.wait_for_selector('#hm-stance[data-tick="0"]')
    assert page.is_hidden("#hm-organs")
    press("close")
    page.fill("#hm-input", "폼 패드 위에서 눈 감고 서 있어")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-stance[data-condition="CF"][data-tick="0"]')
    with page.expect_download() as dl:
        press("csv")
    assert dl.value.suggested_filename == "home-standing-CF.csv"
    rows = list(csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8"))))
    assert float(rows[135]["joint_error_mm"]) == pytest.approx(0.519932, abs=1e-6)
    press("close")
    page.fill("#hm-input", "평소 머리 속도 8 mm/s, 폼 패드 위에서 눈 감고 서 있어")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-stance[data-condition="CF"][data-tick="0"]')
    slider.evaluate("""e=>{
        e.value=135;e.dispatchEvent(new Event("input",{bubbles:true}))}""")
    assert page.locator("#hm-st-error b").all_text_contents() == ["0.57 mm", "2.59 mm"]
    press("profile")
    panel = page.locator("#hm-st-profile")
    assert panel.is_visible()
    assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight")
    base = page.locator("#hm-st-base")
    assert base.input_value() == "8"

    def speeds(estimate, actual):
        assert page.text_content('[data-hm="stance-task-CF"] b') == estimate
        page.wait_for_function("v=>document.querySelector('#hm-st-projected').textContent===v", arg=actual)
        assert page.locator("#hm-st-position").input_value() == "135"

    speeds("22.6", "21.8")
    with page.expect_download() as dl:
        press("csv")
    assert dl.value.suggested_filename == "home-standing-CF-regression.csv"
    rows = list(csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8"))))
    assert len(rows) == 1201 and len(rows[135]) == 21
    assert rows[135]["speed_model"] == "regression"
    assert float(rows[135]["baseline_mm_s"]) == 8
    assert float(rows[135]["clip_mean_mm_s"]) == pytest.approx(21.768985, abs=1e-6)
    assert float(rows[135]["model_speed_mm_s"]) == pytest.approx(22.630961, abs=1e-6)
    press("mode-ratio")
    speeds("23.4", "22.5")
    press("draw")
    speeds("14.7", "14.6")
    assert base.input_value() == "5.1"
    press("task-OR")
    speeds("14.7", "5.2")
    base.press("ArrowRight")
    assert base.input_value() == "5.2"
    page.keyboard.press("Escape")
    assert not panel.is_visible()
    assert page.text_content('[data-hm="stance-profile"]') == "5.2"
    press("profile")
    press("reset")
    press("done")
    assert page.locator("#hm-st-error b").all_text_contents() == errors_mm
    press("close")
    assert state() == before
    assert not errors and not requests


def test_home_shirt_uses_the_displayed_minutes_offline_and_rewinds(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def export():
        page.locator("#hm-shirt-details summary").click()
        with page.expect_download() as dl:
            press("shirt-save")
        page.locator("#hm-shirt-details summary").click()
        return dl.value.path().read_bytes()

    page.fill("#hm-input", "면 셔츠 수분 지도")
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-shirt[data-fabric="cotton"][data-at="0"]')
    assert page.is_hidden("#hm-shirt-map")
    assert float(page.get_attribute("#hm-shirt", "data-water")) == 0
    press("shirt-close")
    page.fill(
        "#hm-input", "실내 32도, 습도 50%, 풍속 0.2 m/s, 실내 자전거 100W 30분 타기"
    )
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    page.press("#hm-seek", "End")
    page.keyboard.press("g")
    page.wait_for_selector('#hm-shirt[data-at="30"]')
    page.select_option("#hm-shirt-pick", "10")
    page.wait_for_selector('#hm-shirt[data-site="mid_back_centre"]')
    cotton = float(page.get_attribute("#hm-shirt", "data-water"))
    press("shirt-polyester")
    poly = float(page.get_attribute("#hm-shirt", "data-water"))
    assert cotton > poly > 0
    assert page.locator("#hm-shirt").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    data = export()
    rows = list(csv.DictReader(io.StringIO(data.decode())))
    assert len(rows) == 62
    assert rows[-1]["fabric"] == "polyester"
    assert float(rows[-2]["retained_g"]) == pytest.approx(cotton, abs=1e-6)
    assert float(rows[-1]["retained_g"]) == pytest.approx(poly, abs=1e-6)
    assert page.inner_text("#hm-shirt-dense").startswith(
        f"{float(rows[-1]['mid_back_centre_g_m2']):.1f}"
    )
    assert rows[-1]["extra_sweat_g"] == rows[-2]["extra_sweat_g"]
    page.set_viewport_size({"width": 568, "height": 320})
    page.press("#hm-seek", "Home")
    page.wait_for_selector('#hm-shirt[data-at="0"]')
    assert float(page.get_attribute("#hm-shirt", "data-water")) == 0
    page.wait_for_function("""()=>{
        const shirt=document.querySelector('#hm-shirt').getBoundingClientRect();
        const bottom=document.querySelector('#hm-motion').getBoundingClientRect();
        return shirt.bottom < bottom.top;
    }""")
    page.press("#hm-seek", "End")
    page.wait_for_selector('#hm-shirt[data-at="30"]')
    assert export() == data
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-shirt", state="hidden")
    page.wait_for_selector(
        '#hm-root[data-minute="0"][data-actions="0"][data-paused=true]'
    )
    press("stop")
    page.wait_for_selector('#hm-root[data-minute="0"][data-busy=false]')


def test_home_cooling_preview_csv_replay_and_body_share_climate(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 625})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(key, where="#hm-root"):
        page.locator(f'{where} [data-hm="{key}"]:visible').first.click()

    def edit():
        press("time")
        page.locator("#hm-air-panel summary").click()

    def apply():
        page.locator("#hm-settings button[type=submit]").click()
        page.wait_for_selector("#hm-sheet", state="hidden")

    def capacity(where):
        return float(page.inner_text(where + " [data-heat=capacity] b").split()[0])

    edit()
    page.fill("#hm-temp", "28")
    page.fill("#hm-humidity", "65")
    page.fill("#hm-air", "0.1")
    page.check("#hm-thermal")
    section = "#hm-heat-preview"
    assert page.get_attribute(section + " .hm-balance", "data-over") == "true"
    still = capacity(section)
    page.fill("#hm-air", "2")
    assert page.get_attribute(section + " .hm-balance", "data-over") == "false"
    breeze = capacity(section)
    assert still < breeze
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    apply()
    page.wait_for_selector('#hm-root[data-air="2"][data-sweat=heat][data-minute="0"]')
    press("places")
    press("go-bike", "#hm-sheet")
    for k, v in [("amount", 100), ("rpm", 75), ("minutes", 20)]:
        page.fill("#hm-" + k, str(v))
    assert capacity("#hm-preview") == breeze
    page.check("#hm-manual")
    page.locator("#hm-use button[type=submit]").click()
    page.wait_for_selector("#hm-root[data-paused=true]")
    page.keyboard.press("o")
    page.press("#hm-seek", "End")
    page.wait_for_selector('#hm-organs[data-mode="2"][data-at="20"]')
    assert capacity("#hm-organ-cooling") == breeze
    assert "08:19" in page.inner_text("#hm-organ-cooling")
    press("freeze")
    page.wait_for_selector('#hm-root[data-actions="1"][data-busy=false]')
    page.keyboard.press("Escape")
    edit()
    page.fill("#hm-air", "0.1")
    apply()
    press("journal")
    with page.expect_download() as dl:
        press("save")
    rows = list(
        csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8-sig")))
    )
    assert all(
        r["room_humidity_pct"] == "65"
        and r["room_air_m_per_s"] == "2"
        and r["sweat_model"] == "heat"
        for r in rows[:20]
    )
    assert len(rows) == 21 and rows[-1]["room_air_m_per_s"] == ""
    assert abs(float(rows[19]["ceiling_W"]) - breeze) < 0.051
    assert float(rows[-1]["sweat_mL"]) > 0
    press("replay-0")
    page.wait_for_selector("#hm-root[data-stage=review]")
    page.keyboard.press("o")
    assert capacity("#hm-organ-cooling") == breeze
    press("stop")
    page.wait_for_selector('#hm-root[data-air="0.1"][data-busy=false]')
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 1380, "height": 900})
    press("body")
    press("apply")
    page.wait_for_selector("#hm-root", state="detached")
    page.locator("[data-w=edit-1]").click()
    assert page.input_value("#w-val-humidity") == "65"
    assert float(page.input_value("#w-val-air")) == 2


def test_home_pointing_previews_a_route_and_wall_controls_open_at_the_same_minute(
    staged_page,
):
    fallback, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page = fallback.context.browser.new_page(
        reduced_motion="reduce", viewport={"width": 1440, "height": 900}
    )
    if not page.evaluate("!!document.createElement('canvas').getContext('webgl2')"):
        page.close()
        pytest.skip("WebGL 2 is unavailable")
    page.set_default_timeout(48000)
    errors = []
    page.on("pageerror", errors.append)
    page.route(
        "**/*", lambda r: r.continue_() if r.request.url.startswith(base) else r.abort()
    )
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-lit=true][data-mode=follow]")
    page.keyboard.press("c")
    page.wait_for_selector("#hm-root[data-lit=true][data-mode=first]")
    page.context.set_offline(True)

    def position():
        return page.locator("#hm-root").evaluate(
            "e=>[e.dataset.x,e.dataset.z,e.dataset.minute,e.dataset.actions]"
        )

    def over(x, y, key):
        page.mouse.move(x, y)
        page.wait_for_selector(f'#hm-surface[data-over="{key}"]')

    origin = position()
    over(499, 463, "table")
    assert page.get_attribute("#hm-path-hint", "d")
    assert "2.6 m" in page.inner_text("#hm-hint")
    page.mouse.down()
    page.mouse.move(864, 595, steps=8)
    page.mouse.up()
    page.wait_for_selector("#hm-hint", state="hidden")
    # Wait for the turn to render. The first aim point lies on the unit.
    page.wait_for_function(
        "()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))"
    )
    over(877, 428, "climate")
    assert not page.get_attribute("#hm-path-hint", "d")
    page.mouse.click(877, 428)
    page.wait_for_selector("#hm-air-panel[open]")
    page.fill("#hm-temp", "28.5")
    page.fill("#hm-humidity", "65")
    page.fill("#hm-air", "2.5")
    page.locator("#hm-settings button[type=submit]").click()
    page.wait_for_selector("#hm-sheet", state="hidden")
    over(755, 558, "climate")
    assert "28.5" in page.inner_text("#hm-hint")
    page.mouse.click(755, 558)
    page.wait_for_selector("#hm-air-panel[open]")
    assert page.input_value("#hm-air") == "2.5"
    page.keyboard.press("Escape")
    page.locator(".hm-tools [data-hm=undo]").click()
    assert page.get_attribute("#hm-root", "data-air") == "1"
    assert position() == origin
    assert not errors
    page.close()


def test_home_clock_counts_idle_minutes_as_one_undoable_wait_and_pauses_during_input(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 625})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-rate="0"][data-mode=flat]')
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def minute():
        return int(page.get_attribute("#hm-root", "data-minute"))

    def tick_after(n):
        page.wait_for_function(
            "n=>Number(document.querySelector('#hm-root').dataset.minute)>n", arg=n
        )

    press("time")
    page.select_option("#hm-rate", "60")
    page.locator("#hm-settings button[type=submit]").click()
    page.wait_for_selector('#hm-root[data-rate="60"][data-ticking=true]')
    tick_after(1)
    page.locator("#hm-input").focus()
    page.wait_for_selector("#hm-root[data-ticking=false]")
    before = minute()
    page.keyboard.insert_text("물 한 잔")
    page.wait_for_timeout(1340)
    assert minute() == before
    press("journal")
    page.wait_for_selector("#hm-sheet:visible")
    with page.expect_download() as dl:
        press("checkpoint")
    data = json.loads(dl.value.path().read_text())
    assert data["visits"] == [["wait", before, 22, None, None]]
    assert "rate" not in data and "물 한 잔" not in json.dumps(data, ensure_ascii=False)
    press("back")
    tick_after(before)
    page.keyboard.press("p")
    page.wait_for_selector('#hm-root[data-rate="0"][data-actions="1"]')
    assert page.get_attribute("#hm-flow", "aria-pressed") == "false"
    assert page.locator(".hm-top").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("undo")
    page.wait_for_selector('#hm-root[data-minute="0"][data-actions="0"]')
    press("flow")
    page.wait_for_selector('#hm-root[data-rate="60"]')
    tick_after(0)
    press("undo")
    page.wait_for_selector('#hm-root[data-minute="0"][data-actions="0"][data-rate="0"]')


def test_home_fridge_preserves_a_mixed_meal_while_switching_to_water_offline(
    staged_page,
):
    import json

    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    page.fill("#hm-input", "냉장고 열어 줘")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-use[data-kind=meal]")
    submit = page.locator("#hm-use button[type=submit]")
    assert submit.is_disabled()
    assert page.is_hidden("#hm-shelves")
    page.select_option("#hm-food", "gimbap")
    press("food-add")
    page.select_option("#hm-food", "egg")
    page.fill("#hm-amount", "")
    assert submit.is_disabled()
    page.fill("#hm-amount", "1")
    press("food-more")
    press("food-add")
    page.select_option("#hm-food", "juice")
    assert page.input_value("#hm-minutes") == "25"
    assert "530 g" in page.inner_text("#hm-recipe")
    page.fill("#hm-minutes", "18")
    page.check("#hm-manual")
    press("mode-water")
    page.fill("#hm-amount", "370")
    press("mode-meal")
    assert "13.9 g" in page.inner_text("#hm-recipe")
    assert page.input_value("#hm-minutes") == "18"
    assert page.is_checked("#hm-manual")
    assert page.evaluate(
        "()=>{const s=document.querySelector('#hm-sheet');return s.clientWidth===s.scrollWidth}"
    )
    submit.click()
    page.wait_for_selector("#hm-root[data-paused=true]")
    page.locator("#hm-seek").evaluate(
        "(e)=>{e.value=540;e.dispatchEvent(new Event('input',{bubbles:true}))}"
    )
    assert "265 g" in page.inner_text("#hm-taken")
    press("until")
    page.wait_for_selector('#hm-root[data-minute="9"][data-events="1"]')
    press("journal")
    with page.expect_download() as file:
        press("checkpoint")
    event = json.loads(file.value.path().read_bytes())["visits"][-1][-1]
    assert event["duration"] == 9 and event["amount"] == 33.15
    assert event["offer"]["items"] == [
        {"id": "gimbap", "grams": 230},
        {"id": "egg", "grams": 100},
        {"id": "juice", "grams": 200},
    ]


def test_home_table_pickup_is_interrupted_before_eating_and_resumes_paused(staged_page):
    import json

    page, base, hold, _ = staged_page
    for released in hold.values():
        released.clear()
    page.set_viewport_size({"width": 390, "height": 820})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def command(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def walk():
        page.wait_for_selector('#hm-root[data-carrying="2"][data-stage=walking]')
        assert float(page.get_attribute("#hm-root", "data-tray-grams")) > 0
        page.keyboard.press("Space")
        page.wait_for_selector("#hm-root[data-stage=walking][data-paused=true]")
        assert page.is_hidden("#hm-slider")
        assert page.get_attribute("#hm-root", "data-events") == "0"
        assert page.get_attribute("#hm-root", "data-target") == "table"

    command("냉장고 열기")
    page.wait_for_selector("#hm-use")
    assert page.is_disabled("#hm-serve")
    page.select_option("#hm-food", "apple")
    press("food-add")
    page.select_option("#hm-food", "milk")
    press("serve")
    walk()
    press("stop")
    page.wait_for_selector(
        '#hm-root[data-busy=false][data-events="0"][data-carrying="0"]'
    )
    command("냉장고에서 김밥 한 줄과 달걀 두 개 꺼내서 식탁에서 먹고 한 시간 뒤 소변")
    page.wait_for_selector("[data-hm=run]")
    assert "냉장고 → 식탁" in page.inner_text("#hm-content")
    page.check("#hm-manual")
    press("run")
    walk()
    press("freeze")
    for minute in [0, 15, 75]:
        page.wait_for_selector(
            f'#hm-root[data-paused=true][data-stage=action][data-minute="{minute}"]'
        )
        page.press("#hm-seek", "End")
        press("freeze")
    page.wait_for_selector(
        '#hm-root[data-minute="76"][data-actions="3"][data-busy=false]'
    )
    press("journal")
    with page.expect_download() as file:
        press("checkpoint")
    saved = json.loads(file.value.path().read_bytes())
    assert [x[0] for x in saved["visits"]] == ["table", "sofa", "toilet"]
    meal = saved["visits"][0][-1]
    assert meal["amount"] == 47.3 and meal["duration"] == 15
    assert saved["metres"] > 7


def test_home_sound_requires_apply_and_stops_on_exit_without_changing_saved_inputs(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    if not page.evaluate("!!window.AudioContext"):
        pytest.skip("Web Audio is unavailable")
    page.add_init_script("""{
      const Base = window.AudioContext;
      window.mixers = [];
      window.AudioContext = class extends Base {
        constructor(options) {
          super(options);
          window.mixers.push(this);
          this.loops = 0;
        }
        createBufferSource(){
          const node = super.createBufferSource();
          const start = node.start.bind(node);
          node.start = (...args) => {
            if(node.loop && node.buffer.numberOfChannels === 2)this.loops++;
            return start(...args);
          };
          return node;
        }
      };
    }""")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def checkpoint():
        with page.expect_download() as dl:
            press("checkpoint")
        return dl.value.path().read_bytes()

    def apply():
        page.locator("#hm-settings button[type=submit]").click()
        page.wait_for_selector("#hm-sheet", state="hidden")

    press("time")
    before = checkpoint()
    volume = page.locator("#hm-volume")
    assert volume.input_value() == "0"
    volume.press("ArrowRight")
    assert page.inner_text("#hm-volume-label") == "5%"
    press("back")
    assert page.evaluate("mixers.length") == 0
    press("time")
    assert volume.input_value() == "0"
    volume.press("ArrowRight")
    apply()
    page.wait_for_function("mixers.length===1")
    press("time")
    assert checkpoint() == before
    page.check('#hm-sky [value="rain"]')
    apply()
    page.wait_for_function("mixers[0].loops>=1")
    press("time")
    first = checkpoint()
    assert "volume" not in json.loads(first)
    volume.press("Home")
    apply()
    page.wait_for_function("mixers[0].state==='closed'")
    press("time")
    assert checkpoint() == first
    volume.press("ArrowRight")
    apply()
    page.wait_for_function("mixers.length===2")
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-root", state="detached")
    page.wait_for_function("mixers[1].state==='closed'")


def test_home_compares_two_future_routes_without_changing_the_clock(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 640})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def route(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-compare:not([open]) > summary")
        page.click("#hm-compare > summary")
        page.wait_for_selector("#hm-probe")

    def preview():
        with page.expect_download() as data:
            page.click("#hm-compare .hm-export")
        assert data.value.suggested_filename == "hypothetical.hwm-compare.csv"
        return list(
            csv.DictReader(io.StringIO(data.value.path().read_text(encoding="utf-8")))
        )

    def cursor():
        return int(page.get_attribute("#hm-compare", "data-at"))

    route("냉장고에서 김밥 한 줄과 달걀 두 개 꺼내서 식탁에서 먹고 한 시간 뒤 소변")
    assert cursor() == 75 and page.input_value("#hm-signal") == "glucose"
    assert page.locator("svg.hm-duet polyline").count() == 2
    a = preview()
    assert len(a) == 121 and a[75]["b_replaces"] == "meal"
    assert a[75]["a_simulated_void_mgDl"] and a[75]["b_simulated_void_mgDl"]
    assert sum(bool(r["a_cgm_mg_per_dL"]) for r in a) == 24
    assert a[0]["sensor_model_or_reason"].startswith("82e99a66")
    assert float(a[75]["a_glucose_mg_per_dL"]) > float(a[75]["b_glucose_mg_per_dL"])
    page.click("#hm-compare .hm-alternate")
    assert cursor() == 75 and page.input_value("#hm-signal") == "cgm"
    assert page.inner_text(".hm-pair").count("±") == 2
    page.press("#hm-probe", "ArrowRight")
    assert cursor() == 80
    page.click("#hm-compare .hm-urine button")
    assert cursor() == 75
    page.select_option("#hm-skip", "2")
    assert cursor() == 75 and page.input_value("#hm-signal") == "bladder"
    assert "배뇨 안 함" in page.inner_text(".hm-urine")
    assert not page.locator(".hm-alternate").count()
    b = preview()
    assert b[75]["a_simulated_void_ml"] == a[75]["a_simulated_void_ml"]
    assert b[75]["b_simulated_void_ml"] == ""
    assert page.evaluate(
        "()=>{const s=document.querySelector('#hm-sheet');return s.clientWidth===s.scrollWidth}"
    )
    page.click("#hm-sheet [data-hm=back]")
    route("초코파이 한 상자 먹고 한 시간 뒤 소변")
    assert cursor() == 80 and page.is_visible(".hm-limit")
    assert not page.locator("#hm-signal option[value=cgm]").count()
    assert preview()[80]["sensor_model_or_reason"] == "dose"
    page.click("#hm-sheet [data-hm=back]")
    assert page.locator('#hm-root[data-minute="0"][data-actions="0"]').count()
    route("식탁")
    page.check("#hm-manual")
    page.select_option("#hm-signal", "gut")
    page.press("#hm-probe", "ArrowRight")
    before = cursor()
    page.fill("#hm-amount", "")
    assert page.is_hidden("#hm-compare")
    page.fill("#hm-amount", "2")
    assert page.input_value("#hm-signal") == "gut" and cursor() == before
    assert page.is_checked("#hm-manual")
    page.click("#hm-use button[type=submit]")
    page.wait_for_selector("#hm-root[data-paused=true]")
    page.click("#hm-root [data-hm=stop]")
    page.wait_for_selector(
        '#hm-root[data-stage=idle][data-minute="0"][data-actions="0"]'
    )


def test_home_room_prompt_previews_chained_changes_then_undoes_them(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 630})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def submit(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-room-preview")
        assert page.locator("#hm-sheet").evaluate("e=>e.clientWidth===e.scrollWidth")

    def state():
        return (
            page.inner_text("#hm-clock"),
            page.inner_text("#hm-deg"),
            page.locator("#hm-root").evaluate(
                "e=>[e.dataset.minute,e.dataset.actions,e.dataset.sky,e.dataset.lights,e.dataset.humidity,e.dataset.air]"
            ),
        )

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    origin = state()
    cmd = "저녁 여덟 시 반, 비 오게 하고 실내 25도 습도 65%, 바람 0.7m/s, 조명 켜고 김밥 한 줄 먹고 한 시간 뒤 소변"
    submit(cmd)
    assert page.locator('#hm-room-preview [data-diff="true"]').count() == 6
    page.click("#hm-compare > summary")
    page.wait_for_selector("#hm-signal")
    assert "21:40" in page.inner_text(".hm-urine")
    assert state() == origin
    press("back")
    assert state() == origin
    submit(cmd)
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-paused=true][data-stage=action]")
    applied = ("20:30", "25°C", ["0", "0", "rain", "on", "65", "0.7"])
    assert state() == applied
    press("stop")
    page.wait_for_selector("#hm-root[data-stage=idle]")
    assert state() == applied
    press("undo")
    assert state() == origin
    submit("20:30, 조명 켜고 실내 온도 28도")
    press("run")
    submit("20:54까지, 온도 2도 내려 줘")
    assert "24분" in page.inner_text("#hm-room-preview")
    press("run")
    assert state()[:2] == ("20:54", "26°C")
    submit("새벽 1시, 조명 끄고 습도 73%")
    assert "+1" in page.inner_text("#hm-room-preview")
    press("run")
    assert state()[2] == ["270", "3", "clear", "off", "73", "1"]
    press("journal")
    with page.expect_download() as data:
        press("checkpoint")
    visits = json.loads(data.value.path().read_bytes())["visits"]
    assert [r[:3] for r in visits] == [
        ["wait", 24, 28],
        ["wait", 240, 26],
        ["wait", 6, 26],
    ]
    press("back")
    press("undo")
    assert state()[:2] == ("20:54", "26°C")
    page.fill("#hm-input", "에어컨")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-air-panel[open]")
    assert page.input_value("#hm-temp") == "26"


def test_home_wash_visit_is_timed_and_keeps_tap_water_out_of_the_body(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 360, "height": 760})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors = []
    page.on("pageerror", errors.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    page.fill("#hm-input", "세면대로 가기")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-use[data-kind=wash]")
    assert page.input_value("#hm-minutes") == "1"
    assert "2.0 MET" in page.inner_text("#hm-use")
    press("min-3")
    page.click("#hm-compare>summary")
    page.wait_for_selector("#hm-signal")
    assert page.input_value("#hm-signal") == "energy"
    assert page.input_value("#hm-probe") == "3"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    page.check("#hm-manual")
    page.click("#hm-use button[type=submit]")
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="0"]')
    press("later")
    page.wait_for_selector('#hm-root[data-paused=true][data-shown="1"]')
    energy = "#hm-vitals [data-signal=energy]"
    assert "0.5" in page.inner_text(energy)
    press("until")
    page.wait_for_selector(
        '#hm-root[data-actions="1"][data-minute="1"][data-busy=false]'
    )
    press("journal")
    with page.expect_download() as saved:
        press("checkpoint")
    visits = json.loads(saved.value.path().read_text())["visits"]
    assert len(visits) == 1
    assert visits[0][0] == "basin"
    assert visits[0][-1] == {"kind": "wash", "amount": 2, "duration": 1, "at": 0}
    press("back")
    press("body")
    press("apply")
    page.wait_for_selector("#hm-root", state="detached")
    page.set_viewport_size({"width": 1380, "height": 880})
    page.locator("[data-w=edit-0]").click()
    assert "손 씻기" in page.inner_text("[data-w=edit-0]")
    assert page.locator(".w-fields #w-val-amount").count() == 0
    assert page.get_attribute("#w-val-duration", "max") == "5"
    page.fill("#w-val-duration", "4")
    page.wait_for_function(
        "document.querySelector('[data-w=edit-0]').innerText.includes('4분')"
    )
    assert not errors


def test_home_goals_replan_deadlines_and_compare_the_offline_run(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def command(words):
        page.fill("#hm-input", words)
        page.press("#hm-input", "Enter")
        page.wait_for_selector("#hm-tasks")

    def visits():
        return page.locator("#hm-task-preview li").evaluate_all(
            "rows=>rows.map(el=>el.dataset.job)"
        )

    command("비 오고 실내 36도, 집안 목표 라면 35도까지 식혀 먹기")
    run = page.locator("[data-hm=task-run]")
    assert run.is_disabled()
    assert not visits()
    press("back")
    root = page.locator("#hm-root")
    assert root.get_attribute("data-sky") == "clear"
    assert root.get_attribute("data-minute") == "0"
    command("집안 목표 40분 안에 라면, 자전거 10분, 물 250mL, 설거지")
    assert run.is_disabled()
    press("task-extend")
    assert page.input_value("#hm-task-minutes") == "48"
    assert run.is_enabled()
    assert visits() == ["cook", "bike", "drink", "serve", "tidy"]
    press("task-other")
    assert page.input_value("#hm-task-minutes") == "64"
    assert page.input_value("#hm-task-lid") == "on"
    assert "cool" in visits()
    assert root.get_attribute("data-actions") == "0"
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    press("back")
    command("home goals: ramen, dishes, bike 10 min and water 250 mL within 55 min")
    page.locator("#hm-task-extras summary").click()
    page.fill("#hm-task-bladder", "40")
    assert run.is_disabled()
    page.fill("#hm-task-bladder", "120")
    expected = ["cook", "bike", "drink", "serve", "tidy", "bladder", "hands"]
    assert visits() == expected
    assert run.is_enabled()
    press("task-tour")
    page.wait_for_selector('#hm-journey[data-at="0"]')
    press("journey-stop-3")
    page.wait_for_selector('#hm-journey[data-stop="3"]')
    assert "275 / 550 g" in page.inner_text("#hm-journey-readout")
    assert page.inner_text("#hm-journey-time") == "08:32:30"
    assert "41.9 °C" in page.inner_text("#hm-journey-readout")
    press("journey-stop-5")
    page.wait_for_selector('#hm-journey[data-at="48"]')
    midway = page.inner_text("#hm-journey-readout")
    assert "배출 누계 78.2 mL" in midway
    assert "총량 약 151 mL" in midway
    assert "포도당 2.87 mg" in midway
    assert page.locator("#hm-journey").evaluate("el=>el.scrollWidth<=el.clientWidth")
    press("journey-back")
    assert page.input_value("#hm-task-bladder") == "120"
    assert root.get_attribute("data-actions") == "0"
    press("task-run")
    page.wait_for_selector("#hm-tasks-done", timeout=60000)
    assert root.get_attribute("data-minute") == "50"
    assert root.get_attribute("data-used-plates") == "0"
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    with page.expect_download() as exported:
        press("live-save")
    rows = list(csv.DictReader(io.StringIO(exported.value.path().read_text())))
    assert [r["visit"] for r in rows] == expected
    assert float(rows[3]["start_temp_c"]) <= 65
    for r in rows:
        assert r["forecast_end_minute"] == r["run_end_minute"] == "50"
        for key in ["glucose_mg_dl", "active_kcal", "bladder_ml", "co2_ppm", "day_fluid_change_ml"]:
            assert r["forecast_final_" + key] == r["run_final_" + key]
    press("live-journal")
    press("live-log")
    assert page.is_visible("#hm-tasks-done")
    press("back")
    press("undo")
    press("journal")
    assert not page.is_visible("[data-hm=live-log]")
    assert not errors and not requests


def test_home_journey_scrubs_a_conditional_meal_then_matches_the_run_offline(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def download(key):
        with page.expect_download() as dl:
            press(key)
        return dl.value.path().read_bytes()

    def checkpoint():
        press("time")
        data = download("checkpoint")
        press("back")
        return data

    def command():
        page.fill(
            "#hm-input",
            "초코파이 한 상자를 먹다가 혈당이 95를 넘으면 그만 먹고 한 시간 뒤 소변",
        )
        page.press("#hm-input", "Enter")
        page.wait_for_selector("[data-hm=task-tour]")

    before = checkpoint()
    command()
    press("task-tour")
    tour = page.locator("#hm-journey")
    page.wait_for_selector('#hm-journey[data-at="0"]')
    assert tour.evaluate("el=>el.scrollWidth<=el.clientWidth")
    press("journey-stop-0")
    page.wait_for_selector('#hm-journey[data-at="5"]')
    assert "117 / 468 g" in page.inner_text("#hm-journey-readout")
    press("journey-later")
    page.wait_for_selector('#hm-journey[data-at="6"]')
    press("journey-earlier")
    page.wait_for_selector('#hm-journey[data-at="5"]')
    page.press("#hm-journey-seek", "End")
    page.wait_for_selector('#hm-journey[data-at="71"]')
    assert "0.00466% w/v" in page.inner_text("#hm-journey-readout")
    forecast = download("journey-csv")
    rows = list(csv.DictReader(io.StringIO(forecast.decode())))
    assert len(rows) == 72
    assert [int(r["simulated_minute"]) for r in rows if r["kind"]] == [0, 10, 70]
    peak = max(range(72), key=lambda i: float(rows[i]["glucose_mg_per_dL"]))
    tour.locator('[data-key="glucose"] button').click()
    page.wait_for_selector(f'#hm-journey[data-at="{peak}"]')
    page.set_viewport_size({"width": 568, "height": 320})
    press("journey-stop-1")
    page.wait_for_selector('#hm-journey[data-stop="1"]')
    assert tour.evaluate("el=>el.scrollHeight<=el.clientHeight")
    press("journey-speed")
    press("journey-play")
    page.wait_for_selector('#hm-journey[data-playing="true"]')
    page.keyboard.press("Escape")
    page.wait_for_selector("#hm-journey", state="detached")
    assert page.locator("[data-hm=task-tour]").evaluate(
        "el=>el===document.activeElement"
    )
    press("back")
    assert checkpoint() == before
    command()
    press("run")
    page.wait_for_selector('#hm-root[data-minute="71"][data-busy=false]', timeout=60000)
    press("journal")
    assert download("save") == forecast
    assert not requests and not errors


def test_home_can_change_course_at_a_half_meal_and_apply_only_the_reviewed_choice(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def download(key):
        with page.expect_download() as dl:
            press(key)
        return dl.value.path().read_bytes()

    def checkpoint():
        press("time")
        data = download("checkpoint")
        press("back")
        return data

    def branch(action):
        press("journey-branch-" + action)

    def choose():
        page.fill("#hm-input", "초코파이 한 상자 먹고 한 시간 뒤 소변")
        page.press("#hm-input", "Enter")
        press("task-tour")
        press("journey-stop-0")
        page.wait_for_selector('#hm-journey[data-at="10"]')
        press("journey-branch")
        assert "234 g" in page.inner_text("#hm-branch")
        assert "84 g" in page.inner_text("#hm-branch")

    def run_text(words):
        page.fill("#hm-branch-input", words)
        page.press("#hm-branch-input", "Enter")
        page.wait_for_selector('#hm-journey[data-branch="compare"]')

    before = checkpoint()
    choose()
    alt = "물 250mL 마시고 한 시간 뒤 소변"
    run_text(alt)
    box = page.locator("#hm-branch")
    assert box.evaluate("e=>e.scrollWidth<=e.clientWidth")
    assert box.get_attribute("data-side") == "B"
    samples = box.locator(".hm-br-voids button")
    assert samples.count() == 2
    for sample in samples.all():
        assert sample.evaluate("e=>e.scrollWidth<=e.clientWidth")
        assert " mg · " in sample.get_attribute("aria-label")
        assert " mg/dL" in sample.inner_text()
        assert "% w/v" in sample.inner_text()
    assert page.locator("#hm-branch-metric option").count() == 30
    for metric in ("roomPM", "inspiredPM"):
        page.select_option("#hm-branch-metric", metric)
        assert "µg" in page.inner_text("#hm-branch-unit")
    assert page.inner_text("#hm-branch-time") == "08:51"
    branch("A")
    assert box.get_attribute("data-side") == "A"
    assert page.inner_text("#hm-branch-time") == "08:51"
    box.locator("summary").click()
    page.wait_for_selector("#hm-branch-values[open] tbody")
    assert box.locator("tbody tr").count() == 30
    assert box.evaluate("e=>e.clientWidth>=e.scrollWidth")
    branch("signal-glucoseLoss")
    assert page.input_value("#hm-branch-metric") == "glucoseLoss"
    assert page.inner_text("#hm-branch-time") == "08:51"
    page.select_option("#hm-branch-metric", "bladder")
    page.press("#hm-branch-seek", "End")
    assert box.get_attribute("data-at") == "81"
    branch("void-1-70")
    assert box.get_attribute("data-side") == "B"
    assert box.get_attribute("data-at") == "70"
    branch("next")
    assert "비교용 대기" in box.inner_text()
    trial = download("journey-csv")
    assert alt.encode() not in trial
    branch("edit")
    page.fill("#hm-branch-input", "80분 쉬고 같은 시각에 소변")
    branch("compare")
    page.wait_for_selector("#hm-branch-message:has-text('시각이 지납니다')")
    branch("return")
    assert page.inner_text("#hm-branch-text") == alt
    assert trial == download("journey-csv")
    page.keyboard.press("Escape")
    page.wait_for_selector('#hm-journey[data-at="10"]:not([data-branch])')
    assert page.locator('[data-hm="journey-branch"]').evaluate(
        "e=>e===document.activeElement"
    )
    press("journey-back")
    press("back")
    assert checkpoint() == before

    choose()
    run_text("물 250mL 마시고 A와 같은 시각에 소변")
    page.set_viewport_size({"width": 568, "height": 320})
    assert box.evaluate("e=>e.scrollWidth<=e.clientWidth")
    paired = list(csv.DictReader(io.StringIO(download("journey-csv").decode())))
    assert len(paired) == 72
    assert all(row["b_after_plan"] == "0" for row in paired)
    assert paired[-2]["local_time"] == "09:20"
    assert float(paired[-2]["a_void_glucose_mg_dl"]) > float(
        paired[-2]["b_void_glucose_mg_dl"]
    )
    branch("review")
    assert "09:20" in box.inner_text()
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    branch("run")
    page.wait_for_selector('#hm-root[data-minute="81"][data-busy=false]', timeout=60000)
    assert page.get_attribute("#hm-root", "data-plates") == "1"
    press("journal")
    actual = list(csv.DictReader(io.StringIO(download("save").decode())))
    assert len(actual) == 82
    assert [r["location"] for r in actual if r["kind"]] == [
        "table",
        "sink",
        "sofa",
        "toilet",
    ]
    columns = [k for k in actual[0] if "b_" + k in paired[0]]
    assert len(columns) >= 32
    for row, projected in zip(actual[10:], paired, strict=True):
        assert all(projected["b_" + k] == row[k] for k in columns)
    press("back")
    for minute in (80, 11, 10, 0):
        press("undo")
        assert page.get_attribute("#hm-root", "data-minute") == str(minute)
    assert checkpoint() == before
    assert not requests and not errors


def test_home_hob_cooks_cools_and_plates_one_bowl_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def command(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")

    def expect(at, state):
        page.wait_for_selector(
            f'#hm-root[data-busy=false][data-minute="{at}"][data-pot="{state}"]'
        )

    command("인덕션")
    graph = page.locator("#hm-kettle")
    assert graph.get_attribute("data-time") == "183.651"
    page.check("#hm-hob-cover")
    assert float(graph.get_attribute("data-time")) < 180
    page.select_option("#hm-hob-dish", "water")
    assert not page.is_visible("[data-hm=cook-serve]")
    page.fill("#hm-hob-fill", "3000")
    assert graph.count() == 0
    page.fill("#hm-hob-fill", "800")
    assert float(graph.get_attribute("data-wh")) > 0
    assert page.locator("#hm-sheet").evaluate("el=>el.scrollWidth<=el.clientWidth")
    page.select_option("#hm-hob-dish", "ramyeon")
    page.uncheck("#hm-hob-cover")
    page.check("#hm-manual")
    press("cook-serve")
    assert page.is_checked("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-paused=true]")
    page.locator("#hm-seek").evaluate(
        """e=>{e.value=290;e.dispatchEvent(new Event('input',{bubbles:true}))}"""
    )
    assert "100.0 °C" in page.inner_text("#hm-going")
    assert "12.6 g" in page.inner_text("#hm-going")
    assert page.inner_text("#hm-elapsed") == "4:50 / 8:00"
    press("until")
    expect(4, "stopped")
    press("journal")
    assert not page.is_visible("[data-hm=serve-hob]")
    press("back")
    press("undo")
    expect(0, "empty")
    command("라면 끓이고 15분 쉬기")
    press("run")
    expect(23, "ready")
    press("journal")
    press("serve-hob")
    press("run")
    expect(48, "empty")
    assert page.get_attribute("#hm-root", "data-used-plates") == "1"
    press("journal")
    with page.expect_download() as exported:
        press("save")
    rows = list(
        csv.DictReader(
            io.StringIO(exported.value.path().read_text(encoding="utf-8-sig"))
        )
    )
    assert rows[4]["hob_phase"] == "simmer"
    assert rows[8]["hob_water_g"] == "448.2500"
    assert 22 < float(rows[23]["hob_temperature_c"]) < float(rows[8]["hob_temperature_c"])
    assert rows[23]["plated_from_hob"] == "1"
    assert not rows[24]["hob_contents"]
    assert float(rows[-1]["hob_vapour_still_indoors_g"]) < float(rows[8]["hob_vapour_still_indoors_g"])
    assert not errors and not requests


def test_home_bowl_keeps_its_mass_and_temperature_when_reopened(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def wait(at, plates):
        page.wait_for_selector(
            f'#hm-root[data-minute="{at}"][data-plates="{plates}"][data-busy=false]',
            timeout=60000,
        )

    def say(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        page.locator("#hm-manual").uncheck()
        press("run")

    def inspect(seconds, left, temperature):
        page.wait_for_selector("#hm-root[data-paused=true]")
        page.locator("#hm-seek").evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}",
            seconds,
        )
        assert page.get_attribute("#hm-serving", "data-left") == f"{left:.4f}"
        assert f"{temperature} °C" in page.inner_text("#hm-going")

    say("라면 끓이고 12분 쉬기")
    wait(20, 0)
    press("journal")
    press("serve-hob")
    page.check("#hm-manual")
    press("run")
    inspect(0, 550, 64.5)
    press("bite-next")
    assert page.get_attribute("#hm-serving", "data-left") == "517.6471"
    press("bite-prev")
    assert page.get_attribute("#hm-serving", "data-left") == "550.0000"
    inspect(750, 275, 41.9)
    inspect(300, 440, 54.9)
    press("until")
    wait(25, 1)
    say("실내 28도, 풍속 0.2m/s, 15분 쉬기")
    wait(40, 1)
    press("journal")
    card = page.locator(".hm-cooling")
    card.locator("summary").click()
    assert card.get_attribute("data-left") == "440"
    assert card.get_attribute("data-elapsed") == "20"
    assert "59.6 °C" in card.inner_text() and "49.0 kJ" in card.inner_text()
    assert "41.7 °C" in page.inner_text("#hm-leftovers")
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("resume-20")
    press("task-tour")
    press("journey-stop-0")
    page.wait_for_selector('#hm-journey[data-at="50"]')
    assert "35.7 °C" in page.inner_text("#hm-journey-readout")
    with page.expect_download() as dl:
        press("journey-csv")
    forecast = dl.value.path().read_bytes()
    press("journey-back")
    page.check("#hm-manual")
    press("run")
    inspect(0, 440, 41.7)
    inspect(600, 220, 35.7)
    page.press("#hm-seek", "End")
    press("freeze")
    wait(60, 0)
    press("journal")
    with page.expect_download() as actual:
        press("save")
    assert forecast == actual.value.path().read_bytes()
    rows = list(csv.DictReader(io.StringIO(forecast.decode("utf-8-sig"))))
    assert rows[25]["bowl_remaining_g"] == rows[40]["bowl_remaining_g"] == "440.0000"
    assert rows[40]["bowl_origin_minute"] == rows[40]["continued_from_minute"] == "20"
    assert rows[60]["bowl_remaining_g"] == "0.0000"
    assert rows[60]["bowl_temperature_c"] == ""
    assert rows[60]["bowl_mean_eaten_c"] == "40.5437"
    assert not errors and not requests


def test_home_dishwashing_replays_and_commits_only_the_time_kept(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def submit(text):
        page.fill("#hm-input", text)
        page.press("#hm-input", "Enter")
        press("run")

    def expect(at, shown, left, count=1):
        page.wait_for_selector(
            f'#hm-root[data-minute="{at}"][data-shown="{shown}"][data-washing-left="{left}"][data-used-plates="{count}"]'
        )

    page.fill(
        "#hm-input",
        "사과 한 개 먹고 10분 설거지하다가 심박수가 75를 넘으면 멈추고 5분 쉬기",
    )
    page.press("#hm-input", "Enter")
    page.wait_for_selector('#hm-cut[data-minutes="2"]')
    assert "3 → 1분" in page.inner_text("#hm-cut")
    page.fill("#hm-limit", "74")
    assert page.get_attribute("#hm-cut", "data-minutes") == "1"
    page.fill("#hm-limit", "80")
    assert page.locator("#hm-cut").count() == 0
    assert page.is_disabled("#hm-sheet [data-hm=run]")
    press("back")
    expect(0, 0, 0, 0)
    submit("사과 한 개 먹고 싱크대로 가기")
    page.wait_for_selector("#hm-use[data-kind=water]")
    expect(10, 10, 3)
    press("mode-dishes")
    page.wait_for_selector("#hm-use[data-kind=dishes]")
    assert page.input_value("#hm-minutes") == "3"
    assert "2.0 MET" in page.inner_text("#hm-use")
    press("min-5")
    page.click("#hm-compare>summary")
    assert page.input_value("#hm-signal") == "energy"
    assert page.input_value("#hm-probe") == "5"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.check("#hm-manual")
    page.click("#hm-use button[type=submit]")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    press("later")
    expect(10, 11, 2)
    page.press("#hm-seek", "End")
    expect(10, 15, 0, 0)
    page.press("#hm-seek", "Home")
    press("later")
    press("until")
    expect(11, 11, 2)
    press("journal")
    with page.expect_download() as saved:
        press("checkpoint")
    visits = json.loads(saved.value.path().read_text())["visits"]
    assert visits[-1][0] == "sink" and len(visits) == 2
    assert visits[-1][-1] == {"kind": "dishes", "at": 10, "duration": 1, "amount": 2}
    with page.expect_download() as exported:
        press("save")
    rows = list(
        csv.DictReader(
            io.StringIO(exported.value.path().read_text(encoding="utf-8-sig"))
        )
    )
    assert rows[9]["used_table_plates"] == "0"
    assert rows[10]["kind"] == "dishes"
    assert rows[10]["dishwashing_left_min"] == "3"
    assert rows[11]["dishwashing_left_min"] == "2"
    press("replay-1")
    page.press("#hm-seek", "Home")
    expect(11, 10, 3)
    page.press("#hm-seek", "End")
    expect(11, 11, 2)
    press("stop")
    press("undo")
    expect(10, 10, 3)
    submit("wash the dishes for 3 minutes")
    expect(13, 13, 0, 0)
    press("body")
    press("apply")
    page.wait_for_selector("#hm-root", state="detached")
    page.set_viewport_size({"width": 1380, "height": 880})
    page.locator("[data-w=edit-1]").click()
    assert "설거지" in page.inner_text("[data-w=edit-1]")
    assert page.locator(".w-fields #w-val-amount").count() == 0
    assert page.get_attribute("#w-val-duration", "max") == "30"
    assert not errors and not requests


def test_home_typing_and_undo_on_a_manual_desk_visit(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 360, "height": 760})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    page.fill("#hm-input", "책상에서 10분 타이핑해")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector('#hm-root[data-stage=action][data-paused="true"]')
    assert "타이핑" in page.inner_text("#hm-motion")
    assert page.get_attribute("#hm-seek", "max") == "600"
    page.press("#hm-seek", "t")
    keys = page.locator("#hm-keys")
    keys.wait_for()
    assert keys.get_attribute("data-pace") == "usual"
    assert page.locator("#hm-key-map [data-cap]").count() == 61
    press("key-edit")
    page.fill("#hm-key-input", "<bad>")
    page.press("#hm-key-input", "Enter")
    assert "1~32" in page.inner_text("#hm-key-error")
    page.fill("#hm-key-input", "씻고 물 250mL")
    page.press("#hm-key-input", "Space")
    assert page.input_value("#hm-key-input").endswith(" ")
    page.fill("#hm-key-input", "씻고 물 250mL 마시기")
    press("key-send")
    assert page.input_value("#hm-input") == "씻고 물 250mL 마시기"
    press("key-next")
    assert page.inner_text("#hm-key-typed") == "ㅆ"
    assert page.locator("#hm-key-map [data-on]").count() == 2
    assert keys.get_attribute("data-depth") == "3.000"
    page.select_option("#hm-key-pace", "fast")
    assert keys.get_attribute("data-held") == "2"
    assert page.inner_text("#hm-key-chord") == "Shift + T"
    assert "104 ms" in page.inner_text("#hm-key-overlap")
    with page.expect_download() as downloaded:
        press("key-csv")
    rows = list(csv.DictReader(io.StringIO(downloaded.value.path().read_text())))
    assert [row["key"] for row in rows[:2]] == ["Shift", "T"]
    assert rows[1]["rollover_ms"] == "104.49"
    assert len(rows) == 24 and rows[-1]["printable_ordinal"] == "22"
    page.press("#hm-key-scrub", "End")
    assert page.inner_text("#hm-key-typed") == "씻고 물 250mL 마시기"
    press("key-play")
    page.wait_for_selector('#hm-keys[data-count="0"]')
    page.press("#hm-key-scrub", "Space")
    page.press("#hm-key-scrub", "Escape")
    assert not keys.is_visible()
    assert page.input_value("#hm-key-input") == page.inner_text("#hm-key-typed") == ""
    assert page.get_attribute("#hm-root", "data-actions") == "0"
    assert page.input_value("#hm-seek") == "0"
    assert page.get_attribute("#hm-root", "data-paused") == "true"
    page.press("#hm-seek", "End")
    assert page.get_attribute("#hm-root", "data-shown") == "10"
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    press("freeze")
    page.wait_for_selector('#hm-root[data-minute="10"][data-busy="false"]')
    press("journal")
    press("replay-0")
    page.press("#hm-seek", "Home")
    assert page.get_attribute("#hm-root", "data-shown") == "0"
    assert page.get_attribute("#hm-root", "data-minute") == "10"
    press("key-open")
    press("key-edit")
    assert page.input_value("#hm-key-input").startswith("pulse ")
    page.fill("#hm-key-input", "사과")
    page.press("#hm-key-input", "Enter")
    page.press("#hm-key-scrub", "End")
    assert page.inner_text("#hm-key-typed") == "사과"
    assert page.input_value("#hm-input") == "씻고 물 250mL 마시기"
    page.set_viewport_size({"width": 320, "height": 568})
    assert page.locator("#hm-motion").evaluate("e=>e.scrollWidth<=e.clientWidth")
    press("key-close")
    assert page.get_attribute("#hm-root", "data-minute") == "10"
    assert page.get_attribute("#hm-root", "data-shown") == "0"
    press("stop")
    press("undo")
    page.wait_for_selector('#hm-root[data-minute="0"][data-actions="0"]')
    assert not errors and not requests


def test_autoplay_home_can_adjust_the_purifier_and_replay_identical_actions(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 360, "height": 760})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    page.fill("#hm-input", "서울 초미세먼지 2021-12-07, 들숨 목표 0.7µg, 15분 알아서 생활해")
    page.press("#hm-input", "Enter")
    assert page.is_checked("#hm-goal-filter")
    assert page.input_value("#hm-goal-budget") == "0.7"
    assert "32.64 µg/m³" in page.locator("#hm-pick .hm-air-plan").first.inner_text()
    page.fill("#hm-goal-budget", "0.15")
    assert page.is_disabled("[data-hm=live-run]")
    page.uncheck("#hm-goal-filter")
    assert not page.is_disabled("[data-hm=live-run]")
    assert not page.locator(".hm-air-plan").count()
    page.check("#hm-goal-filter")
    page.fill("#hm-goal-budget", "0.7")
    assert page.locator(".hm-air-miss").count()
    assert page.get_attribute("#hm-root", "data-cadr") == "0"
    press("live-run")
    page.wait_for_selector("#hm-air-audit", timeout=65000)
    assert page.get_attribute("#hm-root", "data-minute") == "15"
    assert "08:15" in page.inner_text("#hm-air-audit-detail")
    page.press("#hm-air-audit-time", "Home")
    assert page.inner_text("#hm-air-audit-detail").count("0.000 µg") == 2
    page.press("#hm-air-audit-time", "ArrowRight")
    page.click("[data-air-track=indoor]")
    assert "08:01" in page.inner_text("#hm-air-audit-detail")
    assert page.inner_text("#hm-air-audit-detail").count("µg/m³") == 3
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    with page.expect_download() as saved:
        press("live-save")
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    chosen = [r for r in rows if r["chosen"] == "1"]
    assert len(chosen) > 1
    actual = float(chosen[-1]["pm25_run_inhaled_ug"])
    assert float(chosen[-1]["pm25_run_off_inhaled_ug"]) > actual > 0.7
    assert float(page.get_attribute("#hm-root", "data-inspired")) == pytest.approx(actual, abs=1e-6)
    assert page.get_attribute("#hm-root", "data-cadr") == chosen[-1]["pm25_candidate_cadr_m3_h"]
    assert not errors and not requests


def test_autoplay_home_uses_actual_steps_and_exports_counterfactuals_offline(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 360, "height": 760})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def choose():
        return page.get_attribute("#hm-pick [data-job]", "data-job")

    def at(t, n):
        page.wait_for_selector(
            f'#hm-root[data-minute="{t}"][data-actions="{n}"][data-living=false][data-busy=false]'
        )

    page.fill("#hm-input", "실내 32도, 한 시간 알아서 생활해")
    page.press("#hm-input", "Enter")
    assert choose() == "table"
    assert page.input_value("#hm-goal-minutes") == "60"
    page.click("#hm-goals summary")
    page.select_option("#hm-goal-food", "pie")
    assert "초코파이" in page.inner_text("#hm-pick .hm-living-choice")
    assert "수분 함량" in page.inner_text("#hm-pick .hm-living-choice")
    page.select_option("#hm-goal-food", "leftovers")
    assert choose() != "table"
    page.select_option("#hm-goal-food", "all")
    page.fill("#hm-goal-carbs", "0")
    assert choose() != "table"
    page.fill("#hm-goal-energy", "-1")
    assert page.is_disabled("[data-hm=live-run]")
    assert not page.locator("#hm-pick [data-job]").count()
    page.fill("#hm-goal-energy", "0")
    page.click(".hm-reasons > summary")
    page.locator(".hm-alternative summary").first.click()
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("back")
    at(0, 0)
    assert page.inner_text("#hm-deg") == "22°C"

    press("wait")
    press("live")
    page.fill("#hm-goal-minutes", "15")
    assert choose() == "table"
    page.check("#hm-manual")
    press("live-run")
    page.wait_for_selector(
        "#hm-root[data-living=true][data-stage=action][data-paused=true]"
    )
    assert "08:15" in page.inner_text("#hm-live-note")
    press("stop")
    at(0, 0)

    page.fill("#hm-input", "15분 스스로 생활하기")
    page.press("#hm-input", "Enter")
    assert choose() == "table"
    press("live-run")
    page.wait_for_selector("#hm-lived", timeout=45000)
    at(15, 2)
    assert page.locator("#hm-lived .hm-decision").count() == 2
    assert "08:10" in page.inner_text("#hm-lived")
    with page.expect_download() as saved:
        press("live-save")
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    chosen = [x for x in rows if x["chosen"] == "1"]
    assert [x["station"] for x in chosen] == ["table", "bike"]
    assert [x["simulated_end_minute"] for x in chosen] == ["10", "15"]
    assert chosen[0]["simulated_end_net_water_ml"] == chosen[1]["now_net_water_ml"]
    assert (
        chosen[0]["predicted_net_water_ml"] != chosen[0]["simulated_end_net_water_ml"]
    )
    assert all(x["simulated_end_minute"] == "" for x in rows if x["chosen"] == "0")
    for i, best in enumerate(chosen, 1):
        options = [x for x in rows if x["decision"] == str(i)]
        assert len(options) > 1 and best["rank"] == "1"
        assert all(x["horizon_minute"] == best["horizon_minute"] for x in options)
        assert all(float(x["score"]) >= float(best["score"]) for x in options)
    press("live-journal")
    press("live-log")
    page.locator("#hm-lived .hm-decision > summary").first.click()
    page.locator("#hm-lived .hm-reasons > summary").first.click()
    page.locator("#hm-lived .hm-alternative > summary").first.click()
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    press("back")
    press("undo")
    at(10, 1)
    press("journal")
    assert not page.locator("[data-hm=live-log]").count()
    assert not requests and not errors


def test_home_rhythm_updates_probabilities_and_compares_with_targets_offline(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)
    page.fill("#hm-input", "주말처럼 30분 알아서 생활해")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-pick [data-job]")
    assert page.input_value("#hm-goal-mode") == "weekend"
    assert "첫 활동 전" in page.inner_text("#hm-pick .hm-rhythm")
    page.click("#hm-pick .hm-odds summary")
    assert page.locator("#hm-pick .hm-odds tr[data-category]").count() == 7
    weekend = page.inner_text("#hm-pick .hm-odds tbody")
    page.select_option("#hm-goal-mode", "weekday")
    slider = page.locator("#hm-goal-preference")
    slider.press("Home")
    assert page.inner_text("#hm-influence") == "0%"
    assert page.is_visible("#hm-pick .hm-odds tbody")
    assert weekend != page.inner_text("#hm-pick .hm-odds tbody")
    slider.press("End")
    assert page.inner_text("#hm-influence") == "100%"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.click("[data-hm=live-run]")
    page.wait_for_selector("#hm-lived", timeout=65000)
    assert page.get_attribute("#hm-root", "data-minute") == "30"
    box = page.locator("#hm-lived .hm-decision").nth(1)
    box.locator(":scope > summary").click()
    box.locator(".hm-odds summary").click()
    assert "10분 경과" in box.inner_text()
    assert "경과 제외" in box.inner_text()
    assert box.locator("tr[data-category=eat] td").count() == 2
    with page.expect_download() as saved:
        page.click("[data-hm=live-save]")
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert {r["atus_profile"] for r in rows} == {"weekday"}
    assert {r["influence_pct"] for r in rows} == {"100"}
    selected = [r for r in rows if r["chosen"] == "1"]
    assert selected[0]["elapsed_min"] == ""
    assert selected[1]["elapsed_min"] == "10"
    assert selected[1]["atus_origin"] == "eat"
    assert sum(r["top_without_atus"] == "1" for r in rows) == len(selected)
    assert any(r["reason"] == "rhythm" for r in selected)
    for row in rows:
        mass = sum(float(v) for k, v in row.items() if k.startswith("atus_p_"))
        assert abs(mass - 1) < 1e-6
    assert not errors and not requests


def test_home_forecast_compares_then_rechecks_candidates_offline(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)
    page.fill("#hm-input", "30분 알아서 생활해")
    page.press("#hm-input", "Enter")
    assert page.input_value("#hm-goal-search") == "full"
    choice = page.locator("#hm-pick [data-job]")
    job = choice.get_attribute("data-job")
    assert job
    page.select_option("#hm-goal-search", "compare")
    trial = page.locator("#hm-pick .hm-trial")
    assert trial.get_attribute("data-search") == "compare"
    assert choice.get_attribute("data-job") == job
    menu = trial.locator(".hm-trial-choice")
    options = menu.locator("option").count()
    assert options > 14
    table = trial.locator(".hm-trial-data")
    assert table.locator("tbody tr").count() == 7
    first = table.inner_text()
    menu.select_option(index=options - 1)
    assert table.inner_text() != first
    assert choice.get_attribute("data-job") == job
    page.select_option("#hm-goal-search", "shortlist")
    assert trial.get_attribute("data-search") == "shortlist"
    assert menu.locator("option").count() == 4
    assert table.inner_text() == first
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.select_option("#hm-goal-mode", "weekday")
    page.wait_for_selector("#hm-pick [data-reason=diary]")
    assert not trial.count()
    page.select_option("#hm-goal-mode", "off")
    page.click("[data-hm=live-run]")
    page.wait_for_selector("#hm-lived", timeout=65000)
    box = page.locator("#hm-lived .hm-decision").first
    box.locator(":scope > summary").click()
    box.locator(".hm-trial-choice").select_option(index=2)
    with page.expect_download() as saved:
        page.click("[data-hm=live-save]")
    rows = list(csv.DictReader(io.StringIO(saved.value.path().read_text())))
    assert all(None not in r and None not in r.values() for r in rows)
    assert {r["requested_search"] for r in rows} == {"shortlist"}
    initial = [r for r in rows if r["decision"] == "1"]
    assert len(initial) == 4
    assert initial[0]["chosen"] == "1"
    for row in initial:
        assert row["full_checks"] == "4"
        assert int(row["available_options"]) == options
        assert float(row["full_glucose_mg_dl"]) > 0
        assert float(row["model_glucose_mg_dl"]) > 0
    fallback = [r for r in rows if r["search_fallback"]]
    assert fallback
    for row in fallback:
        assert not row["model_glucose_mg_dl"] and not row["model_rank"]
        assert row["available_options"] == row["full_checks"]
    assert not errors and not requests


def test_home_previous_activity_what_if_leaves_the_recorded_choice_alone(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)
    page.fill("#hm-input", "평일처럼 직전 활동을 기억하고 25분 알아서 생활해")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-pick [data-job]")
    assert page.is_checked("#hm-goal-history")
    tab = page.locator("#hm-pick .hm-return")
    tab.locator("summary").click()
    assert tab.locator("[data-next]").count() == 6
    assert "82.0%" in tab.locator("[data-next=work]").inner_text()
    assert tab.locator("[data-history=example]").is_visible()
    tab.locator(".hm-prior").select_option("leisure")
    assert "82.0%" not in tab.locator("[data-next=work]").inner_text()
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.uncheck("#hm-goal-history")
    assert not tab.count()
    page.check("#hm-goal-history")
    page.click("[data-hm=live-run]")
    page.wait_for_selector("#hm-lived", timeout=65000)
    box = page.locator("#hm-lived .hm-decision").nth(2)
    box.locator(":scope > summary").click()
    box.locator(".hm-return summary").click()
    assert box.locator("[data-history=observed]").is_visible()
    assert box.locator(".hm-prior").input_value() == "eat"
    box.locator(".hm-prior").select_option("household")
    assert box.locator("[data-history=example]").is_visible()
    with page.expect_download() as saved:
        page.click("[data-hm=live-save]")
    rows = csv.DictReader(io.StringIO(saved.value.path().read_text()))
    choices = [r for r in rows if r["chosen"] == "1"]
    assert choices[0]["history_used"] == "0"
    assert choices[1]["previous_activity"] == ""
    assert choices[2]["previous_activity"] == "eat"
    assert choices[2]["history_used"] == "1"
    assert not errors and not requests


def test_home_compares_previous_lengths_without_editing_activity_or_forecast(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 568})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors, requests = [], []
    page.on("pageerror", errors.append)
    page.on("request", requests.append)
    page.fill("#hm-input", "물 120mL 마시고 책상에서 45분 일하고 물 120mL 마시기")
    page.press("#hm-input", "Enter")
    page.click("[data-hm=run]")
    page.wait_for_selector('#hm-root[data-minute="47"][data-busy=false]', timeout=65000)
    page.fill("#hm-input", "직전 활동 길이까지 기억하고 평일처럼 30분 알아서 생활해")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-pick [data-job]")
    assert page.is_checked("#hm-goal-history") and page.is_checked("#hm-goal-duration")
    pick = page.inner_text("#hm-pick .hm-living-choice")
    panel = page.locator("#hm-pick .hm-return")
    panel.locator("summary").click()
    assert panel.locator("a").get_attribute("href") == "./research/duration.html"
    bars = panel.locator(".hm-spell button")
    assert bars.count() == 6 and panel.get_attribute("data-minutes") == "45"
    assert panel.locator("[data-history=observed]").is_visible()
    assert "28.1%" in bars.nth(3).inner_text()
    assert "39.1%" in bars.last.inner_text()
    bars.last.click()
    assert panel.locator("[data-history=example]").is_visible()
    panel.locator(".hm-prior").select_option("leisure")
    assert bars.last.get_attribute("aria-pressed") == "true"
    assert "39.1%" not in bars.last.inner_text()
    assert page.inner_text("#hm-pick .hm-living-choice") == pick
    assert page.get_attribute("#hm-root", "data-minute") == "47"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    page.uncheck("#hm-goal-duration")
    assert not bars.count()
    page.check("#hm-goal-duration")
    assert panel.locator("[data-history=observed]").is_visible()
    assert not errors and not requests


def test_home_route_waits_for_the_body_and_exports_only_observed_minutes(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 360, "height": 760})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors = []
    page.on("pageerror", errors.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def paused(t):
        page.wait_for_selector(
            f'#hm-root[data-stage=action][data-paused=true][data-minute="{t}"]'
        )

    page.fill("#hm-input", "물 400mL 마시고 방광이 200mL 차면 소변 보고 손 씻기")
    page.press("#hm-input", "Enter")
    page.wait_for_selector("#hm-trigger[data-ready=true]")
    assert page.inner_text("[data-hm-hit=a]") == "08:42"
    assert page.inner_text("[data-hm-hit=b]") == "10:05"
    assert page.locator("#hm-sheet").evaluate("e=>e.scrollWidth<=e.clientWidth")
    page.fill("#hm-limit", "900")
    assert page.is_disabled("[data-hm=run]")
    page.fill("#hm-limit", "")
    assert page.is_disabled("#hm-trigger-csv")
    page.fill("#hm-limit", "200")
    page.fill("#hm-hold", "3")
    assert page.inner_text("[data-hm-hit=a]") == "08:45"
    page.fill("#hm-hold", "0")
    page.click("#hm-trigger details>summary")
    with page.expect_download() as export:
        page.click("#hm-trigger-csv")
    rows = list(csv.DictReader(io.StringIO(export.value.path().read_text())))
    assert len(rows) == 167
    assert [x["local_time"] for x in rows if x["first_match"] == "1"] == [
        "08:42",
        "10:05",
    ]
    page.check("#hm-manual")
    press("run")
    for at in (0, 1, 42, 43):
        paused(at)
        if at == 1:
            assert "≥ 200 mL" in page.inner_text("#hm-going")
        page.press("#hm-seek", "End")
        press("freeze")
    page.wait_for_selector(
        '#hm-root[data-minute="44"][data-actions="4"][data-busy=false]'
    )
    press("journal")
    with page.expect_download() as saved:
        press("checkpoint")
    visits = json.loads(saved.value.path().read_text())["visits"]
    assert [v[:2] for v in visits] == [
        ["sink", 1],
        ["wait", 41],
        ["toilet", 1],
        ["basin", 1],
    ]
    with page.expect_download() as final:
        press("save")
    history = list(csv.DictReader(io.StringIO(final.value.path().read_text())))
    assert float(history[42]["void_ml"]) == float(rows[41]["simulated_value"])
    press("back")
    press("wait")
    press("watch")
    page.fill("#hm-limit", "100")
    page.select_option("#hm-after", "toilet")
    page.check("#hm-manual")
    press("run")
    paused(44)
    press("later")
    press("until")
    page.wait_for_selector(
        '#hm-root[data-minute="45"][data-actions="5"][data-busy=false]'
    )
    assert "충족하기 전에" in page.inner_text("#hm-feedback")
    assert not errors


def test_home_mug_replay_retains_the_original_fill_and_ends_on_the_cut(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 390, "height": 760})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)
    errors = []
    page.on("pageerror", errors.append)

    def press(key):
        page.locator(f'#hm-root [data-hm="{key}"]:visible').first.click()

    def mark(t, expect):
        page.wait_for_selector(f'#hm-root[data-paused=true][data-shown="{t}"]')
        assert expect in page.inner_text("#hm-going")

    def saved():
        with page.expect_download() as dl:
            press("checkpoint")
        return json.loads(dl.value.path().read_text())["visits"]

    page.fill("#hm-input", "싱크대에서 물 840mL를 6분 동안 마시기")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    mark(0, "1/2 · 0 mL")
    for t, expect in enumerate(
        ["1/2 · 280 mL", "1/2 · 140 mL", "2/2 · 0 mL", "2/2 · 280 mL"], 1
    ):
        press("later")
        mark(t, expect)
    assert "560 mL" in page.inner_text("#hm-taken")
    press("until")
    page.wait_for_selector(
        '#hm-root[data-actions="1"][data-minute="4"][data-busy=false]'
    )
    press("journal")
    visits = saved()
    assert len(visits) == 1
    assert visits[0][-1]["amount"] == 560
    assert visits[0][-1]["offer"] == {"amount": 840, "duration": 6}
    press("replay-0")
    page.wait_for_selector("#hm-root[data-stage=review]")
    page.press("#hm-seek", "Home")
    press("later")
    mark(1, "1/2 · 280 mL")
    press("freeze")
    mark(4, "2/2 · 280 mL")
    press("stop")
    press("journal")
    assert saved() == visits
    assert not errors


def test_home_water_panel_matches_the_committed_minute_and_csv(staged_page):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 620})
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def paused(at):
        page.wait_for_selector(
            f'#hm-root[data-paused=true][data-stage=action][data-minute="{at}"]'
        )

    def zone(z, t):
        page.wait_for_selector(
            f'#hm-organs[data-mode="4"][data-fluid="{z}"][data-at="{t}"]'
        )
        return [float(v) for v in page.locator("#hm-organ-values b").all_inner_texts()]

    def end():
        page.press("#hm-seek", "End")
        press("freeze")

    page.fill("#hm-input", "물 400mL 마시고 방광이 200mL 차면 소변")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    paused(0)
    page.keyboard.press("o")
    assert zone(0, 0) == [0, 0]
    page.press("#hm-seek", "End")
    assert zone(0, 1) == [378.4, 21.6]
    press("freeze")
    paused(1)
    page.press("#hm-seek", "End")
    press("inside-fluid-1")
    assert zone(1, 42) == [361.2, 0, 79.2]
    assert "+282.0" in page.inner_text("#hm-organ-title")
    press("inside-fluid-2")
    assert zone(2, 42) == [100, 33.6, 66.8]
    assert "12.5" in page.inner_text("#hm-organ-note")
    assert not page.is_visible("#hm-fluid [data-hm=inside-fluid-3]")
    press("inside-auto")
    press("freeze")
    paused(42)
    assert not page.is_visible("#hm-fluid")
    press("inside-fluid-3")
    assert zone(3, 42) == [100, 33.6, 66.8]
    assert "% w/v" in page.inner_text("#hm-organ-note")
    assert page.locator("#hm-organs").evaluate("x=>x.clientWidth>=x.scrollWidth")
    press("inside-fluid-2")
    assert zone(2, 42) == [0, 0, 0]
    end()
    page.wait_for_selector(
        '#hm-root[data-actions="3"][data-minute="43"][data-busy=false]'
    )
    page.keyboard.press("o")
    press("journal")
    with page.expect_download() as dl:
        press("save")
    rows = list(
        csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8-sig")))
    )
    assert (
        len(rows) == 44
        and not rows[41]["void_initial_ml"]
        and not rows[43]["void_extra_ml"]
    )
    r = rows[42]
    assert float(r["void_ml"]) == pytest.approx(
        sum(float(r["void_" + k + "_ml"]) for k in ("initial", "background", "extra")),
        abs=2e-5,
    )
    assert float(r["void_glucose_percent_w_v"]) * 1000 == pytest.approx(
        float(r["void_glucose_mg_dl"])
    )
    press("replay-0")
    page.wait_for_selector("#hm-root[data-stage=review]")
    page.keyboard.press("o")
    press("inside-4")
    page.press("#hm-seek", "End")
    assert zone(0, 1) == [378.4, 21.6]
    assert not page.is_visible("#hm-fluid [data-hm=inside-fluid-3]")
    assert not errors


def test_home_one_breath_freezes_the_selected_minute_and_restores_the_lung_layer(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    errors = []
    page.on("pageerror", errors.append)
    page.set_viewport_size({"width": 320, "height": 620})
    page.emulate_media(reduced_motion="reduce")
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector("#hm-root[data-mode=flat]")
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def lung(at):
        page.wait_for_selector(
            f'#hm-organs[data-at="{at}"][data-mode="5"] #hm-breath[data-locked=true]'
        )
        page.wait_for_selector("#hm-breath-model canvas")

    def value(k):
        return float(page.inner_text(f'#hm-organ-values [data-value="{k}"] b'))

    def phase(n):
        page.locator("#hm-breath-phase").evaluate(
            "(e,n)=>{e.value=n;e.dispatchEvent(new Event('input',{bubbles:true}))}",
            str(n),
        )
        page.wait_for_selector(f'#hm-breath[data-phase="{n / 1000:.5f}"]')
        return float(page.get_attribute("#hm-breath", "data-volume"))

    def seek():
        page.locator("#hm-seek").evaluate(
            "(e)=>{e.value=300;e.dispatchEvent(new Event('input',{bubbles:true}))}"
        )
        page.wait_for_selector('#hm-root[data-paused=true][data-shown="5"]')

    press("inside")
    press("inside-5")
    lung(0)
    assert phase(0) == 0
    assert phase(410) == pytest.approx(value("tidal"), abs=0.51)
    rest = value("breaths")

    def inspired(key="mass"):
        return float(page.get_attribute("#hm-breath-pm", f"data-{key}"))

    press("inside-pm")
    assert phase(0) == 0 and inspired() == 0
    up = phase(205)
    half = inspired()
    assert half > 0 and inspired("rate") > 0
    phase(410)
    total = inspired()
    assert total == pytest.approx(half * 2)
    assert phase(705) == up
    assert inspired() == total and inspired("rate") == 0
    assert phase(1000) == 0
    assert inspired() == total and inspired("rate") == 0
    press("inside-pm")
    assert not page.is_visible("#hm-breath-pm")
    page.keyboard.press("Escape")
    page.fill("#hm-input", "Cycle on a stationary bike at 100 W for 10 minutes")
    page.press("#hm-input", "Enter")
    page.check("#hm-manual")
    press("run")
    page.wait_for_selector("#hm-root[data-stage=action][data-paused=true]")
    assert "undefined" not in page.inner_text("#hm-going")
    assert page.get_attribute("#hm-seek", "max") == "600"
    seek()
    press("inside")
    lung(5)
    assert value("breaths") > rest
    press("inside-airways")
    assert page.get_attribute("[data-hm=inside-airways]", "aria-pressed") == "true"
    page.press("#hm-breath-model", "ArrowLeft")
    page.press("#hm-breath-model", "+")
    assert page.locator("#hm-organs").evaluate("x=>x.clientWidth>=x.scrollWidth")
    peak = phase(410)
    assert peak == pytest.approx(value("tidal"), abs=0.51)
    assert phase(0) == 0
    press("inside-cycle")
    page.wait_for_selector('#hm-breath[data-phase="1.00000"][data-playing=false]')
    assert float(page.get_attribute("#hm-breath", "data-volume")) == 0
    assert page.get_attribute("#hm-root", "data-shown") == "5"
    assert page.get_attribute("#hm-root", "data-minute") == "0"
    press("inside-2")
    assert not page.is_visible("#hm-breath-model")
    press("inside-5")
    lung(5)
    page.press("#hm-seek", "End")
    press("freeze")
    page.wait_for_selector(
        '#hm-root[data-actions="1"][data-minute="10"][data-busy=false]'
    )
    page.keyboard.press("Escape")
    press("journal")
    with page.expect_download() as dl:
        press("save")
    rows = list(
        csv.DictReader(io.StringIO(dl.value.path().read_text(encoding="utf-8-sig")))
    )
    assert len(rows) == 11
    assert float(rows[5]["tidal_mL"]) == pytest.approx(peak, abs=0.0001)
    press("replay-0")
    page.wait_for_selector("#hm-root[data-stage=review]")
    seek()
    press("inside")
    lung(5)
    assert phase(410) == peak
    press("stop")
    assert not errors


def test_home_sun_preview_keeps_the_recorded_minute_and_restores_solar_settings(
    staged_page,
):
    page, base, hold, _ = staged_page
    for release in hold.values():
        release.clear()
    page.set_viewport_size({"width": 320, "height": 620})
    page.emulate_media(reduced_motion="reduce")
    errors = []
    page.on("pageerror", errors.append)
    page.goto(base + "#world/home", wait_until="domcontentloaded")
    page.wait_for_selector("#opening", state="hidden")
    page.wait_for_selector('#hm-root[data-mode=flat][data-sun-minute="480"]')
    page.context.set_offline(True)

    def press(k):
        page.locator(f'#hm-root [data-hm="{k}"]:visible').first.click()

    def file():
        with page.expect_download() as download:
            press("checkpoint")
        return download.value.path().read_bytes()

    def sunlight():
        press("time")
        page.click("#hm-sun-panel > summary")
        page.wait_for_selector("#hm-sun-panel[open]")

    def set_number(k, n):
        page.locator("#hm-" + k).evaluate(
            "(el,n)=>{el.value=n;el.dispatchEvent(new Event('input',{bubbles:true}))}",
            str(n),
        )

    def check(minute=480, date="2026-05-05", facing=123):
        page.wait_for_selector(
            f'#hm-root[data-date="{date}"][data-facing="{facing}"][data-sun-minute="{minute}"][data-minute="0"][data-actions="0"]'
        )

    sunlight()
    baseline = file()
    assert page.locator("#hm-outlook").is_hidden()
    bars = page.get_attribute("#hm-neighbourhood", "d")
    assert bars.count("M") == 96
    for minute, share in ((1200, 0.608), (150, 0.022), (240, 0.036)):
        set_number("sun-time", minute)
        check(minute)
        rate = float(page.get_attribute("#hm-home-rate", "data-share"))
        assert abs(rate - share) < 0.001
    assert file() == baseline
    set_number("sun-time", 720)
    check(720)
    assert "67.7" in page.inner_text("#hm-sun-info")
    page.fill("#hm-sun-date", "2026-12-22")
    set_number("facing", 180)
    assert "28.6" in page.inner_text("#hm-sun-info")
    assert page.locator("#hm-sheet").evaluate("x=>x.scrollWidth<=x.clientWidth")
    assert page.locator("#hm-surface").bounding_box()["height"] < 400
    assert file() == baseline
    press("back")
    check()
    sunlight()
    page.fill("#hm-sun-date", "2026-12-22")
    set_number("facing", 180)
    page.press("#hm-sun-time", "End")
    check(1439)
    page.locator("#hm-settings button[type=submit]").click()
    check(480, "2026-12-22", 180)
    press("time")
    raw = file()
    assert b'"hwm.home/4"' in raw and b"sunMinute" not in raw
    press("back")
    press("undo")
    check()
    press("time")
    assert file() == baseline
    page.set_input_files(
        "#hm-file",
        {"name": "day.hwm-home.json", "mimeType": "application/json", "buffer": raw},
    )
    page.wait_for_selector("[data-hm=resume]")
    assert "2026-12-22" in page.inner_text("#hm-content")
    press("resume")
    check(480, "2026-12-22", 180)
    assert not errors
