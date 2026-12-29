"""A volume-filling illustration for the unresolved distal airways.

This builds an optional layer. The shipped atlas and the survey predictor are
immutable inputs to the demo. See AIRWAY.md for the separate sources of data.
"""

from __future__ import annotations
import argparse
import base64
import json
from pathlib import Path
import tempfile
import numpy as np
from scipy.spatial import cKDTree
from . import airway_routes as source
from .airway_validation import crossings, membership

FILE = source.TARGET.with_name("hwm_airway_distal_data.js")
CHECK = source.CHECK.with_name("airway_distal_check.json")


def sites(lobe, coarse, fine, network, step=7.45):
    """Jittered 3D lattice. Leave room for the existing proximal branches."""
    lo, hi = coarse[0].min(axis=0), coarse[0].max(axis=0)
    p = np.stack(
        np.meshgrid(*(np.arange(a, b, step) for a, b in zip(lo, hi, strict=True)), indexing="ij"), axis=3
    ).reshape(-1, 3)
    rng = np.random.default_rng(481516 + lobe)
    p = p + step * rng.uniform(0.11, 0.89, p.shape)
    p = p[membership(*coarse, p)]
    p = p[cKDTree(fine[0]).query(p)[0] > 2.1]
    d, j = cKDTree(network[:, 1:4]).query(p)
    p = p[d > network[j, 4] + 2.15]
    return p[membership(*fine, p)]


def unit(v):
    return v / max(1.0e-12, np.linalg.norm(v))


def roots(lobe, coarse, fine, network, labels):
    candidates = {}
    degree = np.bincount(network[1:, 0].astype(int), minlength=len(network))
    for t in np.flatnonzero(labels == lobe):
        k = t
        for i in range(18):
            if k < 0 or network[k, 4] > 4.2 or degree[k] > 1:
                break
            if i % 4 == 0:
                candidates[k] = i == 0
            k = int(network[k, 0])
    anchors = np.array(list(candidates))
    ok = targets_inside(network[anchors, 1:4], coarse, fine)
    return anchors[ok]


def targets_inside(p, coarse, fine):
    mask = membership(*coarse, p)
    mask[mask] = membership(*fine, p[mask])
    return mask


def assign(lobe, sites, coarse, fine, network, labels):
    tips = roots(lobe, coarse, fine, network, labels)
    centers = network[tips, 1:4]
    up = network[tips, 0].astype(int)
    older = network[up, 0].astype(int)
    direction = centers - network[older, 1:4]
    offset = sites[:, None, :] - centers[None, :, :]
    d = np.linalg.norm(offset, axis=2)
    align = np.sum(offset * direction[None, :, :], axis=-1) / (d * np.linalg.norm(direction, axis=1))
    base = (labels[tips] < 0) * 5.8
    loss = d * (1.12 - 0.25 * align) + np.maximum(0, -0.22 - align) * 32 + base
    take = loss.argmin(axis=1)
    # Give each reference terminal first choice of at least one viable site.
    assigned = set()
    for i in np.where(labels[tips] >= 0)[0]:
        for k in np.argsort(loss[:, i]):
            if align[k, i] < -0.28 or loss[k, i] > 24 or k in assigned:
                continue
            take[k] = i
            assigned.add(k)
            break
    for i in range(len(tips)):
        use = (take == i) & (d[:, i] <= 60) & (align[:, i] > -0.57)
        yield tips[i], unit(centers[i] - network[up[i], 1:4]), sites[use]


