"""Timing under grouping, following MEAL_RESOLUTION_PROTOCOL.md.

The continuous moments concern the same fixed simulator inputs. After time
aggregation the interval calculation uses only masses and bin boundaries.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import dataclass
import json
from math import ceil, fsum, isfinite
from pathlib import Path
from statistics import median
import subprocess

from . import jet_origins, meal_time

WIDTHS = (1, 5, 15, 30, 60)
TOL = 1e-9
REPORT = Path(__file__).with_name("meal_resolution_results.json")


def forward(start, steps, rate=24):
    """Integrate the first moment of the label still in the effective pool.

    z' = t L - (O/B) z, credit' = w (U/B) z. Units are mg min.
    Evaluate B forward from the preceding boundary, checking each endpoint.
    """
    t, z, value, pool = 0.0, 0.0, 0.0, start
    for weight, end, dt, source, label, loss, urine in steps:
        count = max(1, ceil(dt * rate))
        h = dt / count
        for _ in range(count):
            mid = t + h / 2
            half = pool + (source - loss) * h / 2
            a = z / pool
            b = (z + h / 2 * (t * label - loss * a)) / half
            c = (z + h / 2 * (mid * label - loss * b)) / half
            pool += (source - loss) * h
            t += h
            # The endpoint state uses the derivative at the second midpoint.
            d = (z + h * (mid * label - loss * c)) / pool
            mean = (a + 2 * b + 2 * c + d) / 6
            z += h * (mid * label - loss * mean)
            value += weight * urine * h * mean
        if abs(pool - end) > 2e-6:
            raise ValueError("Discontinuous pool at formation boundary")
        pool = end
    return value


def reverse(minutes, steps, rate=24):
    """Integrate future collection weights backwards, then integrate t L p."""
    t, p, moment, mass = float(minutes), 0.0, 0.0, 0.0
    for weight, end, dt, source, label, loss, urine in reversed(steps):
        n = max(1, ceil(rate * dt))
        h = dt / n
        demand = weight * urine
        change = (source - loss) * h
        for i in range(n):
            u = t - i * h
            pool = end - i * change
            half = pool - change / 2
            x = p + h / 2 * (demand - loss * p) / pool
            y = p + h / 2 * (demand - loss * x) / half
            z = p + h * (demand - loss * y) / half
            mass += h * label * (p + 2 * x + 2 * y + z) / 6
            moment += h * label * (u * p + 2 * (u - h / 2) * (x + y) + (u - h) * z) / 6
            p += (
                h
                / 6
                * (
                    (demand - loss * p) / pool
                    + 2 * (2 * demand - loss * (x + y)) / half
                    + (demand - loss * z) / (pool - change)
                )
            )
        t -= dt
    if abs(t) > 1e-7:
        raise ValueError("Incomplete observation window")
    return mass, moment


def limits(inputs, kept, width):
    """Sharp infimum and supremum over time allocations inside each bin.

    Recovered mass is a subset of all input. It cannot be moved separately
    from its copy in the denominator. Empty recovered mass has no mean.
    """
    if width not in WIDTHS or len(inputs) != len(kept):
        raise ValueError("Inconsistent bins")
    if any(not (isfinite(a) and isfinite(c) and 0 <= c <= a + 1e-9) for a, c in zip(inputs, kept)):
        raise ValueError("Recovery must be a nonnegative subset of input")
    marked, total = fsum(kept), fsum(inputs)
    if not (marked > 0 and total > 0):
        return None
    low = high = 0.0
    for a in range(0, len(inputs), width):
        b = min(a + width, len(inputs))
        retained = fsum(kept[a:b])
        weight = retained * (1 / marked - 1 / total)
        remainder = (fsum(inputs[a:b]) - retained) / total
        low += weight * a - remainder * b
        high += weight * b - remainder * a
    return low, high


@dataclass
class Case:
    row: dict
    kept: list[float]
    inputs: list[float]
    discrete: float | None
    exact: float | None
    bounds: dict

    def sign(self, width):
        interval = self.bounds[width]
        if interval is None:
            return None
        lo, hi = interval
        return -1 if hi < -TOL else 1 if lo > TOL else 0

    def fields(self):
        fields = {
            k: self.row.get(k)
            for k in [
                "grams",
                "wait",
                "prior",
                "mode",
                "minute",
                "gap",
                "exchange",
                "part",
                "ml",
                "mg",
                "marked",
            ]
        }
        fields["discrete_min"] = self.discrete
        fields["continuous_min"] = self.exact
        for width in WIDTHS:
            fields[f"lo_{width}_min"], fields[f"hi_{width}_min"] = self.bounds[width] or (None, None)
        return fields


def evaluate(r, errors, check=False):
    p = r["proof"]
    c = r["cohorts"]
    # Use the original uniform minute inputs. Splitting at packet boundaries
    # can change the last rounding bit of their sum when a void is inserted.
    a, kept = [v[2] for v in p["minutes"]], c["specimen"]
    marked = fsum(kept)
    cup, steps = jet_origins.reconstruct(p)

    def audit(name, value, limit=1e-6):
        if not isfinite(value) or abs(value) >= limit:
            raise ValueError(f"{name} discrepancy of {value}")
        errors[name] = max(abs(value), errors.get(name, 0.0))

    mass, moment = reverse(len(a), steps)
    audit("input_mg", max(abs(i - j) for i, j in zip(a, c["input"], strict=True)), 2e-7)
    audit("mass_mg", mass - marked, 2e-7)
    audit("cup_mg", cup - r["mg"], 2e-7)
    audit("summation_mg", marked - r["marked"], 2e-7)
    bounds = {w: limits(a, kept, w) for w in WIDTHS}
    if not marked or not fsum(a):
        return Case(r, kept, a, None, None, bounds)
    source = meal_time.center(a)
    discrete = meal_time.center(kept) - source
    exact = moment / marked - source
    if check:
        audit("direction_min", (forward(p["start"], steps) - moment) / marked)
        fine_mass, fine = reverse(len(a), steps, 48)
        audit("finer_mass_mg", fine_mass - marked, 2e-7)
        audit("step_min", (fine - moment) / marked)
    for lo, hi in bounds.values():
        audit("outside_min", max(0.0, lo - exact, exact - hi), 1e-8)
    # Equal-width one-minute bins reduce to a closed-form radius.
    radius = 1 - marked / fsum(a)
    audit("radius_min", bounds[1][0] - discrete + radius, 1e-8)
    audit("radius_min", bounds[1][1] - discrete - radius, 1e-8)
    return Case(r, kept, a, discrete, exact, bounds)


def bracket(fun):
    a, b = 0.0, 1.0
    if fun(a) == 0:
        return a
    if fun(b) == 0:
        return b
    if fun(a) * fun(b) > 0:
        return None
    for _ in range(60):
        m = (a + b) / 2
        if fun(m) * fun(a) > 0:
            a = m
        else:
            b = m
    return (a + b) / 2


def thresholds(base, changed):
    if base.inputs != changed.inputs:
        raise ValueError("Inputs changed on withdrawal")
    ma, mb = map(lambda v: fsum(v.kept), (base, changed))
    if not (ma > 0 and mb > 0):
        raise ValueError("Zero endpoint mass")

    def root(key):
        x, y = ma * getattr(base, key), mb * getattr(changed, key)
        return x / (x - y) if x * y < 0 else None

    def at(f):
        kept = [x + f * (y - x) for x, y in zip(base.kept, changed.kept)]
        return limits(base.inputs, kept, 1)

    low = bracket(lambda f: at(f)[1])
    high = bracket(lambda f: at(f)[0])
    continuous = root("exact")
    if low is None or high is None or not low < continuous < high:
        raise ValueError("Reference crossings were not bracketed")
    for i in range(1001):
        f = i / 1000
        a, b = at(f)
        if (b < 0) != (f < low) or (a > 0) != (f > high):
            raise ValueError("Grid disagrees with roots")
    return {"continuous": continuous, "discrete": root("discrete"), "limits": [low, high]}


def summarize(primary, extension):
    errors = {}
    first = [evaluate(r, errors, True) for r in primary]
    cases = [c for c in first if c.row["part"] == "all"]
    index = {(r["grams"], r["exchange"], r["minute"], r["gap"]): evaluate(r, errors) for r in extension}
    pairs = [(index[(g, e, m, 0)], c) for (g, e, m, u), c in index.items() if u]
    if len(first) != 98 or len(cases) != 96 or len(index) != 296 or len(pairs) != 256:
        raise ValueError("Incomplete resolution design")

    def change(pair, key, cut):
        a, b = [getattr(c, key) for c in pair]
        return a is not None and b is not None and a < -cut and b > cut

    def valid(pair):
        return all(c.exact is not None for c in pair)

    selected = [v for v in pairs if change(v, "discrete", 1)]
    if len(selected) != 149 or sum(c.discrete is not None and c.discrete < -1 for c in cases) != 96:
        raise ValueError("Previously reported directions changed")

    def certain(seq, width):
        return sum(a.sign(width) == -1 and b.sign(width) == 1 for a, b in seq)

    exact = [c.exact for c in cases if c.exact is not None]
    diff = [abs(c.exact - c.discrete) for c in cases if c.exact is not None]
    comparisons = []
    for w in WIDTHS:
        comparisons.append(
            {
                "width": w,
                "negative": sum(c.sign(w) == -1 for c in cases),
                "reversals": certain(pairs, w),
                "strict_subset": certain(selected, w),
            }
        )
    base, changed = [index[(75, 0, 140, gap)] for gap in (0, 60)]
    threshold = thresholds(base, changed)

    def sample(c):
        grid = c.row["map"]
        if abs(fsum(grid["w"]) - fsum(c.kept)) > 2e-7:
            raise ValueError("Inconsistent joint image")
        return {
            "ml": c.row["ml"],
            "mg": c.row["mg"],
            "marked": c.row["marked"],
            "entry": meal_time.center(c.inputs),
            "input_mg": fsum(c.inputs),
            "discrete": c.discrete,
            "continuous": c.exact,
            "bounds": c.bounds[1],
            "grid": grid,
        }

    time_report = meal_time.analyze(primary)
    portions = [
        {
            k: r[k]
            for k in (
                "part",
                "mg",
                "ml",
                "marked",
                "share",
                "low",
                "high",
                "entry_center_min",
                "cup_center_min",
                "consumedMg",
            )
        }
        for r in primary
        if r["grams"] == 300
        and r["wait"] == 60
        and not r["prior"]
        and r["exchange"] == 0
        and r["mode"] == "time"
    ]
    results = {
        "minute_audit": time_report,
        "portion_examples": portions,
        "checks": errors,
        "design": {
            "n": len(cases),
            "undefined": len(cases) - len(exact),
            "negative": sum(x < -TOL for x in exact),
            "positive": sum(x > TOL for x in exact),
            "median_abs_min": median(diff),
            "max_abs_min": max(diff),
            "min": min(exact),
            "median": median(exact),
            "max": max(exact),
        },
        "comparison": {
            "n": len(pairs),
            "undefined": sum(not valid(v) for v in pairs),
            "minute_zero": sum(change(v, "discrete", TOL) for v in pairs),
            "minute_strict": len(selected),
            "continuous_zero": sum(change(v, "exact", TOL) for v in pairs),
            "continuous_strict": sum(change(v, "exact", 1) for v in pairs),
            "different_strict": sum(change(v, "discrete", 1) != change(v, "exact", 1) for v in pairs),
        },
        "grouped": comparisons,
        "crossing": threshold,
        "before": sample(base),
        "after": sample(changed),
    }
    return results, first + list(index.values())


def write_csv(path, cases):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(cases[0].fields()))
        w.writeheader()
        for c in cases:
            w.writerow(c.fields())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--csv", type=Path, help="Export 98 pre-existing rows and 296 distinct extension days"
    )
    parser.add_argument("--write", action="store_true", help="Freeze aggregate results for the article")
    args = parser.parse_args()
    primary = jet_origins.examples(True, True)
    command = ["node", str(Path(jet_origins.__file__).with_suffix(".cjs")), "--resolution"]
    extension = [json.loads(v) for v in subprocess.check_output(command, timeout=240).splitlines()]
    results, cases = summarize(primary, extension)
    if args.csv:
        write_csv(args.csv, cases)
    if args.write:
        REPORT.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in results.items() if k not in ("before", "after")}, indent=2))


if __name__ == "__main__":
    main()
