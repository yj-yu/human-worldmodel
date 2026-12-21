"""Matched errors and marginal interval diagnostics, averaged within person first."""

from __future__ import annotations

import numpy as np

if __package__:
    from .condition_fit import dose, m
else:
    from condition_fit import dose, m


REFERENCES = ("rerun", "prior", "hold", "shift", "last", "same_sensor")
INTERVALS = ("prior", "last", "both")


def strata(index, site):
    preset = dose.groups(index)
    keep = {
        k: preset[k]
        for k in ("all", "without_later_meals", "below_50", "50_to_100", "100_or_more")
    }
    if site == "brno":
        activity = index.windows.logs[:, 24:36, 6:11].astype(bool).any((1, 2))
        keep.update(activity=activity, no_activity=~activity)
    return keep


def interval(y, mu, sd):
    half = m.Z * sd
    error = np.abs(y - mu)
    return error <= half, 2 * half, 2 * half + 20 * np.maximum(0, error - half)


def contrast(difference, draws):
    block = dose.delta(difference, draws)
    return {
        **block,
        "ties": len(difference) - block["lower_count"] - block["higher_count"],
    }


def group(index, output, use):
    ids = index.windows.people[use]
    count = len(np.unique(ids))
    out = {"bins": len(ids), "people": count}
    if count < 10:
        return out
    draws = dose.boot(count)
    y = index.targets[use].astype(float)

    def avg(a):
        return dose.by_person(ids, a)

    paths = {k: r[use] for k, r in output.paths.items()}
    paths["same_sensor"] = np.stack(
        [paths["glucose"][:, :, 0], paths["pulse"][:, :, 1]], axis=-1
    )
    delta = {k: p - y for k, p in paths.items()}
    mae = {k: avg(np.abs(e)) for k, e in delta.items()}
    out["mae"] = {k: err.mean(0) for k, err in mae.items()}
    out["bias"] = {k: avg(e).mean(0) for k, e in delta.items()}
    out["conditioned_minus"] = {}
    for ref in REFERENCES:
        change = paths["both"] - paths[ref]
        out["conditioned_minus"][ref] = {
            **contrast(mae["both"] - mae[ref], draws),
            "shift": avg(change).mean(0),
            "absolute_shift": avg(np.abs(change)).mean(0),
        }
    out["intervals"] = {}
    scores = {}
    for k in INTERVALS:
        hit, width, score = interval(y, paths[k], output.spreads[k][use])
        scores[k] = avg(score)
        out["intervals"][k] = {
            "coverage": avg(hit).mean(0),
            "width": avg(width).mean(0),
            "score": scores[k].mean(0),
            "all_four": avg(hit.all((1, 2))).mean(),
        }
    out["interval_score_change"] = contrast(scores["both"] - scores["prior"], draws)
    return out


def summarize(index, output, site):
    return {
        name: group(index, output, keep) for name, keep in strata(index, site).items()
    }
