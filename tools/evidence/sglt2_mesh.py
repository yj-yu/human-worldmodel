"""Generate an aligned, coordinate-only 3D inset of public human SGLT2 structures.

Usage and source attribution in TUBULE_GEOMETRY.md. Inputs are local,
version-pinned wwPDB mmCIF files. No sequence or patient information is
used in the exported asset. This is a reader for four snapshots only.
"""

from __future__ import annotations

import argparse
import base64
from dataclasses import dataclass
import gzip
import hashlib
import json
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
ASSET = ROOT / "src/human_worldmodel/studio3d/assets/hwm_sglt2_data.js"
# Uncompressed digests. Compression headers may change independently of the record.
SOURCES = {
    "9KKQ": ("2ac57c33b1c792373f0e7cba5babaf6a201c27fbdaf64309b34d9f34131c4f92", 2.60, 579, 30, True, True),
    "9KMN": (
        "e0ccac9e3e0c1132ae0da3bf289742358bdcaea7729d7392df59708382f61aef",
        2.47,
        572,
        30,
        True,
        False,
    ),
    "9KKW": (
        "ca39ab70e1615828c6eb58996d230443c854caf2e55c05484caee1378556296b",
        2.92,
        565,
        25,
        False,
        False,
    ),
    "9KL0": (
        "8c503506b787bb6eae2cb1cb23c5f0ed70d87dbcfe66df2993693fdd49b12f60",
        3.16,
        503,
        30,
        False,
        False,
    ),
}
# Approximate membrane-up direction in the reference pose only. Orient
# annotated helices toward the outside. From UniProtKB P31639, 2026-12.
SPANS = (
    (44, 23),
    (64, 85),
    (114, 94),
    (137, 166),
    (195, 174),
    (196, 217),
    (295, 276),
    (310, 331),
    (406, 376),
    (425, 446),
    (477, 452),
    (483, 505),
    (547, 524),
    (652, 670),
)
SUGAR = ("C1", "C2", "C3", "C4", "C5", "C6", "O1", "O2", "O3", "O5", "O6", "F4")
CHAINS = ("A", "B")


@dataclass
class Structure:
    chains: dict
    helices: dict
    other: dict


def read(directory, code):
    expected, _, na, nb, bound, sodium = SOURCES[code]
    raw = gzip.decompress((directory / (code + ".cif.gz")).read_bytes())
    if hashlib.sha256(raw).hexdigest() != expected:
        raise ValueError(f"{code}: verify the archived source version before updating")
    chains = {k: {} for k in CHAINS}
    helices = {k: [] for k in CHAINS}
    other = {}
    for line in raw.decode().splitlines():
        if not line.startswith(("ATOM ", "HETATM ", "HELX_P ")):
            continue
        row = line.split()
        if row[0] == "HELX_P":
            if row[4] in chains:
                if row[4] != row[8]:
                    raise ValueError("Mixed helix")
                helices[row[4]].append([int(row[5]), int(row[9])])
            continue
        if len(row) != 21 or row[4] != "." or row[20] != "1":
            raise ValueError("Unexpected atom format")
        point = np.asarray(row[10:13], float)
        name, kind, key = row[3], row[5], row[6]
        if row[0] == "ATOM" and key in CHAINS and name == "CA":
            seq = int(row[8])
            if seq in chains[key] or row[8] != row[16] or row[18] != key:
                raise ValueError("Coordinate index")
            chains[key][seq] = point
        if row[0] == "HETATM" and kind in ("A1EFW", "NA"):
            if name in other:
                raise ValueError("Ambiguous substrate")
            other[name] = point
    if [len(chains[k]) for k in CHAINS] != [na, nb]:
        raise ValueError("Incomplete chains")
    if tuple(other) != (("NA",) if sodium else ()) + (SUGAR if bound else ()):
        raise ValueError("Substrate")
    return Structure(chains, helices, other)


def unit(v):
    return v / np.linalg.norm(v)


def reference_axes(structure):
    a = structure.chains["A"]
    normal = []
    centers = []
    for lo, hi in SPANS:
        if lo not in a or hi not in a:
            raise ValueError("Missing reference span")
        normal.append(unit(a[hi] - a[lo]))
        centers.append((a[hi] + a[lo]) / 2)
    up = unit(np.mean(normal, axis=0))
    origin = np.mean(centers, axis=0)
    edge = np.mean(list(structure.chains["B"].values()), axis=0) - origin
    front = unit(np.cross(edge, up))
    right = np.cross(up, front)
    return origin, np.stack([right, up, front], axis=1)


def fit(moving, reference):
    """Row-vector Kabsch fit with explicit reflection rejection."""
    center = moving.mean(axis=0)
    goal = reference.mean(axis=0)
    u, _, vh = np.linalg.svd((moving - center).T @ (reference - goal))
    if np.linalg.det(u @ vh) < 0:
        u[:, -1] *= -1
    rotation = u @ vh
    delta = goal - center @ rotation
    residual = moving @ rotation + delta - reference
    return rotation, delta, float(np.sqrt(np.mean(np.sum(residual**2, axis=1))))


def segments(points):
    result = []
    for i in sorted(points):
        if result and i == result[-1][0] + result[-1][1]:
            if np.linalg.norm(points[i] - points[i - 1]) > 4.1:
                raise ValueError("Unmodeled gap")
            result[-1][1] += 1
        else:
            result.append([i, 1])
    return result


def asset(inputs):
    ref = inputs["9KKQ"]
    common = sorted(set.intersection(*(set(s.chains["A"]) for s in inputs.values())))
    origin, axes = reference_axes(ref)

    def selected(s):
        return np.stack([s.chains["A"][i] for i in common])

    data = []
    for code, s in inputs.items():
        rot, offset, rms = fit(selected(s), selected(ref))
        chunks = {k: segments(s.chains[k]) for k in CHAINS}
        points = [s.chains[k][j] for k in CHAINS for j in sorted(s.chains[k])] + list(s.other.values())
        aligned = (np.stack(points) @ rot + offset - origin) @ axes
        q = np.rint(100 * aligned)
        if not np.all(np.abs(q) < 32768):
            raise ValueError("Position out of bounds")
        encoded = base64.b64encode(q.astype("<i2").tobytes()).decode("ascii")
        data.append(
            dict(
                pdb=code,
                resolution=SOURCES[code][1],
                rmsd=round(rms, 4),
                segments=chunks,
                helix=s.helices,
                markers=list(s.other),
                xyz=encoded,
            )
        )
    return dict(common=len(common), nmPerUnit=0.001, structures=data)


def generate(directory):
    return asset({code: read(directory, code) for code in SOURCES})


def render(data):
    return (
        "// wwPDB coordinates (CC0) · Cui et al. 2025 · tools/evidence/sglt2_mesh.py\n"
        "(globalThis.HWMStudio ||= {}).Sglt2Data = "
        + json.dumps(data, indent=2, ensure_ascii=False)
        + ";\n"
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    data = generate(args.directory)
    text = render(data)
    if args.check:
        if ASSET.read_text(encoding="utf-8") != text:
            raise SystemExit("Stale SGLT2 mesh")
    else:
        ASSET.write_text(text, encoding="utf-8")
    print(data["common"], "shared alpha carbons")
    for row in data["structures"]:
        print(row["pdb"], row["rmsd"], row["segments"])


if __name__ == "__main__":
    main()
