"""Cross a whole-person holdout with one or two unseen food conditions."""

from __future__ import annotations

import json
import subprocess
from hashlib import sha256

import numpy as np

if __package__:
    from . import fruit_source as source
else:
    import fruit_source as source

FILES = {
    "dynamics": "aa1cf8c54933d701697f17ddf79da68bec59170a729b5070ba594ff10ebcec05",
    "tissue_signal": "2279aa33049707af9bf1bb0c190ef7d9ca08918b15dfacc031a3464790b5b169",
}
SCALE = 20
PENALTY = 0.01
KNOTS = (20, 45, 90)
MODELS = ("zero", "mean", "solver", "direct", "corrected")
CHANNELS = ("capillary", "sensor")


def reference():
    assets = source.ROOT / "src" / "human_worldmodel" / "studio3d" / "assets"
    for name, digest in FILES.items():
        if sha256((assets / f"hwm_{name}.js").read_bytes()).hexdigest() != digest:
            raise ValueError(f"Use the solver from {source.LOCK}")
    result = subprocess.run(
        ["node", source.HERE / "fruit_sim.cjs"],
        input=json.dumps(list(source.FOODS.values())),
        text=True,
        capture_output=True,
        check=True,
        timeout=50,
    )
    a = np.asarray(json.loads(result.stdout), dtype=float)
    if (
        a.shape != (len(source.FOODS), 121, 2)
        or not np.isfinite(a).all()
        or a[:, 0].any()
    ):
        raise ValueError("Bad reference trajectory")
    return a[:, source.METER[1:]]


def design(food, times):
    g, f, r, d = food
    age = np.array(times)[:, None, None] - np.arange(d)[None, :, None] - 0.5
    u = np.maximum(age, 0) / np.asarray(KNOTS)
    waves = (u * u * np.exp(2 - 2 * u)).mean(1) * g / 50
    return (waves[:, :, None] * np.array([1, r / (1 + r), f / 10])).reshape(
        len(times), 9
    )


def features():
    return np.stack([design(row, source.METER[1:]) for row in source.FOODS.values()])


def responses(meter, sensor):
    s = sensor[..., np.asarray(source.METER[1:]) // 15]
    return np.stack((meter[..., 1:] - meter[..., :1], s - sensor[..., :1]), axis=-1)


def weights(x, solver, y):
    """Each person has all included conditions and times, at equal weight.

    The design is the same for each person. For this square loss, using
    the training mean in the normal equations exactly minimizes the full
    objective. Both channels and both targets share the same design.
    """
    if (
        y.ndim != 4
        or y.shape[1:] != solver.shape
        or solver.shape[:2] != x.shape[:2]
        or not y.shape[0]
        or not y.shape[1]
    ):
        raise ValueError("Inconsistent training tensors")
    flat = x.reshape(-1, 9)
    mean = y.mean(axis=0)
    targets = np.concatenate((mean, mean - solver), axis=-1).reshape(-1, 4) / SCALE
    w = np.linalg.solve(
        flat.T @ flat + len(flat) * PENALTY * np.eye(9), flat.T @ targets
    )
    return w.reshape(9, 2, 2)


def predict(x, solver, mean, coeff):
    direct, correction = (x @ coeff[:, k, :] * SCALE for k in (0, 1))
    return {
        "zero": np.zeros_like(solver),
        "mean": np.broadcast_to(mean, solver.shape),
        "solver": solver,
        "direct": direct,
        "corrected": solver + correction,
    }


def split(y, x, solver, person, foods):
    """Never train with another visit of this test person or test food."""
    people = np.arange(len(y)) != person
    allowed = ~np.isin(np.arange(len(solver)), foods)
    train = y[people][:, allowed]
    w = weights(x[allowed], solver[allowed], train)
    return predict(x[list(foods)], solver[list(foods)], train.mean(axis=(0, 1)), w)


def pair_indices():
    labels = list(source.FOODS)
    return [(labels.index(a), labels.index(b)) for a, b in source.PAIRS]


def crossfit(target, x, solver):
    singles = {k: np.empty_like(target) for k in MODELS}
    pairs = {
        k: np.empty((len(target), len(source.PAIRS), *target.shape[2:])) for k in MODELS
    }
    for p in range(len(target)):
        for case in range(len(solver)):
            predicted = split(target, x, solver, p, (case,))
            for method, data in predicted.items():
                singles[method][p, case] = data[0]
        for i, (a, b) in enumerate(pair_indices()):
            predicted = split(target, x, solver, p, (a, b))
            for method, data in predicted.items():
                pairs[method][p, i] = data[0] - data[1]
    contrasts = np.stack(
        [target[:, a] - target[:, b] for a, b in pair_indices()], axis=1
    )
    return singles, contrasts, pairs


def interpolate(meter, times):
    knots = np.array(source.METER)
    end = np.clip(np.searchsorted(knots, times), 1, len(knots) - 1)
    k = (np.maximum(0, times) - knots[end - 1]) / (knots[end] - knots[end - 1])
    return (1 - k) * meter[..., end - 1] + k * meter[..., end]


def kinetics(meter, tau):
    """Exact exponential for piecewise linear input, one whole interval at a time."""
    v = meter[..., 0].copy()
    out = []
    for j, minutes in enumerate(np.diff(source.METER)):
        x = minutes / tau
        w = -np.expm1(-x)
        a, b = meter[..., j], meter[..., j + 1]
        v = v + (a - v) * w + (b - a) * (1 - w / x)
        out.append(v - meter[..., 0])
    return np.stack(out, axis=-1)


def observations(meter):
    return {
        "meter": meter[..., 1:] - meter[..., :1],
        "shift": interpolate(meter, np.array(source.METER[1:]) - 9.7) - meter[..., :1],
        "tau_7_1": kinetics(meter, 7.1),
        "tau_9_7": kinetics(meter, 9.7),
        "tau_20_5": kinetics(meter, 20.5),
    }
