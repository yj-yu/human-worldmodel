"""Evaluate label-free forecasts and activity-change alerts on two rolling grids."""

from __future__ import annotations

import argparse
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_score as base
    from . import rolling_effort_model as m
else:
    import effort_score as base
    import rolling_effort_model as m

d = m.d
SEED = 65901
N = 10000
BINS = (0.0, 0.01, 0.05, 0.2, 0.5, 0.8, 1.0)
MODELS = ("mean", "last", *m.RULES, "network")


def paired(delta):
    size = len(delta)
    if size < 5:
        raise ValueError("Too few people")
    draw = np.random.Generator(np.random.PCG64(SEED)).integers(size, size=(N, size))
    lo, hi = np.quantile(delta[draw].mean(axis=1), [0.025, 0.975], axis=0)
    return {
        "delta": delta.mean(axis=0).tolist(),
        "low": lo.tolist(),
        "high": hi.tolist(),
        "improved": (delta < 0).sum(axis=0).tolist(),
    }


def forecasting(samples, paths, *, all_models=True):
    rows = {}
    errors = {}
    for rule in MODELS if all_models else ("history", "fusion"):
        forecast = paths[rule]
        if forecast.shape != samples.target.shape:
            raise ValueError("Two forecast intervals required")
        diff = m.m.bound(forecast) - samples.target
        mae = base.group_mean(abs(diff), samples.person)
        bias = base.group_mean(diff, samples.person)
        errors[rule] = mae.mean(axis=1)
        scores = {
            "mae": mae.mean(axis=(0, 1)).tolist(),
            "bias": bias.mean(axis=(0, 1)).tolist(),
        }
        if all_models:
            scores.update(
                time=mae.mean(axis=0).tolist(),
                biasByTime=bias.mean(axis=0).tolist(),
                floored=(forecast < 1).sum(axis=(0, 1)).tolist(),
            )
        rows[rule] = scores
    for rule, e in errors.items():
        if rule != "history":
            rows[rule]["paired"] = paired(e - errors["history"])
    return {
        "n": len(samples),
        "people": len(np.unique(samples.person)),
        "methods": rows,
    }


def calibration(p, event, who):
    """Merge neighbors using contributor counts only. Keep probability mass explicit."""
    blocks = []
    lo = 0.0
    for hi in BINS[1:]:
        mask = (p >= lo) & ((p < hi) | (hi == 1.0))
        if len(np.unique(who[mask])) >= 5:
            blocks.append((lo, hi))
            lo = hi
    if not blocks:
        raise ValueError("Too few people to report calibration")
    blocks[-1] = (blocks[-1][0], 1.0)
    rows = []
    weights = m.m.d.weights(who)
    for lo, hi in blocks:
        mask = (p >= lo) & ((p < hi) | (hi == 1.0))
        w = weights[mask]
        rows.append(
            {
                "lower": lo,
                "upper": hi,
                "n": int(mask.sum()),
                "people": len(np.unique(who[mask])),
                "events": int(event[mask].sum()),
                "mass": float(w.sum() / weights.sum()),
                "predicted": float(np.average(p[mask], weights=w)),
                "observed": float(np.average(event[mask], weights=w)),
            }
        )
    return rows


def decision(p, event, who, threshold):
    alert = p >= threshold
    tp = int((alert & event).sum())
    fp = int((alert & ~event).sum())
    tn = int((~alert & ~event).sum())
    fn = int((~alert & event).sum())

    def rate(x, mask):
        return float(base.group_mean(x[mask], who[mask]).mean())

    return {
        "cut": threshold,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "eventPeople": len(np.unique(who[event])),
        "otherPeople": len(np.unique(who[~event])),
        "miss": rate(~alert, event),
        "false": rate(alert, ~event),
        "fpPerHour": fp * 3600 / (len(who) * d.WIDTH),
        "pooledPrecision": tp / (tp + fp) if tp + fp else None,
    }


