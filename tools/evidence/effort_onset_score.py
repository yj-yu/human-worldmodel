"""Immediate and delayed change detectors on the same fixed exercise clock."""

from __future__ import annotations

import argparse
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import effort_onset_model as m
    from . import rolling_effort_score as previous
else:
    import effort_onset_model as m
    import rolling_effort_score as previous

d = m.d
base = previous.base
SEED = 67101
SCORES = (
    "reference",
    "original",
    *(f"{mode}_{key}" for mode in d.MODES for key in m.METHODS),
)
SPLITS = ("base", "shifted")


def predict(params, ratios, series):
    """Audit both deadlines. Each call to issue sees only its own past."""
    values = {
        "reference": np.full(len(series), params["reference"]),
        "original": m.old.logits(ratios, params["original"]),
    }
    for mode, steps in d.STEPS.items():
        batch = m.issue(params, series[:, :steps], mode)
        values.update({mode + "_" + k: v for k, v in batch.items()})
    return values


def evaluate(grids, models=None):
    train = grids[0][0]
    values = [{k: np.full(len(rows), np.nan) for k in SCORES} for rows, _ in grids]
    for j in range(10):
        params = models[str(j)] if models is not None else m.train(train, j)
        for (rows, _), outputs in zip(grids, values, strict=True):
            take = rows.person == j
            scores = predict(params, rows.ratios[take], rows.series[take])
            for k, y in scores.items():
                outputs[k][take] = y
    if any(not np.isfinite(v).all() for paths in values for v in paths.values()):
        raise ValueError("Missing held-out scores")
    return values


def ap(p, y):
    """Step integral of precision over recall. Include all tied rows at once."""
    if not y.any():
        raise ValueError("No positives")
    ix = np.argsort(-p, kind="stable")
    end = np.r_[p[ix][1:] != p[ix][:-1], True]
    cumulative = np.cumsum(y[ix])[end]
    sizes = np.flatnonzero(end) + 1
    return float(
        (np.diff(cumulative, prepend=0) * (cumulative / sizes)).sum() / y.sum()
    )


def latency(rows, mask, offset):
    n = len(np.unique(rows.person[mask]))
    # A quartile could otherwise reveal a single person's event time.
    return {
        "people": n,
        "quartiles": np.percentile(rows.delay[mask] + offset, [25, 50, 75]).tolist()
        if n >= 5
        else None,
    }


def decision(rows, p, offset, cut):
    stats = previous.decision(p, rows.event, rows.person, cut)
    stats["latency"] = latency(rows, (p >= cut) & rows.event, offset)
    return stats


def paired(delta):
    if delta.shape != (10,):
        raise ValueError("Require one score per held-out participant")
    draw = np.random.Generator(np.random.PCG64(SEED)).integers(10, size=(10000, 10))
    lo, hi = np.quantile(delta[draw].mean(axis=1), [0.025, 0.975])
    return {
        "delta": float(delta.mean()),
        "low": float(lo),
        "high": float(hi),
        "improved": int((delta < 0).sum()),
    }


def stats(rows, raw):
    y = rows.event
    person = rows.person
    loss = {}
    results = {}
    for key in SCORES:
        u = raw[key]
        if u.shape != y.shape or not np.isfinite(u).all():
            raise ValueError("Invalid out-of-fold logits")
        p = m.old.sigmoid(u)
        loss[key] = base.group_mean((p - y) ** 2, person)
        integrals = [ap(p[person == j], y[person == j]) for j in np.unique(person[y])]
        offset = 15 if key.startswith("later_") else 0
        results[key] = {
            "brier": float(loss[key].mean()),
            "ap": float(np.mean(integrals)),
            "apPeople": len(integrals),
            "logloss": float(
                base.group_mean(np.logaddexp(0, u) - y * u, person).mean()
            ),
            "observed": float(base.group_mean(y, person).mean()),
            "predicted": float(base.group_mean(p, person).mean()),
            "calibration": previous.calibration(p, y, person),
            "calls": [decision(rows, p, offset, c) for c in (0.5, 0.1)],
        }
    for key in SCORES[1:]:
        result = results[key]
        for name in ("reference", "original", "now_both"):
            if name != key:
                result["vs_" + name] = paired(loss[key] - loss[name])
    return results


def report(grids, outputs, weights):
    result = {
        "plan": d.PLAN,
        "previous": d.grid.PLAN,
        "digest": sha256(weights.encode()).hexdigest(),
        "seed": SEED,
    }
    for name, (rows, checks), scores in zip(SPLITS, grids, outputs, strict=True):
        result[name] = {
            "n": len(rows),
            "people": len(np.unique(rows.person)),
            "events": int(rows.event.sum()),
            "sessionCount": len(np.unique(rows.index[:, :2], axis=0)),
            "allDelays": latency(rows, rows.event, 0),
            "availability": checks,
            "methods": stats(rows, scores),
        }
    return result


def run(grids, write=False, models=None):
    outputs = evaluate(grids, models)
    fit = m.train(grids[0][0]) if models is None else models["all"]
    weights = m.old.m.encode(m.population(fit))
    result = report(grids, outputs, weights)
    base.save(m.PATH, weights, write)
    base.save(m.RESULT, m.old.m.encode(result), write)
    for name in SPLITS:
        print(name, result[name]["n"], result[name]["events"])
        for key, row in result[name]["methods"].items():
            print(
                key,
                *(f"{row[k]:.7f}" for k in ("brier", "logloss", "ap")),
                [(x["tp"], x["fp"]) for x in row["calls"]],
            )
        print(
            "Immediate vs original", result[name]["methods"]["now_both"]["vs_original"]
        )
        print(
            "Delayed vs immediate", result[name]["methods"]["later_both"]["vs_now_both"]
        )
    return outputs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--check", action="store_true")
    group.add_argument("--write", action="store_true")
    opts = parser.parse_args()
    run(d.collect(opts.folder), opts.write)
