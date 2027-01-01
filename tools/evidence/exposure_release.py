"""Split a fed oral input without changing availability, clearance or total mass.

The held portion is released at a constant rate into the same upstream
compartment. For an individual path, all downstream routes are common.
This is a hypothesis about a group curve, not an estimate of gastric
emptying in anyone. See EXPOSURE_RELEASE_PLAN.md for scope and selection.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from functools import lru_cache
from math import ceil, exp, log2

import numpy as np

from human_worldmodel.biology.regional import INPUT

from . import exposure_regional as regional
from . import exposure_reweight as w

FRACTIONS = (0.5, 0.75, 1.0)
DURATIONS = (1, 2, 3)
SPEEDS = (1, 2, 4, 6)
STATES = regional.STATES
VEIN = regional.INDEX["vein"]
URINE = regional.INDEX["urine"]
UPSTREAM = tuple(regional.INDEX[k] for k in INPUT)


def accelerated(p, speed):
    if type(speed) not in (int, float) or not 1 <= speed <= 6:
        raise ValueError("Unsupported release speed")
    return replace(p, transit=p.transit * speed, ka=p.ka * speed)


def step(p):
    """One hundredth of an hour, including an exact integral row.

    exp([[Q,0],[e_start,0]]t) has exp(Qt) in the upper left and
    integral_0^t e_start exp(Qu) du in its last row. Scaled Poisson
    series with nonnegative terms. No inversion of the singular Q.
    """
    n = len(STATES) + 1
    h = np.zeros((n, n))
    h[:-1, :-1] = regional.generator(p)
    h[-1, 0] = 1
    rate = max(1.0, -np.diag(h).min())
    depth = max(0, ceil(log2(0.02 * rate)))
    x = 0.01 * rate / (2**depth)
    identity = np.eye(n)
    jump = identity + h / rate
    acc = term = identity * exp(-x)
    for j in range(1, 18):
        term = (term @ jump) * (x / j)
        acc = acc + term
    for _ in range(depth):
        acc = acc @ acc
    return acc


def solve(p, times, events, durations=DURATIONS, pulse=False, *, limit=72):
    """Return immediate and fully held inputs separately (unit mass per event).

    Held but unreleased drug is included in the first state. A separate
    hold counter is reported as a subset of this mass. Repetition is at
    24 hours. The first sample belongs to the most recent event.
    """
    if type(events) is not int or events not in (1, 5):
        raise ValueError("Only the first or fifth event")
    if not durations or any(type(d) is not int or not 1 <= d <= 8 for d in durations):
        raise ValueError("Unsupported release durations")
    times = np.asarray(times, dtype=float)
    w.validate_clock(times, limit=limit)
    ticks = np.rint(times * 100).astype(int)
    dt = step(p)

    @lru_cache(None)
    def move(k):
        return np.linalg.matrix_power(dt, int(k))

    def forced(k, a):
        base = move(k)
        if a == 0:
            return base[0, :-1]
        if pulse:
            return move(max(0, k - a))[0, :-1]
        # After the end of release propagate the accumulated state.
        # Avoid subtracting two nearly identical long-time integrals.
        if k >= a:
            return (move(a)[-1, :-1] @ move(k - a)[:-1, :-1]) * (100.0 / a)
        part = base[-1, :-1] * (100.0 / a)
        part[0] += 1.0 - k / a
        return part

    cutoffs = (0, *(d * 100 for d in durations))
    totals = []
    for a in cutoffs:
        residue = np.zeros(len(STATES))
        if events > 1:
            day = forced(2400, a)
            for _ in range(1, events):
                residue = day + residue @ move(2400)[:-1, :-1]
        totals.append([forced(k, a) + residue @ move(k)[:-1, :-1] for k in ticks])
    amounts = np.array(totals)
    if amounts.min() < -1e-12 or abs(amounts.sum(axis=-1) - events).max() > 1e-7:
        raise ArithmeticError("Regional mass imbalance")
    hold = np.array(
        [np.zeros_like(times)]
        + [
            (times < d).astype(float) if pulse else np.maximum(0.0, 1 - times / d)
            for d in durations
        ]
    )
    return amounts, hold


@dataclass(frozen=True)
class Support:
    weights: np.ndarray
    plasma: np.ndarray
    parent: np.ndarray
    holding: np.ndarray
    area: np.ndarray
    fraction: np.ndarray
    duration: np.ndarray
    absorbed: np.ndarray
    upstream: np.ndarray
    events: int
    error: float
    clock: np.ndarray

    def forecast(self, mg, history):
        if type(mg) not in (float, int) or not 1 <= mg <= 50:
            raise ValueError("Only historical study range")
        probes = self.plasma[:, np.searchsorted(self.clock, w.CLOCK)] * mg
        # Pulse controls can have zero support before the lag. A positive
        # input rules these paths out exactly under a log observation model.
        possible = (probes[:, : len(history)] > 0).all(axis=1)
        if not possible.any():
            raise ValueError("No positive path for all supplied inputs")
        weights = np.zeros_like(self.weights)
        weights[possible] = w.update(self.weights[possible], probes[possible], history)
        low, high = w.quantiles(weights, self.plasma)
        return {
            "plasma": (weights @ self.plasma) * mg,
            "parent": (weights @ self.parent) * mg,
            "holding": (weights @ self.holding) * mg,
            "area": (weights @ self.area) * mg,
            "fraction": weights @ self.fraction,
            "duration": weights @ self.duration,
            "effective": 1 / (weights @ weights),
            "low": low * mg,
            "high": high * mg,
            "error": self.error * mg,
        }


@lru_cache(maxsize=8)
def bank(times, events=1, speed=4, mode="release", order=3):
    """Condition a common ensemble, with no timing or mass fit to a later sample."""
    if mode not in ("release", "pulse", "direct"):
        raise ValueError("Choose release, pulse or direct")
    return assemble(times, events, speed, mode, w.prior("fed", order))


def assemble(times, events, speed, mode, paths, *, limit=72):
    """Compose a distribution of positive paths with a shared release family."""
    t = np.asarray(times, dtype=float)
    w.validate_clock(t, limit=limit)
    clock = np.union1d(t, w.CLOCK)
    nodes = (
        [(0, 0.0, 0.0)]
        if mode == "direct"
        else [(i, d, f) for i, d in enumerate(DURATIONS, 1) for f in FRACTIONS]
    )
    weight = []
    plasma = []
    parent = []
    holding = []
    area = []
    fractions = []
    durations = []
    entry = []
    upstream = []
    residual = 0.0
    for _, v, prob in paths:
        p = accelerated(v, speed)
        a, held = solve(
            p,
            clock,
            events,
            (1,) if mode == "direct" else DURATIONS,
            pulse=mode == "pulse",
            limit=limit,
        )
        ratio = 1000.0 / p.capacity()["vein"]
        auc = p.disposition()["auc"]
        residual = max(residual, abs(a.sum(axis=-1) - events).max())
        for i, d, f in nodes:
            w0 = (1 - f) * a[0] + f * a[i]
            weight.append(prob / len(nodes))
            plasma.append(w0[:, VEIN] * ratio)
            parent.append(w0[:, URINE])
            holding.append(held[i] * f)
            area.append(auc)
            fractions.append(f)
            durations.append(d)
            entry.append(p.absorbed)
            upstream.append(w0[:, UPSTREAM].sum(axis=1))
    return Support(
        *map(
            np.array,
            (
                weight,
                plasma,
                parent,
                holding,
                area,
                fractions,
                durations,
                entry,
                upstream,
            ),
        ),
        events,
        residual,
        clock,
    )
