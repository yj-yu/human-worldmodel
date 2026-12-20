"""Regression tests for reference geometry, offline navigation and the GPU lifecycle."""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
from threading import Thread

import pytest

from human_worldmodel.studio3d import (
    build_studio_html,
    build_studio_payload,
    verify_zero_cdn_html,
)

STUDIO_URL = "http://127.0.0.1/studio.html"


@pytest.mark.skipif(shutil.which("node") is None, reason="Node is required to check packed geometry")
def test_packed_geometry_and_cut_surfaces():
    subprocess.run(["node", str(Path(__file__).with_name("studio_geometry.cjs"))], check=True, timeout=60)


@pytest.fixture(scope="module")
def studio_html():
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    return build_studio_html(payload, standalone=True)


def test_atlas_credit_and_local_assets(studio_html):
    assert not verify_zero_cdn_html(studio_html)
    for asset in ("data", "details", "artwork"):
        assert studio_html.count(f'data-hwm-asset="hwm_atlas_{asset}.js"') == 1
    assert "BodyParts3D, © The Database Center for Life Science" in studio_html
    assert "CC Attribution 4.0 International" in studio_html
    assert "10.48539/HBM759.JKKF.434" in studio_html
    assert "10.48539/HBM364.QTSC.334" in studio_html
    assert "creativecommons.org/licenses/by/4.0" in studio_html


@pytest.fixture(scope="module")
def chromium():
    playwright = pytest.importorskip("playwright.sync_api")
    with playwright.sync_playwright() as p:
        executable = shutil.which("chromium") or shutil.which("google-chrome") or p.chromium.executable_path
        if not Path(executable).is_file():
            pytest.skip("Install Chromium to run WebGL integration tests")
        browser = p.chromium.launch(
            executable_path=executable,
            args=["--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        try:
            yield browser
        finally:
            browser.close()


@pytest.fixture
def studio(chromium, studio_html):
    # Sending the standalone atlas as a Playwright protocol message copies
    # tens of MB through both drivers on every navigation. Stream the same
    # synthetic document over loopback and keep all subrequests blocked.
    page = chromium.new_page(viewport={"width": 1180, "height": 780}, reduced_motion="reduce")
    page.set_default_timeout(20_000)
    errors = []
    documents = {STUDIO_URL: studio_html}
    page.on("pageerror", lambda e: errors.append(str(e)))

    class Document(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def do_GET(self):
            if self.path != "/studio.html":
                self.send_error(404)
                return
            body = documents[STUDIO_URL].encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with ThreadingHTTPServer(("127.0.0.1", 0), Document) as server:
        endpoint = f"http://127.0.0.1:{server.server_port}/studio.html"

        def serve(route):
            request = route.request
            url = request.url.split("#")[0]
            if url == STUDIO_URL and request.method == "GET" and request.is_navigation_request():
                route.continue_(url=endpoint)
            else:
                errors.append(f"unexpected network request to {url[:100]}")
                route.abort()

        page.route("**/*", serve)
        thread = Thread(target=server.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        try:
            yield page, documents
        finally:
            server.shutdown()
            thread.join()
            page.close()
            assert not errors


def disable_webgl2(page):
    page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(kind, ...opts) {
          return kind === 'webgl2' ? null : get.call(this, kind, ...opts);
        };""")


def open_studio(page, suffix="", *, software=False):
    if software:
        disable_webgl2(page)
    page.goto(STUDIO_URL + suffix)
    page.wait_for_function("window.__HWM_STUDIO_API__?.getDiagnostics().frameCount > 0")
    page.evaluate("window.app=window.__HWM_STUDIO_API__;window.view=app.explorer")
    assert page.evaluate("app.isWebGL2Ready()") != software
    assert page.evaluate("view.getPartCount()") == 2234


def rendered_frame(page):
    """Read the settled frame so a queued draw cannot pass as a visible result."""
    page.wait_for_function("!view.getMotion()")
    diag = page.evaluate("""async () => {
        await new Promise(requestAnimationFrame);
        const gl = document.querySelector('canvas').getContext('webgl2');
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let painted = 0;
        for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) painted++;
        return {...app.getDiagnostics(), painted, error: gl.getError()};
    }""")
    assert diag["painted"] > 0 and diag["error"] == 0
    assert diag["drawCalls"] and diag["triangleCount"] and not diag["shaderErrors"]
    return diag


def test_illustrated_atlas_filters_across_languages_and_opens_a_live_view(studio):
    page, _ = studio
    open_studio(page, "#atlas")
    dialog = page.locator("#atlas-dialog")
    assert dialog.is_visible()
    page.wait_for_function("""() => [...document.querySelectorAll('[data-plate] img')]
        .every(img => img.complete && img.naturalWidth)""")
    assert page.evaluate("""() => {
        const rows = [...document.querySelectorAll('[data-plate]')];
        return rows.length === 118 && new Set(rows.map(b => b.dataset.plate)).size === rows.length &&
            rows.every(b => b.clientHeight > 100 && b.scrollHeight <= b.clientHeight + 1 &&
                b.querySelector('span').textContent);
    }""")
    original = page.evaluate("view.getViewCode()")
    page.fill("#atlas-query", "눈")
    assert page.locator("[data-plate]:visible").count() == 1
    assert page.is_visible("[data-plate=eye]")
    page.fill("#atlas-query", "모근 가로")
    page.press("#atlas-query", "Escape")
    assert not dialog.is_visible()
    assert page.evaluate("view.getViewCode()") == original

    page.click("#language")
    page.keyboard.press("g")
    assert dialog.is_visible()
    assert page.locator("#atlas-heading").inner_text() == "3D 그림 목차"
    page.fill("#atlas-query", "kidney pyramid")
    assert page.is_visible("[data-plate=kidney-pyramids]")
    page.click("[data-group=skin]")
    assert page.is_visible("#atlas-empty")
    page.click("#reset-atlas")
    page.press("[data-group=all]", "End")
    assert page.locator("[data-group=kidney]").get_attribute("aria-pressed") == "true"
    assert page.locator("[data-plate]:visible").count() == 16
    page.press("#atlas-query", "ArrowDown")
    assert page.evaluate("document.activeElement.dataset.plate") == "kidney-interior"
    page.keyboard.press("ArrowRight")
    assert page.evaluate("document.activeElement.dataset.plate") == "kidney-layers"
    page.keyboard.press("Home")
    page.keyboard.press("Enter")
    assert not dialog.is_visible()
    assert page.evaluate("view.getRenalMode()") == "kidney-interior"
    assert rendered_frame(page)["cutTriangles"] > 0

    page.set_viewport_size({"width": 390, "height": 844})
    page.click("#open-atlas")
    assert page.locator("#atlas-grid").evaluate("el => el.scrollWidth <= el.clientWidth")
    page.click("[data-group=all]")
    page.fill("#atlas-query", "hair root")
    page.press("#atlas-query", "Enter")
    assert page.evaluate("view.getSkinView()") == "skin-root"


def test_skin_search_section_and_navigation(studio):
    page, _ = studio
    open_studio(page, "#system-integumentary")
    assert page.evaluate("view.isSkinStudy()")
    page.click("#language")
    assert page.locator("h1").inner_text() == "피부와 모발"
    assert page.is_hidden("#hwm-inspector-panel")
    page.click("[data-tissue=skin-follicle] button:first-child")
    assert page.locator("h1").inner_text() == "모낭"
    page.keyboard.press("Control+k")
    page.fill("#find", "심장")
    page.keyboard.press("Enter")
    assert page.evaluate("view.getSelection()") == "organ_heart"
    assert rendered_frame(page)["activeScale"] == 3
    page.click("#cut")
    assert rendered_frame(page)["cutTriangles"] > 0
    page.fill("#slice-depth", "56")
    assert rendered_frame(page)["cutTriangles"] > 0
    areas = set()
    for axis in (0, 1, 2):
        page.click(f"button[data-axis='{axis}']")
        assert page.evaluate("view.getSlice()")[axis] in (-1, 1)
        frame = rendered_frame(page)
        assert frame["cutTriangles"] > 0
        areas.add(frame["painted"])
    assert len(areas) == 3
    previous = page.evaluate("view.getSlice()")
    page.click("#flip")
    assert page.evaluate("view.getSlice()") == [-x for x in previous]
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("#language")
    assert page.locator("h1").inner_text() == "Heart"
    assert page.input_value("#slice-depth") == "56"
    page.keyboard.press("Backspace")
    assert page.evaluate("view.isSkinStudy() && view.getSelection()==='skin-follicle'")
    assert page.evaluate("view.getSlice()") is None


def test_inside_skin_keeps_only_visible_targets_pickable(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#system-integumentary")
    page.click("[data-skin-mode=inside]")
    assert page.evaluate("view.isInsideSkin()")
    page.wait_for_selector(".callout[data-key=skin-sebaceous]:visible")
    labels = page.evaluate("""() => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.callout:not([hidden])'), label => {
            const key = view.pick(rect.left + Number(label.dataset.x), rect.top + Number(label.dataset.y));
            return [label.dataset.key, key];
        });
    }""")
    assert len(labels) >= 3
    assert all(key == hit for key, hit in labels)
    assert not {"skin-epidermis", "skin-dermis", "skin-subcutis"}.intersection(k for k, _ in labels)
    page.click("#cut")
    page.fill("#slice-depth", "20")
    assert page.evaluate("view.getSlice()[2]") == -1
    page.click("#flip")
    assert page.evaluate("view.getSlice()[2]") == 1
    page.click("#restore")
    assert page.evaluate("view.isSkinStudy() && !view.isInsideSkin() && !view.getSlice()")
    page.wait_for_selector(".callout[data-key=skin-epidermis]:visible")


def test_skin_closeups_keep_local_cuts_and_visible_landmarks(studio):
    page, _ = studio
    open_studio(page, "#skin-root")
    assert page.evaluate("view.getSkinView()") == "skin-root"
    assert page.locator("[data-skin-view]").count() == 12
    assert page.evaluate("view.getSlice()") == pytest.approx([0, -1, 0, 0.000419])
    assert rendered_frame(page)["cutTriangles"] > 0
    page.wait_for_selector(".callout[data-key=skin-shaft]:visible")
    page.click("[data-skin-view=skin-bulb]")
    assert page.evaluate("view.getSkinView()") == "skin-bulb"
    assert not page.evaluate("view.getSlice()")
    assert page.evaluate("view.search('모유두')[0]") == "skin-bulb"
    page.select_option("#skin-select", "skin-coil-section")
    assert page.evaluate("view.getSlice()") == pytest.approx([0, 0, -1, 0.000579])
    before = page.evaluate("app.getDiagnostics().frameCount")
    page.fill("#slice-depth", "63")
    # Wait for the new cut to reach the drawing buffer before measuring the
    # separate, asynchronous ID pass. Software GL can queue the previous pose.
    page.wait_for_function("n => app.getDiagnostics().frameCount > n", arg=before)
    assert rendered_frame(page)["cutTriangles"] > 0
    page.wait_for_selector(".callout[data-key=skin-sweat]:visible")
    assert page.evaluate("""() => {
        const r = document.querySelector('canvas').getBoundingClientRect();
        const tips = [...document.querySelectorAll('.callout:not([hidden])')];
        return tips.length > 0 && tips.every(({dataset: d}) =>
            view.pick(r.left + Number(d.x), r.top + Number(d.y)) === d.key);
    }""")
    code = page.evaluate("view.getViewCode()")
    assert "/skin-coil-section/" in code
    for wrong in ("skin-split", "L1"):
        assert not page.evaluate("s => view.openViewCode(s)", code.replace("/skin/", f"/{wrong}/"))
    page.click("[data-skin-mode=split]")
    assert not page.evaluate("view.getSkinView() || view.getSlice()")
    assert page.evaluate("s => view.openViewCode(s)", code)
    assert page.input_value("#skin-select") == "skin-coil-section"
    assert page.evaluate("view.getSlice()") == pytest.approx([0, 0, -1, 0.0006193])
    page.select_option("#skin-select", "all")
    assert not page.evaluate("view.getSkinView() || view.getSlice()")


def test_separated_skin_layers_keep_labels_and_snapshot(studio, tmp_path):
    page, documents = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#skin-split")
    assert page.evaluate("view.isSkinSeparated() && !view.isInsideSkin()")
    page.wait_for_selector(".callout[data-key=skin-subcutis]:visible")
    labels = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(label => {
            const {key, x, y} = label.dataset;
            return [key, view.pick(box.x + Number(x), box.y + Number(y)), Number(y)];
        });
    }""")
    assert all(key == value for key, value, _ in labels)
    heights = {key: y for key, _, y in labels}
    assert heights["skin-epidermis"] < heights["skin-dermis"] < heights["skin-subcutis"]
    code = page.evaluate("view.getViewCode()")
    assert code.startswith("#atlas/1/skin-split/")
    page.click("[data-skin-mode=inside]")
    assert page.evaluate("view.isInsideSkin() && !view.isSkinSeparated()")
    page.click("#restore")
    assert page.evaluate("view.getViewCode()") == code
    page.click("#cut")
    assert rendered_frame(page)["cutTriangles"] > 0
    before = page.evaluate("view.getViewCode()")
    with page.expect_download() as download:
        page.click("#btn-export-html")
    snapshot = tmp_path / "skin.html"
    download.value.save_as(snapshot)
    documents[STUDIO_URL] = snapshot.read_text(encoding="utf-8")
    open_studio(page)
    assert page.evaluate("view.getViewCode()") == before
    assert page.evaluate("view.isSkinSeparated() && !!view.getSlice()")
    page.goto(STUDIO_URL + code)
    page.wait_for_function("view.isSkinSeparated() && !view.getSlice()")
    assert page.evaluate("view.getViewCode()") == code


