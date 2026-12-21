"""Score paired forecasts and stratify by the timing of logged activity.

This is the only use of hidden diary strata in the main analysis.
"""

from __future__ import annotations

import numpy as np

if __package__:
    from . import pulse_width_fit as study
else:
    import pulse_width_fit as study

dose = study.frozen.dose


def groups(w, site):
    out = {"all": np.ones(len(w.people), bool)}
    if site == "brno":
        activity = (w.logs[:, 24:36, 6:11] > 0).any(-1)
        a, b = activity[:, :6].any(1), activity[:, 6:].any(1)
        boundary = activity[:, 5] & activity[:, 6]
        out.update(
            active=a | b,
            neither=~(a | b),
            past_only=a & ~b,
            later_only=~a & b,
            both=a & b,
            touching=boundary,
            apart=a & b & ~boundary,
        )
    return out


def scores(estimates, y):
    for key, est in estimates.items():
        signed = est.center - y
        error = abs(signed)
        half = est.half
        score = 2 * half + 20 * np.maximum(0, error - half)
        yield (
            key,
            {
                "mae": error,
                "signed": signed,
                "coverage": error <= half,
                "width": 2 * half,
                "below": signed > half,
                "above": signed < -half,
                "score": score,
            },
        )


def block(w, mask, estimates):
    people = w.people[mask]
    n = len(np.unique(people))
    size = {"bins": mask.sum(), "people": n}
    if n < 10:
        return size, {}
    latest = np.isfinite(w.future[mask, 8])
    size["extra"] = {
        "pulse": latest[:, 1].sum(),
        "both": latest.all(1).sum(),
        "either": latest.any(1).sum(),
    }
    y = w.future[:, study.m.LEADS].astype(float)
    if not np.isfinite(y).all():
        raise ValueError("Missing scored label")
    metrics = {
        k: {name: dose.by_person(people, v[mask]) for name, v in row.items()}
        for k, row in scores(estimates, y)
    }
    size["methods"] = {
        k: {name: v.mean(0) for name, v in row.items()} for k, row in metrics.items()
    }
    return size, metrics


def contrast(a, b, draws, names=("score", "width", "coverage")):
    out = {}
    for name in names:
        v = a[name] - b[name]
        v[np.abs(v) < 1e-10] = 0
        out[name] = dose.delta(v, draws)
    return out


def report(w, estimates, site):
    rows = {}
    raw = {}
    for name, mask in groups(w, site).items():
        stats, metrics = block(w, mask, estimates)
        rows[name] = stats
        if not metrics:
            continue
        draws = dose.boot(stats["people"])
        change = {
            "pulse_minus_" + key: contrast(metrics["pulse"], metrics[key], draws)
            for key in ("constant", study.BASE)
        }
        for key in study.LATE:
            change[key + "_minus_original"] = contrast(
                metrics[key],
                metrics[study.BASE],
                draws,
                ("score", "mae", "width", "coverage"),
            )
        stats["paired"] = change
        raw[name] = metrics
    return rows, raw


def cross(raw):
    out = {}
    for k, masked in raw["index"].items():
        planned = raw["recorded"][k]
        draws = dose.boot(len(masked["pulse"]["score"]))
        out[k] = {
            name: contrast(
                planned[name],
                masked[name],
                draws,
                ("score", "mae", "width", "coverage"),
            )
            for name in ("original", "pulse", "constant")
        }
    return out
