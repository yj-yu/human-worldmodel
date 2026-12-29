"""Check centerline positions and all segment crossings at both mesh resolutions."""

from __future__ import annotations
import numpy as np
from scipy.spatial import cKDTree


def membership(v, f, query):
    # Intersect +X rays with all candidates touching each yz tile.
    a, b, c = v[f].transpose(1, 0, 2)
    b = b - a
    c = c - a
    det = b[:, 1] * c[:, 2] - b[:, 2] * c[:, 1]
    tile = 4.0
    lo = np.floor(v[f][:, :, 1:].min(axis=1) / tile).astype(int)
    hi = np.floor(v[f][:, :, 1:].max(axis=1) / tile).astype(int)
    dims = hi - lo + 1
    count = dims[:, 0] * dims[:, 1]
    count[det == 0] = 0
    ix = np.repeat(np.arange(len(f)), count)
    k = np.arange(len(ix)) - np.repeat(np.cumsum(count) - count, count)
    key = (lo[ix, 0] + k % dims[ix, 0]) * 1000 + lo[ix, 1] + k // dims[ix, 0]
    bins = key.argsort()
    q = np.floor(query[:, 1:] / tile).astype(int)
    target = q[:, 0] * 1000 + q[:, 1]
    left, right = np.searchsorted(key[bins], target), np.searchsorted(key[bins], target, "right")
    count = right - left
    row = np.repeat(np.arange(len(query)), count)
    ix = ix[bins[np.arange(len(row)) + np.repeat(right - np.cumsum(count), count)]]
    u = query[row, 1] - a[ix, 1]
    w = query[row, 2] - a[ix, 2]
    r = (u * c[ix, 2] - w * c[ix, 1]) / det[ix]
    s = (w * b[ix, 1] - u * b[ix, 2]) / det[ix]
    mask = (r >= 0) & (s >= 0) & (r + s <= 1) & (a[ix, 0] + r * b[ix, 0] + s * c[ix, 0] > query[row, 0])
    return np.bincount(row[mask], minlength=len(query)) % 2 == 1


def along(lines, n=10):
    p = lines[:, 1:4]
    up = lines[:, 0].astype(int)
    start = p[np.where(up < 0, np.arange(len(p)), up)]
    return (start[:, None, :] + (p - start)[:, None, :] * (np.arange(1, n + 1) / n)[None, :, None]).reshape(
        -1, 3
    )


def crossings(lines, vertices, f):
    """All transverse segment/triangle crossings, with bounding-sphere rejection."""
    a, b, c = vertices[f].transpose(1, 0, 2)
    center = (a + b + c) / 3
    radius = np.linalg.norm(vertices[f] - center[:, None, :], axis=-1).max(axis=1)
    up = lines[:, 0].astype(int)
    last = lines[:, 1:4]
    first = last[np.where(up < 0, np.arange(len(up)), up)]
    mid = (first + last) * 0.5
    distance = np.linalg.norm(first - mid, axis=1)
    bins = cKDTree(mid).query_ball_point(center, radius + distance.max())
    n = np.array([len(g) for g in bins], dtype=int)
    tri = np.repeat(np.arange(len(f)), n)
    row = np.concatenate(bins).astype(int)
    keep = (up[row] >= 0) & (np.linalg.norm(mid[row] - center[tri], axis=1) <= distance[row] + radius[tri])
    row, tri = row[keep], tri[keep]
    ab = b[tri] - a[tri]
    ac = c[tri] - a[tri]
    step = last[row] - first[row]
    rel = first[row] - a[tri]
    u = np.cross(step, ac)
    v = np.cross(rel, ab)

    def dot(x, y):
        return np.sum(x * y, axis=1)

    det = dot(ab, u)
    det[np.abs(det) < 1e-12] = np.nan
    r = dot(rel, u) / det
    s = dot(step, v) / det
    t = dot(ac, v) / det
    hit = (r >= 0) & (s >= 0) & (r + s <= 1) & (t > 0) & (t < 1)
    return list(zip(row[hit], t[hit], strict=True))


def endpoints(lines):
    return np.setdiff1d(np.arange(len(lines)), lines[:, 0])


def trim(lines, read):
    # Some surface tips extend past the parent lobe. Shorten the indicator
    # without moving either reference surface or reassigning an endpoint.
    tips = endpoints(lines)
    pruned = np.zeros(len(lines), bool)
    nodes = tips.copy()
    lobes = np.full(len(nodes), -1, dtype=int)
    dest = lines[:, 0].astype(int)
    while np.any(lobes < 0):
        unfinished = np.flatnonzero(lobes < 0)
        p = lines[nodes[unfinished], 1:4]
        m = np.column_stack(
            [membership(*read(i, "base"), p) & membership(*read(i, "batch"), p) for i in range(5)]
        )
        good = m.sum(axis=1) == 1
        lobes[unfinished[good]] = m[good].argmax(axis=1)
        step = unfinished[~good]
        pruned[nodes[step]] = True
        nodes[step] = dest[nodes[step]]
        if np.any(nodes < 0) or len(np.unique(nodes)) != len(nodes):
            raise ValueError("A lobe could not be localized")
    keep = ~pruned
    old = dest[keep]
    result = lines[keep].copy()
    result[:, 0] = np.where(old < 0, -1, np.cumsum(keep)[old] - 1)
    labels = np.full(len(lines), -1, dtype=int)
    labels[nodes] = lobes
    return result, labels[keep], int(pruned.sum())


def connect(lines, labels, tr):
    branch = np.flatnonzero(lines[:, 0] < 0)
    if len(branch) != 2:
        raise ValueError("Expected two main bronchi")
    base = np.column_stack((np.arange(len(tr)) - 1, tr, np.full(len(tr), 6.0)))
    lines = lines.copy()
    lines[:, 0] += len(tr)
    return np.vstack((base, lines)), np.r_[np.full(len(tr), -1), labels]


def prepare(lines, read, tr):
    lines = np.round(lines, 2)
    lines, labels, pruned = trim(lines, read)

    lines, labels = connect(lines, labels, tr)
    lines = lines.round(2)

    if not np.array_equal(endpoints(lines), np.flatnonzero(labels >= 0)):
        raise ValueError("Unlabeled ends")
    return lines, labels, pruned


def verify(lines, read, resolution):
    trunk = read(5, resolution)
    bronchi = read(6, resolution)
    points = along(lines, 20)
    inside = membership(*bronchi, points)
    inside[~inside] = membership(*trunk, points[~inside])
    if not inside.all():
        raise ValueError("Airway sample outside atlas")
    # Starting inside the trachea, the only transverse surface crossings
    # must enter a main bronchus before exiting the trachea on the same edge.
    t = sorted(crossings(lines, *trunk))
    b = sorted(crossings(lines, *bronchi))
    if len(t) != 2 or len(b) != 2 or t[0][0] == t[1][0]:
        raise ValueError("Unexpected transverse crossing")
    overlap = []
    for (i, u), (j, v) in zip(t, b, strict=True):
        if i != j or u <= v:
            raise ValueError("Gap at main bronchus")
        parent = int(lines[i, 0])
        gap = np.linalg.norm(lines[i, 1:4] - lines[parent, 1:4]) * (u - v)
        overlap.append(round(float(gap), 5))
    return dict(
        samples=len(points),
        inside=int(inside.sum()),
        segmentCount=len(lines) - 1,
        trachealExits=len(t),
        bronchialEntries=len(b),
        sealOverlapMM=sorted(overlap),
    )
