"""Join three closed BodyParts3D conduits at one illustrative bifurcation.

Uses the shipped atlas surfaces, NumPy, SciPy and manifold3d 3.2.1.
The resulting cavity is a display proxy. No inner wall was measured.
"""

from __future__ import annotations
import argparse
import base64
import json
from pathlib import Path
import tempfile

from manifold3d import Manifold, Mesh64
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from . import airway_routes as routes
from .airway_validation import along, crossings, membership

HERE = Path(__file__).resolve().parent
TARGET = routes.TARGET.with_name("hwm_airway_joint.js")
CHECK = HERE / "airway_joint.json"


def components(x, f):
    i = f.reshape(-1)
    j = f[:, [1, 2, 0]].reshape(-1)
    n, lab = connected_components(
        coo_matrix((np.ones(len(i)), (i, j)), shape=(len(x), len(x))), directed=False
    )
    return np.bincount(lab, minlength=n)[lab]


def atlas(x, f):
    # Small closed specks in the export have no connected centerlines.
    keep = components(x, f) > 100
    ids = np.full(len(x), -1, dtype=np.int64)
    ids[keep] = np.arange(keep.sum())
    ix = ids[f[keep[f[:, 0]]]]
    return Manifold(
        Mesh64(
            vert_properties=np.ascontiguousarray(x[keep]),
            tri_verts=np.ascontiguousarray(ix, dtype=np.uint64),
        )
    )


def bifurcation(trachea, bronchi):
    """Cap contact alone leaves disconnected pinholes or a narrow slit.

    Make a convex bridge along each of the two roots in reference mm.
    Expanding the contact band seals the thin handles without filling
    the wedge separating the right and left main branches.
    """
    touch = (trachea ^ bronchi).to_mesh64().vert_properties
    side = []
    for sign in [-1, 1]:
        v = touch[sign * touch[:, 0] > 0, :3]
        middle = v.mean(axis=0)
        hull = [middle + 1.035 * (v - middle)]
        for x, y, z, r in [(4.0, 1383.2, -5.65, 6.2), (8.7, 1378.0, -6.5, 6.45), (11.2, 1375.6, -7.0, 5.5)]:
            sphere = Manifold.sphere(r + 0.4 * (sign < 0), 24).to_mesh64()
            hull.append(sphere.vert_properties + [sign * x, y, z])
        side.append(Manifold.hull_points(np.vstack(hull)))
    m = trachea + (side[0] + side[1]) + bronchi
    if m.is_empty() or m.genus() != 0 or len(m.decompose()) != 1:
        raise ValueError("The illustrator needs one connected, genus-zero wall")
    return m, m.volume() - (trachea + bronchi).volume()


def bytestring(a, dtype):
    return base64.b64encode(np.asarray(a, dtype=dtype).tobytes()).decode("ascii")


def ordered(f):
    # Rotate so the first index is smallest. Preserve orientation.
    j = (np.argmin(f, axis=1)[:, None] + np.arange(3)) % 3
    return np.take_along_axis(f, j, axis=1)


def patch(x, f, m):
    """Store only modified faces and additional vertices."""
    mesh = m.to_mesh64()
    v = np.asarray(mesh.vert_properties[:, :3])
    delta, ix = cKDTree(x).query(v)
    new = np.flatnonzero(delta > 1e-8)
    new = new[np.lexsort(v[new].T[::-1])]
    ix[new] = np.arange(len(new)) + len(x)
    fresh = v[new]
    if len(np.unique(ix)) != len(ix):
        raise ValueError("Ambiguous vertex mapping")
    faces = ordered(ix[np.asarray(mesh.tri_verts, dtype=np.int32)])

    def encode(g):
        return (g[:, 0].astype(np.int64) * 200000 + g[:, 1]) * 200000 + g[:, 2]

    a, b = encode(ordered(f)), encode(faces)
    removed = np.flatnonzero(~np.isin(a, b))
    inserted = faces[~np.isin(b, a)]
    inserted = inserted[np.lexsort(inserted.T[::-1])]
    # Store reference coordinates relative to a nearby origin to preserve
    # narrow triangle corners through float32 serialization.
    return dict(
        vertices=len(x),
        triangles=len(f),
        drop=bytestring(removed, "<u4"),
        xyz=bytestring(fresh - [0, routes.OFFSET, 0], "<f4"),
        add=bytestring(inserted, "<u4"),
    )