def test_bone_section_keeps_materials_and_selection(studio):
    page, _ = studio
    open_studio(page, "#system-skeletal")
    page.evaluate("view.visit('FJ3365')")
    page.wait_for_function("view.getIsolated()==='FJ3365' && !view.getMotion()")
    page.click("#cut")
    for depth in ("46", "54", "46"):
        page.fill("#slice-depth", depth)
        page.wait_for_function("!view.getMotion() && app.getDiagnostics().cutTriangles > 0")
        assert page.evaluate("view.getSelection()") == "FJ3365"
        assert page.evaluate("document.querySelector('canvas').getContext('webgl2').getError()") == 0
    page.click("#close-cut")
    assert page.evaluate("!view.getSlice()")


def test_spine_levels_keep_disc_identity_and_mobile_labels(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#l4-l5-section")
    assert page.evaluate("view.getIsolated()") == "column_L4"
    assert page.evaluate("view.getSpineMode()") == "section"
    assert page.evaluate("view.getSlice().slice(0,3)") == [-1, 0, 0]
    assert page.locator("#spine-select option").count() == 28
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("#language")
    assert "추간판" in page.inner_text("#anatomy-heading")
    page.click("[data-spine=split]")
    page.wait_for_function("document.querySelectorAll('.callout:not([hidden])').length===3")
    hits = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.callout:not([hidden])'), el =>
            [el.dataset.key, view.pick(box.x + Number(el.dataset.x), box.y + Number(el.dataset.y))]);
    }""")
    assert sorted(hits) == [[key, key] for key in ("FJ3165", "FJ3168", "FJ3216")]
    page.click(".callout[data-key=FJ3216]")
    code = page.evaluate("view.getViewCode()")
    assert "/FJ3216/column_L4_split/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("FJ3216", "FJ3215"))
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("/L2/", "/L1/"))
    assert not page.evaluate("view.setSpineView('C1','split','FJ3216')")
    assert page.evaluate("view.getViewCode()") == code
    page.select_option("#spine-select", "C1")
    assert page.evaluate("view.getIsolated()") == "column_C1_split"
    assert page.locator("[data-spine-part]").count() == 2
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    assert page.evaluate("view.search('L4/L5')[0]") == "column_L4"
    assert page.evaluate("view.visit('column_L5')")
    assert page.locator("[data-spine-part=FJ3393]").count() == 1
    assert page.evaluate("view.openChapter('skull') && view.getSpineMode()===null")
    assert page.is_hidden("#spine-mode")


def test_disc_section_keeps_one_id_and_describes_illustrative_layers(studio):
    page, _ = studio
    open_studio(page, "#FJ3216")
    assert page.evaluate("view.getSelection()") == "FJ3216"
    assert "annulus fibrosus" in page.inner_text("#anatomy-heading")
    page.click("#cut")
    for axis in range(3):
        page.click(f"[data-axis='{axis}']")
        assert rendered_frame(page)["cutTriangles"] > 0
        assert page.evaluate("view.getSelection()") == "FJ3216"
        assert page.evaluate("view.getViewCode()")


def test_regional_muscles_compare_camera_and_match_real_sides(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#rotator-cuff")
    assert page.evaluate("view.getIsolated()") == "limb_shoulder_r_deep"
    assert page.evaluate("view.search('왼쪽 회전근개')[0]") == "limb_shoulder_l_deep"
    assert page.locator("#muscle-select option").count() == 14
    assert page.locator("[data-muscle-part]").count() == 7
    page.keyboard.press("=")
    before = page.evaluate("view.getCamera()")
    page.click("[data-muscle=surface]")
    assert page.evaluate("view.getCamera()") == before
    page.click("#muscle-side")
    assert page.evaluate("view.getIsolated()") == "limb_shoulder_l_surface"
    assert page.locator("[data-muscle-part=FJ1500M]").count() == 1
    assert page.locator("[data-muscle-part=FJ1500]").count() == 0
    after = page.evaluate("view.getCamera()")
    assert after["target"][0] == pytest.approx(-before["target"][0])
    assert after["yaw"] == pytest.approx(-before["yaw"])
    assert after["radius"] == pytest.approx(before["radius"])
    page.click("[data-muscle=vessels]")
    assert page.evaluate("view.getCamera()") == after
    assert page.locator("[data-muscle-part=FJ1500M]").count() == 0
    assert rendered_frame(page)["triangleCount"] > 1000
    page.select_option("#muscle-select", "hand")
    assert page.evaluate("view.getIsolated()") == "limb_hand_l_vessels"
    assert not page.evaluate("view.setMuscleView('hand','bad',true)")
    assert page.evaluate("view.getMuscleMode()") == "vessels"
    assert page.evaluate("view.openChapter('muscles')")
    assert page.locator("[data-muscle-region] img").count() == 13
    assert page.is_hidden("#muscle-side")
    assert page.evaluate("view.openChapter('skull')")
    assert page.is_hidden("#muscle-mode")


@pytest.mark.parametrize("software", [False, True], ids=["webgl2", "canvas2d"])
def test_two_sided_regional_sections_and_pickable_labels(studio, software):
    page, _ = studio
    if software:
        disable_webgl2(page)
    page.set_viewport_size({"width": 320, "height": 670})
    page.goto(STUDIO_URL + "#left-hand-section")
    page.wait_for_selector(".callout:visible")
    page.evaluate("window.app=__HWM_STUDIO_API__;window.view=app.explorer;app.setAnimationPaused(true)")
    assert page.evaluate("app.isWebGL2Ready()") != software
    assert page.evaluate("view.getMuscleMode()") == "section"
    assert page.evaluate("view.getSectionThickness()") == 0.010
    assert page.evaluate("app.getDiagnostics().cutTriangles") > 100
    hits = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.callout:not([hidden])'), el =>
            [el.dataset.key, view.pick(box.x + Number(el.dataset.x), box.y + Number(el.dataset.y))]);
    }""")
    assert len(hits) >= 2 and all(expected == picked for expected, picked in hits)
    page.select_option("#muscle-select", "thigh")
    assert page.evaluate("view.getSectionThickness()") == 0.024
    before = page.evaluate("view.getCamera()")
    page.fill("#slice-depth", "64")
    page.wait_for_function("!view.getMotion() && app.getDiagnostics().cutTriangles>100")
    assert page.evaluate("view.getCamera().radius") == pytest.approx(before["radius"])
    assert page.evaluate("view.getCamera().target[1]") > before["target"][1] + .05
    code = page.evaluate("view.getViewCode()")
    assert "/limb_thigh_l_surface/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("/L2/", "/L1/"))
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("/-/-/limb_", "/-/FJ1500/limb_"))
    page.click("#flip")
    assert page.evaluate("view.getCamera().pitch") < 0
    page.click("#close-cut")
    assert page.evaluate("view.getSectionThickness()") == 0
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    assert page.evaluate("view.visit('limb_foot_l_surface')")
    page.click("[data-muscle=section]")
    assert page.evaluate("view.getSlice().slice(0,3)") == [0, 0, -1]
    assert page.evaluate("view.getSectionThickness()") == 0.010


def test_muscle_section_tracks_the_left_mesh_and_illustrative_bundles(studio):
    page, _ = studio
    open_studio(page, "#FJ1459M")
    assert page.evaluate("view.getIsolated()") == "FJ1459M"
    page.click("#cut")
    for axis in range(3):
        page.click(f"[data-axis='{axis}']")
        assert rendered_frame(page)["cutTriangles"] > 0
        assert "connective tissue patterns are illustrative" in page.inner_text("#anatomy-heading")
        assert page.evaluate("view.getSelection()") == "FJ1459M"
        assert page.evaluate("view.getViewCode()")
    page.click("#close-cut")
    assert "connective tissue patterns" not in page.inner_text("#anatomy-heading")