def split(targets, start, forward):
    # Bisect the target cloud in the plane transverse to the incoming branch.
    rel = targets - start
    side = rel - (rel @ forward)[:, None] * forward
    side -= side.mean(axis=0)
    cov = side.T @ side
    axis = np.linalg.eigh(cov)[1][:, -1]
    if axis[np.argmax(np.abs(axis))] < 0:
        axis = -axis
    score = side @ axis
    k = len(targets)
    m = int(np.clip(np.count_nonzero(score <= 0), max(1, k // 4), min(k - 1, k - k // 4)))
    ix = np.argsort(score, kind="stable")
    return targets[ix[:m]], targets[ix[m:]]


def grow(lobe, targets, coarse, fine, network, labels):
    rows = []

    def extend(parent, origin, v, points, depth):
        n = len(points)
        if n == 0 or depth > 14:
            return
        avg = points.mean(axis=0) - origin
        aim = unit(avg)
        steer = aim @ v
        if steer < -0.57:
            # Remove backward targets without creating a kink along the parent.
            delta = points - origin
            valid = delta @ v > -0.42 * np.linalg.norm(delta, axis=1)
            if not np.any(valid):
                return
            points = points[valid]
            n = len(points)
            avg = points.mean(axis=0) - origin
            aim = unit(avg)
        size = np.linalg.norm(avg)
        if n == 1 and size < 1.7:
            return
        direction = unit(aim + 0.48 * v)
        dot = direction @ v
        if dot < 0.16:
            tangent = unit(direction - v * dot)
            direction = unit(tangent + 0.164 * v)
        step = min(14, max(1.55, size * (0.89 if n == 1 else 0.44)))
        node = origin + step * direction
        idx = len(rows)
        rows.append((parent, *node, n, depth))
        if n > 1:
            for branch in split(points, node, direction):
                extend(idx, node, direction, branch, depth + 1)

    for terminal, v, points in assign(lobe, targets, coarse, fine, network, labels):
        if len(points) == 0:
            continue
        # Negative parents denote attachment to an existing reference path.
        extend(-1 - terminal, network[terminal, 1:4], v, points, 1)
    return np.array(rows)


def prune(nodes, coarse, fine, network):
    ids = nodes[:, 0].astype(int)
    base = network[:, :4].copy()
    base[:, 0] = -1
    graph = nodes[:, :4].copy()
    graph[:, 0] = np.where(ids < 0, -1 - ids, len(base) + ids)
    lines = np.vstack([base, graph])
    bad = set()
    for model in (coarse, fine):
        hits = {int(j) - len(base) for j, _ in crossings(lines, *model)}
        bad.update(hits)

    keep = np.ones(len(nodes), bool)
    for i, j in enumerate(ids):
        keep[i] = (i not in bad) and (j < 0 or keep[j])
    result = nodes[keep].copy()
    j = ids[keep]
    result[:, 0] = np.where(j < 0, j, np.cumsum(keep)[np.maximum(j, 0)] - 1)
    return result


def serve(rows, lobe, coarse, fine, network, labels):
    # If a terminal sits directly against a fissure, a straight path to
    # its assigned sites may not fit. Search for a short fan still inside.
    missing = np.setdiff1d(np.flatnonzero(labels == lobe), -rows[rows[:, 0] < 0, 0] - 1)
    if len(missing) == 0:
        return rows
    out = rows.tolist()
    angles = np.arange(384) * np.pi * (3 - 5**0.5)
    h = 1 - (2 * np.arange(len(angles)) + 1) / len(angles)
    g = np.sqrt(1 - h * h)
    spiral = np.column_stack([g * np.cos(angles), g * np.sin(angles), h])
    surface = cKDTree(fine[0])
    for tip in missing:
        start = network[tip, 1:4]
        ancestor = network[int(network[tip, 0]), 1:4]
        v = unit(start - ancestor)
        axis = []
        pivots = start + spiral * 4.0
        viable = spiral @ v > 0.23
        viable &= targets_inside(pivots, coarse, fine)
        viable &= targets_inside((pivots + start) * 0.5, coarse, fine)
        order = np.argsort(-(np.minimum(3.0, surface.query(pivots)[0]) * 0.24 + spiral @ v))
        idx = next((j for j in order if viable[j]), None)
        if idx is None:
            continue
        direction = spiral[idx]
        par = len(out)
        node = pivots[idx]
        out.append((-1 - tip, *node, 2, 1))
        ends = node + spiral * 3.3
        use = (spiral @ direction > 0.34) & (spiral @ direction < 0.89)
        use &= targets_inside(ends, coarse, fine)
        use &= targets_inside(0.5 * (ends + node), coarse, fine)
        for j in np.argsort(-surface.query(ends)[0]):
            if use[j] and all(spiral[j] @ e < 0.38 for e in axis):
                out.append((par, *ends[j], 1, 2))
                axis.append(spiral[j])
                if len(axis) == 2:
                    break
    return prune(np.array(out).round(2), coarse, fine, network)


def packed(lines, offset):
    table = np.empty((len(lines), 4))
    parents = lines[:, 0]
    table[:, 0] = np.where(parents < 0, -1 - parents, parents + offset)
    table[:, 1:] = (lines[:, 1:4] - np.array([0, source.OFFSET, 0])) * 100
    if np.abs(table).max() >= 32768 or not np.isfinite(table).all():
        raise ValueError("Outside encoding bounds")
    return np.rint(table).astype("<i2").tobytes()


def verify(codes, offset, lobe, coarse, fine, network, labels):
    table = np.frombuffer(codes, dtype="<i2").astype(float).reshape(-1, 4)
    ids = table[:, 0].astype(int)
    if (ids < 0).any() or (np.arange(len(ids)) + offset <= ids).any():
        raise ValueError("Cyclic extension")
    hit = ids < len(network)
    seeds = ids[hit]
    if np.any((~hit) & (ids < offset)) or len(seeds) != len(np.unique(seeds)):
        raise ValueError("Cross-lobe attachment")
    if not np.isin(np.flatnonzero(labels == lobe), seeds).all():
        raise ValueError("Original endpoint missing")
    v = table[:, 1:4] * 0.01
    v[:, 1] += source.OFFSET
    parent = (ids - offset).clip(min=0)
    p = v[parent]
    p[hit] = network[seeds, 1:4]
    d = v - p
    length = np.linalg.norm(d, axis=1)
    unit = d / length[:, None]
    before = unit[parent]
    before[hit] = p[hit] - network[network[seeds, 0].astype(int), 1:4]
    before /= np.linalg.norm(before, axis=1)[:, None]
    angle = np.rad2deg(np.arccos(np.clip((before * unit).sum(axis=1), -1, 1)))
    if not np.isfinite(angle).all() or np.max(angle) >= 90:
        raise ValueError("Reversed branch")
    # Validate all sides again after removal of crossings and serialization.
    ids[~hit] += len(network) - offset
    links = np.column_stack([ids, v])
    base = network[:, :4].copy()
    base[:, 0] = -1
    paths = np.vstack([base, links])
    if not targets_inside(base[seeds, 1:], coarse, fine).all() or not targets_inside(v, coarse, fine).all():
        raise ValueError("Center outside assigned lobe")
    if any(crossings(paths, *layer) for layer in (coarse, fine)):
        raise ValueError("Segment exits a lobe")
    tips = np.setdiff1d(np.arange(len(v)), parent[~hit])
    return dict(
        segments=len(v),
        tips=len(tips),
        connections=len(seeds),
        startsAtReferenceTips=int(np.sum(labels[seeds] == lobe)),
        boundaryCrossings=0,
        longestMM=round(float(length.max()), 4),
        medianAngle=round(float(np.median(angle)), 4),
        largestAngle=round(float(np.max(angle)), 4),
    )


def build(tmp):
    read = source.export(tmp)
    data = json.loads(source.TARGET.read_text().split("Object.freeze(")[1].removesuffix(");\n"))
    network, labels = source.decode(data["tree"])
    pieces = []
    summaries = []
    offset = len(network)
    for i in range(5):
        coarse, fine = read(i), read(i, "batch")
        targets = sites(i, coarse, fine, network)
        rows = grow(i, targets, coarse, fine, network, labels).round(2)
        valid = serve(prune(rows, coarse, fine, network), i, coarse, fine, network, labels)
        code = packed(valid, offset)
        summaries.append(verify(code, offset, i, coarse, fine, network, labels))
        pieces.append(code)
        offset += len(valid)
    asset = dict(
        source=source.SOURCE,
        y=source.OFFSET,
        parents=len(network),
        sizes=[record["segments"] for record in summaries],
        tree=base64.b64encode(b"".join(pieces)).decode("ascii"),
    )
    out = {
        CHECK: json.dumps(summaries, indent=2) + "\n",
        FILE: "// " + source.SOURCE + ". Synthetic fine branches in the reference lobe volumes.\n"
        "// Generated by tools/atlas/airway_distal.py. These branches are not in the atlas.\n"
        "globalThis.HWMStudio.AirwayDistalData = Object.freeze("
        + json.dumps(asset, ensure_ascii=False, separators=(",", ":"))
        + ");\n",
    }
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        out = build(Path(tmp))
    for file, text in out.items():
        if args.write:
            file.write_text(text, encoding="utf8")
        elif file.read_text(encoding="utf8") != text:
            raise SystemExit("Distal airway drift " + file.name)
    print(out[CHECK])


if __name__ == "__main__":
    main()
