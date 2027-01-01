"""Learn only on baseline and 48-hour published fractional excretion.

See EXPOSURE_SHAPE_PLAN.md. Temporal checking in repeated groups remains
separate from the previously inspected acute and renal study diagnostics.
"""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
from statistics import mean

import numpy as np

from human_worldmodel.biology.glycosuria import (
    GradedRecovery,
    graded_recovery,
    loss_concentration,
)

from . import exposure_clamp as c
from . import exposure_shape_data as d
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
FITS = ("graded", "fraction", "capacity")
COMPARATORS = ("fraction", "capacity", "hold")


@lru_cache(maxsize=1024)
def threshold(value):
    return replace(c.setup()[1][0], threshold=float(value))


def profile(t0, h, kind, power=0.0):
    """Stage percentage of the filtered glucose load lost in urine."""
    p = threshold(t0)
    if kind == "capacity":
        t = p.for_fraction(float(h))
        return [100.0 * loss_concentration(g, t, p.width) / g for g in d.GLUCOSE]
    if kind not in ("graded", "fraction"):
        raise ValueError("Expected fitted response")
    ref = p.reference - p.background
    out = []
    for g in d.GLUCOSE:
        untreated = g - loss_concentration(g, p.threshold, p.width)
        r = graded_recovery(
            untreated, ref, float(h), float(power) if kind == "graded" else 0.0
        )
        out.append(100.0 * (g - r) / g)
    return out


def minimize(fun, starts, low, high):
    from scipy.optimize import least_squares

    fits = [
        least_squares(
            fun,
            start,
            bounds=(low, high),
            ftol=1e-12,
            xtol=1e-12,
            gtol=1e-12,
            max_nfev=500,
        )
        for start in starts
    ]
    if any(not q.success or not np.isfinite(q.cost) for q in fits):
        raise ArithmeticError("Calibration did not converge")
    best = min(fits, key=lambda q: q.cost)
    return best.x.tolist(), {
        "starts": len(fits),
        "sse": 2 * best.cost,
        "delta_sse": 2 * max(abs(q.cost - best.cost) for q in fits),
        "range": np.ptp([q.x for q in fits], axis=0),
        "boundary": best.active_mask.tolist(),
    }


def fit_t0(y):
    def delta(v):
        return np.subtract(profile(v[0], 0.0, "fraction"), y)

    params, diagnostics = minimize(
        delta, [[a] for a in (145.0, 235.0, 380.0)], [120.0], [450.0]
    )
    return params[0], diagnostics


def fit_shape(basal, y, kind, groups=d.GROUPS, fixed=None):
    free = kind == "graded" and fixed is None
    n = len(groups)
    width = [0.03] if free else []

    def delta(x):
        p = x[-1] if free else (fixed or 0.0)
        return np.concatenate(
            [
                np.subtract(profile(basal[k], x[j], kind, p), y[k])
                for j, k in enumerate(groups)
            ]
        )

    starts = (
        [[h] * n + [b] for h in (0.15, 0.55, 0.88) for b in (0.08, 0.85, 3.8)]
        if free
        else [[h] * n for h in (0.15, 0.55, 0.88)]
    )
    x, diagnostics = minimize(
        delta, starts, [0.0] * n + width, [0.99] * n + ([4.0] if free else [])
    )
    return {
        "power": x[-1] if free else (fixed or 0.0),
        "inhibition": dict(zip(groups, x[:n], strict=True)),
        "optimization": diagnostics,
    }


def learn(baseline, hours48):
    """Intentionally accept no day 14, acute or impaired study observations."""
    for data in (baseline, hours48):
        if set(data) != set(d.GROUPS):
            raise ValueError("Check development groups")
        for a in data.values():
            if len(a) != len(d.GLUCOSE) or not all(0 <= z <= 100 for z in a):
                raise ValueError("Unexpected fractional excretion")
    fit = {k: fit_t0(baseline[k]) for k in d.GROUPS}
    t0 = {k: a[0] for k, a in fit.items()}
    fitted = {k: fit_shape(t0, hours48, k) for k in FITS}
    cross = {}
    for k in d.GROUPS:
        source = next(a for a in d.GROUPS if a != k)
        origin = fit_shape(t0, hours48, "graded", (source,))
        target = fit_shape(t0, hours48, "graded", (k,), origin["power"])
        cross[k] = {"from": source, "shape": origin, "adjusted": target}
    return {
        "baseline": t0,
        "baseline_checks": {k: a[1] for k, a in fit.items()},
        "fits": fitted,
        "transfer": cross,
    }


