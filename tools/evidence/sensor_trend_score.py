"""Participant-weighted errors, conditional coverage and frozen comparisons."""

from __future__ import annotations

import numpy as np

if __package__:
    from . import sensor_trend_model as m
else:
    import sensor_trend_model as m

SEED = 61107
DRAWS = 10000
COMPARISONS = ("adaptive", "hold", "trend", "previous", "linear", "perturbed")
METRICS = ("mae", "bias", "coverage", "width", "score")
STRATA = ("quiet", "middle", "rapid")


def round_value(v):
    return round(float(v), 8)


def contrast(a, b, draws):
    delta = a - b
    n = len(delta)
    if n < 2 or draws.shape[1] != n:
        raise ValueError("Invalid participant bootstrap")
    tail = np.percentile(delta[draws].mean(1), [2.5, 97.5])
    loo = (delta.sum() - delta) / (n - 1)
    return {
        "delta": round_value(delta.mean()),
        "interval": list(map(round_value, tail)),
        "lower": int((delta < 0).sum()),
        "tied": int((delta == 0).sum()),
        "delete_one": [round_value(loo.min()), round_value(loo.max())],
    }


def selected(ids, mask, minimum):
    _, which, count = np.unique(ids[mask], return_inverse=True, return_counts=True)
    if (count >= minimum).sum() < 5:
        return None
    return np.flatnonzero(mask)[count[which] >= minimum]


def summarize(p, pred, mask, *, minimum=1):
    ix = selected(p.person, mask, minimum)
    if ix is None:
        return None
    who, inverse, count = np.unique(
        p.person[ix], return_inverse=True, return_counts=True
    )

    def average(x):
        return np.bincount(inverse, weights=x) / count

    by_person = {}
    for k in m.METHODS:
        error = pred.center[k][ix] - p.target[ix]
        radius = pred.radius[k][ix]
        absolute = abs(error)
        width = 2 * radius
        by_person[k] = {
            "mae": average(absolute),
            "bias": average(error),
            "coverage": average(absolute <= radius),
            "width": average(width),
            "score": average(width + 20 * np.maximum(0, absolute - radius)),
        }
    summary = {
        k: {v: round_value(y.mean()) for v, y in row.items()}
        for k, row in by_person.items()
    }
    n = len(who)
    draws = np.random.default_rng(SEED).integers(n, size=(DRAWS, n))

    def difference(a, b, x):
        return contrast(by_person[a][x], by_person[b][x], draws)

    return {
        "people": n,
        "targets": len(ix),
        "metrics": summary,
        "point": {k: difference(m.MAIN, k, "mae") for k in COMPARISONS},
        "conditional_minus_fixed": {
            key: difference(m.DYNAMIC, m.MAIN, key)
            for key in ("score", "coverage", "width")
        },
    }


def evaluate(p, v, fit):
    if len(v.now) != len(p.target) or not np.array_equal(v.now, p.past[:, -1]):
        raise ValueError("Forecast inputs do not match labels")
    pred = m.predict(v, fit["models"]).scaled(fit["factor"])

    def groups(diff):
        d = abs(diff)
        masks = (d <= 5, (d > 5) & (d < 15), d >= 15)
        return {
            k: summarize(p, pred, mask, minimum=10)
            for k, mask in zip(STRATA, masks, strict=True)
        }

    return {
        "all": summarize(p, pred, np.ones(len(p.target), dtype=bool)),
        "exact": summarize(p, pred, p.exact),
        "unique": summarize(p, pred, p.unique),
        "early": summarize(p, pred, p.early),
        "recent": groups(v.last),
        "future": groups(p.target - v.now),
    }


def decisions(sites):
    if set(sites) != {"hupa", "stanford"} or any(
        d["all"] is None for d in sites.values()
    ):
        raise ValueError("Need both external evaluations")
    full = [d["all"] for d in sites.values()]
    wins = {
        ref: all(x["point"][ref]["interval"][1] < 0 for x in full)
        for ref in ("adaptive", "hold", "trend")
    }
    return {
        "primary": wins["adaptive"],
        "point": all(wins.values()),
        "comparisons": wins,
        "band": all(
            x["conditional_minus_fixed"]["score"]["interval"][1] < 0
            and x["metrics"][m.DYNAMIC]["coverage"] >= 0.88
            for x in full
        ),
    }