def detection(samples, raw):
    event = samples.event
    who = samples.person
    brier = {}
    results = {}
    for key in m.DETECTORS:
        z = raw[key]
        if not np.isfinite(z).all() or z.shape != event.shape:
            raise ValueError("Expected one held-out logit per interval")
        p = m.sigmoid(z)
        brier[key] = base.group_mean((p - event) ** 2, who)
        logloss = base.group_mean(np.logaddexp(0, z) - event * z, who)
        results[key] = {
            "brier": float(brier[key].mean()),
            "logloss": float(logloss.mean()),
            "average": float(base.group_mean(p, who).mean()),
            "observed": float(base.group_mean(event, who).mean()),
            "calibration": calibration(p, event, who),
            "calls": [decision(p, event, who, cut) for cut in (0.5, 0.1)],
        }
    for key in m.DETECTORS[1:]:
        results[key]["paired"] = paired(brier[key] - brier["reference"])
    return results


def evaluate(grids, models=None):
    """Use the very same fitted coefficients for the offset sensitivity study."""
    first = grids[0][0]
    outputs = []
    for rows, _ in grids:
        outputs.append(
            (
                {k: np.full_like(rows.target, np.nan, dtype=float) for k in MODELS},
                {k: np.full(len(rows), np.nan) for k in m.DETECTORS},
            )
        )
    for held in np.unique(first.person):
        fit = m.train(first, held) if models is None else models[held]
        for (rows, _), (pred, raw) in zip(grids, outputs, strict=True):
            mask = rows.person == held
            sub = rows.select(mask)
            # Deliberately pass no label, activity or time to either branch.
            for k, x in m.issue(fit, sub.history, sub.current, sub.placebo).items():
                pred[k][mask] = x
            for k, x in m.detect(fit, sub.current).items():
                raw[k][mask] = x
    return outputs


def summary(grid, output):
    samples, audit = grid
    pred, raw = output

    def subset(group):
        return forecasting(
            samples.select(group),
            {k: pred[k][group] for k in ("history", "fusion")},
            all_models=False,
        )

    return {
        "audit": audit,
        "forecast": forecasting(samples, pred),
        "state": {k: subset(samples.stratum == j) for j, k in enumerate(d.STRATA)},
        "activity": {k: subset(samples.task == j) for j, k in enumerate(m.m.d.GROUPS)},
        "detectors": detection(samples, raw),
    }


def report(grids, outputs, weights):
    details = [
        summary(grid, output) for grid, output in zip(grids, outputs, strict=True)
    ]
    return base.neat(
        {
            "source": m.m.d.raw.DOI,
            "plan": d.PLAN,
            "seed": SEED,
            "resamples": N,
            "digest": sha256(weights.encode()).hexdigest(),
            "channels": list(m.m.d.CHANNELS),
            "base": details[0],
            "shifted": details[1],
        }
    )


def print_primary(results):
    for grid in ("base", "shifted"):
        row = results[grid]
        methods = row["forecast"]["methods"]
        x = methods["fusion"]["paired"]
        print(
            grid,
            "n",
            row["forecast"]["n"],
            "O2",
            methods["history"]["mae"][0],
            methods["fusion"]["mae"][0],
            x["delta"][0],
            x["low"][0],
            x["high"][0],
        )
        detector = row["detectors"]["fusion"]
        print(
            grid,
            "Brier",
            row["detectors"]["reference"]["brier"],
            detector["brier"],
            "0.5",
            detector["calls"][0],
        )


def run(grids, write=False):
    outputs = evaluate(grids)
    weights = m.m.encode(m.population(grids[0][0]))
    details = report(grids, outputs, weights)
    base.save(m.WEIGHTS, weights, write)
    base.save(m.RESULT, m.m.encode(details), write)
    print_primary(details)
    return outputs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    opts = parser.parse_args()
    run(d.collect(opts.folder), opts.write)
