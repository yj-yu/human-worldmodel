"""Appearance-time contrasts in the fixed MEAL_TIME_PROTOCOL.md design.

Run from the project root with python -m tools.evidence.meal_time.
Shares the simulated minute totals, but reconstructs which renal exits
are collected and solves the backward ODE numerically in Python.
"""

from __future__ import annotations

import argparse
import csv
import json
from math import ceil, fsum, isfinite
from pathlib import Path
from statistics import median

from . import jet_origins as experiment


KEYS = ("grams", "wait", "prior", "mode", "exchange")
LIMIT = 2e-7


def backward(n, steps):
    """Integrate the value of a unit of labelled stock backward in time."""
    credit = [0.0] * n
    t = float(n)
    p = 0.0
    for weight, final, dt, source, label, loss, urine in reversed(steps):
        minute = min(n - 1, max(0, int(t - dt * 0.5)))
        count = max(1, ceil(24 * dt))
        h = dt / count
        demand = weight * urine
        delta = h * (source - loss)
        pool = final
        for _ in range(count):
            a = (demand - loss * p) / pool
            half = pool - 0.5 * delta
            u = p + 0.5 * h * a
            b = (demand - loss * u) / half
            v = p + 0.5 * h * b
            c = (demand - loss * v) / half
            w = p + h * c
            pool -= delta
            d = (demand - loss * w) / pool
            credit[minute] += h * label * (p + 2 * u + 2 * v + w) / 6
            p += h * (a + 2 * b + 2 * c + d) / 6
        t -= dt
    if abs(t) > 1e-7:
        raise ValueError("Incomplete integration")
    return credit


def center(values):
    amount = fsum(values)
    if amount == 0:
        return None
    if any(v < 0 or not isfinite(v) for v in values):
        raise ValueError("Cohort mass")
    return fsum((i + 0.5) * v for i, v in enumerate(values)) / amount


def difference(a, b):
    return None if a is None or b is None else a - b


def contrast(values):
    xs = [v for v in values if v is not None]
    return {
        "defined": len(xs),
        "undefined": len(values) - len(xs),
        "min": min(xs, default=None),
        "median": median(xs) if xs else None,
        "max": max(xs, default=None),
        "earlier": sum(x < -1 for x in xs),
        "within_one": sum(-1 <= x <= 1 for x in xs),
        "later": sum(x > 1 for x in xs),
        "negative": sum(x < 0 for x in xs),
    }


def gap(a, b):
    return max((abs(x - y) for x, y in zip(a, b, strict=True)), default=0.0)


def analyze(rows):
    maxima = {}

    def audit(key, value):
        if not 0 <= value < LIMIT:
            raise ValueError((key, value))
        maxima[key] = max(maxima.get(key, 0.0), value)

    design = {}
    pulses = cohorts = 0
    for r in rows:
        b = r["cohorts"]
        p = r["proof"]
        n = len(p["minutes"])
        a = [v[2] for v in p["minutes"]]
        x = b["specimen"]
        cup, steps = experiment.reconstruct(p)
        prediction = backward(n, steps)
        audit("input", gap(b["input"], a))
        audit("glucose", abs(cup - r["mg"]))
        audit("jet", gap(b["jets"], b["direct"]))
        audit("entry", gap(x, prediction))
        audit("sum", max(abs(r["marked"] - fsum(v)) for v in [prediction, x, b["jets"]]))
        pulses += len(b["jets"])
        cohorts += n
        ca, cx = center(a), center(x)
        r["entry_center_min"] = ca
        r["cup_center_min"] = cx
        r["shift_min"] = difference(cx, ca)
        if r["part"] == "all":
            key = tuple(r[k] for k in KEYS)
            if key in design:
                raise ValueError("Repeated setting")
            design[key] = r
    if len(rows) != 98 or len(design) != 96:
        raise ValueError("Incomplete design")
    history = []
    exchange = []
    for (grams, wait, prior, mode, rate), r in design.items():
        if not prior:
            h = design[(grams, wait, True, mode, rate)]
            history.append(difference(h["cup_center_min"], r["cup_center_min"]))
        if rate == 0:
            h = design[(grams, wait, prior, mode, 5)]
            exchange.append(difference(h["cup_center_min"], r["cup_center_min"]))
            if h["cohorts"]["input"] != r["cohorts"]["input"]:
                raise ValueError("Input changed")
            for high, low in zip(h["cohorts"]["specimen"], r["cohorts"]["specimen"], strict=True):
                if high > low + 1e-10:
                    raise ValueError("Out-of-order exchange")
    if len(history) != 48 or len(exchange) != 48:
        raise ValueError("Incomplete pairs")
    return {
        "primary": contrast([r["shift_min"] for r in design.values()]),
        "within_range": contrast([r["shift_min"] for r in design.values() if r["grams"] <= 160]),
        "history": contrast(history),
        "exchange": contrast(exchange),
        "pulse_count": pulses,
        "entry_count": cohorts,
        "max_error_mg": maxima,
    }


def save(path, rows):
    fields = (
        *KEYS,
        "part",
        "ml",
        "mg",
        "marked",
        "share",
        "recovered",
        "low",
        "high",
        "entry_center_min",
        "cup_center_min",
        "shift_min",
    )
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, help="Write case-level summaries, including both illustrations")
    args = parser.parse_args()
    data = experiment.examples(True, True)
    result = analyze(data)
    if args.csv:
        save(args.csv, data)
    print(json.dumps(result, indent=2))
