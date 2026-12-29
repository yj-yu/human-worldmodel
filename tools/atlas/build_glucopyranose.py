"""Align the wwPDB CCD ideal alpha and beta D-glucopyranose rings without reflections."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

TARGET = (
    Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_glucopyranose_data.js"
)
DIGESTS = {
    "GLC": "07eedff69de20c995d0aaf1f582bc6b9ecbf63bd6b4702dbb5141dcb3ab0f260",
    "BGC": "f5bb693508c257f731303e53d18fdcc03cd572bfce1d289c21ec1a2e76f3bb82",
}
NAMES = "C1 C2 C3 C4 C5 C6 O1 O2 O3 O4 O5 O6 H1 H2 H3 H4 H5 H61 H62 HO1 HO2 HO3 HO4 HO6".split()
RING = [0, 1, 2, 3, 4, 10]
PREFIX = (
    "// Ideal D-glucopyranose coordinates from wwPDB CCD GLC and BGC. See tools/atlas/GLUCOPYRANOSE.md.\n"
    + "globalThis.HWMStudio.GlucopyranoseData = "
)


def read(folder, key):
    import gemmi

    path = folder / (key + ".cif")
    if hashlib.sha256(path.read_bytes()).hexdigest() != DIGESTS[key]:
        raise ValueError("Check edition and hash of " + path.name)
    b = gemmi.cif.read_file(str(path)).sole_block()
    if b.name != key or b.find_value("_chem_comp.pdbx_ideal_coordinates_details") != "Corina":
        raise ValueError("Expected CCD ideal coordinates")

    def rows(name):
        table = b.get_mmcif_category("_chem_comp_" + name + ".")
        return [dict(zip(table, r, strict=True)) for r in zip(*table.values(), strict=True)]

    atoms = {a["atom_id"]: a for a in rows("atom")}
    if set(atoms) != set(NAMES) or any(atoms[k]["type_symbol"] != k[0] for k in NAMES):
        raise ValueError("Expected neutral C6 H12 O6")
    stereo = "".join(atoms[k]["pdbx_stereo_config"] for k in NAMES[:5])
    if stereo != ("SRSSR" if key == "GLC" else "RRSSR"):
        raise ValueError("Unexpected configuration")
    points = np.array([[float(atoms[k]["pdbx_model_Cartn_" + a + "_ideal"]) for a in "xyz"] for k in NAMES])
    bonds = sorted(
        sorted([NAMES.index(b["atom_id_1"]), NAMES.index(b["atom_id_2"])])
        for b in rows("bond")
        if b["value_order"] == "SING"
    )
    return points, bonds


def orient(points):
    # Frame of the sugar ring. Plane normal toward C6, C1 on the right.
    p = points - points[RING].mean(axis=0)
    y = np.linalg.svd(p[RING], full_matrices=False)[2][-1]
    if y @ p[5] < 0:
        y = -y
    x = p[0] - p[3]
    x = x - (x @ y) * y
    x = x / np.linalg.norm(x)
    return p @ np.column_stack([x, y, np.cross(x, y)])


def align(alpha, beta):
    alpha = orient(alpha)
    beta = beta - beta[RING].mean(axis=0)
    u, _, vt = np.linalg.svd(beta[RING].T @ alpha[RING])
    correction = np.diag([1, 1, np.sign(np.linalg.det(u @ vt))])
    return alpha, beta @ (u @ correction @ vt)


def encode(folder):
    a, links = read(folder, "GLC")
    b, other = read(folder, "BGC")
    if links != other or len(links) != 24:
        raise ValueError("Expected identical connectivity with 24 bonds")
    alpha, beta = align(a, b)
    if not (alpha[6, 1] < 0 < beta[6, 1] and alpha[5, 1] > 0 and beta[5, 1] > 0):
        raise ValueError("C1 hydroxyl orientation check failed")
    payload = dict(
        unit="Å", names=NAMES, bonds=links, GLC=alpha.round(6).tolist(), BGC=beta.round(6).tolist()
    )
    return PREFIX + json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + ";\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--check", action="store_true")
    modes.add_argument("--write", action="store_true")
    args = parser.parse_args()
    text = encode(args.folder)
    if args.write:
        TARGET.write_text(text, encoding="utf-8")
    elif TARGET.read_text(encoding="utf-8") != text:
        raise SystemExit("Rebuild " + TARGET.name)
    print(TARGET.name, len(text.encode()), "bytes")


if __name__ == "__main__":
    main()
