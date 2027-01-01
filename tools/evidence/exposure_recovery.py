"""Transfer the locked portal model from fed data to parent recovery in urine."""

from __future__ import annotations

import argparse
import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from . import exposure_entry as e
from . import exposure_late as l
from . import exposure_recovery_inputs as src
from .exposure_train import simplify

OUT = Path(__file__).with_suffix(".json")
LOCK = "34cceaaff93a1aedd91f4650aa83f28372203f6b"
SCHEDULES = {"prior": (), "early": l.BASE, "late": l.PANEL, "entry": l.PANEL}
PLASMA = (*SCHEDULES, "scale")
SETTING = (0.08, 0.02)
HOURS = (
    0.0,
    0.25,
    0.33,
    0.5,
    0.67,
    0.75,
    1.0,
    1.5,
    2.0,
    2.5,
    3.0,
    4.0,
    6.0,
    8.0,
    10.0,
    12.0,
    14.0,
    16.0,
    24.0,
)


@lru_cache(maxsize=12)
def support(events, meal="fast", order=3):
    if meal == "fed":
        return l.model.bank(HOURS, events, 4, "release", order)
    if meal != "fast":
        raise ValueError("Unknown meal")
    return l.model.assemble(HOURS, events, 1, "direct", l.model.w.prior("fast", order))


def forecast(net, mg, initial):
    # Program boundary. No urinary observations or future plasma values.
    if sorted(initial) != [1, 2, 4, 6]:
        raise ValueError("Missing early values")
    cp, urine = {}, {}
    # An earlier event may have left both residual mass and accumulated
    # excretion. Keep its future contribution, subtract the predose sink.
    if net.clock[0] != 0.0 or net.clock[-1] != 24.0:
        raise ValueError("Clock")
    loss = (net.parent - net.parent[:, [0]]) * 100
    area, quantile, neff = {}, {}, {}
    for k, panel in SCHEDULES.items():
        if k == "prior":
            coef = net.weights
            neff[k] = 1.0 / (coef @ coef)
        else:
            sd, six = SETTING if k == "entry" else (0.0, 0.09)
            z = e.update(net, mg, panel, [initial[h] for h in panel], sd, six)
            coef = z.prob * z.mean
            neff[k] = 1.0 / (z.prob @ z.prob)
            if k == "entry":
                quantile = {
                    "parent24": [z.quantile(loss[:, -1], p) for p in (0.05, 0.95)],
                    "plasma": [
                        [z.quantile(mg * v, p) for p in (0.05, 0.95)]
                        for v in net.plasma[:, net.clock > 6].T
                    ],
                    "fraction": float(coef @ net.absorbed),
                }
        cp[k] = mg * (coef @ net.plasma)
        urine[k] = coef @ loss
        area[k] = mg * (coef @ net.area)
    cp["scale"] = cp["prior"] * (initial[6] / cp["prior"][net.clock == 6][0])
    return {
        "plasma": cp,
        "urine": urine,
        "area": area,
        "range": quantile,
        "effective": neff,
    }


def position(times, clock):
    idx = np.searchsorted(clock, times)
    if np.any(idx >= len(clock)) or not np.array_equal(clock[idx], times):
        raise ValueError("Clock does not cover draws")
    return idx


def compare(k, obs, meal="fast", order=3):
    arm = src.ARMS[k]
    net = support(arm.repeats, meal, order)
    values = obs["plasma"]
    initial = {t: float(values[t]) for t in (1, 2, 4, 6)}
    pred = forecast(net, arm.mg, initial)
    t = np.array(sorted(h for h, y in values.items() if 0 < h <= 24.0 and y > 0))
    if sum(t > 6) < 3:
        raise ValueError("Insufficient late markers")
    idx = position(t, net.clock)
    actual = np.array([values[h] for h in t])
    ok = t > 6
    scores = {
        m: l.d.W.score(cp[idx], actual, t, 6) | {"n": int(ok.sum())}
        for m, cp in pred["plasma"].items()
    }
    lateix = position(t[ok], net.clock[net.clock > 6])
    lo, hi = np.array(pred["range"]["plasma"])[lateix].T
    inside = int(np.sum((lo <= actual[ok]) & (actual[ok] <= hi)))
    urine = obs["urinary"]
    collection = sorted(urine)
    m = position(collection, net.clock)
    if urine and not 24.0 in urine:
        raise ValueError("Need full collection")
    return {
        "trial": arm.name,
        "mg": arm.mg,
        "repeats": arm.repeats,
        "meal": meal,
        "plasma": {
            "time": t[ok],
            "observed": actual[ok],
            "inputs": list(initial.values()),
            "peak": max(actual),
            "scores": scores,
            "methods": {k: v[idx[ok]] for k, v in pred["plasma"].items()},
            "low": lo,
            "high": hi,
            "inside": inside,
        },
        "urine": {
            "time": collection,
            "observed": [urine[h] for h in collection],
            "methods": {k: v[m] for k, v in pred["urine"].items()},
            "at24": {k: v[-1] for k, v in pred["urine"].items()},
            "range": pred["range"]["parent24"],
            "difference": obs["difference"],
        },
        "effective": pred["effective"],
        "area": pred["area"],
        "fraction": pred["range"]["fraction"],
    }


