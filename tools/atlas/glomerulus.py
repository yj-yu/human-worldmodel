"""Synthetic geometry around a human-sized glomerular vascular pole.

Lumen dimensions use Neal et al. (2018) Tables 1, 2, 3 and A1 as guides.
All coordinates and connections are original illustrations in micrometres.
No scans, patient data or animal reconstructions enter the model.
"""

from __future__ import annotations

import networkx as nx
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

AFF = np.array([-54.0, 22.0, 3.0])
EFF = np.array([-57.0, -20.0, -4.0])
CHAMBERS = ((AFF, [24, 16.05, 24.7]), (EFF, [21.55, 13.1, 22.95]))
SUPPLY = [
    [(-48, 48, 11), (-50, 67, 23)],
    [(-46, 35, -27), (-43, 37, -54)],
    [(-41, 34, 35), (-34, 22, 59)],
    [(-15, 43, 2), (16, 54, 1), (38, 63, 2)],
    [(-22, 14, -23), (12, 3, -30), (42, -6, -49)],
    [(-19, 14, 23), (6, 3, 31), (37, -1, 51)],
    [(-20, 12, 0), (26, 13, -1), (65, 26, -3)],
]
DRAIN = [
    [(-63, -33, 17), (-56, -43, 37)],
    [(-61, -40, 2), (-54, -61, 7)],
    [(-67, -33, -22), (-56, -48, -34)],
    [(-72, -13, -27), (-62, -8, -51)],
    [(-70, -8, 23), (-59, -6, 43)],
    [(-43, -28, -30), (-24, -36, -62)],
    [(-36, -41, -4), (-21, -65, -13)],
    [(-34, -30, 19), (-20, -34, 54)],
    [(-33, -15, -22), (-6, -12, -41)],
    [(-24, -32, 2), (6, -46, 24)],
    [(-24, -13, 17), (6, -10, 22)],
    [(-27, -21, -11), (3, -31, -24), (29, -47, -39)],
    [(-31, -6, -2), (9, -9, 2), (48, -29, 4)],
]
INLET = [[-184, 58, 6], [-143, 51, 5], [-115, 35, 7], [-83, 27, 8], AFF]
OUTLET = [EFF, [-89, -26, -5], [-116, -31, 1], [-151, -54, -6], [-166, -82, -24]]


def path(controls, step=0.85):
    p = np.asarray(controls, dtype=float)
    s = np.r_[0, np.linalg.norm(np.diff(p, axis=0), axis=1).cumsum()]
    spline = CubicSpline(s, p, bc_type="natural", axis=0)
    times = np.linspace(0, s[-1], int(np.ceil(s[-1] / step)) + 1)
    return spline(times)


def trunk():
    """Full-width feeders taper near the first capillary branches."""
    for inlet, xyz in ((True, INLET), (False, OUTLET)):
        v = path(xyz)
        r = np.full(len(v), 10.75 if inlet else 7.95)
        yield v, r, 0 if inlet else 5
    for inlet, start, control in [(True, AFF, SUPPLY), (False, EFF, DRAIN)]:
        for bends in control:
            v = path([start, *bends])
            s = np.linalg.norm(np.diff(v, axis=0), axis=1)
            taper = np.minimum(1, np.r_[np.cumsum(s[::-1])[::-1], 0] / 11)
            r = 4.2 + ((7.95 if inlet else 4.95) - 4.2) * taper
            yield v, r, 1 if inlet else 4


def field(rng, paths):
    """Sample a lobulated tuft with clearances from the vascular pole."""
    ends = np.array([v[-1] for v, _, _ in paths[2:]])
    parent = np.vstack([v for v, _, _ in paths])
    rad = np.concatenate([r for _, r, _ in paths])
    keep = []
    axes = np.array([94.0, 93.0, 88.0])
    raw = (rng.random((80000, 3)) * 2 - 1) * axes
    x, y, z = raw.T
    radius = np.linalg.norm(raw / axes, axis=1)
    limit = (
        0.965
        + 0.045 * np.sin(0.115 * z + 0.09 * y)
        + 0.035 * np.sin(0.13 * x - 0.059 * z)
    )
    raw = raw[(radius <= limit) & ((x > -55) | (y * y + z * z > 44**2))]
    for center, size in CHAMBERS:
        raw = raw[np.linalg.norm((raw - center) / (np.asarray(size) + 9.0), axis=1) > 1]
    distances, idx = cKDTree(parent).query(raw)
    pool = raw[distances > rad[idx] + 8.7]
    # Poisson disk thinning. Greedy fill in the fixed order from rng.
    h = 14.35
    blocked = cKDTree(ends).query(pool)[0] < h
    tree = cKDTree(pool)
    for i, p in enumerate(pool):
        if blocked[i]:
            continue
        keep.append(p)
        blocked[tree.query_ball_point(p, h)] = True
    return np.vstack((ends, keep))