def test_end_on_cut_fits_the_muscle_and_tracks_depth_at_the_same_scale(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#FJ1442")
    before = page.evaluate("view.getCamera()")
    page.click("#cut")
    page.click("[data-axis='1']")
    assert rendered_frame(page)["cutTriangles"] > 0
    middle = page.evaluate("view.getCamera()")
    assert middle["radius"] < before["radius"] * 0.4
    assert middle["target"][1] == pytest.approx(page.evaluate("view.getSlice()[3]"))
    page.fill("#slice-depth", "63")
    assert rendered_frame(page)["cutTriangles"] > 0
    upper = page.evaluate("view.getCamera()")
    assert upper["radius"] == pytest.approx(middle["radius"])
    assert upper["target"][1] > middle["target"][1] + 0.05
    page.click("#flip")
    assert page.evaluate("view.getCamera().pitch") < 0
    assert page.evaluate("view.getCamera().radius") == pytest.approx(middle["radius"])
    page.keyboard.press("=")
    zoom = page.evaluate("view.getCamera().radius")
    assert zoom < middle["radius"]
    page.fill("#slice-depth", "42")
    assert rendered_frame(page)["cutTriangles"] > 0
    assert page.evaluate("view.getCamera().radius") == pytest.approx(zoom)
    page.click("#close-cut")
    assert page.evaluate("view.getCamera()") == before


def test_software_wall_and_bone_sections_retain_tissue_ids_on_a_phone(studio):
    page, _ = studio
    disable_webgl2(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(STUDIO_URL + "#stomach-section")
    page.evaluate("window.app=__HWM_STUDIO_API__; window.view=app.explorer; app.setAnimationPaused(true)")
    assert not page.evaluate("app.isWebGL2Ready()")
    # Measure only samples whose displayed surface is also pickable.
    page.evaluate("""() => {
        window.tones = () => {
            const c=document.querySelector('canvas'), r=c.getBoundingClientRect();
            const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
            const result={};
            for(let y=0;y<c.height;y+=3) for(let x=0;x<c.width;x+=3){
                const p=4*(y*c.width+x);
                if(!pixels[p+3])continue;
                const key=view.pick(r.x+(x+.5)*r.width/c.width,r.y+(y+.5)*r.height/c.height);
                if(key)(result[key]??=new Set()).add(pixels[p+1]);
            }
            return Object.fromEntries(Object.entries(result).map(([key,set])=>[key,set.size]));
        };
    }""")
    page.wait_for_function("view.getDigestiveMode()==='section' && tones().FJ2564>145")
    assert page.evaluate("app.getDiagnostics().cutTriangles") > 0
    initial = page.evaluate("view.getViewCode()")
    page.fill("#slice-depth", "47")
    page.wait_for_function("view.getSlice() && tones().FJ2564>145")
    assert initial != page.evaluate("view.getViewCode()")

    # Tongue and jaw use different materials in a shared oral section.
    page.evaluate("location.hash='oral-cavity'")
    page.wait_for_function("view.getDigestiveMode()==='oral' && tones().FJ2761>45")
    oral = page.evaluate("tones()")
    assert oral["FJ2761"] > 45 and oral["FJ3289"] > 140

    # Preserve the distinct disc between the two cut vertebrae.
    page.evaluate("location.hash='l4-l5-section'")
    page.wait_for_function("view.getSpineMode()==='section' && tones().FJ3216>70")
    column = page.evaluate("tones()")
    assert min(column["FJ3165"], column["FJ3168"]) > 160 and column["FJ3216"] > 70
    assert page.evaluate("code=>view.openViewCode(code)", initial)
    page.wait_for_function("tones().FJ2564>145")
    assert page.evaluate("view.getViewCode()") == initial


def test_stomach_exposes_pickable_interior_across_slices(studio):
    page, _ = studio
    open_studio(page, "#system-digestive")
    assert page.evaluate("view.visit('FJ2564')")
    page.wait_for_function("view.getIsolated()==='FJ2564' && !view.getMotion()")
    page.click("#cut")
    for depth in ("57", "42"):
        page.fill("#slice-depth", depth)
        assert rendered_frame(page)["cutTriangles"] > 0
        assert page.evaluate("view.getSelection()") == "FJ2564"
        assert page.evaluate("""() => {
            const box = document.querySelector('canvas').getBoundingClientRect();
            return view.pick(box.x + .55*box.width, box.y + .47*box.height);
        }""") == "FJ2564"
    page.click("#close-cut")
    assert not page.evaluate("view.getSlice()")


def test_digestive_landmarks_exclude_guides_and_restore_the_same_cut(studio):
    page, _ = studio
    open_studio(page, "#pancreas-ducts")
    page.evaluate("app.setAnimationPaused(true)")
    assert page.evaluate("view.getDigestiveMode()") == "ducts"
    assert page.locator("[data-gut-part]").count() == 3
    assert page.is_hidden("#hwm-l3-subfocus")
    camera = page.evaluate("view.getCamera()")
    code = page.evaluate("view.getViewCode()")
    assert "/-/-/gut_ducts/" in code
    # The pancreas and duodenum are just landmarks while inspecting ducts.
    for key in ("FJ2629", "FJ2573"):
        invalid = code.replace("/-/-/gut_ducts/", f"/-/{key}/gut_ducts/")
        assert not page.evaluate("s => view.openViewCode(s)", invalid)
        assert not page.evaluate("id => view.setDigestiveMode('ducts', id)", key)
    assert page.evaluate("view.getViewCode()") == code
    page.click("[data-gut=pancreas]")
    assert page.evaluate("view.getCamera()") == camera
    assert page.locator("[data-gut-part=FJ2629]").count() == 1
    page.click("[data-gut-view=stomach]")
    page.click("[data-gut=section]")
    assert rendered_frame(page)["cutTriangles"] > 0
    section = page.evaluate("view.getViewCode()")
    page.click("[data-gut=gastric]")
    assert not page.evaluate("view.getSlice()")
    assert page.locator("[data-gut-part]").count() == 14
    page.select_option("#gut-select", "small")
    assert page.locator("[data-gut-part]").count() == 56
    page.click("[data-gut=jejunum]")
    assert page.locator("[data-gut-part]").count() == 23
    page.click("[data-gut=ileum]")
    assert page.locator("[data-gut-part]").count() == 31
    assert page.evaluate("s => view.openViewCode(s)", section)
    assert page.evaluate("view.getDigestiveMode()") == "section"
    assert page.evaluate("view.getViewCode()") == section


def test_oral_section_and_digestive_labels_on_narrow_screen(studio):
    page, _ = studio
    page.set_viewport_size({"width": 320, "height": 670})
    open_studio(page, "#oral-cavity")
    assert page.evaluate("view.getSlice()")[0] == -1
    assert rendered_frame(page)["cutTriangles"] > 0
    assert page.locator("#gut-select option").count() == 19
    page.select_option("#gut-select", "pancreatic")
    page.wait_for_function("""() => {
        const labels = [...document.querySelectorAll('.callout:not([hidden])')];
        return labels.length >= 2 && labels.every(el => el.title);
    }""")
    assert page.evaluate("""() => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].every(el => {
            const text = el.firstElementChild;
            return text.scrollWidth <= text.clientWidth + 1 &&
                view.pick(rect.x + +el.dataset.x, rect.y + +el.dataset.y) === el.dataset.key;
        });
    }""")


@pytest.mark.parametrize("route", ["#eye", "#kidney-interior"])
def test_full_resolution_id_map_is_reused_only_for_the_drawn_frame(studio, route):
    page, _ = studio
    if route == "#kidney-interior":
        # The narrow, tall viewport used to get one ID per 3x3 block. On
        # the oblique cut the cortex marker could then land on pyramid F.
        session = page.context.new_cdp_session(page)
        session.send("Emulation.setDeviceMetricsOverride", {
            "width": 393, "height": 852, "deviceScaleFactor": 3, "mobile": True,
        })
    open_studio(page, route)
    page.evaluate("app.setAnimationPaused(true)")
    page.wait_for_selector(".callout:visible")
    if route == "#kidney-interior":
        page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
        assert page.evaluate("""() => {
            const canvas = document.querySelector('canvas');
            const cortex = document.querySelector('.callout[data-key=renal-l-cortex]');
            return canvas.height > 960 && +cortex.dataset.x > canvas.clientWidth * .65;
        }""")
    results = page.evaluate("""() => {
        const c = document.getElementById('hwm-gl-canvas'), gl = c.getContext('webgl2');
        const rect = c.getBoundingClientRect();
        const labels = [...document.querySelectorAll('.callout:not([hidden])')].map(t => t.dataset);
        const read = gl.readPixels;
        let count = 0;
        gl.readPixels = function(...args) {count++; return read.apply(this, args);};
        try {
            const sample = p => view.pick(rect.x + Number(p.x), rect.y + Number(p.y));
            const cached = labels.map(sample);
            const first = count;
            // Force a fresh frame and compare before its next asynchronous read.
            app.renderFrameNow(.5);
            const direct = labels.map(sample);
            return [labels.map(t => t.key), cached, direct, first, count - first];
        } finally {gl.readPixels = read;}
    }""")
    labels, cached, direct, first, second = results
    assert labels and labels == cached == direct
    assert first == 0
    assert second == len(labels)


def test_new_view_cancels_pending_gpu_labels(studio):
    page, _ = studio
    # Keep a real read outstanding while navigating. A stale transfer must
    # never relabel another organ or leave a pixel pack buffer bound.
    page.add_init_script("""(() => {
        const proto = WebGL2RenderingContext.prototype;
        const wait = proto.clientWaitSync, dispose = proto.deleteSync;
        window.pending = null;
        proto.clientWaitSync = function(sync, ...args) {
            if (!window.pending) window.pending = sync;
            if (window.pending === sync) return this.TIMEOUT_EXPIRED;
            return wait.call(this, sync, ...args);
        };
        proto.deleteSync = function(sync) {
            if (sync === window.pending) window.disposed = true;
            return dispose.call(this, sync);
        };
    })()""")
    open_studio(page, "#eye")
    page.wait_for_function("!!window.pending")
    assert page.evaluate("view.visit('FJ2420')")
    page.wait_for_selector(".callout[data-key=FJ2420]:visible")
    assert page.evaluate("""() => {
        const gl = document.getElementById('hwm-gl-canvas').getContext('webgl2');
        return window.disposed && !gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING)
            && gl.getError() === gl.NO_ERROR;
    }""")


def test_selection_and_context_recovery(studio):
    page, _ = studio
    open_studio(page, "#heart-section")
    page.fill("#slice-depth", "54")
    page.wait_for_function("!view.getMotion() && document.querySelector('.callout:not([hidden])')")
    before = page.evaluate("[view.getSelection(),view.getSlice(),view.getCamera()]")
    page.evaluate("""() => {
        window.gl = document.querySelector('canvas').getContext('webgl2');
        window.loss = gl.getExtension('WEBGL_lose_context');
        loss.loseContext();
    }""")
    page.wait_for_function("app.getDiagnostics().contextLost")
    assert not page.evaluate("app.isWebGL2Ready()")
    assert page.is_visible("#render-status")
    page.evaluate("loss.restoreContext()")
    page.wait_for_function("app.isWebGL2Ready() && !app.getDiagnostics().contextLost")
    assert page.evaluate("[view.getSelection(),view.getSlice(),view.getCamera()]") == before
    assert page.is_hidden("#render-status")
    assert page.evaluate("gl.getError()") == 0
    page.click("[data-chapter=skin]")
    page.click(".callout[data-key=skin-sweat]")
    assert page.evaluate("view.getSelection()") == "skin-sweat"


def test_touching_a_label_with_one_finger_preserves_two_finger_gestures(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    session = page.context.new_cdp_session(page)
    session.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 2})
    open_studio(page, "#heart-four-chamber")

    def touch(kind, *points):
        session.send("Input.dispatchTouchEvent", {
            "type": "touch" + kind,
            "touchPoints": [{"id": i + 1, "x": x, "y": y} for i, (x, y) in enumerate(points)],
        })

    def landmark():
        page.wait_for_selector(".callout:visible")
        return page.evaluate("""() => {
            const button = document.querySelector('.callout:not([hidden])');
            const r = button.getBoundingClientRect();
            return [button.dataset.key, r.x+r.width/2, r.y+r.height/2];
        }""")

    # A label lies above the canvas. Motion can hide it before either finger lifts.
    _, x, y = landmark()
    before = page.evaluate("view.getCamera()")
    assert page.evaluate("document.elementFromPoint(195, 400).tagName") == "CANVAS"
    dx = 24 if x < 195 else -24
    touch("Start", (195, 400), (x, y))
    touch("Move", (195 + dx, 400), (x + dx, y))
    touch("End")
    page.wait_for_function("!view.getMotion()")
    moved = page.evaluate("view.getCamera()")
    assert moved["target"] != before["target"]
    for field in ("yaw", "pitch", "radius"):
        assert moved[field] == pytest.approx(before[field])
    assert page.is_hidden("#mobile-selection")

    # A stationary tap still chooses the named part, without a second click.
    key, x, y = landmark()
    page.evaluate("""() => {
        window.labelClicks = 0;
        document.querySelector('#hwm-callout-layer').addEventListener('click', () => labelClicks++);
    }""")
    touch("Start", (x, y))
    touch("End")
    page.wait_for_selector("#mobile-selection:visible")
    assert page.evaluate("view.getSelection()") == key
    assert page.evaluate("labelClicks") == 0
    session.detach()


def test_mobile_and_five_scales(studio):
    page, _ = studio
    open_studio(page, "#overview")
    for scale in range(1, 6):
        page.evaluate("s => {app.setScale(s, true); app.renderFrameNow(.5)}", scale)
        assert rendered_frame(page)["activeScale"] == scale
    page.set_viewport_size({"width": 390, "height": 844})
    page.click("button[data-scale='1']")
    page.wait_for_selector(".callout:visible")
    assert page.evaluate("""() => {
      const el = document.getElementById('hwm-topbar');
      const canvas = document.querySelector('canvas');
      if (el.scrollWidth > el.clientWidth || canvas.clientHeight < innerHeight*.6) return false;
      const labels = [...document.querySelectorAll('.callout:not([hidden])')].map(b=>b.getBoundingClientRect());
      return labels.length > 1 && labels.every((a,i) => labels.slice(i+1).every(b =>
        b.left>=a.right || b.right<=a.left || b.bottom<=a.top || b.top>=a.bottom));
    }""")
    page.keyboard.press("/")
    page.fill("#find", "FJ2420")
    page.keyboard.press("Enter")
    assert page.evaluate("view.getIsolated()") == "FJ2420"


def test_motion_pass_returns_to_detailed_skin(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#system-integumentary")
    page.wait_for_selector(".callout[data-key=skin-follicle]:visible")
    initial = page.evaluate("""() => {
        const c = document.querySelector('canvas');
        window.restImage = c.toDataURL();
        return app.getDiagnostics().triangleCount;
    }""")
    moving = page.evaluate("""() => {
        const c = document.querySelector('canvas');
        for (const key of ['ArrowLeft', 'ArrowRight']) {
          c.dispatchEvent(new KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
          app.renderFrameNow(.5);
        }
        const gl = c.getContext('webgl2');
        return [view.getMotion(), app.getDiagnostics().triangleCount, gl.getError()];
    }""")
    assert moving[0] and 0 < moving[1] < initial and moving[2] == 0
    page.wait_for_function("!view.getMotion()")
    assert page.evaluate("app.getDiagnostics().triangleCount") >= 200_000
    assert page.evaluate("document.querySelector('canvas').toDataURL() === window.restImage")
    page.wait_for_selector(".callout[data-key=skin-follicle]:visible")
    assert page.evaluate("""() => {
        const marker = document.querySelector('.callout[data-key=skin-follicle]');
        const box = document.querySelector('canvas').getBoundingClientRect();
        return view.pick(box.x + Number(marker.dataset.x), box.y + Number(marker.dataset.y));
    }""") == "skin-follicle"


def test_local_mesh_is_excluded_from_standalone_snapshot(studio, tmp_path):
    page, _ = studio
    open_studio(page, "#overview")
    page.click("[data-panel=simulate]")
    local_name = "synthetic_sample_42.obj"
    body = b"# sample_42_local\nv 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n"
    page.set_input_files(
        "#mesh-file-input", {"name": local_name, "mimeType": "model/obj", "buffer": body}
    )
    page.wait_for_selector("[data-revert-slot]")
    assert page.evaluate("app.getSelectedComponent().custom_mesh_name") == local_name
    assert page.is_hidden("#show-code")
    assert page.evaluate("view.getViewCode()") is None
    with page.expect_download() as download:
        page.click("#btn-export-html")
    file = tmp_path / "studio.html"
    download.value.save_as(file)
    snapshot = file.read_text(encoding="utf-8")
    assert local_name not in snapshot and "sample_42_local" not in snapshot
    assert not verify_zero_cdn_html(snapshot)
    page.click("[data-revert-slot]")
    assert not page.evaluate("app.getSelectedComponent().custom_mesh_name")


def test_snapshot_restores_cut_without_live_requests(studio, tmp_path):
    page, documents = studio
    open_studio(page, "#heart-section")
    page.fill("#slice-depth", "55")
    page.click("#zoom-in")
    page.wait_for_function("!view.getMotion()")
    before = page.evaluate("[view.getSelection(),view.getSlice(),view.getCamera()]")
    with page.expect_download() as download:
        page.click("#btn-export-html")
    destination = tmp_path / "study.html"
    download.value.save_as(destination)
    documents[STUDIO_URL] = destination.read_text(encoding="utf-8")
    open_studio(page)
    assert page.evaluate("[view.getSelection(),view.getSlice(),view.getCamera()]") == before
    assert page.input_value("#slice-depth") == "55"


def test_locate_a_structure_and_restore_bilingual_view(studio, tmp_path):
    page, documents = studio
    open_studio(page, "#system-integumentary")
    page.click("#language")
    page.keyboard.press("/")
    page.fill("#find", "왼쪽가자미근")
    page.keyboard.press("Enter")
    assert page.evaluate("app.getActiveScale()") == 2
    assert page.evaluate("view.getIsolated()") == "FJ1437M"
    assert page.locator("h1").inner_text() == "왼쪽 가자미근"
    page.click("[data-location=body]")
    page.wait_for_selector(".callout.active[data-key=FJ1437M]:visible")
    body = page.evaluate("view.getCamera()")
    page.click("[data-location=near]")
    assert page.evaluate("view.getCamera().radius") < body["radius"]
    assert page.evaluate("view.getSelection()") == "FJ1437M"
    page.click("#restore")
    assert page.evaluate("view.getLocation()") == "body"
    assert page.evaluate("view.getCamera()") == body

    with page.expect_download() as download:
        page.click("#btn-export-html")
    destination = tmp_path / "locator.html"
    download.value.save_as(destination)
    documents[STUDIO_URL] = destination.read_text(encoding="utf-8")
    open_studio(page)
    assert page.locator("html").get_attribute("lang") == "ko"
    assert page.evaluate("[view.getSelection(), view.getLocation(), view.getCamera()]") == [
        "FJ1437M", "body", body,
    ]
    page.click("#cut")
    assert page.evaluate("view.getSlice() && view.getLocation()===null")
    page.click("#restore")
    assert page.evaluate("view.getLocation()==='body' && !view.getSlice()")
    assert not page.evaluate("view.locate('unsupported')")
    page.click("[data-location=part]")
    assert page.evaluate("view.getLocation()") is None
    assert page.evaluate("view.getIsolated()") == "FJ1437M"


def test_small_part_location_and_navigation(studio):
    page, _ = studio
    page.set_viewport_size({"width": 390, "height": 844})
    open_studio(page, "#FJ2420")
    assert page.evaluate("app.getActiveScale()") == 3
    page.click("[data-location=body]")
    page.wait_for_selector(".callout.active[data-key=FJ2420]:visible")
    assert page.evaluate("view.visit('FJ1742') && view.locate('near')")
    assert page.evaluate("app.getActiveScale()") == 4
    assert page.evaluate("view.getCamera().yaw") == pytest.approx(1.5707963)
    page.wait_for_selector(".callout.active[data-key=FJ1742]:visible")
    page.evaluate("view.showSkin()")
    assert page.is_hidden("#location-tools")
    assert not page.evaluate("view.locate('body')")
    assert page.evaluate("view.isSkinStudy() && !view.getLocation()")


def test_cardiac_sections_restore_the_oblique_plane_and_valve_selection(studio):
    page, _ = studio
    open_studio(page, "#heart-four-chamber")
    assert page.evaluate("view.getHeartMode()") == "heart-four-chamber"
    assert page.locator("#heart-select option").count() == 15
    page.fill("#find", "네 방 단면")
    page.wait_for_selector("#matches [data-key=heart-four-chamber]")
    page.keyboard.press("Escape")
    page.click("#language")
    assert page.inner_text("#heart-title") == "네 방 단면"
    page.click("#language")
    assert page.inner_text("#heart-title") == "Four-chamber section"
    assert page.locator("[data-heart-view][aria-current=true]").count() == 1
    assert rendered_frame(page)["cutTriangles"] > 0
    plane = page.evaluate("view.getSlice()")
    assert all(abs(x) > 0.2 for x in plane[:3])
    page.fill("#slice-depth", "54")
    moved = page.evaluate("view.getSlice()")
    assert moved[:3] == plane[:3] and moved[3] > plane[3]
    page.click("#flip")
    assert page.evaluate("view.getSlice()") == [-x for x in moved]
    code = page.evaluate("view.getViewCode()")
    assert "/3,54,1/" in code
    for invalid in (code.replace("/heart/", "/L3/"), code.replace("four-chamber", "mitral")):
        assert not page.evaluate("s=>view.openViewCode(s)", invalid)
    page.click("[data-axis='1']")
    assert page.evaluate("view.getSlice()[1]") == 1
    page.click("#heart-next")
    assert page.evaluate("view.getHeartMode()") == "heart-short-axis"
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getSlice()") == [-x for x in moved]
    page.select_option("#heart-select", "heart-mitral")
    assert not page.evaluate("view.getSlice()")
    assert page.is_hidden("#heart-oblique")
    assert page.locator("[data-heart-part]").count() == 4
    page.click(".callout[data-key=FJ2420]:visible")
    assert page.evaluate("view.getSelection()") == "FJ2420"
    assert "/FJ2420/heart-mitral/" in page.evaluate("view.getViewCode()")
    page.select_option("#heart-select", "heart-coronary")
    assert page.locator("[data-heart-part]").count() == 104
    assert not page.locator("[data-heart-part=FJ2428]").count()
    # During a drag, only the wall prepass, the translucent wall and
    # the 104 full-detail vessel pieces contribute to this count.
    triangles = page.evaluate("""() => {
        const c = document.querySelector('canvas');
        c.dispatchEvent(new KeyboardEvent('keydown', {key:'ArrowRight', bubbles:true, cancelable:true}));
        app.renderFrameNow(.5);
        return app.getDiagnostics().triangleCount;
    }""")
    assert triangles == 2 * 267136 + 142586
    assert page.evaluate("view.setHeartMode('heart-section')")
    assert page.evaluate("view.getSlice()[2]") == -1
    assert page.input_value("#slice-depth") == "60"


@pytest.mark.parametrize("software", [False, True], ids=["webgl2", "canvas2d"])
@pytest.mark.parametrize("width,height", [(1180, 780), (1024, 768)])
def test_left_outflow_keeps_all_aortic_cusps_and_mitral_leaflets_pickable(studio, software, width, height):
    page, _ = studio
    page.set_viewport_size({"width": width, "height": height})
    open_studio(page, "#heart-left-outflow", software=software)
    page.evaluate("app.setAnimationPaused(true)")
    page.wait_for_selector(".callout[data-key=FJ2426]:visible")
    hits = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.callout:not([hidden])'), ({dataset: d}) =>
            [d.key, view.pick(box.x + Number(d.x), box.y + Number(d.y))]);
    }""")
    # At tablet width the last leaflet is outside the center band. Its
    # neighbor can still move to the other column to make room for it.
    aortic = {"FJ2426", "FJ2431", "FJ2435"}
    mitral = {"FJ2420", "FJ2432"}
    assert (aortic | mitral) <= {key for key, _ in hits}
    assert all(key == picked for key, picked in hits)


def test_heart_flow_preserves_individual_leaflets_and_history(studio, tmp_path):
    page, documents = studio
    open_studio(page, "#heart-flow")
    assert page.evaluate("app.getSubFocus()") == "heart"
    assert page.evaluate("view.getFlowStep()") == 1
    assert page.locator("#path-back").is_disabled()
    ids = [3645, 2424, 2421, 2423, 2417, 2966, 2925, 2425, 2420, 2422, 2426, 3413]
    for index, part in enumerate(ids, start=1):
        if index > 1:
            page.click("#path-forward")
        page.wait_for_selector(f".callout.active[data-key=FJ{part}]:visible")
        assert page.evaluate("view.getFlowStep()") == index
        assert page.locator("#path-list").input_value() == str(index)
        assert page.evaluate("view.getSelection()") == f"FJ{part}"
    assert page.locator("#path-forward").is_disabled()
    assert not page.evaluate("view.showFlowStep(0) || view.showFlowStep(13)")
    page.select_option("#path-list", "3")
    assert page.locator("[data-flow-part]").count() == 3
    page.click("[data-flow-part=FJ2433]")
    assert page.evaluate("!view.getFlowStep() && view.getIsolated()==='FJ2433'")
    page.click("#restore")
    assert page.evaluate("view.getFlowStep()") == 3
    page.click("#language")
    assert page.locator("#path-list option:checked").inner_text() == "삼첨판"
    with page.expect_download() as download:
        page.click("#btn-export-html")
    destination = tmp_path / "guide.html"
    download.value.save_as(destination)
    documents[STUDIO_URL] = destination.read_text(encoding="utf-8")
    open_studio(page)
    assert page.evaluate("view.getFlowStep()") == 3
    assert page.locator("h1").inner_text() == "삼첨판"
    page.click("#path-back")
    assert page.evaluate("view.getFlowStep()") == 2
    page.click("#path-close")
    assert page.is_hidden("#heart-guide")


def test_reference_view_code_round_trip_by_search_and_fragment(studio):
    page, _ = studio
    # A browser-local clipboard stand-in, isolated from the actual device.
    page.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{
        writeText:async value=>{window.testClipboard=value}
    }});""")
    open_studio(page, "#heart-section")
    page.fill("#slice-depth", "55")
    page.wait_for_function("view.getSlice()?.[2] === -1 && !view.getMotion()")
    page.click("#show-code")
    assert page.locator("#view-dialog").is_visible()
    assert page.is_hidden("#view-format")
    token = page.input_value("#view-code")
    assert token.startswith("#atlas/1/heart/organ_heart/")
    assert "://" not in token and "file:" not in token
    assert "2,55," in token and len(token) < 512
    page.click("#copy-code")
    assert page.evaluate("window.testClipboard") == token
    page.keyboard.press("Escape")
    assert page.is_hidden("#view-dialog")
    page.click("[data-panel=index]")
    page.click("[data-chapter=skin]")
    page.click("[data-skin-mode=inside]")
    page.click("[data-tissue=skin-arteriole] button:last-child")
    skin = page.evaluate("view.getViewCode()")
    assert "/skin-arteriole/" in skin
    page.keyboard.press("/")
    page.fill("#find", token)
    page.keyboard.press("Enter")
    page.wait_for_selector("#section-tools")
    assert page.input_value("#slice-depth") == "55"
    assert page.evaluate("view.getViewCode()") == token
    page.click("#restore")
    assert page.evaluate("view.getViewCode()") == skin
    # Ignore unknown versions, unrecognized anatomy, invalid poses and
    # non-reference data. None of these should change the open view.
    invalid = [
        token.replace("#atlas/1/", "#atlas/9/"),
        token.replace("organ_heart", "unknown"),
        token.replace("/2,55,", "/2,120,"),
        token.rsplit(",", 1)[0] + ",NaN",
        token + "/custom.obj",
    ]
    for code in invalid:
        assert not page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == skin
    before = page.evaluate("view.getCamera()")
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(STUDIO_URL + skin)
    page.wait_for_selector(".callout[data-key=skin-sebaceous]:visible")
    assert page.evaluate("view.isInsideSkin()")
    assert page.evaluate("view.getCamera().radius") > before["radius"]
    assert page.evaluate("view.getCamera().target") == pytest.approx(before["target"])
    assert page.evaluate("document.documentElement.scrollWidth") == 390


