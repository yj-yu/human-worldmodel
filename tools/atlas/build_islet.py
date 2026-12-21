"""Compile one attributed SPARC islet field and its matching Vesselucida traces.

Only public microscopy. Keep raw source files outside the repository.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import re
import tempfile
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "src/human_worldmodel/studio3d/assets/hwm_islet_data.js"
MANIFEST = "https://api.pennsieve.io/discover/datasets/43/versions/5/metadata"
PUBLIC = "https://sparc-prod-aod-discover-publish50-use1.s3.amazonaws.com/43/"
SOURCE = "https://doi.org/10.26275/fcrd-lbid"
FILES = {
    102: (
        "XML",
        399496,
        "b4bb6e39da5803cf8f9b0c66f57f83522d11bfa5c9784344a1a3f66a74b784dd",
    ),
    103: (
        "TIFF",
        427938990,
        "6ecbed99ef5f8ebaf3a2ef1adf127a72552f144ec1b3563f31e280ad5ddfbbde",
    ),
    124: (
        "MSExcel",
        73431,
        "ac6e0e6bb9906b33afb0d035dad11aa2ceba62b30cd686f6977b217ca70d48d7",
    ),
}
PITCH = 0.415133
# Inner 544 native pixels use finer sampling. The full physical field is retained.
FIRST, LAST = 224, 768
START = np.r_[0:FIRST:4, FIRST:LAST:2, LAST:1024:4]
WIDTH = np.diff(np.r_[START, 1024])
SIDE = len(START)
DEPTH = 68
FLOOR = (4000, 5000, 3800)
ORIGIN = np.array([109.048676, -32.282173, 0])
CREDIT = (
    "Campbell-Thompson M, Butterworth E, Carty K, Nasif L & Peñaloza J. "
    "Human islet microvasculature analysis, SPARC 43 v5 (2021). "
    "MBF Bioscience segmentation and OME-TIFF. CC BY 4.0. "
    "One field, spatial binning, display windows, interpolation, recoloring and 3D rendering."
)


def sources(folder, download=False):
    folder = folder.resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("Select a source directory outside the checkout")
    if download:
        folder.mkdir(parents=True, exist_ok=True)
        with urlopen(MANIFEST, timeout=65) as f:
            index = json.load(f)
        if index["pennsieveDatasetId"] != 43 or index["version"] != 5:
            raise ValueError("SPARC release changed")
    paths = []
    for i, (kind, size, sha) in FILES.items():
        path = folder / f"file{i}"
        if not path.exists() and download:
            matches = [
                v
                for v in index["files"]
                if v.get("sha256") and base64.b64decode(v["sha256"]).hex() == sha
            ]
            if (
                len(matches) != 1
                or matches[0]["fileType"] != kind
                or matches[0]["size"] != size
            ):
                raise ValueError("Missing pinned source")
            rec = matches[0]
            url = (
                PUBLIC + quote(rec["path"]) + "?versionId=" + quote(rec["s3VersionId"])
            )
            with tempfile.TemporaryFile(dir=folder) as dest:
                for first in range(0, size, 8 << 20):
                    last = min(first + (8 << 20), size) - 1
                    req = Request(url, headers={"Range": f"bytes={first}-{last}"})
                    with urlopen(req, timeout=180) as stream:
                        if (
                            stream.status != 206
                            or stream.headers.get("Content-Range")
                            != f"bytes {first}-{last}/{size}"
                        ):
                            raise ValueError("Expected a byte range")
                        data = stream.read()
                        if len(data) != last - first + 1:
                            raise ValueError("Truncated transfer")
                        dest.write(data)
                dest.seek(0)
                if hashlib.file_digest(dest, "sha256").hexdigest() != sha:
                    raise ValueError("Incomplete source")
                dest.seek(0)
                with path.open("xb") as f:
                    while chunk := dest.read(1 << 20):
                        f.write(chunk)
        with path.open("rb") as f:
            if (
                path.stat().st_size != size
                or hashlib.file_digest(f, "sha256").hexdigest() != sha
            ):
                raise ValueError(f"Restore the pinned {kind} file")
        paths.append(path)
    return paths


def outline(xml, workbook):
    import openpyxl

    tree = ET.parse(xml)
    image = tree.find("images/image")
    if image is None or any(float(image.find("scale").get(s)) != PITCH for s in "xy"):
        raise ValueError("Incorrect microscope scale")
    if any(
        float(image.find("coord").get(s)) != val
        for s, val in zip("xyz", ORIGIN, strict=True)
    ):
        raise ValueError("Tracing offset changed")

    def coordinates(e):
        return np.array([[float(p.get(k)) for k in "xyzd"] for p in e.findall("point")])

    edges = [coordinates(e) for e in tree.findall("vessel/edges/edge")]
    loops = [coordinates(e) for e in tree.findall("contour")]
    lengths = np.array(
        [np.linalg.norm(np.diff(p[:, :3], axis=0), axis=1).sum() for p in edges]
    )
    if (
        len(edges),
        len(loops),
        (lengths > 0).sum(),
        sum(map(len, edges)),
        sum(map(len, loops)),
    ) != (285, 20, 284, 3765, 893):
        raise ValueError("Geometry mismatch")
    with workbook.open("rb") as f:
        book = openpyxl.load_workbook(f, read_only=True, data_only=True)
        try:
            records = list(book.worksheets[0].values)[2:]
            published = [v[0] for v in records if isinstance(v[0], int | float)]
        finally:
            book.close()
    # The spreadsheet includes one zero-length edge. The XML also has
    # a final 11.053 µm edge absent from the worksheet. Retain the XML.
    np.testing.assert_allclose(lengths[:-1], published, rtol=0, atol=0.006)
    np.testing.assert_allclose(
        [lengths.sum(), sum(published), lengths[-1]],
        [9751.5401, 9740.53, 11.053],
        rtol=0,
        atol=0.0001,
    )
    return edges, loops


def local(p):
    """From traced µm to positive field coordinates, including half a pixel."""
    return (p[..., :3] - ORIGIN) * [1, -1, -1] + [PITCH / 2, PITCH / 2, 0.5]


def lines(edges):
    # Use a 1 µm coordinate bias for a trace just beyond the field.
    out = []
    for row in edges:
        pos = np.column_stack([local(row) + 1, row[:, 3]])
        quant = np.rint(pos * 100)
        if quant.min() < 0 or quant.max() > 65535:
            raise ValueError("Geometry range")
        out.append(np.concatenate([[len(row)], quant.ravel()]))
    return np.concatenate(out).astype("<u2").tobytes()


def runs(a):
    """Zero run of 1..128 or literal run of 1..128. Larger lengths split."""
    b = bytearray()
    for match in re.finditer(rb"\x00{1,128}|[^\x00]{1,128}", a.tobytes()):
        x = match[0]
        if x[0]:
            b.append(127 + len(x))
            b.extend(x)
        else:
            b.append(len(x) - 1)
    return bytes(b)


def envelope(contours):
    """Signed-distance interpolation between the annotated planes, in pixel units."""
    from scipy.ndimage import distance_transform_edt as edt
    from skimage.draw import polygon

    pixels = {}
    for src in contours:
        p = local(src)
        if not np.all(p[:, 2] == p[0, 2]):
            raise ValueError("Expected a plane")
        z = math.floor(p[0, 2])
        mask = pixels.setdefault(z, np.zeros((SIDE, SIDE), bool))
        xy = p[:, :2].T / PITCH
        # All nonzero contour samples lie in the uniformly spaced inner field.
        if xy.min() < FIRST + 8 or xy.max() > LAST - 8:
            raise ValueError("Outlying annotation")
        x, y = (xy - FIRST) / 2 + FIRST / 4 - 0.5
        rr, cc = polygon(y, x, shape=mask.shape)
        mask[rr, cc] = True
    if sorted(pixels) != list(range(3, 44, 4)):
        raise ValueError("Annotated planes changed")
    out = np.zeros((DEPTH, SIDE, SIDE), np.uint8)
    prev = np.zeros((SIDE, SIDE))
    for z, mask in sorted(pixels.items()):
        phi = edt(mask) - edt(~mask)
        for j in range(1 if z == 3 else 4):
            u = phi if not j else phi * (1 - j / 4) + prev * (j / 4)
            out[z - j] = np.rint(np.clip(0.5 + u / 7, 0, 1) * 255).astype(np.uint8)
        prev = phi
    return out


def intensity(a, low):
    """Average xy blocks. Leave depth sampling intact."""
    sums = np.add.reduceat(a, START, axis=2, dtype=np.uint32)
    sums = np.add.reduceat(sums, START, axis=1, dtype=np.uint32)
    mean = sums / np.outer(WIDTH, WIDTH)
    return np.rint(255 * np.sqrt(np.maximum(mean - low, 0) / (65535 - low))).astype(
        np.uint8
    )


def b64(b):
    return base64.b64encode(b).decode("ascii")


def build(xml, volume, sheet):
    import tifffile
    from scipy.ndimage import map_coordinates

    edges, loops = outline(xml, sheet)
    with tifffile.TiffFile(volume) as tif:
        root = ET.fromstring(tif.pages[0].description)
        p = root.find(".//{*}Pixels")
        names = [v.attrib["Name"] for v in p.findall("{*}Channel")]
        if (
            names != ["Collagen IV", "Glucagon", "Smooth Muscle Actin"]
            or p.get("DimensionOrder") != "XYCZT"
        ):
            raise ValueError("Stain order")
        if [float(p.get(f"PhysicalSize{k}")) for k in "XYZ"] != [PITCH, PITCH, 1]:
            raise ValueError("Pixel spacing")
        img = tif.asarray(maxworkers=2)
    if img.shape != (DEPTH, 3, 1024, 1024) or img.dtype != np.uint16:
        raise ValueError("OME stack")
    indices = (local(np.concatenate(edges)) / [PITCH, PITCH, 1] - 0.5).T[::-1]
    sample = [
        float(
            map_coordinates(
                img[:, 0], indices + [[i], [0], [0]], order=1, mode="nearest"
            ).mean()
        )
        for i in (-6, 0, 6)
    ]
    if sample[1] < 3 * max(sample[0], sample[2]):
        raise ValueError("Collagen IV channel and traces appear misaligned")
    signals = [intensity(img[:, i], v) for i, v in enumerate(FLOOR)]
    channels = [*signals, envelope(loops)]
    return {
        "source": SOURCE,
        "credit": CREDIT,
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "names": names,
        "size": [SIDE, SIDE, DEPTH],
        "nativePitch": [PITCH, PITCH, 1],
        "shape": [1024, 1024, DEPTH],
        "fine": [FIRST, LAST],
        "low": FLOOR,
        "edges": len(edges),
        "contours": len(loops),
        "offsetMeans": [round(x, 3) for x in sample],
        "packed": [b64(runs(q)) for q in signals]
        + [b64(runs(np.diff(channels[-1], axis=2, prepend=np.uint8(0))))],
        "counts": [int(np.count_nonzero(q)) for q in channels],
        "sha256": [hashlib.sha256(q.tobytes()).hexdigest() for q in channels],
        "traces": b64(lines(edges)),
    }


def render(record):
    return (
        "// Derived by tools/atlas/build_islet.py from SPARC 43 v5. See tools/atlas/ISLET.md.\n"
        "(globalThis.HWMStudio ||= {}).IsletData = "
        + json.dumps(record, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + ";\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = build(*sources(args.folder, args.download))
    text = render(result)
    if args.check:
        if DEST.read_text() != text:
            raise SystemExit("Islet field changed")
    else:
        DEST.write_text(text)
    print(
        len(text),
        result["offsetMeans"],
        result["counts"],
        [len(x) for x in result["packed"]],
    )


if __name__ == "__main__":
    main()