def restore(x, f, parts):
    def data(key, dtype):
        return np.frombuffer(base64.b64decode(parts[key]), dtype=dtype)

    add = data("add", "<u4").reshape(-1, 3)
    drop = data("drop", "<u4")
    v = data("xyz", "<f4").reshape(-1, 3).astype(float) + [0, routes.OFFSET, 0]
    return np.vstack((x, v)), np.vstack((np.delete(f, drop, axis=0), add))


def clearance(paths, v, f):
    """Rest-frame lower bound along each segment, in template millimetres.

    Cover a segment with ten balls. Subtract a ball radius from the
    distance at its centre (distance to a triangle is 1-Lipschitz).
    Start with a truncated nearest-vertex distance. A triangle whose
    bounding sphere cannot improve the current bound can be skipped.
    """
    a, b, c = v[f].transpose(1, 0, 2)
    center = (a + b + c) / 3
    radius = np.max(np.linalg.norm(v[f] - center[:, None, :], axis=2), axis=1)
    up = paths[:, 0].astype(int)
    start = paths[up[1:], 1:4]
    diff = paths[1:, 1:4] - start
    mid = (start[:, None, :] + diff[:, None, :] * ((np.arange(10) + 0.5) / 10)[None, :, None]).reshape(
        -1, 3
    )
    cover = np.repeat(np.linalg.norm(diff, axis=1) / 20, 10)
    best = np.minimum(6.375 + cover, cKDTree(v[np.unique(f)]).query(mid)[0])
    bins = np.maximum(0, np.ceil(np.log2(2 * radius))).astype(int)
    for level in np.unique(bins):
        ids = np.flatnonzero(bins == level)
        tree = cKDTree(center[ids])
        margin = radius[ids].max()
        for left in range(0, len(mid), 256):
            right = min(len(mid), left + 256)
            hits = tree.query_ball_point(mid[left:right], best[left:right] + margin, return_sorted=False)
            sample = np.repeat(np.arange(left, right), [len(h) for h in hits])
            if not len(sample):
                continue
            face = ids[np.concatenate(hits).astype(int)]
            delta = mid[sample] - center[face]
            lower = np.linalg.norm(delta, axis=1) - radius[face]
            good = lower <= best[sample]
            if not good.any():
                continue
            sample, face = sample[good], face[good]
            d = point_triangle(mid[sample], a[face], b[face], c[face])
            np.minimum.at(best, sample, d)
    bounds = np.min((best - cover).reshape(-1, 10), axis=1)
    if not np.isfinite(bounds).all() or bounds.min() < 0.1:
        raise ValueError(f"Insufficient clearance along route {bounds.min()}")
    return bounds


def point_triangle(p, pa, pb, pc):
    """Vectorised distance for aligned point/triangle pairs."""

    def dot(x, y):
        return np.sum(x * y, axis=1)

    def segment(s, t):
        axis = t - s
        loc = np.clip(dot(p - s, axis) / dot(axis, axis), 0, 1)
        return np.linalg.norm((p - s) - axis * loc[:, None], axis=1)

    normal = np.cross(pb - pa, pc - pa)
    uvw = [dot(normal, np.cross(y - x, p - x)) for x, y in [(pa, pb), (pb, pc), (pc, pa)]]
    plane = np.abs(dot(normal, p - pa)) / np.linalg.norm(normal, axis=1)
    edge = np.minimum.reduce([segment(pa, pb), segment(pb, pc), segment(pc, pa)])
    return np.where(np.min(uvw, axis=0) >= 0, plane, edge)


