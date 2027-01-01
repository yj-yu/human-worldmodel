"""Conditional oral glucose and empagliflozin interaction exercise.

See EXPOSURE_OGTT_PLAN.md. Pharmacokinetic input uses the observed
adjusted area ratio. No dose choice or individual efficacy prediction.
"""

from __future__ import annotations

import argparse
import csv
import itertools
import json
import math
from dataclasses import asdict, dataclass, replace
from functools import lru_cache
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import INDEX, SINK, STATES, Circulation

from . import exposure_clamp as c
from . import exposure_ogtt_data as d
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
DRINK = 75.0
PK = d.PK["empagliflozin"]
RATIO, LOW, HIGH = PK["area_ratio"]
GLU = d.PD["glucose"]["mean"]
INS = d.PD["insulin"]["mean"]
WHICH = ("signal", "clearance")


@dataclass(frozen=True)
class Protocol:
    volume: float = 14.0
    fraction: float = 0.8
    rate: float = 2.0
    filtration: float = 100.0
    fasting: float = d.FBG
    wait: int = 30
    end: int = 240
    rule: str = "fraction"

    def __post_init__(self):
        for x, a, b in [
            (self.volume, 10, 20),
            (self.fraction, 0, 1),
            (self.rate, 0.5, 6),
            (self.filtration, 10, 180),
            (self.fasting, 80, 200),
        ]:
            if type(x) not in (float, int) or not a <= x <= b:
                raise ValueError("Outside aggregate sensitivity range")
        if (
            type(self.wait) is not int
            or self.wait not in (25, 30, 35)
            or type(self.end) is not int
            or self.end not in (210, 240)
            or self.rule not in ("base", "fraction", "capacity")
        ):
            raise ValueError("Unspecified collection or response")


def adjust(p, ratio):
    """Apparent clearance-only perturbation. Preserve F and renal fraction."""
    z = p.disposition()
    return Circulation.from_apparent(
        clearance=1000.0 / z["auc"] / ratio,
        availability=z["availability"],
        parent=z["urine"],
        **{
            k: v
            for k, v in asdict(p).items()
            if k not in ("absorbed", "renal", "hepatic")
        },
    )


@lru_cache(maxsize=32)
def periodic(ratio=1.0, steps=1):
    """Solve exact repeat steady state on the 20 transient states."""
    if (
        ratio not in (1.0, RATIO, LOW, HIGH)
        or type(steps) is not int
        or steps not in (1, 2, 4)
    ):
        raise ValueError("Unexpected exposure grid")
    p = c.setup()[0]
    if ratio != 1.0:
        p = adjust(p, ratio)
    n = len(STATES) - len(SINK)
    if tuple(STATES[n:]) != tuple(SINK):
        raise ArithmeticError("Sink order")
    Q = c.pk.generator(p)[:n, :n]
    dt = 1.0 / (60 * steps)
    tick = c.pk.matrix(p, dt)[:n, :n]
    day = np.linalg.matrix_power(tick, 24 * 60 * steps)
    dose = np.eye(n)[INDEX["start"]] * c.DOSE
    y = np.linalg.solve((np.eye(n) - day).T, dose)
    scale = 1000.0 / p.capacity()["vein"]
    start = y.copy()
    trace = []
    for _ in range(24 * 60 * steps):
        trace.append(float(y[INDEX["vein"]] * scale))
        y = y @ tick
    error = float(np.max(abs(y + dose - start)))
    # Balance over a repeat interval equals the contribution of one event
    # integrated over all time. Cross-check analytic area and sample quadrature.
    area = float(np.linalg.solve(-Q.T, dose)[INDEX["vein"]] * scale)
    if (
        error > 1e-7
        or min(trace) < 0
        or not math.isclose(area, p.disposition()["auc"] * c.DOSE, rel_tol=1e-8)
    ):
        raise ArithmeticError("Periodic concentration or area")
    return tuple(trace), area, error


@lru_cache(maxsize=32)
def exposure(ratio=1.0, shape="signal", steps=1):
    if shape not in WHICH or ratio not in (1.0, RATIO, LOW, HIGH):
        raise ValueError("Check ratio and shift")
    p, area, err = periodic(ratio if shape == "clearance" else 1.0, steps)
    signal = ratio if shape == "signal" else 1.0
    scale = PK["area"][0] / periodic(1.0, steps)[1] * signal
    vals = tuple(float(x * scale) for x in p)
    peak = max(vals)
    return vals, {
        "original_area": area,
        "scale": scale,
        "area": area * scale,
        "mean_area": sum(vals) / (60 * steps),
        "peak": peak,
        "peak_min": vals.index(peak) / steps,
        "periodic_error": err,
    }


