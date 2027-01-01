"""After scoring, trace eGFR errors through a fixed model on the same rows.

All reference concentrations and treatment changes here are simulated.
The survey provides measured baseline variables only. No outcome is fitted.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from human_worldmodel.trials import renal
from human_worldmodel.trials import response as r

from . import cohort_quantiles as q
from . import cohort_renal_score as s
from . import cohort_sources as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
BANDS = (0, 10, 15, 20, 25, 30)
MODELS = ("profile", "full")


def effective(w):
    return float(w.sum() ** 2 / (w @ w)) if len(w) else 0.0


def supported(w):
    return len(w) >= 30 and effective(w) >= 20


def errors(v, w):
    w = w / w.sum()
    return {"bias": float(w @ v), "mae": float(w @ abs(v))}


def bands(frame, training=False):
    """Coarse BUN intervals. Suppress values in sparse intervals."""
    w = frame.main.to_numpy(float)
    index = np.searchsorted(BANDS, frame.bun.to_numpy(float), side="right") - 1
    output = []
    if not training:
        y = frame.egfr.to_numpy()
        loss = q.losses(y, s.predict(frame)["full"], renal.BOUNDS)
    for i in range(len(BANDS)):
        t = index == i
        if not supported(w[t]):
            output.append(None)
            continue
        row = {"n": int(t.sum()), "effective": effective(w[t])}
        if not training:
            for k in ("mae", "bias", "width", "coverage"):
                row[k] = float(np.average(loss[k][t], weights=w[t]))
        output.append(row)
    return output


def drug_metrics(rows, filtration):
    """Common synthetic protocol, all random effects set to zero."""
    p = r.parameters(
        {
            **{
                k: rows[k].to_numpy()
                for k in ("age", "female", "bmi", "duration", "a1c", "fpg")
            },
            "egfr": filtration,
            "effects": np.zeros((len(rows), 6)),
        },
        variable=False,
    )
    y = r.response(p, 10, 24)
    return {k: y[k] for k in ("auc", "delta_a1c", "delta_fpg")}


def impact(frame, units):
    y = frame.egfr.to_numpy(float)
    low, high = renal.BOUNDS
    forecasts = s.predict(frame)
    point = {k: np.sort(forecasts[k], axis=1)[:, 1] for k in MODELS}

    def inside(v):
        return (v >= low) & (v <= high)

    fit = inside(y)
    for values in point.values():
        fit &= inside(values)
    # Relative AUC cancels dose, BMI, latent clearance, age and sex.
    # Evaluate only where the reference and both point forecasts have
    # support. The same people contribute to both sides of the contrast.
    a = frame.main.to_numpy(float)
    rel = {
        k: 100 * ((y[fit] / values[fit]) ** 0.333 - 1) for k, values in point.items()
    }

    def summarize(rows, weights, values):
        if not supported(weights):
            return None
        return {
            "n": len(rows),
            "effective": effective(weights),
            **{k: errors(v, weights) for k, v in values.items()},
            "paired": q.design_difference(
                rows, units, weights, abs(values["full"]) - abs(values["profile"])
            ),
        }

    auc = summarize(frame.loc[fit], a[fit], rel)
    below = y[fit] < 60
    separate = {}
    for label, t in (("below_60", below), ("at_least_60", ~below)):
        separate[label] = summarize(
            frame.loc[fit].iloc[t], a[fit][t], {k: v[t] for k, v in rel.items()}
        )
    fast = frame.fast.to_numpy(float)
    fasting = (fast > 0) & frame.fpg.between(*r.LIMITS["fpg"]).to_numpy()
    keep = fit & fasting
    subset = frame.loc[keep]
    truth = drug_metrics(subset, y[keep])
    missed = {}
    for key, level in point.items():
        out = drug_metrics(subset, level[keep])
        # Independent unit / sign check against the general PK routine.
        if not np.allclose(
            100 * (out["auc"] / truth["auc"] - 1),
            rel[key][fasting[fit]],
            rtol=1e-10,
            atol=1e-10,
        ):
            raise ValueError("AUC ratio differs from the pharmacokinetic calculation")
        missed[key] = {m: out[m] - truth[m] for m in truth}
    modeled = {
        k: summarize(subset, fast[keep], {m: missed[m][k] for m in MODELS})
        for k in truth
    }
    return {
        "n": len(frame),
        "reference_supported": int(inside(y).sum()),
        "median_unsupported": {k: int((~inside(v)).sum()) for k, v in point.items()},
        "auc_relative_percent": auc,
        "by_reference": separate,
        "fasting_before_kidney_screen": int(fasting.sum()),
        "fasting_difference": modeled,
    }


def evaluate(later, earlier):
    from .cohort_renal_survey import period

    results = s.read()
    training, _, _ = period(later, src.TRAIN)
    out = {"model": s.COEF, "lower": list(BANDS), "training": bands(training, True)}
    for key, folder, cycles in (
        ("later", later, ("L",)),
        ("earlier", earlier, src.EARLIER),
    ):
        block, units, missing = period(folder, cycles, keep_fasting=True)
        if simplify(s.block(block, units, missing, later=key == "later"), 7) != {
            k: v for k, v in results["evaluations"][key].items() if k != "unbridged"
        }:
            raise ValueError("Fasting data must leave the primary analysis unchanged")
        out[key] = {"bands": bands(block), "propagation": impact(block, units)}
    return simplify(out, 7)


def read():
    s.verify()
    out = json.loads(OUT.read_bytes())
    if out["model"] != s.COEF or out["lower"] != list(BANDS):
        raise ValueError("Stale renal sensitivity report")
    return out


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--later", type=Path, required=True, help="Cache with training and later waves"
    )
    cli.add_argument("--earlier", type=Path, required=True)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    results = evaluate(args.later, args.earlier)
    if args.write:
        OUT.write_text(json.dumps(results, indent=2, allow_nan=False) + "\n")
    if results != read():
        raise ValueError("Sensitivity results changed")
    for era in s.PERIODS:
        print(era, results[era]["propagation"]["auc_relative_percent"])
