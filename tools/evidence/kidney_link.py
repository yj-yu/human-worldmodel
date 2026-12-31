"""Conserved cycle-mean flow with one altered renal load. Reference and replay."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from . import kidney_flow as m
from .kidney_bench import clean, compare
from .kidney_flow import require

PLAN = "b9a383551eea8fffc897e90d72a1c91eaf8652bc"
RESULT = Path(__file__).with_name("kidney_link_results.json")
STATES = [[4000, 0, 0], [5040, 0, 0], [10000, 0.651456, 0.5], [18000, 0.651456, 5 / 18]]
IDS = (1, 3, 2, 5, 195, 219304, 45287)
CUTS = [
    [5, 6, 15, 20],
    [7, 21],
    [26, 29, 34, 40],
    [36, 38],
    [45, 51],
    [44, 50],
    [36],
    [38],
]
NAMES = ["head_neck", "arms", "trunk", "renal", "pelvis", "legs", "left", "right"]


def changes():
    return [{"vessel": 1, "scale": 1}] + [
        {"vessel": v, "scale": x} for v in IDS for x in (0.3, 0.6, 1.3)
    ]


def replay(states, params):
    run = subprocess.run(
        ["node", str(Path(__file__).with_suffix(".cjs"))],
        text=True,
        input=json.dumps({"states": states, "changes": params}),
        stdout=subprocess.PIPE,
        check=True,
        timeout=120,
    )
    return json.loads(run.stdout)


def nodal(circuit, site, ratio):
    """Direct incidence equations on 56 nodes, resistances in mmHg s/mL.

    The anchored terminal loads supply the ground connections. Node 0 has
    prescribed flow, no prescribed pressure. The two parallel exercise
    loads shunt at junctions 44 and 50 and are independent of renal site.
    """
    edges = circuit["branches"]
    n = len(edges) + 1
    require(0 < site < n and ratio > 0, "terminal load")
    incidence = np.zeros((n - 1, n))
    g = np.empty(n - 1)
    shunt = np.zeros(n)
    for i, b in enumerate(edges):
        require(b["id"] == i + 1 and 0 <= b["parent"] <= i, "connection")
        incidence[i, b["parent"]] = 1
        incidence[i, i + 1] = -1
        g[i] = 1 / b["R"]
        if b["load"] > 0:
            shunt[i + 1] = 1 / b["load"]
    require(shunt[site] > 0, "must be a loaded branch")
    shunt[site] /= ratio
    shunt[[44, 50]] += circuit["legG"]
    matrix = incidence.T @ (g[:, None] * incidence) + np.diag(shunt)
    rhs = np.zeros(n)
    rhs[0] = circuit["output"] / 60
    pressure = np.linalg.solve(matrix, rhs)
    flow = 60 * g * (incidence @ pressure)
    require((flow > 0).all() and (pressure > 0).all(), "nonpositive pressure or flow")
    require(
        abs(float(60 * pressure @ shunt) - circuit["output"]) < 1e-5, "nodal balance"
    )
    return np.array([flow[np.array(row) - 1].sum() for row in CUTS])


def organtree(folder, params):
    t = m.read_tree(folder)
    r = m.resistance(t.radius, t.length)
    shunts = t.tip / m.TERMINAL
    values = []
    for c in params:
        i = int(np.flatnonzero(t.vessel == c["vessel"])[0])
        changed = r.copy()
        changed[i] = m.resistance(t.radius[i] * c["scale"], t.length[i])
        f = m.solve(t, changed, shunts)
        values.append(float(f.flow[0]))
    return values


def assess(circuit, side, k, full):
    site = (36, 38)[side]
    i, j = 6 + side, 7 - side
    info = circuit["sides"][side]
    est = info["estimated"][k]
    before = nodal(circuit, site, 1.0)
    ratio = full[0] / full[k]
    after = nodal(circuit, site, ratio)
    initial = 50 + 65 * before[i] / full[0]
    inlet = 50 + 65 * after[i] / full[k]
    supported = 85 <= inlet <= 135
    require(supported == est["supported"], "support decision")
    require((est["flow"] is not None) == supported, "unsupported flow")
    r = circuit["branches"][site - 1]["load"]
    alt_ratio = 1 + 60 * 65 * (1 / full[k] - 1 / full[0]) / r
    require((est["alternative"] is not None) == (alt_ratio > 0), "sensitivity load")
    alt = nodal(circuit, site, alt_ratio) if alt_ratio > 0 else None

    def distance(a, b):
        return float(np.abs(a - b).max())

    def balance(a):
        return abs(float(sum(a[:6]) - circuit["output"]))

    alternate = alt is not None
    return {
        "before": before.tolist(),
        "after": after.tolist(),
        "ratio": ratio,
        "site": site,
        "initial": initial,
        "inlet": inlet,
        "outside": not supported,
        "constantPressureDiscrepancy": before[i] / ratio - before[i],
        "oppositeChange": after[j] - before[j],
        "matchingChoice": alt[i] - after[i] if alternate else None,
        "errors": {
            "regional": max(
                distance(before, info["before"]), distance(after, est["after"])
            ),
            "alternative": distance(alt, est["alternative"]) if alternate else 0.0,
            "pressure": max(abs(est["initial"] - initial), abs(est["inlet"] - inlet)),
            "balance": max(
                balance(before),
                balance(info["before"]),
                balance(after),
                balance(est["after"]),
                abs(est["error"]),
            ),
            "returnFlow": abs(est["flow"] - after[i]) if supported else None,
        },
    }


def evaluate(full):
    tests = changes()
    params = tests + [{"vessel": 3, "scale": 0.5}]
    circuits = replay(STATES, params)
    require(len(full) == len(params) and len(circuits) == len(STATES), "case inputs")
    rows = []
    examples = []
    for state, c in enumerate(circuits):
        require(c["output"] == STATES[state][0], "cardiac output")
        for side in range(2):
            for k, pair in enumerate(params):
                row = assess(c, side, k, full)
                target = rows if k < len(tests) else examples
                target.append(dict(state=state, **pair, **row))
    require(len(rows) == 176 and len(examples) == 8, "setting count")
    narrowed = [r["oppositeChange"] for r in rows if r["scale"] < 1]
    maxima = {
        k: max(abs(r["errors"][k]) for r in rows if r["errors"][k] is not None)
        for k in rows[0]["errors"]
    }
    summary = {
        "count": len(rows),
        "maxima": maxima,
        "inlets": [min(r["inlet"] for r in rows), max(r["inlet"] for r in rows)],
        "outside": sum(r["outside"] for r in rows),
        "increases": sum(int(x > 0) for x in narrowed),
        "narrowings": len(narrowed),
        "minOppositeWhenNarrowed": min(narrowed),
        "maxOpposite": max(abs(r["oppositeChange"]) for r in rows),
        "maxUnbalanced": max(abs(r["constantPressureDiscrepancy"]) for r in rows),
        "nonpositive": sum(r["matchingChoice"] is None for r in rows),
        "maxBoundaryEffect": max(
            abs(r["matchingChoice"]) for r in rows if r["matchingChoice"] is not None
        ),
    }
    require(
        maxima["balance"] < 0.00001 and max(maxima.values()) < 0.01,
        "accuracy threshold",
    )
    return {
        "protocol": PLAN,
        "states": STATES,
        "cuts": NAMES,
        "organAt115": full,
        "summary": summary,
        "examples": examples,
        "records": rows,
    }


def run(folder):
    full = organtree(folder, changes() + [{"vessel": 3, "scale": 0.5}])
    return evaluate(full)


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


if __name__ == "__main__":
    main()
