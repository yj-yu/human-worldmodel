"""Export only the deposited 7VSI reference pose for offline rendering.

Source and scope in EXPOSURE_POSE.md. No comparison with or morphing
between other structures. Use only the fixed archived mmCIF version.
"""

from __future__ import annotations

import argparse
import base64
import collections
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

from tools.evidence.sglt2_mesh import ASSET, CHAINS, Structure, reference_axes, segments

SHA = "fc998b82edd7a13a74fec5a83e1def65ff26e10aee4e588bb724100126c034f0"
TARGET = ASSET.with_name("hwm_exposure_pose.js")


def generate(directory):
    raw = gzip.decompress((directory / "7VSI.cif.gz").read_bytes())
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("7VSI source changed. Review the entry before any update.")
    traces = {a: {} for a in CHAINS}
    helices = {a: [] for a in CHAINS}
    ligand = {}
    elements = {}
    links = []
    resolution = None
    for line in raw.decode().splitlines():
        if not line.startswith(
            ("ATOM ", "HETATM ", "HELX_P ", "7R3 ", "_em_3d_reconstruction.resolution ")
        ):
            continue
        r = line.split()
        if r[0] == "_em_3d_reconstruction.resolution":
            resolution = float(r[1])
        elif r[0] == "7R3":
            if len(r) == 7 and r[3] in ("sing", "doub"):
                links.append((r[1], r[2], 1 if r[3] == "sing" else 2))
        elif r[0] == "HELX_P":
            if r[4] in traces and r[4] == r[8]:
                helices[r[4]].append([int(r[5]), int(r[9])])
        else:
            if len(r) != 21 or r[20] != "1" or r[4] != ".":
                raise ValueError("Unexpected atom format")
            name, chain = r[3], r[6]
            if r[0] == "ATOM" and chain in traces and name == "CA":
                index = int(r[8])
                if index in traces[chain] or r[8] != r[16] or r[18] != chain:
                    raise ValueError("Unexpected C-alpha index")
                traces[chain][index] = np.asarray(r[10:13], float)
            if r[0] == "HETATM" and r[5] == "7R3" and r[2] != "H":
                if name in ligand or chain != "E":
                    raise ValueError("Unexpected marker")
                ligand[name] = np.asarray(r[10:13], float)
                elements[name] = r[2]
    if resolution != 2.95 or [len(traces[k]) for k in CHAINS] != [586, 30]:
        raise ValueError("Unexpected metadata")
    bonds = [(a, b, n) for a, b, n in links if a in ligand and b in ligand]
    if collections.Counter(elements.values()) != {
        "C": 23,
        "O": 7,
        "CL": 1,
    } or collections.Counter(c for _, _, c in bonds) != {1: 28, 2: 6}:
        raise ValueError("Unexpected non-hydrogen graph")
    origin, axes = reference_axes(Structure(traces, helices, ligand))
    points = [traces[k][j] for k in CHAINS for j in sorted(traces[k])] + list(
        ligand.values()
    )
    q = np.rint(100 * ((np.stack(points) - origin) @ axes))
    if not np.all(np.abs(q) < 32768) or not np.isclose(np.linalg.det(axes), 1):
        raise ValueError("Unexpected frame")
    return {
        "pdb": "7VSI",
        "resolution": resolution,
        "segments": {k: segments(traces[k]) for k in CHAINS},
        "helix": helices,
        "markers": list(ligand),
        "elements": elements,
        "bonds": bonds,
        "xyz": base64.b64encode(q.astype("<i2").tobytes()).decode("ascii"),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    data = generate(args.directory)
    text = (
        "// wwPDB 7VSI (CC0) · Niu et al. 2022 · tools/evidence/exposure_pose.py\n"
        "(globalThis.HWMStudio ||= {}).ExposurePose = "
        + json.dumps(data, separators=(",", ":"))
        + ";\n"
    )
    if args.check:
        if TARGET.read_text(encoding="utf-8") != text:
            raise SystemExit("Stale reference structure")
    else:
        TARGET.write_text(text, encoding="utf-8")
    print(data["pdb"], data["segments"], len(data["markers"]), "non-hydrogen atoms")


if __name__ == "__main__":
    main()
