"""Independent LP and RK4 checks for a deterministic set of simulated days.

The browser sends minute totals, a delivery timetable and the scheduled
withdrawals. Reconstruct the weights here and split *every* packet boundary,
even if the two neighbouring intervals happen to have the same weight.
Run with SciPy installed. No private records or learned parameters are used.
"""

from __future__ import annotations

import argparse
from bisect import bisect_right
from collections import defaultdict
import json
from math import ceil
from pathlib import Path
from statistics import median
import subprocess


def examples(detailed=False, appearance=False):
    source = Path(__file__).with_suffix(".cjs")
    command = ["node", str(source)] + (["--constraints"] if detailed else [])
    if appearance:
        command.append("--appearance")
    raw = subprocess.check_output(command, timeout=120)
    rows = [json.loads(line) for line in raw.splitlines()]
    if len(rows) != 98:
        raise ValueError("Incomplete design")
    return rows


def admitted(t, start, finish):
    x = min(1.0, max(0.0, (t - start) / (finish - start)))
    return x * x * (3 - 2 * x)


def retention(start, finish, voids):
    """Propagate one unit forward. Exclude any dose arriving by time zero."""
    previous = admitted(0, start, finish)
    stored = withdrawn = 0.0
    for t, fraction in voids:
        through = admitted(t, start, finish)
        stored += through - previous
        withdrawn = fraction * stored
        stored -= withdrawn
        previous = through
    return withdrawn


def reconstruct(p):
    voids = p["voids"]
    end = p["at"]
    if end != voids[-1][0] or end != len(p["minutes"]) * 60:
        raise ValueError("Expected a withdrawal at the final minute")
    stored = p["opening"]
    for _, fraction in voids:
        cup = stored * fraction
        stored -= cup
    edges = set(range(0, end + 1, 60))
    channels = []
    for leg in p["legs"]:
        starts, weights = [], []
        for a, b, start, finish, mg in leg["times"]:
            coefficient = retention(start, finish, voids)
            cup += coefficient * mg
            if b > 0:
                starts.append(max(a, 0))
                weights.append(coefficient * leg["share"])
                edges.add(max(a, 0))
                edges.add(min(b, end))
        # Only a packet that has completely formed can reach the target.
        starts.append(leg["times"][-1][1])
        weights.append(0)
        channels.append((starts, weights))
    cuts = sorted(edges)
    steps = []
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-10:
            continue
        t = (a + b) * 0.5
        minute = int(t // 60)
        x = 0.0
        for starts, weights in channels:
            j = bisect_right(starts, t) - 1
            if j >= 0:
                x += weights[j]
        pool, total_in, marked, out, urine = p["minutes"][minute]
        final = pool - (total_in - out) * (minute + 1 - b / 60)
        steps.append((x, final, (b - a) / 60, total_in, marked, out, urine))
    return cup, steps


def integrate(opening, steps):
    """Numerical solution for marked mass with independent concentration reads."""
    marked = amount = 0.0
    pool = opening
    for weight, final, dt, source, label, loss, urine in steps:
        n = max(1, ceil(dt * 24))
        h = dt / n
        half = h / 2
        for _ in range(n):
            start = marked / pool
            mid = pool + half * (source - loss)
            first = (marked + half * (label - loss * start)) / mid
            second = (marked + half * (label - loss * first)) / mid
            pool += h * (source - loss)
            last = (marked + h * (label - loss * second)) / pool
            mean = (start + 2 * first + 2 * second + last) / 6
            marked += h * (label - loss * mean)
            amount += h * weight * urine * mean
        pool = final
    return amount


def extremes(steps):
    import numpy as np
    from scipy import sparse
    from scipy.optimize import linprog

    weight, pool, dt, _, label, output, urine = np.array(steps).T
    n = len(weight)
    # In column blocks, closing inventory, excretion, other losses.
    eye = sparse.eye(n, format="csr")
    first = eye - sparse.diags(np.ones(n - 1), -1, shape=(n, n))
    matrix = sparse.hstack((first, eye, eye), format="csr")
    rhs = dt * label
    cost = np.r_[np.zeros(n), weight, np.zeros(n)]
    cap = np.r_[pool, dt * urine, dt * (output - urine)]
    bounds = np.column_stack((np.zeros(3 * n), cap))
    values = []
    for sign in [1, -1]:
        result = linprog(
            sign * cost,
            A_eq=matrix,
            b_eq=rhs,
            bounds=bounds,
            method="highs",
            options={"primal_feasibility_tolerance": 1e-9, "dual_feasibility_tolerance": 1e-9},
        )
        if not result.success:
            raise ValueError(result.message)
        values.append(sign * result.fun)
    return values


def verify(rows):
    maxima = defaultdict(float)
    for row in rows:
        p = row["proof"]
        q, steps = reconstruct(p)
        mixed = integrate(p["start"], steps)
        low, high = extremes(steps)
        for field, value in zip(("mg", "marked", "low", "high"), (q, mixed, low, high), strict=True):
            diff = abs(row[field] - value)
            if not diff < 2e-7:
                raise ValueError((row["grams"], row["wait"], row["part"], field, diff))
            maxima[field] = max(maxima[field], diff)
    return {k: float(v) for k, v in maxima.items()}


def summary(rows):
    groups = defaultdict(list)
    for r in rows:
        if r["part"] != "all":
            continue
        groups[(r["grams"], r["wait"], r["prior"], r["mode"])].append(r)
    deltas = []
    for pair in groups.values():
        a, b = sorted(pair, key=lambda t: t["exchange"])
        if any(a[k] != b[k] for k in ("ml", "mg", "mgDl")):
            raise ValueError("Exchange changed an observable")
        deltas.append(100 * (a["share"] - b["share"]))
    default = [
        {k: v for k, v in r.items() if k != "proof"}
        for r in rows
        if r["exchange"] == 0 and r["mode"] == "time" and r["wait"] == 60 and not r["prior"]
    ]
    return {
        "exchange_pairs": len(deltas),
        "share_drop_pp": [min(deltas), median(deltas), max(deltas)],
        "regular_clock_examples": default,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--verify", action="store_true", help="solve both LPs and integrate the mixing equation"
    )
    args = parser.parse_args()
    rows = examples(args.verify)
    result = summary(rows)
    if args.verify:
        result["max_absolute_error_mg"] = verify(rows)
    print(json.dumps(result, indent=2))
