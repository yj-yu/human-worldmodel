"""Rebuild the self-contained atlas from local, checksummed BodyParts3D 4.0 and 3.0 files."""

from __future__ import annotations

import argparse
import base64
import csv
import json
import struct
import tempfile
from collections import defaultdict
from pathlib import Path

from artwork import chapter_images
from geometry import Mesh, display_mesh, lung_meshes, motion_mesh, read_parts
from lighting import bake, bake_skin

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
HEADER = """// BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
// BodyParts3D, Copyright© The Database Center for Life Science, licensed under CC BY 4.0 (lung study, 3.0).
// Modified and packed by tools/atlas/build_atlas.py. See tools/atlas/README.md for changes and sources.
// Do not edit this generated asset by hand.
(function(root) {
  'use strict';
  const studio=root.HWMStudio=root.HWMStudio||{};
"""
FOOTER = """  studio.AtlasData=Object.freeze({REF_INDEX,REF_DATA,MOTION_PARTS,MOTION_DATA,LUNG_INDEX,LUNG_DATA,FMA_INDEX,SKIN_LIGHTING,chapterImages});
})(typeof window!=='undefined'?window:globalThis);
"""


def zigzag(out, difference):
    value = (difference << 1) ^ (difference >> 31)
    if value >= 1 << 28:
        raise ValueError("Coordinate outside the four-byte atlas encoding")
    while value > 127:
        out.append((value & 127) | 128)
        value >>= 7
    out.append(value)


def pack(vertices, light, faces):
    # Reference triangle edges by recency. Each triangle contributes three
    # reversed edges, so a new triangle can reuse its neighbor's shared side.
    edges = {}
    order = {}
    data = bytearray()
    escape = bytearray()

    def vertex(index):
        if index not in order:
            order[index] = len(order)
            return 0
        back = len(order) - order[index]
        if back < 14:
            return back
        if back < 256:
            escape.append(back)
            return 14
        # The outer skin has over 65,535 vertices. Only the distance
        # from the newest vertex is packed into 16 bits.
        if back > 65535:
            raise ValueError(f"Vertex reuse distance {back} exceeds the 16-bit limit")
        escape.extend(struct.pack("<H", back))
        return 15

    for i, (a, b, c) in enumerate(faces):
        top = i * 3
        offset = top - edges.get((a, b), -100)
        if offset > 15:
            offset = top - edges.get((b, c), -100)
            if offset <= 15:
                a, b, c = b, c, a
            else:
                offset = top - edges.get((c, a), -100)
                if offset <= 15:
                    a, b, c = c, a, b
        escape.clear()
        if offset <= 15:
            data.append(((offset - 1) << 4) | vertex(c))
        else:
            data.append(240 | vertex(a))
            data.append(vertex(b) | (vertex(c) << 4))
        data.extend(escape)
        edges[b, a] = top
        edges[c, b] = top + 1
        edges[a, c] = top + 2
    assert len(order) == len(vertices)
    out = bytearray()
    u = v = w = 0
    for index in order:
        x, y, z = vertices[index]
        zigzag(out, x - u)
        zigzag(out, y - v)
        zigzag(out, z - w)
        u, v, w = x, y, z
        out.append(light[index])
    return out, data


def const(name, value):
    if isinstance(value, (bytes, bytearray)):
        value = base64.b64encode(value).decode("ascii")
    return "const " + name + "=" + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n"


def encode(meshes: list[Mesh], moving: bool, names: tuple[str, str] | None = None):
    manifest = []
    stream = bytearray()
    for mesh in meshes:
        part = mesh.part
        variant = motion_mesh(mesh) if moving else mesh
        if variant is None:
            manifest.append([0, 0])
            continue
        n, m = len(variant.points), len(variant.faces)
        entry = [n, m] if moving else [part.id, part.name, part.fma, part.region, n, m, part.ko]
        if variant.units != 32:
            entry.append(variant.units)
        manifest.append(entry)
        if not (0 <= variant.faces.min() <= variant.faces.max() < n):
            raise ValueError(f"Bad indices in {part.id}")
        vertices, indices = pack(variant.points.tolist(), variant.light.tolist(), variant.faces.tolist())
        stream.extend(vertices)
        stream.extend(indices)
    count = sum(row[1 if moving else 5] for row in manifest)
    if names is None:
        names = ("MOTION_PARTS", "MOTION_DATA") if moving else ("REF_INDEX", "REF_DATA")
    print(f"{names[1]}  {count:,} triangles / {len(stream):,} bytes", flush=True)
    return const(names[0], manifest) + const(names[1], stream)


def concept_index(directory: Path, keys: list[str]) -> list:
    """Map the union of both checksummed tables to 4.0 manifest offsets."""
    positions = {key: i for i, key in enumerate(keys)}
    names: dict[str, str] = {}
    members: dict[str, set[int]] = defaultdict(set)
    for source in ("isa_element_parts.txt", "partof_element_parts.txt"):
        with (directory / source).open(encoding="utf-8", newline="") as table:
            next(table)
            for code, name, key in csv.reader(table, delimiter="\t"):
                if key not in positions or names.setdefault(code, name) != name:
                    raise ValueError(f"Inconsistent 4.0 concept {code} / {key}")
                members[code].add(positions[key])
    if len(names) != 3432 or sum(map(len, members.values())) != 46234:
        raise ValueError("Incomplete BodyParts3D 4.0 concept index")
    return [[code, names[code], sorted(members[code])] for code in sorted(names)]


def build(directory: Path) -> str:
    surfaces = defaultdict(list)
    for part, blob in read_parts(directory):
        surfaces[part.surface].append(display_mesh(part, blob))
    # Keep this order stable through the ambient-light bake. The random samples
    # depend on vertex order. Only then batch by the visible draw group.
    meshes = [mesh for group in surfaces.values() for mesh in group]
    print(f"Baking light for {len(meshes):,} parts", flush=True)
    bake(meshes)
    meshes.sort(key=lambda mesh: mesh.part.region)
    script = HEADER + encode(meshes, False) + "\n" + encode(meshes, True)
    lungs = lung_meshes(directory)
    bake(lungs)
    script += "\n" + encode(lungs, False, ("LUNG_INDEX", "LUNG_DATA"))
    # Mesh sorting can change as display regions evolve. Resolve offsets
    # after sorting and use only the 4.0 manifest for the concept table.
    script += "\n" + const("FMA_INDEX", concept_index(directory, [m.part.id for m in meshes]))
    script += "\n  " + const("SKIN_LIGHTING", bake_skin(ASSETS))
    print("Rendering chapter thumbnails", flush=True)
    images = chapter_images(ASSETS, script + "const chapterImages={};\n" + FOOTER)
    return script + "\n  " + const("chapterImages", images) + "\n" + FOOTER


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory", type=Path, help="Directory with the 3.0 and 4.0 OBJ archives plus the 4.0 ISA and part-of tables"
    )
    parser.add_argument("--output", type=Path, default=ASSETS / "hwm_atlas_data.js")
    args = parser.parse_args()
    result = build(args.directory)
    # Publish atomically. A failed build must leave the existing asset intact.
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=args.output.parent, delete=False) as f:
        f.write(result)
        temp = Path(f.name)
    temp.chmod(0o644)
    temp.replace(args.output)
    print(args.output)


if __name__ == "__main__":
    main()
