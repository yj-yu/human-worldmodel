"""Two experimental C-alpha traces of human GLUT4. No imputation or dynamics."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from .build_glucan import table
    from .build_glut3 import fit, frame
else:
    from build_glucan import table
    from build_glut3 import fit, frame

SHA = {
    "7wsm.cif": "4bb0b504858654ab27bca4e53b0ba27c1c13e270f3cd8024c25638c70dc61fb9",
    "7wsn.cif": "d2f52d2f437f4c4e8e32897b7e615e0eaae0b0b689d5a3996638c087c619fa8f",
    "P14672.json": "38e6e74a03643d158e1f70dfa888c75a6dffb52c43636ba9f167fbcf6eae0444",
}
FIRST = 21
DEST = (
    Path(__file__).resolve().parents[2]
    / "src/human_worldmodel/studio3d/assets/hwm_glut4_data.js"
)
PREFIX = "// Yuan et al., 7WSM & 7WSN. Human GLUT4. UniProt P14672. See tools/atlas/GLUT4.md.\n"
PREFIX += "globalThis.HWMStudio.Glut4Data = "


def topology(meta):
    rows = [
        v
        for v in meta["features"]
        if v["type"] in ("Topological domain", "Transmembrane")
    ]
    if (
        meta["primaryAccession"] != "P14672"
        or meta["entryAudit"]["entryVersion"] != 253
    ):
        raise ValueError("Review human GLUT4 annotations")
    if [v["description"] for v in rows[::2]] != ["Cytoplasmic", "Extracellular"] * 6 + [
        "Cytoplasmic"
    ] or len(rows) != 25:
        raise ValueError("Check membrane orientation")
    return [[r["location"][k]["value"] for k in ("start", "end")] for r in rows[1::2]]


def extract(folder, code, end, resolution):
    import gemmi

    block = gemmi.cif.read_file(str(folder / (code.lower() + ".cif"))).sole_block()
    if (
        block.name != code
        or float(block.find_value("_em_3d_reconstruction.resolution")) != resolution
        or table(block, "struct_ref")[0]["pdbx_db_accession"] != "P14672"
        or table(block, "exptl")[0]["method"] != "ELECTRON MICROSCOPY"
    ):
        raise ValueError("Check deposited model")
    rows = [
        v
        for v in table(block, "atom_site")
        if v["group_PDB"] == "ATOM" and v["label_atom_id"] == "CA"
    ]
    if any(
        v["label_asym_id"] != "A" or v["pdbx_PDB_model_num"] != "1" for v in rows
    ) or [int(r["auth_seq_id"]) for r in rows] != list(range(FIRST, end + 1)):
        raise ValueError("Require a single continuous observed trace")
    coords = np.array([[float(r["Cartn_" + ax]) for ax in "xyz"] for r in rows])
    d = np.linalg.norm(np.diff(coords, axis=0), axis=1)
    if not np.all((d > 2.7) & (d < 4.2)):
        raise ValueError("Unexpected discontinuity")
    return coords


def orient(a, b, spans):
    n = min(len(a), len(b))
    r, t = fit(b[:n], a[:n])
    aligned = b @ r + t
    origin, axes = frame(a, spans, FIRST)
    rms = float(np.sqrt(np.mean(np.sum((aligned[:n] - a[:n]) ** 2, axis=1))))
    if min(np.linalg.det(r), np.linalg.det(axes)) < 1 - 1e-8:
        raise ValueError("Unexpected reflection")
    return (a - origin) @ axes, (aligned - origin) @ axes, rms


def build(folder):
    for filename, sha in SHA.items():
        if hashlib.sha256((folder / filename).read_bytes()).hexdigest() != sha:
            raise ValueError("Review source revision " + filename)
    spans = topology(json.loads((folder / "P14672.json").read_bytes()))
    a = extract(folder, "7WSM", 484, 3.25)
    b = extract(folder, "7WSN", 483, 3.31)
    first, second, rms = orient(a, b, spans)
    return {
        "start": FIRST,
        "spans": spans,
        "common": len(second),
        "rms": round(rms, 4),
        "scale": 100,
        "models": [
            {
                "name": name,
                "resolution": resolution,
                "xyz": np.rint(coords * 100).astype(int).ravel().tolist(),
            }
            for name, resolution, coords in [
                ("7WSM", 3.25, first),
                ("7WSN", 3.31, second),
            ]
        ],
    }


def read():
    source = DEST.read_text(encoding="utf-8")
    if not source.startswith(PREFIX) or not source.endswith(";\n"):
        raise ValueError("Expected static GLUT4 data")
    return json.loads(source[len(PREFIX) : -2])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--check", action="store_true")
    args = cli.parse_args()
    data = build(args.folder)
    text = PREFIX + json.dumps(data, separators=(",", ":"), allow_nan=False) + ";\n"
    if args.check:
        if DEST.read_text(encoding="utf-8") != text:
            raise SystemExit("Outdated GLUT4 geometry")
    else:
        DEST.write_text(text, encoding="utf-8")
    print(
        "7WSM / 7WSN",
        data["common"],
        "common C-alpha positions, RMSD",
        data["rms"],
        "Å",
    )


if __name__ == "__main__":
    main()
