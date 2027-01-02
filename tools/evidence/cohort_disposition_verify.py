"""Numerical checks on the frozen concentration results, no parameter fitting.

Use adaptive quadrature on the interpolants, a new integration rule for the
population, and a direct convolution of a one-compartment bolus response.
Individuals in a mean curve cannot be recovered from these calculations.
"""

from __future__ import annotations

import json
from itertools import pairwise

import numpy as np

from . import cohort_disposition_lock as design
from . import cohort_disposition_score as score
from . import cohort_disposition_source as source


def independent_score(t, y, p):
    from scipy.integrate import quad

    def obs(u):
        return float(np.interp(u, t, y))

    def gap(u):
        return abs(float(np.interp(u, t, p)) - obs(u))

    est = 0.0
    for j, (start, end) in enumerate(pairwise(t)):
        # Direct adaptive quadrature. Supply a candidate kink if it
        # lies near either edge and could be missed by the first rule.
        left, right = p[j] - y[j], p[j + 1] - y[j + 1]
        nodes = (
            [] if left * right >= 0 else [start - left * (end - start) / (right - left)]
        )
        est += quad(gap, start, end, points=nodes, epsabs=1e-10)[0]
    return est / quad(obs, t[0], t[-1], points=t[1:-1], limit=200)[0]


def first_order(arm, t):
    """Integrate input against one-compartment decay, in days."""
    from scipy.integrate import quad

    elim = 229.3 * (arm.kg / 77) ** 0.41 / 73.9

    def single(days):
        def product(u):
            return 57.4 * np.exp(-57.4 * u) * np.exp(-elim * (days - u))

        return quad(product, 0, days, epsabs=2e-13, epsrel=2e-13)[0] * (10000 / 73.9)

    return np.array([sum(single((h - event) / 24) for event in arm.history) for h in t])


def verify_files():
    x = json.loads(score.FILE.read_bytes())
    if x["forecast_sha256"] != source.LOCK_SHA:
        raise ValueError("Unexpected score input")
    worst = 0.0
    for row in x["profiles"].values():
        t, y = np.array(row["hours"]), np.array(row["ng_ml"])
        for k, predicted in row["prediction"].items():
            p = np.array(predicted)
            value = independent_score(t, y, p)
            worst = max(worst, abs(value - row["scores"][k]["normalized"]))
            if k == "one":
                np.testing.assert_allclose(
                    p, first_order(design.ARMS[row["arm"]], t), rtol=0, atol=1e-8
                )
    if worst > 2e-9:
        raise ArithmeticError(worst)
    return worst


def replicate(seed, bits=15):
    from scipy.special import ndtri
    from scipy.stats.qmc import Sobol

    x = json.loads(score.FILE.read_bytes())
    effects = ndtri(Sobol(d=11, scramble=True, seed=seed).random_base2(bits))
    out = {"seed": seed, "n": len(effects)}
    scores = []
    for key in design.PRIMARY:
        actual = x["profiles"][key]
        t, y = np.array(actual["hours"]), np.array(actual["ng_ml"])
        pred = design.mix(t, design.ARMS[key], 100, effects)[0]
        out[key] = independent_score(t, y, pred)
        scores.append(out[key])
    out["average"] = float(np.mean(scores))
    return out


if __name__ == "__main__":
    source.locked()
    print(verify_files(), flush=True)
    for seed in (1147, 2194, 3241, 4288):
        print(replicate(seed), flush=True)
