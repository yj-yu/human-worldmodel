"""Aggregate the ESA WorldCover 2021 v200 Seoul tile, separately from OSM.

Use Python 3.12, NumPy and gdal_translate. Aggregate land cover guides
the colouring of the outer model and the density of its planted trees.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

import numpy as np

if __package__:
    from . import han_raster
else:
    import han_raster

OUT = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_han_cover.js"
)
NAME = "ESA_WorldCover_10m_2021_v200_N36E126_Map.tif"
URL = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{NAME}"
DIGEST = "85e6cfa1b0b0eb845ff6319c35b0c05ceef0c52e935d6be650543c75dfb85f06"
CREDIT = "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium"
X, Y, W, H = 9600, 16512, 3072, 2304
BLOCK = 8


def crop(cache):
    src = cache / NAME
    if not src.exists():
        request = Request(
            URL,
            headers={
                "User-Agent": "human-worldmodel (github.com/yj-yu/human-worldmodel)"
            },
        )
        with urlopen(request, timeout=240) as response:
            raw = response.read()
        if hashlib.sha256(raw).hexdigest() != DIGEST:
            raise ValueError("Unexpected WorldCover release")
        src.write_bytes(raw)
    if hashlib.sha256(src.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("WorldCover tile digest mismatch")
    with TemporaryDirectory() as tmp:
        dest = Path(tmp) / "crop.bin"
        subprocess.run(
            [
                "gdal_translate",
                "-q",
                "-of",
                "ENVI",
                "-ot",
                "Byte",
                "-srcwin",
                str(X),
                str(Y),
                str(W),
                str(H),
                str(src),
                str(dest),
            ],
            check=True,
        )
        return np.fromfile(dest, np.uint8).reshape(H, W)


def aggregate(raster):
    if not np.isin(raster, [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]).all():
        raise ValueError("Missing or unexpected WorldCover class")
    # Round classified fractions to a shared 0..15 scale. No interpolation
    # between categorical class numbers. Row zero is the northern edge.
    pixels = raster.reshape(H // BLOCK, BLOCK, W // BLOCK, BLOCK)

    def fraction(label):
        counts = (pixels == label).sum((1, 3))
        return ((15 * counts + BLOCK**2 // 2) // BLOCK**2).astype(np.uint8)

    trees, built = fraction(10), fraction(50)
    return (trees << 4) | np.minimum(built, 15 - trees)


def build(cache):
    packed = aggregate(crop(cache))
    grid = {
        "west": 126 + X / 12000,
        "north": 39 - Y / 12000,
        "step": BLOCK / 12000,
        "width": W // BLOCK,
        "height": H // BLOCK,
        "encoding": "rans12",
        "count": packed.size,
        "stream": han_raster.encode(packed.tobytes(), 1),
    }
    return (
        f"// {CREDIT}\n"
        "// CC BY 4.0 · Zanaga et al. (2022) · doi:10.5281/zenodo.7254221\n"
        "// Aggregated tree and built-up fractions. See tools/atlas/build_han_cover.py.\n"
        "globalThis.HWMStudio.HanCover = "
        + json.dumps(grid, separators=(",", ":"))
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
        if OUT.read_text(encoding="utf-8") != source:
            raise SystemExit("Rebuild Han River land cover")
    else:
        OUT.write_text(source, encoding="utf-8")
    print("SHA-256", hashlib.sha256(source.encode()).hexdigest())
