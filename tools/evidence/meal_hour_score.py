"""Score fixed issuance times, resampling whole people in paired comparisons."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import meal_hour_model as m
    from .meal_sensor_score import dump, rounded
else:
    import meal_hour_model as m
    from meal_sensor_score import dump, rounded

__all__ = ["dump", "report", "reports", "rounded"]


def participant_mean(ids, values):
    a = np.asarray(values)
    if a.shape[0] != len(ids) or not np.isfinite(a).all():
        raise ValueError("Need a finite observation per meal")
    _, ix, n = np.unique(ids, return_inverse=True, return_counts=True)
    y = np.zeros((len(n), *a.shape[1:]))
    np.add.at(y, ix, a)
    return y / n.reshape((len(n),) + (1,) * (a.ndim - 1))


def contrast(a, b, draws):
    delta = a - b
    return {
        "difference": delta.mean(),
        "interval": np.percentile(delta[draws].mean(axis=1), [2.5, 97.5]),
        "improved": int(np.sum(delta < 0)),
        "ties": int(np.sum(delta == 0)),
    }


def measures(ids, truth, centers, radii):
    if not set(m.RULES) <= set(centers) or set(centers) != set(radii):
        raise ValueError("Missing comparator or band")
    rows = {}
    for method, p in centers.items():
        est = np.asarray(p, dtype=float)
        radius = np.asarray(radii[method], dtype=float)
        if est.shape != truth.shape or not np.isfinite(est).all():
            raise ValueError("Incomplete predictions")
        if (
            radius.shape not in ((), truth.shape)
            or not (np.isfinite(radius) & (radius >= 0)).all()
        ):
            raise ValueError("Invalid radius")
        r = np.broadcast_to(radius, truth.shape)
        error = est - truth
        distance = np.abs(error)
        width = 2 * r
        metrics = {
            "mae": distance,
            "bias": error,
            "coverage": distance <= r,
            "width": width,
            "interval_score": width + 20 * np.maximum(0, distance - r),
        }
        rows[method] = {k: participant_mean(ids, v) for k, v in metrics.items()}
    return rows


def compare(left, right, draws):
    return {k: contrast(left[k], right[k], draws) for k in ("mae", "interval_score")}


def report(ids, truth, centers, radii, *, ontime=None):
    people = len(np.unique(ids))
    if people < 5 or np.shape(truth) != (len(ids),) or not np.isfinite(truth).all():
        raise ValueError("Need complete outcomes in at least five people")
    metrics = measures(ids, truth, centers, radii)
    draws = np.random.default_rng(m.SEED).integers(people, size=(10_000, people))
    comparisons = [
        (f"{k}_60", f"{k}_30") for k in ("residual", "signals", "decay", "last")
    ]
    for c in (30, 60):
        comparisons.extend(
            (f"residual_{c}", name)
            for name in ("zero", "body", f"last_{c}", f"signals_{c}", f"decay_{c}")
        )
    if "bath_30" in metrics:
        comparisons.append(("residual_30", "bath_30"))
    stats = {
        "people": people,
        "meals": len(ids),
        "observed": participant_mean(ids, truth).mean(),
        "methods": {k: {s: v.mean() for s, v in y.items()} for k, y in metrics.items()},
        "paired": {
            f"{i}_vs_{j}": compare(metrics[i], metrics[j], draws)
            for i, j in comparisons
        },
    }
    if ontime is not None:
        other = measures(ids, truth, ontime, radii)
        stats["delay_effect"] = {
            k: compare(metrics[k], other[k], draws) for k in metrics
        }
    return stats


def reports(cases, centers, radii, late=None):
    out = {"all": report(cases.ids, cases.truth, centers, radii)}
    mask = cases.available
    if late is not None:

        def subset(source):
            return {k: np.broadcast_to(p, mask.shape)[mask] for k, p in source.items()}

        r = subset(radii)
        same = subset(centers)
        people = cases.ids[mask]
        goal = cases.truth[mask]
        out["matched"] = report(people, goal, same, r)
        out["delayed"] = report(people, goal, late, r, ontime=same)
    return out
