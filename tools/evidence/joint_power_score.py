"""Score held-out ±5° joint power. Only group results leave this module."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import joint_power_model as m
else:
    import joint_power_model as m

d = m.d
SEED = 71101
REPS = 10000


def compare(first, second):
    delta = first - second
    n = len(delta)
    if n < 5 or delta.shape != (n,) or not np.isfinite(delta).all():
        raise ValueError("Too few complete people")
    idx = np.random.Generator(np.random.PCG64(SEED)).integers(n, size=(REPS, n))
    lo, hi = np.quantile(delta[idx].mean(axis=1), [0.025, 0.975])
    return {
        "delta": float(delta.mean()),
        "low": float(lo),
        "high": float(hi),
        "improved": int((delta < 0).sum()),
        "people": n,
    }


def errors(pred, y, seconds, midpoint):
    err = np.abs(pred - y)
    work = m.integral(y, seconds)
    actual = np.abs(m.integral(pred, seconds) - work)
    estimated = np.abs(m.integral(pred, midpoint) - work)
    peaks = np.abs(m.peaks(pred) - m.peaks(y))

    def avg(z):
        return z.mean((0, 1, 2, 3)).tolist()

    return {
        "mae": float(err.mean()),
        "speed": err.mean((0, 2, 3, 4)).tolist(),
        "direction": err.mean((0, 1, 3, 4)).tolist(),
        "joint": err.mean((0, 1, 2, 4)).tolist(),
        "profile": err.mean((0, 4)).tolist(),
        "peaks": avg(peaks),
        "work": avg(actual),
        "workWithPredictedTime": avg(estimated),
    }


def stats(data):
    fits = m.forecast(m.endpoints(data))
    y = data.power[:, :, d.MID]
    t = data.duration[:, :, d.MID]
    n = len(y)
    paths = fits.paths
    metrics = {k: errors(p, y, t, fits.duration) for k, p in paths.items()}
    mae = {k: np.abs(p - y).mean((1, 2, 3, 4)) for k, p in paths.items()}
    pairs = {
        k: compare(loss, mae["midpoint"]) for k, loss in mae.items() if k != "midpoint"
    }
    pairs["midpointVsLevel"] = compare(mae["midpoint"], mae["level"])
    pairs["learnedVsTransfer"] = compare(mae["learned"], mae["transfer"])
    # Leave each recipient out, or leave out both recipient and donor.
    keep = ~np.eye(n, dtype=bool)

    def donor_mean(a):
        block = a[keep].reshape(n, n - 1, 3, 2, 3, d.PHASES)
        return np.abs(block - y[:, None]).mean((1, 2, 3, 4, 5))

    mismatch = donor_mean(fits.other)
    same = donor_mean(fits.paired[:, :, 0])
    other = donor_mean(fits.paired[:, :, 1])
    return {
        "people": n,
        "tasks": n * 6,
        "metrics": metrics,
        "vsMidpoint": pairs,
        "meanRetention": ((1 + fits.slope.mean(axis=0)) / 2).tolist(),
        "timingErrorSeconds": float(np.mean(abs(t - fits.duration))),
        "identity": {
            "one": {
                "own": float(mae["learned"].mean()),
                "other": float(mismatch.mean()),
                "contrast": compare(mae["learned"], mismatch),
            },
            "two": {
                "own": float(same.mean()),
                "other": float(other.mean()),
                "contrast": compare(same, other),
            },
        },
    }


def diagnostic(data):
    # Each person contributes a median curve. These are not individual stride maxima.
    work = m.integral(data.power, data.duration)
    power = data.power.mean(0)
    ankle = power[1, :, 2]
    net = (work[..., 0] - work[..., 1]).sum(3)
    increase = net[:, :, 4] > net[:, :, 0]
    return {
        "peakAnkle": ankle.max(1).tolist(),
        "peakPhase": (ankle.argmax(1) / 149).tolist(),
        "netWork": net.mean(0).tolist(),
        "upGreaterThanDown": int(increase.sum()),
        "comparisons": int(increase.size),
        "work": work.mean(0).tolist(),
        "peaks": m.peaks(data.power).mean(0).tolist(),
        "completeStance": np.isfinite(data.support).sum(axis=0).tolist(),
    }


def report(primary, subset, checks):
    return {
        "format": "hwm.joint-power.v1",
        "plan": d.PLAN,
        "archive": d.DIGEST,
        "speeds": list(d.SPEED.values()),
        "degrees": list(d.ANGLE.values()),
        "targetDegrees": [-5, 5],
        "joints": list(d.LABELS),
        "work": ["positive", "negativeMagnitude"],
        "seed": SEED,
        "replicates": REPS,
        "quality": checks,
        "diagnostic": diagnostic(primary),
        "primary": stats(primary),
        "sensitivity": stats(subset) if subset is not None else None,
    }


def summary(report):
    for key in ("primary", "sensitivity"):
        r = report[key]
        if r:
            print(
                key,
                r["people"],
                {k: round(v["mae"], 6) for k, v in r["metrics"].items()},
            )
            print("learned vs midpoint", r["vsMidpoint"]["learned"])
            print("own vs donor (symmetric)", r["identity"]["two"])
    q = report["diagnostic"]
    print("Up vs down", q["upGreaterThanDown"], q["comparisons"])


def encode(report):
    return json.dumps(report, allow_nan=False, sort_keys=True, indent=2) + "\n"


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("archive", type=Path)
    opt = cli.add_mutually_exclusive_group()
    opt.add_argument("--write", action="store_true")
    opt.add_argument("--check", action="store_true")
    args = cli.parse_args()
    result = report(*d.load(args.archive))
    summary(result)
    if args.write:
        d.RESULT.write_text(encode(result), encoding="utf-8")
    elif args.check and d.RESULT.read_text(encoding="utf-8") != encode(result):
        raise SystemExit("Stale joint power results")
