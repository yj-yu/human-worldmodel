"""Pack the two HRA v1.3 kidneys in their own frame, retaining all 46 surface IDs."""

from __future__ import annotations

from functools import cache
import hashlib
import json
from pathlib import Path
import struct

import numpy as np

from geometry import ORIGIN, Mesh, Part, split_edges

# K. Browne and H. Schlehlein, 2024. 3D Reference Organ for Kidney, Male
# v1.3, Left and Right, CC BY 4.0. See README.md for DOIs and adaptations.
SOURCES = {
    "left": "1e9f54281652d0b05c9ae54a06380a41a8d9c62c1036829180750995b1730fac",
    "right": "f23bac3f62fd050b689bdee86bb8a20bff6997e830cb508c847f74c03c6a964b",
}
# The two faces of a junction share one contiguous draw batch. This is
# important on the cut plane, where both sets of triangles bound one solid.
REGIONS = {
    "UBERON:0002015": ("capsule", "kidney capsule", "신장피막", "capsule"),
    "UBERON:0002189": ("cortex", "outer renal cortex", "신장 겉질", "cortex"),
    "UBERON:0001284": ("column", "renal column", "신장기둥", "columns"),
    "UBERON:0008716": ("hilum", "renal hilum", "신장문", "columns"),
    "UBERON:0004200": ("pyramid", "renal pyramid", "신장피라미드", "medulla"),
    "UBERON:0001228": ("papilla", "renal papilla", "신장유두", "medulla"),
}


def surfaces(directory: Path, side: str):
    """Read POSITION and triangle indices from the two pinned GLB files."""
    raw = (directory / "renal" / f"kidney-male-{side}.glb").read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCES[side]:
        raise ValueError(f"Unexpected {side} kidney source bytes")
    length = struct.unpack_from("<I", raw, 12)[0]
    data = json.loads(raw[20 : 20 + length])

    def read(index):
        item = data["accessors"][index]
        view = data["bufferViews"][item["bufferView"]]
        kind = np.dtype({5126: "<f4", 5123: "<u2", 5125: "<u4"}[item["componentType"]])
        width = {"SCALAR": 1, "VEC3": 3}[item["type"]]
        offset = length + 28 + view.get("byteOffset", 0) + item.get("byteOffset", 0)
        stride = view.get("byteStride", width * kind.itemsize)
        return np.ndarray((item["count"], width), kind, raw, offset, (stride, kind.itemsize))

    for node in data["nodes"]:
        if "mesh" not in node:
            continue
        if set(node) & {"matrix", "translation", "rotation", "scale"}:
            raise ValueError("Expected HRA coordinates in metres without node transforms")
        primitive, = data["meshes"][node["mesh"]]["primitives"]
        xyz = read(primitive["attributes"]["POSITION"]).astype(np.float64) * 1000
        faces = read(primitive["indices"]).astype(np.int64).reshape(-1, 3)
        ontology = node["extras"]["ontologyid"]
        label, name, ko, batch = REGIONS[ontology]
        # Use the file's laterality. The right pyramids omit "_R" in their node names.
        suffix = node["name"][-1] if batch == "medulla" else ""
        key = f"renal-{side[0]}-{label}" + ("-" + suffix if suffix else "")
        tag = " " + suffix.upper() if suffix else ""
        local = ("왼쪽 " if side == "left" else "오른쪽 ") + ko + tag
        group = "renal-" + batch
        part = Part(key, ontology, side.title() + " " + name + tag, group, group, local)
        yield label + suffix, (part, xyz, faces)


def rims(faces):
    edges = faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    _, index, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True, return_inverse=True)
    direction = np.bincount(index.ravel(), np.sign(edges[:, 0] - edges[:, 1]))
    if (counts > 2).any() or (direction[counts == 2] != 0).any():
        raise ValueError("Inconsistent renal surface winding")
    return edges[counts[index.ravel()] == 1]


def fill_loop(xyz, faces, loop):
    """Minimum-area triangulation on an existing sub-millimetre boundary."""
    # A fan about the mean would cross two concave capsule boundaries.
    # Exclude chords that are already edges of the source surface.
    occupied = {tuple(sorted(e)) for e in faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2).tolist()}

    @cache
    def disk(i, j):
        if j == i + 1:
            return 0, []
        a, b = loop[i], loop[j]
        if (i or j != len(loop) - 1) and tuple(sorted((a, b))) in occupied:
            return float("inf"), []
        best = float("inf"), []
        for k in range(i + 1, j):
            c = loop[k]
            cost1, left = disk(i, k)
            cost2, right = disk(k, j)
            area = np.linalg.norm(np.cross(xyz[b] - xyz[a], xyz[c] - xyz[a]))
            if area > 1e-12 and cost1 + cost2 + area < best[0]:
                best = cost1 + cost2 + area, [*left, *right, [a, b, c]]
        return best

    return disk(0, len(loop) - 1)[1]


