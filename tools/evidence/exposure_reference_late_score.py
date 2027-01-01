"""Measure late formulation predictions after checking both time locks."""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_reference as f
from . import exposure_reference_late as late
from . import exposure_reference_score as s
from .exposure_train import simplify

LOCK = "8d04b8c8fd31ece72f4b234a40eda1e9b709058c"
DIGEST = "183be5af9577a629c3405e27aff5ee99658053755ed555d5f2636e4b856f0c13"
OUT = Path(__file__).with_suffix(".json")
ALL = s.METHODS + late.EXTRA
STEP = {"chen": 0.5, "jiang": 0.05}


def locked(path=late.OUT):
    prior, _ = late.inputs()
    body = path.read_bytes()
    if hashlib.sha256(body).hexdigest() != DIGEST:
        raise ValueError("Late archive changed")
    data = json.loads(body)
    if (
        data["plan"] != late.PLAN
        or data["model"] != s.DIGEST
        or data["through_day"] != late.THROUGH_DAY
        or data["weight"] != prior["training"]["weight"]
    ):
        raise ValueError("Input archive changed")
    return data


def observations(folder):
    data = locked()
    if folder is None:
        saved = json.loads(OUT.read_bytes())
        if saved["lock"] != LOCK or saved["sha256"] != DIGEST:
            raise ValueError("Score record changed")
        return {k: np.array(v["test_raw"]) for k, v in saved["cases"].items()}
    values = {}
    for k, v in data["cases"].items():
        np.testing.assert_array_equal(
            late.read(folder, k, "reference"), v["reference_raw"]
        )
        values[k] = late.read(folder, k, "test")
    return values


def check(row, y):
    if y.shape != (len(row["hours"]),) or not np.isfinite(y).all() or min(y) < 0:
        raise ValueError("Incorrect late series")


def forecasts(row, w, choice, dR=0.0):
    if choice not in s.STARTS:
        raise ValueError("Start")
    R = np.asarray(row["reference"])
    a = 1 + dR / R
    if not np.isfinite(a).all() or np.min(a) <= 0:
        raise ValueError("Invalid shifted reference")
    raw = {**row["starts"][choice], **row["extra"]}
    used = {
        "learned": w,
        "half": 0.5,
        "full": 1.0,
        "scaled": 1.0,
        "copy": 1.0,
        "ratio24": 1.0,
    }
    return {name: np.array(raw[name]) * a ** used.get(name, 0.0) for name in ALL}


def score(pred, y, mask):
    if not np.any(mask):
        return None
    v = y[mask]
    positive = v > 0
    if not np.any(positive):
        return None
    results = {}
    for name, values in pred.items():
        z = values[mask]
        if min(z) <= 0 or not np.isfinite(z).all():
            raise ValueError("Predictions")
        log = np.mean(abs(np.log(z[positive] / v[positive])))
        results[name] = {
            "mae": np.mean(abs(z - v)),
            "bias": np.mean(z - v),
            "log": log,
            "factor": np.exp(log),
        }
    return results


def compare(group):
    trials = list(group)
    if not trials or any(r is None for r in trials):
        return None
    out = {}
    for name in ALL:
        values = {
            k: np.mean([g[name][k] for g in trials]) for k in ("mae", "bias", "log")
        }
        out[name] = {**values, "factor": np.exp(values["log"])}
    return out


def better(a, b):
    return bool(a["mae"] < b["mae"] and a["log"] < b["log"])


def judgement(pool):
    return {
        name: "learned"
        if better(pool["learned"], pool[name])
        else name
        if better(pool[name], pool["learned"])
        else "split"
        for name in ALL[1:]
    }


def stress(data, y):
    groups = []
    for k, row in data["cases"].items():
        options = []
        for dR, dy in itertools.product([-STEP[k], 0.0, STEP[k]], repeat=2):
            z = y[k] + dy
            if min(z) <= 0 or min(row["reference"]) + dR <= 0:
                continue
            p = forecasts(row, data["weight"], s.STARTS[0], dR)
            options.append(score(p, z, z > 0))
        groups.append(options)
    shifts = [judgement(compare(pair)) for pair in itertools.product(*groups)]
    return {
        "settings": 9 ** len(groups),
        "valid": len(shifts),
        "wins": {
            name: {
                key: sum(r[name] == key for r in shifts)
                for key in ("learned", name, "split")
            }
            for name in ALL[1:]
        },
    }


def evaluate(raw):
    data = locked()
    if set(raw) != set(late.HOURS):
        raise ValueError("Study set")
    y = {k: np.array(v, dtype=float) * f.SCALE for k, v in raw.items()}
    cases = {}
    for k, row in data["cases"].items():
        t = np.asarray(row["hours"])
        np.testing.assert_array_equal(t, late.HOURS[k])
        z = y[k]
        check(row, z)
        R = np.array(row["reference"])
        keep = (R >= 2) & (z >= 2)
        methods = {key: forecasts(row, data["weight"], key) for key in s.STARTS}
        stats = {key: score(m, z, z >= 0) for key, m in methods.items()}
        if any(m is None for m in stats.values()):
            raise ValueError("No positive pair")
        base = methods[s.STARTS[0]]
        outside = (R < 2) | (R > 1500) | (z < 2) | (z > 1500)
        cases[k] = {
            "hours": t,
            "observed": z,
            "zero": t[z == 0],
            "jiang_range_flags": t[outside] if k == "jiang" else None,
            "excluded_below_two": t[~keep],
            "score": stats,
            "at_least_two": score(base, z, keep),
            "residual": {name: v - z for name, v in base.items()},
        }
    pool = {key: compare([r["score"][key] for r in cases.values()]) for key in s.STARTS}
    two = compare([r["at_least_two"] for r in cases.values()])
    out = simplify(
        {
            "lock": LOCK,
            "sha256": DIGEST,
            "source": data["source"],
            "cases": cases,
            "pooled": pool,
            "decision": {key: judgement(group) for key, group in pool.items()},
            "at_least_two": two,
            "stress": stress(data, y),
        },
        10,
    )
    for k, v in raw.items():
        out["cases"][k]["test_raw"] = np.asarray(v).tolist()
    return out


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.sources:
        cli.error("Writing requires the external curation")
    result = evaluate(observations(args.sources))
    if args.write:
        with OUT.open("x") as stream:
            json.dump(result, stream, ensure_ascii=False, indent=2, allow_nan=False)
            stream.write("\n")
    elif args.sources:
        for k, v in observations(None).items():
            np.testing.assert_array_equal(result["cases"][k]["test_raw"], v)
    for k, v in result["pooled"][s.STARTS[0]].items():
        more = result["at_least_two"]
        print(
            k,
            v["mae"],
            v["factor"],
            *((more[k]["mae"], more[k]["factor"]) if more else ()),
        )
    print(result["stress"])


if __name__ == "__main__":
    main()