def forecasts(training, previous):
    result = {}
    for k in d.GROUPS:
        t0 = training["baseline"][k]
        cross = training["transfer"][k]["adjusted"]
        rows = {
            name: profile(t0, f["inhibition"][k], name, f["power"])
            for name, f in training["fits"].items()
        }
        result[k] = {
            **rows,
            "hold": list(previous[k]),
            "other": profile(t0, cross["inhibition"][k], "graded", cross["power"]),
        }
    return result


def compare(groups):
    delta = {
        kind: mean(groups[k][kind]["mae"] for k in d.GROUPS)
        for kind in (*FITS, "hold", "other")
    }

    def pass_check(shift):
        for kind in COMPARATORS:
            dy = [
                groups[k][kind]["change"][shift]
                if shift is not None
                else groups[k]["graded"]["mae"] - groups[k][kind]["mae"]
                for k in d.GROUPS
            ]
            if max(dy) > 1.0 or mean(dy) >= 0.0:
                return False
        return True

    return {
        "group": groups,
        "pooled": delta,
        "pass": pass_check(None),
        "robust_pass": pass_check(1),
        "blocked_even_at_best_bounds": not pass_check(0),
    }


def assess(estimate, observed):
    groups = {}
    for k, arms in estimate.items():
        y = observed[k]
        reference = list(zip(arms["graded"], y, strict=True))
        groups[k] = {}
        for name, x in arms.items():
            error = np.subtract(x, y)
            groups[k][name] = {
                "mae": float(np.mean(abs(error))),
                "bias": float(np.mean(error)),
                "error": error,
                "change": c.interval(
                    reference, zip(x, y, strict=True), d.PIXELS / d.SCALE[k]
                ),
            }
    return compare(groups)


def replay(training, fitted_threshold):
    """Use original venous response alone. Do not import the fitted h."""
    power = training["fits"]["graded"]["power"]
    rule = {
        k: GradedRecovery(
            threshold(training["baseline"][k]) if fitted_threshold else c.setup()[1][0],
            power,
        )
        for k in d.GROUPS
    }
    estimates = {
        k: c.clamp(rule[x], k) for k, x in zip(c.obs.GROUPS, d.GROUPS, strict=True)
    }
    base = {k: c.clamp("base", k) for k in c.obs.GROUPS}
    return {
        "groups": estimates,
        "score": c.score(estimates),
        "compare": c.compare(estimates, base),
        "renal": c.study(rule["T2D"], 1),
    }


def run():
    pre = d.readings("baseline")
    two = d.readings("hours48")
    model = learn(pre, two)
    paths = forecasts(model, two)
    future = d.readings("day14")
    observed = {"baseline": pre, "hours48": two, "day14": future}
    reference = {k: profile(t, 0.0, "fraction") for k, t in model["baseline"].items()}
    average = {k: [mean(z[k]) for z in observed.values()] for k in d.GROUPS}
    return {
        "plan": d.PLAN,
        "figure_sha256": d.IMAGE,
        "glucose": d.GLUCOSE,
        "coordinates": {"x": d.X, "y": d.Y, "zero": d.ZERO, "scale": d.SCALE},
        "observed": observed,
        "stage_mean": average,
        "reported": d.SUMMARY,
        "learner": model,
        "untreated": reference,
        "forecasts": paths,
        "training_check": assess(paths, two),
        "temporal": assess(paths, future),
        "fixed_t0": replay(model, False),
        "group_t0": replay(model, True),
    }


def save(record, dest):
    dest.write_text(json.dumps(simplify(record), indent=2, allow_nan=False) + "\n")
    with dest.with_suffix(".csv").open("w", newline="", encoding="utf-8") as stream:
        columns = [
            "group",
            "stage",
            "glucose_mg_dl",
            "baseline_pct",
            "model_baseline_pct",
            "hours48_pct",
            "day14_pct",
            "rule",
            "forecast_pct",
            "error_pp",
        ]
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(columns)
        observed = record["observed"]
        for k, v in record["forecasts"].items():
            for i, g in enumerate(d.GLUCOSE):
                for name, y in v.items():
                    actual = observed["day14"][k][i]
                    writer.writerow(
                        simplify(
                            [
                                k,
                                i + 1,
                                g,
                                observed["baseline"][k][i],
                                record["untreated"][k][i],
                                observed["hours48"][k][i],
                                actual,
                                name,
                                y[i],
                                y[i] - actual,
                            ],
                            6,
                        )
                    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--figure", type=Path)
    args = parser.parse_args()
    if args.figure:
        d.verify(args.figure)
    result = run()
    save(result, args.out)
    print(result["learner"]["fits"]["graded"])
    print(result["temporal"]["pooled"], result["temporal"]["pass"])
    print(result["fixed_t0"]["score"])
