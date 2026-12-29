"""Offline, optional comparison of the perspective software and WebGL2 cameras."""

import argparse
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import json
from pathlib import Path
import shutil

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / "src/human_worldmodel/studio3d/assets"
MODULES = [
    "math",
    "atlas_data",
    "atlas_details",
    "skin_model",
    "atlas_renderer",
    "breath_data",
    "lung_model",
    "airway_data",
    "airway_routes",
    "airway_tag",
    "airway_joint",
    "airway_travel",
    "airway_shell",
    "airway_raster",
    "airway_probe",
    "airway_flow",
    "airway_material",
    "airway_shaders",
    "airway_gl",
]
# Lobe, route coordinate (mm), display excursion (mL), yaw and pitch (rad), material, tracer mode.
CASES = [
    [-1, 22, 700, 0, 0, 0, 0],
    [-1, 80, 0, 0, 0, 0, 1],
    [0, 89, 1900, 0.45, 0.14, 1, 0],
    [1, 119, 0, -1, 0.39, 2, 0],
    [2, 172, 1603, 0.07, -0.19, 0, 0],
    [3, 149, 330, 0, 0, 2, 1],
    [4, 205, 1050, 0, 0, 0, 1],
    [0, 280, 0, 3.14, 0, 0, 1],
    [2, 55, 380, -0.15, 0, 0, 2],
    [4, 82, 270, 0, 0, 0, 3],
]


@contextmanager
def page_source():
    """Use the loopback interface to stream the large atlas without encoding it in Playwright RPC."""
    scripts = [ASSETS / ("hwm_" + name + ".js") for name in MODULES] + [HERE / "airway_compare.js"]
    files = {"/" + path.name: path for path in scripts}
    doc = '<!doctype html><meta charset="utf-8"><style>body{margin:0}</style><canvas></canvas>'
    doc += "".join(f'<script src="{path}"></script>' for path in files)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/":
                payload, mime = doc.encode(), "text/html"
            elif self.path in files:
                payload, mime = files[self.path].read_bytes(), "text/javascript"
            else:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", mime + "; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as service:
        worker = Thread(target=service.serve_forever, daemon=True)
        worker.start()
        try:
            yield f"http://127.0.0.1:{service.server_port}/"
        finally:
            service.shutdown()
            worker.join()


def compare(output):
    with page_source() as address, sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium") or shutil.which("google-chrome"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        rows = []
        try:
            page = browser.new_page(viewport=dict(width=427, height=321))
            page.goto(address, wait_until="load", timeout=120000)
            for low in [True, False]:
                if page.evaluate("setup", low) == low:
                    raise RuntimeError("Wrong surface resolution")
                source = "base" if low else "batch"
                for i, scenario in enumerate(CASES):
                    row = page.evaluate("test", scenario)
                    row.update(source=source, case=i)
                    if output:
                        output.mkdir(parents=True, exist_ok=True)
                        page.screenshot(path=output / f"{source}-{i}.png")
                    rows.append(row)
                    if (
                        row["mean"] > 0.5
                        or row["over16"] > 427 * 321 * 0.002
                        or row["holes"]
                        or row["error"]
                    ):
                        raise ValueError(row)
            page.evaluate("gpu.dispose()")
        finally:
            browser.close()
    return rows


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output", type=Path, help="Optionally write WebGL2 views here")
    opts = cli.parse_args()
    print(json.dumps(compare(opts.output), indent=2))
