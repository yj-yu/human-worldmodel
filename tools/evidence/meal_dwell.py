"""Ordered couplings for the design in MEAL_DWELL_PROTOCOL.md.

The simulation clock and entries here are entirely synthetic. Reconstruct the
forward path separately from the browser, then discard the pairing to test
what can be deduced from just the two ordered marginals.
"""

from __future__ import annotations

import argparse
import csv
from functools import lru_cache
import json
from math import ceil
from pathlib import Path
from statistics import median
import subprocess

import numpy as np

from . import jet_origins

TIE = 1e-9
STEPS = (5, 15, 30)
REPORT = Path(__file__).with_name("meal_dwell_results.json")
LABEL = ("grams", "wait", "prior", "mode", "exchange", "part")


def cases():
    raw = subprocess.check_output(
        ["node", str(Path(__file__).with_name("jet_origins.cjs")), "--dwell"], timeout=180
    )
    data = [json.loads(line) for line in raw.splitlines()]
    if len(data) != 98 or len({tuple(r[k] for k in LABEL) for r in data}) != 98:
        raise ValueError("Incomplete design")
    return data


def integrate(proof, rate=24):
    """Independent ODE in mg for all entry cohorts, using the raw clock.

    The pool is piecewise linear, and dx/dt = label - loss x / pool.
    Credit only the retained fraction of urine production. The same
    cohort can receive both supply and credit within a single step.
    """
    _, steps = jet_origins.reconstruct(proof)
    n = len(proof["minutes"])
    x = np.zeros(n)
    pairs = np.zeros((n, n))
    t = 0.0
    pool = proof["start"]
    for w, end, dt, supply, label, loss, urine in steps:
        m = int(t + dt / 2)
        if t < m - 1e-8 or t + dt > m + 1 + 1e-8:
            raise ValueError("Step crosses minute")
        count = max(1, ceil(rate * dt))
        h = dt / count
        fresh = np.zeros(n)
        fresh[m] = label
        for _ in range(count):
            half = pool + (supply - loss) * h / 2
            a = x / pool
            b = (x + h / 2 * (fresh - loss * a)) / half
            c = (x + h / 2 * (fresh - loss * b)) / half
            pool += (supply - loss) * h
            d = (x + h * (fresh - loss * c)) / pool
            frac = (a + 2 * b + 2 * c + d) / 6
            pairs[:, m] += w * urine * h * frac
            x += h * (fresh - loss * frac)
        if abs(pool - end) > 2e-6:
            raise ValueError("Pool discontinuity")
        pool = end
        t += dt
    if abs(t - n) > 1e-7:
        raise ValueError("Wrong clock length")
    return pairs


@lru_cache(maxsize=8)
def constraints(n):
    from scipy.sparse import coo_matrix

    i, j = np.triu_indices(n)
    columns = np.arange(len(i))
    matrix = coo_matrix(
        (np.ones(2 * len(i)), (np.r_[i, n + j], np.r_[columns, columns])), shape=(2 * n, len(i))
    ).tocsr()
    return matrix, j - i


def lp(a, b, d):
    """Optimize over every allowed entry/exit bin pair, including ties."""
    from scipy.optimize import linprog

    matrix, delay = constraints(len(a))
    cost = np.asarray(delay >= d, dtype=float)
    values = []
    for sign in (1, -1):
        sol = linprog(
            sign * cost,
            A_eq=matrix,
            b_eq=np.r_[a, b],
            method="highs",
            options={"primal_feasibility_tolerance": 1e-9, "dual_feasibility_tolerance": 1e-9},
        )
        if not sol.success:
            raise ArithmeticError(sol.message)
        values.append(sign * sol.fun)
    return values


def lower_median(values):
    return int(np.searchsorted(np.cumsum(values), 0.5 - TIE))


def witness(edges, n):
    z = np.zeros((n, n))
    for i, j, amount in edges:
        if not (0 <= i <= j < n and np.isfinite(amount) and amount > 0):
            raise ValueError("Noncausal or invalid pairing")
        z[i, j] += amount
    return z


def distribution(z):
    """Collect by bin difference without the browser's convolution."""
    if not np.isfinite(z).all() or z.min() < 0 or np.any(np.tril(z, -1)):
        raise ValueError("Negative or unordered pairing")
    return np.array([np.trace(z, offset=i) for i in range(len(z))])


def classify(lo, hi):
    if lo >= 0.5 - TIE:
        return "at_least_half"
    if hi < 0.5 - TIE:
        return "below_half"
    return "ambiguous"


