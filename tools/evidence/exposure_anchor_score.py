"""Evaluate a sparse direct fit after its last input and test renal transfer."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_anchor as a
from . import exposure_horizon as h
from . import exposure_horizon_score as s
from . import exposure_urinary_trial as u
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
DIGEST = "5ae22abe0586d84908f081545dc6ed94af68013c21dfac3d502e4aa55c57d0ff"
MODELS = (*a.SCHEDULES, "C", "scale", "empirical")
RECOVERY = (
    "C",
    "C_fit",
    "D",
    "D_fit",
    "constant",
    "D_match",
    "constant_match",
    "scale",
)


def locked(path=a.OUT):
    body = path.read_bytes()
    if hashlib.sha256(body).hexdigest() != DIGEST:
        raise ValueError("Changed forecast")
    data = json.loads(body)
    if (
        data["plan"] != a.PLAN
        or data["prior"] != h.d.FILTER
        or data["network"] != h.d.NETWORK
    ):
        raise ValueError("Design")
    return data["cases"]


def forecast(archive, mg, model, c, observed, t, through, verify=False):
    if model["mg"] != mg or c["mg"] != mg:
        raise ValueError("Protocol")
    clock = np.unique(np.r_[t, through or 24.0, 24, 48, 72])
    index = np.searchsorted(clock, t)
    volume = archive["systems"][h.f.NEUTRAL]["volumes"]["vein"]
    op = h.d.rates(archive, h.f.NEUTRAL, np.ones(4))
    p = h.partition(op)
    six = h.states(op, mg, [6.0])[0, h.I["vein"]] * 1000 / volume
    selected, y = a.check(mg, observed)
    if not np.array_equal(selected, a.SCHEDULES["D"]):
        raise ValueError("Required draw times")
    scale = y[-1] / six
    entry = op[h.I["lumen"], h.I["gut"]] / -op[h.I["lumen"], h.I["lumen"]] * scale
    methods = {
        k: h.d.rates(archive, h.f.NEUTRAL, a.chosen(model, k)) for k in a.SCHEDULES
    }
    methods["C"] = h.d.rates(archive, h.f.NEUTRAL, c[c["C"]]["factors"])
    plasma = {}
    urine = {}
    mass = {}
    if 0 < entry < 1:
        methods["scale"] = u.enter(op, entry)
    else:
        plasma["scale"] = h.spectral(op, t, mg, volume) * scale
    for k, rates in methods.items():
        v = h.states(rates, mg, clock, verify)
        plasma[k] = v[index, h.I["vein"]] * 1000 / volume
        np.testing.assert_allclose(
            plasma[k], h.spectral(rates, t, mg, volume), rtol=2.0e-7, atol=1.0e-7
        )
        if through:
            urine[k] = v[np.searchsorted(clock, through), h.I["urine"]] * 100 / mg
        if k in ("D", "C"):
            at = np.searchsorted(clock, [24.0, 48.0, 72.0])
            mass[k] = {name: v[at, h.I[key]] for name, key in h.SITES.items()}
    np.testing.assert_allclose(plasma["scale"][t == 6], [y[-1]], rtol=1.0e-8)
    plasma["empirical"] = a.empirical(mg, observed, t[t <= 72])
    return {
        "plasma": plasma,
        "mg": mg,
        "p": p,
        "times": t,
        "through": through,
        "scale_entry": entry,
        "geometry": mass,
        "urine": urine,
        "total_renal": urine["D"] / p if through else None,
    }


def calibration(trials, archive, params, verify=False):
    # Never pass the held study's outcome to the least squares estimates.
    result = {}
    c_rows = {
        k: {**r, "total_renal": r["urine"]["C"] / r["p"]} for k, r in trials.items()
    }
    for k, v in trials.items():
        study = v["study"]
        c = s.fold(c_rows, study)
        d = s.fold(trials, study)
        same = s.fold(trials, study, v["through"])
        estimates = {
            "C_fit": c["p"] * c_rows[k]["total_renal"],
            "D_fit": d["p"] * v["total_renal"],
            "constant": d["constant"],
        }
        if same:
            estimates.update(
                D_match=same["p"] * v["total_renal"], constant_match=same["constant"]
            )
        op = h.d.rates(archive, h.f.NEUTRAL, a.chosen(params[k]))
        h.symmetry(
            op, v["mg"], np.unique(np.r_[v["times"], v["through"]]), [d["p"]], verify
        )
        result[k] = {"C": c, "D": d, "same": same, "estimates": estimates}
    return result


def verdict(row):
    d = row["day"]
    z = row["late"]
    u = row["urine"]
    return {
        "day": bool(
            all(d["D"]["normalized"] < d[x]["normalized"] for x in ("C", "scale"))
        ),
        "late": bool(
            all(z["D"][m] < z[x][m] for x in ("C", "scale") for m in ("mae", "log"))
        ),
        "urine": bool(
            all(u["D_fit"]["mae"] < u[x]["mae"] for x in ("C_fit", "constant"))
        ),
    }


def score(group, archive, params, verify=False):
    folds = calibration(group, archive, params, verify)
    updated = {
        k: {**v, "urine": {**v["urine"], **folds[k]["estimates"]}}
        for k, v in group.items()
    }
    summary = s.aggregate(updated, RECOVERY, MODELS)
    return {"summary": summary, "decision": verdict(summary), "folds": folds}


def generate(verify=False):
    archive = h.d.pinned()
    records = h.cohort()
    primary = locked()
    prior = s.locked()["cases"]
    cases = {}
    for k, r in records.items():
        given = a.draws(r, a.SCHEDULES["D"])
        v = forecast(
            archive,
            r["mg"],
            primary[k],
            prior[k],
            given,
            r["hours"],
            r["through"],
            verify,
        )
        cases[k] = {
            **v,
            "study": r["study"],
            "score": s.errors(r, v, after=6.0),
            "observed": r["measured"],
            "measured_plasma": r["plasma"],
        }
    subset = s.subset(cases, h.CONTROL)
    small = {k: v for k, v in subset.items() if v["mg"] <= 25}
    return simplify(
        {
            "plan": a.PLAN,
            "digest": DIGEST,
            "prior": s.DIGEST,
            "source": archive["source"],
            "cases": cases,
            "control": score(subset, archive, primary, verify),
            "small": score(small, archive, primary, verify),
            "test": s.aggregate(s.subset(cases, h.PROFILE), plasma=MODELS),
            "dev": s.aggregate(s.subset(cases, h.DEV), plasma=MODELS),
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--verify", action="store_true")
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.verify:
        cli.error("Writing requires --verify")
    r = generate(args.verify)
    if args.write:
        with OUT.open("x") as fh:
            json.dump(r, fh, ensure_ascii=False, allow_nan=False, indent=2)
            fh.write("\n")
    for key in ("control", "small", "test", "dev"):
        z = r[key].get("summary", r[key])
        print(key, r[key].get("decision"), z["n_day"], z["n_late"])
        for m in MODELS:
            print(
                m,
                *(
                    round(z[p][m][u], 4)
                    for p in ["day", "late"]
                    for u in ("mae", "normalized", "factor")
                ),
            )
        print({k: round(v["mae"], 4) for k, v in z.get("urine", {}).items()})


if __name__ == "__main__":
    main()
