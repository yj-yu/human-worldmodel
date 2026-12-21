"""Compile the glomerular lumen illustration from a synthetic centerline graph."""

from __future__ import annotations

import argparse
from types import SimpleNamespace

import fast_simplification as qem
import numpy as np
from build_atlas import ASSETS, const, pack
from glomerulus import CHAMBERS, generate, skeleton
from lighting import normals, occlusion
from scipy import ndimage
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes


def field(lines, step):
    """Union of varying-radius spheres, plus the two ellipsoidal chambers."""
    low = np.array([-206.0, -115.0, -112.0])
    high = np.array([112.0, 115.0, 112.0])
    grid = [np.arange(a, b, step) for a, b in zip(low, high, strict=True)]
    phi = np.full(tuple(len(x) for x in grid), 5.0, dtype=np.float32)

    def stamp(center, scale):
        extent = (scale + 4.5) / step
        at = (center - low) / step
        bounds = tuple(
            slice(max(0, int(pos - r)), int(pos + r) + 2)
            for pos, r in zip(at, extent, strict=True)
        )
        u = [
            ((v[sl] - k) / h) ** 2
            for v, sl, k, h in zip(grid, bounds, center, scale, strict=True)
        ]
        sq = u[0][:, None, None] + u[1][None, :, None] + u[2][None, None, :]
        sub = phi[bounds]
        np.minimum(sub, (np.sqrt(sq) - 1.0) * min(scale), out=sub)

    for center, radii in CHAMBERS:
        stamp(center, np.array(radii))
    for v, r, _, _ in lines:
        for p, q in zip(v, r, strict=True):
            stamp(p, np.repeat(q, 3))
    phi = ndimage.gaussian_filter(phi, sigma=0.94 / step, mode="nearest")
    return low, phi


def surface(phi, low, step, level=0.19):
    v, f, _, _ = marching_cubes(
        phi,
        level,
        spacing=(step,) * 3,
        gradient_direction="descent",
        allow_degenerate=False,
    )
    return v.astype(float) + low, np.ascontiguousarray(f, dtype=np.int32)


def stats(v, f):
    a, b, c = v[f].transpose(1, 0, 2)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    vol = float(np.einsum("ij,ij->", a, np.cross(b, c)) / 6)
    ed = np.vstack((f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]))
    if not np.array_equal(
        np.sort(ed[:, 0] * np.int64(len(v)) + ed[:, 1]),
        np.sort(ed[:, 1] * np.int64(len(v)) + ed[:, 0]),
    ):
        raise ValueError("unmatched edge")
    x, y = ed.T
    g = csr_matrix((np.ones(len(x), dtype=int), (x, y)), shape=(len(v), len(v)))
    connected = connected_components(g, directed=False)[0]
    return {
        "vertices": len(v),
        "triangles": len(f),
        "volume": round(vol),
        "area": round(float(area.sum())),
        "minimum": round(float(area.min()), 8),
        "components": connected,
        "multiplicity": int(g.max()),
        "loops": int(connected - len(v) / 2 + len(f) / 4),
    }


def generate_surface(step=1.07, level=0.115, debug=False):
    graph, paths, _points = generate(debug=debug)
    lines = list(skeleton(graph, paths))
    low, phi = field(lines, step)
    v, f = surface(phi, low, step, level)
    if debug:
        print("surface", stats(v, f), flush=True)
    return v, f, graph, lines


def average(v, f):
    x = f.ravel()
    y = np.roll(f, 1, axis=1).ravel()
    shape = () if v.ndim == 1 else (1,)
    total = np.bincount(x).reshape((len(v), *shape))
    sums = np.zeros_like(v)
    np.add.at(sums, x, v[y])
    return sums / total


def smooth(p, tri):
    # Move within the local tangent plane to open the narrowest faces.
    for _ in range(4):
        n = normals(p, tri)
        lap = average(p, tri) - p
        shift = lap - n * (n * lap).sum(axis=1, keepdims=True)
        p = p + 0.42 * shift
    return p


def classify(v, lines, tri):
    tree = cKDTree(np.vstack([p for p, *_ in lines]))
    _, nearest = tree.query(v)
    table = np.r_[0, 2, 3, 3, 4, 6]
    kind = np.concatenate([np.full(len(p), table[k]) for p, r, k, x in lines])[nearest]
    phase = np.concatenate([x for p, r, k, x in lines])[nearest]
    for j, (center, scale) in enumerate(CHAMBERS):
        region = np.linalg.norm((v - center) / np.array(scale), axis=1) < 1.095
        kind[region] = 1 if j == 0 else 5
        phase[region] = 0.12 if j == 0 else 0.88
    for _ in range(3):
        phase = (phase + average(phase, tri)) / 2
    return kind, phase


def reorder(v, f):
    """Use nearby face indices for the existing atlas integer stream."""
    center = v[f].mean(axis=1)
    ai = np.floor(center / 7).astype(int)
    # Order neighbors by shared edges in a confined volume to limit
    # backward vertex distances at the boundaries of traversal patches.
    order = np.lexsort((center[:, 1], ai[:, 2], ai[:, 1], ai[:, 0]))
    faces = f[order]
    adj = {}
    adjacent = [[] for _ in faces]
    for i, (a, b, c) in enumerate(faces.tolist()):
        for edge in [(a, b), (b, c), (c, a)]:
            j = adj.pop(edge[::-1], None)
            if j is None:
                adj[edge] = i
            else:
                adjacent[i].append(j)
                adjacent[j].append(i)
    if adj:
        raise ArithmeticError("Open boundary")
    seen = [False] * len(f)
    walk = []
    for i in range(len(f)):
        if seen[i]:
            continue
        stack = [i]
        while stack:
            j = stack.pop()
            if seen[j]:
                continue
            seen[j] = True
            walk.append(j)
            for a in reversed(adjacent[j]):
                if a < i + 390 and not seen[a]:
                    stack.append(a)
    return faces[walk]


