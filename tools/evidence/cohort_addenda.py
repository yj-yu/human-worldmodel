"""Freeze aggregate week-12 predictions without accessing Brazilian endpoints.

Run with the two original releases outside the repository. Report only
the quantities predeclared in EXPOSURE_COHORT_ADDENDA_PLAN.md.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from human_worldmodel.trials import dapagliflozin as d

from . import cohort_addenda_fit as fit
from . import cohort_addenda_source as src

LOCK = Path(__file__).with_name("cohort_addenda_lock.json")
MIN_CELL = 15
COMMON = {"a1c": (None, -0.4), "fpg": (-1.91 * 18.0156, -25.0)}
REFERENCES = {
    "PKPD": "10.7150/ijms.111519",
    "DAPA_FPG": "10.1210/jendso/bvz017",
    "GLIB": "10.2147/DMSO.S257096",
    "substudy": "10.1186/s12933-026-03142-y",
    "registry": "NCT02919345",
}


@dataclass(frozen=True, repr=False)
class Forecast:
    increments: dict
    clipped: np.ndarray
    mixture: d.Mixture
    alternative: d.Mixture
    curve: d.Trace


def arms(x):
    return dict(zip(fit.ARMS, [x["active"], ~x["active"]], strict=True))


def strata(x):
    return {
        "female": x["female"],
        "age_ge60": x["age"] >= 60,
        "a1c_ge8": x["a1c"] >= 8,
        "bmi_ge30": x["bmi"] >= 30,
    }


def restrictions(x, out):
    return {
        "entry_a1c": (x["a1c"] >= 7) & (x["a1c"] <= 9),
        "weight_a1c_range": (x["a1c"] >= 5.6)
        & (x["a1c"] <= 8.8)
        & (x["kg"] >= 49)
        & (x["kg"] <= 118),
        "complete_bounds": (~out.clipped)
        & np.isfinite(x["fpg"])
        & np.isfinite(x["duration"]),
    }


def predict(x, trained):
    a = x["active"]
    if min(a.sum(), (~a).sum()) < MIN_CELL:
        raise ValueError("Insufficient target baselines")
    # PK, turnover and threshold forecasts only for the actual DAPA arm.
    params = x["kg"][a], x["a1c"][a]
    mixture = d.week12_mixture(*params, nodes=17)
    alternative = d.week12_mixture(*params, nodes=17, log_sd=True)
    curve = d.simulate(*params, [2, 24, 28 * 24, 56 * 24, 83 * 24, d.STUDY_HOURS])
    mech = curve.hba1c_pct[:, -1] - params[1]
    increments = {}
    clipped = np.zeros(len(a), bool)
    for k in fit.LABELS:
        gradients, outside = fit.shapes(x, trained, k)
        clipped |= outside
        dapa, glib = COMMON[k]
        mean = np.where(a, mech.mean() if dapa is None else dapa, glib)
        changes = {
            "unchanged": np.zeros_like(mean),
            "common": mean,
            **{name: mean + v for name, v in gradients.items()},
        }
        if k == "a1c":
            # Keep unmodelled treatments explicitly undefined.
            def active_only(v):
                z = np.full(len(a), np.nan)
                z[a] = v
                return z

            changes.update(
                kinetics=active_only(mech),
                integrated=active_only(mixture.mean() - params[1]),
                log_sd=active_only(alternative.mean() - params[1]),
            )
            # Keep the same reference mean for the ablation as well.
            at_mean = d.simulate(
                np.full_like(params[0], params[0].mean()), params[1], d.STUDY_HOURS
            )
            displacement = at_mean.hba1c_pct[:, 0] - params[1]
            changes["fixed_weight"] = active_only(
                displacement - displacement.mean() + mech.mean()
            )
        increments[k] = changes
    return Forecast(increments, clipped, mixture, alternative, curve)


def r(value):
    return round(float(value), 7)


def _moments(y):
    return {"mean": r(y.mean()), "sd": r(y.std(ddof=1))}


def describe(x, out):
    report = {}
    for label, m in arms(x).items():
        a = x["active"]
        data = {
            "n": int(m.sum()),
            "female": int(x["female"][m].sum()),
            "means": {
                key: r(np.nanmean(x[key][m]))
                for key in ("age", "kg", "bmi", "duration", "a1c", "fpg")
            },
            "missing": {
                key: int(np.isnan(x[key][m]).sum()) for key in ("duration", "fpg")
            },
            "bounded": int(out.clipped[m].sum()),
            "sensitivities": {
                k: int(u[m].sum()) for k, u in restrictions(x, out).items()
            },
            "strata": {k: int(u[m].sum()) for k, u in strata(x).items()},
            "increments": {
                k: {
                    name: _moments(y[m])
                    for name, y in models.items()
                    if np.isfinite(y[m]).all()
                }
                for k, models in out.increments.items()
            },
        }
        if np.array_equal(a, m):
            data["target_lt7"] = {
                name: r(u.cdf(7).mean())
                for name, u in (
                    ("integrated", out.mixture),
                    ("log_sd", out.alternative),
                )
            }
            data["mean_plasma_2h_ng_ml"] = r(out.curve.plasma_ng_ml[:, 0].mean())
            data["mean_trough_ng_ml"] = r(out.curve.plasma_ng_ml[:, -1].mean())
            data["mean_day84_auc_ng_h_ml"] = r(
                (out.curve.auc_ng_h_ml[:, -1] - out.curve.auc_ng_h_ml[:, -2]).mean()
            )
        report[label] = data
    return report


def hashes():
    files = [
        "src/human_worldmodel/trials/" + name + ".py"
        for name in ("dapagliflozin", "levels", "generator", "response")
    ]
    files += [
        "tools/evidence/cohort_" + name + ".py"
        for name in (
            "addenda",
            "addenda_source",
            "addenda_fit",
            "addenda_metrics",
            "safepak",
            "safepak_visits",
            "safepak_learn",
        )
    ]
    files += ["tools/evidence/cohort_safepak_lock.json"]
    return {
        name: hashlib.sha256((src.ROOT / name).read_bytes()).hexdigest()
        for name in files
    }


def lock(x, out, trained):
    return {
        "version": 1,
        "doi": src.DOI,
        "source_sha256": src.SHA,
        "license": "CC BY-NC 4.0",
        "credit": "Sheila Tatsumi Kimura-Medorima and Andrei Carvalho Sposito. ADDENDA-BHS2, REDU v1 (2026). Noncommercial aggregate analysis of pretreatment measurements.",
        "references": REFERENCES,
        "training": trained,
        "predictions": describe(x, out),
        "sha256": hashes(),
    }


def check(doc):
    if doc != json.loads(LOCK.read_bytes()):
        raise ValueError("Frozen Brazilian predictions or code changed")


def run(trial, training):
    trained = fit.train(training)
    x = src.baseline(trial)
    out = predict(x, trained)
    return x, out, lock(x, out, trained)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("trial", type=Path)
    cli.add_argument("training", type=Path)
    cli.add_argument(
        "--write",
        action="store_true",
        help="Create a first lock. Refuse to replace it.",
    )
    args = cli.parse_args()
    _, _, doc = run(args.trial, args.training)
    if args.write:
        with LOCK.open("x") as f:
            f.write(
                json.dumps(doc, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
            )
    else:
        check(doc)
    for label, group in doc["predictions"].items():
        print(label, group["n"], group["increments"]["a1c"]["common"])


if __name__ == "__main__":
    main()
