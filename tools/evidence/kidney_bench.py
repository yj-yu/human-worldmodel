"""Score the browser reduction against all 1,624,206 edges and an independent sparse solve."""

from __future__ import annotations

import argparse
import base64
import json
import subprocess
from pathlib import Path

import numpy as np

from . import kidney_flow as m
from . import kidney_payload as payload
from .kidney_flow import require
from .kidney_nodal import nodal
from .kidney_reduce import reduce_tree

PLAN = "d5c2d7de8b560bde1400d07d75d59968c55d3e02"
RESULT = Path(__file__).with_name("kidney_flow_results.json")
LIMITS = {
    "inflow": 0.001,
    "filtration": 0.001,
    "cv": 0.001,
    "branchOverInflow": 1e-5,
    "pressure": 0.01,
    "balance": 1e-8,
}


def conditions(t):
    ranked = t.ranking()
    for inlet in m.INLETS:
        yield {"inlet": inlet, "vessel": int(t.vessel[0]), "scale": 1.0}
        for rank in m.RANKS:
            for scale in m.SCALES:
                yield {
                    "inlet": inlet,
                    "vessel": int(t.vessel[ranked[rank]]),
                    "scale": scale,
                }


def viewer(cut, rows):
    cmd = ["node", str(Path(__file__).with_name("kidney_replay.cjs"))]
    raw = subprocess.run(
        cmd,
        input=json.dumps(rows),
        capture_output=True,
        text=True,
        check=True,
        timeout=120,
    )
    ids, *lines = raw.stdout.splitlines()
    require(np.array_equal(json.loads(ids), cut.tree.vessel), "Viewer indexing changed")
    for line in lines:
        data = json.loads(line)
        for name in ("p", "q"):
            data[name] = np.frombuffer(
                base64.b64decode(data[name], validate=True), dtype="<f8"
            )
        yield data


def score(t, cut, seen, condition, base, shunts):
    branch = int(np.flatnonzero(t.vessel == condition["vessel"])[0])
    slot = int(cut.owner[branch])
    scale = condition["scale"]
    require(cut.retained[slot] == branch, "Unretained perturbation")
    r = base.copy()
    r[branch] = m.resistance(t.radius[branch] * scale, t.length[branch])
    ref = m.solve(t, r, shunts, condition["inlet"])
    flow = ref.flow[0]
    q = ref.flow[t.tip]
    cv = q.std() / q.mean()
    affine = m.filtration(q, 1).sum()
    require(abs(q.sum() / flow - 1) < 1e-11, "Whole-network imbalance")
    cheap = m.solve(
        cut.tree, r[cut.retained], cut.outlets / m.TERMINAL, condition["inlet"]
    )
    errors = {
        "inflow": abs(seen["q"][0] / flow - 1),
        "filtration": abs(seen["filtration"] / affine - 1),
        "cv": abs(seen["cv"] / cv - 1),
        "branchOverInflow": np.max(np.abs(seen["q"] - ref.flow[cut.retained])) / flow,
        "pressure": np.max(np.abs(seen["p"] - ref.pressure[cut.retained])),
        "balance": m.balance(t, ref, shunts),
    }
    supply = []
    for share, estimate in zip((1, 0.55), seen["supply"], strict=True):
        exact = m.supply(q, share)
        supply.append(
            {
                **exact,
                "binCounts": [estimate["low"], estimate["high"]],
                "binExcess": [estimate["lossLow"], estimate["lossHigh"]],
                "excessError": abs(estimate["excess"] - exact["excess"]),
            }
        )
    return {
        **condition,
        "terminals": int(t.count[branch]),
        "local": ref.flow[branch],
        "inflow": flow,
        "filtration": affine,
        "cv": cv,
        "equalCV": seen["equalCV"],
        "loadsOnly": cheap.flow[0],
        "errors": errors,
        "supply": supply,
    }


def sparse_check(t, ref, folder):
    check = nodal(folder)
    pressure = check.pop("pressureByVessel")[t.vessel - 1]
    q = check.pop("sortedFlow")
    check["maxPressureDifference"] = np.max(np.abs(ref.pressure - pressure))
    check["maxSortedFlowDifference"] = np.max(np.abs(np.sort(ref.flow[t.tip]) - q))
    return check