def test_software_atlas_uses_same_parts_and_click_targets(studio):
    page, _ = studio
    disable_webgl2(page)
    page.goto(STUDIO_URL + "#system-integumentary")
    page.wait_for_selector(".callout[data-key=skin-follicle]:visible")
    page.evaluate("window.app=window.__HWM_STUDIO_API__;window.view=app.explorer")
    assert not page.evaluate("app.isWebGL2Ready()")
    assert page.evaluate("view.isSkinStudy() && view.getPartCount()===2234")
    assert page.is_hidden("#render-status")
    assert page.is_visible(".toolbar")
    assert page.is_hidden("#rotate")
    assert page.is_hidden("#freeze")
    assert page.evaluate("app.getDiagnostics().triangleCount") > 100_000
    # The illustration is projected from the 3D mesh. Moving the camera must
    # change the visible surface and the ID buffer at the same time.
    sample = """() => {
      const c = document.querySelector('canvas'), g = c.getContext('2d');
      const pixels = g.getImageData(0,0,c.width,c.height).data;
      let sum = 0;
      for(let i=3;i<pixels.length;i+=68) sum += pixels[i];
      return sum;
    }"""
    first = page.evaluate(sample)
    assert first > 0
    camera = page.evaluate("view.getCamera()")
    frames = page.evaluate("app.getDiagnostics().frameCount")
    page.locator("#hwm-gl-canvas").focus()
    page.keyboard.press("ArrowLeft")
    page.wait_for_function("n => app.getDiagnostics().frameCount > n && !view.getMotion()", arg=frames)
    page.wait_for_function("view.getCamera().yaw !== " + str(camera["yaw"]))
    page.wait_for_selector(".callout[data-key=skin-sweat]:visible")
    assert page.evaluate(sample) != first
    page.click("[data-skin-mode=inside]")
    page.wait_for_selector(".callout[data-key=skin-sebaceous]:visible")
    assert page.evaluate("view.isInsideSkin()")
    page.select_option("#skin-select", "skin-root")
    page.wait_for_selector(".callout[data-key=skin-shaft]:visible")
    assert page.evaluate("app.getDiagnostics().cutTriangles") > 0
    # Two differently stained sheaths still share one follicle ID. Likewise
    # the shaft is a single pick target even where its layers meet the cut.
    assert page.evaluate("""() => {
        const c = document.querySelector('canvas'), r = c.getBoundingClientRect();
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let inner = 0, outer = 0, shaft = 0, rim = 0;
        for (let y=0; y<c.height; y+=5) for (let x=0; x<c.width; x+=5) {
            const i = 4*(y*c.width+x);
            if (!pixels[i+3]) continue;
            const key = view.pick(r.left+(x+.5)*r.width/c.width, r.top+(y+.5)*r.height/c.height);
            const red = pixels[i], green = pixels[i+1], blue = pixels[i+2];
            if (key === 'skin-follicle') {
                if (red>161 && green>138 && blue>105) inner++;
                if (red>140 && red>1.51*green && blue<136) outer++;
            } else if (key === 'skin-shaft') {
                if (red<134 && green<84) shaft++;
                if (red>159 && green>93) rim++;
            }
        }
        return inner>100 && outer>100 && shaft>100 && rim>10;
    }""")
    page.evaluate("location.hash='brain-section'")
    page.wait_for_selector(".callout[data-key=FJ1742]:visible")
    assert page.evaluate("view.getSlice()[0]") == -1
    hits = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(box.left+Number(b.dataset.x),box.top+Number(b.dataset.y))]);
    }""")
    assert len(hits) >= 3 and all(label == hit for label, hit in hits)
    page.evaluate("location.hash='heart-section'")
    page.wait_for_selector(".callout[data-key=FJ2428]:visible")
    assert page.evaluate("view.getSlice()?.[2] === -1 && app.getDiagnostics().cutTriangles > 0")
    # Samples on a cut wall and a leaflet must retain their different
    # materials, even though the resolved color and hit maps share a pass.
    material = page.evaluate("""() => {
        const c = document.querySelector('canvas'), r = c.getBoundingClientRect();
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const wall = new Set(), leaf = new Set();
        let black = 0;
        for (let y=0; y<c.height; y+=6) for(let x=0; x<c.width; x+=6) {
            const i = 4*(y*c.width+x);
            if (!pixels[i+3]) continue;
            const id = view.pick(r.left+(x+.5)*r.width/c.width,r.top+(y+.5)*r.height/c.height);
            const red=pixels[i], green=pixels[i+1], blue=pixels[i+2];
            if(id==='FJ2428'){
                if(!red && !green && !blue)black++;
                if(red>1.6*green)wall.add(red);
            }
            if(['FJ2420','FJ2432','FJ2421','FJ2433','FJ2436'].includes(id)
                && green>115 && red<1.53*green)leaf.add(red);
        }
        return [black,wall.size,leaf.size];
    }""")
    assert material[0] == 0 and material[1] > 45 and material[2] > 8, material
    assert page.evaluate("view.showFlowStep(9)")
    page.wait_for_selector(".callout[data-key=FJ2420]:visible")
    assert page.evaluate("view.getSelection()") == "FJ2420"
    page.keyboard.press("/")
    page.fill("#find", "왼쪽가자미근")
    page.keyboard.press("Enter")
    page.wait_for_selector(".callout[data-key=FJ1437M]:visible")
    page.click("[data-location=body]")
    assert page.evaluate("view.getLocation()") == "body"
    page.evaluate("app.setScale(5)")
    page.wait_for_selector("#render-status")
    assert page.is_hidden(".toolbar")
    page.wait_for_function("app.getDiagnostics().triangleCount === 0")
    page.keyboard.press("/")
    page.fill("#find", "heart")
    page.keyboard.press("Enter")
    page.wait_for_selector(".callout[data-key=FJ2428]:visible")
    assert page.is_hidden("#render-status")
    assert page.evaluate("view.getSelection()") == "organ_heart"
    # The intermediate 2D diagnostic view may have resized the canvas.
    assert page.evaluate("""() => {
        const c=document.querySelector('canvas');
        const d=app.getDiagnostics().viewport;
        return c.width===d[0] && c.height===d[1];
    }""")


def test_without_drawing_context_retains_inspector_and_search(studio):
    page, _ = studio
    page.add_init_script("""const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(kind, opts) {
          return this.id === 'hwm-gl-canvas' ? null : get.call(this, kind, opts);
        };""")
    page.goto(STUDIO_URL)
    page.wait_for_selector("#render-status")
    assert page.is_hidden("#hwm-callout-layer")
    assert page.is_disabled("#open-atlas") and page.is_hidden("#all-views")
    assert page.is_hidden(".toolbar")
    page.keyboard.press("/")
    page.fill("#find", "heart")
    page.keyboard.press("Enter")
    assert page.locator("h1").inner_text() == "Heart"
    assert page.is_visible("#hwm-inspector-panel")


def test_software_cerebellar_section_and_shifted_hemispheres(studio):
    page, _ = studio
    disable_webgl2(page)
    page.goto(STUDIO_URL + "#brain-arbor")
    page.wait_for_selector(".callout[data-key=FJ1731]:visible")
    page.evaluate("window.app=window.__HWM_STUDIO_API__;window.view=app.explorer")
    assert not page.evaluate("app.isWebGL2Ready()")
    # Sample the actual picked surfaces. The pale core and the warmer
    # margin are on one cerebellar mesh, each with continuous shading.
    tones = page.evaluate("""() => {
        const c = document.querySelector('canvas'), r = c.getBoundingClientRect();
        const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const core = new Set(), border = new Set();
        for(let y=0; y<c.height; y+=6) for(let x=0; x<c.width; x+=6) {
            const i = 4*(y*c.width+x);
            if(!data[i+3])continue;
            const id = view.pick(r.x+(x+.5)*r.width/c.width,r.y+(y+.5)*r.height/c.height);
            if(id!=='FJ1781' && id!=='FJ1830')continue;
            const red=data[i], green=data[i+1];
            if(green>167 && red<1.38*green)core.add(green);
            if(green>45 && red>1.73*green)border.add(green);
        }
        return [core.size, border.size];
    }""")
    assert min(tones) > 24, tones
    page.click("#language")
    page.select_option("#brain-select", "brain-hemispheres")
    page.wait_for_selector(".callout[data-key=FJ1742]:visible")
    assert page.evaluate("""() =>
        [...document.querySelectorAll('.callout:not([hidden]) span')].every(el =>
            el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= 36)
    """)
    page.click("#cut")
    page.click("[data-axis='2']")
    page.wait_for_selector(".callout[data-key=FJ1742]:visible")
    assert page.evaluate("view.getSlice()[2] === -1 && app.getDiagnostics().cutTriangles > 0")
    hits = page.evaluate("""() => {
        const r = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key,view.pick(r.left+Number(b.dataset.x),r.top+Number(b.dataset.y))]);
    }""")
    assert len(hits) >= 3 and all(a == b for a, b in hits), hits


def test_neural_gallery_preserves_planes_and_excludes_orientation_guides(studio):
    page, _ = studio
    open_studio(page, "#brain-lobes")
    assert page.locator("#brain-select option").count() == 21
    assert page.locator(".cortex-legend li").count() == 6
    assert page.locator("[data-brain-part]").count() == 36
    assert page.evaluate("view.search('소뇌 시상 단면')[0]") == "brain-arbor"
    page.click("#brain-next")
    assert page.evaluate("view.getBrainMode()") == "brain-central"
    assert page.locator("[data-brain-part]").count() == 4
    page.click("[data-brain-view='brain-plexus']")
    assert page.locator("[data-brain-part]").count() == 2
    assert not page.locator("[data-brain-part=FJ1767]").count()
    page.wait_for_selector(".callout[data-key=FJ1755]:visible")
    page.wait_for_selector(".callout[data-key=FJ1803]:visible")
    hits = page.evaluate("""() => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(rect.x + Number(b.dataset.x), rect.y + Number(b.dataset.y))]);
    }""")
    assert sorted(a for a, _ in hits) == ["FJ1755", "FJ1803"]
    assert all(a == b for a, b in hits)
    page.click(".callout[data-key=FJ1755]")
    code = page.evaluate("view.getViewCode()")
    assert "/FJ1755/brain-plexus/" in code
    for invalid in (code.replace("/L4/", "/L3/"), code.replace("FJ1755", "FJ1767")):
        assert not page.evaluate("s=>view.openViewCode(s)", invalid)
    page.select_option("#brain-select", "brain-arbor")
    assert rendered_frame(page)["cutTriangles"] > 0
    plane = page.evaluate("view.getSlice()")
    assert plane[:3] == [-1, 0, 0]
    page.click("#flip")
    assert page.evaluate("view.getSlice()") == [-v for v in plane]
    page.click("[data-brain-mode=midline]")
    assert page.evaluate("view.getSlice()") == plane
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getSelection()") == "FJ1755"
    page.click("#language")
    assert page.inner_text("#brain-title") == "맥락얼기"
    assert page.locator("[data-brain-view][aria-current=true]").count() == 1


def test_midline_labels_match_the_visible_cut(studio):
    page, _ = studio
    open_studio(page, "#brain-section")
    page.wait_for_function("view.getSlice()?.[0] === -1")
    page.evaluate("app.setAnimationPaused(true)")
    page.wait_for_selector(".callout[data-key=FJ1742]:visible")
    pairs = page.evaluate("""() => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(rect.x + Number(b.dataset.x), rect.y + Number(b.dataset.y))]);
    }""")
    assert len(pairs) >= 3
    assert all(expected == actual for expected, actual in pairs), pairs
    page.click("#restore")
    assert page.evaluate("view.getSlice()") is None


def test_cerebral_arteries_and_circle_of_willis(studio):
    page, _ = studio
    open_studio(page, "#brain-arteries")
    page.wait_for_selector(".callout[data-key^=FJ1725]:visible")
    assert page.evaluate("view.getBrainMode()") == "arteries"
    assert page.is_hidden("#hwm-inspector-panel")
    arteries = rendered_frame(page)
    # The translucent cortex must not intercept the visible arteries.
    hits = page.evaluate("""() => {
        const rect = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(rect.x + Number(b.dataset.x), rect.y + Number(b.dataset.y))]);
    }""")
    assert len(hits) >= 3 and all(label == hit for label, hit in hits)
    page.click("[data-brain-mode=circle]")
    page.wait_for_selector(".callout[data-key=FJ1655]:visible")
    assert page.locator("[data-artery]").count() == 5
    assert page.evaluate("view.getBrainMode()") == "circle"
    assert 177838 <= rendered_frame(page)["triangleCount"] < arteries["triangleCount"]
    page.click("[data-artery=FJ1713M]")
    assert page.evaluate("view.getSelection()") == "FJ1713M"
    code = page.evaluate("view.getViewCode()")
    assert "/cerebral_circle/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("/L4/", "/L3/"))
    page.click("[data-brain-mode=midline]")
    assert page.evaluate("view.getSlice()[0]") == -1
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    page.click("[data-brain-mode=surface]")
    assert page.evaluate("view.getBrainMode()") == "surface"
    assert page.evaluate("view.getSlice()") is None
    assert page.get_attribute("[data-brain-mode=surface]", "aria-pressed") == "true"


def test_separated_liver_segments_and_renal_views(studio):
    page, _ = studio
    open_studio(page, "#liver-segments")
    page.wait_for_function("document.querySelectorAll('.callout:not([hidden])').length === 10")
    assert page.evaluate("view.getAbdominalMode()") == "segments"
    pairs = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(box.x + Number(b.dataset.x), box.y + Number(b.dataset.y))]);
    }""")
    assert len(pairs) == 10 and all(label == hit for label, hit in pairs)
    # Two distinct atlas meshes carry the same Roman numeral VIII.
    # Preserve their displayed identifiers in the rasterized legend.
    page.evaluate("""() => {
        const g = document.querySelector('#image-preview').getContext('2d');
        const draw = g.fillText.bind(g);
        window.printed = new Set();
        g.fillText = (word, ...pos) => { printed.add(word); draw(word, ...pos); };
    }""")
    page.keyboard.press("p")
    page.wait_for_selector("#image-dialog[open] #download-image:enabled")
    assert page.evaluate("printed.has('VIII') && printed.has('FJ2823') && printed.has('FJ2824')")
    page.keyboard.press("Escape")
    for key in ("FJ2823", "FJ2824"):
        page.click(f".callout[data-key={key}]")
        assert page.evaluate("view.getSelection()") == key
        assert page.locator("[data-abdominal-part]").count() == 10
    code = page.evaluate("view.getViewCode()")
    assert "/liver_segments/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("/liver/", "/heart/"))
    page.click("#cut")
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("#liver-mode [data-abdomen=vessels]")
    assert page.evaluate("view.getSlice()") is None
    page.wait_for_selector(".callout[data-key=FJ2416]:visible")
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    page.click("#liver-mode [data-abdomen=ducts]")
    page.wait_for_selector(".callout[data-key=FJ2817]:visible")
    page.evaluate("location.hash='kidney-section'")
    page.wait_for_function("view.getAbdominalMode()==='section'")
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("#kidney-mode [data-abdomen=vessels]")
    page.wait_for_selector(".callout[data-key=FJ2046]:visible")
    page.click("#kidney-mode [data-abdomen=urinary]")
    page.wait_for_selector(".callout[data-key=FJ3144]:visible")
    assert page.evaluate("view.getIsolated()") == "urinary_tract"


