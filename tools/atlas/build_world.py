"""Whole-body motion surfaces for the state viewer.

Construct a separate LOD of the BodyParts3D 4.0 tissues. Register a simplified
breathing envelope based on 3.0 lobes to free space inside the 4.0 chest. This
visualization is not a measured deformation or a substitute for either study.
"""

from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

import fast_simplification as qem
import numpy as np
from build_atlas import ASSETS, HEADER, const, pack
from embreex import mesh_construction, rtcore_scene
from geometry import (
    KNOWN_SPECKS,
    ORIGIN,
    STRAY_LEFT_FACES,
    Mesh,
    Part,
    boundary_edges,
    lung_meshes,
    muscle_surface,
    parse_obj,
    raphe_faces,
    read_parts,
    split_edges,
    trim_left_fragments,
    trim_source_fragments,
    ventricular_seam,
)
from lighting import bake
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter
from scipy.spatial import cKDTree


def reference(part, blob):
    v, f = parse_obj(blob)
    if part.id == "FJ2749":
        f = raphe_faces(v, f)
    if part.id == "FJ2428":
        f = ventricular_seam(v, f)
    if part.id in STRAY_LEFT_FACES:
        v, f = trim_left_fragments(part.id, v, f)
    if part.id in KNOWN_SPECKS:
        v, f = trim_source_fragments(part.id, v, f)
    return v, f


def quantize(part, v, f, *, minimum_units=16):
    """Respect face orientation after the browser's conversion to float32.

    Some source OBJs contain repeated indices and collinear stitches. Exclude
    faces with no area and unreferenced vertices in this overview only. If
    finer grids cannot retain a microscopic stitch, omit that sliver too.
    """
    a, b, c = v[f].transpose(1, 0, 2)
    ref = np.cross(b - a, c - a)
    valid = np.sum(ref * ref, axis=1) > 1.0e-14
    for units in (16, 32, 64, 128, 256, 512, 2048, 10000):
        if units < minimum_units:
            continue
        points = np.round((v + ORIGIN) * units).astype(np.uint32)
        shown = ((points - ORIGIN * units) / (1000 * units)).astype("f4").astype("f8")
        a, b, c = shown[f].transpose(1, 0, 2)
        normal = np.cross(b - a, c - a)
        stable = (np.sum(ref * normal, axis=1) > 0) & (
            np.sum(normal * normal, axis=1) > 1e-26
        )
        if np.all(stable[valid]):
            break
    lost = np.sum(np.linalg.norm(ref[valid & ~stable], axis=1))
    if lost > 0.001 or not np.any(valid & stable):
        return None
    faces = f[valid & stable]
    used, indices = np.unique(faces, return_inverse=True)
    return Mesh(
        part, points[used], indices.reshape(faces.shape).astype("i4"), units=units
    )


def skin_lod(part: Part, v: np.ndarray, f: np.ndarray, target: int) -> Mesh:
    """Keep the head, hands and distal feet at source density without cut seams.

    Expand whole collapse clusters where a thin or expressive surface is
    visible. A triangle that straddles both resolutions uses the exact same
    endpoint indices as its neighbours. Retain more vertices at any flip.
    """
    points, faces, merges = qem.simplify(v, f, target_count=target, agg=5, return_collapses=True)
    roots = np.arange(len(v))
    for parent, child in reversed(merges):
        roots[child] = roots[parent]
    _, compact = np.unique(roots, return_inverse=True)

    def valid(tri):
        a, b, c = tri.T
        return (a != b) & (b != c) & (a != c)

    simplified = compact[f]
    if not np.array_equal(simplified[valid(simplified)], faces):
        raise ValueError("Unexpected collapse order for skin")
    # Source units are millimetres. Retain entire groups at the thresholds.
    keep = (v[:, 1] >= 1490) | ((np.abs(v[:, 0]) > 230) & (v[:, 1] < 920)) | (v[:, 1] < 90)
    protected = np.zeros(len(v), bool)
    protected[roots[keep]] = True
    for _ in range(16):
        full = protected[roots]
        indices = np.where(full, np.arange(len(v)), roots)[f]
        visible = valid(indices)
        shown = v.copy()
        shown[~full] = points[compact[~full]]
        mixed = visible & full[f].any(axis=1) & ~full[f].all(axis=1)
        a, b, c = v[f[mixed]].transpose(1, 0, 2)
        p, q, r = shown[f[mixed]].transpose(1, 0, 2)
        dot = (np.cross(b - a, c - a) * np.cross(q - p, r - p)).sum(axis=1)
        if (dot <= 0).any():
            protected[roots[f[mixed][dot <= 0]]] = True
            continue
        mesh = quantize(part, shown, indices[visible])
        if mesh is None or boundary_edges(mesh.faces):
            raise ValueError("Skin detail transition has an open edge")
        return mesh
    raise ValueError("Skin detail transition did not converge")