def network(points, rng, paths, debug=False):
    """Join neighbors with open space between separate branches."""
    ends = len(SUPPLY) + len(DRAIN)
    n = len(points)
    g = nx.Graph()
    g.add_nodes_from(range(n))
    # Include incident vessel tangents when applying the angular constraint.
    adjacent = [[] for _ in range(n)]
    for i, (v, _, _) in enumerate(paths[2:]):
        d = v[-11] - v[-1]
        adjacent[i].append(d / np.linalg.norm(d))
    major = np.vstack([v for v, _, _ in paths])
    rad = np.concatenate([r for _, r, _ in paths])
    parent = np.concatenate(
        [np.full(len(v), i - 2) for i, (v, _, _) in enumerate(paths)]
    )
    kd = cKDTree(major)
    # A second set of samples approximates the existing capillary arcs.
    occupied = np.empty((n * 54, 3))
    tail = 0
    tree = cKDTree(points)
    edges = tree.query_pairs(36, output_type="ndarray")
    edges = edges[np.lexsort((edges[:, 1], edges[:, 0]))]
    delta = points[edges[:, 0]] - points[edges[:, 1]]
    distance = np.linalg.norm(delta, axis=1)
    priority = distance * rng.uniform(0.76, 1.23, len(edges))
    priority[np.any(edges < ends, axis=1)] *= 0.86
    for ix in np.argsort(priority):
        i, j = map(int, edges[ix])
        if max(len(adjacent[i]), len(adjacent[j])) >= 3:
            continue
        diff = points[j] - points[i]
        u = diff / distance[ix]
        if any(np.dot(u, q) > 0.46 for q in adjacent[i]) or any(
            np.dot(u, q) < -0.46 for q in adjacent[j]
        ):
            continue
        # A gentle, randomly oriented arch between branch points.
        mid = 0.5 * (points[i] + points[j])
        v = rng.standard_normal(3)
        v -= v.dot(u) * u
        t = np.linspace(0, 1, 16)[:, None]
        bow = (
            np.sin(np.pi * t) * v / max(1e-8, np.linalg.norm(v)) * rng.uniform(1.1, 4.4)
        )
        p = points[i] + diff * t + bow
        p[0] = points[i]
        p[-1] = points[j]
        ds, ind = kd.query(p)
        mask = (parent[ind] != i) & (parent[ind] != j)
        if np.any(ds[mask] < rad[ind[mask]] + 5.7):
            continue
        if any(
            np.min(np.linalg.norm((p - center) / (np.array(size) + 5.0), axis=1)) < 1
            for center, size in CHAMBERS
        ):
            continue
        ds, ind = tree.query(p, k=3)
        if np.any(ds[(ind != i) & (ind != j)] < 10.0):
            continue
        # Mid-segment crossings. A contact at the same node is intentional.
        if tail:
            ds = np.sum((occupied[:tail] - mid) ** 2, axis=1)
            local = occupied[:tail][ds < (distance[ix] * 0.6 + 10) ** 2]
            nearby = (
                np.minimum(
                    np.linalg.norm(local - p[0], axis=1),
                    np.linalg.norm(local - p[-1], axis=1),
                )
                > 9.9
            )
            if np.any(
                np.sum((p[:, None, :] - local[None, nearby, :]) ** 2, axis=2) < 9.1**2
            ):
                continue
        g.add_edge(i, j, arc=p, weight=distance[ix])
        adjacent[i].append(u)
        adjacent[j].append(-u)
        occupied[tail : tail + len(p)] = p
        tail += len(p)
    # Keep only perfusable branches. Join the chambers with a temporary
    # edge and take the biconnected component containing that edge.
    for i in range(ends):
        g.add_edge(i, -1 if i < len(SUPPLY) else -2, weight=1.0)
    g.add_edge(-1, -2)
    if debug:
        print(
            "Points",
            n,
            "edges",
            g.number_of_edges(),
            "components",
            sorted(map(len, nx.connected_components(g)), reverse=True)[:10],
        )
    kept = next(
        part for part in nx.biconnected_components(g) if -1 in part and -2 in part
    )
    g = g.subgraph(kept).copy()
    g.remove_edge(-1, -2)
    if debug:
        print(
            "Retained",
            len(g),
            "cycles",
            g.number_of_edges() - len(g) + 1,
            "ends",
            [g.degree(i) if i in g else 0 for i in range(ends)],
        )
    if min(g.degree(-1), g.degree(-2)) < 7 or g.degree(-2) != 13:
        raise ValueError("Inaccessible branches")
    return g


def generate(seed=7315, debug=False):
    rng = np.random.default_rng(seed)
    paths = list(trunk())
    points = field(rng, paths)
    g = network(points, rng, paths, debug)
    return g, paths, points


def skeleton(graph, paths):
    """Attach color indices and a smooth inlet-to-outlet display coordinate."""
    da = nx.single_source_dijkstra_path_length(graph, -1)
    de = nx.single_source_dijkstra_path_length(graph, -2)
    phi = {i: 0.25 + 0.50 * da[i] / (da[i] + de[i]) for i in graph}
    for i, (v, r, tag) in enumerate(paths):
        a, b = {
            0: (0.0, 0.12),
            1: (0.12, phi.get(i - 2)),
            4: (0.88, phi.get(i - 2)),
            5: (0.88, 1.0),
        }[tag]
        yield v, r, tag, np.linspace(a, b, len(v))
    rng = np.random.default_rng(822)
    for i, j, p in sorted(graph.edges(data=True)):
        if min(i, j) < 0:
            continue
        arc = p["arc"]
        if i > j:
            i, j = j, i
        depth = np.linspace(0.0, 1.0, len(arc))
        variation = rng.uniform(-0.36, 0.36) * np.sin(np.pi * depth)
        r = 3.55 + variation + 0.15 * np.cos(4 * np.pi * depth)
        yield arc, r, 2, phi[i] + (phi[j] - phi[i]) * depth
