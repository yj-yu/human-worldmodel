"""Infer a guided-walk state from a right-closed, 30 s, 100 Hz control history.

The caller aligns simultaneous bilateral step rate and signed auditory
guidance samples. For the lab layout include the per-sample valid flag.
No belt, accelerometer or future samples are needed. See docs/58-guidance.md.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass, replace
from hashlib import sha256
from math import cos, exp, hypot, log, sin, tau
from pathlib import Path
from statistics import fmean, median

from .rhythm import Motion, Pair, WalkingRhythm, _check, _finite

_PIN = "ba16813280000234983d73c65a60d729656e784b69b543eaafe5c4d94e1fa88e"


def _coefficients():
    raw = Path(__file__).with_name("rhythm_cadence.json").read_bytes()
    if sha256(raw).hexdigest() != _PIN:
        raise ValueError("Check the guidance version")
    return tuple(json.loads(raw)["coefficients"])


_COEFFICIENTS = _coefficients()


@dataclass(frozen=True)
class Guidance:
    """The last command, normalized cue, and steps/min over the past 3 and 30 s."""

    steps: float
    cue: Pair
    current: float
    trailing: float

    @classmethod
    def observe(
        cls,
        steps: float,
        hz: Sequence[float],
        signal: Sequence[float],
        *,
        active: Sequence[bool] | None = None,
    ) -> Guidance:
        """Timestamps relative to the issue are -29.99, -29.98, …, 0 s."""
        _check(steps, 3, 8, "steps")
        if (
            len(hz) != 3000
            or len(signal) != 3000
            or (active is not None and len(active) != 3000)
        ):
            raise ValueError("history")
        if not (all(_finite(v) for v in hz) and all(_finite(v) for v in signal)):
            raise ValueError("samples")
        valid = [
            v > 0 and (active is None or bool(active[i])) for i, v in enumerate(hz)
        ]
        if not valid[-1] or sum(valid[-300:]) < 270 or sum(valid) < 2700:
            raise ValueError("missing")
        rate = median(hz[-300:])
        prior = fmean(v for i, v in enumerate(hz) if valid[i])
        f = rate / steps
        _check(f, 0.1, 1, "frequency")
        cc = cs = ss = yc = ys = 0.0
        for k in range(-49, 1):
            theta = tau * f * k / 100
            c, s = cos(theta), sin(theta)
            value = signal[k - 1]
            cc += c * c
            cs += c * s
            ss += s * s
            yc += value * c
            ys += value * s
        det = cc * ss - cs * cs
        a, b = (ss * yc - cs * ys) / det, (cc * ys - cs * yc) / det
        size = hypot(a, b)
        if not _finite(size) or size < 0.1:
            raise ValueError("phase")
        return cls(steps, (a / size, b / size), rate * 60, prior * 60)

    def fitted(self, issue_s: int, unpaced: float) -> float:
        """24 s rate estimate. Requires a separate measured unpaced cadence."""
        if issue_s not in (120, 144, 168, 192, 216):
            raise ValueError("issue_s")
        _check(unpaced, 60, 150, "unpaced")
        x = (
            1.0,
            log(self.current / self.trailing) / 0.04,
            log(unpaced / self.trailing) / 0.04,
            log(self.trailing / 102) / 0.1,
            log(self.steps / 5) / 0.5,
            (issue_s - 168) / 48,
        )
        return self.trailing * exp(
            sum(a * b for a, b in zip(x, _COEFFICIENTS, strict=True))
        )

    def start(
        self, walk: WalkingRhythm, *, cadence: float | None = None
    ) -> tuple[WalkingRhythm, Motion]:
        """Return a new controller and state. Keep the original free averages."""
        guided = replace(
            walk, guided_cadence=self.current if cadence is None else cadence
        )
        return guided, guided.initial(self.steps, cue=self.cue)