def simplify(part, v, f, target):
    if part.region == "digestive" and (
        "ileum" in part.name or "jejunum" in part.name or part.id == "FJ2599"
    ):
        # Keep 54 jejunal/ileal meshes and the ileocecal junction separately
        # selectable. Match the atlas's 0.48 mm bound on new midpoints.
        v, f = split_edges(v, f, max_offset=0.48)
        target = len(f)
    if part.region == "skin":
        return skin_lod(part, v, f, target)
    lo, hi = v.min(0), v.max(0)
    tolerance = min(3.5, (hi - lo).max() * 0.095)
    while target < len(f):
        vs, fs = qem.simplify(v, f, target_count=target, agg=5)
        target = 2 * target + 4
        if len(fs) < 4 or not np.isfinite(vs).all() or boundary_edges(fs):
            continue
        vs = vs.clip(lo, hi)
        if np.maximum(vs.min(0) - lo, hi - vs.max(0)).max() > tolerance:
            continue
        if part.surface == "muscle" and (hi - lo).max() >= 70:
            vs = muscle_surface(vs, fs)
        result = quantize(part, vs, fs)
        if result:
            return result
    result = quantize(part, v, f)
    if not result:
        raise ValueError("Degenerate surface in " + part.id)
    return result


def detail(part: Part, size: int) -> int:
    # Preserve cross-sections and the two joints of the ascending aorta,
    # arch and full descending segment for the transit-time view.
    # The gastric study uses the same stomach, esophagus, duodenum and
    # right/left gastric arteries as the full-body view.
    if part.id in (
        "FJ3413", "FJ3411", "FJ3427",
        "FJ2554", "FJ2555", "FJ2556", "FJ2557", "FJ2558",
        "FJ2565", "FJ2566", "FJ2567", "FJ2571", "FJ2572",
        "FJ2563", "FJ2564", "FJ2573", "FJ3499", "FJ3594",
    ):
        return size
    # Preserve thin arterial branches and bony contours at full-body scale.
    # Hidden/internal details still use their full sources in the atlas.
    ratio = {
        "skin": 0.24,
        "muscle": 0.045,
        "skull": 0.125,
        "leg bones": 0.22,
        "arm bones": 0.15,
        "spine": 0.19,
        "pelvis": 0.55,
        "thorax": 0.12,
        "discs": 0.06,
        "tendon": 0.05,
        "arteries": 0.073,
        "veins": 0.065,
        "portal": 0.04,
        "cerebral arteries": 0.045,
        "brain": 0.64 if "gyrus" in part.name or "lobe" in part.name else 0.24,
        "cerebellum": 0.32,
        "brainstem": 0.04,
        "nerves": 0.04,
        "liver": 0.065,
        "digestive": 0.38 if part.id in ("FJ2568", "FJ2569", "FJ2570") else 0.15,
        "kidney": 0.8,
        "heart": 0.38,
        "coronary": 0.42,
        "cardiac vein": 0.42,
        "eyeball": 0.35 if "iris" in part.name.lower() else 0.04,
        "sensory": 1.0,  # Only the external ear is retained from this group.
        "bronchi": 0.07,
        "airway": 0.08,
    }.get(part.region, 0.09)
    return max(24, round(size * ratio))


SKIP = {
    "white matter",
    "ventricles",
    "deep brain",
    "ocular attachments",
    "reproductive",
    "chamber",
    "valves",
    "aqueous",
    "cornea",
    "meninges",
    "hair",
    "sensory",
}
WALLS = {"thorax", "spine", "heart", "liver", "spleen"}


def chest_at(vertices: np.ndarray, phase: float) -> np.ndarray:
    """Motion from the inspired surface toward expiration, in millimetres."""
    v = vertices.copy()
    v[:, 0] *= 1 - 0.025 * phase
    v[:, 1] += 0.042 * phase * np.maximum(1440 - vertices[:, 1], 0)
    v[:, 2] -= 0.038 * phase * (vertices[:, 2] + 30)
    return v


