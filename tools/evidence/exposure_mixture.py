"""Freeze a glucose-curve mixture at two hours for the second study.

The training score file is from Liu et al. 2026. All calculations in
the external study have zero empagliflozin input. See EXPOSURE_MIXTURE_PLAN.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import exposure_delay_score as dev
from .exposure_train import simplify

f = dev.f
PLAN = "7ec58216cc1c4682a7b8f30be6cfaf27a4947823"
OUT = Path(__file__).with_name("exposure_mixture_fit.json")
SOURCE = "b30fa13ad0fd6dd07b9b6ea4d7b8bac7030f73fd423666a842826663a5c76546"
IMAGE = "bc0978324e7f9a1676b18dbcd24d10dd1c59aea0da1a88346ca9a20e3e2626cd"
# S3a. Tick centers in pixel-edge coordinates. 0 to 400 mg/dL.
ORIGIN = 478.5
SCALE = (ORIGIN - 80.0) / 400.0
PIXELS = 3.0
Y = {
    "sita": [318.0, 232.0, 181.0, 167.5, 170.5],
    "combined": [328.5, 256.5, 214.5, 201.5, 216.0],
    "dorza": [307.5, 224.5, 173.5, 156.5, 160.5],
}
FIRST = "gamma_delay"
SECOND = f.CHOSEN
KEY = "mixture"


def learn():
    """Closed-form least-squares weight using only the development archive."""
    s = q = 0.0
    data = dev.load()
    for k, w in data.items():
        a = w["main"]
        x = a[FIRST]["samples"][5:]
        y = a[SECOND]["samples"][5:]
        for v, z, t in zip(x, y, dev.OBS[k][5:], strict=True):
            s += (z - v) * (t - v)
            q += (z - v) ** 2
    if not q > 0:
        raise ArithmeticError("Indistinguishable paths")
    return max(0.0, min(1.0, s / q))


def values(markers):
    return [(ORIGIN - y) / SCALE for y in markers]


def mixture(a, b, weight):
    if not 0 <= weight <= 1:
        raise ValueError("Expected convex combination")
    return [u + weight * (v - u) for u, v in zip(a, b, strict=True)]


def fit(early, weight):
    fits = {method: f.calibrate("partner", early, method) for method in f.METHODS}
    # The 'partner' branch identifies the absence of empagliflozin.
    # Nothing in this fit uses a sitagliptin or dorzagliatin mechanism.
    for name, w in [(KEY, weight), ("equal", 0.5)]:
        fits[name] = {
            "samples": mixture(fits[FIRST]["samples"], fits[SECOND]["samples"], w)
        }
    return fits


def evaluate():
    weight = learn()
    fits = {}
    for k, y in Y.items():
        early = values(y)
        base = fit(early, weight)
        shifts = []
        for i in range(5):
            for step in (-PIXELS, PIXELS):
                moved = y.copy()
                moved[i] += step
                variants = fit(values(moved), weight)
                shifts.append(
                    {
                        "minute": f.TIMES[i],
                        "offset": step,
                        "late": {key: u["samples"][5:] for key, u in variants.items()}
                        | {"hold": [values(moved)[-1]] * 3},
                    }
                )
        fits[k] = {"centers": y, "early": early, "models": base, "shifted": shifts}
        print(k, base[KEY]["samples"][5:], flush=True)
    return {"weight": weight, "plan": PLAN, "times": f.TIMES, "fits": fits}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    dest = parser.parse_args().out
    dest.write_text(
        json.dumps(simplify(evaluate(), n=12), indent=2, allow_nan=False) + "\n"
    )
