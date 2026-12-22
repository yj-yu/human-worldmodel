"""Two serial liquid stages with an ambiguous ordering.

Experimental research model, not a forecast for a person. Only the timescale
is fitted. Two orders share the downstream solver and all physical inputs.
See tools/evidence/LIQUID_ORDER_PLAN.md for the evaluation target.

Requires the forecast extra. No network, participants or trained weights.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from numbers import Integral, Real
from typing import Literal

import numpy as np

MINUTES = (15, 30, 45, 60, 90, 120, 180)
SCALES = tuple(x / 100 for x in range(30, 126))
Order = Literal["F", "S", "tie"]


def _value(name: str, x, low, high, *, integer=False) -> None:
    if (
        isinstance(x, bool)
        or not isinstance(x, Integral if integer else Real)
        or not low <= x <= high
        or not math.isfinite(x)
    ):
        raise ValueError(name)


def _numeric(values, name) -> np.ndarray:
    a = np.asarray(values)
    if a.dtype.kind not in "iuf" or not np.isfinite(a).all():
        raise ValueError(name)
    return a.astype(np.float64, copy=False)


@dataclass(frozen=True, slots=True)
class Profile:
    """Fasted research visit. Capacity is an experimental setting in kcal/min."""

    mass_kg: float = 72.0
    glucose_mg_dl: float = 90.0
    start_minute: int = 480
    capacity: float = 4.0

    def __post_init__(self):
        _value("mass", self.mass_kg, 40, 160)
        _value("glucose", self.glucose_mg_dl, 70, 125)
        _value("start", self.start_minute, 0, 1439, integer=True)
        _value("capacity", self.capacity, 1, 4)


@dataclass(frozen=True, slots=True)
class Rates:
    """Rate constants per minute, with the order specified explicitly."""

    gastric: float
    intestinal: float

    def __post_init__(self):
        _value("gastric", self.gastric, 0.015, 0.1)
        _value("intestinal", self.intestinal, 0.015, 0.1)

    def swap(self) -> Rates:
        return Rates(self.intestinal, self.gastric)

    @classmethod
    def scaled(cls, q: float) -> Rates:
        _value("scale", q, 0.3, 1.25)
        return cls(0.078 * q, 0.060 * q)


def feed(grams: float, minutes: int = 2, horizon: int = 180) -> np.ndarray:
    """A uniform input in g/min. Index 0 is the first interval [0,1)."""
    _value("grams", grams, 0, 360)
    _value("horizon", horizon, 1, 1440, integer=True)
    _value("minutes", minutes, 1, min(horizon, 120), integer=True)
    u = np.zeros(horizon)
    u[:minutes] = grams / minutes
    return u


@dataclass(frozen=True, slots=True)
class History:
    """Row per rate pair, columns from the initial minute to the last state.

    Meal appearance is instantaneous. Consumed, uptake and pool inventories
    are cumulative or current grams. The exposure inputs have one fewer
    column than the history. Time is in minutes relative to the visit start.
    """

    profile: Profile
    rates: tuple[Rates, ...]
    inputs: np.ndarray
    state: np.ndarray
    absorbed: np.ndarray
    consumed: np.ndarray
    appearance: np.ndarray

    @property
    def stomach(self):
        return self.state[0]

    @property
    def intestine(self):
        return self.state[1]

    @property
    def glucose(self):
        return self.state[2]

    @property
    def insulin(self):
        return self.state[4]

    def fork(self, minute: int, future) -> History:
        """Preserve all arrived inputs and states through minute, then branch.

        Only the new suffix is integrated. The original remains available
        for scoring. Inputs up to minute are not accepted a second time.
        """
        _value("minute", minute, 0, len(self.inputs), integer=True)
        return _simulate(future, self.rates, self.profile, self, minute)

    def changes(self, minutes=MINUTES, *, insulin: bool = False):
        times = np.asarray(minutes)
        if (
            times.ndim != 1
            or not times.size
            or times.dtype.kind not in "iu"
            or (times < 0).any()
            or (times > len(self.inputs)).any()
        ):
            raise ValueError("minutes")
        v = self.insulin if insulin else self.glucose
        return v[:, times] - v[:, :1]


def simulate(inputs, rates: tuple[Rates, ...], profile: Profile = Profile()) -> History:
    """Integrate each candidate with the same per-minute intake vector."""
    return _simulate(inputs, tuple(rates), profile, None, 0)


def _simulate(inputs, rates, profile, previous, at):
    if not isinstance(profile, Profile):
        raise TypeError("profile")
    if not 1 <= len(rates) <= 512 or not all(isinstance(r, Rates) for r in rates):
        raise ValueError("rates")
    u = _numeric(inputs, "inputs")
    if u.ndim != 1 or not len(u) or at + len(u) > 1440 or (u < 0).any():
        raise ValueError("inputs")
    u = u.copy() if previous is None else np.concatenate([previous.inputs[:at], u])
    if u.sum() > 360 + 1e-9:
        raise ValueError("input mass")
    a, b = np.array([(r.gastric, r.intestinal) for r in rates], dtype=float).T
    basal = float(profile.glucose_mg_dl)
    cap = profile.capacity / 4
    # Use grams here. The Studio represents the same pools in milligrams.
    # State is stomach, small intestine, glucose, insulin action, insulin,
    # integrated uptake. The last row is independent of the mass residual.
    x = np.zeros((6, len(rates), len(u) + 1))
    if previous is not None:
        x[:, :, : at + 1] = previous.state[:, :, : at + 1]
    else:
        x[2, :, 0] = basal
        x[4, :, 0] = 6.5
    for minute in range(at, len(u)):
        start = profile.start_minute + minute
        intake = u[minute]

        def rhs(y, offset, start=start, intake=intake):
            g0, g1, g, action, i, _ = y
            delivery = np.minimum(a * g0, cap)
            uptake = b * g1
            circ = 1 + 0.22 * math.cos(math.tau * (start + offset - 570) / 1440)
            feedback = 1.5 * np.clip((g - basal) / 25, 0.0, 1.0)
            dg = (
                -0.03 * (g - basal)
                - feedback * action * circ * g
                + 800 * uptake / (1.88 * profile.mass_kg)
                - 0.0011 * np.maximum(g - 180, 0.0)
                + 0.055 * np.maximum(basal - g - 4, 0.0)
            )
            dx = -0.025 * action + 0.025 * 0.00058 * np.maximum(i - 6.5, 0.0)
            di = 0.14 * np.maximum(g - basal, 0.0) - 0.12 * (i - 6.5)
            return np.stack((intake - delivery, delivery - uptake, dg, dx, di, uptake))

        y = x[:, :, minute]
        k1 = rhs(y, 0)
        k2 = rhs(y + k1 / 2, 0.5)
        k3 = rhs(y + k2 / 2, 0.5)
        k4 = rhs(y + k3, 1)
        x[:, :, minute + 1] = y + (k1 + 2 * k2 + 2 * k3 + k4) / 6
    consumed = np.r_[0.0, np.cumsum(u)]
    arrival = 0.8 * b[:, None] * x[1]
    if (
        not np.isfinite(x).all()
        or (x[[0, 1, 5]] < -1e-10).any()
        or not np.allclose(x[0] + x[1] + x[5], consumed, rtol=0, atol=1e-8)
    ):
        raise ArithmeticError("liquid balance")
    for arr in u, x, consumed, arrival:
        arr.flags.writeable = False
    return History(profile, rates, u, x, x[5], consumed, arrival)


def _curves(values, name) -> np.ndarray:
    curves = _numeric(values, name)
    if curves.ndim == 1:
        curves = curves[None, :]
    if (
        curves.ndim != 2
        or curves.shape[1] != len(MINUTES)
        or not len(curves)
        or np.any(np.abs(curves) > 1000)
    ):
        raise ValueError(name)
    return curves


def fit_index(predictions, observations) -> int:
    """Index of the first minimum-MSE candidate on complete change curves.

    The predictions must be in deterministic tie-breaking order. Splitting
    off the common variance term avoids allocating grid x visits x times.
    """
    predicted = _curves(predictions, "predictions")
    sample = _curves(observations, "observations")
    error = np.mean((predicted - sample.mean(axis=0)) ** 2, axis=1)
    return int(np.flatnonzero(error <= error.min() + 1e-10)[0])


def order_by_mae(predictions, observations) -> Order:
    """Select a simulator order with a separate set of 25 g visits.

    Predictions are a pair of glucose change curves (F, S), in mg/dL.
    On a tie, preserve the equal blend of the two predicted curves.
    """
    pair = _curves(predictions, "predictions")
    if len(pair) != 2:
        raise ValueError("predictions")
    sample = _curves(observations, "observations")
    f, s = np.mean(np.abs(pair[:, None, :] - sample[None, :, :]), axis=(1, 2))
    if abs(f - s) <= 1e-9:
        return "tie"
    return "F" if f < s else "S"


def predict_order(pair, order: Order = "tie") -> np.ndarray:
    """A point forecast. Never feed the averaged state back into the ODE."""
    curves = _numeric(pair, "pair")
    if curves.ndim < 1 or len(curves) != 2 or order not in ("F", "S", "tie"):
        raise ValueError("order or pair")
    if order == "tie":
        return curves.mean(axis=0)
    return curves[0 if order == "F" else 1].copy()


@dataclass(frozen=True, slots=True)
class LiquidFit:
    """One fitted scale. The order remains unknown after the 10 g visit."""

    scale: float
    profile: Profile
    visits: int
    rmse: float

    def __post_init__(self):
        _value("scale", self.scale, 0.3, 1.25)
        if not isinstance(self.profile, Profile) or self.profile.capacity != 4:
            raise ValueError("fit requires capacity 4")
        _value("visits", self.visits, 1, 2**63 - 1, integer=True)
        _value("rmse", self.rmse, 0, 2000)

    @property
    def rates(self) -> tuple[Rates, Rates]:
        fast = Rates.scaled(self.scale)
        return fast, fast.swap()

    def forecast(self, inputs) -> History:
        """Generate both futures for any allowed feeding sequence."""
        return simulate(inputs, self.rates, self.profile)

    def select_order(self, changes_25g) -> Order:
        return order_by_mae(self.forecast(feed(25)).changes(), changes_25g)


def fit_10g(changes, profile: Profile = Profile()) -> LiquidFit:
    """Fit one time scale on the 10 g protocol, without an order label.

    Each row contains seven changes from that visit's fasting baseline in
    mg/dL at MINUTES. Retain complete visits only. Keep test people apart.
    The RMSE is in-sample, including between-person variation.
    """
    if not isinstance(profile, Profile) or profile.capacity != 4:
        raise ValueError("fit requires capacity 4")
    sample = _curves(changes, "changes")
    grid = tuple(map(Rates.scaled, SCALES))
    predictions = simulate(feed(10), grid, profile).changes()
    index = fit_index(predictions, sample)
    rmse = math.sqrt(float(np.mean((predictions[index] - sample) ** 2)))
    return LiquidFit(SCALES[index], profile, len(sample), rmse)
