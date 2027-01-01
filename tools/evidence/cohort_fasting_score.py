"""Evaluate synthetic-profile fasting quantiles outside the training years.

Only derived statistics leave the evaluator. Pandas and SciPy are
optional and imported only when scoring the pinned public microdata.
"""

from __future__ import annotations

import argparse
import json
import math
from hashlib import sha256
from pathlib import Path
from statistics import NormalDist

import numpy as np

from human_worldmodel.trials import fasting as fit
from human_worldmodel.trials import generator as g

from . import cohort_sources as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
PLAN = OUT.with_name("EXPOSURE_COHORT_FASTING_PLAN.md")
COEF = "a834cd81c68ab0adb6b879ee7bae5a38def487033a8743b49c6c7f3dfbe388cf"
POOLED = "c01e7297722b7dd02654b7156c5b0fe0e1134f9ba7ad804d45f195ed7ed43cdb"
MODELS = ("constant", "demographic", "a1c", "profile", "copula")
PERIODS = ("later", "earlier")
PRIMARY = ("mae", "mql")


def verify():
    if (
        sha256(fit.FILE.read_bytes()).hexdigest() != COEF
        or sha256(PLAN.read_bytes()).hexdigest() != fit.model()["plan"]
        or sha256(g.FILE.read_bytes()).hexdigest() != POOLED
    ):
        raise ValueError("Model or analysis plan changed")


def copula(q):
    """Approximate inverse of five aggregated quantile maps. No group terms."""
    age = np.asarray(q["age"], float)
    demo = g.design(age, np.asarray(q["female"]), np.zeros(len(age), int))
    demo[:, 4:] = 0
    params = json.loads(g.FILE.read_bytes())
    bank = params["pooled"]
    mu = demo @ np.array(bank["mean"]).T
    root = np.array(bank["scale"])
    cov = root @ root.T
    grid = np.array(params["grid"])
    curves = np.array(params["curves"])
    known = []
    for j, key in enumerate(g.TRAITS[:-1]):
        v = np.asarray(q[key], float)
        if key == "duration":
            v = v / np.maximum(1, age - 20)
        knots, index = np.unique(curves[j, 1:-1], return_inverse=True)
        z = np.bincount(index, grid[1:-1]) / np.bincount(index)
        known.append(np.interp(v, knots, z))
    observed = np.column_stack(known)
    pred = np.empty((len(age), 3))
    for k, take in ((4, age == 20), (5, age > 20)):
        b = np.linalg.solve(cov[:k, :k], cov[:k, 5])
        mean = mu[take, 5] + (observed[take, :k] - mu[take, :k]) @ b
        sd = math.sqrt(cov[5, 5] - b @ cov[:k, 5])
        level = mean[:, None] + sd * np.array(
            [NormalDist().inv_cdf(p) for p in fit.PROBS]
        )
        pred[take] = np.interp(level, grid, curves[5])
    return pred


def predict(frame):
    """Only use the seven allowed covariates in memory."""
    values = {k: np.asarray(frame[k]) for k in fit.SCALE}
    return {
        "constant": np.broadcast_to(fit.model()["constant"], (len(values["age"]), 3)),
        **{m: fit.raw(values, m) for m in fit.SPECS},
        "copula": copula(values),
    }


def losses(y, raw):
    if (
        y.ndim != 1
        or raw.shape != (len(y), 3)
        or not np.all(np.isfinite(y))
        or not np.all(np.isfinite(raw))
    ):
        raise ValueError("Missing or incompatible score inputs")
    ordered = np.sort(raw, axis=1)
    lo, median, hi = ordered.T
    res = median - y
    u = y[:, None] - ordered
    target = np.asarray(fit.PROBS)
    qloss = np.maximum(u * target, u * (target - 1))
    return {
        "mae": abs(res),
        "mql": qloss.mean(axis=1),
        "bias": res,
        "mse": res**2,
        "coverage": (y >= lo) & (y <= hi),
        "lower_miss": y < lo,
        "upper_miss": y > hi,
        "width": hi - lo,
        "interval_score": hi
        - lo
        + 10 * (np.maximum(0, lo - y) + np.maximum(0, y - hi)),
        "crossing": np.any(np.diff(raw, axis=1) < 0, axis=1),
        "scenario_outside": np.any((ordered < 75) | (ordered > 260), axis=1),
    }


def metrics(y, values, w):
    if not len(w) or np.any(~np.isfinite(w)) or np.any(w <= 0) or len(w) != len(y):
        raise ValueError("Invalid weights")
    z = w / w.sum()

    def score(d):
        sums = {k: float(z @ x) for k, x in d.items()}
        sums["rmse"] = math.sqrt(sums.pop("mse"))
        return sums

    supported = (y >= 75) & (y <= 260)
    return {
        "n": len(y),
        "effective": float(1 / (z @ z)),
        "outside": int(np.sum(~supported)),
        "share_outside": float(z @ ~supported),
        "max_weight": float(z.max()),
        "scores": {k: score(d) for k, d in values.items()},
    }


