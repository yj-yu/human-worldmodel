"""Test the exploratory dyadic tail code on the locked arrival grid."""

import argparse
import json
from pathlib import Path

import numpy as np

from . import kidney_bench as b
from . import kidney_flow as m
from . import kidney_late as late
from . import kidney_time_bench as a
from .kidney_flow import require
from .kidney_reduce import reduce_tree

RESULT = Path(__file__).with_name("kidney_late_results.json")


def run(folder):
    t = m.read_tree(folder)
    shunts = t.tip / m.TERMINAL
    r0 = m.resistance(t.radius, t.length)
    f = m.solve(t, r0, shunts)
    meta, blob = late.assemble(t, f, reduce_tree(t, f))
    require(late.JS.read_text() == late.asset(meta, blob), "Rebuild late data")
    cases = list(b.conditions(t))
    new = a.replay(a.GRID, cases, late=True)
    rows = []
    for j, (trial, v) in enumerate(zip(cases, new, strict=True)):
        i = int(np.flatnonzero(t.vessel == trial["vessel"])[0])
        radius = t.radius.copy()
        radius[i] *= trial["scale"]
        r = r0.copy()
        r[i] = m.resistance(radius[i], t.length[i])
        field = m.solve(t, r, shunts, trial["inlet"])
        _, curve, truth = a.reference(t, field, radius, t.length)
        delta = np.abs(curve - v["cumulative"])
        remaining = np.array(truth["remaining"][-3:])
        estimated = 1 - np.array(v["at"][-3:])
        bound = np.minimum(1 / 128, np.maximum(1 - curve, 0) / 16 + 2**-29)
        rows.append(
            {
                **trial,
                "worst": delta.max(),
                "worstAt": a.GRID[delta.argmax()],
                "ratioToLimit": np.max(delta / bound),
                "medianError": abs(v["median"] / truth["flowQuantiles"][1] - 1),
                "median": v["median"],
                "meanError": abs(v["mean"] / truth["mean"] - 1),
                "remaining": remaining.tolist(),
                "estimated": estimated.tolist(),
                "relativeError": np.abs(estimated / remaining - 1).tolist(),
            }
        )
        if j % 22 == 0:
            print("Replaying", trial["inlet"], "mmHg", flush=True)
    return {
        "format": "hwm.kidney.late.test.v1",
        "model": meta,
        "windows": list(a.AT[-3:]),
        "max": {
            k: max(x[k] for x in rows)
            for k in ("meanError", "medianError", "worst", "ratioToLimit")
        },
        "maxRelativeError": np.max([x["relativeError"] for x in rows], axis=0).tolist(),
        "rows": rows,
    }


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    arg.add_argument("folder", type=Path)
    group = arg.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = arg.parse_args()
    out = b.clean(run(args.folder))
    if args.write:
        RESULT.write_text(json.dumps(out, indent=2, allow_nan=False) + "\n")
    else:
        b.compare(json.loads(RESULT.read_text()), out)
    print(out["max"])
    print(out["maxRelativeError"])
    print(out["rows"][0])


if __name__ == "__main__":
    main()
