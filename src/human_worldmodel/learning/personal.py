"""Opt-in chronological learning on one local measurement journal.

One update per sensor, issue time and lead. Results are reconstructed only
from entries already present at each receipt, independently of later edits.
The correction is a separate readout. It does not mutate model weights,
measurements, issued forecasts or the physiological simulation.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from math import cos, log, pi, sin

import numpy as np

from .observer import CENTER, FOOD, SCALE
from .timeline import SIGNALS, STEP, Activity, Meal, _inputs

METHODS = ("fixed", "offset", "context", "action")
LEADS = (30, 60, 120)
PENALTY = 32
PROTOCOL = "e82f5a51d6ed88a961484f761a4fe3d283f84980"


@dataclass(frozen=True)
class Estimate:
    """Point and two nominal 90% half-widths in the signal's units."""

    point: float
    radius: float
    adjusted_radius: float


@dataclass(frozen=True)
class Reading:
    """One reconstruction. Prior counts only outcomes available at issue."""

    serial: int
    at: int
    end: int
    signal: str
    prior: int
    fixed: Estimate
    offset: Estimate
    context: Estimate
    action: Estimate
    measured: float | None = None
    received: int | None = None


class _Channel:
    """A single signal and lead. No sharing of statistics between streams."""

    def __init__(self, c):
        self.center = float(CENTER[c])
        self.scale = float(SCALE[c])
        self.inverse = [np.eye(k) / PENALTY for k in (1, 6, 11)]
        self.cross = np.zeros(11)
        self.width_cost = np.zeros(4)
        self.count = 0

    def predict(self, clock, mean, last, activity, point, radius):
        angle = (clock % 1440) * pi / 720
        x = np.array(
            [
                1.0,
                (mean - self.center) / self.scale,
                (last - mean) / self.scale,
                (point - last) / self.scale,
                sin(angle),
                cos(angle),
                *activity,
            ]
        ).clip(-2, 2)
        location = [float(point)]
        for mat in self.inverse:
            k = len(mat)
            change = float(x[:k] @ mat @ self.cross[:k])
            location.append(float(point + self.scale * min(1, max(-1, change))))
        factor = ((PENALTY + self.width_cost) / (PENALTY + self.count)).clip(0.5, 3)
        return x, tuple(
            Estimate(q, float(radius), float(radius * factor[i]))
            for i, q in enumerate(location)
        )

    def resolve(self, x, forecasts, y):
        # Recursive least squares. The target is always the uncorrected residual.
        z = min(2.0, max(-2.0, (y - forecasts[0].point) / self.scale))
        self.cross += x * z
        for inv in self.inverse:
            v = x[: len(inv)]
            u = inv @ v
            inv -= np.outer(u, u) / (1 + v @ u)
        for i, item in enumerate(forecasts):
            self.width_cost[i] += log(10) * abs(y - item.point) / item.radius
        self.count += 1


def _exposure(at, actions):
    result = np.zeros(5)
    for t in range(at - 30, at, STEP):
        grams, fractions = _inputs(actions, t)
        result[:3] += np.asarray(grams) / FOOD
        result[3] += sum(fractions[:-1]) / 6
        result[4] += fractions[-1] / 6
    return result


def _review(start, entries, archive):
    """Replay in actual receipt order, including multiple entries at one clock."""
    fits = {(c, lead): _Channel(c) for c in range(2) for lead in LEADS}
    used = set()
    readings = ({}, {})
    active = {}
    rows = []
    pending = {}
    serial = 0
    for at, kind, key, event in entries:
        if kind == "observe":
            end = event["end"]
            for c, label in enumerate(SIGNALS):
                value = event[label]
                if value is None:
                    continue
                readings[c][end] = value
                for i, model, x, p in pending.pop((c, end), ()):
                    model.resolve(x, p, value)
                    rows[i] = replace(rows[i], measured=value, received=at)
        elif kind == "meal":
            active[key] = Meal(**event)
        elif kind == "activity":
            active[key] = Activity(**event)
        elif kind == "remove":
            del active[key]
        elif kind == "issue":
            frozen = archive[serial]
            serial += 1
            if frozen.with_plan or "insufficient_sensor_history" in frozen.notes:
                continue
            activity = _exposure(at, active.values())
            for c, label in enumerate(SIGNALS):
                pairs = readings[c]
                last = pairs[at]
                values = [pairs[t] for t in range(at - 115, at + 1, STEP) if t in pairs]
                mean = sum(values) / len(values)
                for lead in LEADS:
                    ix = lead // STEP - 1
                    if ix >= len(frozen.points) or (at, c, lead) in used:
                        continue
                    used.add((at, c, lead))
                    pred = frozen.points[ix]
                    model = fits[c, lead]
                    x, p = model.predict(
                        start + at,
                        mean,
                        last,
                        activity,
                        getattr(pred, label),
                        getattr(pred, label + "_radius"),
                    )
                    refs = pending.setdefault((c, pred.end), [])
                    refs.append((len(rows), model, x, p))
                    rows.append(Reading(serial, at, pred.end, label, model.count, *p))
    return tuple(rows)
