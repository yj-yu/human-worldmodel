"""Person-weighted cross-scores. Resample the same people for both targets."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import meal_hour_score as common
    from . import meal_pair_model as m
else:
    import meal_hour_score as common
    import meal_pair_model as m


def paired(a, b, draws):
    delta = a - b
    deleted = (delta.sum() - delta) / (len(delta) - 1)
    return {
        **common.contrast(a, b, draws),
        "delete_one": [deleted.min(), deleted.max()],
    }


def compare(ids, truth, alternatives):
    """Two competing predictions, each scored against the same two outcomes."""
    if (
        len(np.unique(ids)) < 2
        or truth.shape != (len(ids), 2)
        or alternatives.shape != truth.shape
    ):
        raise ValueError("Need pairs from multiple people")
    errors = alternatives[:, :, None] - truth[:, None, :]
    losses = common.participant_mean(ids, abs(errors))
    n = len(losses)
    draws = np.random.default_rng(m.SEED).integers(n, size=(10000, n))
    difference = losses[:, 0] - losses[:, 1]
    return {
        "people": n,
        "checks": len(ids),
        "mae": losses.mean(axis=0),
        "bias": common.participant_mean(ids, errors).mean(axis=0),
        "blood": paired(losses[:, 0, 0], losses[:, 1, 0], draws),
        "sensor": paired(losses[:, 0, 1], losses[:, 1, 1], draws),
        "interaction": paired(difference[:, 0], difference[:, 1], draws),
    }


def report(who, slot, observed, predictions, width):
    """Accept records at eligible times only, with no interpolation or padding."""
    if (
        set(predictions) != set(m.METHODS)
        or observed.shape != (len(who), 2)
        or any(np.shape(v) != observed.shape for v in predictions.values())
        or slot.shape != (len(who),)
        or not np.isin(slot, np.arange(len(m.TARGETS))).all()
    ):
        raise ValueError("Expected matched outcomes and predictions")
    widths = np.asarray(width)
    if widths.shape != (5,) or not (np.isfinite(widths) & (widths >= 0)).all():
        raise ValueError("Invalid paired half-widths")
    primary = compare(who, observed, predictions["paired"])
    n = primary["people"]
    draws = np.random.default_rng(m.SEED).integers(n, size=(10000, n))

    def mean(v):
        return common.participant_mean(who, v).mean(axis=0)

    def point(v):
        result = []
        for i in range(5):
            take = slot == i
            if not take.any():
                result.append(None)
            else:
                result.append(common.participant_mean(who[take], v[take]).mean(axis=0))
        return result

    errors = {k: x - observed for k, x in predictions.items()}
    losses = {k: common.participant_mean(who, abs(v)) for k, v in errors.items()}
    coverage = (abs(errors["paired"]) <= widths[slot, None]).all(axis=1).astype(float)
    methods = {}
    contrasts = {}
    for k, v in errors.items():
        methods[k] = {
            "mae": losses[k].mean(axis=0),
            "point_mae": point(abs(v)),
            "point_mean": point(predictions[k]),
            "bias": mean(v),
        }
        if k != "paired":
            contrasts[k] = {
                name: paired(losses["paired"][:, i], losses[k][:, i], draws)
                for i, name in enumerate(m.CHANNELS)
            }
    return {
        "cross": primary,
        "people_at": [len(np.unique(who[slot == i])) for i in range(5)],
        "observed": point(observed),
        "methods": methods,
        "matched_minus": contrasts,
        "both_covered": mean(coverage),
        "point_coverage": point(coverage),
        "mean_width": mean(2 * widths[slot]),
    }
