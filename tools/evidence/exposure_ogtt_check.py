"""Independent, coupled ODE and accumulation check for EXPOSURE_OGTT.md."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np

from human_worldmodel.biology.regional import INDEX, SINK, STATES

from . import exposure_ogtt as m
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")


def steady(p):
    """Add previous events until the remaining one-day term is negligible."""
    from scipy.linalg import expm

    q = m.c.pk.generator(p)
    keep = len(STATES) - len(SINK)
    day = expm(24 * q[:keep, :keep])
    y = np.zeros(len(STATES))
    for n in range(1, 301):
        old = y.copy()
        y[:keep] = old[:keep] @ day
        y[INDEX["start"]] += m.c.DOSE
        if np.max(abs(y - old)) < 1e-11:
            return q, y, n
    raise ArithmeticError("Failure to reach repeated exposure")


def solve(p, scale, conditions, k):
    from scipy.integrate import solve_ivp
    from scipy.linalg import expm

    a = conditions
    q, y, days = steady(p)
    start = y @ expm(q * (a.wait / 60.0))

    def deriv(t, j):
        drug = j[:-4]
        plasma = drug[INDEX["vein"]] * 1000.0 / p.capacity()["vein"] * scale
        x = j[-4]
        dg = x * 100.0 / a.volume
        renal = m.c.rates(a.rule, float(plasma), float(a.fasting + dg), a.filtration)[
            "excreted"
        ]
        basal = m.c.rates(a.rule, float(plasma), a.fasting, a.filtration)["excreted"]
        input_rate = m.DRINK * a.fraction * a.rate**2 * t * math.exp(-a.rate * t)
        return np.r_[
            drug @ q, input_rate - k * x - (renal - basal), dg, renal - basal, k * x
        ]

    z = np.r_[start, np.zeros(4)]
    ts = np.arange(a.end + 1) / 60.0
    data = solve_ivp(
        deriv, [0.0, ts[-1]], z, method="Radau", t_eval=ts, rtol=2e-10, atol=1e-11
    )
    if not data.success:
        raise ArithmeticError(data.message)
    mat = data.y
    rows = np.column_stack(
        [
            mat[INDEX["vein"]] * 1000.0 / p.capacity()["vein"] * scale,
            a.fasting + 100.0 * mat[-4] / a.volume,
            mat[-3],
            mat[-4],
            mat[-2],
            mat[-1],
        ]
    )
    return rows, days, float(np.max(abs(mat[:-4].sum(axis=0) - sum(start))))


def check():
    p = m.c.setup()[0]
    results = {}
    for name, z in m.panel(m.Protocol(), 1).items():
        q = m.adjust(p, m.RATIO) if name == "clearance" else p
        ratio = 1.0 if name in ("clearance", "single") else m.RATIO
        scale = ratio * m.PK["area"][0] / (p.disposition()["auc"] * m.c.DOSE)
        source = np.asarray(z["rows"])[:, [1, 2, 3, 5, 6, 7]]
        target, n, err = solve(q, scale, m.Protocol(fraction=z["fraction"]), z["k"])
        gap = np.max(abs(source - target), axis=0)
        if err > 1e-8 or np.any(
            gap > np.array([1e-5, 0.05, 0.05, 0.005, 0.005, 0.005])
        ):
            raise ArithmeticError((name, err, gap))
        results[name] = {
            "events": n,
            "mass_error_mg": err,
            "iauc": target[-1, 2],
            "peak_glucose": max(target[:, 1]),
            "maximum": dict(
                zip(
                    ("plasma", "glucose", "area", "retained", "renal", "other"),
                    gap,
                    strict=True,
                )
            ),
        }
        print(name, n, target[-1, 2], gap, flush=True)
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.parse_args().out.write_text(
        json.dumps(simplify(check(), n=13), indent=2, allow_nan=False) + "\n"
    )
