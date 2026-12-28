"""Paired six-hour AUC contrasts in a three-period randomized crossover trial.

Study material remains local. The JS engine receives only three profile fields.
See MEAL_BREAKS_PLAN.md for estimands specified before scoring and provenance.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SHEET_HASH = "03772deca73c3a1db6d92f012ab5ac4454f9c1c693390a25562953ccf592c416"
RESULT = HERE / "meal_breaks_results.json"
OUTCOMES = {"insulin": "insulin_auc", "glucose": "total_auc"}
FIELDS = ["id", "intervention", "order", "age", "height", "weight", "total_counts", *OUTCOMES.values()]
SEED = 20261228
REPS = 20_000
DRAWS = [0, 30, 45, 60, 120, 180, 240, 270, 285, 300, 360]


def read_sheet(book: Path):
    import xlrd

    data = book.read_bytes()
    if hashlib.sha256(data).hexdigest() != SHEET_HASH:
        raise ValueError("Expected the unchanged S1 workbook listed in MEAL_BREAKS_PLAN.md")
    sheet = xlrd.open_workbook(file_contents=data).sheet_by_name("primary data")
    header = sheet.row_values(0)
    if any(header.count(k) != 1 for k in FIELDS):
        raise ValueError("Missing or duplicate input column")
    columns = {k: header.index(k) for k in FIELDS}
    for r in range(1, sheet.nrows):
        row = {k: sheet.cell_value(r, i) for k, i in columns.items()}
        if row["id"] == "":
            if any(v != "" for v in row.values()):
                raise ValueError("Unlinked study record")
            continue
        yield row


def finite(x):
    return type(x) in (int, float) and math.isfinite(x)


def link(rows, expected=18):
    # Keep each complete three-arm record together. No identifiers leave this function.
    people = {}
    for row in rows:
        code = row["id"]
        arm = row["intervention"]
        if not finite(code) or arm not in (0, 1, 2):
            raise ValueError("Invalid code or condition")
        periods = people.setdefault(code, {})
        if arm in periods:
            raise ValueError("Repeated condition")
        periods[arm] = row
    if len(people) != expected:
        raise ValueError("Participant count")
    linked = []
    for code in sorted(people):
        periods = people[code]
        if set(periods) != {0, 1, 2} or {row["order"] for row in periods.values()} != {1, 2, 3}:
            raise ValueError("Incomplete or ambiguous periods")
        first = next(row for row in periods.values() if row["order"] == 1)
        profile = {}
        for key, field in (("age", "age"), ("height", "height"), ("mass", "weight")):
            value = first[field]
            if not finite(value) or not all(row[field] == value for row in periods.values()):
                raise ValueError("Missing or inconsistent baseline")
            profile[key] = value
        linked.append(
            {
                "profile": profile,
                "early": periods[2]["order"] < periods[0]["order"],
                "counts": [periods[a]["total_counts"] for a in range(3)],
                **{k: [periods[a][col] for a in range(3)] for k, col in OUTCOMES.items()},
            }
        )
    return linked


def scale_check(pairs):
    # The paper rounds activity counts, uses arithmetic means for glucose
    # and geometric means for total insulin. Check all three conditions.
    checks = {}
    for key, values, tol in [
        ("counts", [526802, 626154, 495945], 1.0),
        ("glucose", [1890.2, 1816.6, 1831.1], 0.05),
        ("insulin", [69365.9, 63202.6, 50875.2], 0.25),
    ]:
        found = []
        for i in range(3):
            available = [p[key][i] for p in pairs if finite(p[key][i]) and p[key][i] > 0]
            if not available:
                raise ValueError("No positive values for scale check")
            mean = np.exp(np.mean(np.log(available))) if key == "insulin" else np.mean(available)
            if abs(mean - values[i]) > tol:
                raise ValueError("Check condition codes, sample and scale before analysis")
            found.append(float(mean))
        checks[key] = found
    return checks


def simulate(pairs):
    result = subprocess.run(
        ["node", str(HERE / "meal_breaks.cjs")],
        input=json.dumps([p["profile"] for p in pairs], allow_nan=False),
        text=True,
        capture_output=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    out = json.loads(result.stdout)
    if out["grid"] != DRAWS or len(out["predictions"]) != len(pairs):
        raise ValueError("Engine sample mismatch")
    return out


def integrated(grid, values, kind):
    if kind == "linear":
        areas = np.trapezoid(values, grid, axis=-1)
    else:
        from scipy.interpolate import CubicSpline

        spline = CubicSpline(grid, values, axis=-1, bc_type=kind)
        areas = spline.integrate(grid[0], grid[-1])
    if not np.all(np.isfinite(areas) & (areas > 0)):
        raise ValueError("Invalid simulated area")
    return 100 * np.log(areas[:, 1] / areas[:, 0])


def contrasts(pairs, output, key):
    complete = np.array([all(finite(p[key][arm]) and p[key][arm] > 0 for arm in (0, 2)) for p in pairs])
    if complete.sum() < 3:
        raise ValueError("Too few complete pairs")
    observed = np.array(
        [100 * math.log(p[key][2] / p[key][0]) for p, ok in zip(pairs, complete, strict=True) if ok]
    )
    early = np.array([p["early"] for p in pairs])[complete]
    predictions = output["predictions"]
    alternatives = {
        name: np.array([p[name][key]["log"] for p in predictions])[complete] for name in output["settings"]
    }
    base = [p["primary"][key] for p in predictions]
    samples = np.asarray([v["sample"] for v in base])[complete]
    if samples.shape != (len(observed), 2, len(DRAWS)) or not np.all(np.isfinite(samples) & (samples > 0)):
        raise ValueError("Invalid samples")
    if not np.allclose(integrated(DRAWS, samples, "linear"), alternatives["primary"], atol=1e-10, rtol=0):
        raise ValueError("Python and browser areas disagree")
    alternatives.update(
        {
            "every_minute": np.array([v["dense"] for v in base])[complete],
            "natural": integrated(DRAWS, samples, "natural"),
            "not_a_knot": integrated(DRAWS, samples, "not-a-knot"),
        }
    )
    if not all(np.all(np.isfinite(m)) for m in alternatives.values()):
        raise ValueError("Non-finite model prediction")
    return observed, early, alternatives


def weights(n, reps=REPS):
    if n < 2 or reps < 1:
        raise ValueError("Need two participants and at least one resample")
    rng = np.random.Generator(np.random.PCG64(SEED))
    samples = []
    remaining = reps
    while remaining:
        idx = rng.integers(0, n, size=(remaining, n))
        w = np.zeros((remaining, n), dtype=np.int64)
        np.add.at(w, (np.arange(remaining)[:, None], idx), 1)
        usable = w[w.max(axis=1) < n]
        samples.append(usable)
        remaining -= len(usable)
    return np.concatenate(samples)


def estimate(y, m, w):
    # w[r,i] gives the number of copies of participant i in replicate r.
    # Zero weight for ALL copies of i when training the fold evaluated on i.
    sizes = w.sum(axis=1, keepdims=True)
    left = sizes - w
    if np.any(left <= 0) or np.any(w < 0):
        raise ValueError("Empty or invalid training set")

    def avg(values):
        return np.sum(values * w, axis=1) / sizes[:, 0]

    def train(values):
        return (np.sum(w * values, axis=1, keepdims=True) - w * values) / left

    a = avg(abs(y))
    b = avg(abs(m - y))
    c = avg(abs(train(y) - y))
    d = avg(abs(m + train(y - m) - y))
    return {
        "observed": avg(y),
        "model": avg(m),
        "bias": avg(m - y),
        "zero_mae": a,
        "model_mae": b,
        "model_minus_zero": b - a,
        "train_mean_mae": c,
        "calibrated_mae": d,
        "calibrated_minus_mean": d - c,
    }


def percent(a):
    return 100 * np.expm1(np.asarray(a) / 100)


def report(y, early, choices, reps=REPS):
    n = len(y)
    w = np.ones((1, n), dtype=np.int64)
    m = choices["primary"]
    point = estimate(y, m, w)
    boot = estimate(y, m, weights(n, reps))
    metrics = {}
    for key, value in point.items():
        low, high = np.quantile(boot[key], [0.025, 0.975], method="linear")
        metrics[key] = [value[0], low, high]
    for key in ("observed", "model"):
        metrics[key + "_percent"] = percent(metrics[key]).tolist()
    checks = {}
    for name, model in choices.items():
        stats = estimate(y, model, w)
        checks[name] = {
            "mean": stats["model"][0],
            "percent": percent(stats["model"][0]),
            "calibrated_minus_mean": stats["calibrated_minus_mean"][0],
        }
    order = {}
    for name, mask in (("breaks_first", early), ("sitting_first", ~early)):
        order[name] = {
            "n": int(mask.sum()),
            "observed": np.mean(y[mask]) if mask.any() else None,
            "model": np.mean(m[mask]) if mask.any() else None,
        }
    return {
        "n": n,
        "observed_sd": np.std(y, ddof=1),
        "model_sd": np.std(m, ddof=1),
        "metrics": metrics,
        "order": order,
        "checks": checks,
    }


def analyse(book):
    pairs = link(read_sheet(book))
    check = scale_check(pairs)
    output = simulate(pairs)
    endpoints = {}
    for key in OUTCOMES:
        data = report(*contrasts(pairs, output, key))
        endpoints[key] = {**data, "excluded": len(pairs) - data["n"]}
    return {
        "source": "Peddie et al., PLOS ONE 2021, S1 Data (CC BY 4.0)",
        "paper": "https://doi.org/10.1371/journal.pone.0244841",
        "plan": "b6a1133c0e907b3d427a90804da9632b9441bba1",
        "sha256": SHEET_HASH,
        "people": len(pairs),
        "aggregate_checks": check,
        "grid": DRAWS,
        "engine": output["engine"],
        "inputs": output["inputs"],
        "stress_tests": output["settings"],
        "replicates": REPS,
        "seed": SEED,
        "metrics_key": ["estimate", "p2.5", "p97.5"],
        "units": "100 ln(breaks / sitting) unless marked percent",
        "endpoints": endpoints,
    }


def rounded(obj):
    if isinstance(obj, dict):
        return {k: rounded(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [rounded(v) for v in obj]
    if isinstance(obj, (float, np.floating)):
        return round(float(obj), 8)
    return obj


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Local path to the S1 .xls supplement")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    data = rounded(analyse(args.input))
    result = json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    if args.check:
        if RESULT.read_text(encoding="utf-8") != result:
            raise SystemExit("Aggregate outputs differ")
        print("Reproduced", RESULT.name)
    else:
        RESULT.write_text(result, encoding="utf-8")
    for key, entry in data["endpoints"].items():
        print(key, entry["n"], entry["metrics"]["calibrated_minus_mean"])


if __name__ == "__main__":
    main()
