"""Cluster-balanced calibration and scoring. No fitting code reads external outcomes."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

import numpy as np

if __package__:
    from . import calibration_data as data
else:
    import calibration_data as data

c = data.c
SENSORS = ("cgm", "pulse")


@dataclass(frozen=True)
class Paths:
    point: np.ndarray
    left: np.ndarray
    right: np.ndarray

    def take(self, mask):
        return Paths(self.point[mask], self.left[mask], self.right[mask])

    def scaled(self, factor):
        return Paths(self.point, self.left * factor, self.right * factor)


def calibrate(people, targets, estimates):
    """Participant-weighted marginal 90th percentile for each horizon and signal.

    For the original GRU pass unit spreads. A calibration person contributes
    the same total mass as any other person with that particular label.
    """
    if not np.isfinite(estimates.point).all() or any(
        not np.all(np.isfinite(a) & (a > 0)) for a in (estimates.left, estimates.right)
    ):
        raise ValueError("Invalid point forecast or interval width")
    gap = targets - estimates.point
    scores = np.where(gap < 0, -gap / estimates.left, gap / estimates.right)
    out = np.empty(scores.shape[1:])
    for j, k in np.ndindex(out.shape):
        x = scores[:, j, k]
        select = np.isfinite(targets[:, j, k])
        w = data.groups(people[select])
        values = x[select]
        order = np.argsort(values, kind="stable")
        loc = np.searchsorted(np.cumsum(w[order]), 0.90 * w.sum())
        out[j, k] = values[order[min(loc, len(values) - 1)]]
    if not np.all(np.isfinite(out) & (out > 0)):
        raise ValueError("Invalid interval scale")
    return out


@lru_cache(maxsize=64)
def draws(n):
    """A paired bootstrap of whole people, holding trained weights fixed."""
    gen = np.random.default_rng(41372)
    return gen.multinomial(n, [1 / n] * n, size=10_000) / n


def paired(delta):
    lo, hi = np.percentile(draws(len(delta)) @ delta, [2.5, 97.5])
    return {
        "delta": delta.mean(),
        "interval": [lo, hi],
        "improved": int((delta < 0).sum()),
    }


def errors(group, target, estimates, signed=False):
    """One contribution per person. Ties and unequal record lengths are retained."""
    weight = np.bincount(group)
    e = estimates - target
    return np.bincount(group, weights=e if signed else np.abs(e)) / weight


def interval(group, observed, center, left, right):
    lo = center - left
    hi = center + right
    miss = np.maximum(np.maximum(lo - observed, observed - hi), 0)
    width = hi - lo
    score = width + 20 * miss
    wis = (0.5 * np.abs(observed - center) + 0.05 * score) / 1.5
    weight = np.bincount(group)

    def avg(array):
        return (np.bincount(group, weights=array) / weight).mean()

    return {
        "coverage": avg(miss == 0),
        "width": avg(width),
        "interval_score": avg(score),
        "wis": avg(wis),
    }


def evaluate(panel, paths, controls, select, lead):
    """Evaluate on the identical target pairs in all arms at one chosen lead."""
    j = lead // c.STEP - 1
    both = np.isfinite(panel.targets[:, j]).all(axis=1)
    ok = select & both
    people, g = np.unique(panel.people[ok], return_inverse=True)
    result = {"issues": int(select.sum()), "pairs": int(ok.sum()), "units": len(people)}
    if not len(people):
        return result
    joint = {}
    for k, key in enumerate(SENSORS):
        y = panel.targets[ok, j, k]
        point = {name: p.point[ok, j, k] for name, p in paths.items()}
        point.update({name: p[ok, j, k] for name, p in controls.items()})
        mae = {name: errors(g, y, pred) for name, pred in point.items()}
        for name, e in mae.items():
            joint[name] = joint.get(name, 0) + e / (2 * c.SCALE[k])
        result[key] = {
            "mae": {name: e.mean() for name, e in mae.items()},
            "bias": {
                name: errors(g, y, pred, signed=True).mean()
                for name, pred in point.items()
            },
            "vs": {
                name: paired(mae["personal"] - mae[name])
                for name in ("gru", "last", "short")
            },
            "ranges": {
                name: interval(g, y, point[name], p.left[ok, j, k], p.right[ok, j, k])
                for name, p in paths.items()
            },
        }
    result["scaled"] = {
        "mae": {name: e.mean() for name, e in joint.items()},
        "vs": {
            name: paired(joint["personal"] - joint[name])
            for name in ("gru", "last", "short")
        },
    }
    return result


def summarize(panel, paths, short, view):
    after_day = panel.elapsed >= c.DAY
    last, day = panel.history[:, -1:], np.nanmean(panel.history, axis=1, keepdims=True)
    controls = {
        "short": short,
        "last": np.broadcast_to(last, short.shape),
        "daily_mean": np.broadcast_to(day, short.shape),
    }
    cuts = {
        "all": np.ones(len(panel), bool),
        "first_day": ~after_day,
        "later": after_day,
    }
    result = {
        key: {str(h): evaluate(panel, paths, controls, cut, h) for h in (30, 60, 120)}
        for key, cut in cuts.items()
    }
    if view != "glucdict":
        recent = panel.logs[:, c.RECENT - 6 : c.RECENT]
        cuts = {
            "recent_meal": np.any(recent[:, :, 2] > 0, axis=1),
            "recent_motion": np.any(recent[:, :, 6:11] > 0, axis=(1, 2)),
            "next_meal": np.any(panel.logs[:, c.RECENT : c.RECENT + 12, 2] > 0, axis=1),
            "next_motion": np.any(
                panel.logs[:, c.RECENT : c.RECENT + 12, 6:11] > 0, axis=(1, 2)
            ),
        }
        result["subgroups60"] = {
            key: evaluate(panel, paths, controls, cut & after_day, 60)
            for key, cut in cuts.items()
            if cut.any()
        }
    return result
