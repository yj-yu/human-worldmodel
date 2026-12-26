"""Sample a shared, low-resolution Seoul skyline from Copernicus GLO-30.

Requires gdal_translate and NumPy. Use a cache outside the source tree.
The surface includes buildings and vegetation. Never use for foot gradients.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

import numpy as np

ASSET = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_han_relief.js"
)
NOTICE = "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved."
TILES = {
    126: "f530dd28308ecd6c5ceb0405dc1ffb7113bcafdec30d023de50f16dc433a274f",
    127: "4f8fef79da8c18ed9a9a0fb97b3d2695c4681181e013e039d87044e5479f7df6",
}


def terrain(cache: Path, lon: int, width: int):
    name = f"Copernicus_DSM_COG_10_N37_00_E{lon}_00_DEM"
    source = cache / (name + ".tif")
    if not source.exists():
        url = f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif"
        request = Request(
            url,
            headers={
                "User-Agent": "human-worldmodel (https://github.com/yj-yu/human-worldmodel)"
            },
        )
        with urlopen(request, timeout=180) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != TILES[lon]:
            raise ValueError("Unexpected upstream release")
        source.write_bytes(data)
    if hashlib.sha256(source.read_bytes()).hexdigest() != TILES[lon]:
        raise ValueError(f"Unexpected source tile {name}")
    with TemporaryDirectory() as scratch:
        dest = Path(scratch) / "region.bin"
        subprocess.run(
            [
                "gdal_translate",
                "-q",
                "-of",
                "ENVI",
                "-ot",
                "Float32",
                "-srcwin",
                str(3600 - width if lon == 126 else 0),
                "1000",
                str(width),
                "1376",
                str(source),
                str(dest),
            ],
            check=True,
        )
        return np.fromfile(dest, dtype="<f4").reshape(-1, width)


def build(cache: Path):
    # Same angular spacing across both tiles. Pixel centres fall exactly on
    # one-arc-second grid nodes. A mean plus a small summit contribution in
    # each 8x8 cell suppresses individual buildings in the distant profile.
    heights = np.hstack([terrain(cache, 126, 1072), terrain(cache, 127, 640)])
    if not np.all(np.isfinite(heights)) or not 750 < float(np.max(heights)) < 950:
        raise ValueError("Invalid Seoul elevation range")
    cells = heights.reshape(172, 8, 214, 8)
    merged = 0.73 * cells.mean((1, 3), dtype=np.float64) + 0.27 * cells.max(
        (1, 3)
    ).astype(float)
    packed = np.clip(np.rint(merged / 4), 0, 255).astype(np.uint8)
    data = {
        "north": 38 - 1003.5 / 3600,
        "west": 127 - 1068.5 / 3600,
        "step": 8 / 3600,
        "width": 214,
        "height": 172,
        "unit": 4,
        "grid": base64.b64encode(packed.tobytes()).decode("ascii"),
    }
    return (
        f"// Distant terrain {NOTICE}\n// See tools/atlas/build_han_relief.py. No street-level height claims.\nglobalThis.HWMStudio.HanRelief = "
        + json.dumps(data, separators=(",", ":"))
        + ";\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    source = build(args.cache)
    if args.check:
        if ASSET.read_text() != source:
            raise SystemExit("Rebuild Seoul terrain")
    else:
        ASSET.write_text(source)
    print(len(source), "characters")
