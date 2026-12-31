"""Horizon-specific shrinkage for the passive tilt responses.

Predict each physiological channel. The flow calculation always uses
the two predictions from the same model at the same instant.
"""

from __future__ import annotations

import numpy as np

from .tilt_response_source import CHANNELS, STEPS, UPDATE, Panel, require

ALPHA = 0.1
SEED = 12186516
REPEATS = 10000


def coefficients(x, y):
    """Map all columns of y in physical units, with an intercept."""
    require(
        x.ndim == y.ndim == 2 and len(x) == len(y) and len(x) > 0, "Training matrix"
    )
    require(np.isfinite(x).all() and np.isfinite(y).all(), "Missing training values")
    mu = x.mean(0)
    sd = x.std(0)
    flat = np.ptp(x, axis=0) == 0
    sd[flat] = 1
    z = (x - mu) / sd
    z[:, flat] = 0
    b = (
        np.linalg.solve(
            z.T @ z + len(y) * ALPHA * np.eye(len(mu)), z.T @ (y - y.mean(0))
        )
        / sd[:, None]
    )
    return np.column_stack((y.mean(0) - mu @ b, b.T))


def predictors(j, method):
    # Slots are initial HR, channel initial value, measured HR change,
    # measured change in this channel, each used at most once.
    keys = [0] if j == 0 else [0, 1]
    if method in ("pulse", "joint"):
        keys.append(2)
    if method == "joint" and j > 0:
        keys.append(3)
    return keys


def features(base, observed, j):
    hz = base[:, 0]
    a = base[:, j]
    return np.column_stack((hz, a, observed[:, 0] - hz, observed[:, j] - a))


def fit(d: Panel):
    require(len(d) >= 2, "Need two training people")
    m = d.initial.shape[1]
    y = d.targets[:, :, :m]
    obs = y[:, UPDATE - 1, :]
    result = {"mean": y.mean(0), "delta": (y - d.initial[:, None, :]).mean(0)}
    for method in ("prior", "pulse", "joint"):
        k0 = 0 if method == "prior" else UPDATE
        out = np.zeros((STEPS - k0, m, 5))
        for j in range(m):
            ix = predictors(j, method)
            a = features(d.initial, obs, j)[:, ix]
            b = coefficients(a, y[:, k0:, j])
            out[:, j, 0] = b[:, 0]
            out[:, j, 1:][:, ix] = b[:, 1:]
        result[method] = out
    return result


def flow(x):
    return np.concatenate([x, (x[..., :1] * x[..., 1:2]) / 1000], axis=-1)


def predict(params, base, observation=None, kind="prior"):
    x = np.asarray(base, float)
    require(
        x.ndim == 2 and np.isfinite(x).all() and x.shape[1] == params["mean"].shape[1],
        "Baseline shape",
    )
    n, d = x.shape
    constant = np.broadcast_to(x[:, None, :], (n, STEPS, d))
    if kind == "constant":
        return flow(constant)
    if kind == "mean":
        return flow(np.broadcast_to(params["mean"], (n, STEPS, d)))
    if kind == "anchor":
        return flow(constant + params["delta"])
    require(kind in ("prior", "pulse", "joint", "carry"), "Invalid conditional model")
    p = params["prior"]
    y = (
        p[None, :, :, 0]
        + p[None, :, :, 1] * x[:, None, :1]
        + p[None, :, :, 2] * x[:, None, :]
    )
    if kind == "prior":
        return flow(y)
    width = 1 if kind == "pulse" else d
    obs = np.asarray(observation, float)
    require(
        obs.shape == (n, width) and np.isfinite(obs).all(),
        "Give only the permitted earlier fields",
    )
    if kind == "carry":
        y[:, UPDATE:] = obs[:, None, :]
    else:
        p = params[kind]
        values = (
            p[None, :, :, 0]
            + p[None, :, :, 1] * x[:, None, :1]
            + p[None, :, :, 2] * x[:, None, :]
            + p[None, :, :, 3] * (obs[:, None, :1] - x[:, None, :1])
        )
        if kind == "joint":
            values += p[None, :, :, 4] * (obs[:, None, :] - x[:, None, :])
        y[:, UPDATE:] = values
    return flow(y)


METHODS = ("constant", "mean", "anchor", "prior", "pulse", "joint", "carry")