@lru_cache(maxsize=128)
def arrival(rate, end, steps):
    """Cumulative unit gamma input at 0, 0.5, 1, ... grid steps."""

    def f(j):
        a = j * rate / (120 * steps)
        return 1.0 - (1.0 + a) * math.exp(-a)

    return tuple(f(i) for i in range(2 * end * steps + 1))


@lru_cache(maxsize=128)
def signals(rule, fasting, wait, end, ratio, shape, steps):
    """Left and center drug effects. Renal loss concentration is mg/dL."""
    cp, _ = exposure(ratio, shape, 2 * steps)
    p = c.setup()[1][0]
    data = []
    part = cp[wait * steps * 2 : (wait + end) * steps * 2]
    for conc in part:
        h = p.response.fraction(conc)
        t = p.for_fraction(h) if rule == "capacity" else p.threshold
        # U(G)-U(G0) cancels the same smooth-loss offset.
        intercept = p.width * math.log1p(math.exp((fasting - t) / p.width))
        data.append((0.0 if rule == "capacity" else h, t, intercept))
    return tuple(data)


def simulate(a, k, ratio=1.0, shape="signal", steps=1, *, history=False):
    """Integrate grams added to the central pool above fasting after a drink.

    Exact appearance increments, midpoint sink rates. The model is for
    incremental area and does not estimate a participant's fasting state.
    """
    if type(k) not in (float, int) or not 0 <= k <= 10:
        raise ValueError("Invalid effective net rate")
    if type(steps) is not int or steps not in (1, 2):
        raise ValueError("Unspecified clock")
    p = c.setup()[1][0]
    dt = 1.0 / (60.0 * steps)
    amount = DRINK * a.fraction
    arrival_curve = arrival(a.rate, a.end, steps)
    pd = signals(a.rule, a.fasting, a.wait, a.end, ratio, shape, steps)
    per_g = 100.0 / a.volume
    flow = 0.0006 * a.filtration
    s = p.width
    area = mass = renal = other = 0.0
    rows = []
    cp = exposure(ratio, shape, steps)[0]

    def output(i):
        return [
            i // steps,
            cp[i + a.wait * steps],
            a.fasting + mass * per_g,
            area,
            amount * arrival_curve[2 * i],
            mass,
            renal,
            other,
        ]

    def extra(x, effect):
        h, t, left = effect
        if a.rule == "base":
            return flow * h * x
        lg = s * math.log1p(math.exp((a.fasting + x - t) / s)) - left
        return flow * (h * x + (1.0 - h) * lg)

    if history:
        rows.append(output(0))
    for i in range(a.end * steps):
        j = 2 * i
        incoming = amount * (arrival_curve[j + 1] - arrival_curve[j])
        first = k * mass + extra(mass * per_g, pd[j])
        mid = mass + incoming - 0.5 * dt * first
        loss = dt * extra(mid * per_g, pd[j + 1])
        drain = dt * k * mid
        area += dt * per_g * mid
        renal += loss
        other += drain
        mass += amount * (arrival_curve[j + 2] - arrival_curve[j]) - loss - drain
        if min(mass, loss, drain) < -1e-9:
            raise ArithmeticError("Nonphysical glucose balance")
        if history and (i + 1) % steps == 0:
            rows.append(output(i + 1))
    recovery = amount * arrival_curve[-1]
    if not math.isfinite(area) or abs(mass + renal + other - recovery) > 1e-8:
        raise ArithmeticError("Incremental mass imbalance")
    return {
        "area": area,
        "appearance": recovery,
        "retained": mass,
        "renal": renal,
        "other": other,
        "k": k,
        "fraction": a.fraction,
        **({"rows": rows} if history else {}),
    }


def solve(fn, target, lower=0.0, upper=10.0):
    """Find a bracketing root without accepting an infeasible boundary."""
    a = fn(lower) - target
    b = fn(upper) - target
    if a * b > 0.0:
        return None
    for _ in range(42):
        mid = (lower + upper) * 0.5
        error = fn(mid) - target
        if abs(error) < 1e-8:
            return mid
        if error * a <= 0:
            upper = mid
        else:
            lower = mid
    return 0.5 * (lower + upper)


def predict(a, ratio=RATIO, shape="signal", steps=1):
    k = solve(lambda x: simulate(a, x, steps=steps)["area"], GLU[0])
    if k is None:
        return None
    return simulate(a, k, ratio, shape, steps)


