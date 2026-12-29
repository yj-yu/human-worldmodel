"""Post hoc audit of information availability, missing tails and paired loss.

See EXPIRATION_AUDIT.md. Only aggregate quantities leave this module. Original
frozen estimates must still reproduce before any additional analysis is run.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import expiration as study
from . import expiration_browser as browser
from . import expiration_cutoff as cutoff
from . import expiration_data as data
from . import expiration_models as model
from . import expiration_update as change
from .phenoage import interval

PLAN = "14a4390928c08900a32d85271f64dc050ff1048b"
OUTPUT = study.HERE / "expiration_cutoff_results.json"
MODELS = ("history", "memory", "replay", "blend", "two", "joint")
HORIZONS = (
    ("history", "memory"),
    ("replay", "memory"),
    ("replay", "blend"),
    ("replay", "joint"),
    ("blend", "joint"),
)
TRAJECTORY = (
    ("history", "memory"),
    ("replay", "memory"),
    ("replay", "joint"),
    ("blend", "joint"),
    ("two", "joint"),
)


def quantiles(values, weight):
    """Weighted inverse empirical CDF. One mean loss per person."""
    order = np.argsort(values, kind="stable")
    mass = np.cumsum(weight[order], dtype=float)
    pos = np.searchsorted(mass, mass[-1] * np.array([0.5, 0.9]))
    return values[order[pos]]


def distribution(v, w):
    med, tail = quantiles(v, w)
    return dict(maeML=model.average(v, w), medianML=med, p90ML=tail)


def bounds(sample, design, values):
    import pandas as pd

    if values.ndim != 2 or len(values) != len(sample) or not np.isfinite(values).all():
        raise ValueError("Expected complete finite paired contrasts")
    cells = pd.DataFrame(
        [(s, u) for s, units in design.items() for u in units], columns=["SDMVSTRA", "SDMVPSU"]
    )
    frame = pd.DataFrame(dict(SDMVSTRA=sample.stratum, SDMVPSU=sample.psu, weight=sample.weight))
    return interval(
        frame, cells, model.average(values, sample.weight), lambda _d, w: model.average(values, w)
    )


def predict(cut, fit, updates):
    o = cut.previous
    result = model.forecasts(fit, cut.x, o.x, o.y)
    for k in ("two", "joint"):
        result[k] = change.predict(updates[k], cut.x, o.x, o.y)
    if not all(np.isfinite(result[k]).all() and result[k].shape == (len(o), 50) for k in MODELS):
        raise ValueError("Some estimates are missing")
    return {k: result[k] for k in MODELS}


def trajectory(sample, design, errors):
    """Errors are absolute mL at 50 horizons. Require complete data."""
    losses = {k: a.mean(axis=1) for k, a in errors.items()}
    delta = np.column_stack([losses[a] - losses[b] for a, b in TRAJECTORY])
    df, ci = bounds(sample, design, delta)
    gains = []
    for i, (a, b) in enumerate(TRAJECTORY):
        estimate, low, high = ci[i]
        v = delta[:, i]
        gains.append(
            dict(
                first=a,
                second=b,
                gain=estimate,
                low=low,
                high=high,
                improved=int((v > 0).sum()),
                tied=int((v == 0).sum()),
                share=model.average(v > 0, sample.weight),
            )
        )
    return dict(
        n=len(sample),
        df=int(df),
        scores={k: distribution(v, sample.weight) for k, v in losses.items()},
        gains=gains,
    )


def time_bands(sample, design, errors):
    """One family of 250 paired differences. Include empty survey cells."""
    from scipy.stats import t

    delta = np.hstack([errors[a] - errors[b] for a, b in HORIZONS])
    df, ci = bounds(sample, design, delta)
    critical = t.ppf(1 - 0.05 / (2 * delta.shape[1]), df)
    factor = critical / t.ppf(0.975, df)
    series = []
    for (a, b), block in zip(HORIZONS, np.split(ci, len(HORIZONS)), strict=True):
        mean, low, high = block.T
        half = (high - low) * factor / 2
        series.append(
            dict(
                first=a,
                second=b,
                estimate=mean,
                low=low,
                high=high,
                adjustedLow=mean - half,
                adjustedHigh=mean + half,
            )
        )
    return dict(df=int(df), tests=delta.shape[1], critical=critical, comparisons=series)


def available(errors, w):
    observed = np.isfinite(errors["history"])
    if not all(np.array_equal(np.isfinite(a), observed) for a in errors.values()):
        raise ValueError("Availability must not depend on the estimator")
    if (np.diff(observed.astype(int), axis=1) > 0).any():
        raise ValueError("A partial effort must be a prefix")
    weight = model.average(observed, w)
    if not (weight > 0).all():
        raise ValueError("No data for a horizon")
    scores = {k: model.average(np.where(observed, a, 0), w) / weight for k, a in errors.items()}
    return dict(people=observed.sum(axis=0).tolist(), weightedShare=weight, maeML=scores)


def groups(mask, w, errors):
    """Describe scaled error inside/outside marginal support without refitting."""
    rows = []
    for take in (mask, ~mask):
        if int(take.sum()) < 50:
            raise ValueError("Insufficient support for a subgroup")
        scores = {k: distribution(v[take].mean(axis=1), w[take]) for k, v in errors.items()}
        rows.append(dict(n=int(take.sum()), weightedShare=model.average(take, w), scores=scores))
    return dict(flagged=rows[0], unflagged=rows[1])


def losses(y, pred):
    return {k: np.abs(v - y) * 1000 for k, v in pred.items()}


def report(sample, pre, fit, updates, limits):
    strict = cutoff.Cutoff(
        sample.previous, sample.current.x, sample.current.order, len(sample.first), len(sample.current)
    )
    errors = losses(sample.current.y, predict(strict, fit, updates))
    original = trajectory(sample.previous, sample.design, errors)
    original["bands"] = time_bands(sample.previous, sample.design, errors)
    original["support"] = groups(cutoff.outside(strict, limits), sample.previous.weight, errors)
    # Make and freeze the predictions before the current quality and targets
    # are linked. Never use a later maneuver to stand in for a rejected one.
    cut, keys = cutoff.offer(sample.first, pre)
    pred = predict(cut, fit, updates)
    flag = cutoff.outside(cut, limits)
    y, eligible = cutoff.score_inputs(cut, pre, keys, sample.current)
    error = losses(y, pred)
    observed = available(error, cut.previous.weight)
    full = np.isfinite(y[:, -1])
    previous = cut.previous.take(full)
    e = {k: a[full] for k, a in error.items()}
    complete = trajectory(previous, sample.design, e)
    complete["support"] = groups(flag[full], previous.weight, e)
    return dict(
        plan=PLAN,
        source=study.PLAN,
        survey=data.HASHES,
        original=original,
        following=dict(
            first=cut.first_count,
            candidates=cut.candidate_count,
            inputs=len(keys),
            same=int(eligible.sum()),
            warned=int(flag.sum()),
            available=observed,
            complete=complete,
        ),
    )


def build(folder):
    a, b, _, fit = study.develop(folder)
    grid, models = change.tune_changes(change.training(a.sample), b.sample)
    raw = data.records(folder, "G")
    c = data.qualified("G", raw)
    check = study.report(a, b, c, fit)
    check["changes"] = study.canonical(
        dict(
            grid=grid,
            **{"lambda": {k: m.penalty for k, m in models.items()}},
            **change.results(c, fit, models),
        )
    )
    if check != json.loads(study.RESULTS.read_text()):
        raise ValueError("Original assessment does not reproduce")
    limits = browser.limits(a.sample)
    if limits != browser.load()["limits"]:
        raise ValueError("Browser warning limits changed")
    return study.canonical(report(c.sample, raw[-1], fit, models, limits))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path)
    mode = cli.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    args = cli.parse_args()
    value = build(args.folder)
    content = json.dumps(value, indent=2, allow_nan=False) + "\n"
    if args.write:
        OUTPUT.write_text(content, encoding="utf8")
    elif OUTPUT.read_text(encoding="utf8") != content:
        raise SystemExit("Cutoff audit differs")
    after = value["following"]
    print(
        "Availability",
        after["first"],
        after["candidates"],
        after["inputs"],
        after["complete"]["n"],
        after["same"],
    )
    print("Complete", after["complete"]["scores"])


if __name__ == "__main__":
    main()
