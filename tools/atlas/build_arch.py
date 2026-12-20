"""Continuous display surface for the phase-contrast CMR comparison.

The full resolution source components also remain in the general viewer.
The browser takes its section centroids and path from those components.
This derivative replaces artificial closed end-caps where the six OBJs meet.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import fast_simplification as qem
import numpy as np
from build_atlas import ASSETS, HEADER, const, pack
from geometry import ORIGIN, Mesh, parse_obj, read_parts
from lighting import bake, normals
from scipy import ndimage
from skimage.measure import marching_cubes

KEYS = ("FJ3413", "FJ3411", "FJ3427", "FJ3417", "FJ3483", "FJ3479")
STEP = 0.4
# Offset the sampling grid from planar caps at integral coordinates.
START = np.array([-25.641, 1019.182, -51.713])
GRID = (300, 1100, 264)


def occupancy(v, f):
    """Voxelize a closed oriented mesh along x. Retain overlapping interiors."""
    pts = (v - START) / STEP
    lo = np.floor(pts.min(0)).astype(int) - 9
    hi = np.ceil(pts.max(0)).astype(int) + 9
    assert (lo >= 0).all() and (hi < GRID).all()
    rays = np.zeros(hi - lo, np.int8)
    for a, b, c in (pts - lo)[f]:
        p = b - a
        q = c - a
        det = p[1] * q[2] - p[2] * q[1]
        if abs(det) < 1e-10:
            continue
        y, z = np.ceil(np.minimum(np.minimum(a, b), c)).astype(int)[1:]
        stop_y, stop_z = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)[1:]
        if y >= stop_y or z >= stop_z:
            continue
        dy, dz = np.ogrid[y:stop_y, z:stop_z]
        t = ((dy - a[1]) * q[2] - (dz - a[2]) * q[1]) / det
        u = ((dz - a[2]) * p[1] - (dy - a[1]) * p[2]) / det
        i, j = np.nonzero((t >= 0) & (u >= 0) & (t + u <= 1))
        x = np.ceil(a[0] + t[i, j] * p[0] + u[i, j] * q[0]).astype(int)
        rays[x, i + y, j + z] += 1 if det < 0 else -1
    np.cumsum(rays, 0, out=rays)
    if rays[-1].any() or (rays < 0).any():
        raise ValueError("Open or inverted vascular surface")
    return lo, rays > 0


def relax(v, f):
    """One bounded, tangential relaxation before quantization.

    Prevent tiny sliver faces from vanishing without contracting the wall.
    """
    starts = f.ravel()
    ends = np.roll(f, 1, axis=1).ravel()
    neighbor = np.stack([np.bincount(starts, weights=x[ends]) for x in v.T], axis=1)
    lap = neighbor / np.bincount(starts)[:, None] - v
    u = normals(v, f)
    tangent = lap - np.sum(lap * u, 1)[:, None] * u
    distance = np.linalg.norm(tangent, axis=1, keepdims=True)
    return v + tangent * np.minimum(0.5, 0.34 / np.maximum(1e-12, distance))


def reconstruct(parts):
    support = np.zeros(GRID, bool)
    fields = []
    for key in KEYS:
        v, f = parts[key][1:]
        lo, mask = occupancy(v, f)
        fields.append((lo, mask))
        bounds = tuple(slice(i, i + n) for i, n in zip(lo, mask.shape, strict=True))
        support[bounds] |= mask
    # Narrow blur to soften segmentation seams, followed by extraction of
    # the 50% surface. Neither the filter nor the grid defines lumen area.
    sigma = 0.83 / STEP
    density = ndimage.gaussian_filter(support, sigma, output=np.float32)
    v, f, _, _ = marching_cubes(
        density, 0.5, gradient_direction="ascent", allow_degenerate=False
    )
    del density, support
    x = START + v.astype(float) * STEP
    if np.linalg.det(x[f]).sum() < 0:
        f = f[:, ::-1].copy()
    v, f = qem.simplify(x, f, target_count=24000, agg=5.0)
    v = relax(v, f)
    print("Source envelope", len(x), "vertices. Simplified", len(v), len(f))
    # Segment assignment at blended junctions is approximate. Each face
    # gets one source key, sharing its normals with both adjacent surfaces.
    mid = (v[f].mean(1) - START) / STEP
    influence = np.array(
        [
            ndimage.map_coordinates(
                ndimage.gaussian_filter(mask, sigma, output=np.float32),
                (mid - lo).T,
                order=1,
                mode="constant",
            )
            for lo, mask in fields
        ]
    )
    owners = influence.argmax(0)
    counts = np.bincount(owners, minlength=len(KEYS)).tolist()
    print("Surface faces", counts, "minimum support", influence.max(0).min())
    if min(counts) < 20 or influence.max(0).min() < 0.035:
        raise ValueError("Unassigned vascular face")
    return v, f[owners.argsort(kind="stable")], counts


def section(points, faces, y, sign):
    """Centroid and area of one horizontal cross-section, in mm and mm²."""
    tri = points[faces]
    high = tri[:, :, 1] > y
    use = (high.sum(1) > 0) & (high.sum(1) < 3)
    tri = tri[use]
    high = high[use]
    i = np.arange(len(tri))
    j = np.nonzero(high == (high.sum(1)[:, None] == 1))[1]
    a = tri[i, j]

    def intersection(shift):
        diff = tri[i, (j + shift) % 3] - a
        return (a + diff * ((y - a[:, 1]) / diff[:, 1])[:, None])[:, [0, 2]]

    b = intersection(1)
    c = intersection(2)
    area = (b[:, 0] * c[:, 1] - b[:, 1] * c[:, 0]) * np.where(a[:, 1] > y, 1, -1)
    area *= sign * b[:, 1] > 0
    return ((b + c) * area[:, None]).sum(0) / (3 * area.sum()), abs(area.sum()) / 2


def verify(parts, v, f):
    edges = f[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    directed = edges[:, 0].astype(np.int64) * len(v) + edges[:, 1]
    backward = edges[:, 1].astype(np.int64) * len(v) + edges[:, 0]
    if (
        len(np.unique(directed)) != len(directed)
        or not np.array_equal(np.sort(directed), np.sort(backward))
        or len(v) - len(f) // 2 != 2
        or np.linalg.det(v[f]).sum() <= 0
    ):
        raise ValueError("Invalid vascular topology")
    a, b, c = v[f].transpose(1, 0, 2)
    if np.min(np.linalg.norm(np.cross(b - a, c - a), axis=1)) < 1e-5:
        raise ValueError("Degenerate face")
    alignment = (np.cross(b - a, c - a) * normals(v, f)[f].mean(1)).sum(1)
    if np.min(alignment) <= 0:
        raise ValueError("Folded or inverted vascular surface")
    for key, sign in zip([KEYS[0], KEYS[2]], [1, -1], strict=True):
        delta = []
        for y in range(1338, 1357):
            p, area = section(*parts[key][1:], y, sign)
            q, shown = section(v, f, y, sign)
            delta.append((np.linalg.norm(p - q), 100 * abs(1 - shown / area)))
            if y == 1346:
                print(
                    f"{key} at {y} mm: {area:.2f} → {shown:.2f} mm², offset {delta[-1][0]:.3f} mm"
                )
        offset, difference = np.max(delta, axis=0)
        print(
            f"Maximum centroid error {offset:.3f} mm and absolute area difference {difference:.2f}%"
        )
        if not (offset < 0.25 and difference < 3):
            raise ValueError(f"Excessive section change in {key}")


def build(directory):
    parts = {
        k.id: (k, *parse_obj(blob)) for k, blob in read_parts(directory) if k.id in KEYS
    }
    v, f, counts = reconstruct(parts)
    pts = np.round((v + ORIGIN) * 64).astype(np.int32)
    shown = ((pts / 64 - ORIGIN) / 1000).astype("f4").astype("f8") * 1000
    verify(parts, shown, f)
    mesh = Mesh(parts[KEYS[1]][0], pts, f, units=64)
    bake([mesh])
    positions, faces = pack(pts.tolist(), mesh.light.tolist(), f.tolist())
    data = (
        const("size", [len(v), len(f), mesh.units])
        + const("ranges", list(zip(KEYS, counts, strict=True)))
        + const("packed", positions + faces)
    )
    return (
        HEADER.replace("build_atlas.py", "build_arch.py")
        + data
        + "  studio.ArchMesh=Object.freeze({size,ranges,packed});\n})(globalThis);\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    target = ASSETS / "hwm_arch_mesh.js"
    result = build(args.directory)
    if args.check:
        if target.read_text(encoding="utf-8") != result:
            raise SystemExit(f"Stale {target}")
    else:
        target.write_text(result, encoding="utf-8")
    print(f"{target.name} {len(result):,} characters")
