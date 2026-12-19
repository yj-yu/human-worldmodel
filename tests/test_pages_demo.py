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
    body = embedded("const body")
    assert [name for name, *_ in files] == list(STUDIO_JS_ASSETS)
    assert body[0] == "hwm_body.mesh"
    assert set(demo.iterdir()) == {demo / "index.html", demo / "assets"}
    expected = set()
    for name, stem, size, packed in [body, *files]:
        raw = demo / "assets" / (stem + Path(name).suffix)
        expected.add(raw)
        data = raw.read_bytes()
        assert len(data) == size
        assert stem == Path(name).stem + "-" + hashlib.sha256(data).hexdigest()[:16]
        if packed:
            compressed = raw.with_suffix(".bin")
            expected.add(compressed)
            assert gzip.decompress(compressed.read_bytes()) == data
        if name == body[0]:
            geometry = base64.b64encode(data)
        elif name == "hwm_atlas_data.js":
            original = data.replace(b"const REF_DATA=studio.bodyStream;", b'const REF_DATA="' + geometry + b'";')
            assert original == ("\n" + read_studio_asset(name) + "\n").encode("utf-8")
    assert set((demo / "assets").iterdir()) == expected


def test_skin_is_interactive_before_body_and_early_export_includes_both(demo):
    playwright = pytest.importorskip("playwright.sync_api")
    release = Event()
    started = Event()

    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.startswith("/assets/hwm_body-"):
                started.set()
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
            page.goto(base, wait_until="domcontentloaded")
            page.wait_for_selector(".callout:visible")
            assert started.wait(10)
            assert page.evaluate("window.__HWM_STUDIO_API__.explorer.isSkinStudy()")
            assert page.is_hidden("#opening")
            with page.expect_download(timeout=60_000) as saved:
                page.click("#btn-export-html")
                page.wait_for_selector("#opening:visible")
                release.set()
            snapshot = saved.value.path().read_text(encoding="utf-8")
            assert "data-demo" not in snapshot
            assert "const REF_DATA=studio.bodyStream;" not in snapshot
            assert read_studio_asset("hwm_atlas_data.js") in snapshot
            assert not verify_zero_cdn_html(snapshot)
            assert all(method == "GET" and url.startswith(base) for method, url in requests)
            assert not errors
        finally:
            release.set()
            browser.close()
            server.shutdown()
            server.server_close()
            worker.join()
