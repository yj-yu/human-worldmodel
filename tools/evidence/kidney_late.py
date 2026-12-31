"""Exploratory refinement for the last eighth of each conditional arrival CDF."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
from pathlib import Path

import numpy as np

from . import kidney_flow as m
from . import kidney_time as k
from .kidney_flow import require
from .kidney_reduce import reduce_tree

DESIGN = "d40c4b3b06104b5d9ba59b551d978f57463148c8"
JS = k.data.ASSETS / "hwm_kidney_late_data.js"


def tail():
    # Remaining fractions 1/8 .. 2^-28 with 8 bands per halving.
    survival = np.concatenate(
        [2.0 ** (-i) * (1 - np.arange(8) / 16) for i in range(3, 28)]
    )
    return 1 - np.r_[survival, 2.0**-28, 0.0]


def assemble(t, f, cut):
    cells = tail()
    probability = (cells[:-1] + cells[1:]) * 0.5
    v = k.volumes(t.radius, t.length)
    v[cut.retained] = 0
    relative = k.path_sums(t, 60 * v / f.flow) * f.head[cut.retained[cut.owner]]
    leaf = np.flatnonzero(t.tip)
    order = leaf[np.argsort(cut.owner[leaf], kind="stable")]
    offsets = np.r_[0, np.cumsum(cut.outlets)]
    rows = np.empty(len(probability), dtype=[("to", "u1"), ("log", "<f4")])
    data = bytearray()
    size = 0
    for i in np.flatnonzero(cut.outlets > 1):
        e = order[offsets[i] : offsets[i + 1]]
        values = k.quantiles(relative[e], f.flow[e], probability)
        end = np.r_[np.flatnonzero(np.diff(values)) + 1, len(values)]
        n = len(end)
        size += n
        rows["to"][:n] = end
        rows["log"][:n] = np.log2(values[end - 1])
        data.append(n)
        data.extend(rows[:n].tobytes())
    meta = {
        "format": "hwm.kidney.late.v1",
        "entries": size,
        "source": k.data.SOURCE,
        "revision": m.REVISION,
        "design": DESIGN,
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
    }
    return meta, bytes(data)


def asset(meta, blob):
    return (
        f"// {k.data.CREDIT}\n"
        f"// {k.data.SOURCE} | Late arrival refinement. See tools/evidence/KIDNEY_ARRIVAL.md.\n"
        "(function(studio){\n'use strict';\n"
        'const KIDNEY_LATE="' + base64.b64encode(blob).decode() + '";\n'
        "studio.KidneyLateData = " + json.dumps(meta, separators=(",", ":")) + ";\n"
        "studio.KidneyLateData.sourceData = KIDNEY_LATE;\n"
        "})(globalThis.HWMStudio ||= {});\n"
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    t = m.read_tree(args.folder)
    f = m.solve(t, m.resistance(t.radius, t.length), t.tip / m.TERMINAL)
    meta, blob = assemble(t, f, reduce_tree(t, f))
    if args.check:
        require(JS.read_text() == asset(meta, blob), "Stale late arrival data")
    else:
        JS.write_text(asset(meta, blob))
    print(meta)


if __name__ == "__main__":
    main()
