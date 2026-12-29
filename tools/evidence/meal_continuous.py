"""An independent output-hazard clock for MEAL_CONTINUOUS_PLAN.md.

The reference solver observes the piecewise linear pool, input, output and
two delivery schedules. It integrates in mass units and uses Simpson panels
on an expanded mesh. No within-minute browser state or weights are required.
"""

from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
import subprocess

import numpy as np

from . import jet_origins
from . import meal_dwell as study
from .meal_mixing import tails

OUTPUT = Path(__file__).with_name("meal_continuous_results.json")
TOL = 1e-7


def cases():
    raw = subprocess.check_output(
        ["node", str(Path(__file__).with_name("jet_origins.cjs")), "--continuous"], timeout=240
    )
    samples = [json.loads(line) for line in raw.splitlines()]
    if len(samples) != 98 or len({tuple(r[k] for k in study.LABEL) for r in samples}) != 98:
        raise ValueError("Incomplete design")
    return samples


def integrate(steps, lag, panels):
    """Recovered mass older than lag minutes at each loss.

    K(t)=integral O/B and C(t)=integral L exp(K) to time t. A cohort
    summed up to s contributes C(s) exp(-K(t)) mg at t. Integrate this
    against the retained renal loss hazard. Each interval of the outer
    integral stays within one retention and one shifted input interval.
    """
    if not np.isfinite(lag) or lag < 0 or not isinstance(panels, int) or panels < 1:
        raise ValueError("Clock resolution")
    weights, end_pool, dt, _, label, out, urine = np.asarray(steps, dtype=float).T
    if not (np.all(dt > 0) and np.all(end_pool > 0)):
        raise ValueError("Invalid steps")
    edges = np.r_[0.0, np.cumsum(dt)]
    n = int(round(edges[-1]))
    if abs(edges[-1] - n) > 1e-8 or not n:
        raise ValueError("Whole minutes required")
    # Avoid spurious slivers on either side of exact minute boundaries.
    edges = np.where(np.abs(edges - np.round(edges)) < 1e-11, np.round(edges), edges)
    if lag >= n:
        return np.zeros(n)
    # Include the output minute grid even for a long constant segment.
    boundaries = np.unique(np.r_[edges, edges + lag, np.arange(n + 1)])
    boundaries = boundaries[(boundaries >= lag) & (boundaries <= n)]

    def section(times):
        return np.clip(np.searchsorted(edges, times, side="right") - 1, 0, len(dt) - 1)

    # Composite Simpson nodes for the outer integral. Use midpoint
    # rates across each panel so discontinuities have correct one-sided limits.
    u = np.linspace(0.0, 1.0, 2 * panels + 1)
    t = boundaries[:-1, None] + np.diff(boundaries)[:, None] * u
    t[:, -1] = boundaries[1:]
    s = np.maximum(0.0, t - lag)
    idx = section(t[:, panels])
    # Merge both grids and all physical breakpoints to integrate the
    # cumulative hazard and cumulative scaled input without interpolation.
    nodes = np.unique(np.r_[edges, t.ravel(), s.ravel()])
    start = nodes[:-1]
    width = np.diff(nodes)
    piece = section(start + width * 0.5)
    opening = end_pool[0] - (steps[0][3] - out[0]) * dt[0]
    pool = np.interp(nodes, edges, np.r_[opening, end_pool])
    first, last = pool[:-1], pool[1:]
    middle = (first + last) * 0.5
    mid_hazard = out[piece] * width / 12 * (1 / first + 8 / (first + middle) + 1 / middle)
    increment = out[piece] * width / 6 * (1 / first + 4 / middle + 1 / last)
    hazard = np.r_[0.0, np.cumsum(increment)]
    exp_k = np.exp(hazard)
    scaled = label[piece] * width / 6 * (exp_k[:-1] + 4 * np.exp(hazard[:-1] + mid_hazard) + exp_k[1:])
    mass = np.r_[0.0, np.cumsum(scaled)]
    it = np.searchsorted(nodes, t)
    inside = mass[np.searchsorted(nodes, s)] / exp_k[it]
    rate = inside / pool[it]
    simpson = rate[:, 0] + rate[:, -1] + 4 * rate[:, 1::2].sum(axis=1) + 2 * rate[:, 2:-1:2].sum(axis=1)
    total = simpson * np.diff(boundaries) / (6 * panels) * weights[idx] * urine[idx]
    if not np.all(np.isfinite(total) & (total >= 0)):
        raise ValueError("Numerical integration")
    return np.bincount(np.floor(t[:, panels]).astype(int).clip(0, n - 1), weights=total, minlength=n)


