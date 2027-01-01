"""Conservative linear flows for research pharmacokinetics.

Rows denote an initial location, columns a destination. Rates are in
inverse hours. Include permanent sinks as states with no outward routes.
The exact transition is a Poisson mixture of discrete jumps. Evaluate
a short step with a small tail, then double its duration as needed.
Pure Python reference path for arbitrary rate coincidences.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .exposure import OralPK, _check


def _product(left, right):
    n = len(left)
    out = []
    for row in left:
        y = [0.0] * n
        for p, step in zip(row, right, strict=True):
            if p:
                for j, value in enumerate(step):
                    y[j] += p * value
        out.append(y)
    return out


def _unit_rows(matrix):
    # Discarded Poisson tail and rounding must not amplify at each doubling.
    for row in matrix:
        scale = 1.0 / math.fsum(row)
        for j in range(len(row)):
            row[j] *= scale
    return matrix


@dataclass(frozen=True)
class Flow:
    size: int
    routes: tuple[tuple[int, int, float], ...]

    def __post_init__(self):
        if type(self.size) is not int or not 2 <= self.size <= 64:
            raise ValueError("Invalid compartment count")
        object.__setattr__(self, "routes", tuple(tuple(v) for v in self.routes))
        for i, j, rate in self.routes:
            if i == j or any(
                type(k) is not int or not 0 <= k < self.size for k in (i, j)
            ):
                raise ValueError("Invalid route")
            _check(rate, 0.0, 1e8, "rate")

    def transition(self, hour: float):
        _check(hour, 0.0, 1e5, "time")
        n = self.size
        jump = [[0.0] * n for _ in range(n)]
        for i, j, k in self.routes:
            jump[i][j] += k
        rates = [math.fsum(row) for row in jump]
        limit = max(rates)
        identity = [[float(i == j) for j in range(n)] for i in range(n)]
        if not (limit and hour):
            return identity
        for i, row in enumerate(jump):
            for j in range(n):
                row[j] /= limit
            row[i] = 1.0 - rates[i] / limit

        # exp(-mu) cancels at normalization. With mu <= 1 the omitted
        # relative mass after m terms is bounded by e*mu^(m+1)/(m+1)!.
        mu = hour * limit
        halves = 0
        while mu > 1.0:
            mu *= 0.5
            halves += 1
        power = identity
        total = [row.copy() for row in identity]
        weight = 1.0
        for order in range(1, 21):
            weight *= mu / order
            if weight < 1e-19:
                break
            power = _product(power, jump)
            for dst, src in zip(total, power, strict=True):
                for j, element in enumerate(src):
                    dst[j] += weight * element
        _unit_rows(total)
        for _ in range(halves):
            total = _unit_rows(_product(total, total))
        return total


@dataclass(frozen=True)
class TransitPK(OralPK):
    """Two identical transfer steps before the absorption compartment.

    Their residence times sum to an Erlang(2, transit) distribution. The
    apparent volumes, AUC convention, and four-part summary match OralPK.
    """

    transit: float = 5.0

    def __post_init__(self):
        super().__post_init__()
        _check(self.transit, 0.01, 600.0, "transit rate")

    @property
    def terminal_half_life(self):
        return max(super().terminal_half_life, math.log(2.0) / self.transit)

    def flow(self):
        return Flow(
            6,
            (
                (0, 1, self.transit),
                (1, 2, self.transit),
                (2, 3, self.ka),
                (3, 4, self.exchange / self.central),
                (4, 3, self.exchange / self.peripheral if self.exchange else 0.0),
                (3, 5, self.clearance / self.central),
            ),
        )

    def stages(self, hour: float):
        _check(hour, 0.0, 1e5, "time")
        return tuple(self.flow().transition(max(0.0, hour - self.lag))[0])

    def parts(self, hour: float):
        first, second, depot, central, peripheral, loss = self.stages(hour)
        return first + second + depot, central, peripheral, loss
