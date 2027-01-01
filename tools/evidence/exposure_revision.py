"""Pre-specified renal covariate adjustment of the circulation ensemble.

Clinical summaries had been examined. See EXPOSURE_RENAL_PLAN.md. The
test uses *group means*. Indexed eGFR is a covariate, not an absolute
filtration rate. This module is offline and does not offer dose advice.
"""

from __future__ import annotations

import itertools
import json
import math
from dataclasses import replace
from functools import lru_cache
from pathlib import Path

import numpy as np

from human_worldmodel.biology.exposure import OralPK
from human_worldmodel.biology.regional import Circulation

from . import exposure_model as m
from . import exposure_reweight as w
from .exposure_train import simplify

PLAN = "f971045a8a3ecbdbccfb24b1caa5bb65c0d802cf"
STRATA = ("normal", "mild", "moderate", "severe")
EGFR = {
    "Sarashina2014": (109.1, 75.3, 46.8, 20.8),
    "Macha2014f": (108.0, 75.0, 46.0, 23.0),
    "category": (100.0, 75.0, 45.0, 22.5),
}
EXPONENT = 1.0 / 3.0
BASE = OralPK(0.196, 0.5, 3.14, 10.6, 70.6, 6.34)
COV = np.array([[0.142, 0.0447, 0.0], [0.0447, 0.0744, 0.0], [0.0, 0.0, 0.0262]])


def fraction(egfr):
    if type(egfr) not in (float, int) or not 15.0 <= egfr <= 120.0:
        raise ValueError("Outside aggregate renal stress range")
    return egfr / 100.0


def variant(p, egfr, mechanism):
    """Map group covariates to net pathways at fixed F."""
    g = fraction(egfr)
    if mechanism == "unchanged":
        return p
    d = p.disposition()
    cr, ch = d["renal_clearance"], d["other_clearance"]
    if mechanism == "renal":
        total = cr * g + ch
    else:
        exponent = {"power": EXPONENT, "low": 0.25, "high": 0.42}[mechanism]
        total = (cr + ch) * g**exponent
    return Circulation.from_apparent(
        clearance=total / d["availability"],
        availability=d["availability"],
        parent=d["availability"] * cr * g / total,
        ka=p.ka,
        transit=p.transit,
        scale=p.scale,
        slow=p.slow,
        ps=p.ps,
        hct=p.hct,
        site=p.site,
        unbound=p.unbound,
        cells=p.cells,
        cardiac=p.cardiac,
        work=p.work,
        kidney_k=p.kidney_k,
        liver_k=p.liver_k,
    )


def population(egfr, nodes=5):
    """Gauss-Hermite quadrature of log-normal variation, FDA p131."""
    vals, weights = np.polynomial.hermite_e.hermegauss(nodes)
    theta = np.linalg.cholesky(COV)
    pk = replace(BASE, clearance=BASE.clearance * fraction(egfr) ** EXPONENT)
    for j in itertools.product(range(nodes), repeat=3):
        cl, v, ka = np.exp(theta @ vals[list(j)])
        wt = float(np.prod(weights[list(j)] / math.sqrt(2.0 * math.pi)))
        yield (
            replace(
                pk,
                clearance=pk.clearance * float(cl),
                peripheral=pk.peripheral * float(v),
                ka=pk.ka * float(ka),
            ),
            wt,
        )


def typical(egfr, mg, t, nodes=1):
    return sum(m.concentration(p, t, mg * wgt) for p, wgt in population(egfr, nodes))


@lru_cache(maxsize=64)
def design(egfr, mechanism, grid):
    variants = []
    for _, q, weight in w.prior("fast"):
        p = variant(q, egfr, mechanism)
        y = w.paths(p, 1.0, 1, grid)
        cp = w.r.plasma(p, y)
        variants.append((cp, y[-1, w.INDEX["urine"]], p.disposition()["auc"], weight))
    cp, urine, area, weights = zip(*variants, strict=True)
    return np.array(cp), np.array(urine), np.array(area), np.array(weights)