def urinary_summary(cases, fda=False):
    studies = {}
    for k, row in cases.items():
        one = row["urine"]
        values = one["observed"]
        if fda and k in src.FDA_FRACTION:
            y = src.FDA_FRACTION[k]
        elif values:
            y = values[-1]
        else:
            continue
        if not y > 0:
            raise ValueError("Parent recovery must be positive")
        errors = {n: one["at24"][n] - y for n in SCHEDULES}
        lo, hi = one["range"]
        studies.setdefault(row["trial"], []).append(
            {**errors, "inside": int(lo <= y <= hi)}
        )
    groups = {
        k: {
            n: {
                "mae": np.mean([abs(r[n]) for r in rows]),
                "bias": np.mean([r[n] for r in rows]),
            }
            for n in SCHEDULES
        }
        for k, rows in studies.items()
    }
    return {
        "n": sum(map(len, studies.values())),
        "inside": sum(r["inside"] for rows in studies.values() for r in rows),
        "trials": groups,
        "mean": {
            n: {m: np.mean([v[n][m] for v in groups.values()]) for m in ("mae", "bias")}
            for n in SCHEDULES
        },
    }


def plasma_summary(cases):
    groups = {}
    for v in cases.values():
        groups.setdefault(v["trial"], []).append(v["plasma"]["scores"])
    trials = {
        k: {n: l.d.pooled([z[n] for z in rows]) for n in PLASMA}
        for k, rows in groups.items()
    }
    return {
        "n": sum(row["plasma"]["scores"]["entry"]["n"] for row in cases.values()),
        "inside": sum(row["plasma"]["inside"] for row in cases.values()),
        "trials": trials,
        "mean": {n: l.d.pooled([z[n] for z in trials.values()]) for n in PLASMA},
    }


def criteria(plasma, urine):
    cp = plasma["mean"]
    up = urine["mean"]
    a = (
        all(
            cp["entry"][x] < cp[k][x]
            for x in ("normalized", "log")
            for k in ("late", "scale")
        )
        and cp["entry"]["normalized"] < cp["early"]["normalized"]
    )
    b = all(up["entry"]["mae"] < up[k]["mae"] for k in ("prior", "early", "late"))

    def verdict(q, success):
        if len(q["trials"]) < 2:
            return "inconclusive"
        return "passed" if success else "failed"

    return {"plasma": verdict(plasma, a), "urine": verdict(urine, b)}


def endpoints(cases):
    p = plasma_summary(cases)
    u = urinary_summary(cases)
    return {"plasma": p, "urine": u, "criteria": criteria(p, u)}


def run(folder):
    data = src.study(folder)
    cases = {k: compare(k, row) for k, row in data.items()}
    uncertain = {"brand", "friedrich"}
    alt = {
        k: compare(k, v, "fed") if k in uncertain else cases[k] for k, v in data.items()
    }
    return {
        "lock": LOCK,
        "curation": src.c.COMMIT,
        "cases": cases,
        "main": endpoints(cases),
        "omit_seman": endpoints(
            {k: v for k, v in cases.items() if not k.startswith("seman")}
        ),
        "meal_sensitivity": endpoints(alt),
        "all_fed": endpoints({k: compare(k, v, "fed") for k, v in data.items()}),
        "fda_sensitivity": urinary_summary(cases, True),
        "flag": src.label_check(folder),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    payload = simplify(run(a.folder))
    a.out.write_text(json.dumps(payload, indent=2, allow_nan=False) + "\n")
    for k in ("main", "omit_seman", "meal_sensitivity", "all_fed"):
        print(
            k,
            payload[k]["criteria"],
            [
                round(v["normalized"] * 100, 2)
                for v in payload[k]["plasma"]["mean"].values()
            ],
            [round(v["mae"], 2) for v in payload[k]["urine"]["mean"].values()],
        )
