"""Probability of a video-coded activity transition in a 15-second window.

Only five-second sensor measurements are available to issue(). No activity
history or timestamps. The earlier exercise parameters are checked by digest.
"""

from __future__ import annotations

import json
from hashlib import sha256

import numpy as np

if __package__:
    from . import effort_onset_model as ex
    from . import everyday_data as d
    from .effort_data import weights
else:
    import effort_onset_model as ex
    import everyday_data as d
    from effort_data import weights

data = d.data
SEEDS = (6801, 6802, 6803)
MODES = ex.d.STEPS
FROZEN = "6bd54b061b5ce3b6ea9898fc90abdb856a3da38c311108b79a6ff6c2f19cad28"
PATH = data.HERE / "everyday_fit.json"
RESULT = data.HERE / "everyday_results.json"
METHODS = ("frozen", "offset", "back", "pair", "network")
KEYS = ("constant", *(mode + "_" + name for mode in MODES for name in METHODS))
sigmoid = ex.old.sigmoid


def frozen():
    raw = ex.PATH.read_bytes()
    if sha256(raw).hexdigest() != FROZEN:
        raise ValueError("Check the exercise comparator")
    fit = json.loads(raw)
    return {mode: fit[mode]["waist"] for mode in MODES}


def orientation(x):
    """Euclidean length of the change in the local gravity proxy, in g."""
    tracks = []
    for k in range(3, x.shape[1]):
        slow = x[:, k : k + 3].mean(axis=1) - x[:, k - 3 : k].mean(axis=1)
        fast = x[:, k] - x[:, k - 1]
        tracks.append(
            np.log1p(
                10
                * np.stack(
                    (np.linalg.norm(slow, axis=1), np.linalg.norm(fast, axis=1)), axis=1
                )
            )
        )
    q = np.stack(tracks, axis=1)
    peak = q[:, 3:6].max(axis=1)
    result = [q.reshape(len(q), -1), peak, peak - q[:, :3].max(axis=1)]
    if x.shape[1] == MODES["later"]:
        result.append(peak - q[:, 6:].max(axis=1))
    return np.column_stack(result)


def inputs(bins, mode):
    if (
        mode not in MODES
        or bins.ndim != 4
        or not len(bins)
        or bins.shape[1:] != (MODES[mode], 2, 4)
    ):
        raise ValueError("Wrong sensor history for decision time")
    if not np.isfinite(bins).all() or np.any(bins[..., 0] < 0):
        raise ValueError("Invalid RMS or acceleration")
    z = np.log2(np.maximum(1e-6, bins[..., 0]))
    r = np.clip(z - z[:, :6].mean(axis=1, keepdims=True), -3, 3)
    back = ex.contrasts(r[:, :, :1])
    thigh = ex.contrasts(r[:, :, 1:])
    pair = np.column_stack(
        (back, thigh, orientation(bins[:, :, 0, 1:]), orientation(bins[:, :, 1, 1:]))
    )
    return back, pair


def intercept(u, y, w, penalty=0.0):
    """Solve the monotone first-order condition for an offset only."""
    if (
        not len(u)
        or y.shape != u.shape
        or w.shape != u.shape
        or (w <= 0).any()
        or penalty < 0
    ):
        raise ValueError("Invalid calibration data")
    if not np.isfinite([u, y, w]).all() or not np.isin(y, (0, 1)).all():
        raise ValueError("Invalid calibration target")
    if not penalty and np.all(y == y[0]):
        raise ValueError("Missing class")
    limit = max(50.0, 50 + float(abs(u).max()))
    lo, hi = -limit, limit
    for _ in range(80):
        mid = (lo + hi) / 2
        if w @ (sigmoid(u + mid) - y) + 2 * penalty * mid > 0:
            hi = mid
        else:
            lo = mid
    return (hi + lo) / 2


def linear(values, params):
    x = ex.standardize(values, params)
    b = params["beta"]
    return b[0] + x @ b[1:]


def learn(values, y, w, network=False):
    center = np.average(values, axis=0, weights=w)
    sd = np.sqrt(np.average((values - center) ** 2, axis=0, weights=w))
    params = {"center": center.tolist(), "scale": np.maximum(sd, 0.1).tolist()}
    x = ex.standardize(values, params)
    params["beta"] = ex.logistic(x, y, w)
    if network:
        params["net"] = [ex.train_network(x, y, w, seed) for seed in SEEDS]
    return params


def train(rows, held=None):
    if not np.array_equal(np.unique(rows.person), np.arange(data.PEOPLE[data.TRAIN])):
        raise ValueError("Require the full development cohort")
    if held is not None:
        if held not in rows.person:
            raise ValueError("Unknown development participant")
        rows = rows.select(rows.person != held)
    old = frozen()
    w = weights(rows.person)
    y = rows.event.astype(float)
    model = {
        "format": "hwm.everyday.v1",
        "plan": data.PLAN,
        "exercise": FROZEN,
        "development": data.SHA[data.TRAIN],
        "constant": float(ex.logit(y, w)),
    }
    for mode, n in MODES.items():
        back, pair = inputs(rows.bins[:, :n], mode)
        ref = linear(back, old[mode])
        model[mode] = {
            "offset": intercept(ref, y, w),
            "back": learn(back, y, w),
            "pair": learn(pair, y, w, True),
        }
        if mode == "now" and held is None:
            take = rows.hz == 50
            model["only50"] = learn(back[take], y[take], weights(rows.person[take]))
    return model


def issue(model, bins, mode, old):
    back, pair = inputs(bins, mode)
    params = model[mode]
    fixed = linear(back, old[mode])
    net = params["pair"]
    x = ex.standardize(pair, net)
    scores = np.stack([ex.hidden(x, a)[1] for a in net["net"]])
    pos = np.logaddexp.reduce(-np.logaddexp(0, -scores), axis=0)
    neg = np.logaddexp.reduce(-np.logaddexp(0, scores), axis=0)
    return {
        "frozen": fixed,
        "offset": fixed + params["offset"],
        "back": linear(back, params["back"]),
        "pair": linear(pair, params["pair"]),
        "network": pos - neg,
    }


def predict(model, bins):
    old = frozen()
    out = {"constant": np.full(len(bins), model["constant"])}
    for mode, n in MODES.items():
        for method, z in issue(model, bins[:, :n], mode, old).items():
            out[mode + "_" + method] = z
    if "only50" in model:
        back, _ = inputs(bins[:, : MODES["now"]], "now")
        out["only50"] = linear(back, model["only50"])
    return out


def encode(obj):
    return json.dumps(obj, sort_keys=True, indent=2, allow_nan=False) + "\n"