def score(case, checks):
    def check(key, err, tol=TOL):
        worst = float(np.max(np.abs(err)))
        if not worst <= tol:
            raise ArithmeticError((key, worst, case["grams"], case["wait"]))
        checks[key] = max(worst, checks.get(key, 0.0))

    _, steps = jet_origins.reconstruct(case["proof"])
    raw = case["continuous"]
    dwell = case["dwell"]
    mg = case["marked"]
    n = len(dwell["renal"])
    p = np.zeros((n, n))
    j, i = np.tril_indices(n)
    p[i, j] = dwell["cells"]
    bins = tails(study.distribution(p) / mg)
    shares = np.asarray(raw["shares"])
    median = raw["median"] / 60
    delta = median - dwell["median"]
    check("mass", raw["mg"] / mg - 1, 1e-9)
    check("at_zero_l1", np.abs(integrate(steps, 0.0, 8) - dwell["renal"]).sum() / mg)
    check("monotonicity", np.maximum(0.0, np.diff(shares)), 1e-9)
    check("endpoints", [shares[0] - 1, shares[-1]], 1e-12)
    check("above_bins", np.maximum(shares - bins, 0.0), 1e-9)
    check("below_bins", np.maximum(bins[2:] - shares[1:-1], 0.0), 1e-9)
    check("median_share", integrate(steps, median, 8).sum() / mg - 0.5)
    if abs(delta) > 1 + 1e-8:
        raise ArithmeticError("Median bracket")
    if not raw["before"] >= 0.5 >= raw["after"]:
        raise ArithmeticError("Median crossing")
    record = {k: case[k] for k in study.LABEL}
    record.update(
        marked_mg=mg,
        median_steps=dwell["median"],
        median_min=median,
        median_delta_min=delta,
        flat=int(not (raw["before"] > 0.5 and raw["after"] < 0.5)),
    )
    for d, renal in zip(study.STEPS, raw["renal"], strict=True):
        v = shares[d]
        profile = np.asarray(renal)
        check("sum", profile.sum() / mg - v, 1e-9)
        check("negative", np.minimum(0.0, profile) / mg, 1e-10)
        check("excess", np.maximum(0.0, profile - dwell["renal"]) / mg, 1e-10)
        coarse = integrate(steps, d, 4)
        fine = integrate(steps, d, 8)
        check("share", fine.sum() / mg - v)
        check("profile_l1", np.abs(fine - profile).sum() / mg)
        check("grid_l1", np.abs(fine - coarse).sum() / mg)
        lo, hi = bins[d + 1], bins[d]
        before = study.classify(hi, hi)
        label = study.classify(lo, hi)
        after = study.classify(v, v)
        if label not in ("ambiguous", after):
            raise ArithmeticError("Decision conflict")
        record.update(
            {
                f"{k}_{d}": x
                for k, x in {
                    "steps": hi,
                    "min": lo,
                    "elapsed": v,
                    "excess_pp": 100 * (hi - v),
                    "step_class": before,
                    "bin_class": label,
                    "elapsed_class": after,
                    "changed": int(before != after),
                }.items()
            }
        )
    return record


def evaluate(data):
    checks = {}
    return [score(case, checks) for case in data], checks


def summarize(rows, checks):
    whole = [r for r in rows if r["part"] == "all"]
    result = {"n": len(rows), "checks": checks, "flat": sum(r["flat"] for r in rows)}
    for key, selected in (("all", whole), ("within_range", [r for r in whole if r["grams"] < 300])):
        block = {"n": len(selected)}
        for name in ("median_steps", "median_min", "median_delta_min"):
            block[name] = study.span([r[name] for r in selected])
        for d in study.STEPS:
            z = {
                k: study.span([r[f"{k}_{d}"] for r in selected]) for k in ("steps", "elapsed", "excess_pp")
            }
            undecided = [r for r in selected if r[f"bin_class_{d}"] == "ambiguous"]
            z.update(
                ambiguous=len(undecided),
                changed=sum(r[f"changed_{d}"] for r in selected),
                reached=sum(r[f"elapsed_class_{d}"] == "at_least_half" for r in selected),
                resolved_above=sum(r[f"elapsed_class_{d}"] == "at_least_half" for r in undecided),
            )
            block[str(d)] = z
        result[key] = block
    result["uncertain15"] = [r for r in whole if r["bin_class_15"] == "ambiguous"]
    result["examples"] = [r for r in whole if study.example(r)]
    result["controls"] = [r for r in rows if r["part"] != "all"]
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--csv", type=Path)
    args = cli.parse_args()
    rows, checks = evaluate(cases())
    data = json.dumps(summarize(rows, checks), indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(data)
    if args.csv:
        with args.csv.open("w", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    print(data, end="")


if __name__ == "__main__":
    main()
