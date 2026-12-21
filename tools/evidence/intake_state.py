"""A continuous scheduled-input model for a change in sensor glucose.

Every delay bank receives the same inputs. Accounting is local to a bank.
The states describe learned response features, not anatomical volumes.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from math import exp, isfinite

import numpy as np
from scipy.special import gammainc

TAU = (20.0, 50.0, 105.0)
DOSE = np.array([50.0, 20.0, 25.0])
ENDPOINTS = np.arange(5, 121, 5)
PENALTY = 0.005
N = 21
MODES = ("timed", "merged", "first", "spread", "midpoint", "none")
SPEED = ("reported", "timed", "reported_midpoint")


@dataclass(frozen=True)
class Intake:
    at: float
    minutes: float
    grams: tuple[float, float, float]

    def __post_init__(self):
        if len(self.grams) != 3 or not all(
            isfinite(v) and v >= 0 for v in (self.at, self.minutes, *self.grams)
        ):
            raise ValueError(
                "Expected nonnegative time, duration and three nutrient amounts"
            )
        if not isfinite(self.at + self.minutes) or (
            self.minutes > 0 and self.at + self.minutes <= self.at
        ):
            raise ValueError(
                "Duration below clock resolution or timestamp out of range"
            )


@lru_cache(maxsize=1024)
def transition(dt):
    """Exact flow for each delay. Axis order is delay, compartment, nutrient."""
    if not 0 < dt < np.inf:
        raise ValueError("Forward intervals only")
    rate = 2.0 / np.asarray(TAU)
    a = rate * dt
    q = np.exp(-a)
    flow = np.zeros((3, 3, 3))
    for j, s in enumerate((q, q * a, q * a * a * 0.5)):
        for k in range(3 - j):
            flow[:, j + k, k] = s
    e = gammainc(np.arange(1, 5)[None, :], a[:, None])
    addition = e[:, :3] / rate[:, None]
    # Fractions already released by the right boundary for a unit of
    # each initial store, and total released for a steady input of 1/min.
    old = e[:, 2::-1]
    new = dt * e[:, 2] - 3 * e[:, 3] / rate
    return flow, addition, old, new


@dataclass
class Memory:
    stores: np.ndarray
    released: np.ndarray
    delivered: np.ndarray

    @classmethod
    def empty(cls):
        return cls(np.zeros((3, 3, 3)), np.zeros((3, 3)), np.zeros(3))

    def step(self, dt, rate):
        flow, addition, old, new = transition(float(dt))
        self.released += np.einsum("bi,bin->bn", old, self.stores) + np.outer(new, rate)
        self.stores = flow @ self.stores + addition[:, :, None] * rate
        self.delivered += dt * rate

    def impulse(self, amount):
        self.stores[:, 0] += amount
        self.delivered += amount

    def vector(self):
        return self.stores[:, 2].ravel() * (exp(2) * 0.5)

    def balance(self):
        return self.stores.sum(axis=1) + self.released - self.delivered


def drive(actions, at=ENDPOINTS, *, audit=None):
    """Advance at changes of rate. There is no resampling of food into bins."""
    at = np.asarray(at, dtype=float)
    if (
        at.ndim != 1
        or not len(at)
        or not np.isfinite(at).all()
        or at[0] < 0
        or (np.diff(at) <= 0).any()
    ):
        raise ValueError("Use increasing nonnegative query times")
    boundaries = set(at)
    inputs = []
    points = {}
    for a in actions:
        if a.at > at[-1]:
            continue
        boundaries.add(a.at)
        amount = np.asarray(a.grams) / DOSE
        if not a.minutes:
            points.setdefault(a.at, np.zeros(3))[:] += amount
        else:
            end = a.at + a.minutes
            if end <= at[-1]:
                boundaries.add(end)
            inputs.append((a.at, end, amount / a.minutes))
    memory = Memory.empty()
    values = []
    last = 0.0
    for b in sorted(boundaries):
        if b > last:
            u = np.zeros(3)
            for lo, hi, rate in inputs:
                if lo <= last < hi:
                    u += rate
            memory.step(b - last, u)
        if b in points:
            memory.impulse(points[b])
        if audit is not None:
            audit(b, memory)
        if b == at[len(values)]:
            values.append(memory.vector())
        last = b
    return np.asarray(values)


def drift(history, minute, at=ENDPOINTS):
    x = np.asarray(history, dtype=float)
    if (
        x.shape != (24,)
        or np.isinf(x).any()
        or not np.isfinite(x[-1])
        or np.isfinite(x).sum() < 18
        or not isfinite(minute)
    ):
        raise ValueError("Incomplete premeal history")
    recent = np.nanmean(x[-3:])
    earlier = np.nanmean(x[:-3])
    a = 2 * np.pi * (minute % 1440) / 1440
    initial = np.array(
        [
            1.0,
            (x[-1] - 110) / 25,
            (x[-1] - recent) / 10,
            (recent - earlier) / 25,
            np.sin(a),
            np.cos(a),
        ]
    )
    t = np.asarray(at, dtype=float)
    return np.outer(-np.expm1(-t / 60), initial), np.outer(
        t / 15 * np.exp(1 - t / 15), initial
    )


def features(history, minute, actions, at=ENDPOINTS, *, audit=None):
    return np.concatenate(
        (*drift(history, minute, at), drive(actions, at, audit=audit)), axis=1
    )


def forecast(weights, history, minute, actions, at=ENDPOINTS):
    w = np.asarray(weights, dtype=float)
    if w.shape != (N,) or not np.isfinite(w).all():
        raise ValueError("Readout has 21 finite weights")
    x = features(history, minute, actions, at)
    return history[-1] + 25 * (x @ w)


def schedule(items, mode, reported=None):
    """Build comparisons on the same origin without consulting sensor targets."""
    if (
        not items
        or any(a.minutes != 15 for a in items)
        or list(items) != sorted(items, key=lambda i: i.at)
    ):
        raise ValueError("Expected ordered nominal intake records")
    if mode == "timed":
        return tuple(items)
    if mode == "first":
        return tuple(a for a in items if a.at == items[0].at)
    if mode == "none":
        return ()
    total = tuple(np.sum([a.grams for a in items], axis=0))
    if mode == "merged":
        return (Intake(items[0].at, 15.0, total),)
    if mode == "spread":
        return (Intake(items[0].at, items[-1].at + 15.0 - items[0].at, total),)
    if mode == "midpoint":
        return tuple(Intake(a.at + a.minutes * 0.5, 0.0, a.grams) for a in items)
    if (
        mode in ("reported", "reported_midpoint")
        and reported is not None
        and 5 <= reported <= 60
        and items[0].at == items[-1].at
    ):
        if mode == "reported":
            return (Intake(items[0].at, reported, total),)
        return (Intake(items[0].at + 0.5 * reported, 0.0, total),)
    raise ValueError("Unknown or unsupported timing control")
