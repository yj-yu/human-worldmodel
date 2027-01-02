"""Read IST held outcomes only after reconstructing the published forecast lock.

All results saved here are aggregate diagnostics for retrospective research.
Keep the official licensed CSV outside the repository. Do not log rows.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import stroke

from . import cohort_stroke_case as case
from . import cohort_stroke_fit as fit
from . import cohort_stroke_metrics as met
from . import cohort_stroke_source as src

COMMIT = "24b143a3ccb14655f0e0e1420c63f554b0e5de25"
LOCK = "85ce12975b84a5571ad5917817f59a0a21ff9d2040f58077580bc99f5e9b094f"
# Lancet 1997, counts and one-decimal rates, aspirin and heparin marginals.
REPORT = {
    "aspirin": (872, 62.2),
    "avoid_aspirin": (909, 63.5),
    "heparin": (876, 62.9),
    "avoid_heparin": (905, 62.9),
}


def artifacts():
    raw = fit.FILE.read_bytes()
    if fit.digest(raw) != LOCK:
        raise ValueError("Forecast lock changed")
    lock = json.loads(raw)
    plan = fit.PLAN.read_bytes()
    model = fit.PARAMETERS.read_bytes()
    if (
        fit.digest(plan) != lock["plan"]
        or plan != fit.packed(fit.plan())
        or fit.digest(model) != lock["params"]
    ):
        raise ValueError("Verify the frozen model and plan")
    return json.loads(model), lock


def confirm(pred, lock):
    if fit.forecast_hash(pred) != lock["held_forecasts_sha256"]:
        raise ValueError("Forecasts changed before evaluation")


def masked(directory):
    par, lock = artifacts()
    x, a, site, test, y = src.load(directory)
    if any((v[test] != -1).any() for v in y.values()):
        raise ValueError("First pass requires masked labels")
    for k, ix in (("train", ~test), ("held", test)):
        if {"participants": int(ix.sum()), "sites": len(np.unique(site[ix]))} != lock[
            "sizes"
        ][k]:
            raise ValueError("Different enrollment")
    if np.intersect1d(site[test], site[~test]).size:
        raise ValueError("Sites overlap")
    pred = stroke.outcomes(par["outcomes"], x[test], *a[test].T)
    confirm(pred, lock)
    return x, a, site, test, pred, par, lock


def replication(arms, labels):
    aspirin = arms[:, 0] == 1
    heparin = arms[:, 1] > 0
    early, final = (labels[k] for k in ("early", "final"))
    result = {}
    for group, ix in zip(REPORT, (aspirin, ~aspirin, heparin, ~heparin), strict=True):
        deaths, percent = REPORT[group]
        known = ix & (final > 0)
        count = int((early[ix] == 1).sum())
        events = int((final[known] <= 2).sum())
        rate = events / known.sum()
        result[group] = {
            "n": int(ix.sum()),
            "day14_known": int((early[ix] >= 0).sum()),
            "day14_deaths": count,
            "n6": int(known.sum()),
            "events": events,
            "adverse": rate,
            "report_deaths": deaths,
            "report_percent": percent,
            "agrees": bool(count == deaths and round(rate * 100, 1) == percent),
        }
    return result


def score(directory):
    x, a, site, test, pred, par, lock = masked(directory)
    enrollment = case.evaluate(x[test], lock["generator"])
    # Only the verified, matching forecasts above enable this second pass.
    *base, y = src.load(directory, score=True)
    if not all(
        np.array_equal(l, r) for l, r in zip(base, (x, a, site, test), strict=True)
    ):
        raise ValueError("Study changed across passes")
    held = {k: v[test] for k, v in y.items()}
    metrics = met.evaluate(x[test], a[test], site[test], held, pred, par["constant_rd"])
    diff = metrics["brier_difference"]["clinical-demographic"]["mean"]
    return fit.simplify(
        {
            "credit": src.CREDIT,
            "license": src.LICENSE,
            "status": "Retrospective hospital-number holdout within a historical trial. No individual treatment rule or modern clinical validation.",
            "commit": COMMIT,
            "lock": LOCK,
            "held_forecasts_sha256": lock["held_forecasts_sha256"],
            "visit_conflicts": int(((held["early"] == 1) & (held["final"] > 1)).sum()),
            "relative_reduction": -diff / metrics["models"]["demographic"]["brier"],
            "evaluation": metrics,
            "enrollment": enrollment,
            "full_study": replication(a, y),
        }
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path)
    grp = p.add_mutually_exclusive_group(required=True)
    grp.add_argument("--write", action="store_true")
    grp.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = score(args.directory)
    fit.put(fit.SCORE, result, args.write)
    m = result["evaluation"]
    print("Scored", m["complete"], "in", m["hospitals"], "held hospital numbers")
    print("Paired Brier", m["brier_difference"]["clinical-demographic"])
    print("Relative reduction", result["relative_reduction"])
    print(
        "Agreement with original report",
        {k: v["agrees"] for k, v in result["full_study"].items()},
    )