def heldout(d):
    require(len(d) >= 3, "Training and held-out people required")
    scores = {k: np.empty_like(d.targets) for k in METHODS}
    for i in range(len(d)):
        p = fit(d.subset(np.arange(len(d)) != i))
        x = d.initial[[i]]
        obs = d.targets[[i], UPDATE - 1, :-1]
        for k in METHODS:
            snippet = (
                obs[:, :1] if k == "pulse" else obs if k in ("joint", "carry") else None
            )
            scores[k][i] = predict(p, x, snippet, k)[0]
    return scores


def compare(delta):
    delta = np.asarray(delta)
    require(delta.ndim == 1 and len(delta) > 0, "One value per participant")
    i = np.random.default_rng(SEED).integers(len(delta), size=(REPEATS, len(delta)))
    return {
        "difference": delta.mean(),
        "interval": np.quantile(delta[i].mean(1), [0.025, 0.975]),
        "improved": int(np.sum(delta < 0)),
    }


def evaluate(d, extra=False):
    y = d.targets
    yhat = heldout(d)
    ae = {k: abs(v - y) for k, v in yhat.items()}
    late = {k: v[:, UPDATE:].mean(1) for k, v in ae.items()}
    result = {
        "n": len(d),
        "channels": list(CHANNELS[: d.initial.shape[1]]) + ["CO"],
        "full": {k: ae[k].mean((0, 1)) for k in METHODS[:4]},
        "late": {k: v.mean(0) for k, v in late.items()},
        "pulseVsPrior": [compare(v) for v in (late["pulse"] - late["prior"]).T],
        "jointVsCarry": [compare(v) for v in (late["joint"] - late["carry"]).T],
    }
    if extra:
        sv = result["pulseVsPrior"][1]
        result["criterion"] = bool(
            sv["interval"][1] < 0 and len(d) >= 10 and sv["improved"] * 3 >= 2 * len(d)
        )
        result["timeMAE"] = {k: v.mean(0) for k, v in ae.items()}
        result["bias"] = {
            k: (v[:, UPDATE:] - y[:, UPDATE:]).mean((0, 1)) for k, v in yhat.items()
        }
        small = []
        for i in range(len(d)):
            sub = d.subset(np.arange(len(d)) != i)
            results = heldout(sub)
            changes = [
                np.mean(abs(results[k][:, UPDATE:, 1] - sub.targets[:, UPDATE:, 1]))
                for k in ("pulse", "prior")
            ]
            small.append(changes[0] - changes[1])
        result["refit"] = [min(small), max(small)]
        overall = np.concatenate([flow(d.initial)[:, None, :], y], axis=1)
        result["observed"] = {
            "average": overall.mean(0),
            "quarter": np.quantile(overall, [0.25, 0.5, 0.75], axis=0),
        }
        result["safe"] = (
            {
                k: {
                    "nonpositive": int(np.sum(v <= 0)),
                    "cycle": int(np.sum(v[:, :, 2] * v[:, :, 0] >= 60000)),
                    "pressureOrder": int(
                        np.sum((v[:, :, 3] < v[:, :, 4]) | (v[:, :, 4] < v[:, :, 5]))
                    ),
                }
                for k, v in yhat.items()
            }
            if d.initial.shape[1] == 6
            else {}
        )
    return result


def local_updates(d):
    """Post hoc replay choices. They are not part of the primary tests."""
    y = d.targets[:, UPDATE:]
    held = heldout(d)
    z = held["prior"][:, UPDATE:, :-1].copy()
    z[:, :, 0] = held["pulse"][:, UPDATE:, 0]
    output = {"heartOnly": flow(z)}
    z[:, :, 1] = d.targets[:, UPDATE - 1 : UPDATE, 1]
    output["heartAndStroke"] = flow(z)
    if z.shape[-1] > 2:
        z[:, :, 1:] = d.targets[:, UPDATE - 1 : UPDATE, 1:-1]
        output["holdOther"] = flow(z)
    start = d.targets[:, UPDATE - 1 : UPDATE, :-1]
    delta = y[:, :, :-1] - start
    output["drift"] = flow(start + (delta.sum(0) - delta) / (len(d) - 1))
    # Replay where only an earlier stroke volume is provided.
    z = held["prior"][:, UPDATE:, :-1].copy()
    z[:, :, 1] = start[:, :, 1]
    output["strokeOnly"] = flow(z)
    return {k: abs(v - y).mean((0, 1)) for k, v in output.items()}