def design_difference(frame, units, w, x):
    """Paired survey-weighted mean loss difference (linearized with-replacement SE)."""
    from scipy.stats import t

    key = ("cycle", "stratum", "psu")
    z = w / w.sum()
    estimate = float(z @ x)
    value = z * (x - estimate)
    towns = {tuple(k): 0.0 for k in units[list(key)].itertuples(index=False, name=None)}
    for town, v in zip(
        frame[list(key)].itertuples(index=False, name=None), value, strict=True
    ):
        if town not in towns:
            raise ValueError("Missing masked sampling unit")
        towns[town] += float(v)
    strata = {}
    for (era, h, _), score in towns.items():
        strata.setdefault((era, h), []).append(score)
    if any(len(v) < 2 for v in strata.values()):
        raise ValueError("Unpaired survey design")
    variance = sum(len(v) * np.var(v, ddof=1) for v in strata.values())
    df = len(towns) - len(strata)
    se = math.sqrt(variance)
    width = t.ppf(0.975, df) * se
    return {
        "delta": estimate,
        "se": se,
        "df": df,
        "lo": estimate - width,
        "hi": estimate + width,
    }


def block(frame, units, later):
    y = frame.fpg.to_numpy()
    w = frame.fast.to_numpy()
    a = {k: losses(y, v) for k, v in predict(frame).items()}
    full = metrics(y, a, w)
    comparisons = {}
    for left, right in [
        ("profile", "a1c"),
        ("a1c", "constant"),
        ("profile", "constant"),
        ("a1c", "demographic"),
        ("profile", "demographic"),
        ("copula", "a1c"),
    ]:
        comparisons[f"{left}-{right}"] = {
            k: design_difference(frame, units, w, a[left][k] - a[right][k])
            for k in PRIMARY
        }

    def subset(mask):
        take = np.asarray(mask, dtype=bool)
        if take.sum() < 30:
            return None
        return metrics(
            y[take],
            {m: {k: v[take] for k, v in d.items()} for m, d in a.items()},
            w[take],
        )

    labels = {
        "20-44": frame.age < 45,
        "45-64": frame.age.between(45, 64),
        "65-79": frame.age >= 65,
        "F": frame.female,
        "M": ~frame.female,
        "below8.5": frame.a1c < 8.5,
        "8.5+": frame.a1c >= 8.5,
    }
    if later:
        labels.update({k: frame.group == i for i, k in enumerate(g.GROUPS)})
    groups = {k: v for k, mask in labels.items() if (v := subset(mask)) is not None}
    # Release subgroup denominators and selected error metrics, never within-cell tail counts.
    for obj in groups.values():
        for k in ["outside", "share_outside", "max_weight"]:
            obj.pop(k)
        for method, r in obj["scores"].items():
            obj["scores"][method] = {
                k: r[k] for k in (*PRIMARY, "coverage", "bias", "width")
            }
    return {
        "weighted": full,
        "comparisons": comparisons,
        "groups": groups,
        "unweighted": metrics(y, a, np.ones(len(y))),
        "supported": subset((y >= 75) & (y <= 260)),
    }


def select(results):
    def beats(a, b):
        return all(
            results[era]["weighted"]["scores"][a][k]
            < results[era]["weighted"]["scores"][b][k]
            for k in PRIMARY
            for era in PERIODS
        )

    if not beats("a1c", "constant"):
        return None
    return "profile" if beats("profile", "a1c") else "a1c"


def evaluate(later, earlier):
    import pandas as pd

    from . import cohort_survey as survey

    def period(folder, cycles, harmonize=True):
        study, units = zip(
            *(
                survey.cycle_block(folder, k, design=True, harmonize=harmonize)
                for k in cycles
            ),
            strict=True,
        )
        frame = pd.concat(study, ignore_index=True)
        take = (frame.fast > 0) & (frame.fpg > 0) & np.isfinite(frame.fpg)
        return frame.loc[take].copy(), pd.concat(units, ignore_index=True)

    verify()
    results = {
        "later": block(*period(later, ["L"]), True),
        "earlier": block(*period(earlier, src.EARLIER), False),
    }
    results["earlier"]["unbridged"] = block(
        *period(earlier, src.EARLIER, False), False
    )["weighted"]
    return simplify(
        {
            "model": COEF,
            "pooled": POOLED,
            "selected": select(results),
            "evaluations": results,
        },
        7,
    )


def read():
    verify()
    data = json.loads(OUT.read_bytes())
    if (
        data["model"] != COEF
        or data["pooled"] != POOLED
        or select(data["evaluations"]) != data["selected"]
    ):
        raise ValueError("Stale glucose evaluation")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--later", type=Path, required=True)
    parser.add_argument("--earlier", type=Path, required=True)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    audit = evaluate(args.later, args.earlier)
    if args.write:
        OUT.write_text(json.dumps(audit, indent=2, allow_nan=False) + "\n")
    if audit != read():
        raise ValueError("Masked glucose scores changed")
    print("Selected", audit["selected"])
    for era, out in audit["evaluations"].items():
        print(era, out["weighted"]["n"])
        for label, v in out["weighted"]["scores"].items():
            print(label, *(v[k] for k in PRIMARY))
