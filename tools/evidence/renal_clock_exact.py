"""Rational verification of time-alignment bounds from the graph coordinates.

No LP solver, numerical arrays or fitting code. Each directed pair forces a
sum of weighted errors. Different collections of pairs may be used for
different relative orders of the unknown delays.
"""

from __future__ import annotations

from fractions import Fraction as Q
from functools import cache
from itertools import permutations
from math import lcm

if __package__:
    from . import renal_history_exact as original
else:
    import renal_history_exact as original


@cache
def labels():
    raw = original.read("renal_time_pixels.json")
    return tuple(
        (panel, minute)
        for panel in range(5)
        for minute in sorted(
            set(original.chart(raw["F3"], panel)[0])
            | set(original.chart(raw["F4"], panel)[0])
        )
    )


@cache
def inputs():
    rows = original.observations(0)
    den = lcm(*(v.denominator for row in rows for v in row.history))
    return den, tuple(tuple(int(v * den) for v in row.history) for row in rows)


def knots(shifts):
    """Align exact piecewise linear histories on a common integer grid."""
    unit = lcm(*(x.denominator for x in shifts))
    move = tuple(int(x * unit) for x in shifts)
    ages = sorted(
        {0, 60 * unit} | {j * unit - t for j in range(61) for t in move if j * unit > t}
    )
    return unit, move, ages


def curve(row, shift, unit, ages):
    values = []
    for a in ages:
        i, r = divmod(a + shift, unit)
        v = row[-1] * unit if i >= 60 else (unit - r) * row[i] + r * row[i + 1]
        values.append(v)
    return values


def achievable(shifts, trial):
    """Return an exact realizable objective using the directed extension."""
    rows = original.observations(0)
    if len(shifts) != 5 or len(trial) != len(rows) or min(shifts) < 0:
        raise ValueError("Witness")
    unit, move, ages = knots(shifts)
    den, base = inputs()
    g = [
        curve(r, move[j], unit, ages) for r, (j, _) in zip(base, labels(), strict=True)
    ]
    cap = [Q(max(r), den * unit) for r in g]
    cost = [
        [
            Q(max(0, max(x - y for x, y in zip(a, b, strict=True))), den * unit)
            for b in g
        ]
        for a in g
    ]
    trial = [max(Q(0), min(q, h)) for q, h in zip(trial, cap, strict=True)]
    q = [
        max(x - c[j] for x, c in zip(trial, cost, strict=True))
        for j in range(len(rows))
    ]
    error = Q(0)
    for i, item in enumerate(rows):
        if (
            q[i] > cap[i]
            or min(q) < 0
            or any(q[i] - v > cost[i][j] for j, v in enumerate(q))
        ):
            raise ArithmeticError("Infeasible extension")
        error += item.weight * abs(q[i] * item.scale - item.low)
    return error, q


@cache
def gap(i, j, di, dj):
    """Signed maximum before uncertainty and positive-part truncation."""
    unit, move, ages = knots((di, dj))
    den, base = inputs()
    a = curve(base[i], move[0], unit, ages)
    b = curve(base[j], move[1], unit, ages)
    return Q(max(x - y for x, y in zip(a, b, strict=True)), den * unit)


@cache
def term(h, i, j, direction, stress):
    """Yield the best pair inequality at the stated relative clock order."""
    rows = original.observations(2 if stress else 0)
    spread = Q(3, 10) if stress else Q(0)
    if i == j or not 0 <= i < len(rows) or not 0 <= j < len(rows):
        raise ValueError("Pair")
    a, b = rows[i], rows[j]
    ca = a.scale * (1 + spread)
    cb = b.scale * (1 - spread)
    weight = min(a.weight * ca, b.weight * cb)
    options = [gap(i, j, 0, 0)]
    if labels()[i][0] != labels()[j][0]:
        for x in {h, *range(1, int(h) + 1)}:
            if direction >= 0:
                options.append(gap(i, j, x, 0))
            if direction <= 0:
                options.append(gap(i, j, 0, x))
    diff = max(Q(0), max(options) + a.margin + b.margin)
    penalty = max(Q(0), a.low / ca - b.high / cb - diff)
    return weight / ca, weight / cb, weight * penalty


def spending(h, pairs, stress):
    """Check no error is used more than its objective weight allows."""
    rows = original.observations(2 if stress else 0)
    used = [Q(0)] * len(rows)
    for i, j in pairs:
        a, b, _ = term(h, i, j, 0, stress)
        used[i] += a
        used[j] += b
    if any(u > r.weight for u, r in zip(used, rows, strict=True)):
        raise ArithmeticError("Overused a rate error")


def bound(h, groups, stress=False, independent=False):
    if not groups:
        raise ValueError("No pairs")
    for pairs in groups:
        spending(h, pairs, stress)
    keys = sorted({(i, j) for pairs in groups for i, j in pairs})
    panel = [a for a, _ in labels()]
    values = {
        (i, j): [term(h, i, j, k, stress)[2] for k in (0, 1, -1)] for i, j in keys
    }
    scores = []
    for rank in [(0,) * 5] if independent else permutations(range(5)):
        pieces = {}
        for i, j in keys:
            k = rank[panel[i]] - rank[panel[j]]
            pieces[i, j] = values[i, j][(k > 0) - (k < 0)]
        scores.append(max(sum(pieces[i, j] for i, j in pairs) for pairs in groups))
    return min(scores)


def verify():
    report = original.read("renal_clock_results.json")
    proof = original.read("renal_clock_pairs.json")
    if labels() != tuple(
        (p - 1, m) for p, m in zip(report["panel"], report["minute"], strict=True)
    ):
        raise ArithmeticError("Rows reordered")
    rows = report["settings"]
    if [r["minutes"] for r in rows] != [0, Q(1, 4), Q(1, 2), 1, 2, 5]:
        raise ValueError("Clock settings")
    tolerance = Q(1, 10**8)
    for row, key in zip(rows, ["0", "0.25", "0.5", "1", "2", "5"], strict=True):
        h = row["minutes"]
        trial = proof[key]
        if max(row["witness"]) > h:
            raise ArithmeticError("Shift beyond support")
        upper, q = achievable(row["witness"], trial["q"])
        if abs(upper - row["upper"]) > tolerance or any(
            abs(v * obs.scale - est) > tolerance
            for v, obs, est in zip(
                q, original.observations(0), row["predicted_mg_min"], strict=True
            )
        ):
            raise ArithmeticError("Reconstruction")
        if h == 0:
            continue
        nominal = bound(h, trial["ranked"])
        uncertain = bound(h, trial["stress"], stress=True)
        if (
            abs(nominal - row["rank_lower"]) > tolerance
            or abs(uncertain - row["stress_lower"]) > tolerance
        ):
            raise ArithmeticError("Pair bounds")
        if h == 1:
            independent = bound(h, trial["unordered"], independent=True)
            if not 0 <= upper - independent < tolerance:
                raise ArithmeticError("Independent-pair check")
        if h >= 1 and not 0 <= upper - nominal < tolerance:
            raise ArithmeticError("Sharp bound")
        yield h, nominal, upper, uncertain


if __name__ == "__main__":
    for row in verify():
        print(*(round(float(v), 10) for v in row))
