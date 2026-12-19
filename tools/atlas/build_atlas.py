"""Rebuild the self-contained atlas from local, checksummed BodyParts3D and HRA files."""

from __future__ import annotations

import argparse
import base64
import csv
import json
import struct
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np

from artwork import chapter_images
from geometry import ORIGIN, Mesh, dense_tissue, display_mesh, lung_meshes, motion_mesh, read_parts
from lighting import bake, bake_cortex, bake_heart, bake_skin
from renal import renal_meshes

ASSETS = Path(__file__).resolve().parents[2] / "src/human_worldmodel/studio3d/assets"
HEADER = """// BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
// BodyParts3D, Copyright© The Database Center for Life Science, licensed under CC BY 4.0 (lung study, 3.0).
// Modified and packed by tools/atlas/build_atlas.py. See tools/atlas/README.md for changes and sources.
// Do not edit this generated asset by hand.
(function(root) {
  'use strict';
  const studio=root.HWMStudio=root.HWMStudio||{};
"""
BODY_FILE = "hwm_atlas_data.js"
DETAIL_FILE = "hwm_atlas_details.js"
ARTWORK_FILE = "hwm_atlas_artwork.js"
BODY_FIELDS = "REF_INDEX,REF_DATA,MOTION_PARTS,MOTION_DATA,FMA_INDEX"
DETAIL_FIELDS = "LUNG_INDEX,LUNG_DATA,RENAL_INDEX,RENAL_DATA,SKIN_LIGHTING,CARDIAC_LIGHTING,CORTICAL_LIGHTING"


def module(source: str, fields: str) -> str:
    """Combine independent, immutable payloads before starting the renderer."""
    credit = ""
    if fields != BODY_FIELDS:
        credit = (
            "// HRA, 3D Reference Organ for Kidney, Male, Left and Right v1.3, K. Browne & H. Schlehlein, 2024.\n"
            "// DOI 10.48539/HBM759.JKKF.434 and 10.48539/HBM364.QTSC.334\n"
            "// Derived from NLM Visible Human Male. Adapted under CC BY 4.0 (creativecommons.org/licenses/by/4.0/).\n"
        )
    return (
        credit + HEADER + source + "\n  studio.AtlasData=Object.freeze({...studio.AtlasData," + fields
        + "});\n})(typeof window!=='undefined'?window:globalThis);\n"
    )


def zigzag(out, difference):
    value = (difference << 1) ^ (difference >> 31)
    if value >= 1 << 28:
        raise ValueError("Coordinate outside the four-byte atlas encoding")
    while value > 127:
        out.append((value & 127) | 128)
        value >>= 7
    out.append(value)


def pack(vertices, light, faces, oriented=None, traversal=None):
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
        if oriented is not None:
            oriented.append((a, b, c))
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
    if traversal is not None:
        traversal.extend(order)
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


def pack_edge(out, x, y, z):
    """Encode signed offsets from the floor of the integer midpoint."""
    # Six frequent values per axis fit in the first 216 byte values.
    if -2 <= x <= 3 and -2 <= y <= 3 and -2 <= z <= 3:
        out.append((x + 2) * 36 + (y + 2) * 6 + (z + 2))
        return
    # Keep x in the escape byte when possible. Only the last code needs
    # a separate variable-length x. Preserve the other axes exactly.
    if -19 <= x <= 19:
        out.append(x + 235)
    else:
        out.append(255)
        zigzag(out, x)
    zigzag(out, y)
    zigzag(out, z)


