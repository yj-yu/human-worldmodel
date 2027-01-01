"""Second exposure fit: two transit stages, separate curve and peak estimands.

Development only. Reuses the first external test as additional training
data. Inputs and endpoints are fixed in EXPOSURE_REPAIR_PLAN.md.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict, replace
from pathlib import Path

import numpy as np

from human_worldmodel.biology.kinetic_flow import TransitPK

from . import exposure_model as m
from . import exposure_outcomes as o
from . import exposure_sources as s
from .exposure_train import simplify
from .exposure_transfer import forecast, trace_scores

PLAN = "78a9804ce03b3b425d61662a4dd3758d0a52cd8c"
OUTPUT = Path(__file__).with_name("exposure_repair.json")


def scales(jp, food, rows, china, fed):
    def per_study(auc, peak):
        return {"auc": float(np.median(auc)), "shape": float(np.median(peak / auc))}

    # Divide by administered mass and give each study one vote.
    sources = {
        "Sarashina": per_study(jp["auc"] * m.NM / s.DOSE, jp["peak"] * m.NM / s.DOSE),
        "NCT01451775": per_study(
            *[food[k][[0, 2]] * m.NM / [25.0, 10.0] for k in ("auc", "peak")]
        ),
    }
    for name, mg, x in rows:
        if name in sources:
            raise ValueError("Repeated study")
        row = {"auc": x["auc"] / mg}
        if "peak" in x:
            row["shape"] = x["peak"] / x["auc"]
        sources[name] = row
    base = {
        k: np.median([r[k] for r in sources.values() if k in r])
        for k in ("auc", "shape")
    }
    ratios = {
        k: np.sqrt(fed[k] / china[k] * food[k][1] / food[k][0]) for k in ("peak", "auc")
    }
    return sources, base["auc"], base["shape"], ratios["auc"], ratios["peak"]


def profiles(jp, papers):
    rows = []
    for curve, total in zip(jp["series"], jp["auc"], strict=True):
        ok = np.isfinite(curve)
        rows.append((0, 0.5 / len(jp["auc"]), s.TIME[ok], curve[ok] / total))
    series = papers["time"]
    for arm, items in enumerate([papers["main"][-1][2], papers["other"]["fed"]]):
        rows.append((arm, 0.25, series[:, 0], series[:, arm + 1] / items["auc"]))
    return rows


def fit(cl, curves):
    from scipy.optimize import least_squares

    def unpack(p):
        vc, vp, q, ka, tr, kf, tf = np.exp(p)
        fast = TransitPK(ka, 0.0, vc, cl, vp, q, tr)
        return fast, replace(fast, ka=kf, transit=tf)

    def objective(p):
        pairs = unpack(p)
        terms = []
        for i, weight, time, target in curves:
            y = m.concentration(pairs[i], time) * cl / 1000.0
            factor = np.sqrt(weight / len(y))
            terms.extend(
                [
                    factor * np.sqrt(0.4) * np.log(y / target),
                    factor * np.sqrt(0.6) * (y - target) / max(target),
                ]
            )
        return np.concatenate(terms)

    starts = [
        [9.0, 52.0, 5.0, 0.24, 6.0, 0.14, 4.0],
        [48.0, 40.0, 4.0, 1.9, 9.0, 0.9, 5.0],
        [4.0, 74.0, 7.0, 0.22, 4.0, 0.17, 2.0],
        [24.0, 66.0, 4.0, 0.48, 8.0, 0.25, 8.0],
    ]
    candidates = []
    for x in starts:
        result = least_squares(
            objective,
            np.log(x),
            bounds=(
                np.log([1.5, 1.0, 0.05, 0.05, 0.5, 0.05, 0.5]),
                np.log([200.0, 300.0, 80.0, 15.0, 90.0, 15.0, 90.0]),
            ),
            diff_step=2e-5,
            gtol=1e-10,
            ftol=1e-11,
            xtol=1e-11,
            max_nfev=700,
        )
        if result.success:
            candidates.append((float(np.sqrt(result.cost * 2)), *unpack(result.x)))
    if not candidates:
        raise ArithmeticError("No converged starts")
    optimum = min(candidates, key=lambda x: x[0])
    return optimum, [c[0] for c in candidates]


def inputs(folder, registry):
    jp = s.japan(folder / "fgJapan.pdf")
    registry = Path(registry)
    food = s.food(registry / "NCT01451775.json" if registry.is_dir() else registry)
    records = o.studies(registry)
    papers = o.journals(folder)
    if papers["main"][-1][0] != "China":
        raise ValueError("Unexpected order")
    rows = o.registry_pk(records)[0] + papers["main"]
    return jp, food, rows, papers


def train(folder, registry):
    jp, food, rows, papers = inputs(folder, registry)
    sources, auc, shape, extent, pk_ratio = scales(
        jp, food, rows, papers["main"][-1][2], papers["other"]["fed"]
    )
    (error, fast, fed), loss = fit(1000.0 / auc, profiles(jp, papers))
    d, models = m.load()
    arms = {}
    series = papers["time"]
    for i, (name, pk, f, ratio) in enumerate(
        [("fast", fast, 1.0, 1.0), ("fed", fed, extent, pk_ratio)]
    ):
        maximum = m.summaries(pk)
        for key in ("peak", "auc"):
            maximum[key] *= f
        per_mg = {k: forecast(v, name, 1.0) for k, v in models.items()}
        per_mg["rule"] = {
            k: d["rule"][k] * (food[k][1] / food[k][0] if i else 1.0)
            for k in ("peak", "auc")
        }
        per_mg["curve"] = maximum
        per_mg["summary"] = {**maximum, "peak": auc * shape * ratio}
        alt = None
        try:
            alt = asdict(m.swap(pk))
        except ValueError:
            pass
        curve = m.concentration(pk, series[:, 0], 10.0 * f)
        arms[name] = {
            "pk": asdict(pk),
            "extent": f,
            "swapped": alt,
            "per_mg": per_mg,
            "jin_training": trace_scores(series[:, 0], series[:, i + 1], curve),
            "initial_ng_ml_10mg": curve[:3],
        }
    return simplify(
        {"plan": PLAN, "scales": sources, "loss": error, "starts": loss, "arms": arms}
    )


def load():
    d = json.loads(OUTPUT.read_text())
    if d["plan"] != PLAN:
        raise ValueError("Check development lock")
    return d, {k: TransitPK(**a["pk"]) for k, a in d["arms"].items()}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("registry", type=Path)
    p.add_argument("--out", type=Path, default=OUTPUT)
    args = p.parse_args()
    result = train(args.folder, args.registry)
    args.out.write_text(json.dumps(result, allow_nan=False, indent=2) + "\n")
    print(result["starts"])
    for k, arm in result["arms"].items():
        print(k, arm["pk"])
        print(arm["per_mg"]["summary"], arm["per_mg"]["curve"]["peak"])
        print(arm["initial_ng_ml_10mg"], arm["jin_training"]["normalized"])


if __name__ == "__main__":
    main()
