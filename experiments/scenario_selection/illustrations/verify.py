# SPDX-License-Identifier: MIT
"""Check generated source plates without editing them."""

import argparse
import json
from pathlib import Path

from PIL import Image


def verify(directory, name):
    record = json.loads((directory / (name + ".json")).read_text())
    parts = record.get("parts", [])
    if record["view"] != name or len(parts) != len(set(parts)):
        raise ValueError(f"{name}: view or part list does not match")
    if (
        record["triangles"] <= 0
        or len(record["sha256"]) != 64
        or (name != "room" and ("DBCLS" not in record["credit"] or not parts))
    ):
        raise ValueError(f"{name}: missing geometry or attribution")
    with Image.open(directory / (name + ".png")) as image:
        if image.mode != "RGBA" or list(image.size) != record["size"]:
            raise ValueError(f"{name}: invalid mode or size")
        alpha = image.getchannel("A")
        if alpha.getextrema() != (0, 255) or not sum(alpha.histogram()[1:-1]):
            raise ValueError(f"{name}: transparency or antialiasing missing")
        x0, y0, x1, y1 = alpha.getbbox()
        if min(x0, y0, image.width - x1, image.height - y1) < 1:
            raise ValueError(f"{name}: render touches the canvas edge")
        for point in {
            "body": ("head", "chest", "arm", "leg", "kidney"),
            "room": ("table", "bike"),
        }.get(name, ()):
            x, y = record["anchors"][point]
            if not alpha.getpixel((int(x * image.width), int((1 - y) * image.height))):
                raise ValueError(f"{name}: {point} pointer misses figure")
        print(
            f"{name:10} {image.width:4} x {image.height:4}   {record['triangles']:8} triangles"
        )
    return record["sha256"]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("views", nargs="*")
    args = p.parse_args()
    names = args.views or sorted(f.stem for f in args.directory.glob("*.png"))
    sources = {name: verify(args.directory, name) for name in names}
    if not names or len({value for key, value in sources.items() if key != "room"}) > 1:
        raise ValueError("Expected at least one plate, all from the same atlas")


if __name__ == "__main__":
    main()
