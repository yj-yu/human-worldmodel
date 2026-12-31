"""Cut the tree at retained junctions, preserving conductance and flow dispersion."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .kidney_flow import N_SHOW, Field, Tree, levels, require

# Little-endian records, no padding. Store mean-flow weights separately
# from display coordinates so geometry quantization cannot change physics.
COEFFICIENTS = np.dtype(
    [
        ("id", "<u4"),
        ("parent", "<u2"),
        ("outlets", "<u4"),
        ("radius", "<f4"),
        ("length", "<f4"),
        ("conductance", "<f4"),
        ("squares", "<f4"),
    ]
)


@dataclass
class Cut:
    tree: Tree
    retained: np.ndarray
    owner: np.ndarray
    shunts: np.ndarray
    squares: np.ndarray
    outlets: np.ndarray

    def cv(self, field: Field, *, equal=False):
        q = field.head * self.shunts
        weights = self.squares if not equal else 1 / np.maximum(1, self.outlets)
        # The group weights sum squared relative shares of individual flows.
        # Equal assignment is the minimum possible sum for a group of size n.
        relative = q / field.flow[0]
        return float(
            np.sqrt(max(0, self.outlets.sum() * np.sum(relative**2 * weights) - 1))
        )

    def pack(self):
        t = self.tree
        require(t.size < 65536, "Index overflow")
        a = np.empty(t.size, dtype=COEFFICIENTS)
        a["id"] = t.vessel
        a["parent"] = t.parent + 1
        a["outlets"] = self.outlets
        a["radius"] = t.radius
        a["length"] = t.length
        a["conductance"] = self.shunts
        a["squares"] = self.squares
        require(
            ((a["conductance"] > 0) == (a["outlets"] > 0)).all(),
            "Conductance out of range",
        )
        return a.tobytes()

    def rounded(self):
        """Replay rounded coefficients stored in the actual browser records."""
        a = np.frombuffer(self.pack(), dtype=COEFFICIENTS)
        t = self.tree
        parent = a["parent"].astype(np.int32) - 1
        small = Tree(
            parent,
            a["id"].astype(np.int32),
            t.origin,
            t.xyz,
            a["radius"].astype(float),
            a["length"].astype(float),
            t.count,
            t.levels,
        )
        return Cut(
            small,
            self.retained,
            self.owner,
            a["conductance"].astype(float),
            a["squares"].astype(float),
            a["outlets"].astype(np.int32),
        )


def reduce_tree(t: Tree, f: Field, size=N_SHOW):
    """A leaf belongs to the deepest retained junction on its path.

    All unretained outlets share a common reference pressure. Their relative
    flow shares *within* that group therefore remain fixed when a retained
    resistance changes. Never fit against perturbation results.
    """
    require(0 < size <= np.count_nonzero(~t.tip), "Only internal vessels are eligible")
    retained = np.sort(t.ranking()[:size])
    owner = np.full(t.size, -1, dtype=np.int32)
    owner[retained] = np.arange(size)
    parent = np.r_[-1, owner[t.parent[retained[1:]]]].astype(np.int32)
    require(retained[0] == 0 and (parent[1:] >= 0).all(), "Disconnected cut")
    depth = np.zeros(t.size, dtype=np.int32)
    for d, s in enumerate(t.levels[1:], 1):
        depth[s] = d
        miss = owner[s] < 0
        owner[s][miss] = owner[t.parent[s][miss]]
    small = Tree(
        parent,
        t.vessel[retained],
        t.origin,
        t.xyz[retained],
        t.radius[retained],
        t.length[retained],
        t.count[retained],
        levels(depth[retained]),
    )

    group = owner[t.tip]
    outlets = np.bincount(group, minlength=size)
    terminal_flow = f.flow[t.tip]
    totals = np.bincount(group, weights=terminal_flow, minlength=size)
    shares = terminal_flow / totals[group]
    squares = np.bincount(group, weights=shares**2, minlength=size)
    g = totals / f.head[retained]
    require(
        np.all(np.isfinite(g)) and np.all(squares <= 1 + 1e-12), "Malformed reduction"
    )
    require(
        outlets.sum() == t.count[0] and np.all(small.count >= outlets),
        "Bad outlet count",
    )
    return Cut(small, retained, owner, g, squares, outlets)
