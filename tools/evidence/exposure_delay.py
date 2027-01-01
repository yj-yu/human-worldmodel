"""Early-only forecasts. Keep evaluation in a different module.

See EXPOSURE_DELAY_PLAN.md. These are aggregate medians from one small
phase I study, not personal dose, glycemia or treatment predictions.
"""

from __future__ import annotations

import argparse
import json
import math
from functools import lru_cache
from pathlib import Path

import numpy as np

from . import exposure_ogtt as m
from .exposure_train import simplify

PLAN = "8d6afc25eaee506d70af0372a2f54674468c3f12"
OUT = Path(__file__).with_name("exposure_delay_fit.json")
ARMS = ("single", "combined", "partner")
METHODS = ("gamma", "gamma_delay", "sustained", "sustained_delay")
CHOSEN = METHODS[-1]
BASE = METHODS[0]
EARLY = {
    "single": (141.0, 226.0, 304.0, 339.0, 349.0),
    "combined": (130.0, 213.0, 273.0, 295.0, 278.0),
    "partner": (146.0, 236.0, 298.0, 322.0, 308.0),
}
TIMES = (0, 30, 60, 90, 120, 150, 180, 240)
TAU = 1.0 / (60.0 * math.exp(-4.41))
RELAX = 0.15
DURATION = 120
VOLUME = 14.0
MASS = 75.0 * 0.8
FILTRATION = 100.0
OFFSET = 30
COUNTS = {"single": 140, "combined": 144, "partner": 144}
STARTS = ((0.6, 0.1), (1.5, 0.6), (3.0, 1.4), (5.0, 3.0))


@lru_cache(maxsize=32)
def effect(arm, steps):
    if arm not in ARMS or type(steps) is not int or steps not in (1, 2):
        raise ValueError("Unexpected study grid")
    if arm == "partner":
        return (0.0,) * (480 * steps + 1)
    cp = m.exposure(m.RATIO if arm == "combined" else 1.0, steps=steps * 2)[0]
    model = m.c.setup()[1][0]
    start = OFFSET * steps * 2
    return tuple(
        model.response.fraction(c) for c in cp[start : start + 480 * steps + 1]
    )


def appearance(rate, t, duration):
    """Unit cumulative appearance at time t hours. Zero duration selects gamma."""
    if not duration:
        return 1.0 - (1.0 + rate * t) * math.exp(-rate * t)
    horizon = duration / 60.0
    if t < horizon:
        return (t + math.expm1(-rate * t) / rate) / horizon
    return 1.0 + math.expm1(-rate * horizon) * math.exp(-rate * (t - horizon)) / (
        rate * horizon
    )


def forecast(
    arm, g0, method, rate, k, *, steps=1, duration=DURATION, tau=TAU, limit=240
):
    if (
        method not in METHODS
        or not 0.5 <= rate <= 6
        or not 0 <= k <= 4
        or not 70 <= g0 <= 220
    ):
        raise ValueError("Check study values")
    if (
        limit not in (120, 240)
        or duration not in (120, 140, 144)
        or not 0.3 <= tau <= 3
    ):
        raise ValueError("Check sensitivity protocol")
    if type(steps) is not int or steps not in (1, 2):
        raise ValueError("Check step count")
    h = effect(arm, steps)
    main = m.c.setup()[1][0]
    width, threshold = main.width, main.threshold
    dt = 1 / (60 * steps)
    basal = g0 * VOLUME / 100.0
    zero = width * math.log1p(math.exp((g0 - threshold) / width))
    period = duration if method.startswith("sustained") else 0
    delay = method.endswith("_delay")

    def velocity(x, action, block):
        dg = x * 100.0 / VOLUME
        spill = width * math.log1p(math.exp((g0 + dg - threshold) / width)) - zero
        urine = FILTRATION * 0.0006 * (block * dg + (1.0 - block) * spill)
        base = RELAX * x
        adaptive = k * (action * (1.0 + x / basal) if delay else x)
        return base, adaptive, urine

    retained = memory = source = relax = sink = urine = area = 0.0
    glucose = [float(g0)]
    ledger = [[0.0] * 7]
    for j in range(steps * limit):
        mid = MASS * appearance(rate, (j + 0.5) * dt, period)
        final = MASS * appearance(rate, (j + 1) * dt, period)
        x = (
            retained
            + (mid - source)
            - 0.5 * dt * sum(velocity(retained, memory, h[2 * j]))
        )
        z = memory + 0.5 * dt * (max(0.0, retained) - memory) / tau if delay else 0.0
        f, e, u = velocity(x, z, h[2 * j + 1])
        memory += dt * (max(0.0, x) - z) / tau if delay else 0.0
        retained += final - source - dt * (f + e + u)
        relax += dt * f
        sink += dt * e
        urine += dt * u
        source = final
        area += x * 100.0 / VOLUME * dt
        if min(retained, x) < -basal or memory < 0:
            raise ArithmeticError("Infeasible trial path")
        if (j + 1) % steps == 0:
            glucose.append(float(g0 + 100.0 * retained / VOLUME))
            ledger.append([source, retained, urine, relax, sink, memory, area])
    if not math.isclose(
        source, retained + relax + sink + urine, abs_tol=1e-8
    ) or not math.isfinite(area):
        raise ArithmeticError("Conservation failure")
    return {
        "glucose": glucose,
        "ledger": ledger,
        "samples": [glucose[j] for j in TIMES if j <= limit],
    }


def calibrate(arm, early, method, **settings):
    """The only endpoint inputs are the five levels up to two hours."""
    from scipy.optimize import least_squares

    if len(early) != 5 or not all(0 <= v < 900 for v in early):
        raise ValueError("Expected baseline and four early glucose values")

    def residual(x):
        y = forecast(arm, early[0], method, *x, limit=120, **settings)
        return np.subtract(y["samples"][1:], early[1:])

    fits = [
        least_squares(
            residual,
            a,
            bounds=([0.5, 0.0], [6.0, 4.0]),
            max_nfev=250,
            xtol=1e-11,
            ftol=1e-11,
            gtol=1e-11,
        )
        for a in STARTS
    ]
    if not all(v.success for v in fits):
        raise ArithmeticError("Check early fit")
    best = min(fits, key=lambda v: v.cost)
    rate, k = best.x.tolist()
    solved = forecast(arm, early[0], method, rate, k, **settings)
    return {
        "rate": rate,
        "k": k,
        "samples": solved["samples"],
        "sse": float(2 * best.cost),
        "boundary": best.active_mask.tolist(),
        "sse_range": float(np.ptp([2 * v.cost for v in fits])),
        "range": np.ptp([v.x for v in fits], axis=0),
        "mass_error": max(abs(x[0] - sum(x[1:5])) for x in solved["ledger"]),
    }


def settings(arm):
    return {
        "main": {},
        "half": {"steps": 2},
        "short": {"tau": 0.5},
        "long": {"tau": 2.0},
        "published": {"duration": COUNTS[arm]},
    }


def run():
    full = {}
    for arm, y in EARLY.items():
        fits = {}
        for label, opts in settings(arm).items():
            fits[label] = {
                k: calibrate(arm, y, k, **opts)
                for k in (METHODS if label in ("main", "half") else (CHOSEN,))
            }
            print(arm, label, fits[label][CHOSEN]["samples"][-3:], flush=True)
        full[arm] = fits
    return {"plan": PLAN, "early": EARLY, "times": TIMES, "tau": TAU, "runs": full}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    dest.write_text(json.dumps(simplify(run(), n=12), indent=2, allow_nan=False) + "\n")
