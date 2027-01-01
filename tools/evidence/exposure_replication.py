"""Score new group concentration files after the regional estimator lock.

See EXPOSURE_CIRCUITS_PLAN.md and EXPOSURE_CURATED.md. Metrics for
individual cohorts describe mean profiles, never individual participants.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np

from . import exposure_curated as src
from . import exposure_filter as empirical
from . import exposure_model as m
from . import exposure_reweight as w
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PRIMARY = {
    "Chen2020": ["chen_fast", "chen_fed"],
    "Li2020": ["li_fast", "li_fed"],
    "Macha2013d": ["vera0"],
    "Macha2014": ["shared", "gem0"],
}
CLINICAL = {
    "Zhao2015": ["zhao10", "zhao25"],
    "Heise2013": ["heise10", "heise25"],
    "Sarashina2014": ["normal", "mild", "moderate", "severe"],
}
EXTRA = {"Hailat2022": ["hailat_fast", "hailat_fed"], "triple": ["triple"]}
TWENTY_FIVE = {
    "li_fast",
    "li_fed",
    "vera0",
    "gem0",
    "zhao25",
    "heise25",
    "normal",
    "mild",
    "moderate",
    "severe",
}
MEALS = {"chen_fed", "li_fed", "gem0", "hailat_fed"}
SENSITIVITY = ["shared", "li_fast", "heise10", "heise25", "gem0", "rif0", "prob0"]


def predictions(meal, mg, t, prefix, order=3):
    design = (meal, mg, 1, tuple(t), order)
    bank = w.design(*design)
    small = w.design(*design, True)
    old = empirical.Bank(meal, mg)
    y = old.update(prefix).mean(old.design(t))
    prior = bank.weights @ bank.design
    post = bank.condition(prefix)
    cp = {"bank": post["plasma"], "empirical": y, "prior": prior}
    if len(prefix):
        probes = (bank.weights @ bank.probes)[: len(prefix)]
        cp.update(
            gain=prior * np.exp(np.mean(np.log(prefix / probes))),
            simple=prior * prefix[-1] / probes[-1],
            support=small.condition(prefix)["plasma"],
        )
    return cp, post


def arm(values, k, switch=False, order=3):
    meal = "fed" if ((k in MEALS) != switch) else "fast"
    mg = 25 if k in TWENTY_FIVE else 10
    time = np.array(sorted(values), dtype=float)
    raw = np.array([values[t] for t in time])
    history = []
    rows = {}
    for cut in [0.0, *w.CLOCK]:
        mask = (time > cut) & (time <= 24.0)
        if cut:
            if cut not in values or mask.sum() < 3:
                break
            history.append(values[cut])
        predictions0, post = predictions(meal, mg, time, history, order)
        y = predictions0["bank"]
        error = y - raw
        j = np.flatnonzero(mask)[np.argmax(abs(error[mask]))]
        row = {
            "n": int(mask.sum()),
            "metrics": {
                name: w.score(pred, raw, time, cut)
                for name, pred in predictions0.items()
            },
            "inside": int((mask & (post["low"] <= raw) & (post["high"] >= raw)).sum()),
            "weights": post["weights"],
            "effective": post["effective"],
            "time": time[mask],
            "prediction": y[mask],
            "worst": {"hour": time[j], "observed": raw[j], "signed": error[j]},
            "last": {"hour": time[-1], "observed": raw[-1], "signed": error[-1]},
        }
        rows[str(int(cut))] = row
    return {"meal": meal, "mg": mg, "rows": rows}


def aggregate(arms, groups, cut):
    by = {}
    n, inside = 0, 0
    for study, keys in groups.items():
        items = [arms[k]["rows"][cut] for k in keys if cut in arms[k]["rows"]]
        if not items:
            continue
        n += sum(item["n"] for item in items)
        inside += sum(item["inside"] for item in items)
        by[study] = {
            name: {
                metric: np.mean([x["metrics"][name][metric] for x in items])
                for metric in scores
            }
            for name, scores in items[0]["metrics"].items()
        }
    if not by:
        return None
    final = {}
    for name, scores in next(iter(by.values())).items():
        result = {k: np.mean([z[name][k] for z in by.values()]) for k in scores}
        result["multiplicative"] = np.exp(result.pop("log"))
        final[name] = result
    return {"publications": list(by), "n": n, "inside": inside, "score": final}


def criterion(summary):
    s = summary["score"]
    return bool(
        len(summary["publications"]) >= 2
        and all(
            s["bank"][k] < s[ref][k]
            for ref in ("prior", "gain", "simple")
            for k in ("normalized", "multiplicative")
        )
        and s["bank"]["normalized"] < s["support"]["normalized"]
    )


def ratio_model(arm, food, t, events, paired, area):
    model = m.load()[1][arm]
    pk, _ = model.formulation(food)

    def c(p, n):
        return m.concentration(p, t[:, None] + 24.0 * np.arange(n)).sum(axis=1)

    # A separate approximate equilibrium comparison for the repeated
    # schedule. Applies a multiplier to the entire paired history.
    pk2 = replace(pk, clearance=pk.clearance / area)
    if events > 1:
        low, high = 0.05, 3.0
        for _ in range(50):
            s = 0.5 * (low + high)
            rel = replace(pk, clearance=pk.clearance * s).interval_auc(
                doses=paired
            ) / pk.interval_auc(doses=events)
            if rel > area:
                low = s
            else:
                high = s
        pk2 = replace(pk, clearance=pk.clearance * 0.5 * (low + high))
    return c(pk2, paired) / c(pk, events)


def interval(p, initial):
    """Circulating vein AUC over the next day, given all amounts at t=0."""
    n = len(w.r.STATES) - len(w.r.SINK)
    step = w.r.matrix(p, 24.0)
    end = initial @ step
    total = np.linalg.solve(-w.r.generator(p)[:n, :n].T, initial[:n] - end[:n])
    return 1000.0 * total[w.INDEX["vein"]] / p.capacity()["vein"]


def repeated(p, area):
    """Retain the previous five doses at reference kinetics. Switch on day 6."""
    from scipy.optimize import brentq

    daily = w.r.matrix(p, 24.0)
    unit = np.eye(len(w.STATES))[0]
    start = unit.copy()
    for _ in range(4):
        start = start @ daily + unit
    initial = start @ daily + unit
    d = p.disposition()
    ref = interval(p, start)

    def err(h):
        return interval(alter(p, d, h, 1.0), initial) - ref * area

    # The warfarin arm is close to unity. Keep the oral entry
    # fraction feasible at each step of the inversion.
    h = brentq(err, 0.7, 2.0)
    return alter(p, d, h, 1.0), initial, start


def dynamic(area, food, t, events, paired, rate=1.0):
    p = w.r.Circulation(**json.loads(w.r.OUT.read_text())[food])
    # Hold systemic F, relative clearances and volumes fixed. The
    # first-pass entry is recomputed for the new extraction fraction.
    d = p.disposition()
    if events == 1 and paired == 1:
        c = alter(p, d, area, rate)
        return w.r.plasma(c, w.paths(c, 1.0, 1, t)) / w.r.plasma(
            p, w.paths(p, 1.0, 1, t)
        )
    if events != 5 or paired != 6 or rate != 1.0:
        raise ValueError("Expected day 5 vs 6")
    c, start, ref = repeated(p, area)
    return np.array(
        [
            (start @ w.r.matrix(c, h))[w.INDEX["vein"]]
            / (ref @ w.r.matrix(p, h))[w.INDEX["vein"]]
            for h in t
        ]
    )


def alter(p, d, area, rate):
    from .exposure_circuits import build

    return build(
        d["auc"] * area,
        p.ka * rate,
        p.transit * rate,
        p.scale,
        p.slow,
        p.ps,
        d["availability"],
        d["urine"],
    )


def ddi(rows, key, agent):
    data = json.loads(OUT.with_name("exposure_transfer.json").read_text())["ddi"][
        "rows"
    ]
    r = next(d for d in data if d["agent"] == agent)
    area = r["auc"][0]
    a = rows[key + "0"]
    b = rows[key]
    t = np.array(sorted(set(a) & set(b)))
    observed = np.array([b[z] / a[z] for z in t])
    food = "fed" if key == "gem" else "fast"
    events, paired = (5, 6) if key == "war" else (1, 1)
    methods = {
        "stable": np.ones_like(t),
        "area": area * np.ones_like(t),
        "regional": dynamic(area, food, t, events, paired),
    }
    with np.errstate(invalid="ignore", divide="ignore"):
        for name in ("exchange", "alternate"):
            methods[name] = ratio_model(name, food, t, events, paired, area)
    errors = {}
    for name, y in methods.items():
        # For the earlier hard-delay model both numerator and denominator
        # can be zero. Compare all models on common support and separately
        # retain the full regional comparison from the first measurable mark.
        ok = t > 0.34
        if not np.all(np.isfinite(y[ok])) or ok.sum() < 1:
            raise ArithmeticError("Undefined comparison")
        errors[name] = np.abs(np.log(y[ok] / observed[ok])).mean()
    early = t <= 2.0
    late = t > 4.0

    def gmean(x):
        return np.exp(np.log(x).mean())

    return {
        "agent": agent,
        "trial": r["trial"],
        "meal": food,
        "auc": area,
        "peak_ratio": r["peak"][0],
        "time": t,
        "observed_ratio": observed,
        "regional": methods["regional"],
        "reg_log_error_full": np.abs(np.log(methods["regional"] / observed)).mean(),
        "errors_log": errors,
        "early": [gmean(y[early]) for y in (observed, methods["regional"])],
        "late": [gmean(y[late]) for y in (observed, methods["regional"])],
    }


def run(folder):
    data = src.study(folder)
    groups = {**PRIMARY, **CLINICAL, **EXTRA}
    arms = {k: arm(data[k], k) for keys in groups.values() for k in keys}
    other = {
        k: arm(data[k], k, switch=(k not in ("prob0", "rif0"))) for k in SENSITIVITY
    }
    results = {}
    for name, subset in (
        ("primary", PRIMARY),
        ("clinical", CLINICAL),
        ("new", dict(list(PRIMARY.items())[:2])),
    ):
        results[name] = {v: aggregate(arms, subset, v) for v in ("0", "1", "2", "4")}
    results["passed"] = criterion(results["primary"]["2"])
    results["sensitivity"] = {}
    for k in SENSITIVITY:
        label = "shared" if k in ("prob0", "rif0") else k
        if any(label in z for z in PRIMARY.values()):
            results["sensitivity"][k] = aggregate(
                {**arms, label: other[k]}, PRIMARY, "2"
            )
    agents = {
        "prob": "probenecid",
        "rif": "rifampicin",
        "gem": "gemfibrozil",
        "vera": "verapamil",
        "war": "warfarin",
    }
    return simplify(
        {
            "plan": src.PLAN,
            "source": src.COMMIT,
            "results": results,
            "arms": arms,
            "other": other,
            "ddi": {k: ddi(data, k, agent) for k, agent in agents.items()},
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = run(args.folder)
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(report["results"]["passed"])
    for label in ("primary", "clinical", "new"):
        result = report["results"][label]["2"]
        print(
            label,
            result["n"],
            {k: round(v["normalized"] * 100.0, 2) for k, v in result["score"].items()},
        )