def test_renal_gallery_keeps_the_organ_and_part_ids_separate(studio):
    page, _ = studio
    open_studio(page, "#kidneys")
    page.evaluate("app.setAnimationPaused(true)")
    page.click("#renal-open")
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    assert page.evaluate("view.getRenalMode()") == "kidney-interior"
    assert page.evaluate("view.getRenalPartCount()") == 46
    assert page.evaluate("view.getPartCount()") == 2234
    assert rendered_frame(page)["cutTriangles"] > 0
    assert page.evaluate("view.search('신장 내부')[0]") == "kidney-interior"
    assert page.evaluate("view.search('UBERON:0004200')[0]").startswith("renal-l-pyramid-")
    assert page.locator("#renal-select option").count() == 15
    assert page.locator("[data-renal-view]").count() == 15
    assert page.locator("[data-renal-part]").count() == 22
    # This specimen has its own CC BY credits. Inspect the actual text
    # rendered on the PNG preview, including the two source identifiers.
    page.evaluate("""() => {
        const g = document.querySelector('#image-preview').getContext('2d');
        const draw = g.fillText.bind(g);
        window.words = [];
        g.fillText = (word, ...pos) => { words.push(word); draw(word, ...pos); };
    }""")
    page.keyboard.press("p")
    page.wait_for_selector("#image-dialog[open] #download-image:enabled")
    credit = " ".join(page.evaluate("words"))
    assert "BodyParts3D" not in credit and "Browne & Heidi Schlehlein" in credit
    assert "10.48539/HBM759.JKKF.434" in credit and "10.48539/HBM364.QTSC.334" in credit
    assert "CC BY 4.0" in credit and "Human Reference Atlas" in credit
    page.keyboard.press("Escape")
    page.click(".callout[data-key=renal-l-cortex]")
    code = page.evaluate("view.getViewCode()")
    assert "/kidney-interior/" in code and "/renal-l-cortex/" in code
    for other in (code.replace("kidney-interior", "kidney-right"),
                  code.replace("renal-l-cortex", "FJ3145"), code.replace("/L3/", "/L1/")):
        assert not page.evaluate("s=>view.openViewCode(s)", other)
    page.click("#flip")
    assert rendered_frame(page)["cutTriangles"] > 0
    page.select_option("#renal-select", "kidney-papilla")
    page.click(".callout[data-key=renal-r-papilla-e]")
    page.click("[data-renal-peer=renal-r-pyramid-e]")
    assert page.evaluate("view.getSelection()") == "renal-r-pyramid-e"
    assert page.locator("[data-renal-part]").count() == 2
    page.click("#isolate")
    assert page.evaluate("view.getIsolated()") == "renal-r-pyramid-e"
    isolated = page.evaluate("view.getViewCode()")
    assert "/renal-r-pyramid-e/" in isolated
    wrong = isolated.split("/")
    wrong[7] = "organ_heart"
    assert not page.evaluate("s=>view.openViewCode(s)", "/".join(wrong))
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    page.click("[data-renal-view=kidney-layers]")
    assert page.evaluate("view.getSlice()") is None
    page.wait_for_selector(".callout[data-key=renal-l-capsule]:visible")
    assert page.is_hidden("#hwm-scale-bar-text")
    assert page.evaluate("s=>view.openViewCode(s)", isolated)
    assert page.evaluate("view.getSelection()") == "renal-r-pyramid-e"
    page.click("#related .open-related:last-of-type")
    page.wait_for_function("view.getAbdominalMode() === 'vessels'")
    assert page.is_hidden("#renal-mode")
    page.wait_for_selector(".callout[data-key=FJ2046]:visible")


