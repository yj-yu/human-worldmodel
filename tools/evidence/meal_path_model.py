"""Second-hour sensor forecasts. The prediction API has no outcome argument."""

from __future__ import annotations

from dataclasses import dataclass, replace
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_day_model as day
    from . import meal_hour_model as hour
else:
    import meal_day_model as day
    import meal_hour_model as hour

PLAN = "19a943c85060e614f5d05fa020f858383e6bf533"
ROOT = Path(__file__).resolve().parent
FIT = ROOT / "meal_path_fit.json"
DEV = ROOT / "meal_path_internal.json"
EXT = ROOT / "meal_path_transfer.json"
HORIZONS = (75, 90, 105, 120)
METHODS = ("hold", "body", "decay", "linear", "gru", "sensor")
SEEDS = (911, 912, 913)
SCALE = hour.SCALE
BOOT = 50613
HIDDEN = 8
STEPS = 120
RATE = 0.01
PENALTY = 0.01
FOLDS = 6
SHAPE = np.sqrt((np.array(HORIZONS) - 60) / 60)
SPEC = {
    "plan": PLAN,
    "observations": list(hour.MINUTES),
    "horizons": list(HORIZONS),
    "issue": 60,
    "step": 15,
    "methods": list(METHODS),
    "scale": SCALE,
    "lag": hour.DECAY,
    "clip": day.CLIP,
    "iqr_center": 20,
    "huber": 1,
    "ridge": hour.PENALTY,
    "seeds": list(SEEDS),
    "folds": FOLDS,
    "steps": STEPS,
    "hidden": HIDDEN,
    "lr": RATE,
    "weight_decay": PENALTY,
    "coverage": 0.90,
    "bootstrap_seed": BOOT,
}


@dataclass(frozen=True)
class Prefix:
    # Changes at +15/+30/+60, simulated plan +15..+120, premeal summary.
    changes: np.ndarray
    body: np.ndarray
    context: np.ndarray

    def __post_init__(self):
        start, _, _ = day.summaries(self.context)
        for a, n in ((self.changes, 3), (self.body, 8)):
            if a.shape != (len(start), n) or not np.isfinite(a).all():
                raise ValueError("Incomplete sensor prefix or simulation")

    def take(self, keep):
        return Prefix(self.changes[keep], self.body[keep], self.context[keep])

    def neutral(self):
        x = self.context.astype(float, copy=True)
        x[:, 1:] = [100, 20]
        return replace(self, context=x)


def features(p: Prefix, *, ablate=False):
    """The clock advances at +45 and in the second hour without new CGM."""
    b = np.zeros_like(p.body) if ablate else p.body
    at = [0, 1, 3]
    start, median, iqr = day.summaries(p.context)
    history = np.clip(median - start, -day.CLIP, day.CLIP)
    width = np.minimum(iqr, day.CLIP) - SPEC["iqr_center"]
    e = p.changes - b[:, at]
    anchor = b[:, 4:] + e[:, 2, None] * np.exp((60 - np.asarray(HORIZONS)) / hour.DECAY)
    sequence = np.zeros((*b.shape, 7))
    sequence[:, :, 0] = b / SCALE
    sequence[:, :, 1] = np.diff(b, axis=1, prepend=0) / SCALE
    sequence[:, at, 2] = e / SCALE
    sequence[:, at, 3] = 1
    sequence[:, :, 4] = history[:, None] / SCALE
    sequence[:, :, 5] = width[:, None] / SCALE
    sequence[:, :, 6] = np.arange(1, 9) / 8
    return sequence, anchor


def designs(x):
    common = np.column_stack((np.ones(len(x)), x[:, [0, 1, 3], 2], x[:, 0, 4:6]))
    return [np.column_stack((common, x[:, :j, 0])) for j in range(5, 9)]


def regress(p, truth, ids):
    x, a = features(p)
    if truth.shape != a.shape:
        raise ValueError("Incomplete training labels")
    target = (truth - a) / SCALE
    mass = hour.weights(ids)
    return [hour.huber(row, target[:, i], mass) for i, row in enumerate(designs(x))]


def recurrent(x, model):
    """NumPy reader for a single-layer PyTorch GRU with a scalar head."""
    shapes = {
        "ih": (3 * HIDDEN, 7),
        "hh": (3 * HIDDEN, HIDDEN),
        "bi": (3 * HIDDEN,),
        "bh": (3 * HIDDEN,),
        "w": (HIDDEN,),
        "b": (),
    }
    if set(model) != set(shapes):
        raise ValueError("Unexpected network fields")
    params = {k: np.asarray(v, dtype=float) for k, v in model.items()}
    if any(
        params[k].shape != s or not np.isfinite(params[k]).all()
        for k, s in shapes.items()
    ):
        raise ValueError("Invalid network weights")

    def logistic(v):
        return np.exp(-np.logaddexp(0, -v))

    h = np.zeros((len(x), HIDDEN))
    points = []
    for j in range(8):
        ir, iz, inn = np.split(x[:, j] @ params["ih"].T + params["bi"], 3, axis=1)
        hr, hz, hn = np.split(h @ params["hh"].T + params["bh"], 3, axis=1)
        r = logistic(ir + hr)
        z = logistic(iz + hz)
        new = np.tanh(inn + r * hn)
        h = (1 - z) * new + z * h
        if j >= 4:
            points.append(h @ params["w"] + params["b"])
    return np.column_stack(points)


def predict(prefix, params):
    x, a = features(prefix)
    mat = designs(x)
    if len(params["linear"]) != len(mat):
        raise ValueError("Missing horizon weights")
    correction = np.column_stack(
        [row @ w for row, w in zip(mat, params["linear"], strict=True)]
    )
    out = {
        "hold": np.repeat(prefix.changes[:, 2, None], 4, axis=1),
        "body": prefix.body[:, 4:].copy(),
        "decay": a,
        "linear": a + SCALE * correction,
    }
    for method in ("gru", "sensor"):
        models = params[method]
        if len(models) != len(SEEDS):
            raise ValueError("Wrong ensemble size")
        seq, base = (x, a) if method == "gru" else features(prefix, ablate=True)
        out[method] = base + SCALE * np.mean(
            [recurrent(seq, w) for w in models], axis=0
        )
    if not all(np.isfinite(v).all() for v in out.values()):
        raise ValueError("Nonfinite forecast")
    return out


def radii(ids, predictions, truth):
    """One score per meal. All four errors must fit at the same time."""
    mass = hour.weights(ids)
    if truth.shape != (len(ids), 4) or set(predictions) != set(METHODS):
        raise ValueError("Expected a complete four-point comparison")
    result = {}
    for k, p in predictions.items():
        if p.shape != truth.shape:
            raise ValueError("Misaligned calibration labels")
        result[k] = hour.quantile((np.abs(p - truth) / SHAPE).max(axis=1), mass)
    return result
