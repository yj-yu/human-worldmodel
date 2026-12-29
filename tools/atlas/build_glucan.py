"""Package only the six-residue glucose ligand of PDB 4J3W and its local density.

The atomic example is separate from synthetic glycogen, human tissue, and the
physiological model. See GLUCAN.md for source URLs and reproduction.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

TARGET = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets/hwm_glucan_data.js"
DIGESTS = {
    "4j3w.cif": "d9feb7c9a925f5917d6e79955526932e87c6c52bd1d190a087fbb19a872ec70f",
    "4j3w.ccp4": "9cdb21fba8b8e26ba2697a7d2083a65e8879ac58199de0381c437b1ece41edb5",
    "4j3w-val.xml.gz": "9b8e9e2cdc30bbb58233082d1df2be9272f3f5c761ac73194acf64390e128098",
}
PREFIX = "// Derived from PDB 4J3W chain B, PDBe and wwPDB. See tools/atlas/GLUCAN.md.\n"
PREFIX += "globalThis.HWMStudio.GlucanData = "


def table(block, category):
    values = block.get_mmcif_category("_" + category + ".")
    return [dict(zip(values, row, strict=True)) for row in zip(*values.values(), strict=True)]


def structure(path):
    import gemmi

    block = gemmi.cif.read_file(str(path)).sole_block()
    if block.name.lower() != "4j3w" or float(block.find_value("_refine.ls_d_res_high")) != 1.67:
        raise ValueError("Expected the 1.67 Å X-ray model of 4J3W")
    atoms = []
    index = {}
    for row in table(block, "atom_site"):
        if row["label_asym_id"] != "B":
            continue
        if (
            row["label_comp_id"] != "GLC"
            or row["label_entity_id"] != "2"
            or row["type_symbol"] not in ("C", "O")
            or row["pdbx_PDB_model_num"] != "1"
            or float(row["occupancy"]) != 1
        ):
            raise ValueError("Unexpected atom in chain B")
        key = int(row["auth_seq_id"]), row["label_atom_id"]
        if key in index:
            raise ValueError(f"Duplicate {key}")
        index[key] = len(atoms)
        atoms.append([*key, *(float(row["Cartn_" + k]) for k in "xyz"), float(row["B_iso_or_equiv"])])
    dictionary = [
        (r["atom_id_1"], r["atom_id_2"])
        for r in table(block, "chem_comp_bond")
        if r["comp_id"] == "GLC" and r["value_order"] == "sing"
    ]
    bonds = [
        [index[(n, a)], index[(n, b)]]
        for n in range(1, 7)
        for a, b in dictionary
        if (n, a) in index and (n, b) in index
    ]
    # Check two independently encoded lists of inter-residue links. Never infer
    # connectivity just from spatial proximity, including near adjacent rings.
    distances = {}
    for r in table(block, "struct_conn"):
        if r["conn_type_id"] != "covale" or any(r[f"ptnr{i}_label_asym_id"] != "B" for i in [1, 2]):
            continue
        pair = tuple(
            sorted(index[(int(r[f"ptnr{i}_auth_seq_id"]), r[f"ptnr{i}_label_atom_id"])] for i in [1, 2])
        )
        distances[pair] = float(r["pdbx_dist_value"])
    links = []
    for r in table(block, "pdbx_entity_branch_link"):
        if r["entity_id"] != "2":
            continue
        a, b = (int(r[f"entity_branch_list_num_{i}"]) for i in [1, 2])
        via = r["atom_id_2"]
        if r["atom_id_1"] != "C1" or via not in ["O4", "O6"] or r["value_order"] != "sing":
            raise ValueError("Unexpected glycosidic linkage")
        i, j, k = index[(a, "C1")], index[(b, via)], index[(b, "C" + via[1])]
        expected = distances.pop(tuple(sorted([i, j])))
        if abs(math.dist(atoms[i][2:5], atoms[j][2:5]) - expected) > 0.00051:
            raise ValueError("Coordinate and struct_conn distances disagree")
        bonds.append([i, j])
        links.append([i, j, k])
    if distances:
        raise ValueError("Unaccounted inter-residue bonds")
    return atoms, bonds, links


def reliability(path):
    with gzip.open(path, "rb") as f:
        report = ET.fromstring(f.read())
    rows = [
        r for r in report.iter("ModelledSubgroup") if r.get("chain") == "B" and r.get("resname") == "GLC"
    ]
    if sorted(int(r.get("resnum")) for r in rows) != list(range(1, 7)):
        raise ValueError("Validation residue numbers changed")
    return [
        [float(r.get(k)) for k in ("rscc", "rsr")] for r in sorted(rows, key=lambda x: int(x.get("resnum")))
    ]


def pack(values):
    """Run-length code missing voxels only, not negative or zero measurements."""
    out = bytearray()
    n = 0
    for v in values:
        if not v:
            if n == 255:
                out.extend((0, n))
                n = 0
            n += 1
            continue
        if n:
            out.extend((0, n))
            n = 0
        out.append(v)
    if n:
        out.extend((0, n))
    return base64.b64encode(out).decode("ascii")


def density(path, atoms):
    return local_density(path, [a[2:5] for a in atoms], (216, 100, 72), 2.3, 0.4)


def local_density(path, coordinates, expected_shape, radius, step):
    """Sample orthogonal Å coordinates in the archived map with a local distance mask."""
    import gemmi
    import numpy as np

    m = gemmi.read_ccp4_map(str(path))
    m.setup(float("nan"), gemmi.MapSetup.Full)
    sigma = m.header_float(55)
    if m.grid.shape != expected_shape or abs(float(m.grid.array.std(dtype=np.float64)) - sigma) > 1e-6:
        raise ValueError("Unexpected CCP4 scale or map extent")
    xyz = np.array(coordinates)
    origin = np.floor((xyz.min(axis=0) - radius) / step) * step
    shape = np.ceil((xyz.max(axis=0) + radius - origin) / step).astype(int) + 1
    # x varies fastest. Mark unavailable samples explicitly. Do not close a
    # contour against an artificial zero-filled crop wall in the browser.
    pos = np.indices(tuple(shape[::-1])).reshape(3, -1)[::-1].T * step + origin
    keep = np.zeros(len(pos), dtype=bool)
    for pt in xyz:
        d = pos - pt
        keep |= np.einsum("ij,ij->i", d, d) <= radius**2
    val = m.grid.interpolate_position_array(pos[keep], order=3) / sigma
    if not np.all(np.isfinite(val)):
        raise ValueError("Missing density inside the ligand mask")
    samples = np.zeros(len(pos), dtype="uint8")
    samples[keep] = 1 + np.clip(np.rint(val * 40), 0, 254).astype("uint8")
    return dict(
        origin=origin.round(2).tolist(),
        shape=shape.tolist(),
        spacing=step,
        radius=radius,
        sigma=round(sigma, 8),
        perSigma=40,
        count=int(keep.sum()),
        rle=pack(samples.tobytes()),
    )


def build(folder):
    for name, digest in DIGESTS.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Source has changed. Review {name} before updating the extract.")
    atoms, bonds, links = structure(folder / "4j3w.cif")
    return dict(
        pdb="4J3W",
        chain="B",
        resolution=1.67,
        atoms=atoms,
        bonds=bonds,
        links=links,
        fit=reliability(folder / "4j3w-val.xml.gz"),
        map=density(folder / "4j3w.ccp4", atoms),
    )


def serialize(data):
    return PREFIX + json.dumps(data, separators=(",", ":"), allow_nan=False) + ";\n"


def read(path=TARGET):
    text = path.read_text(encoding="utf-8")
    data = json.loads(text.removeprefix(PREFIX).removesuffix(";\n"))
    if serialize(data) != text:
        raise ValueError("Unexpected wrapper or serialization")
    return data


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    data = build(args.folder)
    if (len(data["atoms"]), len(data["bonds"]), len(data["links"])) != (67, 72, 5):
        raise ValueError("Unexpected composition or topology")
    if args.check:
        if data != read():
            raise SystemExit("4J3W differs from the packaged extract")
    else:
        TARGET.write_text(serialize(data), encoding="utf-8")
    print(f"4J3W chain B · 67 atoms · 72 bonds · {data['map']['count']} local map samples")


if __name__ == "__main__":
    main()
