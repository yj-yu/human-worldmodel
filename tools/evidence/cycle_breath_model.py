"""One breathing correction per endpoint, learned strictly between people."""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
FIT = ROOT / "cycle_breath_fit.json"
INTERNAL = ROOT / "cycle_breath_internal.json"
EXTERNAL = ROOT / "cycle_breath_transfer.json"
PLAN = "681fd4e059c1a5dd3a69e0510fbad3e0bcd73d5b"
WORLD = "bdaddd89f4acc21746f460fad9c9392ecf2435ab"
DYNAMICS = "aa1cf8c54933d701697f17ddf79da68bec59170a729b5070ba594ff10ebcec05"
METRICS = ("ventilation", "frequency", "oxygen", "tidal")
ARMS = ("personal", "shared", "full", "hold", "world", "anchored_world", "donor")
RIDGE = 0.01
SEED = 74319
BOOT = 10000
FEATURES = ("one", "x", "x_squared", "mass", "age", "x_mass", "x_age")


@dataclass(frozen=True)
class Rider:
    age: float
    kg: float
    power: np.ndarray
    readings: np.ndarray  # anchor first, then higher powers, in METRICS order

    def __post_init__(self):
        n = len(self.power)
        if not (18 <= self.age <= 80 and 40 <= self.kg <= 160):
            raise ValueError("Unsupported profile")
        if (
            n < 2
            or self.power.shape != (n,)
            or self.readings.shape != (n, 4)
            or not np.all(np.diff(self.power) > 0)
            or not (50 <= self.power[0] and self.power[-1] <= 200)
            or np.any(self.readings <= 0)
            or not np.isfinite(self.readings).all()
        ):
            raise ValueError("Incomplete or unordered stages")

    def design(self):
        return features(self.age, self.kg, self.power)


def features(age, kg, power):
    p = np.asarray(power, dtype=float)
    x = (p - 100) / 100
    z = (kg - 70) / 20
    a = (age - 35) / 20
    c = np.ones_like(x)
    return np.stack([c, x, x * x, c * z, c * a, x * z, x * a], axis=-1)


def checksum(path):
    return sha256(path.read_bytes()).hexdigest()


@dataclass(frozen=True)
class Model:
    beta: np.ndarray
    alpha: np.ndarray

    def __post_init__(self):
        if (
            self.beta.shape != (7, 3)
            or self.alpha.shape != (3,)
            or not np.isfinite(self.beta).all()
            or not ((self.alpha >= 0) & (self.alpha <= 1)).all()
        ):
            raise ValueError("Invalid exercise fit")

    def shared(self, age, kg, power):
        return features(age, kg, power) @ self.beta

    def personal(self, age, kg, power, earlier, measured):
        anchor = np.asarray(measured, dtype=float)
        if anchor.shape != (3,) or np.any(anchor <= 0) or not np.isfinite(anchor).all():
            raise ValueError("Invalid exercise calibration")
        if (
            not 50 <= earlier
            or np.any(np.asarray(power) <= earlier)
            or np.any(np.asarray(power) > 200)
        ):
            raise ValueError("Expected strictly higher workloads")
        return self.shared(age, kg, power) + self.alpha * (
            anchor - self.shared(age, kg, earlier)
        )

    def export(self, n):
        return {
            "plan": PLAN,
            "world": WORLD,
            "dynamics_sha256": DYNAMICS,
            "people": n,
            "inputs": list(FEATURES),
            "outputs": list(METRICS[:3]),
            "ridge": RIDGE,
            "beta": self.beta.round(10).tolist(),
            "alpha": self.alpha.round(10).tolist(),
        }

    @classmethod
    def restore(cls, raw):
        model = cls(np.asarray(raw["beta"]), np.asarray(raw["alpha"]))
        if raw != model.export(raw["people"]):
            raise ValueError("Incompatible cycle parameters")
        return model


def fit(people):
    """Inner leave-one-person-out regression on anchor vs later errors."""
    if len(people) < 2:
        raise ValueError("Need multiple people")
    xs = [s.design() for s in people]
    ys = [s.readings[:, :3] for s in people]
    # One Gram contribution per rider, irrespective of the number of stages.
    gram = np.array([x.T @ x / len(x) for x in xs])
    rhs = np.array([x.T @ y / len(x) for x, y in zip(xs, ys, strict=True)])
    penalty = np.diag([0] + [RIDGE] * 6)

    def solve(mask):
        return np.linalg.solve(
            gram[mask].mean(axis=0) + penalty, rhs[mask].mean(axis=0)
        )

    cross = np.zeros(3)
    prior = np.zeros(3)
    for i, (x, y) in enumerate(zip(xs, ys, strict=True)):
        pred = x @ solve(np.arange(len(xs)) != i)
        err = y - pred
        cross += err[0] * err[1:].mean(axis=0)
        prior += err[0] ** 2
    alpha = np.divide(cross, prior, out=np.zeros_like(cross), where=prior > 0).clip(
        0, 1
    )
    return Model(solve(slice(None)), alpha)


def ratio(x):
    """Only the three fitted outcomes are observed at prediction time."""
    if x.shape[-1] != 3 or not np.isfinite(x).all():
        raise ValueError("Invalid forecast")
    ok = (x[..., 0] > 0) & (x[..., 1] > 0)
    vt = np.divide(x[..., 0], x[..., 1], out=np.full(x.shape[:-1], np.nan), where=ok)
    return np.concatenate([x, vt[..., None]], axis=-1)


def encode(obj):
    return (
        json.dumps(obj, sort_keys=True, indent=2, ensure_ascii=False, allow_nan=False)
        + "\n"
    )


def publish(path, obj, check):
    output = encode(obj)
    if check:
        if path.read_text(encoding="utf8") != output:
            raise SystemExit(f"Changed results for {path.name}")
    else:
        path.write_text(output, encoding="utf8")
