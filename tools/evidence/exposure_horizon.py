"""Longer projection of the *predicted* plasma shape, with a renal symmetry.

Only group concentration at 1 and 2 h enters either optimization. Parameter
fitting needs SciPy. Archived projections can be checked using NumPy alone.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_carryover as d
from . import exposure_occasion as o
from . import exposure_reference as f
from . import exposure_reference_late_score as late
from . import exposure_reference_score as s
from .exposure_train import simplify

PLAN = "32bcc3560925b51f530d863b3922ce29155ac11a"
TRIALS = Path(__file__).with_name("exposure_tail.json")
OUT = Path(__file__).with_name("exposure_horizon_fit.json")
INPUTS = {
    TRIALS: "a1a8b05ca1d0596ad51467ce6aed86b49f5d663864cc5850e1bc3a21e4921936",
    late.OUT: "6fd545805d49e962d79f51b41d58b124c9527e3ee4e9533cf80df728eaad3308",
}
CONTROL = (
    "seman10",
    "seman25",
    "seman50",
    "zhao10",
    "zhao25",
    "liver0",
    "jp_normal",
    "ckd_normal",
)
DEV = tuple(k + "_" + a for k in f.MG for a in ("test", "reference"))
PROFILE = ("chen_test", "jiang_test")
HORIZON = np.r_[f.GRID, 36.0, 48.0, 72.0]
STARTS = (np.zeros(4), np.array([-0.31, 0.28, -0.43, 0.46]))
STORAGE = np.linspace(-d.UPPER[-1], d.UPPER[-1], 41)
I = d.INDEX
RENAL = (I["urine"], I["kidneyEG"])
SITES = {
    "slow": "deep",
    "parent": "urine",
    "conjugate": "urineEG",
    "renal_parent": "kidney",
}


def cohort():
    for p, h in INPUTS.items():
        if hashlib.sha256(p.read_bytes()).hexdigest() != h:
            raise ValueError("Study archive changed")
    first = s.locked()
    last = late.locked()
    t = s.targets()
    tail = late.observations(None)
    out = {}
    for k in f.MG:
        a = first["cases"][k]
        b = last["cases"][k]
        for arm in ("test", "reference"):
            y = [u for _, u in t[k]] if arm == "test" else a["reference"]
            z = tail[k] * f.SCALE if arm == "test" else b["reference"]
            if arm == "test" and [h for h, _ in t[k]] != a["hours"]:
                raise ValueError("Sampling moved")
            out[k + "_" + arm] = {
                "study": k,
                "mg": a["mg"],
                "hours": np.r_[a["hours"], b["hours"]],
                "plasma": np.r_[y, z],
                "through": None,
                "measured": None,
            }
    records = json.loads(TRIALS.read_bytes())["groups"]
    for k in CONTROL:
        trial = records[k]
        samples = [
            (float(h), v) for tag in ("early", "later") for h, v in trial[tag].items()
        ]
        times, y = np.asarray(samples).T
        out[k] = {
            "study": trial["study"],
            "mg": trial["mg"],
            "hours": times,
            "plasma": y,
            "through": trial["through"],
            "measured": trial["measured"],
        }
    for k, v in out.items():
        h = v["hours"]
        if (
            not np.all(np.diff(h) > 0)
            or min(h) <= 0
            or max(h) > 96
            or min(v["plasma"]) <= 0
            or not set(f.SAMPLES) <= set(h)
        ):
            raise ValueError("Plasma observations")
        if k in CONTROL and (
            v["through"] not in (24, 96) or not 0 < v["measured"] < 100
        ):
            raise ValueError("Recovery")
    return out


def prefix(trial):
    return {
        h: float(trial["plasma"][np.flatnonzero(trial["hours"] == h).item()])
        for h in f.SAMPLES
    }


class Target:
    def __init__(self, mg, early):
        if (
            set(early) != set(f.SAMPLES)
            or type(mg) not in (int, float)
            or mg not in (10, 25, 50)
        ):
            raise ValueError("Require only 1 and 2 h means for a study group")
        self.mg = mg
        self.mult = 2 if mg == 50 else 1
        self.bank = d.fit.Bank("fast", mg / self.mult)
        if not np.array_equal(self.bank.clock[:2], f.SAMPLES):
            raise ValueError("Prior timing")
        self.posterior = self.bank.update([early[h] / self.mult for h in f.SAMPLES])

    def __call__(self, t):
        return self.posterior.mean(self.bank.design(t)) * self.mult


def partition(op):
    return op[I["kidney"], RENAL[0]] / op[I["kidney"], list(RENAL)].sum()


def split(op, p):
    """Reassign renal exits, preserving the entire parent block."""
    if not 0 <= p <= 1:
        raise ValueError("Partition")
    alt = op.copy()
    row = alt[I["kidney"]]
    total = row[list(RENAL)].sum()
    row[list(RENAL)] = [p * total, (1 - p) * total]
    if not np.array_equal(
        alt[np.ix_(d.PARENT, d.PARENT)], op[np.ix_(d.PARENT, d.PARENT)]
    ):
        raise ArithmeticError("Changed parent")
    if np.max(abs(alt.sum(axis=1))) > 1.0e-9:
        raise ArithmeticError("Unbalanced flux")
    return alt


def states(op, mg, t, verify=False):
    t = np.asarray(t, dtype=float)
    if (
        t.ndim != 1
        or not len(t)
        or not np.isfinite(t).all()
        or t.min() < 0
        or t.max() > 96
    ):
        raise ValueError("Time")
    if np.any(op[np.ix_([i for i in range(len(op)) if i not in d.PARENT], d.PARENT)]):
        raise ArithmeticError("Return from an exit")
    mass = np.stack([o.STEP(op, h)[I["input"]] for h in t]) * mg
    np.testing.assert_allclose(mass.sum(axis=1), mg, rtol=0, atol=1.0e-9)
    if min(mass.ravel()) < 0:
        raise ArithmeticError("Negative amount")
    if verify:
        from scipy.linalg import expm

        for h, y in zip(t, mass, strict=True):
            np.testing.assert_allclose(
                mg * expm(h * op)[I["input"]], y, rtol=3.0e-8, atol=1.0e-9
            )
    return mass


def symmetry(op, mg, clock, fractions, verify=False):
    p = partition(op)
    if not 0 < p < 1:
        raise ValueError("Nominal partition")
    base = states(op, mg, clock, verify)
    renal = base[:, I["urine"]] / p
    for prob in fractions:
        alt = states(split(op, prob), mg, clock, verify)
        np.testing.assert_allclose(
            alt[:, d.PARENT], base[:, d.PARENT], rtol=2.0e-9, atol=1.0e-10
        )
        np.testing.assert_allclose(
            alt[:, I["urine"]], renal * prob, rtol=2.0e-9, atol=1.0e-10
        )
        # Exited parent plus its conjugate and all circulating conjugate.
        np.testing.assert_allclose(
            alt[:, I["urine"] : I["urineEG"] + 1].sum(axis=1),
            base[:, I["urine"] : I["urineEG"] + 1].sum(axis=1),
            rtol=2.0e-9,
            atol=1.0e-10,
        )
    return base


def spectral(op, t, mg, volume):
    sub = op[np.ix_(d.PARENT, d.PARENT)]
    w, v = np.linalg.eig(sub)
    k = v[0, :] * np.linalg.inv(v)[:, d.V]
    z = np.exp(t[:, None] * w) @ k
    if np.max(w.real) >= 0 or max(abs(z.imag)) > 1.0e-9 or min(z.real) <= 0:
        raise ArithmeticError("Parent projection")
    return z.real * 1000 * mg / volume


class Objective:
    """Discrepancy from a smooth early-conditioned target, not observations."""

    def __init__(self, archive, bank, clock):
        self.archive = archive
        self.volume = archive["systems"][f.NEUTRAL]["volumes"]["vein"]
        self.clock = clock
        self.mg = bank.mg
        self.target = bank(clock)
        self.peak = self.target.max()

    def residual(self, v):
        op = d.rates(self.archive, f.NEUTRAL, np.exp(v))
        pred = spectral(op, self.clock, self.mg, self.volume)
        return np.r_[
            np.log(pred / self.target),
            (pred - self.target) / self.peak,
            0.06 * v / d.SCALES,
        ]

    def fit(self, start, b=None):
        from scipy.optimize import least_squares

        n = 4 if b is None else 3

        def complete(v):
            return v if b is None else np.r_[v, b]

        opt = least_squares(
            lambda v: self.residual(complete(v)),
            start[:n],
            jac="3-point",
            diff_step=0.0002,
            bounds=(-d.UPPER[:n], d.UPPER[:n]),
            ftol=1.0e-10,
            xtol=1.0e-10,
            gtol=1.0e-9,
        )
        if not opt.success:
            raise ArithmeticError(opt.message)
        return {"factors": np.exp(complete(opt.x)), "cost": 2 * opt.cost}

    def profile(self):
        curves = []
        for b in STORAGE:
            both = [self.fit(v, b) for v in STARTS]
            candidate = min(both, key=lambda v: v["cost"])
            op = d.rates(self.archive, f.NEUTRAL, candidate["factors"])
            amounts = states(op, self.mg, [24.0, 48.0, 72.0])
            curves.append(
                [
                    np.exp(b),
                    candidate["cost"],
                    *candidate["factors"][:3],
                    amounts[0, I["deep"]],
                    amounts[0, I["urine"]],
                    *(amounts[:, I["vein"]] * 1000 / self.volume),
                ]
            )
        return np.array(curves)


def fit(archive, mg, early, with_profile=False):
    b = Target(mg, early)
    short = Objective(archive, b, f.GRID)
    long = Objective(archive, b, HORIZON)
    a, u = [short.fit(start) for start in STARTS]
    j, k = [long.fit(start) for start in STARTS]
    return {
        "mg": mg,
        "early": [early[h] for h in f.SAMPLES],
        "A": a,
        "B": u,
        "C0": j,
        "C1": k,
        "C": "C0" if j["cost"] <= k["cost"] else "C1",
        "profiles": {key: v.profile() for key, v in (("short", short), ("long", long))}
        if with_profile
        else None,
    }


def generate():
    archive = d.pinned()
    records = {}
    for k, row in cohort().items():
        info = fit(archive, row["mg"], prefix(row), k in PROFILE)
        records[k] = info
        print(
            k,
            info["C"],
            *(round(info[z]["cost"], 6) for z in ("A", "B", "C0", "C1")),
            flush=True,
        )
    return simplify(
        {
            "plan": PLAN,
            "source": archive["source"],
            "network": d.NETWORK,
            "prior": d.FILTER,
            "inputs": {p.name: sha for p, sha in INPUTS.items()},
            "profile_fields": [
                "capacity",
                "cost",
                "speed",
                "entry_factor",
                "other_factor",
                "slow_mg_24",
                "parent_urine_mg_24",
                "C24",
                "C48",
                "C72",
            ],
            "cases": records,
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    a = cli.parse_args()
    out = generate()
    if a.write:
        with OUT.open("x") as stream:
            json.dump(out, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    else:
        saved = json.loads(OUT.read_bytes())
        for k, case in out["cases"].items():
            row = saved["cases"][k]
            for name in ("A", "B", "C0", "C1"):
                np.testing.assert_allclose(
                    case[name]["cost"], row[name]["cost"], atol=3.0e-6, rtol=1.0e-6
                )


if __name__ == "__main__":
    main()
