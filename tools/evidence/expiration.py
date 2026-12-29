"""Analysis for EXPIRATION_PROTOCOL.md, restricted to the registered comparisons."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .expiration_data import HASHES, Sample, Survey, Traces, survey
from .expiration_models import (
    FRACTIONS,
    KINDS,
    PENALTIES,
    Calibration,
    average,
    errors,
    forecasts,
    moments,
    tune,
)
from . import expiration_update as update
from .phenoage import interval

PLAN = "531b3acf6350f62288bf267132519f1af5e54ddd"
HERE = Path(__file__).resolve().parent
RESULTS = HERE / "expiration_results.json"


def metrics(actual: Traces, estimate):
    """Loss is the mean absolute cumulative trajectory error, in mL."""
    e = errors(actual.y, estimate)
    d = (estimate - actual.y) * 1000
    return dict(
        maeML=average(e, actual.weight),
        unweightedML=float(np.mean(e)),
        endMAE=average(np.abs(d[:, -1]), actual.weight),
        endBias=average(d[:, -1], actual.weight),
        byTime=average(np.abs(d), actual.weight),
    )


def compare(sample: Sample, estimates: dict):
    import pandas as pd

    p = sample.current
    order = ["history", "replay", "blend"]
    error = {name: errors(p.y, value) for name, value in estimates.items()}
    difference = np.column_stack([error[k] - error["memory"] for k in order])
    scores = average(difference, p.weight)
    design = pd.DataFrame(
        [(s, u) for s, units in sample.design.items() for u in units], columns=["SDMVSTRA", "SDMVPSU"]
    )
    d = pd.DataFrame(dict(SDMVSTRA=p.stratum, SDMVPSU=p.psu, weight=p.weight))
    df, bounds = interval(d, design, scores, lambda data, w: average(difference, w))
    paired = {}
    gate = True
    for i, name in enumerate(order):
        measured = bool(gate)
        gate = gate and bool(bounds[i, 1] > 0)
        paired[name] = dict(
            gain=scores[i],
            low=bounds[i, 1],
            high=bounds[i, 2],
            tested=measured,
            passed=bool(gate),
            unweighted=np.mean(difference[:, i]),
            improved=int(np.sum(difference[:, i] > 0)),
            tied=int(np.sum(difference[:, i] == 0)),
            share=average(difference[:, i] > 0, p.weight),
        )
    ages = []
    for lower in (20, 40, 60):
        take = (p.age >= lower) & (p.age < lower + 20)
        if np.count_nonzero(take) >= 50:
            ages.append(
                dict(
                    lo=lower,
                    hi=lower + 19,
                    n=int(take.sum()),
                    gain=average(difference[take, 0], p.weight[take]),
                )
            )
    return dict(
        counts=sample.counts,
        df=int(df),
        strata=len(sample.design),
        psus=sum(len(u) for u in sample.design.values()),
        models={k: metrics(p, y) for k, y in estimates.items()},
        comparisons=paired,
        age=ages,
    )


def evaluate(sample: Sample, fit: Calibration):
    estimates = forecasts(fit, sample.current.x, sample.previous.x, sample.previous.y)
    result = compare(sample, estimates)
    result["coldStart"] = {
        kind: metrics(sample.first, model.predict(sample.first.x)) for kind, model in fit.models.items()
    }
    return result


def check_disjoint(*groups: Survey):
    seen = set()
    for group in groups:
        if seen.intersection(group.all_ids):
            raise ValueError("Overlapping survey IDs")
        seen.update(group.all_ids)


def develop(folder, download=False):
    a = survey(folder, "E", download)
    first = a.sample.first
    stats = {kind: moments(first.x, first.y, first.weight, kind) for kind in KINDS}
    b = survey(folder, "F", download)
    check_disjoint(a, b)
    fit = tune(stats, b.sample.current, b.sample.previous)
    return a, b, stats, fit


def calibration(a, b, fit):
    return {
        "plan": PLAN,
        "sources": HASHES,
        "development": a.sample.counts,
        "tuning": b.sample.counts,
        "penalties": PENALTIES,
        "fractions": FRACTIONS,
        "tuningMAE": fit.grid,
        "lambda": {kind: m.penalty for kind, m in fit.models.items()},
        "alpha": fit.alpha,
        "blend": fit.blend,
    }


def canonical(value):
    """Preserve sub-microlitre differences without platform-dependent BLAS noise."""
    if isinstance(value, dict):
        return {k: canonical(v) for k, v in value.items()}
    if isinstance(value, (tuple, list, np.ndarray)):
        return [canonical(v) for v in value]
    if isinstance(value, (float, np.floating)):
        if not np.isfinite(value):
            raise ValueError("Nonfinite output")
        return round(float(value), 7)
    return value


def report(a, b, c, fit):
    check_disjoint(a, b, c)
    result = calibration(a, b, fit)
    result["main"] = evaluate(c.sample, fit)
    if c.sensitivity is None:
        raise ValueError("Missing prespecified A+B check")
    result["sensitivity"] = evaluate(c.sensitivity, fit)
    for row in result["sensitivity"]["comparisons"].values():
        # Sensitivity estimates are descriptive, with no claims from the gate.
        row.update(tested=False, passed=False)
    return canonical(result)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    cli.add_argument("--download", action="store_true")
    choice = cli.add_mutually_exclusive_group()
    choice.add_argument("--development", action="store_true", help="Read E and F only")
    choice.add_argument("--check", action="store_true")
    choice.add_argument("--output", type=Path)
    args = cli.parse_args()
    a, b, _, fit = develop(args.folder, args.download)
    grid, models = update.tune_changes(update.training(a.sample), b.sample)
    tuning = calibration(a, b, fit)
    tuning["changes"] = {"grid": grid, "lambda": {k: m.penalty for k, m in models.items()}}
    if args.development:
        print(json.dumps(canonical(tuning), indent=2))
        return
    if canonical(tuning) != json.loads((HERE / "expiration_tuning.json").read_text()):
        raise ValueError("Tuning differs from the frozen record")
    final = survey(args.folder, "G", args.download)
    result = report(a, b, final, fit)
    result["changes"] = canonical({**tuning["changes"], **update.results(final, fit, models)})
    if args.check:
        if result != json.loads(RESULTS.read_text()):
            raise SystemExit("Aggregate expiration results differ")
        print("All aggregate expiration results match")
    elif args.output:
        args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        print("Wrote aggregate results", args.output)
    else:
        print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
