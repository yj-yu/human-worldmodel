"""Paired participant-level scoring for the premeal context experiment."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import meal_day_model as model
    from . import meal_hour_score as score
else:
    import meal_day_model as model
    import meal_hour_score as score

CONTROLS = ("residual_60", "decay_60", "zero")
METHODS = (*CONTROLS, *model.RULES)


def take(table, mask):
    """Slice per-meal arrays or broadcast a frozen scalar radius."""
    return {k: np.broadcast_to(v, mask.shape)[mask] for k, v in table.items()}


def summarize(ids, goal, points, radii):
    n = len(np.unique(ids))
    if n < 5:
        raise ValueError("Need at least five people to report an analysis")
    values = score.measures(ids, goal, points, radii)
    draws = np.random.default_rng(model.SEED).integers(n, size=(10000, n))
    comparisons = [("history", k) for k in (*CONTROLS, "matched", "fixed", "return")]
    comparisons.append(("scaled", "history"))
    return {
        "meals": len(ids),
        "people": n,
        "observed": score.participant_mean(ids, goal).mean(),
        "methods": {
            k: {name: x.mean() for name, x in values[k].items()} for k in METHODS
        },
        "paired": {
            f"{a}_vs_{b}": score.compare(values[a], values[b], draws)
            for a, b in comparisons
        },
    }


def reports(panel, prior, fresh):
    """All tables align to the same chronological order within a cohort."""
    old, old_r, old_late = prior
    new, new_r, new_late = fresh
    whole = panel.all_meals
    match = panel.matched
    mask = panel.eligible
    base_error = np.abs(whole.truth - old["residual_60"])
    pred = {**take(old, mask), **new}
    radius = {**take(old_r, mask), **new_r}
    result = {
        "flow": panel.flow,
        "before": {
            "meals": len(mask),
            "people": len(np.unique(whole.ids)),
            "residual_60_mae": score.participant_mean(whole.ids, base_error).mean(),
        },
        "all": summarize(match.ids, match.truth, pred, radius),
    }
    avail = match.available
    people = match.ids[avail]
    if len(np.unique(people)) >= 5:
        same = take(pred, avail)
        later = {**take(old_late, mask[whole.available]), **new_late}
        rad = take(radius, avail)
        goal = match.truth[avail]
        result["paired_ontime"] = summarize(people, goal, same, rad)
        result["delayed"] = summarize(people, goal, later, rad)
        a, b = [score.measures(people, goal, p, rad) for p in (later, same)]
        n = len(np.unique(people))
        draws = np.random.default_rng(model.SEED).integers(n, size=(10000, n))
        result["delay_effect"] = {k: score.compare(a[k], b[k], draws) for k in METHODS}
    return result
