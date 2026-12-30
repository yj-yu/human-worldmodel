"""Add a single prior-level feature to the frozen one-hour design."""

from __future__ import annotations

import itertools
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_hour_model as m
else:
    import meal_hour_model as m

PLAN = "a16c4b45b0c88d48d7bfa9f3c90aff5acf4dc59c"
SEED = 48105
CLIP = 60
FIXED = 100
FLOOR = 10
NORMAL = 1.349
MIN_BINS = 76
LEARNED = ("matched", "fixed", "history")
RULES = (*LEARNED, "return", "scaled")
ROOT = Path(__file__).resolve().parent
FIT = ROOT / "meal_day_fit.json"
DEV = ROOT / "meal_day_internal.json"
EXT = ROOT / "meal_day_transfer.json"
SPEC = {
    "plan": PLAN,
    "base": m.SPEC,
    "issue": 60,
    "seed": SEED,
    "clip": CLIP,
    "fixed": FIXED,
    "floor": FLOOR,
    "normal": NORMAL,
    "minimum": MIN_BINS,
    "window": [-1440, -15],
    "minutes_per_bin": 15,
}


def history(points):
    """Input is an ordered, deduplicated list of (relative minute, mg/dL)."""
    data = np.asarray(points, dtype=float)
    if data.ndim != 2 or data.shape[1] != 2 or not np.isfinite(data).all():
        raise ValueError("Need finite premeal sensor records")
    t, y = data.T
    if not np.all(np.diff(t) > 0) or np.any(t < -1440) or np.any(t >= 0):
        raise ValueError("Expected ordered readings in the preceding day only")
    edges = np.searchsorted(t, np.arange(-1440, -14, 15), side="left")
    if len(y) - edges[-1] < 2:
        raise ValueError("Need two distinct premeal readings")
    if np.count_nonzero(np.diff(edges)) < MIN_BINS:
        return None
    centers = [np.median(y[i:j]) for i, j in itertools.pairwise(edges) if j > i]
    lo, mid, hi = np.quantile(centers, [0.25, 0.5, 0.75], method="linear")
    return np.array([np.median(y[edges[-1] :]), mid, hi - lo])


def summaries(values):
    a = np.asarray(values, dtype=float)
    if (
        a.ndim != 2
        or a.shape[1] != 3
        or not len(a)
        or not np.isfinite(a).all()
        or (a[:, 2] < 0).any()
    ):
        raise ValueError("Expected baseline, earlier median and IQR")
    return a.T


def spread(values):
    _, _, iqr = summaries(values)
    return np.hypot(FLOOR, iqr / NORMAL)


def inputs(prefix, body, values):
    early, ref, minute = m.inputs(prefix, body)
    start, prior, _ = summaries(values)
    if minute != 60 or len(early) != len(start):
        raise ValueError("Expected one history per one-hour prefix")
    x, a = m.layout(early, ref, 60, "residual")
    design = {"matched": x}
    for k, v in (("fixed", FIXED - start), ("history", prior - start)):
        design[k] = np.column_stack((x, np.clip(v, -CLIP, CLIP) / m.SCALE))
    return design, a, prior - start


def train(prefix, body, values, target, people):
    x, a, _ = inputs(prefix, body, values)
    y = np.asarray(target, dtype=float)
    if y.shape != a.shape:
        raise ValueError("Mismatched targets")
    w = m.weights(people)
    return {k: m.huber(row, (y - a) / m.SCALE, w) for k, row in x.items()}


def predict(weights, prefix, body, values):
    x, a, d = inputs(prefix, body, values)
    out = {"return": d}
    for k, row in x.items():
        w = np.asarray(weights[k], dtype=float)
        if w.shape != (row.shape[1],) or not np.isfinite(w).all():
            raise ValueError("Invalid regression coefficients")
        out[k] = a + m.SCALE * (row @ w)
    out["scaled"] = out["history"].copy()
    return out


def calibrate(points, values, truth, people):
    w = m.weights(people)
    s = spread(values)
    return {
        k: m.quantile(np.abs(points[k] - truth) / (s if k == "scaled" else 1), w)
        for k in RULES
    }


def intervals(radius, values):
    s = spread(values)
    return {k: radius[k] * (s if k == "scaled" else np.ones_like(s)) for k in RULES}
