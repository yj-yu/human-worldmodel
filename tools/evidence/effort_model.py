"""Five simultaneous responses to a specified activity. See EFFORT_PLAN.md."""

from __future__ import annotations

import json

import numpy as np

if __package__:
    from . import effort_data as d
else:
    import effort_data as d

CENTER = np.array([1000, 900, 30, 20, 110], float)
SCALE = np.array([500, 500, 15, 6, 20], float)
GAIN = 1 - 1.5 * (np.exp(-np.arange(4) * 30 / 45) - np.exp(-np.arange(1, 5) * 30 / 45))
SEEDS = (6401, 6402, 6403)
HERE = d.HERE
DEPLOY = HERE / "effort_fit.json"
RESULT = HERE / "effort_results.json"
INITIAL = (
    "mean",
    "last",
    "target",
    "instant",
    "lag",
    "scalar",
    "ridge",
    "masked",
    "network",
)
UPDATE = ("keep", "repeat", "shift", "pulse", "joint")


def response(x, old, new):
    if (
        x.ndim != 3
        or x.shape[1:] != (4, 5)
        or old.shape != (len(x), 5)
        or old.shape != new.shape
        or not all(d.positive(v) for v in (x, old, new))
    ):
        raise ValueError("Invalid history or action averages")
    level = x.mean(axis=1)
    trend = x[:, 2:].mean(axis=1) - x[:, :2].mean(axis=1)
    delta = new - old
    z = np.stack([level - CENTER, level - old, x[:, -1] - level, trend, delta], axis=1)
    prior = level[:, None] + delta[:, None] * GAIN[:, None]
    return prior, np.clip(z / SCALE, -4, 4).reshape(len(x), 25)


def augment(z, prior, observed, pulse):
    if observed.shape != (len(z), 2, 5) or not d.positive(observed):
        raise ValueError("Use the first minute only")
    residuals = (observed - prior[:, :2]) / SCALE
    add = residuals[:, :, -1] if pulse else residuals.reshape(len(z), 10)
    return np.concatenate([z, np.clip(add, -4, 4)], axis=1)


def ridge(z, y, weight):
    x = np.column_stack([np.ones(len(z)), z])
    n = x.shape[1]
    matrix = (x.T * weight) @ x + np.diag([0] + [8] * (n - 1))
    rhs = (x.T * weight) @ y.reshape(len(z), -1)
    return np.linalg.solve(matrix, rhs).tolist()


def neural(z, y, weight, seed, *, hidden=12):
    import torch
    from torch import nn

    torch.set_num_threads(1)
    torch.manual_seed(seed)
    linear = {"device": "cpu", "dtype": torch.float64}
    if z.ndim != 2 or y.shape not in ((len(z), 2, 5), (len(z), 4, 5)):
        raise ValueError("Unexpected history or forecast size")
    width = y.shape[1] * 5
    net = nn.Sequential(
        nn.Linear(z.shape[1], hidden, **linear),
        nn.Tanh(),
        nn.Linear(hidden, width, **linear),
    )
    train = torch.from_numpy(z)
    label = torch.from_numpy(y.reshape(len(z), width))
    importance = torch.from_numpy(weight)
    opt = torch.optim.Adam(net.parameters(), lr=0.01)
    for _ in range(200):
        opt.zero_grad(set_to_none=True)
        residual = net(train) - label
        penalty = net[0].weight.square().sum() + net[2].weight.square().sum()
        loss = (residual.square().mean(1) * importance).mean() + 0.002 * penalty
        loss.backward()
        opt.step()
    return [
        {"w": layer.weight.detach().T.tolist(), "b": layer.bias.detach().tolist()}
        for layer in (net[0], net[2])
    ]