def panel(a, steps):
    prediction = predict(a, steps=steps)
    if prediction is None:
        raise ArithmeticError("Reference net rate infeasible")
    k = prediction["k"]
    sink = solve(lambda x: simulate(a, x, RATIO, steps=steps)["area"], GLU[1])
    source = solve(
        lambda x: simulate(replace(a, fraction=x), k, RATIO, steps=steps)["area"],
        GLU[1],
        upper=1.0,
    )
    if sink is None or source is None:
        raise ArithmeticError("Conditional fit infeasible")
    insulin = INS[1] / INS[0]
    action = insulin * d.IS[1] / d.IS[0]
    paths = {}
    cases = [
        ("single", a, k, 1.0, "signal"),
        ("signal", a, k, RATIO, "signal"),
        ("clearance", a, k, RATIO, "clearance"),
        ("insulin", a, k * (1.0 + insulin) / 2, RATIO, "signal"),
        ("action", a, k * (1.0 + action) / 2, RATIO, "signal"),
        ("sink", a, sink, RATIO, "signal"),
        ("appearance", replace(a, fraction=source), k, RATIO, "signal"),
    ]
    for name, v, x, r, model in cases:
        z = simulate(v, x, r, model, steps, history=True)
        z["error"] = z["area"] - GLU[0 if name == "single" else 1]
        paths[name] = z
    return paths


def sensitivity():
    results = []
    failures = []
    for v, f, rate, gfr, g0, ratio in itertools.product(
        (11.2, 16.8),
        (0.65, 0.95),
        (1.5, 3.0),
        (70.0, 130.0),
        (137.9, 182.9),
        (LOW, HIGH),
    ):
        a = Protocol(v, f, rate, gfr, g0)
        y = predict(a, ratio)
        params = {**asdict(a), "ratio": ratio}
        if y is None:
            failures.append(params)
        else:
            results.append(
                {**params, "k": y["k"], "area": y["area"], "error": y["area"] - GLU[1]}
            )
    other = {
        "early": Protocol(wait=25),
        "late": Protocol(wait=35),
        "tablet": Protocol(end=210),
        "base": Protocol(rule="base"),
        "capacity": Protocol(rule="capacity"),
    }
    return {
        "corners": results,
        "infeasible": failures,
        "extra": {k: predict(v) for k, v in other.items()},
    }


def evaluate():
    a = Protocol()
    paths = panel(a, 1)
    half = panel(a, 2)
    checks = {
        key: {
            q: abs(v[q] - half[key][q])
            for q in ("area", "k", "renal", "fraction", "other", "retained")
        }
        for key, v in paths.items()
    }
    pk = {}
    for model in WHICH:
        arms = {}
        for key, r in (
            ("single", 1.0),
            ("observed", RATIO),
            ("low", LOW),
            ("high", HIGH),
        ):
            arm = exposure(r, model)[1]
            arms[key] = {
                **arm,
                "ratio": r,
                "peak_ratio": arm["peak"] / exposure()[1]["peak"],
                "glucose": predict(a, r, model)["area"],
            }
        pk[model] = arms
    return {
        "plan": d.PLAN,
        "protocol": asdict(a),
        "pk": pk,
        "history": paths,
        "halving": checks,
        "sensitivity": sensitivity(),
        "observations": {"pk": d.PK, "pd": d.PD, "sensitivity": d.IS},
    }


COLUMNS = [
    "drink_min",
    "empagliflozin_ng_ml",
    "glucose_mg_dl",
    "iauc_mg_h_dl",
    "arrived_g",
    "retained_g",
    "extra_urine_glucose_g",
    "net_other_g",
]


def save(result, dest):
    summary = {
        **result,
        "history": {
            k: {col: x for col, x in v.items() if col != "rows"}
            for k, v in result["history"].items()
        },
    }
    dest.write_text(json.dumps(simplify(summary), indent=2, allow_nan=False) + "\n")
    with dest.with_suffix(".csv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(["scenario", *COLUMNS])
        for key, data in result["history"].items():
            for row in data["rows"]:
                out.writerow([key, *simplify(row, 8)])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--sources", type=Path)
    args = parser.parse_args()
    if args.sources:
        d.validate(
            args.sources / "PMC13287472.1.xml", args.sources / "NCT03790787.json"
        )
    result = evaluate()
    save(result, args.out)
    for k, v in result["history"].items():
        print(k, v["area"], v["error"], v["other"], v["renal"])
    print("feasible", len(result["sensitivity"]["corners"]))
