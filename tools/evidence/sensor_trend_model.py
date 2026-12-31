"""Causal CGM update, history-only adaptation and portable neural inference.

Only earlier CGM slots are accepted here. The optional next reading is a
label for a different module. No body state or lab value is adjusted.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_next_model as prior
else:
    import meal_next_model as prior

ROOT = Path(__file__).resolve().parent
PLAN = "942a78b48947eff0640931907a6cf55c7ec91a3d"
FIT = ROOT / "sensor_trend_fit.json"
DEV = ROOT / "sensor_trend_calibration.json"
EXT = ROOT / "sensor_trend_transfer.json"
BASELINE = "93013dec4558fbca7704b55c1f871a5e825f5235324d0323e6b79c0d1549fc22"
ANCHOR = (0.5, 0.0, 0.0)
MAIN = "neural"
DYNAMIC = "conditional"
POINT = ("hold", "trend", "previous", "adaptive", "linear", "perturbed", MAIN)
METHODS = (*POINT, DYNAMIC)
SEEDS = (6101, 6102)
SCALE = 20.0
HEADS = ("neural", "linear", "width")
SPEC = {
    "plan": PLAN,
    "legacy": BASELINE,
    "methods": list(METHODS),
    "anchor": list(ANCHOR),
    "earlier": 95,
    "recent": 6,
    "observed": 76,
    "runs": 32,
    "step": 15,
    "clip": 3,
    "width_floor": 0.025,
    "coverage": 0.9,
    "ridge": 0.1,
    "scale": SCALE,
    "inputs": 12,
    "hidden": [24, 12],
    "seeds": list(SEEDS),
    "batch": 1024,
    "epochs": 28,
    "lr": 0.003,
    "decay": 0.01,
    "beta": 0.1,
}


def reference():
    raw = prior.FIT.read_bytes()
    if sha256(raw).hexdigest() != BASELINE or any(
        prior.SPEC[k] != v
        for k, v in {
            "minimum": 76,
            "bins": 95,
            "windows": 32,
            "floor": 5,
            "local_ridge": 0.1,
            "clip": 3,
            "scale": 20,
        }.items()
    ):
        raise ValueError("Recheck earlier Brno reference")
    return json.loads(raw)["pooled"]


@dataclass(frozen=True)
class Inputs:
    x: np.ndarray
    previous: np.ndarray
    now: np.ndarray
    last: np.ndarray
    scale: np.ndarray

    def __post_init__(self):
        n = len(self.now)
        if (
            not n
            or self.x.shape != (n, 12)
            or any(
                v.shape != (n,)
                for v in (self.now, self.previous, self.last, self.scale)
            )
        ):
            raise ValueError("Expected twelve features per issue")
        if not all(
            np.isfinite(getattr(self, k)).all() for k in self.__dataclass_fields__
        ) or np.any(self.scale < 5):
            raise ValueError("Invalid sensor forecast inputs")

    @property
    def offset(self):
        return self.x[:, 10]

    def perturb(self):
        x = self.x.copy()
        x[:, 7:10] = ANCHOR
        x[:, 10] = 0.5 * x[:, 0]
        x[:, 11] = 0
        return x

    def keep(self, mask):
        return Inputs(*(getattr(self, k)[mask] for k in self.__dataclass_fields__))


def features(past, legacy):
    def part(a):
        history = prior.summarize(a[:, :95])
        recent = a[:, 95:]
        if not prior.usable_levels(recent).all():
            raise ValueError("Need six consecutive measurements")
        end = recent[:, -1]
        z = prior.features(recent[:, None, -3:], history.median)[:, 0]
        slopes = history.adapt(ANCHOR)
        baseline = prior.cap((slopes * z).sum(1))
        previous = prior.cap((history.adapt(legacy) * z).sum(1))
        delta = np.diff(recent, axis=1)[:, ::-1]
        x = prior.cap(
            np.column_stack(
                (
                    delta / SCALE,
                    z[:, 2],
                    (end - 120) / 80,
                    slopes,
                    baseline,
                    np.log(history.spread / 7),
                )
            )
        )
        return x, previous, end, delta[:, 0], history.spread

    values = np.asarray(past, dtype=float)
    if values.ndim != 2 or values.shape[1] != 101 or not len(values):
        raise ValueError("Expected 95 earlier and 6 recent CGM slots")
    rows = (part(values[i : i + 2048]) for i in range(0, len(values), 2048))
    return Inputs(*(np.concatenate(v) for v in zip(*rows, strict=True)))


def join(inputs):
    return Inputs(
        *(
            np.concatenate([getattr(v, k) for v in inputs])
            for k in Inputs.__dataclass_fields__
        )
    )


def ensemble(x, params, key):
    if key not in HEADS or len(params[key]) != len(SEEDS):
        raise ValueError("Unrecognized estimator")
    layers = [12, 1] if key == "linear" else [12, 24, 12, 1]
    result = np.zeros(len(x))
    for model in params[key]:
        if len(model) != len(layers) - 1:
            raise ValueError("Network depth mismatch")
        a = x
        for j, (weights, bias) in enumerate(model):
            w = np.asarray(weights, dtype=float)
            b = np.asarray(bias, dtype=float)
            if w.shape != (layers[j + 1], layers[j]) or b.shape != (layers[j + 1],):
                raise ValueError("Layer size mismatch")
            a = a @ w.T + b
            if j + 1 < len(model):
                a = np.tanh(a)
        output = a[:, 0]
        if key == "width":
            output = np.logaddexp(0, output) + SPEC["width_floor"]
        result += output / len(SEEDS)
    if not np.isfinite(result).all():
        raise ValueError("Bad model output")
    return result


def increments(v, models):
    x = v.x
    fixed = v.perturb()
    return {
        "hold": np.zeros(len(x)),
        "trend": prior.cap(0.5 * v.last / SCALE),
        "previous": v.previous,
        "adaptive": v.offset,
        "linear": prior.cap(v.offset + ensemble(x, models, "linear")),
        "perturbed": prior.cap(fixed[:, 10] + ensemble(fixed, models, "neural")),
        MAIN: prior.cap(v.offset + ensemble(x, models, MAIN)),
    }


@dataclass(frozen=True)
class Forecast:
    center: dict[str, np.ndarray]
    radius: dict[str, np.ndarray]

    def __post_init__(self):
        if set(self.center) != set(METHODS) or set(self.radius) != set(METHODS):
            raise ValueError("Incomplete comparison")
        shape = self.center[MAIN].shape
        if len(shape) != 1 or not np.array_equal(
            self.center[MAIN], self.center[DYNAMIC]
        ):
            raise ValueError("Conditional width must keep the same point forecast")
        for k in METHODS:
            if (
                any(
                    v.shape != shape or not np.isfinite(v).all()
                    for v in (self.center[k], self.radius[k])
                )
                or (self.radius[k] < 0).any()
            ):
                raise ValueError("Invalid forecast")

    def scaled(self, factors):
        if set(factors) != set(METHODS):
            raise ValueError("Interval multipliers")
        return Forecast(
            self.center, {k: r * factors[k] for k, r in self.radius.items()}
        )


def predict(v, models):
    delta = increments(v, models)
    center = {k: v.now + SCALE * dx for k, dx in delta.items()}
    center[DYNAMIC] = center[MAIN]
    radii = {k: v.scale for k in POINT}
    radii[DYNAMIC] = SCALE * ensemble(v.x, models, "width")
    return Forecast(center, radii)


def weights(person):
    """Every person contributes equally, even with repeated visits."""
    ids, inverse, count = np.unique(person, return_inverse=True, return_counts=True)
    if person.ndim != 1 or not len(ids):
        raise ValueError("No subjects")
    return 1 / (len(ids) * count[inverse])


def calibrate(pred, target, mass):
    if (
        mass.shape != target.shape
        or target.shape != pred.center[MAIN].shape
        or not np.all(mass > 0)
        or not np.isclose(mass.sum(), 1)
        or not np.isfinite(target).all()
    ):
        raise ValueError("Calibration weights or label")
    factors = {}
    for k in METHODS:
        ratio = abs(pred.center[k] - target) / pred.radius[k]
        # Sort by score. Use long double for weights to stabilize the
        # crossing when a large cohort contributes dense rolling issues.
        order = np.argsort(ratio, kind="stable")
        threshold = np.longdouble("0.90") * mass.sum(dtype=np.longdouble)
        i = np.searchsorted(np.cumsum(mass[order], dtype=np.longdouble), threshold)
        factors[k] = float(ratio[order[i]])
    return factors


def encoded(obj):
    return (
        json.dumps(
            obj,
            ensure_ascii=False,
            allow_nan=False,
            sort_keys=True,
            separators=(",", ":"),
        )
        + "\n"
    ).encode()


def save(obj, path, check):
    raw = encoded(obj)
    if check:
        if raw != path.read_bytes():
            raise ValueError(f"Changed file {path.name}")
    else:
        path.write_bytes(raw)
    print(path.name, sha256(raw).hexdigest(), flush=True)
