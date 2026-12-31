"""Steady flow on a directed tree. NumPy only, no upstream executable code."""

from __future__ import annotations

import hashlib
import itertools
from dataclasses import dataclass
from pathlib import Path

import numpy as np

REVISION = "1f365ab29d97859990215c000b24bfef38b87af7"
DIGESTS = {
    "Nodes.txt": "560cd75ada300c85f4be9a8af90594bcb2e6b7b6caa0822b7d474241b69a05ae",
    "Elements.txt": "f378035789940dd1ef9a10951f1195b8341339fd33a05c954b9e0ea32e84d1ce",
}
N_EDGES, N_LEAVES = 1_624_206, 813_926
N_SHOW = 16_384
RANKS = (0, 1, 2, 15, 255, 4095, N_SHOW - 1)
INLETS = (115, 85, 135)
SCALES = (0.3, 0.6, 1.3)
OUTLET = 50.0
TERMINAL = 5000.0
KF = 27.5e-6
PA = 133.322
RESISTANCE_UNIT = 8e9
# Match both conversion constants of the release, including their rounding.
DRIVE = PA * 6e7 / RESISTANCE_UNIT


def load_table(folder: Path, name: str) -> np.ndarray:
    """Read only the two tabulations from KidneyFlowModel v1.0.0 (CC BY 4.0)."""
    with (folder / name).open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != DIGESTS[name]:
            raise ValueError(f"Digest mismatch in {name}")
        file.seek(0)
        return np.loadtxt(file, delimiter=",")


def require(valid, reason):
    if not valid:
        raise ValueError(reason)


@dataclass
class Tree:
    """Edge-indexed arrays, parents first. xyz is the *distal* coordinate."""

    parent: np.ndarray
    vessel: np.ndarray
    origin: np.ndarray
    xyz: np.ndarray
    radius: np.ndarray
    length: np.ndarray
    count: np.ndarray
    levels: tuple[slice, ...]

    @property
    def size(self):
        return len(self.parent)

    @property
    def tip(self):
        return self.count == 1

    def chord(self):
        proximal = self.xyz[self.parent]
        proximal[0] = self.origin
        return np.linalg.norm(self.xyz - proximal, axis=1)

    def ranking(self):
        return np.lexsort((self.vessel, -self.count))


def levels(depth):
    starts = np.r_[0, np.flatnonzero(np.diff(depth)) + 1, len(depth)]
    return tuple(slice(a, b) for a, b in itertools.pairwise(starts))


def orient(nodes, segments):
    """Verify a single tree and derive a topological order independent of file order."""
    n = len(segments)
    require(
        n > 0 and nodes.shape == (n + 1, 3) and segments.shape == (n, 4),
        "Bad dimensions",
    )
    require(np.isfinite(nodes).all() and np.isfinite(segments).all(), "Nonfinite input")
    links = segments[:, :2]
    require(
        (links >= 1).all()
        and (links <= n + 1).all()
        and (np.floor(links) == links).all(),
        "Bad indices",
    )
    require(
        (segments[:, 2] > 0.55).all() and (segments[:, 3] > 0).all(),
        "Bad caliber or length",
    )
    u, v = links.astype(np.int32).T - 1
    degree = np.bincount(u, minlength=n + 1)
    incoming = np.bincount(v, minlength=n + 1)
    roots = np.flatnonzero(incoming == 0)
    require(len(roots) == 1 and incoming.max() == 1, "Non-unique root or parent")
    require(
        degree[roots[0]] == 1 and (degree == 1).sum() == 1,
        "Expected one trunk and branching internal nodes",
    )
    children = np.argsort(u, kind="stable")
    start = np.r_[0, np.cumsum(degree)]
    frontier = roots
    blocks = []
    # Traverse by generation so the hydraulic recursions can be vectorized.
    while len(frontier):
        sizes = degree[frontier]
        parents = frontier[sizes > 0]
        if not len(parents):
            break
        slots = np.arange(int(sizes.max()))
        links = start[parents, None] + slots
        block = children[links[slots < degree[parents, None]]]
        blocks.append(block)
        frontier = v[block]
    order = np.concatenate(blocks)
    require(len(order) == n, "Unreachable edges or disconnected cycle")
    index = np.full(n + 1, -1, dtype=np.int32)
    index[v[order]] = np.arange(n)
    parent = index[u[order]]
    distal = v[order]
    count = (degree[distal] == 0).astype(np.int32)
    spans = np.cumsum([0] + [len(b) for b in blocks])
    bands = tuple(slice(a, b) for a, b in itertools.pairwise(spans))
    for part in reversed(bands[1:]):
        np.add.at(count, parent[part], count[part])
    require(
        (parent[1:] >= 0).all() and (parent < np.arange(n)).all(), "Invalid traversal"
    )
    return Tree(
        parent,
        order.astype(np.int32) + 1,
        nodes[roots[0]],
        nodes[distal],
        segments[order, 2],
        segments[order, 3],
        count,
        bands,
    )


