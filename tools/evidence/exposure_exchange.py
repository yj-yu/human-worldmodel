"""Fit plasma from the 1/2/6 h predictor to a mass-conserving system.

E alters the four existing factors, F exposes one reversible exchange
conductance as well. This is development on known group-level data.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_anchor as a
from . import exposure_anchor_score as d
from . import exposure_horizon as h
from . import exposure_horizon_score as s
from .exposure_train import simplify

PLAN = "e9de86478077f548b08fbc1d3bc43680b27f24ee"
BASE = "015d3e1ce707a3ea44722cbd039e4489a59a8d271477258af8cc7ef4f689616f"
OUT = Path(__file__).with_suffix(".json")
NAMES = ("E", "F")
COMPARE = ("C", "D", "scale", "empirical", *NAMES)
RECOVER = ("C", "D", "scale", "constant", *NAMES, "E_fit", "F_fit")
I = h.I
LINK = (I["rest"], I["deep"])


def rates(archive, factors):
    v = np.asarray(factors)
    if v.shape not in ((4,), (5,)):
        raise ValueError("Physical factors")
    op = h.d.rates(archive, h.f.NEUTRAL, v[:4])
    if len(v) == 5:
        if not 1 / 3.5 - 1.0e-9 <= v[4] <= 3.5 + 1.0e-9:
            raise ValueError("Conductance")
        for donor, dest in (LINK, LINK[::-1]):
            op[donor, dest] *= v[4]
            op[donor, donor] = 0
            op[donor, donor] = -op[donor].sum()
        if np.max(abs(op.sum(axis=1))) > 1.0e-9:
            raise ArithmeticError("Unbalanced donor")
    return op


class Project:
    def __init__(self, archive, mg, early):
        if tuple(sorted(early)) != a.SCHEDULES["D"]:
            raise ValueError("Three eligible draws only")
        self.target = a.empirical(mg, early, h.HORIZON)
        self.mg = mg
        self.archive = archive
        self.volume = archive["systems"][h.f.NEUTRAL]["volumes"]["vein"]
        self.sigma = np.r_[h.d.SCALES, 0.35]
        self.bound = np.r_[h.d.UPPER, np.log(3.5)]

    def residual(self, v):
        op = rates(self.archive, np.exp(v))
        pred = h.spectral(op, h.HORIZON, self.mg, self.volume)
        return np.r_[
            np.log(pred / self.target),
            (pred - self.target) / max(self.target),
            0.06 * v / self.sigma[: len(v)],
        ]

    def fit(self, kind):
        from scipy.optimize import least_squares

        if kind not in NAMES:
            raise ValueError("Projection")
        upper = self.bound[: 4 if kind == "E" else 5]
        results = []
        for start in h.STARTS:
            opt = least_squares(
                self.residual,
                np.r_[start, 0.0][: len(upper)],
                jac="3-point",
                diff_step=0.0002,
                bounds=(-upper, upper),
                ftol=1.0e-10,
                xtol=1.0e-10,
                gtol=1.0e-9,
            )
            if not opt.success:
                raise ArithmeticError(opt.message)
            results.append({"factors": np.exp(opt.x), "cost": 2 * opt.cost})
        return simplify(
            {
                "solutions": results,
                "index": int(results[1]["cost"] < results[0]["cost"]),
            },
            10,
        )

    def verify(self, fit):
        for name in NAMES:
            sol = fit[name]["solutions"]
            if (
                len(sol) != 2
                or fit[name]["index"] not in (0, 1)
                or sol[fit[name]["index"]]["cost"] != min(r["cost"] for r in sol)
            ):
                raise ValueError("Fit selection")
            for r in sol:
                v = np.asarray(r["factors"])
                if (
                    v.shape != (4 + int(name == "F"),)
                    or not np.isfinite(v).all()
                    or min(v) <= 0
                ):
                    raise ValueError("Fit parameters")
                q = self.residual(np.log(v))
                np.testing.assert_allclose(q @ q, r["cost"], atol=1.0e-7, rtol=1.0e-7)


def forecast(model, fit, clock, through, verify):
    model.verify(fit)
    t = np.unique(np.r_[clock, through or 24.0, h.HORIZON])
    pos = np.searchsorted(t, clock)
    marks = np.searchsorted(t, h.HORIZON)
    obs = {}
    for key in NAMES:
        op = rates(model.archive, a.chosen(fit, key))
        v = h.states(op, model.mg, t, verify)
        plasma = v[:, I["vein"]] * 1000 / model.volume
        np.testing.assert_allclose(
            h.spectral(op, t, model.mg, model.volume), plasma, atol=1.0e-7, rtol=2.0e-7
        )
        obs[key] = {
            "target_score": h.s.stats(model.target, plasma[marks], max(model.target)),
            "plasma": plasma[pos],
            "slow_mg": v[np.searchsorted(t, [24, 48, 72]), I["deep"]],
            "urine": v[np.searchsorted(t, through), I["urine"]] * 100 / model.mg
            if through
            else None,
        }
    return obs


def estimate(cases, models, archive, verify):
    data = {}
    for name in NAMES:
        trial = {
            k: {**r, "total_renal": r["urine"][name] / r["p"]} for k, r in cases.items()
        }
        for k, v in trial.items():
            held = s.fold(trial, v["study"])
            p = held["p"]
            row = data.setdefault(k, {})
            row["constant"] = held["constant"]
            row[name + "_fit"] = p * v["total_renal"]
            row[name + "_p"] = p
            op = rates(archive, a.chosen(models[k], name))
            h.symmetry(
                op, v["mg"], np.unique(np.r_[v["through"], v["times"]]), [p], verify
            )
    return data


def summarize(cases, targets, models, archive, keys, verify):
    group = s.subset(cases, keys)
    target = {
        m: {
            k: s.balanced(
                group, lambda v, m=m, k=k: targets[v["id"]][m]["target_score"][k]
            )
            for k in ("mae", "normalized", "log")
        }
        for m in NAMES
    }
    for v in target.values():
        v["factor"] = np.exp(v["log"])
    if any(not r["through"] for r in group.values()):
        return {"scores": s.aggregate(group, plasma=COMPARE), "projection": target}
    secondary = estimate(group, models, archive, verify)
    rows = {k: {**g, "urine": {**g["urine"], **secondary[k]}} for k, g in group.items()}
    stats = s.aggregate(rows, RECOVER, COMPARE)
    verdict = {}
    for name in NAMES:
        day = stats["day"]
        last = stats["late"]
        urine = stats["urine"]
        verdict[name] = {
            "day": bool(day[name]["normalized"] - day["D"]["normalized"] <= 0.001),
            "late": bool(
                all(
                    last[name][q] < last[original][q]
                    for original in ("C", "D")
                    for q in ("mae", "log")
                )
            ),
            "urine": bool(
                all(urine[name]["mae"] < urine[m]["mae"] for m in ("D", "constant"))
            ),
        }
    return {
        "scores": stats,
        "projection": target,
        "decision": verdict,
        "diagnostic": secondary,
    }


def generate(refit=False, verify=False):
    raw = d.OUT.read_bytes()
    if hashlib.sha256(raw).hexdigest() != BASE:
        raise ValueError("Earlier scores changed")
    old = json.loads(raw)["cases"]
    archive = h.d.pinned()
    records = h.cohort()
    saved = {} if refit else json.loads(OUT.read_bytes())["fits"]
    fits = {}
    results = {}
    cases = {}
    for k, r in records.items():
        model = Project(archive, r["mg"], a.draws(r, a.SCHEDULES["D"]))
        fit = {key: model.fit(key) for key in NAMES} if refit else saved[k]
        fits[k] = fit
        results[k] = forecast(model, fit, r["hours"], r["through"], verify)
        row = old[k]
        np.testing.assert_allclose(
            r["plasma"], row["measured_plasma"], rtol=1.0e-9, atol=1.0e-8
        )
        np.testing.assert_array_equal(r["hours"], row["times"])
        y = {m: np.array(row["plasma"][m]) for m in COMPARE if m not in NAMES}
        y.update({m: v["plasma"] for m, v in results[k].items()})
        rates_out = {**row["urine"], **{m: v["urine"] for m, v in results[k].items()}}
        scores = s.errors(r, {"plasma": y}, after=6.0)
        cases[k] = {**row, "id": k, "score": scores, "urine": rates_out}
        for m in NAMES:
            results[k][m]["scores"] = {q: scores[q][m] for q in ("day", "late")}
    groups = {
        "control": h.CONTROL,
        "small": [k for k in h.CONTROL if records[k]["mg"] <= 25],
        "test": h.PROFILE,
        "dev": h.DEV,
    }
    return simplify(
        {
            "plan": PLAN,
            "previous": BASE,
            "source": archive["source"],
            "fits": fits,
            "paths": results,
            "far": {
                k: r["score"]["far"] for k, r in cases.items() if r["score"]["far"]
            },
            "groups": {
                key: summarize(cases, results, fits, archive, keys, verify)
                for key, keys in groups.items()
            },
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    cli.add_argument("--verify", action="store_true")
    cli.add_argument("--refit", action="store_true")
    args = cli.parse_args()
    if args.write and not (args.refit and args.verify):
        cli.error("Writing requires --refit --verify")
    out = generate(args.refit, args.verify)
    if args.write:
        with OUT.open("x") as stream:
            json.dump(out, stream, ensure_ascii=False, allow_nan=False, indent=2)
            stream.write("\n")
    elif args.refit:
        expected = json.loads(OUT.read_bytes())
        for k, model in out["paths"].items():
            for name in NAMES:
                np.testing.assert_allclose(
                    model[name]["plasma"],
                    expected["paths"][k][name]["plasma"],
                    rtol=2.0e-4,
                    atol=1.0e-4,
                )
    for k, row in out["groups"].items():
        print(k, row.get("decision"))
        z = row["scores"]
        for m in NAMES:
            print(
                m,
                *(
                    round(z[time][m][u], 5)
                    for time in ("day", "late")
                    for u in ("mae", "normalized", "factor")
                ),
            )
        print({q: round(v["mae"], 5) for q, v in z.get("urine", {}).items()})


if __name__ == "__main__":
    main()
