"""Action-conditioned estimates of interstitial glucose and pulse.

Install human-worldmodel[forecast] for this optional NumPy module. All
predictions are research estimates. This model does not predict plasma
concentrations, organ function, treatment effects, or safe behavior.

The numerical interface takes *delivered* nutrient amounts in a five-minute
interval. An agenda must finish previously started meals after a fork.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from importlib.resources import files
from math import e, exp, log

import numpy as np

PUBLIC_SHA256 = "82e99a6606633e472b635be3c662cac0d40114ed822e52abcbfa06a40fde60cf"
CENTER = np.array([100.0, 75.0])
SCALE = np.array([20.0, 15.0])
FOOD = np.array([50.0, 20.0, 25.0])
ACTIVITIES = ("walk", "run", "cycle", "strength", "other", "sleep")
WINDOW_MINUTES = 5
HIDDEN = 24
PHASE = 5 / np.array([15.0, 45.0, 105.0])[:, None]
RETENTION = np.exp(-PHASE)
REST = exp(-0.25)


@dataclass(frozen=True)
class Memory:
    # Each stream has three independent delayed responses for each nutrient.
    input_pool: np.ndarray
    response: np.ndarray
    activity: np.ndarray
    last: np.ndarray
    slow: np.ndarray
    age: np.ndarray
    hidden: np.ndarray

    @classmethod
    def blank(cls, n=1):
        if not isinstance(n, int) or n < 1:
            raise ValueError("Choose a positive number of streams")
        return cls(
            np.zeros((n, 3, 3)),
            np.zeros((n, 3, 3)),
            np.zeros((n, 6)),
            np.zeros((n, 2)),
            np.zeros((n, 2)),
            np.full((n, 2), 24.0),
            np.zeros((2, n, HIDDEN)),
        )


@dataclass(frozen=True)
class Prediction:
    """Rows are independent streams. Columns are mg/dL and beats/minute."""

    location: np.ndarray
    scale: np.ndarray

    @property
    def mean(self):
        return self.location.mean(axis=0)

    @property
    def radius(self):
        """Half of a nominal 90% Laplace interval. Check empirical coverage."""
        return self.scale.mean(axis=0) * log(10)


class _Cell:
    def __init__(self, weights, name):
        self.input = weights[name + ".weight_ih"].T
        self.bias = weights[name + ".bias_ih"]
        self.state = weights[name + ".weight_hh"].T
        self.offset = weights[name + ".bias_hh"]

    def __call__(self, inputs, hidden):
        u = inputs @ self.input + self.bias
        v = hidden @ self.state + self.offset
        gates = u[:, :48] + v[:, :48]
        gains = np.exp(-np.logaddexp(0, -gates))
        candidate = np.tanh(u[:, 48:] + gains[:, :24] * v[:, 48:])
        return candidate + gains[:, 24:] * (hidden - candidate)


class _Member:
    def __init__(self, source):
        shapes = {"read.weight": (4, HIDDEN), "read.bias": (4,)}
        for field, width in (("drive", 34), ("update", 6)):
            for tag, w in (("ih", width), ("hh", HIDDEN)):
                shapes[f"{field}.weight_{tag}"] = (72, w)
                shapes[f"{field}.bias_{tag}"] = (72,)
        if set(shapes) != set(source):
            raise ValueError("Unexpected sensor model tensors")
        arrays = {}
        for k, shape in shapes.items():
            arr = np.asarray(source[k], dtype=np.float32).astype(np.float64)
            if arr.shape != shape or not np.isfinite(arr).all():
                raise ValueError("Invalid sensor model tensor")
            arrays[k] = arr
        self.drive = _Cell(arrays, "drive")
        self.update = _Cell(arrays, "update")
        self.read = arrays["read.weight"].T
        self.bias = arrays["read.bias"]

    def run(self, x, h, last, y, available):
        prior = self.drive(x, h)
        raw = prior @ self.read + self.bias
        mean = raw[:, :2] + last
        scale = 0.05 + np.logaddexp(0, raw[:, 2:])
        if y is None:
            return prior, mean, scale
        residual = np.where(available, y - mean, 0.0)
        inputs = np.hstack((residual, np.abs(residual), available))
        posterior = self.update(inputs, prior)
        return (
            np.where(available.any(axis=1, keepdims=True), posterior, prior),
            mean,
            scale,
        )


def _rows(values, n, columns):
    a = np.asarray(values, dtype=float)
    if a.shape == (columns,):
        return np.broadcast_to(a, (n, columns))
    if a.shape != (n, columns):
        raise ValueError(f"Expected {n} rows with {columns} columns")
    return a


class Observer:
    """Fixed weights. Each call returns a new state, leaving the input unchanged."""

    def __init__(self, networks):
        if len(networks) != 2:
            raise ValueError("Expected a two-member sensor ensemble")
        self._members = tuple(_Member(row) for row in networks)

    @classmethod
    def public(cls):
        """Load only the bundled, frozen population weights. No network calls."""
        raw = files(__package__).joinpath("sensor_weights.json").read_bytes()
        if sha256(raw).hexdigest() != PUBLIC_SHA256:
            raise ValueError("Bundled model fingerprint mismatch")
        return cls(json.loads(raw)["net"])

    def advance(
        self,
        state: Memory,
        minute,
        *,
        grams=(0, 0, 0),
        activity=(0,) * 6,
        known=(False, False),
        observed=None,
    ) -> tuple[Memory, Prediction]:
        """Predict one bin and condition its *next* state on any new readings.

        minute gives local time at the left edge, in minutes. grams is the
        carbohydrate, fat and protein delivered in this bin. activity gives
        six occupancy fractions in ACTIVITIES order. known reports availability
        of the food and movement logs at this time. Already scheduled portions
        may still arrive with those flags off. Observations are CGM in mg/dL
        and pulse in bpm, with NaN for either absent channel. For a batch use
        one row per stream or supply one common row.
        """
        n = len(state.last)
        amounts = _rows(grams, n, 3) / FOOD
        motion = _rows(activity, n, 6)
        flags = _rows(known, n, 2)
        clock = np.broadcast_to(np.asarray(minute, dtype=float), (n,))
        if not (
            np.isfinite(clock).all()
            and np.isfinite(amounts).all()
            and (amounts >= 0).all()
            and ((motion >= 0) & (motion <= 1)).all()
            and ((flags == 0) | (flags == 1)).all()
        ):
            raise ValueError(
                "Expected a finite clock, nonnegative grams, fractions and binary log flags"
            )
        y, available = None, None
        if observed is not None:
            obs = _rows(observed, n, 2)
            available = np.isfinite(obs)
            if np.isinf(obs).any() or ((obs < [40, 35]) | (obs > [400, 220])).any():
                raise ValueError(
                    "Observation outside the source filters. Supply CGM 40–400 and pulse 35–220 or NaN"
                )
            y = (obs - CENTER) / SCALE
        # Use the steady-state solution plus the exact homogeneous transient.
        equilibrium = amounts[:, None, :] / PHASE
        residual = state.input_pool - equilibrium
        incoming = equilibrium + RETENTION * residual
        response = equilibrium + RETENTION * (
            state.response - equilibrium + PHASE * residual
        )
        recent = state.activity + (1 - REST) * (motion - state.activity)
        angle = 2 * np.pi * (clock % 1440) / 1440
        x = np.column_stack(
            (
                np.sin(angle),
                np.cos(angle),
                amounts,
                e * response.reshape(n, 9),
                motion,
                recent,
                flags,
                state.last,
                state.slow,
                state.age / 24,
            )
        )
        results = [
            net.run(x, h, state.last, y, available)
            for net, h in zip(self._members, state.hidden, strict=True)
        ]
        hidden, mu, b = (np.stack(item) for item in zip(*results, strict=True))
        last = state.last.copy()
        slow = state.slow.copy()
        age = np.minimum(state.age + 1, 24)
        if y is not None:
            last[available] = y[available]
            slow[available] = 0.98 * slow[available] + 0.02 * np.clip(
                y[available], -3.0, 3.0
            )
            age[available] = 0
        return Memory(incoming, response, recent, last, slow, age, hidden), Prediction(
            CENTER + SCALE * mu, SCALE * b
        )
