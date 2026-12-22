"""Continuous guided-walk model. See docs/57-rhythm.md for scope.

The input unit is individual steps, two per stride. Predictions are steady
walk averages. The optional animation readout assumes cue-locked breathing.
It does not turn the belt into a calibrated air-volume measurement.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from hashlib import sha256
from math import atan2, cos, exp, hypot, isfinite, log, sin, tau
from pathlib import Path

_PIN = "25d7740227878a449e698ea5d86a8b16eab8c76b2f543ee426e37be91fab4cc5"


def _read():
    raw = Path(__file__).with_name("rhythm_weights.json").read_bytes()
    if sha256(raw).hexdigest() != _PIN:
        raise ValueError("Check the walking model version")
    return json.loads(raw)


_WEIGHTS = _read()
VERSION = _WEIGHTS["version"]
_CHANNELS = _WEIGHTS["channels"]
_PHASE = _WEIGHTS["phase"]
Pair = tuple[float, float]


def _finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and isfinite(x)


def _check(x, low, high, key):
    if not _finite(x) or not low <= x <= high:
        raise ValueError(key)


@dataclass(frozen=True)
class Averages:
    """Breaths/min, ventilation L/min, VO2 mL/kg/min and optional pulse bpm."""

    breaths: float
    ventilation: float
    oxygen: float
    pulse: float | None = None

    def __post_init__(self):
        for i, v in enumerate(self.signals()):
            if i == 3 and v is None:
                continue
            if not _finite(v) or v <= 0:
                raise ValueError(_CHANNELS[i])

    def signals(self):
        return self.breaths, self.ventilation, self.oxygen, self.pulse

    @property
    def litres_per_breath(self):
        """Ratio of averages on the same time interval."""
        return self.ventilation / self.breaths

    def transfer(self, steps: float, *, previous: float | None = None) -> Averages:
        """Use a prior 4-step measurement, or a previous measured bout."""
        _check(steps, 3 if previous is not None else 5, 8, "steps")
        if previous is not None:
            _check(previous, 3, 8, "previous")
        slope = _WEIGHTS["slopes"]["fixed" if previous is None else "successive"]
        x = log(steps / (previous or 4))
        return Averages(
            *(
                a * exp(x * slope[j]) if a is not None else None
                for j, a in enumerate(self.signals())
            )
        )


def _target(cue: Pair, hz: float) -> Pair:
    a, b, u, v = _PHASE["coefficients"]
    s, d = cue
    a += u * (hz - 0.35) / 0.2
    b += v * (hz - 0.35) / 0.2
    return a * s + b * d, a * d - b * s


def _rotate(x: Pair, turn: float) -> Pair:
    c, s = cos(turn), sin(turn)
    return x[0] * c + x[1] * s, x[1] * c - x[0] * s


@dataclass(frozen=True)
class Motion:
    """Immutable state for branching. Chest and cue are in quadrature."""

    cue: Pair
    chest: Pair
    depth_ml: float
    step_count: float = 0
    seconds: float = 0
    beat_count: float | None = None

    @property
    def phase(self):
        return (atan2(self.chest[1], -self.chest[0]) / tau) % 1

    @property
    def volume_ml(self):
        """Visual expansion above minimum, with a 3 s response to depth changes."""
        return self.depth_ml * (1 + self.chest[0] / hypot(*self.chest)) / 2


@dataclass(frozen=True)
class WalkingRhythm:
    """Free walking averages and steps per minute before a cue is given."""

    free: Averages
    cadence: float
    guided_cadence: float | None = None

    def __post_init__(self):
        if not isinstance(self.free, Averages):
            raise TypeError("free")
        _check(self.cadence, 60, 150, "cadence")
        if self.guided_cadence is not None:
            _check(self.guided_cadence, 60, 150, "guided_cadence")

    @property
    def motion_cadence(self):
        """Use a measured or forecast step rate only for motion."""
        return self.cadence if self.guided_cadence is None else self.guided_cadence

    def forecast(
        self, steps: float, *, method: str = "command", early: Averages | None = None
    ) -> Averages:
        """Estimate seconds 120–240. Update requires seconds 60–120 of that bout."""
        _check(steps, 3, 8, "steps")
        if method not in ("command", "update", "context") or (
            (method == "update") != (early is not None)
        ):
            raise ValueError("Give early measurements only for update")
        if early is not None and not isinstance(early, Averages):
            raise TypeError("early")
        b = self.free.breaths
        x = [1.0, log(b / 20), log(self.free.ventilation / 20), log(self.cadence / 100)]
        if method != "context":
            x.extend([log(steps / 5), abs(log(self.cadence / (steps * b)))])
        output = []
        for j, (a, weights) in enumerate(
            zip(self.free.signals(), _WEIGHTS["fit"][method], strict=True)
        ):
            if a is None or (early and early.signals()[j] is None):
                output.append(None)
                continue
            values = x if early is None else [*x, log(early.signals()[j] / a)]
            output.append(
                a * exp(sum(v * w for v, w in zip(values, weights, strict=True)))
            )
        return Averages(*output)

    def frequency(self, steps: float) -> float:
        _check(steps, 3, 8, "steps")
        return self.motion_cadence / (steps * 60)

    def outside(self, steps: float) -> tuple[str, ...]:
        """Free inputs outside a marginal study range. Empty does not mean validated."""
        values = dict(zip(_CHANNELS, self.free.signals(), strict=True))
        values.update(
            cadence=self.cadence,
            frequency=self.frequency(steps),
            v=self.free.litres_per_breath,
        )
        return tuple(
            k for k, v in values.items() if v is not None and not _inside(k, v)
        )

    def initial(self, steps: float, *, cue: Pair | None = None) -> Motion:
        """Start in guided equilibrium at a given phase or a synthetic minimum."""
        hz = self.frequency(steps)
        x, y = _target((1.0, 0.0), hz)
        radius = hypot(x, y)
        avg = self.forecast(steps)
        if cue is None:
            cue = (-x / radius, y / radius)
            chest = (-radius, 0.0)
        else:
            if (
                not isinstance(cue, tuple)
                or len(cue) != 2
                or not all(_finite(v) for v in cue)
                or abs(hypot(*cue) - 1) > 1e-6
            ):
                raise ValueError("cue")
            chest = _target(cue, hz)
        return Motion(
            cue,
            chest,
            1000 * avg.ventilation / (60 * hz),
            beat_count=None if avg.pulse is None else 0.0,
        )

    def advance(self, state: Motion, steps: float, seconds: float) -> Motion:
        """Keep the existing state at the command boundary. No frame stepping."""
        if not _finite(seconds) or seconds < 0:
            raise ValueError("seconds")
        hz = self.frequency(steps)
        avg = self.forecast(steps)
        turn = tau * hz * seconds
        keep = exp(-seconds * _PHASE["decay"])
        a, b = state.chest
        p, q = _target(state.cue, hz)
        chest = (keep * a + (1 - keep) * p, keep * b + (1 - keep) * q)
        target = 1000 * avg.ventilation / (60 * hz)
        beat = (
            None
            if avg.pulse is None or state.beat_count is None
            else state.beat_count + seconds * avg.pulse / 60
        )
        return Motion(
            _rotate(state.cue, turn),
            _rotate(chest, turn),
            target + (state.depth_ml - target) * exp(-seconds / 3),
            state.step_count + self.motion_cadence * seconds / 60,
            state.seconds + seconds,
            beat,
        )


def _inside(key, value):
    lo, hi = _WEIGHTS["ranges"][key]
    return lo <= value <= hi
