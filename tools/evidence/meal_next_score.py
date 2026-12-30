"""Participant-level error and uncertainty for forecasts with the same clock."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

if __package__:
    from . import meal_hour_score as common
    from . import meal_next_model as m
else:
    import meal_hour_score as common
    import meal_next_model as m

PAIRS = (
    ("local", "hold"),
    ("local", "pooled"),
    ("local", "trend"),
    ("pooled", "hold"),
    ("trend", "hold"),
)


def sample(n):
    return np.random.default_rng(m.BOOT).integers(n, size=(10000, n))


def directions(change):
    return np.sign(change) * (abs(change) > m.SPEC["flat"])


def values(ids, truth, now, center, half):
    if (
        truth.ndim != 2
        or len(truth) != len(ids)
        or truth.shape != now.shape
        or center.shape != truth.shape
    ):
        raise ValueError("One aligned observation per prediction")

    def avg(arr):
        return common.participant_mean(ids, arr)

    error = center - truth
    absolute = abs(error)
    result = {
        "mae": avg(absolute.mean(axis=1)),
        "bias": avg(error.mean(axis=1)),
        "point_mae": avg(absolute),
        "direction_error": avg(
            (directions(center - now) != directions(truth - now)).mean(axis=1)
        ),
    }
    if half is not None:
        if half.shape != (len(ids),) or np.any(half < 0):
            raise ValueError("Expected a radius per series")
        miss = absolute - half[:, None]
        result.update(
            width=avg(2 * half),
            coverage=avg((miss <= 0).mean(axis=1)),
            interval_score=avg(2 * half + 20 * np.maximum(miss, 0).mean(axis=1)),
        )
    return result


def scores(ids, truth, now, predictions, bands):
    if not set(m.METHODS) <= set(predictions) or set(bands) != set(m.METHODS):
        raise ValueError("Missing one-step model")
    return {k: values(ids, truth, now, v, bands.get(k)) for k, v in predictions.items()}


def report(ids, truth, now, predictions, bands):
    n = len(np.unique(ids))
    draws = sample(n)
    grouped = scores(ids, truth, now, predictions, bands)
    comparisons = list(PAIRS)
    if "recursive" in predictions:
        comparisons.append(("local", "recursive"))
    if "others" in predictions:
        comparisons.append(("local", "others"))

    def compare(a, b):
        names = ["mae"]
        if a in bands and b in bands:
            names += ["direction_error", "interval_score"]
        return {
            name: common.contrast(grouped[a][name], grouped[b][name], draws)
            for name in names
        }

    return {
        "people": n,
        "series": len(ids),
        "forecasts": int(truth.size),
        "methods": {
            k: {name: v.mean(axis=0) for name, v in metrics.items()}
            for k, metrics in grouped.items()
        },
        "paired": {f"{a}_vs_{b}": compare(a, b) for a, b in comparisons},
    }


@dataclass
class Outputs:
    center: dict
    half: dict
    delayed: dict
    recursive: np.ndarray

    @classmethod
    def empty(cls, n):
        def block():
            return {k: np.full((n, 4), np.nan) for k in m.METHODS}

        return cls(
            block(),
            {k: np.full(n, np.nan) for k in m.METHODS},
            block(),
            np.full((n, 4), np.nan),
        )

    def assign(self, index, panel, coef, mult):
        if not np.isnan(self.recursive[index]).all():
            raise ValueError("Repeated forecast")
        self.recursive[index] = m.recursive(panel.past, panel.previous[:, 0], coef)
        predictions = m.predict(panel.past, panel.previous, coef)
        ok = panel.matched
        late = m.predict(panel.past.take(ok), panel.delayed, coef)
        for k in m.METHODS:
            self.center[k][index] = predictions[k]
            self.half[k][index] = mult[k] * panel.past.spread
            self.delayed[k][index[ok]] = late[k]


def others(panel, coef):
    """Diagnostic only. Other people's days, with each donor weighted equally."""
    _, index = np.unique(panel.ids, return_inverse=True)
    own = panel.past.adapt(coef)
    means = common.participant_mean(panel.ids, own)
    pooled = (means.sum(axis=0) - means[index]) / (len(means) - 1)
    return m.apply(
        panel.previous, m.features(panel.previous, panel.past.median), pooled
    )


def summarize(panel, out, *, external=None):
    predictions = {**out.center, "recursive": out.recursive}
    if external is not None:
        predictions["others"] = others(panel, external)
    result = report(
        panel.ids, panel.truth, panel.previous[:, :, 2], predictions, out.half
    )
    ok = panel.matched
    ids, truth = panel.ids[ok], panel.truth[ok]

    def select(mapping):
        return {k: v[ok] for k, v in mapping.items()}

    bands = select(out.half)
    regular = select(out.center)
    delayed = select(out.delayed)
    early = report(ids, truth, panel.delayed[:, :, 2], delayed, bands)
    matched = report(ids, truth, panel.previous[ok, :, 2], regular, bands)
    draws = sample(early["people"])

    def loss(a):
        return common.participant_mean(ids, abs(a - truth).mean(axis=1))

    effect = {
        k: common.contrast(loss(delayed[k]), loss(regular[k]), draws) for k in m.METHODS
    }
    return {"all": result, "matched": matched, "earlier": early, "shift": effect}
