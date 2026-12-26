"""Build the optional native sampling grid from the pinned SPARC 43 field.

The download is a display derivative. No identifiers or OME headers are
included. Each block owns 8 by 4 original pixels in a single plane.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import tifffile

if __package__:
    from . import build_islet as source
else:
    import build_islet as source

PACK = Path(__file__).with_name("islet_native.pack")
META = source.DEST.with_name("hwm_islet_native_meta.js")
PREFIX = "(globalThis.HWMStudio ||= {}).IsletNativeMeta = "


def encode(volume: Path):
    with tifffile.TiffFile(volume) as tif:
        pixels = ET.fromstring(tif.pages[0].description).find(".//{*}Pixels")
        names = [e.get("Name") for e in pixels.findall("{*}Channel")]
        if names != ["Collagen IV", "Glucagon", "Smooth Muscle Actin"]:
            raise ValueError("Stain names or order")
        if pixels.get("DimensionOrder") != "XYCZT" or [
            float(pixels.get(f"PhysicalSize{k}")) for k in "XYZ"
        ] != [source.PITCH, source.PITCH, 1]:
            raise ValueError("Sampling changed")
        image = tif.asarray(maxworkers=2)
    if image.shape != (68, 3, 1024, 1024) or image.dtype != np.uint16:
        raise ValueError("Unexpected field")
    out = bytearray()
    counts, digests = [], []
    for k, floor in enumerate(source.FLOOR):
        # Lookup in float64 over all uint16 inputs. No XY averaging here.
        level = np.maximum(0, np.arange(65536, dtype=np.float64) - floor)
        lookup = np.rint(255 * np.sqrt(level / (65535 - floor))).astype(np.uint8)
        channel = lookup[image[:, k]]
        digests.append(hashlib.sha256(channel).hexdigest())
        # A little-endian 32-bit occupancy mask per tile followed by
        # the concatenated nonzero values in the same (z, y, x) tile order.
        tiles = channel.reshape(68, 256, 4, 128, 8).transpose(0, 1, 3, 2, 4).ravel()
        active = tiles > 0
        mask = np.packbits(active, bitorder="little")
        values = tiles[active]
        counts.append(len(values))
        out.extend(mask)
        out.extend(values)
    return bytes(out), counts, digests


def build(folder: Path, check: bool):
    _, volume, _ = source.sources(folder)
    data, counts, hashes = encode(volume)
    if check:
        # Compare the decompressed bytes. zlib versions may differ.
        compressed = PACK.read_bytes()
        if gzip.decompress(compressed) != data:
            raise ValueError("Changed native display field")
    else:
        compressed = gzip.compress(data, compresslevel=6, mtime=0)
        PACK.write_bytes(compressed)
    meta = {
        "format": 1,
        "source": source.SOURCE,
        "credit": "Campbell-Thompson et al., Human islet microvasculature analysis, SPARC 43 v5, CC BY 4.0. MBF Bioscience OME conversion. One field windowed and recolored.",
        "floors": list(source.FLOOR),
        "nonzero": counts,
        "channels": hashes,
        "sha256": hashlib.sha256(compressed).hexdigest(),
        "bytes": len(compressed),
        "expanded": len(data),
    }
    text = (
        "// Optional microscopy. See tools/atlas/ISLET.md and build_islet_native.py.\n"
        + PREFIX
        + json.dumps(meta, separators=(",", ":"))
        + ";\n"
    )
    if check:
        if META.read_text() != text:
            raise ValueError("Changed native field metadata")
    else:
        META.write_text(text)
    print("packed", len(compressed), "indexed", len(data), "active", counts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    build(args.folder, args.check)
