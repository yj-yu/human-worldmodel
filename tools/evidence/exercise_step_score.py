"""Predeclared within-Brno, held-out-person forecast comparisons.

Only aggregate errors and group curves may leave this process.
"""

from __future__ import annotations

import argparse
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import exercise_step_data as data
    from . import exercise_step_fit as estimator
    from . import exercise_step_model as m
else:
    import exercise_step_data as data
    import exercise_step_fit as estimator
    import exercise_step_model as m

BIKE = m.FULL + m.GAS + m.ANCHORS
TRAVEL = m.GAS + ("hold", "mean")
BIKE_TESTS = (
    ("action", "mechanical"),
    ("action", "blind"),
    ("action", "hold"),
    ("action", "mean"),
    ("neural", "action"),
    ("neural", "mechanical"),
)
GAS_TESTS = (("joint", "own"), ("joint", "hold"), ("joint", "mean"))


def rnd(x):
    return round(float(x), 8)


def people(group, values):
    return np.stack([values[group == key].mean(axis=0) for key in np.unique(group)])


def bootstrap(n):
    if n < 2:
        return None
    return np.random.default_rng(43037).integers(n, size=(10000, n))


def paired(diff, take):
    ends = None if take is None else np.quantile(diff[take].mean(1), [0.025, 0.975])
    return {
        "delta": rnd(diff.mean()),
        "lower": int(np.sum(diff < 0)),
        "interval": None if ends is None else [rnd(x) for x in ends],
    }


def ahead(w, models, methods):
    return {k: m.rollout(w.history, w.steps, models, k, w.power) for k in methods}


def score(w, forecast, *, detailed=True):
    """A participant retains one vote regardless of repetition or window count."""
    n = len(set(w.group))
    take = bootstrap(n)
    report = {"people": n, "issues": len(w.group), "steps": w.steps, "metrics": {}}
    tests = (BIKE_TESTS if w.power is not None else ()) + GAS_TESTS
    for col, key in enumerate(m.SIGNALS[: w.history.shape[2]]):
        if col and not detailed:
            break
        target = w.truth[:, :, col]
        rows = {}
        dist = {}
        for name, prediction in forecast.items():
            if (
                prediction.shape[:2] != target.shape
                or not np.isfinite(prediction).all()
            ):
                raise ValueError("invalid prediction")
            if col >= prediction.shape[-1]:
                continue
            error = prediction[:, :, col] - target
            dist[name] = people(w.group, np.abs(error).mean(axis=1))
            rows[name] = {
                "mae": rnd(dist[name].mean()),
                "bias": rnd(people(w.group, error.mean(axis=1)).mean()),
            }
            if w.steps > 1:
                rows[name]["by_step"] = [
                    rnd(x) for x in people(w.group, np.abs(error)).mean(0)
                ]
        pairs = {
            a + "-" + b: paired(dist[a] - dist[b], take)
            for a, b in tests
            if a in dist and b in dist
        }
        report["metrics"][key] = {"models": rows, "paired": pairs}
    return report


def cohorts(w, forecast):
    """Pool across all powers and people, never show an individual trace."""

    def avg(y):
        return [[rnd(x) for x in r] for r in people(w.group, y).mean(axis=0)]

    return {
        "history": avg(w.history),
        "observed": avg(w.truth),
        **{k: avg(a) for k, a in forecast.items()},
    }


def evaluate_cv(training, targets, *, fit=estimator.fit, methods=BIKE):
    result = {key: {} for key in targets}
    nfolds = []
    for j in range(5):
        mask = training.group % 5 == j
        train = training.keep(~mask)
        held_out = set(training.group[mask])
        if set(train.group) & held_out:
            raise AssertionError("person leakage")
        coefficients = fit(train)
        nfolds.append(
            {
                "fit_people": len(set(train.group)),
                "fit_issues": len(train.group),
                "held_out": len(held_out),
            }
        )
        for key, item in targets.items():
            include = item.group % 5 == j
            if not np.any(include):
                continue
            windows = item.keep(include)
            if not set(windows.group) <= held_out:
                raise AssertionError("unknown test group")
            estimates = ahead(windows, coefficients, methods)
            for name, values in estimates.items():
                outputs = result[key]
                if name not in outputs:
                    outputs[name] = np.full((len(include), *values.shape[1:]), np.nan)
                outputs[name][include] = values
    return result, nfolds


def condition(files, offset):
    grouped, counts = data.summarize(files, True, offset)
    training, excluded = data.windows(grouped)
    active = {"minute": (2, m.ONSET)}
    if not offset:
        active.update(long=(4, m.ONSET), steady=(4, (180,)))
    targets = {}
    missing = {}
    for k, args in active.items():
        targets[k], missing[k] = data.windows(grouped, *args)
    if not offset:
        targets["all"] = training
        missing["all"] = excluded
    forecasts, folds = evaluate_cv(training, targets)
    summaries = {}
    for key, w in targets.items():
        report = score(w, forecasts[key], detailed=not offset)
        report["excluded"] = missing[key]
        if not offset and w.steps > 1:
            report["curve"] = cohorts(w, forecasts[key])
        summaries[key] = report
    return {
        "offset": offset,
        "counts": counts,
        "folds": folds,
        "windows": len(training.group),
        "tasks": summaries,
    }


def smaller(result, contrast):
    interval = result["metrics"]["oxygen"]["paired"][contrast]["interval"]
    return interval is not None and interval[1] < 0


def results(files):
    first = condition(files, 0)
    shifted = condition(files, 5)
    main = first["tasks"]["minute"]
    return {
        "plan": m.PLAN,
        "sha256": sha256(m.FIT.read_bytes()).hexdigest(),
        "primary": smaller(main, "action-mechanical"),
        "primary_shift": smaller(shifted["tasks"]["minute"], "action-mechanical"),
        "power": smaller(main, "action-blind"),
        "neural": smaller(main, "neural-action"),
        "nominal": first,
        "sensitivity": shifted,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("brno", type=Path)
    ap.add_argument("--check", action="store_true")
    opt = ap.parse_args()
    m.save(results(data.brno(opt.brno)), m.CV, opt.check)


if __name__ == "__main__":
    main()
