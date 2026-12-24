"""Independent time integration for the four-zone apartment, using only NumPy.

The browser exports minute totals at the body and start/stop seconds at
the pot. Test the air and pane solver with those forcings held fixed.
The wet cases stay wet and below the drainage cap. The dry cases stay dry.
No external data or SciPy needed.
"""

import json
import subprocess
from itertools import pairwise
from pathlib import Path

import numpy as np

PROBE = Path(__file__).parents[2] / "tests" / "home_moisture.cjs"
VOLUME = np.array([3.4 * 7.5, 3.3 * 7.5, 3.1 * 4.52, 3.1 * 2.98]) * 2.72
AREA = np.array([3.05 * 2.368, 3.01 * 2.368 + 1.29 * 0.92, 2.31 * 1.27, 0])


def density(t):
    """Equivalent water density at 22 °C and saturation pressure for t."""
    sat_pa = 611.6441 * np.exp(np.log(10) * 7.5911386 * t / (t + 240.7263))
    return 1000 * sat_pa / (461.52 * 295.15)


def exact(cfg, opening):
    """Mass in grams, seconds. Transform to a symmetric exchange matrix."""
    q = np.zeros((4, 4))
    q[0, 1:] = np.array([7.5 * 2.72, 1.02 * 2.19, 1.02 * 2.19]) * cfg["mixing"] * 0.012
    q[1:, 0] = q[0, 1:]
    vent = 0.5 * VOLUME / 3600
    vent[0] += 2.5 * (opening / 100) * VOLUME.sum() / 3600
    cond = (3.1 / 1207.2) * AREA if cfg["glass"] < 22 else np.zeros(4)
    target = density(cfg["glass"])
    driver = vent * density(22) * 0.4 + cond * target
    root = np.sqrt(VOLUME)
    mat = q - np.diag(q.sum(axis=1) + vent + cond)
    lam, basis = np.linalg.eigh(mat / np.outer(root, root))

    def advance(t0, t1, mass, source):
        dt = t1 - t0
        m0 = basis.T @ (mass / root)
        power = basis.T @ ((driver + source) / root)
        area = np.expm1(lam * dt) / lam
        final = root * (basis @ (np.exp(lam * dt) * m0 + area * power))
        integral = (basis @ (area * m0 + ((area - dt) / lam) * power)) / root
        # Verify that the chosen active set did not change at either end.
        both = np.stack([mass, final]) / VOLUME
        if cfg["glass"] < 22:
            assert both.min() > target
        else:
            assert both.max() < target
        assert both.max() < density(22)
        return final, cond * (integral - target * dt), vent @ integral

    return advance


def compare(cfg, samples, release):
    systems = {o: exact(cfg, o) for o in (0, cfg["opening"])}
    mass = 0.7 * density(22) * VOLUME
    glass = np.zeros(4)
    outlet = 0.0
    errors = []
    for prev, now in pairwise(samples):
        start = 60 * prev["t"]
        active = cfg["opening"] if prev["t"] >= 8 else 0
        advance = systems[active]
        times = (
            [start]
            + [release[k] for k in ("first", "stop") if start < release[k] < start + 60]
            + [start + 60]
        )
        for a, b in pairwise(times):
            source = np.zeros(4)
            source[now["where"]] = (now["source"] - prev["source"]) / 60
            if release["first"] <= a < release["stop"]:
                source[1] += release["rate"]
            mass, film, lost = advance(a, b, mass, source)
            glass += film
            outlet += lost
            assert np.all(glass >= 0) and np.all(glass <= 80 * AREA)
        errors.append(
            [
                abs(mass - now["air"]).max(),
                abs(glass - now["glass"]).max(),
                abs(outlet - now["outlet"]),
            ]
        )
    return np.max(errors, axis=0)


def verify():
    release = json.loads(
        subprocess.check_output(["node", str(PROBE), "--export"], timeout=30)
    )
    worst = {}
    for case in release["cases"]:
        for run in case["trials"]:
            error = compare(case["cfg"], run["samples"], release)
            dt = run["dt"]
            worst[dt] = np.maximum(error, worst.get(dt, np.zeros(3)))
    return worst


if __name__ == "__main__":
    for dt, errors in verify().items():
        print(dt, "seconds, max air / glass / exhaust errors (g)", errors)
