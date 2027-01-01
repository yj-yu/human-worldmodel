"""Study-balanced plasma and renal checks for the longer projection."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_horizon as h
from .exposure_train import simplify

DIGEST = "b3b9c35bfcaf4c8ff934cf1ff63c752578b11f7395461aa3dee5e7aa5120ca9a"
OUT = Path(__file__).with_suffix(".json")
PATHS = ("A", "B", "C")
PLASMA = (*PATHS, "mixture", "empirical")
URINE = (*PATHS, "mixture", "calibrated", "constant")
MATCH = ("duration_p", "duration_mean")


def locked(path=h.OUT):
    blob = path.read_bytes()
    if hashlib.sha256(blob).hexdigest() != DIGEST:
        raise ValueError("Forecast changed")
    saved = json.loads(blob)
    if (
        saved["plan"] != h.PLAN
        or saved["prior"] != h.d.FILTER
        or saved["network"] != h.d.NETWORK
    ):
        raise ValueError("Unexpected fit")
    return saved


def readout(archive, case, times, through, verify=False):
    mg = case["mg"]
    volume = archive["systems"][h.f.NEUTRAL]["volumes"]["vein"]
    clock = np.unique(np.r_[times, 24.0, 48.0, 72.0, through or 24.0])
    loc = np.searchsorted(clock, times)
    short = times <= 72
    plasma = {}
    urine = {}
    state = {}
    for name in PATHS:
        params = case[name if name != "C" else case["C"]]["factors"]
        op = h.d.rates(archive, h.f.NEUTRAL, params)
        v = h.states(op, mg, clock, verify)
        state[name] = v
        c = v[:, h.I["vein"]] * 1000 / volume
        np.testing.assert_allclose(
            h.spectral(op, clock, mg, volume), c, atol=1.0e-7, rtol=2.0e-7
        )
        plasma[name] = c[loc]
        if through:
            urine[name] = 100 * v[np.searchsorted(clock, through), h.I["urine"]] / mg
    mix = 0.5 * (state["A"] + state["B"])
    np.testing.assert_allclose(mix.sum(axis=1), mg, rtol=0, atol=1.0e-9)
    plasma["mixture"] = mix[loc, h.I["vein"]] * 1000 / volume
    if through:
        urine["mixture"] = 100 * mix[np.searchsorted(clock, through), h.I["urine"]] / mg
    emp = h.Target(mg, dict(zip(h.f.SAMPLES, case["early"], strict=True)))
    plasma["empirical"] = emp(times[short])
    marks = np.searchsorted(clock, [24.0, 48.0, 72.0])
    geometry = {
        key: {out: x[marks, h.I[site]] for out, site in h.SITES.items()}
        for key, x in state.items()
    }
    nominal = h.partition(op)
    return {
        "times": times,
        "mg": mg,
        "plasma": plasma,
        "through": through,
        "geometry": geometry,
        "p": nominal,
        "urine": urine,
        "total_renal": urine["C"] / nominal if through else None,
    }


def balanced(cases, operation):
    if not cases:
        raise ValueError("No studies")
    trial = {}
    for v in cases.values():
        trial.setdefault(v["study"], []).append(operation(v))
    return np.mean([np.mean(group, axis=0) for group in trial.values()], axis=0)


def fit_fraction(training):
    a, b, c = balanced(
        training,
        lambda v: [
            v["total_renal"] * v["observed"],
            v["total_renal"] ** 2,
            v["observed"],
        ],
    )
    if not b > 0 or not np.isfinite([a, b, c]).all():
        raise ValueError("Recovery endpoints")
    return {
        "p": np.clip(a / b, 0.0, 1.0),
        "constant": c,
        "training": sorted({v["study"] for v in training.values()}),
    }


def fold(records, study, through=None):
    use = {
        k: v
        for k, v in records.items()
        if v["study"] != study
        and v["through"]
        and (through is None or v["through"] == through)
    }
    return fit_fraction(use) if use else None


def calibrate(records, archive, params, verify=False):
    out = {}
    for k, v in records.items():
        duration = v["through"]
        if not duration:
            continue
        current = v["study"]
        primary = fold(records, current)
        if primary is None:
            raise ValueError("No held-study comparison")
        matched = fold(records, current, duration)
        y = v["total_renal"]
        targets = {"calibrated": y * primary["p"], "constant": primary["constant"]}
        if matched:
            targets.update(
                duration_p=y * matched["p"], duration_mean=matched["constant"]
            )
        case = params[k]
        op = h.d.rates(archive, h.f.NEUTRAL, case[case["C"]]["factors"])
        t = np.unique(np.r_[v["times"], duration])
        fractions = [0.25, 0.75, primary["p"]]
        if matched:
            fractions.append(matched["p"])
        states = h.symmetry(op, v["mg"], t, fractions, verify)
        r = states[np.searchsorted(t, duration), h.I["urine"]]
        np.testing.assert_allclose(r / v["mg"] * 100, v["urine"]["C"])
        out[k] = {"fold": primary, "matched": matched, "predictions": targets}
    return out


def errors(obs, pred, after=2.0):
    y = obs["plasma"]
    t = obs["hours"]
    longest = t <= 72
    day = (t > after) & (t <= 24)
    last = (t > 24) & longest
    peak = max(y[t <= 24])
    if not day.any() or not last.any() or min(y) <= 0:
        raise ValueError("Plasma evaluation")
    stats = {}
    for name, mask in (("day", day), ("late", last)):
        stats[name] = {}
        for m, v in pred["plasma"].items():
            a = v[mask[longest]] if m == "empirical" else v[mask]
            stats[name][m] = h.s.stats(y[mask], a, peak)
    distant = [
        {
            "hour": t[j],
            "observed": y[j],
            "predicted": {
                k: v[j] for k, v in pred["plasma"].items() if k != "empirical"
            },
        }
        for j in np.flatnonzero(~longest)
    ]
    return {
        "peak": peak,
        "n_day": int(day.sum()),
        "n_late": int(last.sum()),
        "far": distant,
        **stats,
    }


def aggregate(group, methods=URINE, plasma=PLASMA):
    result = {
        "groups": list(group),
        "studies": sorted({v["study"] for v in group.values()}),
    }
    for key in ("day", "late"):
        result["n_" + key] = sum(v["score"]["n_" + key] for v in group.values())
        result[key] = {}
        for method in plasma:
            row = {
                name: balanced(
                    group,
                    lambda v, key=key, method=method, name=name: v["score"][key][
                        method
                    ][name],
                )
                for name in ["mae", "normalized", "bias", "log"]
            }
            result[key][method] = {**row, "factor": np.exp(row["log"])}
    if all(r["through"] for r in group.values()):
        tab = {}
        for m in methods:
            if not all(m in v["urine"] for v in group.values()):
                continue
            mae, bias = balanced(
                group,
                lambda v, m=m: [
                    abs(v["urine"][m] - v["observed"]),
                    v["urine"][m] - v["observed"],
                ],
            )
            tab[m] = {"mae": mae, "bias": bias}
        result["urine"] = tab
    return result


def decision(p):
    d = p["day"]
    z = p["late"]
    u = p["urine"]
    return {
        "better_late": bool(all(z["C"][key] < z["A"][key] for key in ("mae", "log"))),
        "within_day": bool(d["C"]["normalized"] - d["A"]["normalized"] <= 0.001),
        "recovery": bool(
            all(u["calibrated"]["mae"] < u[k]["mae"] for k in ("C", "constant"))
        ),
    }


def subset(data, keys):
    return {k: data[k] for k in keys}


def generate(verify=False):
    params = locked()["cases"]
    source = h.cohort()
    archive = h.d.pinned()
    cases = {}
    for k, r in source.items():
        a = params[k]
        np.testing.assert_allclose(
            a["early"], list(h.prefix(r).values()), atol=1.0e-9, rtol=0
        )
        if r["mg"] != a["mg"]:
            raise ValueError("Event")
        item = readout(archive, a, r["hours"], r["through"], verify)
        cases[k] = {
            **item,
            "study": r["study"],
            "observed": r["measured"],
            "measured_plasma": r["plasma"],
            "score": errors(r, item),
        }
    control = subset(cases, h.CONTROL)
    folds = calibrate(control, archive, params, verify)
    for k, v in folds.items():
        control[k]["urine"].update(v["predictions"])
    overall = aggregate(control, URINE + MATCH)
    # Exclude historical 50 mg groups in both training and scoring.
    small = {k: v for k, v in control.items() if v["mg"] <= 25}
    refits = calibrate(small, archive, params, verify)
    restricted = {
        k: {
            **v,
            "urine": {
                **{name: v["urine"][name] for name in URINE[:4]},
                **refits[k]["predictions"],
            },
        }
        for k, v in small.items()
    }
    groups = sorted({v["study"] for v in control.values()})
    return simplify(
        {
            "plan": h.PLAN,
            "digest": DIGEST,
            "source": archive["source"],
            "cases": cases,
            "folds": folds,
            "overall": overall,
            "decision": decision(overall),
            "small": aggregate(restricted, URINE + MATCH),
            "small_folds": refits,
            "test_arms": aggregate(subset(cases, h.PROFILE)),
            "formulations": aggregate(subset(cases, h.DEV)),
            "trials": {
                name: aggregate(
                    {k: v for k, v in control.items() if v["study"] == name},
                    URINE + MATCH,
                )
                for name in groups
            },
            "omit_test": {
                name: aggregate(
                    {k: v for k, v in control.items() if v["study"] != name},
                    URINE + MATCH,
                )
                for name in groups
            },
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--verify",
        action="store_true",
        help="Cross-check all states against SciPy expm.",
    )
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.verify:
        cli.error("Writing requires --verify")
    out = generate(args.verify)
    if args.write:
        with OUT.open("x") as stream:
            json.dump(out, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    print(out["decision"])
    for name in ("overall", "test_arms", "small"):
        v = out[name]
        print(name, v["n_day"], v["n_late"])
        for m in PLASMA:
            print(
                m,
                *(
                    round(v[q][m][z], 4)
                    for q in ["day", "late"]
                    for z in ["normalized", "mae", "factor"]
                ),
            )
        print({k: round(j["mae"], 3) for k, j in v.get("urine", {}).items()})


if __name__ == "__main__":
    main()
