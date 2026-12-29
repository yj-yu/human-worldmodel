"""Recover illustrative paths inside the project's BodyParts3D 3.0 airway surfaces.

Auxiliary offline computation only. The reconstructed surfaces do not measure
luminal radii, ventilation, local particle velocities or pressure losses.
"""

from __future__ import annotations

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from scipy.sparse import csr_matrix, csgraph

STEP = 0.50
ORIGIN = np.array([-124.9961, 1194.00431, -70.00837])


def intersections(x, f, dim=0):
    # Trace along axis i through integer grid points in axes j,k.
    i, j, k = dim, (dim + 1) % 3, (dim + 2) % 3
    lo = np.ceil(x[f].min(axis=1)).astype(int)
    hi = np.floor(x[f].max(axis=1)).astype(int)
    wh = hi - lo + 1
    count = wh[:, j] * wh[:, k]
    a, b, c = x[f].transpose(1, 0, 2)
    b = b - a
    c = c - a
    det = b[:, j] * c[:, k] - c[:, j] * b[:, k]
    count[det == 0] = 0
    n = np.repeat(np.arange(len(f)), count)
    idx = np.arange(len(n)) - np.repeat(np.cumsum(count) - count, count)
    pj = lo[:, j][n] + idx % wh[:, j][n]
    pk = lo[:, k][n] + idx // wh[:, j][n]
    u = pj - a[:, j][n]
    v = pk - a[:, k][n]
    r = (u * c[:, k][n] - v * c[:, j][n]) / det[n]
    s = (v * b[:, j][n] - u * b[:, k][n]) / det[n]
    mask = (r >= 0) & (s >= 0) & (r + s <= 1)
    n = n[mask]
    pi = a[:, i][n] + r[mask] * b[:, i][n] + s[mask] * c[:, i][n]
    out = np.empty((len(n), 3))
    out[:, i], out[:, j], out[:, k] = pi, pj[mask], pk[mask]
    return out


def interior(s, sx, sy):
    r = s[:, 1].astype(int) + sy * s[:, 2].astype(int)
    order = np.lexsort((s[:, 0], r))
    if len(order) % 2 or (r[order[0::2]] != r[order[1::2]]).any():
        raise ValueError("Unpaired crossings")
    a = r[order[0::2]] * sx
    start, stop = np.ceil(s[:, 0][order]).astype(int).reshape(-1, 2).T
    n = stop - start
    return np.arange(n.sum()) + np.repeat(a + stop - n.cumsum(), n)


