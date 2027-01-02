"""Score the oral forecast against checked arm aggregates only."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import cohort_disposition_lock as plan
from . import cohort_disposition_metrics as metrics
from . import cohort_disposition_source as source

FILE = plan.LOCK.with_name("cohort_disposition_score.json")


def profile(key, curve, grid, means, *, combination=False):
    """Keep the sampled times only. Do not fill gaps in either curve."""
    mask = curve.scored
    t = curve.hours[mask]
    y = curve.ng_ml[mask]
    idx = np.searchsorted(grid, t)
    np.testing.assert_array_equal(grid[idx], t)
    is_met = curve.label == "d3og"
    pred = {
        k: means[k + ("_d3og" if is_met else "")][idx]
        for k in (plan.MET if is_met else plan.PARENT)
    }
    return {
        "arm": key,
        "source": curve.key,
        "data_sha256": curve.sha256,
        "article": plan.DOI[curve.key.split("/")[0]],
        "n": curve.n,
        "substance": curve.label,
        "structural_zero": curve.inserted,
        "primary": key in plan.PRIMARY and not is_met and not combination,
        "coadministered": combination,
        "later_hours": curve.hours[~mask].tolist(),
        "hours": t.tolist(),
        "ng_ml": y.tolist(),
        "prediction": {k: v.tolist() for k, v in pred.items()},
        "observed": metrics.characteristics(t, y),
        "scores": {k: metrics.evaluate(t, y, v) for k, v in pred.items()},
        "windows": {k: metrics.windows(t, y, v) for k, v in pred.items()},
    }


def evaluate(directory):
    lock = source.locked()
    curves = source.read(directory)
    z = plan.numeric.normals()
    reports = {}
    interactions = {}
    for key, arm in plan.ARMS.items():
        sources = [arm.source]
        if key in plan.METABOLITE:
            sources.append(plan.METABOLITE[key])
        if key in plan.PAIRS:
            sources.append(plan.PAIRS[key])
        t = np.unique(np.concatenate([plan.HOURS, *[curves[a].hours for a in sources]]))
        means = plan.predict(arm, t, z)
        for k, v in means.items():
            np.testing.assert_allclose(
                v[np.searchsorted(t, plan.HOURS)],
                lock["mean_ng_ml"][key][k],
                rtol=0,
                atol=5.2e-8,
            )
        reports[key] = profile(key, curves[arm.source], t, means)
        if key in plan.METABOLITE:
            reports[key + "_d3og"] = profile(
                key, curves[plan.METABOLITE[key]], t, means
            )
        if key in plan.PAIRS:
            combo = curves[plan.PAIRS[key]]
            reports[key + "_paired"] = profile(key, combo, t, means, combination=True)
            interactions[key] = metrics.pair(curves[arm.source], combo)
    assert len(reports) == len(plan.BLOBS)
    return {
        "version": 1,
        "forecast_commit": source.FORECAST,
        "forecast_sha256": source.LOCK_SHA,
        "credit": plan.CREDIT,
        "reuse": "https://creativecommons.org/licenses/by-sa/4.0/",
        "changes": "Unit conversions, protocol predose zeros and truncation, integrated and sample-time errors.",
        "input_curves": len(curves),
        "input_samples": sum(len(v.hours) - int(v.inserted) for v in curves.values()),
        "primary": metrics.primary(reports),
        "interactions": interactions,
        "profiles": reports,
    }


def rounded(obj):
    if isinstance(obj, float):
        return round(obj, 9)
    if isinstance(obj, dict):
        return {k: v if k == "hours" else rounded(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return list(map(rounded, obj))
    return obj


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("directory", type=Path)
    opts = cli.add_mutually_exclusive_group(required=True)
    opts.add_argument("--write", action="store_true")
    opts.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = rounded(evaluate(args.directory))
    if args.write:
        FILE.write_text(
            json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
    if json.loads(FILE.read_bytes()) != result:
        raise ValueError("Rerun score review")
    print(result["primary"])
