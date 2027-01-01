"""Prediction only. Fifth daily exposure in three historical adult studies.

An early trajectory conditioned on the trough, 1 h and 2 h is represented
by a single positive 31-state circulation model. Nothing from the later
combination-arm readout enters this module. See EXPOSURE_CARRYOVER_PLAN.md.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_appearance as a
from . import exposure_filter as fit
from . import exposure_profiles as p
from .exposure_train import simplify

PLAN = "a6a846c7147cd7b966e6332306b23d0768b8183e"
OUT = Path(__file__).with_name("exposure_carryover_fit.json")
FILTER = "78fbfd4f7eef8ebfbe0eefff00cd772feddeca2b6ec94c09dc061cdf7b3f8ba5"
NETWORK = "4ee6cd57227c41500ea0d29dedd341772f7cce5d896f608f73be05587fd1bb7d"
# Means on the linear panels 3A, 2A and 1b. Projected centers of open
# gray diamonds, filled red triangles, filled red squares. Pixel y downward.
EARLY = {0: (2781, 1533, 1357), 2: (276, 132, 118), 3: (1143, 515, 543)}
DEVIATION = "Looking for the legend in PMC8089085 exposed part of the log inset. No later coordinates extracted. Report the other two publications separately."
EVENTS = 5
MG = 25.0
AGE = np.arange(EVENTS) * 24
REVEAL = np.array([0.0, 1.0, 2.0])
GRID = np.array(
    [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 6.0, 8.0, 12.0, 16.0, 20.0, 24.0]
)
INDEX = a.c.INDEX
PARENT = [
    INDEX[k] for k in ("input", *a.c.POOL, "lungTissue", "other", "deep", "lumen")
]
V = PARENT.index(INDEX["vein"])
SCALES = np.array([0.35, 0.22, 0.35, 0.35])
UPPER = np.log([2.5, 1.8, 3.5, 3.5])
PROJECTIONS = ("published", "two", "trough", "tight")
EMPIRICAL = ("old", "conditioned", "tilted", "carry")
NEUTRAL = {"fast": "rif0", "fed": "gem0"}


def pinned():
    if (
        hashlib.sha256(fit.LOCK.read_bytes()).hexdigest() != FILTER
        or hashlib.sha256(a.c.OUT.read_bytes()).hexdigest() != NETWORK
    ):
        raise ValueError("Prior or circulation release changed")
    return a.c.load()


def observed(i, shift=(0, 0, 0)):
    if i not in EARLY or len(shift) != 3 or not set(shift) <= {-1, 0, 1}:
        raise ValueError("Unknown early profile")
    _, _, _, zero, scale, margin = p.CAL[i]
    return (zero - np.array(EARLY[i]) - margin * np.array(shift)) / scale


def rates(archive, key, theta):
    """Use the same donor accounting as the oral interaction solver."""
    v = np.asarray(theta)
    if (
        key not in NEUTRAL.values()
        or v.shape != (4,)
        or not np.isfinite(v).all()
        or np.any(v <= 0)
        or np.any(abs(np.log(v)) > UPPER + 1e-8)
    ):
        raise ValueError("Unregistered trajectory")
    s, f, q, b = v
    m = a.c.matrix(archive, key) * 60
    np.fill_diagonal(m, 0.0)
    i, j, k = (INDEX[u] for u in ("lumen", "gut", "gut0"))
    total = m[i, j] + m[i, k]
    entry = f * m[i, j]
    if not 0 < entry < total:
        raise ArithmeticError("Entry split")
    m[0, i] *= s
    m[i, j], m[i, k] = s * entry, s * (total - entry)
    m[INDEX["rest"], INDEX["other"]] *= q
    m[INDEX["deep"], INDEX["rest"]] /= b
    np.fill_diagonal(m, -m.sum(axis=1))
    return m


def _curve(m, volume, hour):
    """Reduced calculation for fitting. No return from conjugate or exits."""
    block = m[np.ix_(PARENT, PARENT)]
    roots, vectors = np.linalg.eig(block)
    coeff = vectors[0, :] * np.linalg.inv(vectors)[:, V]
    if np.max(roots.real) >= 0:
        raise ArithmeticError("Unexpected surviving parent mode")
    multiplier = np.exp(AGE[:, None] * roots).sum(axis=0)
    out = np.exp(hour[:, None] * roots) @ (coeff * multiplier)
    if np.max(abs(out.imag)) > 1.0e-9 or np.min(out.real) <= 0:
        raise ArithmeticError("Unexpected spectral solution")
    return out.real * 1000 * MG / volume


def model(archive, key, theta, hour):
    return _curve(
        rates(archive, key, theta), archive["systems"][key]["volumes"]["vein"], hour
    )


def full(archive, key, theta, hour):
    """31 mass states of each event. Keep previous exits in the balance."""
    m = rates(archive, key, theta)
    if not np.isfinite(hour).all() or min(hour) < 0 or max(hour) > 24:
        raise ValueError("Fifth interval only")
    states = np.stack([a.c.transition(m, t) for t in hour])
    day = a.c.transition(m, 24)
    row = np.eye(len(m))[INDEX["input"]]
    profiles = []
    # Current, 1 day earlier, ... , 4 days earlier.
    for _ in AGE:
        profiles.append(states.transpose((0, 2, 1)) @ row)
        row = row @ day
    y = np.stack(profiles, axis=1) * MG
    np.testing.assert_allclose(y.sum(axis=2), MG, rtol=0, atol=1e-9)
    if np.min(y) < 0:
        raise ArithmeticError("Negative mass")
    plasma = y[:, :, INDEX["vein"]] * 1000 / archive["systems"][key]["volumes"]["vein"]
    np.testing.assert_allclose(
        plasma.sum(axis=1), model(archive, key, theta, hour), rtol=3e-8, atol=1e-7
    )
    if hour[0] == 0 and hour[-1] == 24:
        np.testing.assert_allclose(y[-1, :-1], y[0, 1:], rtol=1e-8, atol=1e-10)
        np.testing.assert_allclose(
            plasma[-1].sum() - plasma[0].sum(), plasma[-1, -1], rtol=0, atol=1.0e-8
        )
    return y, plasma


def project(archive, key, target):
    from scipy.optimize import least_squares

    if (
        target.shape != GRID.shape
        or not np.isfinite(target).all()
        or np.min(target) <= 0
    ):
        raise ValueError("Missing trajectory")
    w = np.ones_like(GRID)
    w[0] = 2

    def cost(v):
        est = model(archive, key, np.exp(v), GRID)
        return np.r_[
            np.log(est / target) * w, (est - target) / max(target), 0.06 * v / SCALES
        ]

    def solve(start):
        r = least_squares(
            cost,
            start,
            jac="3-point",
            diff_step=0.0002,
            bounds=(-UPPER, UPPER),
            ftol=1e-10,
            xtol=1e-10,
            gtol=1e-9,
        )
        if not r.success:
            raise ArithmeticError(r.message)
        return r.x

    primary = solve(np.zeros(4))
    other = solve(np.array([-0.31, 0.28, -0.43, 0.46]))
    np.testing.assert_allclose(primary, other, rtol=0, atol=3.0e-5)
    return np.exp(primary)


class Repeat:
    def __init__(self, archive, meal, hour):
        self.archive = archive
        self.key = NEUTRAL[meal]
        self.hour = np.array(hour, dtype=float)
        if (
            self.hour.ndim != 1
            or not np.isfinite(self.hour).all()
            or self.hour[0] != 0
            or self.hour[-1] != 24
            or np.any(np.diff(self.hour) <= 0)
            or not set(REVEAL) <= set(self.hour)
        ):
            raise ValueError("Fifth event clock")
        self.bank = fit.Bank(meal, MG, EVENTS)
        self.design = self.bank.design(GRID)
        self.draws = self.bank.design(self.hour)
        self.input = self.bank.design(REVEAL)

    def update(self, y, scale):
        # Never include a trough in the 'two' comparator.
        start = 0 if scale else 1
        sd = np.array([scale, 0.18, 0.115])[start:]
        return fit.posterior(
            self.bank.weights, self.input[:, start:], y[start:], sd, self.bank.gain
        )

    def predict(self, y, check=False):
        y = np.asarray(y, dtype=float)
        if y.shape != (3,) or not np.isfinite(y).all() or np.min(y) <= 0:
            raise ValueError("Only three positive early means")
        two = self.update(y, 0)
        trough = self.update(y, 0.12)
        tight = self.update(y, 0.06)
        factors = {"published": np.ones(4)}
        for name, est in (("two", two), ("trough", trough), ("tight", tight)):
            factors[name] = project(self.archive, self.key, est.mean(self.design))
        pred = {
            k: model(self.archive, self.key, v, self.hour) for k, v in factors.items()
        }
        pred["old"] = two.mean(self.draws)
        pred["conditioned"] = trough.mean(self.draws)
        pred["tilted"] = pred["old"] * (y[0] / pred["old"][-1]) ** (self.hour / 24)
        pred["carry"] = np.full_like(self.hour, y[-1])
        result = {"factors": factors, "plasma": pred}
        if check:
            attribution = {}
            for name, v in factors.items():
                amounts, plasma = full(self.archive, self.key, v, self.hour)
                # Venous concentration from each event and the predicted
                # parent recovery since the fifth administration.
                amounts = amounts.sum(axis=1)
                urine = amounts[:, INDEX["urine"]]
                attribution[name] = {
                    "contributions": plasma,
                    "urine_mg": urine - urine[0],
                    "cumulative_mg": urine,
                    "end_mg": amounts[-1],
                }
            result["ledger"] = attribution
        return result


def tag(shift):
    return ",".join(map(str, shift))


def generate():
    archive = pinned()
    cases = {}
    for i, pixels in EARLY.items():
        code = p.IDS[i]
        engine = Repeat(archive, "fast", p.CLOCK[i])
        case = {
            "source": p.SHA["fi" + code + ".pdf"],
            "pixels": pixels,
            "early": observed(i),
            "hours": p.CLOCK[i],
            **engine.predict(observed(i), True),
        }
        if i == 2:
            case["fed"] = Repeat(archive, "fed", p.CLOCK[i]).predict(observed(i), True)
        case["variants"] = {}
        for shift in itertools.product((-1, 0, 1), repeat=3):
            if any(shift):
                y = observed(i, shift)
                entry = engine.predict(y)
                case["variants"][tag(shift)] = entry
        cases[code] = case
    return simplify(
        {
            "plan": PLAN,
            "deviation": DEVIATION,
            "release": archive["release"],
            "network": NETWORK,
            "attribution": archive["source"],
            "prior": FILTER,
            "predictions": cases,
        },
        7,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    options = p.add_mutually_exclusive_group(required=True)
    options.add_argument("--write", action="store_true")
    options.add_argument("--check", action="store_true")
    args = p.parse_args()
    d = generate()
    if args.write:
        with OUT.open("x") as f:
            f.write(
                json.dumps(
                    d, ensure_ascii=False, allow_nan=False, separators=(",", ":")
                )
                + "\n"
            )
    else:
        a.same(d, json.loads(OUT.read_text()))
    for key, r in d["predictions"].items():
        print(key, r["early"], r["factors"]["trough"], r["plasma"]["trough"][-1])


if __name__ == "__main__":
    main()