def baseline(t, ref):
    q = ref.flow[t.tip]
    return {
        "inflow": ref.flow[0],
        "filtration": m.filtration(q, 1).sum(),
        "tails": m.tails(q),
        "supply": [m.supply(q, x) for x in (1, 0.55, 0.65, 0.50)],
    }


def summary(rows):
    worst = {k: max(r["errors"][k] for r in rows) for k in LIMITS}
    bounds = [b for r in rows for b in r["supply"]]
    return {
        "max": worst,
        "limits": LIMITS,
        "pass": all(worst[k] < LIMITS[k] for k in LIMITS),
        "maxBinWidth": max(b["binCounts"][1] - b["binCounts"][0] for b in bounds),
        "countOutside": sum(
            not (b["binCounts"][0] <= b["count"] <= b["binCounts"][1]) for b in bounds
        ),
        "lossOutside": sum(
            not (b["binExcess"][0] <= b["excess"] <= b["binExcess"][1]) for b in bounds
        ),
        "maxExcessError": max(b["excessError"] for b in bounds),
        "equalCVRatioRange": span(r["equalCV"] / r["cv"] for r in rows),
        "loadFlowRatioRange": span(r["loadsOnly"] / r["inflow"] for r in rows),
    }


def span(sequence):
    values = list(sequence)
    return [min(values), max(values)]


def run(folder):
    t = m.read_tree(folder)
    shunts = t.tip / m.TERMINAL
    r = m.resistance(t.radius, t.length)
    ref = m.solve(t, r, shunts)
    cut = reduce_tree(t, ref)
    meta, blob = payload.assemble(t, ref, cut)
    require(
        payload.JS.read_text() == payload.asset(meta, blob), "Different browser payload"
    )
    matrix = list(conditions(t))
    print("Scoring", len(matrix), "conditions", flush=True)
    rows = [
        score(t, cut, seen, c, r, shunts)
        for c, seen in zip(matrix, viewer(cut, matrix), strict=True)
    ]
    print("Comparing lengths and checking sparse solution", flush=True)
    chord = t.chord()
    alt = m.solve(t, m.resistance(t.radius, chord), shunts)
    return {
        "format": "hwm.kidney.test.v1",
        "plan": PLAN,
        "model": meta,
        "files": m.DIGESTS,
        "levels": len(t.levels),
        "junctionsWithShunt": int((cut.shunts > 0).sum()),
        "lessThanChord": int((t.length < 0.999 * chord).sum()),
        "sourceLength": baseline(t, ref),
        "endpointDistance": baseline(t, alt),
        # Keep Pa/mmHg at 133.322 for both unit conversions.
        "consistentInflow": m.DRIVE
        * (m.INLETS[0] - m.OUTLET)
        * m.solve(t, r, t.tip / (m.TERMINAL * m.DRIVE)).conductance[0],
        "sparse": sparse_check(t, ref, folder),
        "summary": summary(rows),
        "rows": rows,
    }


def clean(x):
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items()}
    if isinstance(x, list):
        return [clean(v) for v in x]
    if isinstance(x, float):
        return float(f"{x:.11g}")
    return x


def compare(expected, fresh, key="root"):
    if isinstance(expected, dict):
        require(expected.keys() == fresh.keys(), key)
        for k, v in expected.items():
            compare(v, fresh[k], f"{key}.{k}")
    elif isinstance(expected, list):
        for i, (row, other) in enumerate(zip(expected, fresh, strict=True)):
            compare(row, other, f"{key}.{i}")
    elif isinstance(expected, float):
        require(
            np.isclose(expected, fresh, rtol=1e-9, atol=1e-12),
            f"{key} {expected} vs {fresh}",
        )
    else:
        require(expected == fresh, key)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = clean(run(args.folder))
    if args.write:
        RESULT.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    else:
        compare(json.loads(RESULT.read_text()), result)
    print(result["summary"])
    print(result["sparse"])


if __name__ == "__main__":
    main()