def audit(x, f, paths):
    # Confirm a single orientable closed surface after serialization.
    order = np.unique(f)
    if f.min() < 0 or f.max() >= len(x) or not np.isfinite(x).all():
        raise ValueError("Out of bounds")
    edges = f.astype(np.int64)
    a = edges.reshape(-1)
    b = edges[:, [1, 2, 0]].reshape(-1)
    key = a * len(x) + b
    if len(np.unique(key)) != len(key) or not np.array_equal(np.sort(key), np.sort(b * len(x) + a)):
        raise ValueError("An edge has no unique reversed mate")
    if len(order) - len(a) // 2 + len(f) != 2 or np.any(components(x, f)[order] != len(order)):
        raise ValueError("Unexpected component or handles")
    aa, bb, cc = x[f].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(bb - aa, cc - aa), axis=1)
    if (area == 0).any():
        raise ValueError("Collapsed triangle")
    tests = along(paths, 10)
    hit = crossings(paths, x, f)
    inside = membership(x, f, tests)
    if len(hit) or not inside.all():
        raise ValueError(("Unsealed", len(hit), inside.sum()))
    return dict(
        vertices=len(order),
        triangles=len(f),
        degenerate=int((area == 0).sum()),
        interior=len(tests),
        crossings=len(hit),
    )


def command(read, k, paths):
    t = read(5, k)
    b = read(6, k)
    x = np.vstack((t[0], b[0]))
    f = np.vstack((t[1], b[1] + len(t[0])))
    mesh, added = bifurcation(atlas(*t), atlas(*b))
    out = patch(x, f, mesh)
    v, g = restore(x, f, out)
    stats = audit(v, g, paths)
    bounds = clearance(paths, v, g)
    stats.update(
        minClearanceMM=float(np.floor(bounds.min() * 1000) / 1000),
        bridgeMM3=round(added, 4),
        addedVertices=len(v) - len(x),
        replacedTriangles=len(base64.b64decode(out["drop"])) // 4,
    )
    return out, stats, bounds


def build(read):
    script = routes.TARGET.read_text(encoding="utf8")
    item = json.loads(script.split("= Object.freeze(")[1].strip().removesuffix(");"))
    paths, _ = routes.decode(item["tree"])
    info = dict(source=routes.SOURCE, y=routes.OFFSET)
    stats = dict(source=routes.SOURCE)
    limit = np.full(len(paths) - 1, 6.375)
    for k in ("base", "batch"):
        info[k], stats[k], bounds = command(read, k, paths)
        limit = np.minimum(limit, bounds)
    # One conservative radius per vertex. The norm of any interpolation
    # of two bounded offsets is bounded by their larger norm. Each pair
    # of endpoint radii is capped at the associated segment clearance.
    r = np.r_[6.375, limit]
    np.minimum.at(r, paths[1:, 0].astype(int), limit)
    packed = np.floor(40 * r).astype(np.uint8)
    info["radii"] = bytestring(packed, "u1")
    stats["offsetRadiiMM"] = [float(packed.min() / 40), float(packed.max() / 40)]
    return {
        TARGET: "// " + routes.SOURCE + ". Illustrative junction, external surfaces viewed from inside.\n"
        "// Generated by tools/atlas/airway_passage.py. No inner wall measurement.\n"
        "globalThis.HWMStudio.AirwayJoint = Object.freeze("
        + json.dumps(info, separators=(",", ":"), ensure_ascii=False)
        + ");\n",
        CHECK: json.dumps(stats, ensure_ascii=False, indent=2) + "\n",
    }


if __name__ == "__main__":
    arguments = argparse.ArgumentParser(description=__doc__)
    mode = arguments.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    arg = arguments.parse_args()
    with tempfile.TemporaryDirectory() as location:
        files = build(routes.export(Path(location)))
    for dest, body in files.items():
        if arg.write:
            dest.write_text(body, encoding="utf8")
        elif dest.read_text(encoding="utf8") != body:
            raise SystemExit("Regenerate " + dest.name)
    print(files[CHECK])
