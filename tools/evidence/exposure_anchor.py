"""Fit single-event plasma readings directly at 1, 2 and either 4 or 6 h.

The optimizer receives only the selected prefix of group measurements.
The evaluation and cross-study calibration reside in exposure_anchor_score.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import exposure_horizon as h
from .exposure_train import simplify

PLAN = "d4a6304223888e48cfc357007421ad6900120456"
OUT = Path(__file__).with_name("exposure_anchor_fit.json")
SCHEDULES = {"two": (1.0, 2.0), "four": (1.0, 2.0, 4.0), "D": (1.0, 2.0, 6.0)}
SIGMA = np.array([0.18, 0.115, 0.09])


def draws(row, schedule):
    if schedule not in SCHEDULES.values():
        raise ValueError("Unregistered schedule")
    samples = {}
    for hour in schedule:
        loc = np.flatnonzero(row["hours"] == hour)
        if len(loc) != 1:
            raise ValueError("Missing sampling time")
        samples[hour] = float(row["plasma"][loc.item()])
    return samples


def check(mg, selected):
    if (
        type(mg) not in (int, float)
        or mg not in (10, 25, 50)
        or tuple(sorted(selected)) not in SCHEDULES.values()
    ):
        raise ValueError("Only registered study amounts and draw times")
    clock = np.array(sorted(selected))
    levels = np.array([selected[t] for t in clock])
    if not np.isfinite(levels).all() or min(levels) <= 0 or max(levels) > 5000:
        raise ValueError("Plasma measurement")
    return clock, levels


def objective(archive, mg, observed):
    clock, y = check(mg, observed)
    volume = archive["systems"][h.f.NEUTRAL]["volumes"]["vein"]

    def residual(v):
        op = h.d.rates(archive, h.f.NEUTRAL, np.exp(v))
        plasma = h.spectral(op, clock, mg, volume)
        return np.r_[np.log(plasma / y) / SIGMA[: len(clock)], v / h.d.SCALES]

    return residual


def fit(archive, mg, selected):
    from scipy.optimize import least_squares

    residual = objective(archive, mg, selected)
    both = []
    for start in h.STARTS:
        opt = least_squares(
            residual,
            start,
            jac="3-point",
            diff_step=0.0002,
            bounds=(-h.d.UPPER, h.d.UPPER),
            ftol=1.0e-10,
            xtol=1.0e-10,
            gtol=1.0e-9,
        )
        if not opt.success:
            raise ArithmeticError(opt.message)
        both.append({"factors": np.exp(opt.x), "cost": 2 * opt.cost})
    return {"solutions": both, "index": int(both[1]["cost"] < both[0]["cost"])}


def chosen(case, method="D"):
    v = case[method]
    return v["solutions"][v["index"]]["factors"]


def empirical(mg, selected, t):
    clock, y = check(mg, selected)
    mult = 2 if mg == 50 else 1
    bank = h.d.fit.Bank("fast", mg / mult)
    np.testing.assert_array_equal(SIGMA, bank.sigma)
    result = h.d.fit.posterior(
        bank.weights, bank.design(clock), y / mult, SIGMA[: len(y)], bank.gain
    )
    return result.mean(bank.design(t)) * mult


def generate():
    archive = h.d.pinned()
    cases = {}
    for k, row in h.cohort().items():
        mg = row["mg"]
        record = {
            name: fit(archive, mg, draws(row, sch)) for name, sch in SCHEDULES.items()
        }
        cases[k] = {"mg": mg, **record}
    return simplify(
        {
            "plan": PLAN,
            "network": h.d.NETWORK,
            "prior": h.d.FILTER,
            "source": archive["source"],
            "schedules": SCHEDULES,
            "widths": SIGMA,
            "penalty": h.d.SCALES,
            "bounds": h.d.UPPER,
            "cases": cases,
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = generate()
    if args.write:
        with OUT.open("x") as fh:
            json.dump(result, fh, ensure_ascii=False, allow_nan=False, indent=2)
            fh.write("\n")
    else:
        frozen = json.loads(OUT.read_bytes())
        for k, case in result["cases"].items():
            for m in SCHEDULES:
                np.testing.assert_allclose(
                    chosen(case, m),
                    chosen(frozen["cases"][k], m),
                    atol=5.0e-5,
                    rtol=5.0e-5,
                )
    for k, v in result["cases"].items():
        print(k, np.round(chosen(v), 4))


if __name__ == "__main__":
    main()
