"""Extract four static GLUT3 coordinate sets and a local glucose density map.

Sources and coordinate conventions are in GLUT3.md. No interpolation between
experiments. Only common protein C-alpha positions determine the alignment.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import struct
from pathlib import Path
from xml.etree import ElementTree as ET
from math import dist

if __package__:
    from .build_glucan import local_density, table
else:
    from build_glucan import local_density, table

DIGESTS = {
    "4zw9-val.xml.gz": "2c28e911c0cc8deb6dd25c2fd27ab388be8d51cf0e6d69b9c55a1895c84b53f0",
    "4zw9.ccp4": "45e59869bd11ca94ce1e2bd2dc65f56716b7a643606dd06c42c831fd8d99be8a",
    "4zw9.cif": "6cab65b142c52f3ee1263a7550b33f8f265c230901b4885c9dc492511037b398",
    "4zwb-val.xml.gz": "66a90fa06261cc4a468fbb4cbb2b071be5530b3dd20a09d93eab070c7e8480aa",
    "4zwb.cif": "2062cc2b04823c0edd5532cc3d4123d4b8bd4e666d048e518548d1b672b45de9",
    "4zwc-val.xml.gz": "eb7267112c286f24cbe62a4420e96faca67262fe2ef8ab9acc4ae74fb8c603d0",
    "4zwc.cif": "54e117aeb89ba8ceb0e74d15e2f0d119c0fc0b86ea86ffb4955070aa4553514f",
    "p11169.json": "78900ea17d5b57fb6a3185460af8c7085c776695d4f6c07fee60e32b69ed8603",
}
HERE = Path(__file__).resolve().parent
DEST = HERE.parents[1] / "src/human_worldmodel/studio3d/assets/hwm_glut3_data.js"
PREFIX = "// Human GLUT3 N43T. PDB 4ZW9, 4ZWB, 4ZWC, PDBe & UniProt P11169. See tools/atlas/GLUT3.md.\n"
PREFIX += "globalThis.HWMStudio.Glut3Data = "
COMMON = tuple(range(3, 471))
CASES = (("4zw9", "A", "A"), ("4zwb", "A", "B"), ("4zwc", "A", "C"), ("4zwc", "B", "D"))


def topology(folder):
    ref = json.loads((folder / "p11169.json").read_bytes())
    if ref["primaryAccession"] != "P11169" or ref["entryAudit"]["sequenceVersion"] != 1:
        raise ValueError("Unexpected human transporter reference")
    top = [z for z in ref["features"] if z["type"] in ("Topological domain", "Transmembrane")]
    domains = [z["description"] for z in top[::2]]
    if domains != ["Cytoplasmic", "Extracellular"] * 6 + ["Cytoplasmic"]:
        raise ValueError("Review orientation against the curated topology")
    spans = [[z["location"][key]["value"] for key in ("start", "end")] for z in top[1::2]]
    return ref["sequence"]["value"], spans


def fit(x, y):
    """Proper least-squares rotation and translation for row vectors."""
    import numpy as np

    a = x.mean(axis=0)
    b = y.mean(axis=0)
    u, _, vt = np.linalg.svd((x - a).T @ (y - b))
    if np.linalg.det(u @ vt) < 0:
        u[:, -1] *= -1
    rot = u @ vt
    return rot, b - a @ rot


def frame(target, spans, first=3):
    """Estimate an extracellular-up frame from the twelve membrane intervals."""
    import numpy as np

    def unit(v):
        return v / np.linalg.norm(v)

    segments = [target[a - first : b + 1 - first][:: 1 if i % 2 == 0 else -1] for i, (a, b) in enumerate(spans)]
    midpoints = np.array([a.mean(axis=0) for a in segments])
    up = unit(np.sum([unit(s[-4:].mean(axis=0) - s[:4].mean(axis=0)) for s in segments], axis=0))
    across = midpoints[6:].mean(axis=0) - midpoints[:6].mean(axis=0)
    front = unit(np.cross(across, up))
    right = np.cross(up, front)
    return midpoints.mean(axis=0), np.array([right, up, front]).T


def position(atom):
    return [round(x, 3) for x in atom.pos]


def atom_row(a):
    return [a.name, *position(a), round(a.b_iso, 2), round(a.occ, 2), a.altloc.strip("\0")]


def selected(r):
    """Pick one experimentally modelled placement per residue, never mirror an atom."""
    options = sorted({a.altloc for a in r if a.altloc != "\0"})
    if not options:
        return list(r)
    occ = {key: {round(a.occ, 2) for a in r if a.altloc == key} for key in options}
    byname = [{a.name for a in r if a.altloc == key} for key in options]
    if len(options) != 2 or byname[0] != byname[1] or any(len(v) != 1 for v in occ.values()):
        raise ValueError("Review alternate side-chain placements")
    keep = max(options, key=lambda k: max(occ[k]))
    return [a for a in r if a.altloc in ("\0", keep)]


def bond_table(block):
    pairs = {}
    for row in table(block, "chem_comp_bond"):
        pairs.setdefault(row["comp_id"], []).append((row["atom_id_1"], row["atom_id_2"]))
    return pairs


def topology_id(rr, atoms, pairs, templates):
    names = [a.name for a in atoms]
    if len(names) != len(set(names)) or any(a.element.name not in ("C", "N", "O", "S") for a in atoms):
        raise ValueError("Review heavy atom choices")
    bonds = []
    for x, y in pairs[rr.name]:
        if x in names and y in names:
            a, b = names.index(x), names.index(y)
            if not 1.0 < atoms[a].pos.dist(atoms[b].pos) < 2.1:
                raise ValueError("Check connectivity")
            bonds.append([a, b])
    if {n for edge in bonds for n in edge} != set(range(len(atoms))):
        raise ValueError(f"Incomplete bond table for {rr.name}")
    item = [rr.name, names, bonds]
    if item not in templates:
        templates.append(item)
    return templates.index(item)


def protein(chain, sequence, pairs, templates):
    import gemmi

    raw = bytearray()
    codes = []
    alpha = {}
    alt = []
    prev = origin = None
    last = None
    for r in chain:
        if r.het_flag != "A":
            continue
        index = r.seqid.num
        if r.seqid.icode.strip() or index in alpha:
            raise ValueError("Review author numbering")
        canonical = sequence[index - 1]
        actual = gemmi.find_tabulated_residue(r.name).one_letter_code
        if (index == 43 and (canonical, actual) != ("N", "T")) or (index != 43 and canonical != actual):
            raise ValueError("Expected the N43T construct")
        atoms = selected(r)
        codes.append(topology_id(r, atoms, pairs, templates))
        xyz = {a.name: [round(v * 1000) for v in a.pos] for a in atoms}
        if last and not 1.17 < dist(last, xyz["N"]) / 1000 < 1.48:
            raise ValueError("Discontinuity in peptide coordinates")
        last = xyz["C"]
        alpha[index] = [v / 1000 for v in xyz["CA"]]
        if prev is None:
            prev = origin = xyz["CA"]
        for a in atoms:
            if a.altloc != "\0" or a.occ != 1:
                alt.append([index, a.name, a.altloc.strip("\0"), round(a.occ, 2)])
            delta = [x - y for x, y in zip(xyz[a.name], prev, strict=True)]
            raw.extend(struct.pack("<hhhH", *delta, round(a.b_iso * 100)))
            prev = xyz[a.name]
    if list(alpha) not in (list(COMMON), list(range(1, 471))):
        raise ValueError("Cannot align through missing residues")
    return dict(
        origin=origin, first=min(alpha), residues=codes, alt=alt, atoms=base64.b64encode(raw).decode()
    ), alpha


def read_case(folder, ident, c, sugar, sequence, templates):
    import gemmi

    block = gemmi.cif.read(str(folder / (ident + ".cif"))).sole_block()
    if (
        block.name.lower() != ident
        or block.find_value("_citation.pdbx_database_id_DOI") != "10.1038/nature14655"
    ):
        raise ValueError("Review publication or entry id")
    structure = gemmi.make_structure_from_block(block)
    if len(structure) != 1:
        raise ValueError("Check model count")
    # In 4ZWB and 4ZWC the deposited water blocks follow ligand chains.
    # A lookup by author id before this merge would miss those waters.
    structure.merge_chain_parts()
    model = structure[0]
    chain = model[c]
    pairs = bond_table(block)
    pack, alpha = protein(chain, sequence, pairs, templates)
    helices = [
        [int(row["beg_auth_seq_id"]), int(row["end_auth_seq_id"])]
        for row in table(block, "struct_conf")
        if row["beg_auth_asym_id"] == c and row["conf_type_id"] == "HELX_P"
    ]
    with gzip.open(folder / (ident + "-val.xml.gz"), "rb") as f:
        report = ET.fromstring(f.read())
    ligands = []
    for r in model[sugar]:
        if r.name not in ("GLC", "BGC"):
            continue
        key = r.seqid.num
        (metric,) = [
            a
            for a in report.iter("ModelledSubgroup")
            if a.get("chain") == sugar and a.get("resname") == r.name and int(a.get("resnum")) == key
        ]
        if int(metric.get("NatomsEDS")) != len(r):
            raise ValueError("Check ligand coverage")
        ligands.append(
            dict(
                number=key,
                atoms=[atom_row(x) for x in r],
                topology=topology_id(r, list(r), pairs, templates),
                rscc=float(metric.get("rscc")),
                rsr=float(metric.get("rsr")),
            )
        )
    if [v["number"] for v in ligands] != ([504, 505] if ident == "4zw9" else [1, 2]):
        raise ValueError("Mismatched ligand assignment")
    links = []
    for link in table(block, "struct_conn"):
        if link["ptnr1_auth_asym_id"] != sugar:
            continue
        row = []
        for k in ("ptnr1", "ptnr2"):
            if link[k + "_auth_asym_id"] != sugar:
                raise ValueError("Unexpected interchain link")
            row += [int(link[k + "_auth_seq_id"]), link[k + "_label_atom_id"]]
        if row != [1, "O4", 2, "C1"]:
            raise ValueError("Review inter-residue linkage")
        links.append([*row, float(link["pdbx_dist_value"])])
    if len(links) != int(ident != "4zw9"):
        raise ValueError("Missing maltose linkage")
    centers = [a[1:4] for v in ligands for a in v["atoms"]]
    if not 3 < min(dist(a, b) for a in centers for b in alpha.values()) < 6:
        raise ValueError("Check pairing between the protein and its ligand")
    water = []
    for r in chain:
        if r.is_water() and any(dist(position(r[0]), p) <= 6.5 for p in centers):
            water.append([r.seqid.num, *atom_row(r[0])[1:]])
    return dict(
        pdb=ident.upper(),
        protein=c,
        sugar=sugar,
        resolution=structure.resolution,
        helices=helices,
        ligand=ligands,
        link=links,
        waters=water,
        **pack,
    ), alpha


def build(folder):
    import numpy as np

    for file, digest in DIGESTS.items():
        if hashlib.sha256((folder / file).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Review the source version of {file}")
    sequence, spans = topology(folder)
    templates = []
    sets = [read_case(folder, *entry, sequence, templates) for entry in CASES]
    cases = [x[0] for x in sets]
    xyz = [np.array([q[n] for n in COMMON]) for _, q in sets]
    target = xyz[1]
    zero, basis = frame(target, spans)
    for d, x in zip(cases, xyz, strict=True):
        rot, shift = fit(x, target)
        d["axes"] = (rot @ basis).T.round(12).tolist()
        d["shift"] = ((shift - zero) @ basis).round(12).tolist()
    ligands = [a[1:4] for m in cases[0]["ligand"] for a in m["atoms"]]
    grid = local_density(folder / "4zw9.ccp4", ligands, (72, 160, 72), 2.65, 0.32)
    return dict(templates=templates, spans=spans, cases=cases, map=grid)


def serialize(data):
    return PREFIX + json.dumps(data, separators=(",", ":"), allow_nan=False) + ";\n"


def read(path=DEST):
    text = path.read_text(encoding="utf-8")
    data = json.loads(text.removeprefix(PREFIX).removesuffix(";\n"))
    if serialize(data) != text:
        raise ValueError("Unexpected GLUT3 asset wrapper")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = parser.parse_args()
    data = build(args.sources)
    text = serialize(data)
    if args.write:
        DEST.write_text(text, encoding="utf-8")
    elif DEST.read_text(encoding="utf-8") != text:
        raise SystemExit("Check structure inputs or regenerate the asset.")
    print(
        "P11169 ·",
        len(data["cases"]),
        "poses ·",
        data["map"]["count"],
        "density points ·",
        len(text),
        "bytes",
    )


if __name__ == "__main__":
    main()
