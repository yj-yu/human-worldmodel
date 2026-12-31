"""Participant-disjoint neural posture recognition and forecasting.

The temperature fit uses only predictions made out of fold in HARTH.
HAR70+ never enters estimate(), calibrate() or fit().
"""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import daily_posture_data as d
    from .effort_data import weights
else:
    import daily_posture_data as d
    from effort_data import weights

data = d.data
SEEDS = (6901, 6902, 6903)
NAMES = ("back", "pair", "future")
WIDTHS = {"back": d.WIDTH, "pair": 2 * d.WIDTH, "future": 2 * d.WIDTH}
STEPS = 160
FOLDS = 5
PATH = data.HERE / "daily_posture_fit.json"
RESULT = data.HERE / "daily_posture_results.json"


def softmax(z):
    p = np.exp(z - z.max(axis=1, keepdims=True))
    return p / p.sum(axis=1, keepdims=True)


def initial(width, y, w, seed):
    rng = np.random.Generator(np.random.PCG64(seed))
    counts = np.bincount(y, weights=w, minlength=d.N) + 1.0
    return [
        rng.normal(0, 1 / np.sqrt(width), size=(width, 32)),
        np.zeros(32),
        rng.normal(0, 1 / np.sqrt(32), size=(32, d.N)),
        np.log(counts / counts.sum()),
    ]


def forward(x, net):
    a, b, v, c = net
    h = np.tanh(x @ a + b)
    return h, softmax(h @ v + c)


def gradient(x, y, share, net):
    h, e = forward(x, net)
    e[np.arange(len(y)), y] -= 1
    e *= share[:, None]
    a, _, v, _ = net
    dh = (e @ v.T) * (1 - h * h)
    return [x.T @ dh + 0.001 * a, dh.sum(axis=0), h.T @ e + 0.001 * v, e.sum(axis=0)]


def train(x, y, w, seed):
    net = initial(x.shape[1], y, w, seed)
    first = [np.zeros_like(a) for a in net]
    second = [np.zeros_like(a) for a in net]
    share = w / w.sum()
    for step in range(1, STEPS + 1):
        grads = gradient(x, y, share, net)
        for j, g in enumerate(grads):
            first[j] = 0.9 * first[j] + 0.1 * g
            second[j] = 0.999 * second[j] + 0.001 * g * g
            direction = first[j] / (1 - 0.9**step)
            net[j] -= 0.01 * direction / (np.sqrt(second[j] / (1 - 0.999**step)) + 1e-8)
    return [v.tolist() for v in net]


def standardize(x, params):
    if x.ndim != 2 or x.shape[1] != len(params["center"]) or not np.isfinite(x).all():
        raise ValueError("Wrong sensor features")
    return np.clip((x - params["center"]) / params["scale"], -6, 6)


def estimate(x, y, people):
    w = weights(people)
    center = np.average(x, axis=0, weights=w)
    sd = np.sqrt(np.average((x - center) ** 2, axis=0, weights=w))
    params = {"center": center.tolist(), "scale": np.maximum(0.001, sd).tolist()}
    z = standardize(x, params)
    params["nets"] = [train(z, y, w, seed) for seed in SEEDS]
    return params


def ensemble(x, params):
    z = standardize(x, params)
    return np.mean([forward(z, net)[1] for net in params["nets"]], axis=0)


def rescale(raw, inverse):
    return softmax(np.log(np.maximum(raw, 1e-15)) * inverse)


def calibrate(p, y, people):
    """Fit inverse temperature by convex one-dimensional minimization."""
    if (
        p.shape != (len(y), d.N)
        or not np.isfinite(p).all()
        or (p < 0).any()
        or not np.allclose(p.sum(axis=1), 1)
    ):
        raise ValueError("Incomplete development forecasts")
    z = np.log(np.maximum(p, 1e-15))
    w = weights(people)
    target = w @ z[np.arange(len(y)), y]
    lo, hi = 0.25, 4.0
    for _ in range(60):
        b = (lo + hi) / 2
        if w @ (softmax(z * b) * z).sum(axis=1) > target:
            hi = b
        else:
            lo = b
    return (lo + hi) / 2


def training_rows(rows, key):
    eligible = rows.future >= 0 if key == "future" else np.ones(len(rows), bool)
    x = rows.features[eligible, : WIDTHS[key]]
    y = (rows.future if key == "future" else rows.current)[eligible]
    who = rows.person[eligible]
    if not np.array_equal(np.unique(who), np.arange(data.PEOPLE[data.TRAIN])):
        raise ValueError("Training requires all 22 HARTH participants")
    return x, y, who


def fit(rows, key, progress=None):
    x, y, people = training_rows(rows, key)
    oof = np.full((len(y), d.N), np.nan)
    for k in range(FOLDS):
        hold = people % FOLDS == k
        model = estimate(x[~hold], y[~hold], people[~hold])
        oof[hold] = ensemble(x[hold], model)
        if progress is not None:
            progress(key, k, model)
    b = calibrate(oof, y, people)
    params = estimate(x, y, people)
    params["inverse"] = b
    return params


def transition(rows):
    keep = rows.future >= 0
    counts = np.ones((d.N, d.N))
    np.add.at(
        counts, (rows.current[keep], rows.future[keep]), weights(rows.person[keep])
    )
    return counts / counts.sum(axis=1, keepdims=True)


def population(rows, models):
    training_rows(rows, "future")
    return {
        "format": "hwm.daily-posture.v1",
        "plan": data.PLAN,
        "development": data.SHA[data.TRAIN],
        "activity": list(d.ACTIVITY),
        "transition": transition(rows).tolist(),
        **{k: models[k] for k in NAMES},
    }


def predict(model, features):
    """No target, time, identity or subsequent observation required."""
    if features.ndim != 2 or features.shape[1] != 2 * d.WIDTH:
        raise ValueError("Two complete sensors required")
    out = {}
    for key, width in WIDTHS.items():
        params = model[key]
        raw = ensemble(features[:, :width], params)
        out[key + "_raw"] = raw
        out[key] = rescale(raw, params["inverse"])
    out["carry"] = out["pair"].copy()
    out["transition"] = out["pair"] @ model["transition"]
    return out


def encode(obj):
    return json.dumps(obj, sort_keys=True, indent=2, allow_nan=False) + "\n"