def surface_scene(items):
    scene = rtcore_scene.EmbreeScene()
    meshes = [
        mesh_construction.TriangleMesh(
            scene, vertices=v.astype(np.float32), indices=f.astype(np.int32)
        )
        for v, f in items
    ]
    return scene, meshes


def register_lung(
    points: np.ndarray, center: np.ndarray, walls, obstacle_points, heart
) -> np.ndarray:
    """A continuous radial compression field shared by all lobes on a side."""
    rays = points - center
    radius = np.linalg.norm(rays, axis=1, keepdims=True)
    direction = rays / radius
    limits = []
    # Bracket motion against the original chest in all phases. The ray
    # parameter is distance in the original, inspired local coordinate frame.
    origin = np.broadcast_to(center, points.shape)
    for phase in (0.0, 0.25, 0.5, 0.75, 1.0):
        start = chest_at(origin, phase)
        step = chest_at(origin + direction, phase) - start
        limits.append(
            walls.run(
                start.astype(np.float32), step.astype(np.float32), query="DISTANCE"
            )
        )
    cap = np.minimum(300, np.min(limits, axis=0)) - 5
    if cap.min() < 8:
        raise ValueError("Lobar registration origin outside the free chest cavity")
    # A second direction lookup protects against rays just missing a thin
    # rib. Project wall vertices back through the inverse exhalation map.
    points0 = obstacle_points
    points0 = points0[(points0[:, 1] > 1170) & (points0[:, 1] < 1470)]
    for phase in (0.0, 1.0):
        pts = points0.copy()
        pts[:, 0] /= 1 - 0.025 * phase
        pts[:, 1] -= (
            (1440 - pts[:, 1]).clip(min=0) * 0.042 * phase / (1 - 0.042 * phase)
        )
        pts[:, 2] = (pts[:, 2] + 30) / (1 - 0.038 * phase) - 30
        delta = pts - center
        r = np.linalg.norm(delta, axis=1)
        arc, idx = cKDTree(delta / r[:, None]).query(direction, k=24)
        r = r[idx]
        obs = (r + np.maximum(0, arc * r - 5)).min(axis=1) - 2
        cap = np.minimum(cap, obs)
    # Smooth across intercostal gaps and avoid dents around individual ribs.
    # Keep the deformation field monotone in radius so pleural neighbours
    # contract together instead of projecting onto one flat surface.
    dist, ids = cKDTree(direction).query(direction, k=56)
    bound = (cap[ids] + 56 * dist).min(axis=1)
    smooth = np.exp(-((dist / 0.077) ** 2))
    limit = (bound[ids] * smooth).sum(axis=1) / smooth.sum(axis=1)
    limit = np.minimum(limit, cap)
    scale = (1 + (radius[:, 0] / limit) ** 14) ** (-1 / 14)
    q = center + rays * scale[:, None]
    return cardiac_clearance(q, center, heart)


def cardiac_clearance(q, center, heart):
    """Smooth the cardiac notch over a mediastinal projection of the heart."""
    h = heart
    side = np.sign(center[0])
    area = np.full((340, 300), -160.0)
    grid = np.rint(h[:, 1:] - [1150, -150]).astype(int)
    np.maximum.at(area, (grid[:, 0], grid[:, 1]), side * h[:, 0])
    area = maximum_filter(area, size=7)
    for k in range(54):
        np.maximum(area, maximum_filter(area, size=3) - 1.25, out=area)
    area = gaussian_filter(area, 2.5)
    for phase in (0.0, 1.0):
        z = chest_at(q, phase)
        p = map_coordinates(area, (z[:, 1:] - [1150, -150]).T, order=1)
        q[:, 0] += side * np.logaddexp(0, p - side * z[:, 0] + 5)
    return q


def fit_lobes(directory, obstacles, heart):
    lobes = lung_meshes(directory)[:5]
    scene, _meshes = surface_scene(obstacles)
    prepped = []
    for group, center in [(lobes[:3], [-64, 1320, -9]), (lobes[3:], [68, 1320, -12])]:
        vertices = [m.unrounded - ORIGIN for m in group]
        fitted = register_lung(
            np.vstack(vertices),
            np.array(center, dtype=float),
            scene,
            np.vstack([v for v, _ in obstacles]),
            heart,
        )
        offset = 0
        for old, xyz in zip(group, vertices, strict=True):
            v = fitted[offset : offset + len(xyz)]
            offset += len(xyz)
            # Retain every original lobe vertex and face. The dedicated lung
            # study also offers the independently refined geometry.
            v = cardiac_clearance(v, np.array(center), heart)
            result = quantize(old.part, v, old.motion_faces)
            if not result:
                raise ValueError("Degenerate lobe " + old.part.id)
            prepped.append(result)
    return prepped