def read_tree(folder: Path):
    t = orient(load_table(folder, "Nodes.txt"), load_table(folder, "Elements.txt"))
    require(
        t.size == N_EDGES and t.count[0] == N_LEAVES and t.tip.sum() == N_LEAVES,
        "Unexpected topology",
    )
    return t


def resistance(radius, length):
    """R in release mmHg min/mL units. Inputs in µm."""
    d = radius * 2
    factor = (d / (d - 1.1)) ** 2
    viscous = 6 * np.exp(-0.085 * d) + 2.2 - 2.44 * np.exp(-0.06 * d**0.645)
    eta = 0.001 * (1 + viscous * factor) * factor
    return 8 * eta * length * 1e-6 / (np.pi * (radius * 1e-6) ** 4) / RESISTANCE_UNIT


def filtration(flow, n):
    """The *uncapped* affine sum with identical kf and terminal load."""
    return KF * (0.5 * TERMINAL * flow + (OUTLET - 15 - 34.75) * n)


@dataclass
class Field:
    flow: np.ndarray
    head: np.ndarray
    conductance: np.ndarray

    @property
    def pressure(self):
        return OUTLET + self.head / DRIVE


def solve(t: Tree, series, shunts, inlet=115.0):
    """Sweep toward the root for admittance and away from it for pressure.

    A shunt connects the distal end of an edge to the fixed outlet. On the
    full tree its conductance is 1 / TERMINAL on tips only. On a smaller tree
    every junction can have a shunt representing all omitted daughter trees.
    """
    require(np.isfinite(inlet) and inlet > OUTLET, "Inlet must exceed outlet")
    require(np.isfinite(series).all() and (series > 0).all(), "Bad resistance")
    require(np.isfinite(shunts).all() and (shunts >= 0).all(), "Bad load")
    load = np.array(shunts, dtype=np.float64, copy=True)
    g = np.empty(t.size)
    for s in reversed(t.levels):
        g[s] = load[s] / (1 + series[s] * load[s])
        if s.start:
            np.add.at(load, t.parent[s], g[s])
    require((g > 0).all(), "Unloaded subtree")
    q = np.empty_like(g)
    h = np.empty_like(g)
    q[0] = (inlet - OUTLET) * DRIVE * g[0]
    h[0] = q[0] / load[0]
    for s in t.levels[1:]:
        q[s] = h[t.parent[s]] * g[s]
        h[s] = q[s] / load[s]
    return Field(q, h, g)


def balance(t: Tree, f: Field, shunts):
    residual = f.flow - shunts * f.head
    np.subtract.at(residual, t.parent[1:], f.flow[1:])
    return np.abs(residual).max() / f.flow[0]


def supply(q, fraction):
    """Test a local interpretation and a feasibility cap, not a new GFR law."""
    f = filtration(q, 1)
    extra = f - fraction * q
    exceeded = extra > 0
    excess = np.sum(extra[exceeded])
    return {
        "share": fraction,
        "count": int(exceeded.sum()),
        "excess": float(excess),
        "bounded": float(f.sum() - excess),
        "wholeBelow": bool(f.sum() < q.sum() * fraction),
    }


def tails(q):
    a = np.sort(q)
    k = len(q) // 10
    require(k > 0, "Tails require ten or more outlets")
    return {
        "n": k,
        "low": float(a[:k].sum() / a.sum()),
        "high": float(a[-k:].sum() / a.sum()),
        "nL_per_min": (
            np.percentile(a, [0, 1, 10, 25, 50, 75, 90, 99, 100]) * 1e6
        ).tolist(),
        "cv": float(a.std() / a.mean()),
    }