def pack_refinement(mesh, entry):
    """Predict each shared midpoint from its two packed endpoints, exactly."""
    # A source face is replaced by four faces per split. Rebuild connectivity
    # instead of storing a second full index buffer. Traverse parents in the
    # same cyclic corner order that the base triangle decoder will see.
    oriented = []
    points = mesh.points.astype(np.int64)
    n = len(mesh.unrounded)
    vertices, data = pack(points[:n].tolist(), mesh.light[:n].tolist(), mesh.motion_faces.tolist(), oriented)
    entry.extend((n, len(oriented)))
    faces = np.asarray(oriented, dtype=np.int64)
    while len(faces) < len(mesh.faces):
        a, b = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).T
        # split_edges assigned vertex IDs by sorted endpoint pair. Stream
        # their residuals in order of first encounter, one vertex per edge.
        pairs, first, inv = np.unique(
            np.minimum(a, b) * n + np.maximum(a, b), return_index=True, return_inverse=True
        )
        p, q = divmod(pairs, n)
        last = n + len(pairs)
        residuals = points[n:last] - (points[p] + points[q]) // 2
        order = np.argsort(first)
        for row, light in zip(residuals[order].tolist(), mesh.light[n:last][order].tolist(), strict=True):
            pack_edge(data, *row)
            data.append(light)
        x, y, z = faces.T
        u, w, t = inv.ravel().reshape(-1, 3).T + n
        faces = np.vstack([np.stack(tri, axis=1) for tri in ((x, u, t), (u, y, w), (t, w, z), (u, w, t))])
        n = last

    # Check coverage and orientation, allowing only a cyclic rotation of
    # each face and permutation of whole faces.
    def canonical(triangles):
        positions = (np.argmin(triangles, axis=1)[:, None] + np.arange(3)) % 3
        rows = np.take_along_axis(triangles, positions, axis=1)
        return rows[np.lexsort(rows.T)]

    if n != len(points) or not np.array_equal(canonical(faces), canonical(mesh.faces)):
        raise ValueError(f"Unexpected subdivision topology in {mesh.part.id}")
    return vertices, data


