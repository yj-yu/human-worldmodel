"""Constrained urinary glucose loss at a prescribed plasma glucose.

Effective recovery bends gradually around a concentration threshold.
Conditional scenarios only. This is not a measured tubule parameter,
a glucose regulator, or an individual treatment prediction.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from .exposure import GlucoseLoss, _check


def _soft(x: float) -> float:
    return max(x, 0.0) + math.log1p(math.exp(-abs(x)))


def loss_concentration(glucose: float, threshold: float, width: float) -> float:
    """Glucose lost per dL filtrate in mg, bounded by the input glucose."""
    _check(glucose, 0, 1000, "glucose")
    _check(threshold, -1e6, 1e6, "threshold")
    _check(width, 1e-9, 1e6, "width")
    # Avoid subtracting two large softplus terms when recovery is low.
    if threshold < 0:
        recovered = width * (
            _soft(threshold / width) - _soft((threshold - glucose) / width)
        )
        return min(glucose, max(0.0, glucose - recovered))
    return min(
        glucose,
        max(
            0.0,
            width * (_soft((glucose - threshold) / width) - _soft(-threshold / width)),
        ),
    )


@dataclass(frozen=True)
class GlucoseTransport:
    """A threshold shift preserving the reference response at each concentration.

    Concentrations in mg/dL except drug in ng/mL. Reference loss in mg
    per dL filtered. Require a subthreshold reference with a small strictly
    positive background. The inferred width and threshold are hypotheses.
    """

    response: GlucoseLoss
    threshold: float
    reference: float
    background: float
    width: float = field(init=False)

    def __post_init__(self):
        if not isinstance(self.response, GlucoseLoss):
            raise TypeError("Missing response")
        _check(self.reference, 1.0, 500.0, "reference glucose")
        _check(self.threshold, self.reference, 1000.0, "threshold")
        _check(self.background, 1e-6, self.reference * 0.49, "background")
        low, high = 1e-9, 1e6
        for _ in range(85):
            mid = (low + high) / 2
            if (
                loss_concentration(self.reference, self.threshold, mid)
                < self.background
            ):
                low = mid
            else:
                high = mid
        object.__setattr__(self, "width", (low + high) / 2)

    def shifted(self, plasma: float) -> float:
        """Invert the smooth loss at the reference glucose."""
        return self.for_fraction(self.response.fraction(plasma))

    def for_fraction(self, h: float) -> float:
        """Effective threshold for a specified fractional reduction."""
        _check(h, 0.0, 1.0, "effective inhibition")
        h = min(h, math.nextafter(1.0, 0.0))
        if not h:
            return self.threshold
        s = self.width
        recovery = (self.reference - self.background) * (1 - h)
        lost = self.reference - recovery
        return recovery + s * (
            math.log(-math.expm1(-recovery / s)) - math.log(-math.expm1(-lost / s))
        )

    def glucose(
        self, plasma: float, glucose: float, filtration: float
    ) -> dict[str, float]:
        """Glucose mass rates in g/h for absolute filtration in mL/min."""
        _check(filtration, 0.0, 300.0, "absolute filtration")
        factor = filtration * 0.0006
        basal = loss_concentration(glucose, self.threshold, self.width) * factor
        filtered = glucose * factor
        total = loss_concentration(glucose, self.shifted(plasma), self.width) * factor
        return {
            "filtered": filtered,
            "additional": total - basal,
            "excreted": total,
            "recovered": filtered - total,
        }


def graded_recovery(
    untreated: float, reference: float, inhibited: float, power: float
) -> float:
    """Recovered mg per dL filtered at a given effective inhibition.

    Match the specified fractional reduction at the reference. The
    derivative with respect to untreated recovery stays in [0, 1].
    A smooth hypothesis about remaining transport capacity, without
    identifying specific transporters or nephron populations.
    """
    _check(untreated, 0.0, 1000.0, "untreated recovery")
    _check(reference, 1e-9, 1000.0, "reference recovery")
    _check(inhibited, 0.0, 1.0, "effective inhibition")
    _check(power, 0.0, 4.0, "curvature")
    if not inhibited or not untreated:
        return untreated
    if inhibited == 1.0:
        return 0.0
    if not power or untreated == reference:
        return untreated * (1.0 - inhibited)
    u = -math.log1p(-inhibited)
    weight = math.expm1(power * u)
    log_factor = math.log1p(weight * (untreated / reference) ** power) / power
    return untreated * math.exp(-log_factor)


@dataclass(frozen=True)
class GradedRecovery:
    """Smooth load dependence while preserving the healthy response."""

    model: GlucoseTransport
    power: float

    def __post_init__(self):
        if not isinstance(self.model, GlucoseTransport):
            raise TypeError("Expected glucose transport")
        _check(self.power, 0.0, 4.0, "curvature")

    def glucose(
        self, plasma: float, glucose: float, filtration: float
    ) -> dict[str, float]:
        _check(filtration, 0.0, 300.0, "absolute filtration")
        p = self.model
        untreated = glucose - loss_concentration(glucose, p.threshold, p.width)
        recovered = graded_recovery(
            untreated,
            p.reference - p.background,
            p.response.fraction(plasma),
            self.power,
        )
        scale = filtration * 0.0006
        return {
            "filtered": glucose * scale,
            "additional": (untreated - recovered) * scale,
            "excreted": (glucose - recovered) * scale,
            "recovered": recovered * scale,
        }
