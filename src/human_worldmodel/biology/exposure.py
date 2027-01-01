"""Oral parent kinetics and a bounded glucose-loss response for research.

All systemic volumes and clearances are apparent (V/F, CL/F). Absolute F
is a scenario parameter, not identified from oral plasma concentrations.
Blood-space subdivisions describe a concentration sample, not extra doses.
No treatment choice, titration, patient prediction or interaction advice.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace


def _check(value: float, minimum: float, maximum: float, name: str) -> None:
    if (
        isinstance(value, bool)
        or not isinstance(value, (float, int))
        or not math.isfinite(value)
        or not minimum <= value <= maximum
    ):
        raise ValueError(f"Invalid {name}")


@dataclass(frozen=True)
class OralPK:
    """Apparent linear volumes (L), clearances (L/h), input (1/h) and lag (h).

    Set both peripheral volume and exchange to zero for one compartment.
    """

    ka: float
    lag: float
    central: float
    clearance: float
    peripheral: float = 0.0
    exchange: float = 0.0

    def __post_init__(self):
        for key, lo, hi in (
            ("ka", 0.01, 60.0),
            ("lag", 0.0, 8.0),
            ("central", 1.0, 500.0),
            ("clearance", 0.01, 300.0),
            ("peripheral", 0.0, 2000.0),
            ("exchange", 0.0, 1000.0),
        ):
            _check(getattr(self, key), lo, hi, key)
        if bool(self.peripheral) != bool(self.exchange):
            raise ValueError("Specify both exchange and peripheral volume")
        if self.peripheral and (self.peripheral < 0.1 or self.exchange < 0.001):
            raise ValueError("Degenerate exchange parameters")

    def modes(self) -> tuple[float, float, float, float]:
        """Fast, slow, weight on fast, peripheral difference weight."""
        e = self.clearance / self.central
        if not self.exchange:
            return e, e, 1.0, 0.0
        f = self.exchange / self.central
        b = self.exchange / self.peripheral
        # The positive root formula for the fast mode and the product
        # of roots for the slow mode avoid a small subtraction.
        d = math.hypot(e + f - b, 2 * math.sqrt(f * b))
        alpha = (e + f + b + d) / 2
        beta = e * b / alpha
        return alpha, beta, (alpha - b) / d, f / d

    @property
    def terminal_half_life(self) -> float:
        """Tail including slow oral input in the flip-flop case."""
        return math.log(2) / min(self.ka, self.modes()[1])

    def parts(self, hour: float) -> tuple[float, float, float, float]:
        """Fractions in depot, central, peripheral and removed, on an F=1 scale."""
        _check(hour, 0.0, 1e5, "time")
        t = hour - self.lag
        if t <= 0:
            return 1.0, 0.0, 0.0, 0.0
        depot = math.exp(-self.ka * t)

        def absorbed(k):
            # Convolve the exponential depot and disposition, including
            # exactly coincident rates, without subtracting near-equal terms.
            d = abs(self.ka - k)
            span = -math.expm1(-d * t) / d if d else t
            return self.ka * math.exp(-min(self.ka, k) * t) * span

        a, b, w, v = self.modes()
        x = absorbed(a)
        y = absorbed(b) if v else x
        central = w * x + (1.0 - w) * y
        peripheral = v * (y - x)
        lost = -math.expm1(-self.ka * t) - central - peripheral
        if min(depot, central, peripheral, lost) < -1e-10:
            raise ArithmeticError("Negative drug amount")
        return depot, central, max(peripheral, 0.0), max(lost, 0.0)

    def concentration(self, hour: float, dose_mg: float) -> float:
        """Total plasma ng/mL."""
        _check(dose_mg, 0.0, 5000.0, "input mass")
        return dose_mg * 1000.0 * self.parts(hour)[1] / self.central

    def peak(self, period: float = 24.0, doses: int = 1) -> tuple[float, float]:
        """Peak time and total plasma concentration per mg after the last event.

        Equal doses one period apart. The interval includes the residual
        at its start and ends immediately before the next administration.
        """
        if type(doses) is not int or not 1 <= doses <= 60:
            raise ValueError("Invalid event count")
        _check(period, max(0.25, self.lag + 1.0e-5), 168.0, "period")

        def value(t):
            return sum(self.concentration(t + j * period, 1.0) for j in range(doses))

        low, high = self.lag, period
        for _ in range(65):
            a = (2 * low + high) / 3
            b = (low + 2 * high) / 3
            if value(a) < value(b):
                low = a
            else:
                high = b
        mid = (low + high) * 0.5
        return max(
            ((t, value(t)) for t in (0.0, mid, period)), key=lambda pair: pair[1]
        )

    def interval_auc(self, period: float = 24.0, doses: int = 1) -> float:
        """ng h/mL per mg in the last full interval by mass conservation."""
        if type(doses) is not int or not 1 <= doses <= 60:
            raise ValueError("Invalid event count")
        _check(period, 0.25, 168.0, "period")
        # Under superposition the consecutive integrals telescope.
        return 1000.0 * self.parts(period * doses)[3] / self.clearance


@dataclass(frozen=True)
class Blood:
    """Sample-level assumptions. rbc_share is a fraction of whole-blood mass
    at the reference haematocrit, never a blood/plasma concentration ratio.
    """

    unbound: float
    rbc_share: float
    reference_hct: float = 0.45

    def __post_init__(self):
        _check(self.unbound, 0.0, 1.0, "unbound fraction")
        _check(self.rbc_share, 0.0, 0.99, "red-cell share")
        _check(self.reference_hct, 0.1, 0.8, "reference haematocrit")

    @property
    def cell_ratio(self):
        return (
            self.rbc_share
            / (1 - self.rbc_share)
            * (1 - self.reference_hct)
            / self.reference_hct
        )

    def sample(self, plasma: float, hct: float = 0.45) -> dict[str, float]:
        """ng/mL in each phase. Contributions are per mL whole blood."""
        _check(plasma, 0.0, 1e8, "plasma concentration")
        _check(hct, 0.1, 0.8, "haematocrit")
        cells = plasma * self.cell_ratio
        return {
            "plasma": plasma,
            "free": plasma * self.unbound,
            "bound": plasma * (1 - self.unbound),
            "cells": cells,
            "whole": plasma * (1 - hct) + cells * hct,
            "plasma_contribution": plasma * (1 - hct),
            "cell_contribution": cells * hct,
        }


@dataclass(frozen=True)
class Disposition:
    """Separate change in systemic input, absolute F and parent recovery.

    urine_fraction is the share of the systemic clearance for unchanged
    parent. Other removal is unallocated. It need not all be hepatic.
    """

    pk: OralPK
    availability: float
    urine_fraction: float
    extent: float = 1.0

    def __post_init__(self):
        _check(self.availability, 0.01, 1.0, "reference availability")
        _check(self.urine_fraction, 0.0, 1.0, "fraction removed in urine")
        _check(self.extent, 0.0, 1.0 / self.availability + 1e-12, "relative oral input")

    def ledger(self, hour: float, dose_mg: float) -> dict[str, float]:
        """Conserved mass ledger in mg. Plasma and AUC are separate observables."""
        _check(dose_mg, 0.0, 5000.0, "input mass")
        depot, c, t, lost = self.pk.parts(hour)
        f = min(1.0, self.availability * self.extent)
        available = dose_mg * f
        total = available * lost
        return {
            "depot": dose_mg * depot,
            "central": available * c,
            "peripheral": available * t,
            "presystemic": dose_mg * (1.0 - depot) * (1.0 - f),
            "urine_parent": total * self.urine_fraction,
            "other_loss": total * (1.0 - self.urine_fraction),
        }

    def change_clearance(self, renal: float = 1.0, other: float = 1.0) -> Disposition:
        """Relative changes in two parallel elimination paths."""
        _check(renal, 0.0, 10.0, "relative renal clearance")
        _check(other, 0.0, 10.0, "relative other clearance")
        r = self.urine_fraction * renal
        k = r + (1.0 - self.urine_fraction) * other
        if k <= 0:
            raise ValueError("Positive total clearance required")
        return replace(
            self,
            pk=replace(self.pk, clearance=self.pk.clearance * k),
            urine_fraction=r / k,
        )


@dataclass(frozen=True)
class GlucoseLoss:
    """Effective fraction of otherwise recoverable glucose lost (dimensionless).

    Calibration is for the reference filtered load in healthy groups.
    Applying the formula to changed filtration or glycaemia is a scenario.
    """

    ceiling: float
    ec50: float
    hill: float

    def __post_init__(self):
        _check(self.ceiling, 0.0, 1.0, "response ceiling")
        _check(self.ec50, 0.0001, 1e6, "effective half concentration in ng/mL")
        _check(self.hill, 0.1, 6.0, "Hill shape")

    def fraction(self, plasma: float) -> float:
        _check(plasma, 0.0, 1e8, "total plasma concentration")
        if not plasma:
            return 0.0
        x = (plasma / self.ec50) ** self.hill
        return self.ceiling * x / (1 + x)

    def glucose(
        self, plasma: float, glucose: float, filtration: float, baseline: float = 0.0
    ) -> dict[str, float]:
        """Mass rates in g/h, glucose in mg/dL, *absolute* filtration in mL/min."""
        _check(glucose, 0.0, 1000.0, "blood glucose")
        _check(filtration, 0.0, 300.0, "absolute filtration")
        filtered = glucose * filtration * 0.0006
        _check(baseline, 0.0, filtered, "baseline glucose loss")
        additional = (filtered - baseline) * self.fraction(plasma)
        return {
            "filtered": filtered,
            "additional": additional,
            "excreted": baseline + additional,
            "recovered": filtered - baseline - additional,
        }
