"""Render the lab selector from the actual offline meshes and shaders."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

from human_worldmodel.studio3d import build_studio_html, build_studio_payload

KEYS = (
    "lv-lab",
    "lung-lab",
    "gastric-lab",
    "sleep-lab",
    "water-lab",
    "pathway-lab",
    "reach-lab",
    "gait-lab",
    "run-lab",
    "pedal-lab",
    "arch-lab",
    "trial-lab",
    "regions",
)
SOURCE = Path(__file__).with_name("render_labs.js")
DESTINATION = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_lab_art.js"
)


def render(output: Path, chromium: str | None) -> None:
    payload = build_studio_payload(None, mode="standalone_export", days=3)
    html = build_studio_html(payload, standalone=True)
    with sync_playwright() as engine:
        browser = engine.chromium.launch(
            executable_path=chromium,
            args=[
                "--enable-webgl",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
            ],
        )
        page = browser.new_page(
            viewport={"width": 1440, "height": 900},
            device_scale_factor=1,
            reduced_motion="reduce",
        )
        page.set_default_timeout(60_000)
        url = "http://127.0.0.1/studio.html"

        def serve(route):
            if route.request.url == url:
                route.fulfill(body=html, content_type="text/html; charset=utf-8")
            else:
                route.abort()

        page.route("**/*", serve)
        page.goto(url + "#world")
        page.wait_for_selector("#w-surface canvas:visible")
        draw = SOURCE.read_text(encoding="utf-8")
        art = {key: page.evaluate(draw, {"key": key}) for key in KEYS}
        browser.close()

    if any(
        not image.startswith("data:image/webp;base64,") or len(image) < 2500
        for image in art.values()
    ):
        raise ValueError("Missing 3D lab render or WebP encoding")
    encoded = json.dumps(art, separators=(",", ":"))
    output.write_text(
        "/* 3D previews rendered by tools/pages/render_labs.py. See docs/14-world-state.md. */\n"
        f"globalThis.HWMStudio.LabArt = Object.freeze({encoded});\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", help="Use the named Chromium executable")
    parser.add_argument("--output", type=Path, default=DESTINATION)
    options = parser.parse_args()
    render(options.output, options.chromium)
