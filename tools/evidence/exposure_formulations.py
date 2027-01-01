"""Apply the locked fed learners to the registered FDA profiles.

Only early positive draws are passed to the predictor. The same study
weights and the same late horizon are used for every comparator. No
fit to the assessed outcomes. See EXPOSURE_STACK_PLAN.md.
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
from pathlib import Path

import numpy as np

from . import exposure_formulation_inputs as src
from . import exposure_stack as a
from . import exposure_stack_fit as train
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
NAMES = ("regional", "release", "scale", "blend")
TIMES = tuple(sorted({h for arm in src.ARMS.values() for h in arm.t}))
GROUPS = {
    "primary": ("xr25", "xr10"),
    "linagliptin": ("lina",),
    "geometric": ("three25T", "three25R", "three10T", "three10R"),
}


def predict(trained, mg, history, order=3):
    """Fixed clock, observations visible only up to 2 or 4 hours."""
    if len(history) not in (2, 3):
        raise ValueError("Expected two or three early measurements")
    z = a.estimate(trained, mg, history, TIMES, 1, order)
    direct = a.model.bank(TIMES, 1, 1, "direct", order)
    regional = direct.forecast(mg, history)
    base = a.worlds(TIMES, 1, order)[0]
    release = base.forecast(mg, history)
    np.testing.assert_allclose(release["plasma"], z["cp"]["release"])
    z["cp"]["regional"] = regional["plasma"]
    z["range"] = {
        "blend": (z["low"], z["high"]),
        "release": (release["low"], release["high"]),
        "regional": (regional["low"], regional["high"]),
    }
    return z


def compare(pred, obs, t):
    scores = {}
    ix = np.searchsorted(TIMES, t)
    if not np.array_equal(np.asarray(TIMES)[ix], t) or not np.all(np.diff(t) > 0):
        raise ValueError("Unregistered clock")
    usable = t > 4
    for name in NAMES:
        cp = pred["cp"][name][ix]
        if name in pred["range"]:
            lo, hi = pred["range"][name]
            s = a.d.evaluate(obs, t, cp, lo[ix], hi[ix], 4)
        else:
            s = a.d.W.score(cp, obs, t, 4)
            s["n"] = int(usable.sum())
        scores[name] = {**s, "factor": np.exp(s["log"])}
    return scores


def evaluate(trained, arm, cut):
    values = arm.read()
    history = a.d.inputs(values, cut)
    pred = predict(trained, arm.mg, history)
    t = np.array(arm.t)
    obs = np.array([values[h] for h in t])
    late = t > 4
    ix = np.searchsorted(TIMES, t[late])
    return {
        "study": arm.trial,
        "mg": arm.mg,
        "events": 1,
        "cut": cut,
        "inputs": history,
        "highest": float(obs.max()),
        "scores": compare(pred, obs, t),
        "hours": t[late],
        "observed": obs[late],
        "forecast": {k: v[ix] for k, v in pred["cp"].items()},
        "range": {n: [lo[ix], hi[ix]] for n, (lo, hi) in pred["range"].items()},
        "weights": pred["weights"],
        "similarity": pred["similarity"],
        "multiplier": pred["gain"],
        "urinary": pred["parent"][ix],
        "balance_error": pred["residual"],
        "area": pred["area"],
    }


def pool(rows):
    return {k: a.d.pooled([row[k] for row in rows]) for k in NAMES}


def decision(report):
    """Require both trials for a conclusion on the primary comparison."""
    if len(report) < 2:
        return None
    s = pool(list(report.values()))
    return bool(
        s["blend"]["log"] < s["release"]["log"]
        and all(s["blend"]["normalized"] < s[k]["normalized"] for k in NAMES[:-1])
    )


def summarize(cases, keys):
    studies = {}
    for k in keys:
        if k in cases:
            row = cases[k]
            studies.setdefault(row["study"], []).append(row["scores"])
    trials = {k: pool(rows) for k, rows in studies.items()}
    return {"trials": trials, "mean": pool(list(trials.values()))}


def ratio(test, reference):
    if (test["cut"], test["study"], test["mg"]) != (
        reference["cut"],
        reference["study"],
        reference["mg"],
    ):
        raise ValueError("Unmatched comparison")
    common, i, j = np.intersect1d(
        test["hours"], reference["hours"], return_indices=True
    )
    if len(common) < 3:
        raise ValueError("Too few paired measurements")
    obs = test["observed"][i] / reference["observed"][j]
    pred = {k: test["forecast"][k][i] / reference["forecast"][k][j] for k in NAMES}
    pred["equal"] = np.ones_like(obs)
    return {
        "hours": common,
        "ratio": obs,
        "forecast": pred,
        "factor": {k: np.exp(np.mean(abs(np.log(v / obs)))) for k, v in pred.items()},
    }


def changes(scores):
    return {
        "normalized_vs_" + k: scores["blend"]["normalized"] - scores[k]["normalized"]
        for k in NAMES[:-1]
    } | {"log_vs_release": scores["blend"]["log"] - scores["release"]["log"]}


def span(rows):
    return {k: [min(v[k] for v in rows), max(v[k] for v in rows)] for k in rows[0]}


def perturb(trained, arm, cut):
    """Independently displace each supplied draw and jointly displace
    late draws. Reuse the prediction for all changes to unseen values.
    """
    levels = (-2, 0, 2)
    t = np.array(arm.t)
    delta = []
    m = 2 if cut == 2 else 3
    for offsets in itertools.product(levels, repeat=m):
        base = (*offsets, 0) if m == 2 else offsets
        early = a.d.inputs(arm.read((*base, 0)), cut)
        pred = predict(trained, arm.mg, early)
        for after in levels:
            obs = np.array(list(arm.read((*base, after)).values()))
            s = compare(pred, obs, t)
            delta.append(changes(s))
    return {"cases": len(delta), "bounds": span(delta)}


def sensitivity(trained, cases, cut):
    individual = {k: perturb(trained, src.ARMS[k], cut) for k in cases}
    # Differences are averaged linearly. The extrema over independent
    # per-arm shifts factorise without enumerating the full Cartesian set.
    primary = [individual[k] for k in GROUPS["primary"] if k in individual]
    return {
        "arms": individual,
        "primary_joint_cases": math.prod(v["cases"] for v in primary),
        "primary_bounds": {
            k: np.mean([v["bounds"][k] for v in primary], axis=0)
            for k in primary[0]["bounds"]
        },
    }


def battery(trained, cut, readings):
    if cut not in (2, 4):
        raise ValueError("Unregistered analysis")
    eligible = {k: arm for k, arm in src.ARMS.items() if cut in arm.t}
    cases = {k: evaluate(trained, arm, cut) for k, arm in eligible.items()}
    summaries = {k: summarize(cases, keys) for k, keys in GROUPS.items()}
    ratios = {
        arm.trial: ratio(cases[k], cases[k[:-1] + "R"])
        for k, arm in eligible.items()
        if k.endswith("T") and k[:-1] + "R" in cases
    }
    return {
        "cases": cases,
        "comparisons": summaries,
        "passes": decision(summaries["primary"]["trials"]),
        "ratios": ratios,
        "sensitivity": sensitivity(trained, cases, cut) if readings else None,
    }


def run(folder):
    src.verify(folder)
    trained = json.loads(train.OUT.read_text())
    return {str(cut): battery(trained, cut, True) for cut in (4, 2)}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", type=Path, required=True)
    v = p.parse_args()
    results = simplify(run(v.folder))
    v.out.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n")
    for k, z in results.items():
        print(k, z["passes"])
        for j, u in z["comparisons"].items():
            print(j, [round(u["mean"][m]["normalized"] * 100, 4) for m in NAMES])
