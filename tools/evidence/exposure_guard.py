"""Can an early and late calibration share conservative mass trajectories?

Exploratory after exposure_tail.py. No input concentration after six hours
enters a held group's fit. Full study omissions include normal controls.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from dataclasses import replace
from itertools import product
from pathlib import Path

import numpy as np

from . import exposure_tail as t

p = t.p
w = t.w
OUT = Path(__file__).with_suffix(".json")
GRID = tuple(product((0.70, 0.85, 1.0, 1.15), (1.0, 1.5, 2.0, 3.0), (0.5, 1.0, 2.0)))
BASE = (1.0, 1.0, 1.0)
SLOW = (1.0, 2.0, 1.0)
CLOCK = t.CLOCK


def adjust(path, key):
    """Fix oral availability and renal share, change CL and exchange."""
    if key not in GRID:
        raise ValueError("Choose a planned grid cell")
    return scale_disposition(path, *key)


def scale_disposition(path, k, m, r):
    """Keep each route feasible when rescaling clearance and exchange."""
    if not all(np.isfinite(x) and x > 0 for x in (k, m, r)):
        raise ValueError("Expected positive multipliers")
    d = path.disposition()
    cr, ch = d["renal_clearance"] * k, d["other_clearance"] * k
    qr, qh = path.delivery
    if cr >= qr or ch >= qh:
        raise ValueError("Proposed clearance exceeds delivery")
    # Invert the two local extraction equations to maintain systemic F.
    q = replace(
        path,
        renal=cr / (1.0 - cr / qr),
        hepatic=ch / (1.0 - ch / qh),
        absorbed=d["availability"] / (1.0 - ch / qh),
        slow=m * path.slow,
        ps=r * path.ps,
    )
    out = q.disposition()
    if (
        abs(out["availability"] - d["availability"]) > 1e-10
        or abs(out["urine"] - d["urine"]) > 1e-10
        or abs(k * out["auc"] - d["auc"]) > 1e-8
    ):
        raise ArithmeticError("Reference fate")
    return q


def pool(egfr, order):
    return [
        (z, p.kidney.variant(v, egfr, "power") if egfr != 100 else v, pr)
        for z, v, pr in p.model.w.prior("fast", order)
    ]


def support(paths, key):
    candidates = [(kind, adjust(v, key), pr) for kind, v, pr in paths]
    net = p.model.assemble(CLOCK, 1, 1, "direct", candidates, limit=96)
    if (
        net.error > 1e-7
        or not np.isclose(net.weights.sum(), 1.0)
        or tuple(net.clock) != CLOCK
    ):
        raise ArithmeticError("Circuit check failed")
    return net


def code(key):
    return "x".join(f"{z:g}" for z in key)


def compute(groups, order=3, subset=GRID):
    outputs = {k: {} for k in groups}
    for g in sorted({v["egfr"] for v in groups.values()}):
        names = [k for k, v in groups.items() if v["egfr"] == g]
        paths = pool(g, order)
        for key in subset:
            net = support(paths, key)
            for name in names:
                v = groups[name]
                draws = [v["early"][h] for h in (1, 2, 6)]
                fit = t.predict(net, v["mg"], draws, v["through"])
                outputs[name][code(key)] = fit
        print(order, g, names, len(subset), flush=True)
    return outputs


PLAN = "b813e8f844978909fcbdb089d7b16213803335a9"
METHODS = (
    "base",
    "double",
    "exchange",
    "unconstrained",
    "fixed_clearance",
    "fixed_storage",
    "single",
    "per_study",
)
TRAINED = METHODS[2:]


def subset(method):
    if method not in TRAINED:
        raise ValueError("Unknown training method")
    if method == "fixed_storage":
        return tuple(q for q in GRID if q[1:] == (1.0, 1.0))
    if method == "fixed_clearance":
        return tuple(q for q in GRID if q[0] == 1.0)
    return GRID


def inputs(groups, models, cells):
    """Every row is candidate minus observed, before taking absolute values."""
    rows = []
    labs = [code(q) for q in cells]
    for k, v in groups.items():
        peak = max(v["early"].values())
        c = np.array([models[k][j]["c"] for j in labs])

        def obs(outcome, h, y, clock=c):
            error = clock[:, CLOCK.index(h)] - y
            return outcome, h, y, error

        series = [
            (
                "recovery",
                v["through"],
                v["measured"],
                np.array([models[k][j]["percent"] for j in labs]) - v["measured"],
            )
        ]
        series.extend(obs("late", h, y) for h, y in v["later"].items())
        series.extend(obs("first", h, y) for h, y in v["early"].items() if h > 6)
        for endpoint, h, y, error in series:
            if endpoint == "first":
                error = 100 * error / peak
            rows.append((k, v["study"], endpoint, h, y, error))
    return rows


def coefficients(rows, endpoint, only=None):
    """Weights on absolute residuals, including nested study means."""
    bins = defaultdict(lambda: defaultdict(list))
    for i, (k, study, e, *_) in enumerate(rows):
        if e == endpoint and (only is None or study == only):
            bins[study][k].append(i)
    wgt = np.zeros(len(rows))
    for groups in bins.values():
        for ids in groups.values():
            wgt[ids] = 1 / (len(bins) * len(groups) * len(ids))
    if not np.isclose(wgt.sum(), 1):
        raise ValueError("Empty study for constraint")
    return wgt


def solve(rows, cells, method):
    from scipy.optimize import linprog

    d = np.array([a[-1] for a in rows])
    n, m = d.shape
    if BASE not in cells or not np.isfinite(d).all():
        raise ValueError("Need baseline")
    first = coefficients(rows, "first")
    recovery = coefficients(rows, "recovery")
    late = coefficients(rows, "late")
    penalty = 0.01 * np.mean(np.log(np.asarray(cells)) ** 2, axis=1)
    cost = late * np.array([1 / (1.0 + a[4]) + 0.05 for a in rows])
    ref = np.abs(d[:, cells.index(BASE)])
    bound = []
    if method == "per_study":
        bound = [
            coefficients(rows, k, s)
            for s in sorted({a[1] for a in rows})
            for k in ("first", "recovery")
        ]
    elif method != "unconstrained":
        bound = [first, recovery]
    if method == "single":
        valid = np.array(
            [
                max(w @ (np.abs(d[:, j]) - ref) for w in bound) <= 1.0e-10
                for j in range(m)
            ]
        )
        loss = cost @ np.abs(d) + penalty
        best = int(np.argmin(np.where(valid, loss, np.inf)))
        weights = np.eye(m)[best]
    else:
        # z >= |D w|. Additional rows bound averages of z by the
        # corresponding reference errors, all within training groups.
        mats = [np.hstack((d, -np.eye(n))), np.hstack((-d, -np.eye(n)))]
        rhs = [np.zeros(2 * n)]
        if bound:
            mats.append(np.hstack((np.zeros((len(bound), m)), np.asarray(bound))))
            rhs.append(np.array([x @ ref for x in bound]))
        res = linprog(
            np.r_[penalty, cost],
            A_ub=np.vstack(mats),
            b_ub=np.concatenate(rhs),
            A_eq=np.r_[np.ones(m), np.zeros(n)][None, :],
            b_eq=[1.0],
            bounds=(0, None),
            method="highs",
            options={
                "primal_feasibility_tolerance": 1.0e-9,
                "dual_feasibility_tolerance": 1.0e-9,
            },
        )
        if not res.success:
            raise ArithmeticError(res.message)
        weights = res.x[:m].copy()
        weights[weights < 1e-10] = 0.0
        weights /= weights.sum()
    if not np.isclose(weights.sum(), 1) or weights.min() < 0:
        raise ArithmeticError("Mixture weights")
    delta = np.abs(d @ weights)
    if any(w @ (delta - ref) > 1e-7 for w in bound):
        raise ArithmeticError("Training constraint")
    return {
        "weights": {code(q): z for q, z in zip(cells, weights, strict=True) if z > 0},
        "cost": cost @ delta + weights @ penalty,
        "primary": cost @ delta,
        "first": [first @ ref, first @ delta],
        "recovery": [recovery @ ref, recovery @ delta],
    }


def train(groups, models, held, also=None):
    if held not in t.STUDIES or (
        also is not None and (also == held or also not in t.STUDIES)
    ):
        raise ValueError("Publication required")
    chosen = {k: v for k, v in groups.items() if v["study"] not in {held, also}}
    if {v["study"] for v in chosen.values()} != set(t.STUDIES) - {held, also}:
        raise ValueError("Incomplete training")
    names = TRAINED if also is None else ("exchange",)
    result = {"training": [s for s in t.STUDIES if s not in {held, also}]}
    result.update(
        base={"weights": {code(BASE): 1.0}}, double={"weights": {code(SLOW): 1.0}}
    )
    for k in names:
        cells = subset(k)
        result[k] = solve(inputs(chosen, models, cells), cells, k)
    return result


def mix(raw, weights):
    if (
        not np.isclose(sum(weights.values()), 1, atol=1e-7, rtol=0.0)
        or min(weights.values()) < 0
    ):
        raise ValueError("Invalid path weights")
    return {
        key: sum(v * np.asarray(raw[name][key]) for name, v in weights.items())
        for key in ("c", "area", "percent")
    }


def predict(v, candidate):
    blood = candidate["c"]
    return {
        **t.score(v, candidate),
        "percent": float(candidate["percent"]),
        "area": float(candidate["area"]),
        "recovery": abs(float(candidate["percent"]) - v["measured"]),
        "earlier": {h: blood[CLOCK.index(h)] for h in v["early"] if h > 6},
        "draws": [blood[CLOCK.index(h)] for h in (1, 2, 6)],
    }


def estimate(groups, models, folds, methods):
    results = {}
    for k, v in groups.items():
        fold = folds[v["study"]]
        if v["study"] in fold["training"]:
            raise ValueError("Leakage")
        fits = {
            name: predict(v, mix(models[k], fold[name]["weights"])) for name in methods
        }
        results[k] = {**v, "fit": fits}
    return results


def outcomes(rows, methods):
    overall = t.aggregate(rows, methods)
    studies = sorted({v["study"] for v in rows.values()})
    by = {
        study: t.aggregate(
            {k: v for k, v in rows.items() if v["study"] == study}, methods
        )
        for study in studies
    }
    return {"overall": overall, "trials": by, "verdict": t.verdict(overall, by)}


def compare(groups, models):
    folds = {s: train(groups, models, s) for s in t.STUDIES}
    rows = estimate(groups, models, folds, METHODS)
    old = json.loads(t.OUT.read_text())
    for k, v in rows.items():
        for current, prior in (("base", "base"), ("double", "exchange")):
            a = v["fit"][current]
            b = old["groups"][k]["fit"][prior]
            for f in ["mae", "malr", "first", "percent", "area", "c24"]:
                np.testing.assert_allclose(a[f], b[f], rtol=1.0e-8, atol=1e-7)
    checks = ("base", "exchange")
    drop = {}
    for remove in t.STUDIES:
        leave = {k: v for k, v in rows.items() if v["study"] != remove}
        less = {s: train(groups, models, s, remove) for s in t.STUDIES if s != remove}
        fewer = estimate(leave, models, less, checks)
        drop[remove] = {
            "test": t.aggregate(leave, checks),
            "retrain": outcomes(fewer, checks),
            "folds": less,
        }
    impaired = t.aggregate(
        {
            k: v
            for k, v in rows.items()
            if v["study"] in t.s.PRIMARY and v["group"] != "normal"
        },
        METHODS,
    )
    separate = {
        str(h): t.aggregate(
            {k: v for k, v in rows.items() if v["through"] == h}, METHODS
        )
        for h in (24, 96)
    }
    by_time = {
        str(int(h)): t.secondary(rows, lambda t, y, c, h=h: t == h, METHODS)
        for h in CLOCK
        if h > 24
    }
    return dict(
        plan=PLAN,
        folds=folds,
        pooled={
            name: solve(inputs(groups, models, subset(name)), subset(name), name)
            for name in TRAINED
        },
        groups=rows,
        **outcomes(rows, METHODS),
        drop=drop,
        impaired=impaired,
        by_time=by_time,
        by_window=separate,
        above_one=t.secondary(rows, lambda t, y, c: y >= 1, METHODS),
        omit_last=t.secondary(rows, lambda t, y, c: t != max(c), METHODS),
    )


def refine(groups, stored):
    if stored["plan"] != PLAN:
        raise ValueError("Unknown training run")
    methods = ("base", "exchange", "fixed_clearance")
    models = {}
    for egfr in sorted({v["egfr"] for v in groups.values()}):
        batch = {k: v for k, v in groups.items() if v["egfr"] == egfr}
        selected = {
            k
            for v in batch.values()
            for name in methods
            for k in stored["folds"][v["study"]][name]["weights"]
        }
        models.update(
            compute(batch, 5, tuple(key for key in GRID if code(key) in selected))
        )
    rows = estimate(groups, models, stored["folds"], methods)
    return dict(plan=PLAN, **outcomes(rows, methods), groups=rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("recovery", type=Path)
    parser.add_argument("--refine", action="store_true")
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    data = t.load(args.folder, args.recovery)
    if args.refine:
        result = refine(data, json.loads(OUT.read_text()))
        dst = OUT.with_name("exposure_guard_refined.json")
    else:
        result = compare(data, compute(data))
        dst = OUT
    (args.out or dst).write_text(
        json.dumps(w.simplify(result), indent=2, allow_nan=False) + "\n"
    )
    print(result["overall"])
    print(result["verdict"])