def forecast(egfr, mechanism, mg, t, history):
    """Future values are not arguments. t includes output times only."""
    w.validate_clock(t)
    if type(mg) not in (int, float) or mg not in (25, 50):
        raise ValueError("Unknown group")
    grid = np.union1d(t, w.CLOCK)
    cp, u, area, prior = design(egfr, mechanism, tuple(grid))
    cp = cp * mg
    expected = cp[:, np.searchsorted(grid, w.CLOCK)]
    post = w.update(prior, expected, history)
    curve = cp[:, np.searchsorted(grid, t)]
    factor = history[-1] / (prior @ expected[:, len(history) - 1]) if history else 1.0
    low, high = w.quantiles(post, curve)
    return {
        "conditional": post @ curve,
        "prior": prior @ curve,
        "rescale": factor * (prior @ curve),
        "low": low,
        "high": high,
        "auc": float((post @ area) * mg),
        "urine_final": float((post @ u) * mg),
        "effective": 1.0 / (post @ post),
    }


def evaluate(values, egfr, mg):
    t = np.array(sorted(values), dtype=float)
    v = np.array([values[a] for a in t])
    pop = typical(egfr, mg, t)
    mean = typical(egfr, mg, t, nodes=5)
    scenarios = [(z, egfr, z) for z in ("unchanged", "renal", "power", "low", "high")]
    result = {}
    for label, g, model in scenarios:
        rows = {}
        prefix = []
        for cut in w.CLOCK:
            f = (t > cut) & (t <= 24.0)
            if int(f.sum()) < 3 or cut not in values:
                break
            prefix.append(values[cut])
            d = forecast(g, model, mg, t, prefix)
            methods = {
                "regional": d["conditional"],
                "prior": d["prior"],
                "rescale": d["rescale"],
                "typical": pop,
                "population": mean,
            }
            error = d["conditional"] - v
            z = {
                "metrics": {name: w.score(c, v, t, cut) for name, c in methods.items()},
                "common": w.score(d["conditional"], v, t, 4.0)
                if (t > 4.0).sum() >= 3
                else None,
                "inside": int(np.sum(f & (v >= d["low"]) & (v <= d["high"]))),
                "n": int(f.sum()),
                "effective": d["effective"],
                "last": {
                    "hour": t[-1],
                    "estimate": d["conditional"][-1],
                    "observed": v[-1],
                    "residual": error[-1],
                },
                "auc": d["auc"],
                "urine_final": d["urine_final"],
            }
            if model == "power" and cut == 2.0:
                z.update(
                    time=t[f],
                    prediction=d["conditional"][f],
                    low=d["low"][f],
                    high=d["high"][f],
                )
            rows[str(int(cut))] = z
        result[label] = rows
    return {"egfr": egfr, "n": len(t), "models": result}


def aggregate(group, cut):
    eligible = [k for k in STRATA[1:] if cut in group[k]["models"]["power"]]
    if not eligible:
        return None
    out = {}
    for method in (
        "unchanged",
        "renal",
        "power",
        "low",
        "high",
        "prior",
        "rescale",
        "typical",
        "population",
    ):
        source = method if method in group["mild"]["models"] else "power"
        path = "regional" if method == source else method
        e = [group[k]["models"][source][cut] for k in eligible]
        rows = [v["metrics"][path] for v in e]
        row = {s: np.mean([z[s] for z in rows]) for s in rows[0]}
        row["multiplicative"] = np.exp(row.pop("log"))
        if path == "regional":
            common = [v["common"]["normalized"] for v in e if v["common"]]
            row["after_4"] = np.mean(common) if common else None
            row["inside"] = sum(v["inside"] for v in e)
        out[method] = row
    return {"strata": eligible, "n": sum(v["n"] for v in e), "score": out}


def judge(row):
    if not row or len(row["strata"]) < 2:
        return None
    score = row["score"]
    return all(
        score["power"][k] < score[name][k]
        for name in ("unchanged", "renal")
        for k in ("normalized", "multiplicative")
    )


def evaluate_groups(groups, study):
    mg = {"Sarashina2014": 25, "Macha2014f": 50}[study]
    out = {}
    for label in (study, "category"):
        rows = {
            k: evaluate(groups[k], egfr, mg)
            for k, egfr in zip(STRATA, EGFR[label], strict=True)
        }
        summary = {cut: aggregate(rows, cut) for cut in ("1", "2", "4")}
        out[label] = {"summary": summary, "passed": judge(summary["2"])}
        if label == study:
            out[label]["groups"] = rows
    return simplify(out)


def main():
    import argparse

    from .exposure_curated import study

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    data = evaluate_groups(study(args.folder), "Sarashina2014")
    args.out.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    for k, v in data.items():
        print(
            k,
            v["passed"],
            {
                m: round(q["normalized"] * 100.0, 2)
                for m, q in v["summary"]["2"]["score"].items()
            },
        )


if __name__ == "__main__":
    main()
