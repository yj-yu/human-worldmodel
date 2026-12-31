"""Compare the conditional clock in the studio with full arterial path sums."""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

from . import kidney_bench as bench
from . import kidney_flow as m
from . import kidney_time as clock
from .kidney_flow import require
from .kidney_reduce import reduce_tree

RESULT = Path(__file__).with_name("kidney_time_results.json")
GRID = np.logspace(-5, 5, 2001)
AT = (0.1, 0.2, 0.5, 1.0, 10.0, 60.0)
TOL = {"cdf": 0.008, "mean": 0.001, "identity": 1e-8}


def replay(grid, rows, *, late=False):
    cmd = ["node", str(Path(__file__).with_name("kidney_time_replay.cjs"))]
    task = json.dumps({"grid": list(grid), "conditions": rows, "late": late})
    proc = subprocess.run(
        cmd, input=task, text=True, check=True, capture_output=True, timeout=180
    )
    return [json.loads(s) for s in proc.stdout.splitlines()]


def reference(t, field, radius, length):
    # Compute segment speed in mm/s independently of the delay generator.
    speed = (field.flow * 1000 / 60) / (np.pi * (radius * 0.001) ** 2)
    elapsed = (length * 0.001) / speed
    for part in t.levels[1:]:
        elapsed[part] += elapsed[t.parent[part]]
    raw = elapsed[t.tip]
    mass = field.flow[t.tip] / field.flow[0]
    mean = raw @ mass
    volume = clock.volumes(radius, length).sum()
    order = np.argsort(raw)
    sorted_t = raw[order]
    cumulative = np.r_[0.0, np.cumsum(mass[order])]
    curve = cumulative[np.searchsorted(sorted_t, GRID, side="right")]
    pct = sorted_t[np.searchsorted(cumulative, [0.1, 0.5, 0.9, 0.99]) - 1]
    return (
        elapsed,
        curve,
        {
            "mean": mean,
            "volume": volume,
            "identity": abs(60 * volume / field.flow[0] / mean - 1),
            "flowQuantiles": pct.tolist(),
            "terminalMedian": np.median(raw),
            "remaining": [mass[raw > seconds].sum() for seconds in AT],
        },
    )


def measure(t, raw, settings, viewer, idx):
    i = int(idx[settings["vessel"]])
    radius = t.radius.copy()
    radius[i] *= settings["scale"]
    series = raw.copy()
    series[i] = m.resistance(radius[i], t.length[i])
    field = m.solve(t, series, t.tip / m.TERMINAL, settings["inlet"])
    paths, cdf, truth = reference(t, field, radius, t.length)
    delta = np.abs(cdf - viewer["cumulative"])
    j = np.argmax(delta)
    return {
        **settings,
        "mean": truth["mean"],
        "median": truth["flowQuantiles"][1],
        "selected": paths[i],
        "cdf": delta[j],
        "worstAt": GRID[j],
        "meanOnly": np.max(np.abs(cdf - viewer["group"])),
        "meanError": abs(viewer["mean"] / truth["mean"] - 1),
        "medianError": abs(viewer["median"] / truth["flowQuantiles"][1] - 1),
        "identity": truth["identity"],
    }, truth


def summary(rows):
    largest = {
        key: max(r[key] for r in rows)
        for key in ("cdf", "identity", "meanError", "medianError", "meanOnly")
    }
    passed = (
        largest["cdf"] < TOL["cdf"]
        and largest["meanError"] < TOL["mean"]
        and largest["identity"] < TOL["identity"]
    )
    return {
        "pass": bool(passed),
        "max": largest,
        "limits": TOL,
        "improved": sum(bool(r["cdf"] < r["meanOnly"]) for r in rows),
        "smallestMeanOnly": min(r["meanOnly"] for r in rows),
    }


def run(folder):
    t = m.read_tree(folder)
    shunts = t.tip / m.TERMINAL
    raw = m.resistance(t.radius, t.length)
    f = m.solve(t, raw, shunts)
    meta, blob = clock.assemble(t, f, reduce_tree(t, f))
    require(clock.asset(meta, blob) == clock.JS.read_text(), "Different viewer weights")
    cases = list(bench.conditions(t))
    index = np.zeros(t.size + 1, dtype=np.int32)
    index[t.vessel] = np.arange(t.size)
    js = replay(GRID, cases)
    scores = []
    for j, (trial, viewer) in enumerate(zip(cases, js, strict=True)):
        row, truth = measure(t, raw, trial, viewer, index)
        scores.append(row)
        if j % 22 == 0:
            print("Scoring", trial["inlet"], "mmHg", flush=True)
        if j == 0:
            baseline = truth
            shown = {
                k: v for k, v in viewer.items() if k not in ("group", "cumulative")
            }
    chord = t.chord()
    _, _, alt = reference(
        t, m.solve(t, m.resistance(t.radius, chord), shunts), t.radius, chord
    )
    return {
        "format": "hwm.kidney.arrival.v1",
        "model": meta,
        "quantiles": [0.1, 0.5, 0.9, 0.99],
        "seconds": list(AT),
        "baseline": baseline,
        "browser": shown,
        "chord": alt,
        "summary": summary(scores),
        "rows": scores,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path)
    choice = ap.add_mutually_exclusive_group(required=True)
    choice.add_argument("--write", action="store_true")
    choice.add_argument("--check", action="store_true")
    args = ap.parse_args()
    out = bench.clean(run(args.folder))
    if args.write:
        RESULT.write_text(json.dumps(out, indent=2, allow_nan=False) + "\n")
    else:
        bench.compare(json.loads(RESULT.read_text()), out)
    for key in ("summary", "baseline", "browser", "chord"):
        print(key, out[key])


if __name__ == "__main__":
    main()
