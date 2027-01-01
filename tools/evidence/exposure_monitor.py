"""Time-conditional plasma and recovery in nine adult studies.

Experimental extension of the regional single-event model after failure
of the five-publication calibration. See EXPOSURE_MONITOR_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from itertools import pairwise, product
from pathlib import Path

import numpy as np

from . import exposure_tail_test as b

a = b.a
t = b.t
p = a.p
PLAN = "fdd2ac72624b4d420ebceda0c11f8480cb96cfec"
OUT = Path(__file__).with_suffix(".json")
STUDIES = (*t.STUDIES, *b.r.PRIMARY)
PRIMARY = tuple(k for ids in b.r.PRIMARY.values() for k in ids)
CLOCK = (0, 1, 2, 6, 12, 23, 24, 34, 36, 47, 48, 71, 72, 96)
PREFIX = (1, 2, 6)
PANELS = ("six", "noon", "last", "both")
TRIPLES = tuple(product((0.8, 1.0, 1.25), (0.5, 1.0, 2.0), (0.5, 1.0, 2.0)))
PROB = (0.25, 0.50, 0.25)


def inputs():
    """Use the two digest-checked archives at the plan commit."""
    rows = {}
    for path, plan in ((a.OUT, a.PLAN), (b.OUT, b.PLAN)):
        src = json.loads(path.read_text())
        if src["plan"] != plan or set(rows) & set(src["groups"]):
            raise ValueError("Study lineage")
        for k, v in src["groups"].items():
            early, later = (
                {float(h): y for h, y in v[key].items()} for key in ("early", "later")
            )
            row = {
                key: y for key, y in v.items() if key not in ("early", "later", "fit")
            }
            row.update(
                early=early,
                later=later,
                meal=v.get("meal", "fast"),
                egfr=v.get("egfr", 100.0),
            )
            if (
                not all(early[h] > 0 for h in (*PREFIX, 12, max(early)))
                or max(early) not in (23, 24)
                or min(later) <= 24
                or set(later) - set(CLOCK)
                or min(later.values()) < 0
            ):
                raise ValueError("Unexpected observation schedule")
            rows[k] = row
    if len(rows) != 30 or {v["study"] for v in rows.values()} != set(STUDIES):
        raise ValueError("Unexpected study or group")
    return rows


@dataclass(frozen=True)
class Prior:
    weights: np.ndarray
    absorbed: np.ndarray
    plasma: np.ndarray
    parent: np.ndarray
    error: float
    clock: np.ndarray

    def central(self):
        n = len(self.weights) // len(TRIPLES)
        j = TRIPLES.index(a.BASE)
        s = slice(j * n, (j + 1) * n)
        return Prior(
            self.weights[s] / self.weights[s].sum(),
            self.absorbed[s],
            self.plasma[s],
            self.parent[s],
            self.error,
            self.clock,
        )


def propagate(path, clock=CLOCK):
    """Direct single event at integral hours using the same positive steps."""
    if (
        len(clock) < 2
        or clock[0] != 0
        or clock[-1] > 96
        or any(type(k) is not int for k in clock)
        or any(i >= j for i, j in pairwise(clock))
    ):
        raise ValueError("Increasing integral hours from zero to at most 96")
    n = len(p.model.STATES)
    step = np.linalg.matrix_power(p.model.step(path)[:n, :n], 100)
    powers = [step]
    for _ in range(1, max(clock).bit_length()):
        powers.append(powers[-1] @ powers[-1])
    state = np.eye(n)[0]
    amounts = [state]
    for i, j in pairwise(clock):
        k = j - i
        while k:
            state = state @ powers[k.bit_length() - 1]
            k -= 1 << (k.bit_length() - 1)
        amounts.append(state)
    return np.array(amounts)


def bank(meal, g, order):
    if meal not in ("fast", "fed") or not 15 <= g <= 120 or order not in (1, 3, 5):
        raise ValueError("Outside study support")
    paths = a.pool(g, order) if meal == "fast" else list(p.model.w.prior(meal, order))
    if meal == "fed" and g != 100:
        raise ValueError("Fed impaired groups absent")
    return expand(paths)


def expand(paths):
    """Apply the same discrete exchange and clearance law to a new integration rule."""
    size = len(TRIPLES) * len(paths)
    weights, absorbed = np.empty((2, size))
    plasma, parent = np.empty((2, size, len(CLOCK)))
    error = 0.0
    i = 0
    for key, factors in zip(TRIPLES, product(PROB, repeat=3), strict=True):
        scale = np.prod(factors)
        for _, v, w in paths:
            q = a.scale_disposition(v, *key)
            m = propagate(q)
            error = max(error, abs(m.sum(axis=1) - 1.0).max(), -m.min())
            weights[i], absorbed[i] = scale * w, q.absorbed
            plasma[i] = m[:, p.model.VEIN] * (1000 / q.capacity()["vein"])
            parent[i] = m[:, p.model.URINE]
            i += 1
    if not (
        np.all(np.isfinite(plasma))
        and np.all(np.isfinite(parent))
        and error < 1e-7
        and np.isclose(weights.sum(), 1.0)
        and np.min(np.diff(parent, axis=1)) >= -1.0e-10
    ):
        raise ArithmeticError("Balance or cumulative outlet")
    return Prior(weights, absorbed, plasma, parent, float(error), np.array(CLOCK))


def panel(name, last):
    if name not in PANELS or last not in (23, 24):
        raise ValueError("Unknown timing panel")
    extra = {"six": (), "noon": (12,), "last": (int(last),), "both": (12, int(last))}
    return PREFIX + extra[name]


def posterior(net, mg, hours, observed, width=1.0, *, logcdf=p.e.log_phi):
    """Marginalize a common portal probability for the available draws."""
    if (
        hours not in {panel(u, l) for u in PANELS for l in (23, 24)}
        or width not in (0.5, 1.0, 2.0)
        or type(mg) not in (float, int)
        or not 1 <= mg <= 50
        or len(observed) != len(hours)
        or not all(type(y) in (float, int) and 0.001 <= y <= 5000 for y in observed)
    ):
        raise ValueError("Use the planned positive historical means")
    ix = np.searchsorted(net.clock, hours)
    if max(ix) >= len(net.clock) or not np.array_equal(net.clock[ix], hours):
        raise ValueError("Unknown times")
    q = mg * net.plasma[:, ix]
    if not np.all(q > 0):
        raise ValueError("Impossible plasma support")
    spread, six = p.SIX
    sigma = {**p.e.SIGMA, 6: six, 12: 0.08 * width, 23: 0.1 * width, 24: 0.1 * width}
    precision = np.array([sigma[t] ** -2 for t in hours])
    return p.e.condition(net, np.log(observed / q), precision, spread, logcdf=logcdf)


def observe(net, mg, hours, observed, width=1.0, *, logcdf=p.e.log_phi):
    adj = posterior(net, mg, hours, observed, width, logcdf=logcdf)
    w = adj.prob * adj.mean
    blood = mg * (w @ net.plasma)
    urine = 100 * (w @ net.parent)
    if (
        np.any(blood < 0)
        or np.any(np.diff(urine) < -1e-7)
        or max(urine) > 100 + 1e-7
        or not np.isfinite(urine).all()
        or not np.isfinite(blood).all()
    ):
        raise ArithmeticError("Bad posterior")
    return blood, urine


EXTRA = ("low", "high")
MECHANISTIC = (
    tuple(f"{prior}_{name}" for prior in ("narrow", "wide") for name in PANELS) + EXTRA
)
SIMPLE = tuple(
    f"{kind}_{name}" for kind in ("scale", "hold", "slope") for name in PANELS
)
BASE = "narrow_six"
MAIN = "wide_both"
REPORT = (*MECHANISTIC, *SIMPLE)
CHECK = (
    BASE,
    "narrow_both",
    "wide_six",
    "wide_noon",
    "wide_last",
    MAIN,
    "scale_both",
    "hold_both",
    "slope_both",
)


def forecast(net, mg, early):
    """Input interface deliberately excludes outcomes and group labels."""
    if not early or max(early) not in (23, 24):
        raise ValueError("Need an exact first-day clock")
    reference = net.central()
    results = {}
    for name in PANELS:
        hours = panel(name, max(early))
        y = [early[h] for h in hours]
        results["narrow_" + name] = observe(reference, mg, hours, y)
        results["wide_" + name] = observe(net, mg, hours, y)
        if name == "both":
            for key, width in zip(EXTRA, (0.5, 2.0), strict=True):
                results[key] = observe(net, mg, hours, y, width)
        first = results[BASE][0]
        h = hours[-1]
        log_slope = np.log(y[-1] / y[-2]) / (h - hours[-2])
        # Retain the literal two-point extrapolation even when plasma
        # is still rising at 6 h. This diagnostic has no mass model.
        results["scale_" + name] = (first * (y[-1] / first[CLOCK.index(h)]), None)
        results["hold_" + name] = (np.full(len(CLOCK), y[-1]), None)
        results["slope_" + name] = (
            y[-1] * np.exp(np.maximum(0, net.clock - h) * log_slope),
            None,
        )
    return results


def reduce_group(v, predictions):
    out = {}
    for key, (plasma, urine) in predictions.items():
        fit = {"later": {h: float(plasma[CLOCK.index(h)]) for h in v["later"]}}
        if urine is not None and "through" in v:
            fit["percent"] = float(urine[CLOCK.index(v["through"])])
        out[key] = fit
    return {"study": v["study"], "fit": out}


def predict_all(groups, order):
    rows = {}
    max_error = 0.0
    for meal, g in sorted({(v["meal"], v["egfr"]) for v in groups.values()}):
        net = bank(meal, g, order)
        max_error = max(max_error, net.error)
        for k, v in groups.items():
            if (v["meal"], v["egfr"]) != (meal, g):
                continue
            predictions = forecast(net, v["mg"], v["early"])
            rows[k] = reduce_group(v, predictions)
        print(order, meal, g, len(net.weights), net.error, flush=True)
    return rows, max_error


def references(data):
    keep = {k: v for k, v in data.items() if v["study"] in t.STUDIES or k in PRIMARY}
    if (
        len(keep) != 24
        or sum(len(v["later"]) for v in keep.values()) != 76
        or sum(y > 0 for v in keep.values() for y in v["later"].values()) != 75
    ):
        raise ValueError("Unplanned reference set")
    return keep


def errors(v, pred, include=lambda h, y, z: True):
    d = {h: y for h, y in v["later"].items() if include(h, y, v["later"])}
    if not d:
        return {}
    q = pred["later"]
    if set(q) != set(v["later"]) or any(
        not x > 0 or not np.isfinite(x) for x in q.values()
    ):
        raise ValueError("Missing or nonpositive prediction")
    e = np.array([q[h] - y for h, y in d.items()])
    out = {"mae": t.mean(abs(e)), "bias": t.mean(e)}
    logs = [abs(np.log(q[h] / y)) for h, y in d.items() if y > 0]
    if logs:
        out["malr"] = t.mean(logs)
    return out


def score(data, rows, methods=CHECK, include=lambda h, y, z: True):
    result = {}
    for m in methods:
        stats = {k: errors(v, rows[k]["fit"][m], include) for k, v in data.items()}
        entry = {}
        for col in ("mae", "bias", "malr"):
            numbers = {k: q[col] for k, q in stats.items() if col in q}
            entry[col] = t.group_mean(data, numbers)
        entry["factor"] = np.exp(entry["malr"])
        result[m] = entry
    return result


def recovery(data, rows, through=None):
    subset = {
        k: v
        for k, v in data.items()
        if "through" in v and through in (None, v["through"])
    }
    return {
        m: t.group_mean(
            subset,
            {
                k: abs(rows[k]["fit"][m]["percent"] - v["measured"])
                for k, v in subset.items()
            },
        )
        for m in MECHANISTIC
    }


def contrasts(data, rows, shared=False, *, methods=REPORT):
    total = {}
    for k in b.AGENTS:
        ref = "shared" if shared and k in ("rif", "prob") else k + "0"
        d = data[ref]
        y = data[k]
        hours = sorted(set(y["later"]) & set(d["later"]))

        def ratio(numer, denom, hours=hours):
            return np.array([numer["later"][h] / denom["later"][h] for h in hours])

        truth = ratio(y, d)
        predictions = {
            m: ratio(rows[k]["fit"][m], rows[ref]["fit"][m]) for m in methods
        }
        total[k] = {
            "hours": hours,
            "ref": ref,
            "observed": truth,
            "estimates": predictions,
            "malr": {m: t.mean(abs(np.log(z / truth))) for m, z in predictions.items()},
        }
    return {
        "pairs": total,
        "factor": {
            m: np.exp(t.mean(v["malr"][m] for v in total.values())) for m in methods
        },
    }


def verdict(main, sets, trial, urine):
    def wins(x, ref):
        return all(x[MAIN][m] < x[ref][m] for m in ("mae", "malr"))

    count = sum(v[MAIN]["malr"] < v[BASE]["malr"] for v in trial.values())
    rules = {
        **{k: wins(v, BASE) for k, v in sets.items()},
        "trials": count >= 6,
        "rescale": wins(main, "scale_both"),
        "recovery": urine[MAIN] <= urine[BASE] + 0.20,
    }
    return {"wins": count, "rules": rules, "passed": all(rules.values())}


def summary(data, rows):
    main = references(data)
    scores = score(main, rows, REPORT)
    sets = {
        k: score({j: v for j, v in main.items() if v["study"] in sources}, rows, REPORT)
        for k, sources in (("first", t.STUDIES), ("other", b.r.PRIMARY))
    }
    trials = {
        s: score({k: v for k, v in main.items() if v["study"] == s}, rows)
        for s in STUDIES
    }
    omit = {
        s: score(
            {k: v for k, v in main.items() if v["study"] != s},
            rows,
            (BASE, MAIN, "scale_both"),
        )
        for s in STUDIES
    }
    by_time = {
        str(int(hour)): score(main, rows, include=lambda h, y, z, hour=hour: h == hour)
        for hour in sorted({x for v in main.values() for x in v["later"]})
    }
    checks = {
        "positive": lambda h, y, z: y > 0,
        "above_one": lambda h, y, z: y >= 1,
        "omit_last": lambda h, y, z: h != max(z),
    }
    perturbed = {k: score(main, rows, include=f) for k, f in checks.items()}
    recovered = {str(h or "all"): recovery(main, rows, h) for h in (None, 24, 96)}
    return {
        "overall": scores,
        "sets": sets,
        "trials": trials,
        "omit": omit,
        "by_time": by_time,
        "checks": perturbed,
        "recovery": recovered,
        "interactions": contrasts(data, rows),
        "shared": contrasts(data, rows, True),
        "verdict": verdict(scores, sets, trials, recovered["all"]),
    }


def run(order):
    data = inputs()
    rows, err = predict_all(data, order)
    for path in (a.OUT, b.OUT):
        ref = path if order == 3 else path.with_name(path.stem + "_refined.json")
        for k, v in json.loads(ref.read_text())["groups"].items():
            x = rows[k]["fit"][BASE]
            y = v["fit"]["base"]
            for h, z in x["later"].items():
                np.testing.assert_allclose(z, y["later"][str(h)], atol=2e-7, rtol=1e-8)
            if "percent" in x:
                np.testing.assert_allclose(
                    x["percent"], y["percent"], atol=2e-7, rtol=1e-8
                )
    return {
        "plan": PLAN,
        "order": order,
        "max_mass_error": float(f"{err:.3g}"),
        **summary(data, rows),
        "groups": rows,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--order", type=int, choices=(3, 5), default=3)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    result = run(args.order)
    dest = OUT if args.order == 3 else OUT.with_name("exposure_monitor_refined.json")
    (args.out or dest).write_text(
        json.dumps(a.w.simplify(result, n=13), allow_nan=False, indent=2) + "\n"
    )
    print(result["overall"][MAIN])
    print(result["verdict"])
