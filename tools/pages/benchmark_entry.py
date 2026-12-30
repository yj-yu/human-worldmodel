"""Compare local Pages builds on cold loads, alternating their execution order.

Use builds at or after 6a530b57. Requires Playwright and Chromium. Output is
descriptive, with per-run timings and no assertion about machine speed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import statistics
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

DEFAULT_ROUTES = ("world", "world/glut3")
ROUTES = (*DEFAULT_ROUTES, "world/label", "world/jets/body", "world/jets/tour")

_TIMING = """(() => {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(kind, ...args) {
    return kind === 'webgl2' ? null : original.call(this, kind, ...args);
  };
  const append = Node.prototype.appendChild;
  Node.prototype.appendChild = function (node) {
    if (node.dataset?.hwmAsset !== 'hwm_studio_app.js') return append.call(this, node);
    const start = performance.now();
    try { return append.call(this, node); }
    finally { window.bootTime = performance.now() - start; }
  };
})()"""
_RESULT = """() => {
  const d = window.__HWM_STUDIO_API__.world.diagnostics();
  return {
    bootMs: Math.round(window.bootTime),
    readyMs: Math.round(performance.now()),
    bodyFrames: d.bodyFrames ?? d.frames,
    moleculeFrames: d.moleculeFrames ?? null,
  };
}"""


class _Local(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def trial(path: Path, route: str, capture: bool) -> dict:
    if not (path / "index.html").is_file():
        raise ValueError(f"Expected a Pages build in {path}")
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(_Local, directory=str(path))) as http:
        thread = Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(
                    executable_path=shutil.which("chromium"), args=["--disable-gpu"]
                )
                page = browser.new_page(
                    viewport={"width": 1260, "height": 774}, locale="ko-KR", reduced_motion="reduce"
                )
                errors = []
                page.set_default_timeout(120000)
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.on("response", lambda r: errors.append(str(r.status)) if r.status >= 400 else None)
                page.add_init_script(_TIMING)
                client = page.context.new_cdp_session(page)
                client.send("Performance.enable", {"timeDomain": "threadTicks"})
                page.goto(f"http://127.0.0.1:{http.server_port}/#{route}", wait_until="domcontentloaded")
                page.wait_for_selector("#opening", state="hidden")
                if route.startswith("world/jets/"):
                    page.wait_for_selector("#w-jets[data-ready=true][data-pending=false]")
                    page.wait_for_selector(
                        "#jt-z-panel[data-journey-chapter]"
                        if route.endswith("/tour")
                        else "#jt-meal-page[data-mark]"
                    )
                else:
                    page.wait_for_function("window.__HWM_STUDIO_API__?.world?.diagnostics()?.frames > 0")
                row = page.evaluate(_RESULT)
                metrics = client.send("Performance.getMetrics")["metrics"]
                for metric in metrics:
                    if metric["name"] in {"RecalcStyleCount", "LayoutCount"}:
                        row[metric["name"]] = metric["value"]
                if capture:
                    row["imageSha256"] = hashlib.sha256(page.screenshot()).hexdigest()
                if errors:
                    raise RuntimeError(errors)
                browser.close()
                return row
        finally:
            http.shutdown()
            thread.join()


def compare(before: Path, after: Path, rounds: int, routes: tuple[str, ...] = DEFAULT_ROUTES) -> dict:
    if rounds < 1:
        raise ValueError("Expected at least one round")
    if not routes or len(set(routes)) != len(routes) or not set(routes) <= set(ROUTES):
        raise ValueError(f"Choose distinct routes from {ROUTES}")
    builds = {"before": before, "after": after}
    report = {}
    for i in range(rounds):
        for route in routes:
            for version in reversed(builds) if i % 2 else builds:
                runs = report.setdefault(route, {}).setdefault(version, {"runs": []})["runs"]
                runs.append(trial(builds[version], route, i == 0 and route in {"world", "world/label"}))
    for pair in report.values():
        for version in pair.values():
            version["medians"] = {
                k: statistics.median(r[k] for r in version["runs"])
                for k in ("bootMs", "readyMs", "RecalcStyleCount", "LayoutCount")
            }
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--rounds", type=int, default=6)
    parser.add_argument(
        "--routes",
        choices=ROUTES,
        nargs="+",
        default=DEFAULT_ROUTES,
        help="Both builds must support each selected view.",
    )
    args = parser.parse_args()
    print(json.dumps(compare(args.before, args.after, args.rounds, tuple(args.routes)), indent=2))
