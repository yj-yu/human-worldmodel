"""Standalone exact checks for the six renal history LP certificates.

Uses only Python's standard library. Reads the decimal graph coordinates
and sparse multipliers as fractions. Does not import the fitter or NumPy.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from fractions import Fraction as Q
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).parent
MOLAR = Q(180156, 1000)


def read(file):
    return json.loads((HERE / file).read_bytes(), parse_float=Q)


def line(ticks, through_zero=False):
    unit = [Q(v) for v in ticks[0]]
    pix = [Q(v) for v in ticks[1]]
    if through_zero:
        u, p = unit[0], pix[0]
        if u:
            raise ValueError("Expected zero tick")
    else:
        u, p = sum(unit) / len(unit), sum(pix) / len(pix)
    m = sum((v - p) * (f - u) for v, f in zip(pix, unit, strict=True)) / sum(
        (v - p) ** 2 for v in pix
    )
    return (u - m * p, m)


def chart(figure, panel, plasma=False):
    a, b = line(figure["short" if panel == 4 else "x"])
    h, slope = line(figure["y"][panel], not plasma)
    vals = {}
    for x, y in figure["plasma" if plasma else "loss"][panel]:
        minute = round(a + b * x)
        if minute in vals or abs(a + b * x - minute) >= Q(31, 100):
            raise ValueError("Time")
        vals[minute] = h + slope * y
    return vals, abs(slope)


def interpolate(points, t):
    if t <= 0:
        return points[0]
    if t in points:
        return points[t]
    a = max(x for x in points if x < t)
    b = min(x for x in points if x > t)
    return ((b - t) * points[a] + (t - a) * points[b]) / (b - a)


@dataclass(frozen=True)
class Marker:
    weight: Q
    scale: Q
    low: Q
    high: Q
    history: tuple
    margin: Q


@lru_cache(2)
def observations(pixels):
    src = read("renal_time_pixels.json")
    result = []
    for i, f in enumerate(src["filtration_ml_min"]):
        plasma, dy = chart(src["F2"], i, True)
        curves = [chart(src["F3"], i), chart(src["F4"], i)]
        ts = sorted(set(curves[0][0]) | set(curves[1][0]))
        for t in ts:
            rates = [(a[t], k) for a, k in curves if t in a]
            bounds = [
                MOLAR
                * sum(max(Q(0), v + sign * pixels * k) for v, k in rates)
                / len(rates)
                for sign in (-1, 1)
            ]
            g = tuple(interpolate(plasma, t - age) for age in range(61))
            if min(g) < dy * pixels:
                raise ValueError("Need lower envelope clipped at zero")
            result.append(
                Marker(Q(1, 5 * len(ts)), Q(f) * MOLAR / 1000, *bounds, g, dy * pixels)
            )
    return result


@lru_cache(3)
def envelopes(pixels, window):
    def distance(a, b):
        if a is b:
            return Q(0)
        delta = max(
            x - y
            for x, y in zip(
                a.history[: window + 1], b.history[: window + 1], strict=True
            )
        )
        return max(Q(0), delta + a.margin + b.margin)

    obs = observations(pixels)
    cap = [max(row.history[: window + 1]) + row.margin for row in obs]
    return cap, [[distance(a, b) for b in obs] for a in obs]


def bounds(proof, pixels, window, spread):
    obs = observations(pixels)
    cap, cost = envelopes(pixels, window)
    n = len(obs)
    # Project a rounded candidate upward to satisfy all pair inequalities.
    # Peak and triangle bounds hold for these relaxed costs too.
    q = [max(Q(0), min(peak, v)) for peak, v in zip(cap, proof["q"], strict=True)]
    q = [max(q[i] - cost[i][j] for i in range(n)) for j in range(n)]
    lo = [t.scale * (1 - spread) for t in obs]
    hi = [t.scale * (1 + spread) for t in obs]
    primal = Q(0)
    for i, a in enumerate(obs):
        if not 0 <= q[i] <= cap[i] or any(q[i] - q[j] > cost[i][j] for j in range(n)):
            raise ArithmeticError("Projection")
        primal += a.weight * max(Q(0), a.low - hi[i] * q[i], lo[i] * q[i] - a.high)

    # Lower bound the Lagrangian on a box containing an optimum. This
    # remains valid for rounded nonnegative multipliers with dual residual.
    l0 = Q(0)
    v = [Q(0)] * n
    z = [t.weight for t in obs]
    for k, w in proof["dual"]:
        if w <= 0 or not isinstance(k, int) or not 0 <= k < 3 * n + n * (n - 1):
            raise ValueError("Multiplier")
        if k < n:
            l0 -= w * cap[k]
            v[k] += w
        elif k < 2 * n:
            i = k - n
            l0 -= w * obs[i].high
            v[i] += w * lo[i]
            z[i] -= w
        elif k < 3 * n:
            i = k - 2 * n
            l0 += w * obs[i].low
            v[i] -= w * hi[i]
            z[i] -= w
        else:
            i, j = divmod(k - 3 * n, n - 1)
            if j >= i:
                j += 1
            l0 -= w * cost[i][j]
            v[i] += w
            v[j] -= w
    for i, row in enumerate(obs):
        l0 += min(Q(0), v[i]) * cap[i] + min(Q(0), z[i]) * max(row.high, hi[i] * cap[i])
    if l0 > primal or primal - l0 > Q(1, 10**8):
        raise ArithmeticError("Certificate gap")
    return l0, primal


def verify():
    answers = read("renal_history_results.json")
    proofs = read("renal_history_certificate.json")
    for name in ("0", "60", "pixels2_0", "pixels2_10", "pixels2_20", "pixels2_30"):
        if "_" in name:
            spread = Q(int(name.split("_")[1]), 100)
            low, high = bounds(proofs[name], 2, 60, spread)
            expected = next(
                row["lower"] for row in answers["stress"] if row["spread"] == spread
            )
        else:
            low, high = bounds(proofs[name], 0, int(name), Q(0))
            expected = answers["common"][int(name)]
        if max(abs(low - expected), abs(high - expected)) > Q(1, 10**8):
            raise ArithmeticError(name)
        yield name, low, high


if __name__ == "__main__":
    for name, low, high in verify():
        print(
            f"{name:>12s}  {float(low):.9f}  {float(high):.9f}  gap {float(high - low):.2e}"
        )
