"""Build the 1 mm spatial reference from the MNI152NLin2009cAsym group template.

No input is an individual scan. The exact TemplateFlow files (including the
licence) are required. See BRAIN.md for acquisition and viewing conventions.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import struct
import zlib
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src/human_worldmodel/studio3d/assets/hwm_neuro_volume.js"
TEMPLATE = "MNI152NLin2009cAsym"
BASE = "https://templateflow.s3.amazonaws.com/tpl-" + TEMPLATE + "/"
T1 = f"tpl-{TEMPLATE}_res-01_T1w.nii.gz"
MASK = f"tpl-{TEMPLATE}_res-01_desc-brain_mask.nii.gz"
GM, WM, CSF = (f"tpl-{TEMPLATE}_res-01_label-{t}_probseg.nii.gz" for t in ("GM", "WM", "CSF"))
CHECKSUMS = {
    GM: "662b18e83dddc554b19c621d9750af3454b54d4e103df03633eacced3884805a",
    WM: "b2f80e29f5a1ef55325215d1716ef611f5b1a3cd97b4a49ef4e9564e9564e945",
    CSF: "8a74e36b067a3fb670f6785b94479cc3df4d219a3f72d69d57aef332e4947048",
    "LICENSE": "034040c3ae006905f8052cef5bd387b6199d82d7d040207b28e404de6f4ccd17",
    "template_description.json": "6929428cf26c4f34ec39dca089ed6db53c21c7accefca8a0201d21694279b498",
    T1: "0eccb9ade99842f6ccb88dfa7a6c9f5df7cb78637757084ec6372c85146e9b84",
    MASK: "e40bb1816736504d4c25abc243c1c8503df1d308f64c048318aa4b829e09a7ae",
}
IDENTITY = np.array([[1, 0, 0, -96], [0, 1, 0, -132], [0, 0, 1, -78]], dtype=float)
SHAPE = (193, 229, 193)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def read(folder, name):
    payload = (folder / name).read_bytes()
    if digest(payload) != CHECKSUMS[name]:
        raise ValueError("Expected the pinned " + name)
    return payload


def grid(folder, name):
    raw = gzip.decompress(read(folder, name))

    def checked(start, fmt, expected):
        if struct.unpack_from("<" + fmt, raw, start) != expected:
            raise ValueError("Unexpected NIfTI header in " + name)

    checked(0, "i", (348,))
    checked(40, "4h", (3, *SHAPE))
    dtype, fields = {T1: ("<i2", (4, 16)), MASK: ("u1", (2, 8))}.get(name, ("<f4", (16, 32)))
    checked(70, "2h", fields)
    checked(80, "3f", (1.0, 1.0, 1.0))
    checked(108, "3f", (352.0, 0.30518510937690735 if name == T1 else 1.0, 0.0))
    checked(254, "h", (4,))
    checked(280, "12f", tuple(IDENTITY.ravel()))
    checked(344, "4s", (b"n+1\0",))
    return np.frombuffer(raw, dtype=dtype, offset=352).reshape(SHAPE[::-1])


def encode(v):
    # 3-D inclusion-exclusion gives a small residual on a smooth T1 field.
    # Values are *unsigned bytes* with modular subtraction after clipping
    # the predictor, also at the boundary of the mask.
    p = np.pad(v.astype(np.int32), ((1, 0),) * 3)
    adjacent = p[1:, 1:, :-1] + p[1:, :-1, 1:] + p[:-1, 1:, 1:]
    diagonals = p[1:, :-1, :-1] + p[:-1, :-1, 1:] + p[:-1, 1:, :-1]
    corner = p[:-1, :-1, :-1]
    residual = (v - np.clip(adjacent - diagonals + corner, 0, 255)).astype(np.uint8)
    return zlib.compress(residual.tobytes(), level=6)


def prepare(t1, mask):
    if mask.shape != t1.shape or np.max(mask) != 1:
        raise ValueError("Invalid brain support")
    occupied = np.nonzero(mask)
    corner = np.array([i.min() - 1 for i in occupied])
    opposite = np.array([i.max() + 2 for i in occupied])
    if np.any(corner < 0) or np.any(opposite > mask.shape):
        raise ValueError("Expected a one-voxel border")
    region = tuple(slice(a, b) for a, b in zip(corner, opposite))
    origin = corner[::-1] + IDENTITY[:, 3].astype(int)
    # Display codes refer to stored intensities, without the NIfTI scale.
    # The affine maps voxel centres to RAS millimetres.
    value = np.clip((t1[region].astype(np.int32) + 64) // 128, 1, 255)
    volume = np.where(mask[region], value, 0).astype(np.uint8)
    meta = {
        "id": TEMPLATE,
        "size": list(volume.shape[::-1]),
        "origin": origin.tolist(),
        "spacing": 1,
        "support": int(np.count_nonzero(volume)),
        "sha256": digest(volume.tobytes()),
        "licence": "LicenseRef-HPND-MNI",
        "source": "TemplateFlow",
    }
    return volume, meta


def probabilities(folder, mask):
    # Keep the three priors independently. They need not add to one, in
    # particular near the edge of the skull-stripped reference.
    inside = mask.astype(bool)
    packed = np.zeros(np.count_nonzero(inside), dtype="<u2")
    counts = []
    for j, name in enumerate((GM, WM, CSF)):
        field = grid(folder, name)[inside]
        if not (np.min(field) >= -1e-5 and np.max(field) <= 1.00001):
            raise ValueError("Invalid tissue probability")
        label = np.rint(np.clip(field, 0, 1) * 15).astype("<u2")
        # Four bits retain membership at 0.5 including exact ties.
        if not np.array_equal(label >= 8, field >= 0.5):
            raise ValueError("Probability threshold moved")
        counts.append(int(np.count_nonzero(label >= 8)))
        packed |= label << (4 * j)
    return packed.tobytes(), counts


def script(volume, meta, licence, fields):
    code = base64.b64encode(encode(volume)).decode("ascii")
    head = json.dumps(meta, ensure_ascii=False, separators=(",", ":"))
    return (
        "/* Generated by tools/atlas/build_brain.py. Masked 1 mm T1 template.\n"
        + licence.rstrip()
        + "\n*/\n"
        + "(function(S){'use strict';\n"
        + "S.NeuroVolume=Object.freeze({meta:"
        + head
        + ",\n"
        + "deflate:'"
        + code
        + "',\nprobabilities:'"
        + base64.b64encode(zlib.compress(fields, level=7)).decode("ascii")
        + "' });\n})(globalThis.HWMStudio);\n"
    )


def build(folder):
    licence = read(folder, "LICENSE").decode("ascii")
    info = json.loads(read(folder, "template_description.json"))
    if info["Identifier"] != TEMPLATE or info["License"] not in licence:
        raise ValueError("Template identity or licence mismatch")
    mask = grid(folder, MASK)
    volume, meta = prepare(grid(folder, T1), mask)
    fields, counts = probabilities(folder, mask)
    meta["halfCounts"] = counts
    meta["fieldsSha256"] = digest(fields)
    print(meta)
    return script(volume, meta, licence, fields)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    bundle = build(args.folder)
    if args.check:
        if bundle != OUT.read_text(encoding="utf8"):
            raise SystemExit("Unexpected brain bundle")
    else:
        OUT.write_text(bundle, encoding="utf8")
    print(len(bundle), OUT.name)