def test_software_kidney_section_selects_tissue_on_a_phone(studio):
    page, _ = studio
    disable_webgl2(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(STUDIO_URL + "#kidney-interior")
    page.evaluate("window.app=window.__HWM_STUDIO_API__;window.view=app.explorer")
    page.wait_for_selector(".callout[data-key=renal-l-cortex]:visible")
    assert not page.evaluate("app.isWebGL2Ready()")
    assert page.evaluate("view.getRenalMode()") == "kidney-interior"
    # Read the actual canvas and picking buffer, including the cut faces.
    tones = page.evaluate("""() => {
        const c=document.querySelector('canvas'), r=c.getBoundingClientRect();
        const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        const cortex=new Set(), columns=new Set(), pyramids=new Set();
        for(let y=0;y<c.height;y+=3) for(let x=0;x<c.width;x+=3) {
            const i=4*(y*c.width+x);
            if(!rgba[i+3])continue;
            const key=view.pick(r.x+(x+.5)*r.width/c.width,r.y+(y+.5)*r.height/c.height);
            if(key==='renal-l-cortex')cortex.add(rgba[i+1]);
            if(key==='renal-l-column')columns.add(rgba[i+1]);
            if(key?.startsWith('renal-l-pyramid-'))pyramids.add(key);
        }
        return [cortex.size, columns.size, pyramids.size];
    }""")
    assert min(tones[:2]) > 32 and tones[2] >= 5, tones
    page.select_option("#renal-select", "kidney-layers")
    page.wait_for_selector(".callout[data-key=renal-l-capsule]:visible")
    page.click(".callout[data-key=renal-l-capsule]")
    assert page.evaluate("view.getSelection()") == "renal-l-capsule"


def test_lung_vessel_gallery_keeps_pose_and_visible_ids(studio):
    page, _ = studio
    open_studio(page, "#lungs-tree")
    page.evaluate("app.setAnimationPaused(true)")
    assert page.evaluate("view.getLungMode()") == "tree"
    assert page.locator("#lung-select option").count() == 15
    assert page.locator("[data-lung-view]").count() == 15
    assert page.evaluate("view.search('폐 관상 단면')[0]") == "lungs-coronal"
    page.wait_for_selector(".callout[data-key=lung-vein]:visible")
    assert page.is_hidden(".callout[data-key=lung-right-upper]")
    page.click(".callout[data-key=lung-vein]")
    code = page.evaluate("view.getViewCode()")
    assert "/lungs-tree/" in code and "/lung-vein/" in code
    assert not page.evaluate("c => view.openViewCode(c)", code.replace("lungs-tree", "lungs-arteries"))
    assert not page.evaluate("c => view.openViewCode(c)", code.replace("lungs-tree", "lungs-unknown"))
    assert not page.evaluate("c => view.openViewCode(c)", code.replace("lung-vein", "lung-right-lower"))
    page.locator("#hwm-gl-canvas").press("ArrowRight")
    pose = page.evaluate("view.getViewCode().split('/').pop()")
    for mode, visible, hidden in [
        ("arteries", "lung-artery", "lung-vein"),
        ("veins", "lung-vein", "lung-artery"),
        ("vessels", "lung-artery", "lung-bronchi"),
    ]:
        page.select_option("#lung-select", mode)
        assert page.evaluate("view.getViewCode().split('/').pop()") == pose
        page.wait_for_selector(f".callout[data-key={visible}]:visible")
        assert page.is_hidden(f".callout[data-key={hidden}]")
    page.click("#lung-next")
    assert page.evaluate("view.getLungMode()") == "posterior"
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getSelection()") == "lung-vein"
    page.click("[data-lung-view=axial]")
    assert page.evaluate("view.getSlice()") == pytest.approx([0, -1, 0, 1.35294776])
    assert rendered_frame(page)["cutTriangles"] > 0
    page.fill("#slice-depth", "46")
    section = page.evaluate("view.getViewCode()")
    assert "/lungs-axial/" in section
    page.click("[data-lung-mode=surface]")
    assert page.evaluate("s => view.openViewCode(s)", section)
    assert page.evaluate("view.getViewCode()") == section
    assert page.input_value("#lung-select") == "axial"
    assert page.input_value("#slice-depth") == "46"
    assert not page.evaluate("s => view.openViewCode(s)", section.replace("lungs-axial", "lungs-coronal"))
    page.click('[data-axis="0"]')
    assert page.input_value("#lung-select") == "sagittal"
    assert page.evaluate("view.getLungMode()") == "sagittal"
    page.fill("#slice-depth", "29")
    plane = page.evaluate("view.getSlice()")
    assert plane[:3] == [-1, 0, 0] and plane[3] < 0
    assert page.evaluate("view.getCamera().target[0]") == pytest.approx(plane[3])
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("#flip")
    assert page.evaluate("view.getSlice()") == pytest.approx([1, 0, 0, -plane[3]])
    assert page.evaluate("view.getCamera().target[0]") == pytest.approx(plane[3])
    page.click("#close-cut")
    assert page.evaluate("view.getLungMode()") == "tree"
    assert page.evaluate("view.openChapter('respiratory')")
    assert page.is_hidden("#lung-mode")
    assert page.is_visible("#airway-mode")


def test_software_lung_section_uses_tissue_and_lumens(studio):
    page, _ = studio
    disable_webgl2(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(STUDIO_URL + "#lungs-coronal")
    page.evaluate("window.app=window.__HWM_STUDIO_API__;window.view=app.explorer")
    page.wait_for_selector(".callout[data-key=lung-artery]:visible")
    assert not page.evaluate("app.isWebGL2Ready()")
    assert page.evaluate("view.getLungMode()") == "coronal"
    assert page.evaluate("""() => {
        const bar = document.querySelector('#lung-mode').getBoundingClientRect();
        return ['angle','cut','btn-toggle-callouts'].every(id =>
            document.getElementById(id).getBoundingClientRect().bottom <= bar.top);
    }""")
    # Match pixels to the original mesh IDs, including the pale airway
    # border and its recessed centre, both on the same tracheal surface.
    tones = page.evaluate("""() => {
        const c=document.querySelector('canvas'), r=c.getBoundingClientRect();
        const rgba=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let pale=0, dark=0, artery=0, vein=0;
        const tissue=new Set();
        for(let y=0;y<c.height;y+=3) for(let x=0;x<c.width;x+=3) {
            const offset=4*(y*c.width+x);
            if(!rgba[offset+3])continue;
            const key=view.pick(r.x+(x+.5)*r.width/c.width,r.y+(y+.5)*r.height/c.height);
            const red=rgba[offset], blue=rgba[offset+2];
            if(key==='lung-right-upper')tissue.add(rgba[offset+1]);
            if(key==='lung-trachea') {
                if(red<76)dark++;
                if(red>200)pale++;
            }
            if(key==='lung-artery' && blue>red*1.3)artery++;
            if(key==='lung-vein' && red>blue*1.3)vein++;
        }
        return [tissue.size, pale, dark, artery, vein];
    }""")
    assert tones[0] > 45 and min(tones[1:]) > 8, tones


def test_lung_section_and_laryngeal_landmarks(studio):
    page, _ = studio
    open_studio(page, "#lungs-section")
    page.evaluate("app.setAnimationPaused(true)")
    assert page.evaluate("view.getLungMode()") == "section"
    assert rendered_frame(page)["cutTriangles"] > 0
    lung = page.evaluate("view.getViewCode()")
    page.click("[data-lung-mode=surface]")
    assert page.evaluate("view.getSlice()") is None
    assert page.evaluate("view.openChapter('respiratory')")
    page.wait_for_selector(".callout[data-key=FJ2541]:visible")
    page.click("[data-airway=pulmonary_vessels]")
    page.wait_for_selector(".callout[data-key=FJ3019]:visible")
    pose = page.evaluate("view.getViewCode().split('/').pop()")
    for group, part in [("pulmonary_arteries", "FJ3019"), ("pulmonary_veins", "FJ3020")]:
        page.click(f"[data-vessels={group}]")
        page.wait_for_selector(f".callout[data-key={part}]:visible")
        assert page.evaluate("view.getIsolated()") == group
        assert page.evaluate("view.getViewCode().split('/').pop()") == pose
    page.click("[data-airway=larynx]")
    page.wait_for_selector(".callout[data-key=FJ2808]:visible")
    page.click("[data-airway=vocal_folds]")
    page.wait_for_selector(".callout[data-key=FJ2787]:visible")
    labels = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
            [b.dataset.key, view.pick(box.x + Number(b.dataset.x), box.y + Number(b.dataset.y))]);
    }""")
    assert {"FJ2787", "FJ2805", "FJ2788", "FJ2806"} <= {key for key, _ in labels}
    assert all(key == hit for key, hit in labels)
    page.click("[data-airway-part=FJ2787]")
    assert page.evaluate("view.getSelection()") == "FJ2787"
    code = page.evaluate("view.getViewCode()")
    assert "/vocal_folds/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("FJ2787", "FJ2541"))
    assert page.evaluate("s=>view.openViewCode(s)", lung)
    assert page.evaluate("view.getLungMode()") == "section"
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code


def test_eye_sections_and_optical_planes(studio):
    page, _ = studio
    open_studio(page, "#eye-section")
    page.evaluate("app.setAnimationPaused(true)")
    assert page.evaluate("view.getEyeMode()") == "section"
    assert rendered_frame(page)["cutTriangles"] > 0
    assert 0.029 < page.evaluate("view.getSlice()[3]") < 0.030
    section = page.evaluate("view.getViewCode()")
    for mode, key in [("retina", "FJ1316"), ("layers", "FJ1297"), ("muscles", "FJ1304"), ("globe", "FJ1297")]:
        page.click(f"[data-eye={mode}]")
        assert page.evaluate("view.getEyeMode()") == mode
        # Retina and iris also occur in the previous view. Wait for the
        # new draw before reading its visible ID buffer.
        frame = rendered_frame(page)
        assert (frame["cutTriangles"] > 0) == (mode == "retina")
        page.wait_for_selector(f".callout[data-key={key}]:visible")
        labels = page.evaluate("""() => {
            const box = document.querySelector('canvas').getBoundingClientRect();
            return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
                [b.dataset.key, view.pick(box.x + Number(b.dataset.x), box.y + Number(b.dataset.y))]);
        }""")
        assert labels and all(name == hit for name, hit in labels), (mode, labels)
        if mode == "layers":
            page.click("[data-eye-part=FJ1297]")
            code = page.evaluate("view.getViewCode()")
            assert "/FJ1297/eye_optics/" in code
            for before, after in [("L4", "L1"), ("FJ1297", "FJ1348")]:
                assert not page.evaluate("s=>view.openViewCode(s)", code.replace(before, after))
    assert page.evaluate("view.getSlice()") is None
    page.keyboard.press("/")
    page.fill("#find", section)
    assert page.locator("#matches [role=option]").first.get_attribute("data-key") == "eye_globe"
    page.keyboard.press("Enter")
    assert page.evaluate("view.getEyeMode()") == "section"
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code


def test_fma_lookup_highlight_and_view_restore(studio):
    page, _ = studio
    open_studio(page, "#FMA46565")
    page.evaluate("app.setAnimationPaused(true)")
    page.wait_for_selector(".callout[data-key=FJ3200]:visible")
    assert page.evaluate("view.getSelection()") == "FMA46565"
    assert page.locator("[data-concept-part]").count() == 9
    page.fill("#concept-filter", "FJ3200")
    assert page.locator("[data-concept-part]").count() == 1
    page.click("[data-concept-part=FJ3200]")
    page.wait_for_selector(".callout.active[data-key=FJ3200]:visible")
    assert page.locator(".callout:visible").count() == 1
    assert not page.is_visible("#hwm-inspector-panel")
    code = page.evaluate("view.getViewCode()")
    assert "/FJ3200/FMA46565/" in code
    for before, after in [("L1", "L2"), ("FJ3200", "FJ1655"), ("FMA46565", "FMA50454")]:
        assert not page.evaluate("s=>view.openViewCode(s)", code.replace(before, after))
    page.click("#concept-mode")
    assert page.evaluate("view.getSelection()") == "FMA46565"
    page.fill("#find", "FMA:50454")
    assert page.locator("#matches button").first.get_attribute("data-key") == "FMA50454"
    page.press("#find", "Enter")
    assert page.evaluate("view.getIsolated()") == "FMA50454"
    assert page.locator("[data-concept-part]").count() == 5
    page.click("#related .open-study")
    assert page.evaluate("view.getIsolated()") == "cerebral_circle"
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    page.click("#isolate")
    assert page.evaluate("view.getIsolated()") == "FJ3200"
    page.click("#restore")
    assert page.evaluate("view.getViewCode()") == code


def test_switching_to_simulation_preserves_the_atlas_view(studio):
    page, _ = studio
    open_studio(page, "#heart-section")
    page.fill("#slice-depth", "63")
    page.click("[data-panel=layers]")
    state = "[view.getLayers(),view.getSelection(),view.getSlice(),view.getCamera()]"
    before = page.evaluate(state)
    page.click("[data-geometry=model]")
    assert page.is_disabled("#cut")
    assert not page.evaluate("view.isReference()")
    diag = page.evaluate("() => {app.renderFrameNow(.5);return app.getDiagnostics()}")
    assert diag["triangleCount"] and diag["particleCount"] and not diag["shaderErrors"]
    page.click("[data-geometry=atlas]")
    assert page.evaluate("view.isReference()")
    assert page.evaluate(state) == before
    assert page.evaluate("document.querySelector('canvas').getContext('webgl2').getError()") == 0


@pytest.mark.parametrize("software", [False, True], ids=["webgl2", "canvas2d"])
def test_isolated_lungs_have_independent_ids_and_views(studio, software):
    page, _ = studio
    if software:
        disable_webgl2(page)
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(STUDIO_URL + "#lungs")
    page.wait_for_selector(".callout[data-key=lung-right-upper]:visible")
    page.evaluate("window.app=__HWM_STUDIO_API__; window.view=app.explorer; app.setAnimationPaused(true)")
    assert page.evaluate("app.isWebGL2Ready()") != software
    assert page.evaluate("view.getPartCount()===2234 && view.getLungPartCount()===9")
    assert page.evaluate("view.getIsolated() === 'organ_lungs'")
    assert page.evaluate("view.search('폐')[0] === 'organ_lungs'")
    assert page.evaluate("view.search('우중엽')[0] === 'lung-right-middle'")
    assert page.evaluate("view.search('FMA7371')[0] === 'lung-left-lower'")
    assert page.evaluate("view.search('FMA66326')[0] === 'lung-artery'")
    assert page.evaluate("view.search('폐정맥 가지')[0] === 'lung-vein'")
    page.click("[data-lung-mode=inside]")
    page.wait_for_selector(".callout[data-key=lung-bronchi]:visible")
    # The bronchial tree can already have a label on the previous surface view.
    page.wait_for_function("document.querySelectorAll('.callout:not([hidden])').length===2")
    assert page.locator(".callout:visible").count() == 2
    page.click("[data-lung-mode=split]")
    page.wait_for_selector(".callout[data-key=lung-right-middle]:visible")
    # IDs in an exploded view must follow the displaced lobes, even on CPU.
    pairs = page.evaluate("""() => {
        const rect=document.querySelector('canvas').getBoundingClientRect();
        return [...document.querySelectorAll('.callout:not([hidden])')].map(b =>
          [b.dataset.key,view.pick(rect.x+Number(b.dataset.x),rect.y+Number(b.dataset.y))]);
    }""")
    assert len(pairs) == 7
    assert all(expected == actual for expected, actual in pairs), pairs
    page.click(".callout[data-key=lung-right-middle]")
    assert page.evaluate("view.getSelection()") == "lung-right-middle"
    assert not page.evaluate("view.locate('body')")
    page.click("#tap-isolate")
    assert page.evaluate("view.getIsolated()") == "lung-right-middle"
    page.click("#restore")
    assert page.evaluate("view.getLungMode()") == "split"
    page.click("#cut")
    page.wait_for_function("view.getSlice()?.[2] === -1")
    code = page.evaluate("view.getViewCode()")
    assert code.startswith("#atlas/1/lungs-split/")
    assert not page.evaluate("c => view.openViewCode(c)", code.replace("lungs-split", "L3"))
    assert page.evaluate("view.openChapter('respiratory')")
    assert page.evaluate("view.getIsolated()==='airways' && view.getLungMode()===null")
    assert page.evaluate("c => view.openViewCode(c)", code)
    assert page.evaluate("view.getSelection() === 'lung-right-middle' && view.getLungMode() === 'split'")
    assert page.evaluate("view.getViewCode()") == code
    assert page.evaluate("view.getSlice()[2]") == -1
    assert page.evaluate("document.documentElement.scrollWidth") == 390


def test_offline_png_redraws_and_restores_reference_view(studio, tmp_path):
    page, _ = studio
    open_studio(page, "#eye-layers")
    page.wait_for_selector(".callout:visible")
    page.evaluate("window.surface = document.querySelector('canvas')")
    state = "[view.getViewCode(), view.getCamera(), surface.width, surface.height, view.getMotion()]"
    before = page.evaluate(state)
    page.keyboard.press("p")
    page.wait_for_selector("#image-dialog[open] #download-image:enabled")
    assert page.is_checked("#image-labels")
    page.uncheck("#image-labels")
    page.check("#image-transparent")
    page.uncheck("#image-fit")
    original = page.inner_text("#image-size")
    page.check("#image-fit")
    size = page.inner_text("#image-size")
    assert original != size
    assert page.evaluate("""() => {
        const c = document.querySelector('#image-preview');
        const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let solid = 0;
        for (let i=3; i<c.width*c.height*3; i+=4) if (pixels[i]>180) solid++;
        return !pixels[3] && solid > c.width*c.height*.02;
    }""")
    with page.expect_download(timeout=60_000) as pending:
        page.click("#download-image")
    item = pending.value
    path = tmp_path / "atlas.png"
    item.save_as(path)
    header = path.read_bytes()[:24]
    assert header.startswith(b"\x89PNG\r\n\x1a\n")
    w, h = (int.from_bytes(header[i : i + 4], "big") for i in (16, 20))
    assert max(w, h) == 1920 and size == f"{w} × {h} px"
    assert item.suggested_filename == f"human-worldmodel-{w}x{h}.png"
    page.wait_for_selector("#image-dialog", state="hidden")
    assert page.evaluate(state) == before
    assert page.evaluate("""() => {
        const b=document.querySelector('.callout:not([hidden])'), r=surface.getBoundingClientRect();
        return view.pick(r.x + Number(b.dataset.x),r.y + Number(b.dataset.y))===b.dataset.key;
    }""")
    assert rendered_frame(page)["triangleCount"]
    page.click("[data-panel=layers]")
    page.click("[data-geometry=model]")
    assert page.is_hidden("#save-image")
    page.keyboard.press("p")
    assert page.is_hidden("#image-dialog")


def test_compare_vessel_trees_in_place_and_share_the_same_hand(studio):
    page, _ = studio
    open_studio(page, "#hand-vessels")
    page.evaluate("app.setAnimationPaused(true)")
    assert page.evaluate("view.getVesselMode()") == "both"
    page.wait_for_selector("[data-region=hand][aria-current=true]")
    page.wait_for_function("""() => {
        const images = [...document.querySelectorAll('[data-region] img')];
        return images.length === 6 && images.every(m => m.complete && m.naturalWidth > 20);
    }""")
    both = rendered_frame(page)
    camera = page.evaluate("view.getCamera()")
    page.click("#isolate")
    assert page.evaluate("view.getLayers().skin") == 0
    assert rendered_frame(page)["painted"] < both["painted"]
    page.click("#isolate")
    assert page.evaluate("view.getLayers().skin") > 0
    page.click("[data-vessel=arteries]")
    page.wait_for_selector(".callout[data-key=FJ2248]:visible")
    assert page.evaluate("view.getCamera()") == camera
    assert page.is_hidden("#hwm-inspector-panel")
    assert page.evaluate("view.getIsolated()") == "arterial_tree"
    assert page.is_hidden(".callout[data-key=FJ2228]")
    rendered_frame(page)
    # The outline is translucent. Pick a vessel through the skin.
    picked = page.evaluate("""() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        const dot = document.querySelector('.callout[data-key=FJ2248]').dataset;
        return view.pick(box.x + Number(dot.x), box.y + Number(dot.y));
    }""")
    assert picked == "FJ2248"
    page.click(".callout[data-key=FJ2248]")
    code = page.evaluate("view.getViewCode()")
    assert "/FJ2248/arterial_tree/" in code
    assert not page.evaluate("s=>view.openViewCode(s)", code.replace("FJ2248", "FJ2249"))
    page.click("#isolate")
    assert page.evaluate("view.getIsolated()") == "FJ2248"
    page.click("#restore")
    assert page.evaluate("view.getViewCode()") == code
    page.click("[data-vessel=veins]")
    page.wait_for_selector(".callout[data-key=FJ2228]:visible")
    assert page.evaluate("view.getSelection()") == "venous_tree"
    assert page.evaluate("view.getCamera()") == camera
    page.click("[data-region=chest]")
    assert page.evaluate("view.getCamera()") != camera
    assert page.evaluate("view.getVesselMode()") == "veins"
    page.click("#cut")
    cut = page.evaluate("view.getSlice()")
    assert cut
    page.click("[data-vessel=arteries]")
    assert page.evaluate("view.getSlice()") == cut
    assert page.evaluate("s=>view.openViewCode(s)", code)
    assert page.evaluate("view.getViewCode()") == code
    assert page.evaluate("view.getVesselMode()") == "arteries"
    assert page.evaluate("!view.getSlice() && view.getSelection()==='FJ2248'")
    page.click("[data-vessel=both]")
    assert page.evaluate("view.getSelection()") == "FJ2248"
    page.evaluate("view.visit('organ_heart')")
    assert page.is_hidden("#vascular-mode")


def test_skull_and_dental_arch_ids_follow_their_displayed_location(studio):
    page, _ = studio
    open_studio(page, "#skull")
    assert page.evaluate("view.getSkullMode()") == "surface"
    assert page.locator("[data-bone]").count() == 22
    assert page.is_hidden("#hwm-inspector-panel")
    assert page.evaluate("view.search('FDI 11')[0]") == "FJ1279"
    assert page.evaluate("view.search('16번 치아')[0]") == "FJ1276"
    page.click("[data-skull=base]")
    assert page.evaluate("view.getSlice().slice(0,3)") == [0, -1, 0]
    assert rendered_frame(page)["cutTriangles"] > 0
    page.click("[data-skull=split]")
    page.wait_for_selector(".callout[data-key=FJ3289]:visible")
    assert page.evaluate("!view.getSlice() && view.getSkullMode()==='split'")
    hits = """() => {
        const box = document.querySelector('canvas').getBoundingClientRect();
        return Array.from(document.querySelectorAll('.callout:not([hidden])'), el =>
            [el.dataset.key, view.pick(box.x + Number(el.dataset.x), box.y + Number(el.dataset.y))]);
    }"""
    pieces = page.evaluate(hits)
    assert len(pieces) >= 4 and all(label == target for label, target in pieces)
    page.click(".callout[data-key=FJ3289]")
    page.click("#focus")
    code = page.evaluate("view.getViewCode()")
    assert "/FJ3289/skull_exploded/" in code
    page.click("#isolate")
    assert page.evaluate("view.getIsolated()") == "FJ3289"
    page.click("#restore")
    assert page.evaluate("view.getViewCode()") == code
    page.click("[data-skull=teeth]")
    assert page.locator("[data-tooth]").count() == 28
    page.click("[data-skull=upper]")
    page.wait_for_function("document.querySelectorAll('.tooth-number:not([hidden])').length===14")
    teeth = page.evaluate(hits)
    assert len(teeth) == 14 and all(label == target for label, target in teeth)
    page.click("[data-tooth='16']")
    assert page.evaluate("view.getSelection()") == "FJ1276"
    assert "FDI 16" in page.locator("#anatomy-heading").inner_text()
    tooth = page.evaluate("view.getViewCode()")
    assert "/FJ1276/dental_upper/" in tooth
    assert not page.evaluate("s=>view.openViewCode(s)", tooth.replace("FJ1276", "FJ1260"))
    assert not page.evaluate("s=>view.openViewCode(s)", tooth.replace("/L2/", "/L1/"))
    page.click("[data-skull=lower]")
    page.wait_for_selector(".callout[data-key=FJ1270]:visible")
    assert page.evaluate("view.getSelection()") == "dental_lower"
    assert page.evaluate("s=>view.openViewCode(s)", tooth)
    assert page.evaluate("view.getViewCode()") == tooth
    page.evaluate("location.hash='tooth-47'")
    page.wait_for_function("view.getSelection()==='FJ1270' && view.getSkullMode()==='teeth'")
    assert page.evaluate("view.visit('FMA46565') && view.getSkullMode()===null")
    assert page.evaluate("view.getIsolated()") == "FMA46565"