def fit(cases, anchors, with_net=True):
    a, b = anchors
    prior, z = response(cases.x, a, b)
    w = d.weights(cases.who)
    err = (cases.y - prior) / SCALE
    delta = (b - a) / SCALE
    label = (cases.y - cases.x.mean(axis=1)[:, None]) / SCALE
    gains = (
        ((w[:, None] * delta)[:, None] * label).sum(axis=0) + 4 * GAIN[:, None]
    ) / ((w[:, None] * delta**2).sum(axis=0) + 4)
    params = {
        "gain": gains.tolist(),
        "ridge": ridge(z, err, w),
        "net": [neural(z, err, w, s) for s in SEEDS] if with_net else [],
    }
    for key in ("pulse", "joint"):
        full = augment(z, prior, cases.y[:, :2], key == "pulse")
        params[key] = ridge(full, err[:, 2:], w)
    return params


def model(table, params):
    return {
        "format": "hwm.effort.v1",
        "source": d.raw.DOI,
        "plan": d.PLAN,
        "channels": list(d.CHANNELS),
        "center": CENTER.tolist(),
        "scale": SCALE.tolist(),
        "lag": GAIN.tolist(),
        "stepSeconds": 30,
        "actions": {str(k): table[k].tolist() for k in d.CODES},
        "matrix": params,
    }


def adjust(z, weights):
    u = np.array(weights)
    if len(z.shape) != 2 or z.shape[1] + 1 != u.shape[0]:
        raise ValueError("Unexpected input dimension")
    return (z @ u[1:] + u[0]).reshape(len(z), -1, 5) * SCALE


def network(z, params):
    if len(params) != 3:
        raise ValueError("Expected three networks")
    result = []
    for hidden, out in params:
        v = np.tanh(z @ hidden["w"] + hidden["b"])
        result.append(v @ out["w"] + out["b"])
    return np.mean(result, axis=0).reshape(len(z), -1, 5) * SCALE


def issue(params, x, old, new):
    """Issue raw point forecasts. No observed outcomes are accepted."""
    prior, z = response(x, old, new)
    masked, w = response(x, old, old)
    level = x.mean(axis=1, keepdims=True)
    delta = (new - old)[:, None]

    def const(v):
        return np.broadcast_to(v, prior.shape)

    out = {
        "mean": const(level),
        "last": const(x[:, -1:]),
        "target": const(new[:, None]),
        "instant": const(level + delta),
        "lag": prior,
        "scalar": level + params["gain"] * delta,
        "ridge": prior + adjust(z, params["ridge"]),
        "masked": masked + adjust(w, params["ridge"]),
    }
    if params["net"]:
        out["network"] = prior + network(z, params["net"])
    return out


def revise(params, x, old, new, observed):
    """Use precisely two finished bins to revise the two remaining bins."""
    prior, z = response(x, old, new)
    pulse = augment(z, prior, observed, True)
    joint = augment(z, prior, observed, False)
    base = prior[:, 2:]
    return {
        "keep": base + adjust(z, params["ridge"])[:, 2:],
        "repeat": np.broadcast_to(observed.mean(axis=1, keepdims=True), base.shape),
        "shift": base + (observed - prior[:, :2]).mean(axis=1, keepdims=True),
        "pulse": base + adjust(pulse, params["pulse"]),
        "joint": base + adjust(joint, params["joint"]),
    }


def bound(raw):
    if not np.isfinite(raw).all():
        raise ValueError("Non-finite response")
    return np.maximum(1, raw)


def train(batches, held=None, omit=None, with_net=True):
    owners = np.arange(len(batches.references))
    if held is not None:
        if held not in owners:
            raise ValueError("Unknown participant")
        owners = owners[owners != held]
    cases = batches.switches
    use = np.isin(cases.who, owners)
    if omit is not None:
        use &= cases.task != omit
    training = cases.select(use)
    anchors = d.anchored(batches.references, training, owners)
    params = fit(training, anchors, with_net)
    return d.means(batches.references, owners), params


def encode(data):
    return json.dumps(data, sort_keys=True, allow_nan=False, indent=2) + "\n"
