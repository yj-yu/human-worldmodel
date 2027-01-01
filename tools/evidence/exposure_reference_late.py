"""Extend the two locked early projections to later reference draws.

Only the reference files are needed here. The three extra benchmarks
can use the archived test values through the 24 h draw.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from . import exposure_reference as f
from . import exposure_reference_score as s
from .exposure_train import simplify

PLAN = "fae68c9d1cf83515feaea2225ca6476a01f6f0f4"
THROUGH_DAY = "24030a50d5b51c333b768b4f5ac3abc0a9091039dcde0b4865ed7051f3bb9c04"
HOURS = {"chen": (36.0, 48.0, 72.0), "jiang": (34.0, 48.0)}
SITES = {"deep_mg": "deep", "parent_urine_mg": "urine", "other_mg": "other"}
EXTRA = ("ratio24", "exp12", "closest")
OUT = Path(__file__).with_name("exposure_reference_late_fit.json")


def inputs():
    if hashlib.sha256(s.OUT.read_bytes()).hexdigest() != THROUGH_DAY:
        raise ValueError("Through-day inputs changed")
    fit = s.locked()
    test = s.targets()
    for case in HOURS:
        if max(t for t, _ in test[case]) != 24:
            raise ValueError("Input beyond 24 h")
    return fit, test


def read(folder, k, arm):
    by_time = {}
    for row in f.rows(folder, k, arm):
        h = float(row["time"])
        if h <= 24:
            continue
        if h in by_time or h not in HOURS[k]:
            raise ValueError("Unexpected or duplicate late time")
        by_time[h] = f.marker(row, k, arm)
    if tuple(sorted(by_time)) != HOURS[k]:
        raise ValueError("Incomplete late series")
    return np.array([by_time[h] for h in HOURS[k]])


def profile(archive, mg, path, clock, verify):
    op = f.d.rates(archive, f.NEUTRAL, path["factors"])
    i = f.d.INDEX
    # d.rates converts the source min^-1 rates to h^-1.
    states = np.stack([f.o.STEP(op, h)[i["input"]] for h in clock]) * mg
    if not np.isfinite(states).all() or states.min() < 0:
        raise ArithmeticError("Amount")
    np.testing.assert_allclose(states.sum(axis=1), mg, atol=1.0e-10, rtol=0)
    if verify:
        from scipy.linalg import expm

        for h, v in zip(clock, states, strict=True):
            np.testing.assert_allclose(
                mg * expm(h * op)[i["input"]], v, rtol=2.0e-8, atol=1.0e-9
            )
    volume = archive["systems"][f.NEUTRAL]["volumes"]["vein"]
    curves = {k: states[:, i[source]] for k, source in SITES.items()}
    curves["plasma"] = states[:, i["vein"]] * 1000 / volume
    for k, v in curves.items():
        np.testing.assert_allclose(v[0], path[k][-1], rtol=1.0e-8, atol=1.0e-9)
    if np.any(np.diff(curves["parent_urine_mg"]) < 0):
        raise ArithmeticError("Cumulative exit")
    return {k: v[1:] for k, v in curves.items()}


def closest(test_models, y24):
    return min(f.STARTS, key=lambda key: abs(test_models[key]["plasma"][-1] - y24))


def predict(archive, k, row, y, raw, weight, verify=False):
    t = np.array(HOURS[k])
    if np.shape(raw) != t.shape or np.min(raw) <= 0 or not np.isfinite(raw).all():
        raise ValueError("Missing reference")
    if not all(0 < h <= 24 and value > 0 for h, value in y):
        raise ValueError("Through-day boundary")
    prior = dict(y)
    if len(prior) != len(y) or not {12.0, 24.0} <= prior.keys():
        raise ValueError("Missing landmark")
    if row["hours"][-1] != 24 or row["mg"] != f.MG[k]:
        raise ValueError("Unknown protocol")
    R = raw * f.SCALE
    clock = np.r_[24.0, t]
    mg = row["mg"]
    bank = f.d.fit.Bank("fast", mg)
    models = {}
    for arm, data in row["models"].items():
        posterior = bank.update(data["early"])
        mu = posterior.mean(bank.design(clock))
        np.testing.assert_allclose(mu[0], data["empirical"][-1], rtol=1.0e-8)
        models[arm] = {
            "empirical": mu[1:],
            "starts": {
                name: profile(archive, mg, path, clock, verify)
                for name, path in data["starts"].items()
            },
        }
    test = models["test"]["starts"]
    ref = models["reference"]["starts"]
    pred = {}
    for key in s.STARTS:
        a, b = key.split("_")
        pred[key] = f.forecasts(
            test[a]["plasma"],
            ref[b]["plasma"],
            R,
            weight,
            row["scale"],
            models["test"]["empirical"],
        )
    nearest = closest(row["models"]["test"]["starts"], prior[24])
    extra = {
        "ratio24": R * prior[24] / row["reference"][-1],
        "exp12": prior[24] * (prior[24] / prior[12]) ** ((t - 24) / 12),
        "closest": test[nearest]["plasma"],
    }
    return {
        "mg": mg,
        "hours": t,
        "reference": R,
        "models": models,
        "starts": pred,
        "extra": extra,
        "closest": nearest,
        "test_12_24": [prior[12], prior[24]],
        "reference24": row["reference"][-1],
    }


def generate(folder=None, verify=False):
    base, early = inputs()
    archive = f.d.pinned()
    w = base["training"]["weight"]
    if folder is None:
        saved = json.loads(OUT.read_bytes())["cases"]
        refs = {k: np.array(saved[k]["reference_raw"]) for k in HOURS}
    else:
        refs = {k: read(folder, k, "reference") for k in HOURS}
    cases = {
        k: predict(archive, k, base["cases"][k], early[k], v, w, verify)
        for k, v in refs.items()
    }
    out = simplify(
        {
            "plan": PLAN,
            "source": base["source"],
            "revision": f.REV,
            "through_day": THROUGH_DAY,
            "model": s.DIGEST,
            "weight": w,
            "cases": cases,
        },
        10,
    )
    for k, v in refs.items():
        out["cases"][k]["reference_raw"] = v.tolist()
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument(
        "--verify", action="store_true", help="Check the full state against SciPy"
    )
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not (args.sources and args.verify):
        cli.error("Writing requires --sources and --verify")
    result = generate(args.sources, args.verify)
    if args.write:
        with OUT.open("x") as fh:
            json.dump(result, fh, ensure_ascii=False, allow_nan=False, indent=2)
            fh.write("\n")
    else:
        saved = json.loads(OUT.read_bytes())
        for k, v in result["cases"].items():
            for method, values in v["starts"][s.STARTS[0]].items():
                np.testing.assert_allclose(
                    values,
                    saved["cases"][k]["starts"][s.STARTS[0]][method],
                    rtol=1.0e-8,
                )
    for k, v in result["cases"].items():
        print(k, v["hours"], v["closest"])
        for name, values in {**v["starts"][s.STARTS[0]], **v["extra"]}.items():
            print(name, np.round(values, 4))


if __name__ == "__main__":
    main()
