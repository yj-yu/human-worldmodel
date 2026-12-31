"""Publish the tiny connected tree, an optional supply audit and drawing coordinates."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import struct
from pathlib import Path

import numpy as np

from .kidney_flow import (
    REVISION,
    TERMINAL,
    Field,
    Tree,
    read_tree,
    require,
    resistance,
    solve,
)
from .kidney_reduce import Cut, reduce_tree

ASSETS = Path(__file__).parents[2] / "src" / "human_worldmodel" / "studio3d" / "assets"
JS = ASSETS / "hwm_kidney_data.js"
SOURCE = "10.5281/zenodo.23279552"
CREDIT = "Adapted from Yousef Javanmardi, KidneyFlowModel v1.0.0, CC BY 4.0."


def supply_packet(full: Tree, base: Field, cut: Cut):
    """An empirical distribution of outlet conductances per hidden group.

    For a single terminal, its junction shunt already gives the conductance.
    Bin the others on a log grid from 2^-24 to 2^-12. Even at the largest
    possible junction pressure difference (85), a value below 2^-24 always
    exceeds the local blood and plasma limits in the tested decomposition.
    Such flows need only a count and a sum. No interpolation across groups.
    """
    group = cut.owner[full.tip]
    scale = base.head[cut.retained]
    weight = base.flow[full.tip] / scale[group]
    require(np.all((weight > 0) & (weight < 2.0**-12)), "Invalid leaf weight")
    order = np.lexsort((weight, group))
    weight = weight[order]
    starts = np.r_[0, np.cumsum(cut.outlets)]
    out = bytearray()
    for j in np.flatnonzero(cut.outlets > 1):
        a = weight[starts[j] : starts[j + 1]]
        tiny = np.searchsorted(a, 2.0**-24)
        out.extend(struct.pack("<Hd", tiny, a[:tiny].sum()))
        code = np.floor((np.log2(a[tiny:]) + 24) * (65536 / 12))
        require((code >= 0).all() and (code < 65536).all(), "Invalid pressure bin")
        out.extend(code.astype("<u2").tobytes())
    return bytes(out)


def display_positions(points):
    """2 µm steps for the contextual layer only, in the model coordinate frame."""
    steps = np.rint((points + [5000, 1000, 2000]) / 2)
    require(np.all((steps >= 0) & (steps <= 65535)), "Position overflow")
    return steps.astype("<u2")


def display_flows(coefficients):
    """Visual log scale, clipped in deep shadow. Never used for statistics."""
    return np.clip(np.rint((np.log2(coefficients) + 32) * 2048), 0, 65535).astype("<u2")


def display_indices(t: Tree, c: Cut):
    # Additional child paths are visual only and move with their supply group.
    # Keep connectors up to the nearest simulated junction.
    take = t.radius > 50
    for s in reversed(t.levels[1:]):
        take[t.parent[s][take[s]]] = True
    take[c.retained] = False
    extra = np.flatnonzero(take)
    # One in eight actual terminal positions, systematically by source ID.
    leaf = np.flatnonzero(t.tip)
    sample = leaf[np.argsort(t.vessel[leaf])[::8]]
    return extra, sample


def display_packet(t: Tree, f: Field, c: Cut):
    extra, sample = display_indices(t, c)
    require(len(extra) + c.tree.size < 65536, "Display index overflow")
    index = np.full(t.size, -1, dtype=np.int32)
    index[c.retained] = np.arange(c.tree.size)
    index[extra] = np.arange(len(extra)) + c.tree.size
    proximal = index[t.parent[extra]]
    require(((proximal >= 0) & (proximal < index[extra])).all(), "Disconnected context")
    rows = np.empty((len(extra), 7), dtype="<u2")
    rows[:, 0] = proximal
    require(np.max(t.radius[extra]) < 6553, "Display radius overflow")
    rows[:, 1] = np.rint(t.radius[extra] * 10)
    rows[:, 2:5] = display_positions(t.xyz[extra])
    h = f.head[c.retained[c.owner[extra]]]
    rows[:, 5] = np.rint(np.clip(f.head[extra] / h, 0, 1) * 65535)
    rows[:, 6] = display_flows(f.flow[extra] / h)
    points = np.empty((len(sample), 5), dtype="<u2")
    points[:, 0] = c.owner[sample]
    points[:, 1:4] = display_positions(t.xyz[sample])
    points[:, 4] = display_flows(f.flow[sample] / f.head[c.retained[c.owner[sample]]])
    retained = np.vstack((t.origin, c.tree.xyz)).astype("<f4")
    return (
        retained.tobytes() + rows.tobytes() + points.tobytes(),
        len(extra),
        len(sample),
    )


def assemble(t: Tree, f: Field, c: Cut):
    raw = c.pack()
    supply = supply_packet(t, f, c)
    draw, paths, points = display_packet(t, f, c)
    blob = raw + supply + draw
    meta = {
        "format": "hwm.kidney.v1",
        "source": SOURCE,
        "credit": CREDIT,
        "revision": REVISION,
        "edges": t.size,
        "leaves": int(t.count[0]),
        "kept": c.tree.size,
        "paths": paths,
        "points": points,
        "coefficientBytes": len(raw),
        "supplyBytes": len(supply),
        "displayBytes": len(draw),
        "sha256": hashlib.sha256(blob).hexdigest(),
    }
    return meta, blob


def asset(meta, blob):
    """Pages defers the blob as a verified mesh. Single-file export inlines it."""
    return (
        f"// {CREDIT}\n"
        f"// {SOURCE} | Reduced network and sampled positions. See tools/evidence/KIDNEY_FLOW.md.\n"
        "(function(studio){\n'use strict';\n"
        'const KIDNEY_DATA="' + base64.b64encode(blob).decode() + '";\n'
        "studio.KidneyData = " + json.dumps(meta, separators=(",", ":")) + ";\n"
        "studio.KidneyData.sourceData = KIDNEY_DATA;\n"
        "})(globalThis.HWMStudio ||= {});\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    t = read_tree(args.folder)
    f = solve(t, resistance(t.radius, t.length), t.tip / TERMINAL)
    meta, blob = assemble(t, f, reduce_tree(t, f))
    js = asset(meta, blob)
    if args.check:
        require(JS.read_text() == js, "Stale kidney payload")
    else:
        JS.write_text(js)
    print(meta)


if __name__ == "__main__":
    main()
