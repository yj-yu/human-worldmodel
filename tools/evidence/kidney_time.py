"""Arrival clock for the explicit arteries and conditional time distributions."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
from pathlib import Path

import numpy as np

from . import kidney_flow as m
from . import kidney_payload as data
from .kidney_flow import require
from .kidney_reduce import reduce_tree

JS = data.ASSETS / "hwm_kidney_time_data.js"
PLAN = "4f4b08551ece335fef4e8d55e6fb5dd83b3264e1"
ATOMS = 64


def volumes(radius, length):
    """Input µm, output mL. The terminal load has no modeled length."""
    return np.pi * radius**2 * length * 1e-12


def path_sums(t, seconds):
    acc = seconds.copy()
    for s in t.levels[1:]:
        acc[s] += acc[t.parent[s]]
    return acc


def quantiles(times, weights, probabilities):
    order = np.argsort(times, kind="stable")
    cum = np.cumsum(weights[order])
    indices = np.searchsorted(cum, cum[-1] * np.asarray(probabilities))
    return times[order[indices]]


def compress(t, f, c):
    """Store moments separately. Never use a tail sample to predict the mean."""
    v = volumes(t.radius, t.length)
    # Skip explicit segments, even when a group is adjacent to the inlet.
    v[c.retained] = 0
    hidden = np.bincount(c.owner, weights=v, minlength=c.tree.size)
    relative = path_sums(t, 60 * v / f.flow) * f.head[c.retained[c.owner]]
    tips = np.flatnonzero(t.tip)
    tips = tips[np.argsort(c.owner[tips], kind="stable")]
    offsets = np.r_[0, np.cumsum(c.outlets)]
    midpoints = (np.arange(ATOMS) + 0.5) / ATOMS
    chunks = []
    for i in np.flatnonzero(c.outlets):
        e = tips[offsets[i] : offsets[i + 1]]
        chunks.append(
            relative[e] if len(e) == 1 else quantiles(relative[e], f.flow[e], midpoints)
        )
    atoms = np.concatenate(chunks)
    require(np.isfinite(atoms).all() and np.min(atoms) > 0, "Invalid delay")
    # Only the drawing aids use coarse log codes. No tail clipping.
    extra, sample = data.display_indices(t, c)
    visible = np.rint((np.log2(relative[np.r_[extra, sample]]) + 40) * 256)
    require(np.min(visible) >= 0 and np.max(visible) < 65536, "Time display overflow")
    return hidden, atoms, visible


def assemble(t, f, c):
    hidden, atoms, visible = compress(t, f, c)
    raw = hidden.astype("<f8").tobytes() + np.log2(atoms).astype("<f4").tobytes()
    blob = raw + visible.astype("<u2").tobytes()
    meta = {
        "format": "hwm.kidney.time.v1",
        "atoms": ATOMS,
        "entries": len(atoms),
        "source": data.SOURCE,
        "revision": m.REVISION,
        "plan": PLAN,
        "modelBytes": len(raw),
        "displayBytes": len(blob) - len(raw),
        "sha256": hashlib.sha256(blob).hexdigest(),
    }
    return meta, blob


def asset(meta, blob):
    return (
        f"// {data.CREDIT}\n"
        f"// {data.SOURCE} | Derived ideal transit times. See tools/evidence/KIDNEY_ARRIVAL.md.\n"
        "(function(studio){\n'use strict';\n"
        'const KIDNEY_CLOCK="' + base64.b64encode(blob).decode() + '";\n'
        "studio.KidneyTimeData = " + json.dumps(meta, separators=(",", ":")) + ";\n"
        "studio.KidneyTimeData.sourceData = KIDNEY_CLOCK;\n"
        "})(globalThis.HWMStudio ||= {});\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    t = m.read_tree(args.folder)
    f = m.solve(t, m.resistance(t.radius, t.length), t.tip / m.TERMINAL)
    meta, blob = assemble(t, f, reduce_tree(t, f))
    text = asset(meta, blob)
    if args.check:
        require(JS.read_text() == text, "Stale arrival data")
    else:
        JS.write_text(text)
    print(meta)


if __name__ == "__main__":
    main()
