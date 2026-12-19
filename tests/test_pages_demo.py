"""The Pages artifact must stay synthetic and reproduce the local geometry."""

from __future__ import annotations

import base64
from functools import partial
import gzip
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import runpy
import shutil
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
    assert [name for name, *_ in files] == list(STUDIO_JS_ASSETS)
    assert [(m["key"], m["field"]) for m in meshes] == [
        ("body", "REF_DATA"), ("lung", "LUNG_DATA"), ("renal", "RENAL_DATA"),
    ]
    pages = [page["file"] for mesh in meshes for page in mesh["pages"]]
    assert len({p[0] for p in pages}) == len(pages)
    assert set(demo.iterdir()) == {demo / "index.html", demo / "assets"}
    poster = demo / "assets" / "atlas.jpg"
    data = poster.read_bytes()
    assert data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9") and len(data) < 500_000
    version = hashlib.sha256(data).hexdigest()[:12]
    url = f"https://yj-yu.github.io/human-worldmodel/assets/atlas.jpg?v={version}"
    assert f'<meta property="og:image" content="{url}"' in html
    assert 'name="twitter:card" content="summary_large_image"' in html
    expected = {poster}
    resources = {}
    for name, stem, size, packed in [*files, *pages]:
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
        encoded = base64.b64encode(raw)
        original = b'const ' + m["field"].encode() + b'="' + encoded + b'";'
        resources[name] = resources[name].replace(stub, original)
    for name in STUDIO_JS_ASSETS:
        assert resources[name] == ("\n" + read_studio_asset(name) + "\n").encode("utf-8")


@pytest.fixture
def staged_page(demo):
    """Gate individual streams and record every request made by the hosted UI."""
    playwright = pytest.importorskip("playwright.sync_api")
    hold = {p.stem.split("-", 1)[0][4:]: Event() for p in (demo / "assets").glob("*.mesh")}
    for key, release in hold.items():
        if key not in {"body", "lung", "renal"}:
            release.set()
    started = {key: Event() for key in hold}

    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            for key, release in hold.items():
                if not self.path.startswith(f"/assets/hwm_{key}-"):
                    continue
                started[key].set()
                if not release.wait(60):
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


def test_skin_is_interactive_before_any_geometry_and_export_waits_for_all(staged_page):
    page, base, hold, started = staged_page
    for release in hold.values():
        release.clear()
    page.goto(base, wait_until="domcontentloaded")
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
    assert page.is_hidden("#opening")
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
    page.goto(base, wait_until="domcontentloaded")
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
