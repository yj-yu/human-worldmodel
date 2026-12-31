"""Evaluate the frozen external ramp study on verified local files."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import ramp_transfer_model as m
else:
    import ramp_transfer_model as m

d = m.d
PLAN = "097918a81c3af716ee964a19a404bbf0ab33f189"
SEED = 72101
REPS = 10000


def compare(a, b):
    delta = a - b
    n = len(delta)
    if delta.shape != (n,) or n < 5 or not np.isfinite(delta).all():
        raise ValueError("Expected one loss per eligible person")
    gen = np.random.Generator(np.random.PCG64(SEED))
    boot = delta[gen.integers(n, size=(REPS, n))].mean(1)
    lo, hi = np.quantile(boot, [0.025, 0.975])
    return {
        "delta": float(delta.mean()),
        "low": float(lo),
        "high": float(hi),
        "improved": int((delta < 0).sum()),
        "people": n,
    }


def positive(a):
    return np.maximum(a.max(-1), 0)


def metrics(y, t):
    err = np.abs(t - y)
    return {
        "mae": float(err.mean()),
        "direction": err.mean((0, 2, 3)).tolist(),
        "joint": err.mean((0, 1, 3)).tolist(),
        "byCondition": err.mean((0, 3)).tolist(),
        "generation": float(np.abs(positive(y) - positive(t)).mean()),
        "absorption": float(np.abs(positive(-y) - positive(-t)).mean()),
    }


def score(paths, t):
    losses = {k: np.abs(y - t).mean((1, 2, 3)) for k, y in paths.items()}
    return {
        "metrics": {k: metrics(y, t) for k, y in paths.items()},
        "frozenVs": {
            k: compare(losses["frozen"], loss)
            for k, loss in losses.items()
            if k != "frozen"
        },
    }


def shifts(a):
    return [int(a.min()), int(a.max())]


def assess(target, source):
    result = {"quality": target.quality}
    if len(target.power) < 5:
        return result
    p = m.forecast(target, source)
    y = target.power[:, 1:]
    own, donor = p.swapped.T
    result.update(
        {
            "lag": shifts(p.shifts),
            "pairLag": shifts(p.pair_shifts),
            "local": score(p.local, y),
            "direct": [
                score({k: a[:, j] for k, a in p.direct.items()}, y) for j in range(3)
            ],
            "identity": {
                "own": float(own.mean()),
                "donor": float(donor.mean()),
                "ownVsDonor": compare(own, donor),
            },
        }
    )
    return result


def report(primary, filtered, source):
    return {
        "format": "hwm.ramp-transfer.v1",
        "plan": PLAN,
        "source": json.loads(d.FROZEN.read_bytes()),
        "target": json.loads(d.FILES.read_bytes())["doi"],
        "tasks": d.TASKS,
        "directions": [-10, 10],
        "directLag": m.FIXED,
        "seed": SEED,
        "replicates": REPS,
        "primary": assess(primary, source),
        "filtered": assess(filtered, source),
    }


def encode(r):
    return json.dumps(r, allow_nan=False, indent=2, sort_keys=True) + "\n"


def show(r):
    for key in ("primary", "filtered"):
        q = r[key]
        print(key, q["quality"])
        if "local" in q:
            for k, v in [("local", q["local"]), ("direct 1.0", q["direct"][1])]:
                print(k, {a: round(b["mae"], 6) for a, b in v["metrics"].items()})
                print(v["frozenVs"]["group"])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("treadmill", type=Path)
    cli.add_argument("overground", type=Path)
    out = cli.add_mutually_exclusive_group()
    out.add_argument("--check", action="store_true")
    out.add_argument("--write", action="store_true")
    args = cli.parse_args()
    trained = d.train(d.d.load(args.treadmill)[0])
    result = report(*d.load(args.overground), trained)
    show(result)
    if args.write:
        d.RESULT.write_text(encode(result), encoding="utf-8")
    if args.check and d.RESULT.read_bytes() != encode(result).encode("utf-8"):
        raise SystemExit("Stale ramp results")