def cells(v, f, light, kind, count=112):
    """Sparse examples of cell bodies with branches along exposed surfaces."""
    from scipy.sparse.csgraph import dijkstra

    n = normals(v, f)
    rng = np.random.default_rng(3511)
    x = f.ravel()
    y = np.roll(f, 1, axis=1).ravel()
    length = np.linalg.norm(v[x] - v[y], axis=1)
    adj = csr_matrix((length, (x, y)), shape=(len(v), len(v)))
    centers = v + 3.25 * n
    radius = np.linalg.norm(centers, axis=1)
    candidates = np.flatnonzero(
        (kind == 3) & (radius > 56) & (radius < 98) & (light >= 159)
    )
    tree = cKDTree(v)
    all_centers = []
    result = []
    for i in rng.permutation(candidates):
        origin = centers[i]
        if (
            all_centers
            and np.linalg.norm(np.array(all_centers) - origin, axis=1).min() < 20
        ):
            continue
        if tree.query(origin)[0] < 3.0:
            continue
        weights, prev = dijkstra(adj, indices=i, return_predecessors=True, limit=21)
        available = np.flatnonzero((weights > 11) & (weights <= 21) & (light > 80))
        if len(available) < 12:
            continue
        normal = n[i]
        tangent = np.cross(
            normal, [0.0, 1.0, 0.0] if abs(normal[1]) < 0.91 else [1.0, 0.0, 0.0]
        )
        tangent /= np.linalg.norm(tangent)
        side = np.cross(normal, tangent)
        paths = []
        step = rng.uniform(0.0, np.pi)
        direction = None
        endpoints = []
        for angle in step + np.arange(5) * 2 * np.pi / 5:
            aim = np.cos(angle) * tangent + np.sin(angle) * side
            if direction is None:
                direction = aim
            delta = v[available] - v[i]
            score = delta @ aim + light[available] / 130.0
            for pt in endpoints:
                score[np.linalg.norm(v[available] - pt, axis=1) < 7] = -100.0
            k = available[np.argmax(score)]
            if score.max() < 5:
                continue
            endpoints.append(v[k])
            path = [k]
            while path[-1] != i:
                path.append(prev[path[-1]])
            path = np.array(path[::-1])
            raised = v[path] + n[path] * np.linspace(1.8, 0.25, len(path))[:, None]
            arc = np.linspace(0, weights[k], 7)
            out = np.stack(
                [np.interp(arc, weights[path], row) for row in raised.T], axis=1
            )
            paths.append(out)
        if len(paths) < 4:
            continue
        all_centers.append(origin)
        data = np.r_[origin, normal, direction, np.array(paths).ravel()]
        result.append(np.rint(data * 64).astype(int).tolist())
        if len(result) == count:
            break
    return result


def build():
    v, f, graph, lines = generate_surface()
    original = stats(v, f)
    a, b = qem.simplify(v, f, target_count=194000, agg=6)
    units = 32
    v = np.rint(smooth(a, b) * units).astype(np.int32)
    p = v.astype(float) / units
    f = reorder(p, b)
    final = stats(p, f)
    loops = graph.number_of_edges() - len(graph) + 1
    for row in (original, final):
        if row["components"] != 1 or row["multiplicity"] != 1 or row["loops"] != loops:
            raise ValueError(row)
    if not final["minimum"] or abs(final["volume"] / original["volume"] - 1) > 0.01:
        raise ValueError("Display resolution")
    kind, phase = classify(p, lines, f)
    # Scale the long-range lighting probe to a roughly 20 µm reach.
    mesh = SimpleNamespace(light=None)
    occlusion("digestive", [(p * 0.8, f, mesh)])
    traversal = []
    pos, tri = pack(v.tolist(), mesh.light.tolist(), f.tolist(), traversal=traversal)
    extra = np.column_stack((kind, np.round(phase * 255)))[traversal].astype("u1")
    podocytes = cells(p, f, mesh.light, kind)
    meta = {
        "source": original,
        "surface": final,
        "units": units,
        "nodes": len(graph),
        "links": graph.number_of_edges(),
        "cells": len(podocytes),
    }
    print(meta)
    body = (
        const("meta", meta)
        + const("packed", pos + tri + extra.tobytes())
        + const("cells", podocytes)
    )
    return (
        "// Original, illustrative lumen model. Generated by tools/atlas/build_glomerulus.py.\n"
        "// See tools/atlas/README.md for measured inputs and limitations.\n"
        "(function(S){\n'use strict';\n"
        + body
        + "S.GlomerularCast=Object.freeze({meta,packed,cells});\n})(globalThis.HWMStudio);\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    target = ASSETS / "hwm_glomerulus_data.js"
    result = build()
    if args.check:
        if target.read_text() != result:
            raise SystemExit("Stale glomerulus data")
    else:
        target.write_text(result)
    print(f"{target.name} {len(result):,} characters")