def intersections(first, second):
    """Check finite edges against opposite triangles, including thin rib walls."""
    scene, _objects = surface_scene(second)
    crossings = 0
    for v, f in first:
        verts = v[f]
        verts = verts[
            (verts[:, :, 1].max(axis=1) > 1170) & (verts[:, :, 1].min(axis=1) < 1470)
        ]
        if not len(verts):
            continue
        start = verts.reshape(-1, 3)
        direction = (np.roll(verts, 1, 1) - verts).reshape(-1, 3)
        valid = np.linalg.norm(direction, axis=1) > 0
        dist = scene.run(
            start[valid].astype("f4"), direction[valid].astype("f4"), query="DISTANCE"
        )
        crossings += int(np.sum(dist <= 1))
    return crossings


def verify_lobes(lobes, obstacles):
    for phase in (0.0, 0.25, 0.5, 0.75, 1.0):
        surfaces = []
        volume = 0
        for obj in lobes:
            v = chest_at(obj.points / obj.units - ORIGIN, phase)
            a, b, c = v[obj.faces].transpose(1, 0, 2)
            volume += abs(np.einsum("ij,ij", a, np.cross(b, c)) / 6)
            surfaces.append((v, obj.faces))
        errors = intersections(surfaces, obstacles) + intersections(obstacles, surfaces)
        print(
            f"Expiration {phase:.0%}, envelope {volume / 1e6:.2f} L, crossings {errors}",
            flush=True,
        )
        if errors:
            raise ValueError("Check lung registration against the chest")


def encode(keys, meshes):
    manifest = []
    stream = bytearray()
    by_id = {mesh.part.id: mesh for mesh in meshes}
    for key in keys:
        if key not in by_id:
            manifest.append([0, 0])
            continue
        obj = by_id[key]
        manifest.append([len(obj.points), len(obj.faces), obj.units])
        vertices, indices = pack(
            obj.points.tolist(), obj.light.tolist(), obj.faces.tolist()
        )
        stream.extend(vertices)
        stream.extend(indices)
    print(
        f"State view: {len(meshes)} meshes, {sum(t[1] for t in manifest):,} triangles, {len(stream):,} bytes."
    )
    source = const("sizes", manifest) + const("packed", stream)
    return (
        HEADER.replace("build_atlas.py", "build_world.py")
        + source
        + "  studio.WorldData=Object.freeze({sizes,packed});\n})(globalThis);\n"
    )


def build(directory, check_only=False):
    by_surface = defaultdict(list)
    obstacles = []
    cardiac = []
    simplified = []
    for part, blob in read_parts(directory):
        by_surface[part.surface].append(part)
        if part.region in WALLS:
            v, f = reference(part, blob)
            obstacles.append((v, f))
            if part.region == "heart":
                cardiac.append(v)
            wall = simplify(part, v, f, detail(part, len(f)))
            simplified.append((wall.points / wall.units - ORIGIN, wall.faces))
    lobes = fit_lobes(directory, obstacles, np.vstack(cardiac))
    verify_lobes(lobes, obstacles)
    verify_lobes(lobes, simplified)
    if check_only:
        return
    meshes = []
    for part, blob in read_parts(directory):
        # Keep one version of the pancreas and pancreatic duct. The complete
        # descending aorta (FJ3427) already spans thorax and abdomen. The
        # separately modeled segments overlap it with different contours.
        if (part.region in SKIP and part.id != "FJ2811") or part.id in (
            "FJ1895", "FJ1896", "FJ1931", "FJ1932",
        ):
            continue
        v, f = reference(part, blob)
        meshes.append(simplify(part, v, f, detail(part, len(f))))
    meshes.extend(lobes)
    print("Baking light", flush=True)
    bake(meshes)
    # Follow exactly the grouping and stable sort of the main manifest.
    parts = sorted(
        [p for values in by_surface.values() for p in values], key=lambda p: p.region
    )
    data = encode([p.id for p in parts] + [l.part.id for l in lobes], meshes)
    (ASSETS / "hwm_world_data.js").write_text(data, encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    build(args.directory, args.check_only)