def score(row, errors, *, optimize=True):
    def check(name, value, tolerance=2e-7):
        error = float(np.abs(value).sum())
        if not error <= tolerance:
            raise ArithmeticError((name, error, row["grams"], row["wait"]))
        errors[name] = max(errors.get(name, 0.0), error)

    pairs = integrate(row["proof"])
    mg = row["marked"]
    check("total_mg", pairs.sum() - mg)
    if not mg:
        if "dwell" in row:
            raise ValueError("Zero target with pairing")
        return None, None
    n = len(pairs)
    browser = row["dwell"]
    triangle = np.zeros((n, n))
    j, i = np.tril_indices(n)
    triangle[i, j] = browser["cells"]
    check("joint_l1_mg", triangle - pairs)
    a = pairs.sum(axis=1)
    b = pairs.sum(axis=0)
    check("entry_l1_mg", a - browser["entry"])
    check("renal_l1_mg", b - browser["renal"])
    a /= mg
    b /= mg
    delay = distribution(pairs) / mg
    bins = np.arange(n)
    mean = float(b @ bins - a @ bins)
    check("mean_steps", mean - delay @ bins, 1e-6)
    check("browser_mean_steps", mean - browser["mean"], 1e-6)
    med = lower_median(delay)
    gap = lower_median(b) - lower_median(a)
    if not (
        browser["low"] <= med <= browser["high"] and med == browser["median"] and gap == browser["gap"]
    ):
        raise ArithmeticError("Median mismatch")
    base = {k: row[k] for k in LABEL}
    base.update(
        mg=mg,
        mean=mean,
        median=med,
        median_gap=gap,
        error=gap - med,
        median_low=browser["low"],
        median_high=browser["high"],
        median_width=browser["high"] - browser["low"],
        independence_reversed=float(np.tril(np.outer(a, b), -1).sum()),
    )
    for t, item in zip(STEPS, browser["tails"], strict=True):
        lo, actual, hi = (item[k] for k in ("low", "actual", "high"))
        check("model_tail_share", delay[t:].sum() - actual, 1e-7)
        if not 0 <= lo <= actual + TIE or not actual - TIE <= hi <= 1:
            raise ArithmeticError("Tail order")
        base.update(
            {
                f"{name}_{t}": v
                for name, v in {
                    "low": lo,
                    "model": actual,
                    "high": hi,
                    "width_pp": 100 * (hi - lo),
                    "class": classify(lo, hi),
                }.items()
            }
        )
    solutions = [witness(edges, n) for edges in browser["witnesses"]]
    for k, p in zip(("low_15", "high_15"), solutions, strict=True):
        check("witness_entry_l1_mg", p.sum(axis=1) - a * mg)
        check("witness_renal_l1_mg", p.sum(axis=0) - b * mg)
        g = distribution(p) / mg
        check("witness_tail_share", g[15:].sum() - base[k], 1e-8)
        check("witness_mean_steps", g @ bins - mean, 1e-6)
    if optimize:
        limits = lp(a, b, 15)
        for k, value in zip(("low_15", "high_15"), limits, strict=True):
            check("lp_share", value - base[k], 2e-6)
    return base, (solutions[0], triangle, solutions[1])


def span(values):
    return [min(values), median(values), max(values)]


def summary(rows):
    def column(k):
        return [r[k] for r in rows]

    report = {"n": len(rows)}
    if not rows:
        return report
    for t in STEPS:
        report[str(t)] = {
            k: column(f"class_{t}").count(k) for k in ("at_least_half", "below_half", "ambiguous")
        }
        report[str(t)]["width_pp"] = span(column(f"width_pp_{t}"))
        report[str(t)]["modeled_share"] = span(column(f"model_{t}"))
    for k in ("mean", "median", "median_width", "error", "independence_reversed"):
        report[k] = span(column(k))
    report["error_nonzero"] = sum(v != 0 for v in column("error"))
    report["absolute_error"] = span(list(map(abs, column("error"))))
    return report


def example(row):
    return (
        not row["prior"]
        and not row["exchange"]
        and row["mode"] == "time"
        and row["part"] == "all"
        and (row["grams"], row["wait"]) in ((75, 120), (300, 60))
    )


def evaluate(data, *, optimize=True):
    rows = []
    charts = []
    errors = {}
    undefined = []
    for r in data:
        row, matrices = score(r, errors, optimize=optimize)
        if row is None:
            undefined.append({k: r[k] for k in LABEL})
            continue
        rows.append(row)
        if example(row):
            charts.append((row, matrices))
    valid = [r for r in rows if r["part"] == "all"]
    report = {
        "design": len(data),
        "undefined": undefined,
        "lp_checks": 2 * len(rows) if optimize else 0,
        "max_error": errors,
        "all": summary(valid),
        "within_range": summary([r for r in valid if r["grams"] < 300]),
        "examples": [r for r, _ in charts],
    }
    return report, rows, charts


def tables(folder, rows, charts):
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "residence.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    for r, cells in charts:
        prefix = f"residence-{r['grams']}g"
        with (folder / (prefix + ".csv")).open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["entry_bin", "renal_bin", "min15_mg", "model_mg", "max15_mg"])
            for i, j in zip(*np.triu_indices(len(cells[0])), strict=True):
                record = [z[i, j] for z in cells]
                if any(record):
                    writer.writerow([i, j, *record])
        with (folder / (prefix + "-delays.csv")).open("w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["delay_steps", "min15_mg", "model_mg", "max15_mg"])
            for d, values in enumerate(zip(*(distribution(x) for x in cells), strict=True)):
                writer.writerow([d, *values])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--csv", type=Path)
    opts = cli.parse_args()
    report, rows, charts = evaluate(cases())
    text = json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if opts.write:
        REPORT.write_text(text)
    if opts.csv:
        tables(opts.csv, rows, charts)
    print(text, end="")


if __name__ == "__main__":
    main()
