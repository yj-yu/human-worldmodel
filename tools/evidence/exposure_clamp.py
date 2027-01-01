"""Reproduce the locked clamp and renal transfer diagnostics.

Aggregate observations and conditional estimates. External glucose control,
constant absolute filtration, no estimates of individual treatment effects.
See EXPOSURE_CLAMP_PLAN.md and EXPOSURE_CLAMP.md.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from functools import lru_cache
from pathlib import Path
from statistics import mean

import numpy as np

from human_worldmodel.biology.exposure import GlucoseLoss
from human_worldmodel.biology.glycosuria import GlucoseTransport, GradedRecovery
from human_worldmodel.biology.regional import INDEX, STATES, Circulation

from . import exposure_browser as browser
from . import exposure_clamp_data as obs
from . import exposure_regional as pk
from . import exposure_revision as renal
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
DOSE = 25.0
UNIT = 18.0156
RULES = ("base", "capacity", "lower", "fraction")
WINDOWS = {
    "collection": ((-120, -15), (-15, 52), (52, 112), (112, 172)),
    "lag": ((-120, -15), (-15, 52), (52, 112), (112, 172)),
    "nominal": ((-120, -15), (0, 60), (60, 120), (120, 180)),
}
LOAD = (10.0, 14.0, 18.0)
FACTORS = (0.85, 1.0, 1.15)


@lru_cache(maxsize=1)
def setup():
    fit = browser.load("fit")
    ref = fit["reference"]
    loss = GlucoseLoss(**fit["models"]["exchange"]["response"])
    rate = ref["background24"] / 24.0
    refmg = rate / (ref["filtration"] * 0.0006)
    model = tuple(
        GlucoseTransport(loss, x, ref["glucose"], refmg) for x in (12.5 * UNIT, 181.0)
    )
    return Circulation(**browser.load("regional")["fast"]), model, rate


def rates(rule, plasma, glucose, flow):
    """Absolute glucose mass per hour. Supply total venous plasma in ng/mL."""
    if isinstance(rule, GradedRecovery):
        return rule.glucose(plasma, glucose, flow)
    _, (main, low), healthy = setup()
    if rule == "capacity":
        return main.glucose(plasma, glucose, flow)
    if rule == "lower":
        return low.glucose(plasma, glucose, flow)
    if rule == "base":
        background = min(glucose * flow * 0.0006, healthy)
    elif rule == "fraction":
        background = main.glucose(0.0, glucose, flow)["excreted"]
    else:
        raise ValueError("Unknown recovery rule")
    return main.response.glucose(plasma, glucose, flow, background)


@lru_cache(maxsize=32)
def curve(steps=1, egfr=None):
    """Venous midpoints starting at the event. Return ng/mL for 24 hours."""
    if type(steps) is not int or steps not in (1, 2, 4):
        raise ValueError("Expected 1, 2 or 4 subdivisions of each minute")
    q = setup()[0]
    if egfr is not None:
        q = renal.variant(q, egfr, "power")
    half = pk.matrix(q, 1 / (120 * steps))
    step = half @ half
    y = np.eye(len(STATES))[0] * DOSE
    scale = 1000.0 / q.capacity()["vein"]
    history = []
    for _ in range(24 * 60 * steps):
        history.append(float((y @ half)[INDEX["vein"]] * scale))
        y = y @ step
    if (
        min(history) < 0
        or not np.all(np.isfinite(history))
        or abs(y.sum() - DOSE) > 1e-7
        or y.min() < -1e-11
    ):
        raise ArithmeticError("Drug mass or concentration")
    return tuple(history)


def window(rule, key, start, stop, *, steps=1, lag=0):
    """Mean glucose rates in mg/min, per collection. Minute 0 begins step one."""
    v = obs.TABLE[key]
    c = curve(steps)
    flow = v["gfr"]
    histories = []
    for minute in range(start - lag, stop - lag):
        g = UNIT * (v["fasting"] if minute < 0 else LOAD[minute // 60])
        for j in range(steps):
            i = (120 + minute) * steps + j
            concentration = c[i] if i >= 0 else 0.0
            active = rates(rule, concentration, g, flow)
            zero = rates(rule, 0.0, g, flow)
            histories.append(
                (
                    concentration,
                    g,
                    active["filtered"],
                    zero["excreted"],
                    active["excreted"],
                )
            )
    a = np.mean(histories, axis=0)
    filtered, pl, drug = map(float, a[2:] * (1000 / 60))
    return {
        "start": start,
        "stop": stop,
        "minutes": stop - start,
        "plasma": a[0],
        "glucose": a[1],
        "filtered": filtered,
        "placebo": pl,
        "active": drug,
        "difference": drug - pl,
    }


def clamp(rule, key, timing="collection", steps=1):
    if timing not in WINDOWS:
        raise ValueError("Unknown collection schedule")
    rows = [
        window(rule, key, a, b, steps=steps, lag=5 if timing == "lag" else 0)
        for a, b in WINDOWS[timing]
    ]
    collection = rows[1:]
    total = [
        sum(row[a] * row["minutes"] / 1000 for row in collection) for a in obs.ARMS
    ]
    recovered = [rows[-1]["filtered"] - rows[-1][a] for a in obs.ARMS]
    return {
        "fasting": rows[0],
        "steps": collection,
        "total_g": total + [total[1] - total[0]],
        "recovered_mg_min": recovered + [recovered[1] - recovered[0]],
    }


def study(rule, steps, hold=False, factor=1.0):
    """Conditional 24 h totals at observed mean glucose in each renal stratum."""
    if type(hold) is not bool or factor not in FACTORS:
        raise ValueError("Unknown filtration scenario")
    rows = []
    jp = obs.JAPAN
    for i, indexed in enumerate(renal.EGFR["Sarashina2014"]):
        g = jp["pre_glucose"][i]
        glucose = g if hold else jp["post_glucose"][i]
        flow = factor * indexed
        pre = rates(rule, 0.0, g, flow)["excreted"] * 24
        post = (
            mean(
                rates(rule, c, glucose, flow)["excreted"] for c in curve(steps, indexed)
            )
            * 24
        )
        rows.append(
            {
                "group": renal.STRATA[i],
                "indexed": indexed,
                "absolute": flow,
                "glucose": glucose,
                "pre": pre,
                "post": post,
                "change": post - pre,
                "error": post - pre - jp["adjusted"][i],
            }
        )
    return {
        "rows": rows,
        "mae": mean(abs(r["error"]) for r in rows),
        "gross_mae": mean(
            abs(row[k] - jp[k + "_g"][i])
            for i, row in enumerate(rows)
            for k in ("pre", "post")
        ),
    }


def _loss(rows):
    return mean(abs(p - y) for p, y in rows)


def errors(groups):
    ys = obs.readings()
    points = {k: [] for k in (*obs.GROUPS, "gross", "total", "recovered", "fasting")}
    for key, sim in groups.items():
        for j, r in enumerate(sim["steps"], 1):
            a = ys[key]["active"][j]
            p = ys[key]["placebo"][j]
            points[key].append((r["difference"], a - p))
            points["gross"] += [(r["active"], a), (r["placebo"], p)]
        for arm in obs.ARMS:
            y = ys[key][arm][0]
            if y is not None:
                points["fasting"].append((sim["fasting"][arm], y))
        points["total"].append((sim["total_g"][2], obs.TABLE[key]["total_g"][2]))
        points["recovered"].extend(
            zip(
                sim["recovered_mg_min"][:2],
                obs.TABLE[key]["recovered_mg_min"][:2],
                strict=True,
            )
        )
    return points


def score(groups):
    e = errors(groups)
    return {k: _loss(rows) for k, rows in e.items()} | {
        "pooled": _loss(e["MODY"] + e["T2D"])
    }


def interval(a, b, margin):
    """Sharp bounds on the average paired difference of absolute errors.

    Each observation may move independently. Its contribution is monotone
    (possibly flat) between any two forecasts, and flat outside them.
    """
    if not margin >= 0 or not math.isfinite(margin):
        raise ValueError("Nonnegative marker allowance")
    low = []
    high = []
    for (x, obs_a), (y, obs_b) in zip(a, b, strict=True):
        if obs_a != obs_b:
            raise ValueError("Different measurements")
        pair = [abs(x - u) - abs(y - u) for u in (obs_a - margin, obs_a + margin)]
        low.append(min(pair))
        high.append(max(pair))
    return [mean(low), mean(high)]


def compare(active, base):
    primary = errors(active)
    control = errors(base)
    delta = {k: _loss(rows) - _loss(control[k]) for k, rows in primary.items()}
    bounds = {
        k: interval(
            primary[k], control[k], obs.PIXELS / obs.SCALE * (1 if k == "gross" else 2)
        )
        for k in (*obs.GROUPS, "gross")
    }

    def check(d):
        return all(d[k] < 0 for k in bounds) and delta["total"] <= 0.5

    return {
        "delta_mae": delta,
        "bounds": bounds,
        "pass": check(delta),
        "robust_pass": check({k: v[1] for k, v in bounds.items()}),
    }


def protocol(steps):
    clamps = {}
    for timing in WINDOWS:
        estimate = {
            rule: {key: clamp(rule, key, timing, steps) for key in obs.GROUPS}
            for rule in RULES
        }
        clamps[timing] = {
            "predictions": estimate,
            "scores": {k: score(v) for k, v in estimate.items()},
            "primary": compare(estimate["capacity"], estimate["base"]),
        }
    jp = {}
    for label, hold, factor in (
        ("observed", False, 1.0),
        ("predose", True, 1.0),
        ("low", False, 0.85),
        ("high", False, 1.15),
    ):
        jp[label] = {k: study(k, steps, hold, factor) for k in RULES}
    return {"clamp": clamps, "japan": jp}


def convergence(a, b):
    rates = []
    totals = []
    jp = []
    for t in WINDOWS:
        f, g = (v["clamp"][t] for v in (a, b))
        if (
            f["primary"]["pass"] != g["primary"]["pass"]
            or f["primary"]["robust_pass"] != g["primary"]["robust_pass"]
        ):
            raise ArithmeticError("Step-sensitive primary result")
        for k in RULES:
            for key in obs.GROUPS:
                x, y = (v["predictions"][k][key] for v in (f, g))
                for u, v in zip(
                    [x["fasting"], *x["steps"]],
                    [y["fasting"], *y["steps"]],
                    strict=True,
                ):
                    rates.extend(
                        abs(u[name] - v[name])
                        for name in ("filtered", "placebo", "active", "difference")
                    )
                totals.extend(
                    abs(i - j) for i, j in zip(x["total_g"], y["total_g"], strict=True)
                )
    for name, m in a["japan"].items():
        for k, case in m.items():
            jp.extend(
                abs(i["change"] - j["change"])
                for i, j in zip(case["rows"], b["japan"][name][k]["rows"], strict=True)
            )
    return {"rate_mg_min": max(rates), "total_g": max(totals), "renal_g": max(jp)}


def run():
    obs.check()
    a, b = protocol(1), protocol(2)
    _, (primary, other), _ = setup()
    return {
        "plan": obs.ID,
        "inputs": {
            "threshold": [primary.threshold, other.threshold],
            "width": [primary.width, other.width],
            "scale": obs.SCALE,
            "origin": obs.ORIGIN,
            "pixels": obs.PIXELS,
            "markers": obs.CENTERS,
            "observed_mg_min": obs.readings(),
            "table": obs.TABLE,
            "japan": obs.JAPAN,
        },
        "halving": convergence(a, b),
        **a,
    }


def save(data, dest):
    path = Path(dest)
    path.write_text(json.dumps(simplify(data), allow_nan=False, indent=2) + "\n")
    observed = obs.readings()
    with path.with_suffix(".csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(
            [
                "schedule",
                "rule",
                "group",
                "stage",
                "start_min",
                "end_min",
                "mean_venous_ng_ml",
                "glucose_mg_dl",
                "filtered_mg_min",
                "placebo_mg_min",
                "active_mg_min",
                "difference_mg_min",
                "observed_placebo_mg_min",
                "observed_active_mg_min",
                "observed_difference_mg_min",
            ]
        )
        for timing, schedule in data["clamp"].items():
            for rule, groups in schedule["predictions"].items():
                for key, g in groups.items():
                    for j, r in enumerate([g["fasting"], *g["steps"]]):
                        pl, y = (observed[key][arm][j] for arm in obs.ARMS)
                        writer.writerow(
                            simplify(
                                [
                                    timing,
                                    rule,
                                    key,
                                    j,
                                    r["start"],
                                    r["stop"],
                                    r["plasma"],
                                    r["glucose"],
                                    r["filtered"],
                                    r["placebo"],
                                    r["active"],
                                    r["difference"],
                                    pl,
                                    y,
                                    None if pl is None else y - pl,
                                ],
                                6,
                            )
                        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--verify-sources", type=Path)
    args = parser.parse_args()
    if args.verify_sources:
        obs.validate(args.verify_sources)
    result = run()
    save(result, args.out)
    print(result["halving"])
    for name, record in result["clamp"].items():
        print(name, record["primary"])