def close_shell(part, xyz, faces):
    # Drop opposite copies of the same triangle, including an isolated
    # double-sided triangle in the right cortex.
    _, index, counts = np.unique(np.sort(faces, axis=1), axis=0, return_counts=True, return_inverse=True)
    faces = faces[counts[index.ravel()] == 1]
    if part.id == "renal-r-cortex":
        # Two same-direction half-edges at 1495 -> 1496. Retriangulate
        # the local patch using only the existing five vertices.
        replace = np.all(np.isin(faces, [1489, 1493, 1495, 1496]), axis=1)
        if replace.sum() != 2:
            raise ValueError("Unexpected right cortical rim")
        faces = np.vstack((faces[~replace], [1489, 1496, 1493], [1495, 1456, 1496]))
    edges = dict(rims(faces).tolist())
    while edges:
        start, current = edges.popitem()
        loop = [start]
        while current != start:
            loop.append(current)
            current = edges.pop(current)
        if len(loop) > 28 or np.ptp(xyz[loop], axis=0).max() > 0.66:
            raise ValueError(f"Unexpected boundary in {part.id}")
        patch = fill_loop(xyz, faces, loop)
        if len(patch) != len(loop) - 2:
            raise ValueError(f"Could not close {part.id}")
        faces = np.vstack((faces, patch))
    keep, compact = np.unique(faces, return_inverse=True)
    return part, xyz[keep], compact.reshape(faces.shape)


def refine(surfaces):
    """Interpolate after joining matching rims, then restore the original IDs."""
    # All inputs use identical binary coordinates at their common boundary.
    # Only weld for the normal calculation. Keep the material split pickable.
    points = np.vstack([xyz for _, xyz, _ in surfaces])
    xyz, mapping = np.unique(points, axis=0, return_inverse=True)
    face_sets = []
    first = 0
    for _, vertices, faces in surfaces:
        face_sets.append(mapping.ravel()[first + faces])
        first += len(vertices)
    faces = np.vstack(face_sets)
    if len(rims(faces)) or not np.all(np.isfinite(xyz)):
        raise ValueError("Unexpected open HRA volume")
    x, y, z = xyz[faces].transpose(1, 0, 2)
    normals = np.cross(y - x, z - x)
    if np.sum(x * normals) <= 0:
        raise ValueError("Inverted renal surface")
    refined, children = split_edges(xyz, faces, max_offset=0.105)
    # A shared grid on both sides of every seam. Verify all subtriangles
    # with the same floating point conversion that the browser uses.
    for units in (128, 256, 512, 1024, 2048, 4096, 8192, 16384):
        grid = np.rint((refined + ORIGIN) * units).astype(np.int64)
        shown = ((grid - units * ORIGIN) / (1000 * units)).astype("f4").astype("f8")
        a, b, c = shown[children].transpose(1, 0, 2)
        actual = np.cross(b - a, c - a).reshape(4, -1, 3)
        if np.all((actual * normals).sum(axis=-1) > 0):
            break
    else:
        raise ValueError(f"Reversed renal triangle in {surfaces[0][0].id}")
    # split_edges appends new vertices in sorted undirected-edge order.
    # Map that order back to each input to use the same refinement codec.
    first = 0
    parents = children[: len(faces)].copy()
    other = children[len(faces) : 2 * len(faces)]
    mids = np.stack((parents[:, 1], other[:, 2], parents[:, 2]), axis=1)
    for part, vertices, local in surfaces:
        indices = mapping.ravel()[first : first + len(vertices)]
        first += len(vertices)
        edges = local[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
        _, order = np.unique(np.sort(edges, axis=1), axis=0, return_index=True)
        extra = mids[: len(local)].ravel()[order]
        mids = mids[len(local) :]
        _, triangles = split_edges(vertices, local)
        coords = grid[np.concatenate([indices, extra])].astype(np.int32)
        yield Mesh(
            part, coords, triangles.astype(np.int32),
            unrounded=vertices + ORIGIN, motion_faces=local, units=units,
        )


def renal_meshes(directory: Path) -> list[Mesh]:
    meshes = []
    for side in SOURCES:
        records = dict(surfaces(directory, side))
        for shell in ("capsule", "cortex"):
            meshes.extend(refine([close_shell(*records.pop(shell))]))
        meshes.extend(refine([records.pop("column"), records.pop("hilum")]))
        for suffix in ("abcdefghi" if side == "left" else "abcdefghij"):
            meshes.extend(refine([records.pop("pyramid" + suffix), records.pop("papilla" + suffix)]))
        if records:
            raise ValueError("Unexpected kidney structure")
    return sorted(meshes, key=lambda mesh: mesh.part.region)
