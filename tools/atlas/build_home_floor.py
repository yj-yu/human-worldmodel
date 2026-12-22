"""Build the local apartment plan with the Studio WebGL renderer."""

import argparse
import base64
import io
import json
from pathlib import Path

from home_browser import ASSETS, launch, room_page
from PIL import Image
from playwright.sync_api import sync_playwright

TARGET = ASSETS / "hwm_home_floor.js"
WIDTH, HEIGHT = 1176, 900
CASES = {
    "day": {"minute": 800, "lights": "off", "sky": "cloudy"},
    "sun": {
        "minute": 485,
        "lights": "auto",
        "sky": "clear",
        "sun": {"date": "2026-05-05", "facing": 123},
    },
    "lamp": {"minute": 1300, "lights": "on", "sky": "clear"},
}


def build(chromium):
    with sync_playwright() as pw:
        browser = launch(pw, chromium)
        page = room_page(browser, WIDTH, HEIGHT)
        page.add_script_tag(path=Path(__file__).with_name("floor_probe.js"))
        extent, geometry = page.evaluate(
            "()=>{window.floorView=prepareFloor();return [floorView.extent,floorView.geometry]}"
        )
        page.wait_for_function("floorView.ready()")
        out = {"geometry": geometry, "extent": extent, "cases": CASES}
        for name, cfg in CASES.items():
            uri = page.evaluate("cfg=>floorView.render(cfg)", cfg)
            if not uri.startswith("data:image/webp;base64,"):
                raise ValueError("WebP encoder unavailable")
            out[name] = uri.split(",")[1]
        browser.close()
    return out


def check(data):
    geometry = json.loads(
        (ASSETS / "hwm_home_light.js")
        .read_text()
        .split("HomeLight = ")[1]
        .rstrip(";\n")
    )["geometry"]
    if data["geometry"] != geometry or data["cases"] != CASES:
        raise ValueError("The room has changed. Rebuild the floor plan.")
    x, z, u, v = data["extent"]
    if abs((u - x) * HEIGHT - (v - z) * WIDTH) > 0.0001:
        raise ValueError("Incorrect map aspect ratio")
    for name in CASES:
        binary = base64.b64decode(data[name], validate=True)
        with Image.open(io.BytesIO(binary)) as image:
            if image.format != "WEBP" or image.size != (WIDTH, HEIGHT):
                raise ValueError("Incorrect floor texture")
            image.load()
        print(name, len(binary), "bytes", geometry[:12])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chromium", type=Path)
    parser.add_argument("--dest", type=Path, default=TARGET)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check:
        check(json.loads(args.dest.read_text().split("HomeFloor = ")[1].rstrip(";\n")))
        return
    data = build(args.chromium)
    check(data)
    args.dest.write_text(
        "/* Built by tools/atlas/build_home_floor.py from the original apartment. */\n"
        "globalThis.HWMStudio.HomeFloor = "
        + json.dumps(data, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    main()
