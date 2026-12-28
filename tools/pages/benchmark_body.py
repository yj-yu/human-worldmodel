"""Compare settled whole-body rendering on emulated WebGL and the CPU.

Run after tools/pages/build.py. Requires the optional Playwright package and
a Chromium with SwiftShader. No test assertion depends on a machine's speed.
"""

from __future__ import annotations

import argparse
import json
import shutil
import statistics
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

# Drawing may be queued. Include a synchronous ID pick on every frame.
# Match the frame dimensions and draw identical full-resolution anatomy.
_START = """
() => {
  const root = document.createElement('div');
  root.style.cssText = 'position:absolute;left:0;top:0;width:710px;height:610px';
  document.body.append(root);
  const B = HWMStudio.Body;
  const cameras = [
    ['initial', 'state', 1, 0, .115],
    ['repeat', 'state', 1, 0, .115],
    ['chest', 'chest', 3.2, -.414, .34],
    ['muscle', 'muscle', 3.4, -.438, .115],
    ['skeleton', 'skeleton', 3.36, -.433, -.33],
    ['orbit', 'state', 1, 0, -1.04]
  ];
  window.renderSeries = (studio) => {
    const body = B.create(root, { studio, pixels: 664000, thorax: true, digestive: true, tract: true });
    try {
      return cameras.map(([scene, mode, zoom, y, yaw]) => {
        const start = performance.now();
        body.draw({...B.initialView(), zoom, y, yaw}, {
          levels: B.presets[mode], reveal: mode === 'state',
          bladder: 130, beat: .23, tidal: 1020, breath: .34
        });
        const part = body.pick(354, 285)?.key;
        const ms = performance.now() - start;
        const {surfaceBackend, shaderErrors, contextLost, w, h} = body.info();
        const expected = studio ? 'Canvas 2D · anatomy' : 'WebGL 2 · software';
        if (surfaceBackend !== expected || contextLost || shaderErrors.length || !part) {
          throw Error(JSON.stringify({scene, expected, surfaceBackend, contextLost, shaderErrors, part}));
        }
        return {scene, part, w, h, ms, surfaceBackend};
      });
    } finally {
      body.dispose();
    }
  };
}
"""


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def measure(site: Path, rounds: int) -> dict:
    if not (site / "index.html").is_file() or rounds < 1:
        raise ValueError("Expected a built demo folder and a positive number of rounds")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(site))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(
                    executable_path=shutil.which("chromium") or pw.chromium.executable_path,
                    args=[
                        "--enable-webgl",
                        "--use-gl=angle",
                        "--use-angle=swiftshader",
                        "--enable-unsafe-swiftshader",
                    ],
                )
                page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
                page.set_default_timeout(180000)
                page.goto(f"http://127.0.0.1:{server.server_port}/#world", wait_until="domcontentloaded")
                page.wait_for_selector("#w-surface canvas:visible")
                page.wait_for_selector("#opening", state="hidden")
                page.context.set_offline(True)
                page.evaluate(_START)
                rows = []
                reference = None
                for index in range(rounds):
                    for cpu in (True, False) if index % 2 else (False, True):
                        samples = page.evaluate("(cpu) => renderSeries(cpu)", cpu)
                        keys = [(row["scene"], row["w"], row["h"], row["part"]) for row in samples]
                        if reference is None:
                            reference = keys
                        if reference != keys:
                            raise RuntimeError(f"Different geometry or IDs {keys} vs {reference}")
                        rows.extend({"round": index + 1, **sample} for sample in samples)
                median = {
                    backend: {
                        scene: round(
                            statistics.median(
                                row["ms"]
                                for row in rows
                                if row["scene"] == scene and row["surfaceBackend"] == backend
                            ),
                            1,
                        )
                        for scene in dict.fromkeys(row["scene"] for row in rows)
                    }
                    for backend in sorted({row["surfaceBackend"] for row in rows})
                }
                result = {
                    "chromium": browser.version,
                    "revision": page.evaluate("document.documentElement.dataset.revision"),
                    "rounds": rounds,
                    "median_ms": median,
                    "samples": rows,
                }
                browser.close()
                return result
        finally:
            server.shutdown()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path)
    parser.add_argument("--rounds", type=int, default=3)
    args = parser.parse_args()
    print(json.dumps(measure(args.site, args.rounds), ensure_ascii=False, indent=2))