def graph(x, f):
    x = (x - ORIGIN) / STEP
    sx, sy, sz = np.ceil(x.max(axis=0)).astype(int) + 6
    if x.min() <= 2:
        raise ValueError("Reference mesh outside sampling domain")
    cloud = np.concatenate([intersections(x, f, i) for i in range(3)] + [x])
    flat = interior(intersections(x, f), sx, sy).astype(np.int32)
    pts = np.column_stack([flat % sx, flat // sx % sy, flat // (sx * sy)]).astype(float)

    d = cKDTree(cloud).query(pts, k=1, workers=2)[0].astype(np.float32)

    chunks = []
    start = np.arange(len(flat), dtype=np.int32)
    factor = np.maximum(d, 0.4) ** -2
    for z in [-1, 0, 1]:
        for y in [-1, 0, 1]:
            for a in [-1, 0, 1]:
                offset = a + sx * (y + sy * z)
                if offset <= 0:
                    continue
                targets = flat + offset
                dest = np.minimum(len(flat) - 1, np.searchsorted(flat, targets)).astype(np.int32)
                ok = flat[dest] == targets
                i, j = start[ok], dest[ok]
                cost = ((a * a + y * y + z * z) ** 0.5 * 0.5 * (factor[i] + factor[j])).astype(np.float32)
                chunks.append((i, j, cost))
    i, j, cost = [np.concatenate(v) for v in zip(*chunks)]
    del chunks
    g = csr_matrix((cost, (i, j)), shape=(len(flat), len(flat)))

    del i, j, cost
    return pts * STEP + ORIGIN, d * STEP, g


def ancestry(g, x, r, root_positions):
    origins = []
    for spot in root_positions:
        delta = np.linalg.norm(x - spot, axis=1)
        ids = np.flatnonzero(delta < 5)
        origins.append(ids[(r[ids] - 0.1 * delta[ids]).argmax()])

    dist, parent, group = csgraph.dijkstra(
        g, directed=False, indices=np.array(origins), return_predecessors=True, min_only=True
    )

    valid = np.isfinite(dist)
    if not valid.all():
        raise ValueError("Disconnected airway sample")
    j = parent[valid]
    steps = np.zeros_like(dist)
    steps[valid] = np.linalg.norm(x[valid] - x[np.maximum(0, j)], axis=1)
    steps[origins] = 0
    # Parallel pointer jumping on an immutable predecessor tree.
    jump = parent.copy()
    jump[jump < 0] = np.flatnonzero(jump < 0)
    for _ in range(20):
        steps += steps[jump]
        jump = jump[jump]
        if np.all(jump[valid] == group[valid]):
            break
    return parent, steps


def trace(points, radius, parent, length):
    tree = cKDTree(points)
    used = np.zeros(len(parent), bool)
    covered = np.zeros_like(used)
    # Longer paths first. Mark covered neighbourhoods, leaving separate lumen tips.
    order = np.argsort(-length, kind="stable")

    paths = []
    for i in order:
        if covered[i]:
            continue
        ii = [i]
        while parent[ii[-1]] >= 0 and not used[ii[-1]]:
            ii.append(parent[ii[-1]])
        tail = np.array(ii)
        # Mark every visited part so isolated undulations do not initiate a path.
        path_radius = radius[tail]
        sample = np.unique(np.r_[tail[::4], tail[-1]])
        for j in tree.query_ball_point(points[sample], np.maximum(3.15, 1.55 * radius[sample] + 1.25)):
            covered[j] = True
        n = length[i] - length[tail[-1]]
        if n < max(7.5, 2.15 * radius[tail[-1]]):
            continue
        # Discard part travelling along the seal on a terminal.
        stop = np.searchsorted(length[i] - length[tail], 1.95)
        while stop + 1 < len(tail) and path_radius[stop] < 0.65:
            stop += 1
        if len(tail) - stop < 7:
            continue
        path = tail[stop:][::-1]
        used[path] = True

        paths.append(path)

    return paths


def simplify(paths, points, radius):
    # Smooth each recovered polyline and subsample, keeping branch points fixed.
    out = []
    index = {}
    junction = {p[0] for p in paths}
    for path in paths:
        v = points[path]
        dist = np.r_[0, np.cumsum(np.linalg.norm(np.diff(v, axis=0), axis=1))]
        a = gaussian_filter1d(v, 2.1, axis=0, mode="nearest")
        r = gaussian_filter1d(radius[path], 2.1, mode="nearest")
        start = -10
        par = -1
        for j, node in enumerate(path):
            if node in index:
                assert j == 0
                par = index[node]
                start = 0
                continue
            if j + 1 < len(path) and dist[j] - start < 2.2 and node not in junction:
                continue
            start = dist[j]
            index[node] = len(out)
            out.append((par, *a[j], r[j]))
            par = len(out) - 1

    return np.array(out)


def bronchial_tree(vertices, faces):
    points, radius, g = graph(vertices, faces)
    parent, length = ancestry(g, points, radius, [[-6, 1375, -6], [6, 1377, -6]])
    return simplify(trace(points, radius, parent, length), points, radius)


def trunk(x, f):
    s = intersections((x - ORIGIN) / STEP, f)
    idx = interior(s, 1024, 1024)
    pts = np.column_stack((idx % 1024, (idx // 1024) % 1024, idx // 1024**2)) * STEP + ORIGIN
    # Center of successive transverse slices. Start below the glottis.
    v = np.array([pts[np.abs(pts[:, 1] - j) < 0.1].mean(axis=0) for j in range(1488, 1381, -2)])
    v = gaussian_filter1d(v, 1.3, axis=0, mode="nearest")
    # Route through the area common to both closed seals. The last 7
    # superior samples meet an open cavity in the reference. Stop below it.
    v[-1, :] = [-0.40, 1379.75, -5.70]
    return v[7:]
