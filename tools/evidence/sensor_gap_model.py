"""Estimate conditional agreement of a capillary meter and a flash monitor.

A future observation is reserved exclusively for the alignment sensitivity.
The device discrepancy cannot identify a compartment's equilibration time.
See SENSOR_GAP_PLAN.md for the frozen design.
"""

from __future__ import annotations

from dataclasses import dataclass, fields

import numpy as np

PLAN = "01133453b461a1a22d08c88d1f90be68f0cf4853"
DELAYS = (15, 30, 60)
TERMS = ("intercept", "level", "fixed")
METHODS = ("raw", "derivative", *TERMS, "simple", "updated")


@dataclass(frozen=True)
class Visit:
    person: int
    record: int
    time: np.ndarray
    sensor: np.ndarray
    previous: np.ndarray
    meter: np.ndarray
    following: np.ndarray


@dataclass(frozen=True)
class Panel:
    person: np.ndarray
    record: np.ndarray
    time: np.ndarray
    sensor: np.ndarray
    previous: np.ndarray
    meter: np.ndarray
    following: np.ndarray

    @property
    def rate(self):
        return (self.sensor - self.previous) / 15

    @property
    def difference(self):
        return self.meter - self.sensor

    def take(self, mask):
        return Panel(*(getattr(self, f.name)[mask] for f in fields(self)))


def concat(visits):
    if not visits or len({v.record for v in visits}) != len(visits):
        raise ValueError("Expected separate visits with complete pairs")
    for v in visits:
        if not len(v.time) or not np.all(np.diff(v.time) > 0):
            raise ValueError("Non-increasing visit clock")
        for x in (v.sensor, v.previous, v.meter):
            if x.shape != v.time.shape or not np.all(np.isfinite(x)):
                raise ValueError("Invalid measurement array")

    def column(key):
        return np.concatenate(
            [
                np.full(len(v.time), getattr(v, key))
                if key in ("person", "record")
                else getattr(v, key)
                for v in visits
            ]
        )

    return Panel(*(column(f.name) for f in fields(Panel)))


def features(sensor, previous):
    return np.column_stack(
        (
            np.ones_like(sensor),
            np.clip((sensor - 140) / 80, -3, 3),
            np.clip((sensor - previous) / 15, -4, 4),
        )
    )


def weight(person):
    who, indices, n = np.unique(person, return_inverse=True, return_counts=True)
    if not len(who):
        raise ValueError("Empty training sample")
    return 1 / (len(who) * n[indices])


def fit(train):
    x = features(train.sensor, train.previous)
    w = weight(train.person)
    y = train.difference
    result = {}
    for d, key in enumerate(TERMS, 1):
        design = x[:, :d]
        beta = np.zeros(d)
        ridge = np.diag([0.0] + [0.01] * (d - 1))
        for _ in range(40):
            residual = y - design @ beta
            weights = w * (15 / np.maximum(15, np.abs(residual)))
            xtw = design.T * weights
            beta = np.linalg.solve(xtw @ design + ridge, xtw @ y)
        result[key] = beta.tolist()
    return result


def estimates(sensor, previous, coefficients):
    x = features(sensor, previous)
    out = {
        "raw": np.zeros_like(sensor, dtype=float),
        "derivative": 9.7 * (sensor - previous) / 15,
    }
    for d, key in enumerate(TERMS, 1):
        beta = np.asarray(coefficients[key])
        if beta.shape != (d,) or not np.isfinite(beta).all():
            raise ValueError("Invalid coefficients")
        out[key] = x[:, :d] @ beta
    return out


def crossfit(data):
    if len(np.unique(data.person)) < 2:
        raise ValueError("At least two people required")
    out = {}
    for person in np.unique(data.person):
        held = data.person == person
        coefficients = fit(data.take(~held))
        for key, v in estimates(
            data.sensor[held], data.previous[held], coefficients
        ).items():
            out.setdefault(key, np.empty(len(held)))[held] = v
    return out


def replay(data, frozen, delay=30):
    """Only score past residuals whose meter reading would already be available."""
    if delay not in DELAYS:
        raise ValueError("Invalid delivery delay")
    predicted = dict(frozen)
    n = np.zeros(len(data.time), int)
    for revised, base in (("simple", "raw"), ("updated", "fixed")):
        prediction = frozen[base]
        shifted = prediction.copy()
        for record in np.unique(data.record):
            mask = data.record == record
            clock = data.time[mask]
            if not np.all(np.diff(clock) > 0) or np.unique(data.person[mask]).size != 1:
                raise ValueError("Unordered checks or mixed recording")
            known = np.searchsorted(clock + delay, clock, side="right")
            residual = np.clip(data.difference[mask] - prediction[mask], -60, 60)
            total = np.r_[0, np.cumsum(residual)]
            shifted[mask] += total[known] / (known + 4)
            n[mask] = known
        predicted[revised] = shifted
    return predicted, n