def pack_counterpart(mesh, original, traversal):
    """Predict positions from a paired source mesh, without imposing symmetry."""
    # Some *M records have the same connectivity with opposite winding and
    # a different vertex order. Check for a bijection across every corner.
    # When either check fails, store the independent geometry as usual.
    if (mesh.part.region != original.part.region or mesh.points.shape != original.points.shape
            or mesh.faces.shape != original.faces.shape):
        return None
    reverse = original.faces[:, (0, 2, 1)]
    permutation = np.empty(len(mesh.points), dtype=np.int32)
    permutation[reverse] = mesh.faces
    if (not np.array_equal(permutation[reverse], mesh.faces)
            or len(np.unique(permutation)) != len(mesh.points)):
        return None

    # Integer coordinates still contain an offset of 512 mm on the X axis.
    # The predictor is rounded onto the target grid. Every residual, however
    # small, and the entire side-specific lighting field are stored verbatim.
    mapped = permutation[traversal]
    prior = original.points[traversal].astype(np.int64)
    prior[:, 0] = 2 * ORIGIN[0] * original.units - prior[:, 0]
    predicted = (prior * mesh.units + original.units // 2) // original.units
    residual = (mesh.points[mapped] - predicted).ravel()
    stream = bytearray(mesh.light[mapped].tobytes())
    cursor = 0
    for index in np.flatnonzero(residual).tolist():
        zigzag(stream, index - cursor)
        zigzag(stream, int(residual[index]))
        cursor = index + 1
    if cursor < len(residual):
        zigzag(stream, len(residual) - cursor)
    return stream


def spatial_index(mesh):
    # Match Float32 model coordinates and the bounding radius used for
    # camera fitting before the browser ever allocates the geometry.
    xyz = mesh.points.astype(np.int64) - ORIGIN * mesh.units
    decoded = (xyz / (1000 * mesh.units)).astype("f4").astype("f8")
    distances = decoded - (decoded.min(0) + decoded.max(0)) * 0.5
    radius2 = float(np.max(np.sum(distances * distances, axis=1)))
    return [*xyz.min(0).tolist(), *xyz.max(0).tolist(), radius2]


def const(name, value):
    if isinstance(value, (bytes, bytearray)):
        value = base64.b64encode(value).decode("ascii")
    return "const " + name + "=" + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n"


def encode(meshes: list[Mesh], moving: bool, names: tuple[str, str] | None = None):
    manifest = []
    stream = bytearray()
    indexed = not moving
    parents = {
        m.part.id[:-1] for m in meshes if indexed and m.part.id.endswith("M") and dense_tissue(m.part)
    }
    order = {}
    for mesh in meshes:
        part = mesh.part
        variant = motion_mesh(mesh) if moving else mesh
        if variant is None:
            manifest.append([0, 0])
            continue
        n, m = len(variant.points), len(variant.faces)
        entry = [n, m] if moving else [part.id, part.name, part.fma, part.region, n, m, part.ko]
        if indexed:
            entry.extend((variant.units, 0, spatial_index(variant)))
        elif variant.units != 32:
            entry.append(variant.units)
        if not (0 <= variant.faces.min() <= variant.faces.max() < n):
            raise ValueError(f"Bad indices in {part.id}")
        pair = order.get(part.id[:-1]) if part.id.endswith("M") else None
        packed = pack_counterpart(variant, meshes[pair[0]], pair[1]) if pair else None
        if packed is not None:
            entry.extend((None, None, pair[0]))
            vertices, indices = packed, b""
        elif indexed and variant.motion_faces is not None and len(variant.motion_faces) < m:
            vertices, indices = pack_refinement(variant, entry)
        else:
            traversal = [] if part.id in parents else None
            vertices, indices = pack(
                variant.points.tolist(), variant.light.tolist(), variant.faces.tolist(), traversal=traversal
            )
            if traversal is not None:
                order[part.id] = (len(manifest), traversal)
        if indexed:
            entry[8] = len(vertices) + len(indices)
        manifest.append(entry)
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


def build_assets(directory: Path) -> dict[str, str]:
    surfaces = defaultdict(list)
    for part, blob in read_parts(directory):
        surfaces[part.surface].append(display_mesh(part, blob))
    # Keep this order stable through the ambient-light bake. The random samples
    # depend on vertex order. Only then batch by the visible draw group.
    meshes = [mesh for group in surfaces.values() for mesh in group]
    print(f"Baking light for {len(meshes):,} parts", flush=True)
    bake(meshes)
    meshes.sort(key=lambda mesh: mesh.part.region)
    body = encode(meshes, False) + "\n" + encode(meshes, True)
    # Resolve concept offsets in the final, sorted 4.0 manifest.
    body += "\n" + const("FMA_INDEX", concept_index(directory, [m.part.id for m in meshes]))
    body = module(body, BODY_FIELDS)
    lungs = lung_meshes(directory)
    bake(lungs)
    details = encode(lungs, False, ("LUNG_INDEX", "LUNG_DATA"))
    kidneys = renal_meshes(directory)
    bake(kidneys)
    details += "\n" + encode(kidneys, False, ("RENAL_INDEX", "RENAL_DATA"))
    details += "\n  " + const("SKIN_LIGHTING", bake_skin(ASSETS))
    geometry = body + module(details + "const CARDIAC_LIGHTING='',CORTICAL_LIGHTING='';\n", DETAIL_FIELDS)
    print("Baking cardiac wall shading", flush=True)
    details += "\n  " + const("CARDIAC_LIGHTING", bake_heart(ASSETS, geometry))
    print("Baking cortical artery shading", flush=True)
    details += "\n  " + const("CORTICAL_LIGHTING", bake_cortex(ASSETS, geometry))
    details = module(details, DETAIL_FIELDS)
    return {BODY_FILE: body, DETAIL_FILE: details, ARTWORK_FILE: artwork(body + details)}


def artwork(geometry: str) -> str:
    """Render the gallery from packed meshes, without reprocessing the OBJ files."""
    print("Rendering chapter thumbnails", flush=True)
    images = chapter_images(ASSETS, geometry + module("const chapterImages={};\n", "chapterImages"))
    return module("  " + const("chapterImages", images), "chapterImages")


def build(directory: Path) -> str:
    """Return one self-contained script for callers that use the original interface."""
    return "".join(build_assets(directory).values())


def publish(directory: Path, files: dict[str, str]) -> None:
    """Finish all renders and writes before replacing any installed asset."""
    directory.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=directory) as scratch:
        for name, source in files.items():
            if (directory / name).is_dir():
                raise IsADirectoryError(directory / name)
            path = Path(scratch) / name
            path.write_text(source, encoding="utf-8")
            path.chmod(0o644)
        for name in files:
            (Path(scratch) / name).replace(directory / name)
            print(directory / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "directory", nargs="?", type=Path, help="Directory with BodyParts3D archives, 4.0 tables and renal GLBs"
    )
    parser.add_argument("--artwork-only", action="store_true", help="Render previews from the installed geometry")
    output = parser.add_mutually_exclusive_group()
    output.add_argument("--output", type=Path, help="Write a single combined script")
    output.add_argument("--output-dir", type=Path, default=ASSETS, help="Directory for the packaged scripts")
    args = parser.parse_args()
    if args.artwork_only:
        if args.directory or args.output:
            parser.error("--artwork-only reads installed meshes and supports --output-dir")
        geometry = "".join((ASSETS / name).read_text(encoding="utf-8") for name in (BODY_FILE, DETAIL_FILE))
        publish(args.output_dir, {ARTWORK_FILE: artwork(geometry)})
    elif not args.directory:
        parser.error("Provide the source directory or select --artwork-only")
    elif args.output:
        publish(args.output.parent, {args.output.name: build(args.directory)})
    else:
        publish(args.output_dir, build_assets(args.directory))


if __name__ == "__main__":
    main()
