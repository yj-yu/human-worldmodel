"""Score pre-specified HuMet relative urine signal forecasts, by person."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import urine_signal_data as d
    from . import urine_signal_model as m
else:
    import urine_signal_data as d
    import urine_signal_model as m

SEED = 73101
REPS = 10000


def contrast(loss, base):
    x = loss - base
    if x.ndim != 1 or not np.isfinite(x).all():
        raise ValueError("Expected paired person losses")
    boot = np.random.default_rng(SEED).integers(0, len(x), size=(REPS, len(x)))
    a, b = np.quantile(x[boot].mean(1), [0.025, 0.975])
    return {
        "delta": x.mean(),
        "low": a,
        "high": b,
        "improved": int((x < 0).sum()),
        "people": len(x),
    }


def stats(pred, y):
    error = pred - y
    change = np.sign(pred) == np.sign(y)
    return {
        "mae": np.abs(error).mean(),
        "rmse": np.sqrt(np.mean(error**2)),
        "bias": error.mean(),
        "maeByEpisode": np.abs(error).mean(0).tolist(),
        "signMatches": int(change.sum()),
        "predictedUp": int((pred > 0).sum()),
        "correctUp": int(((pred > 0) & (y > 0)).sum()),
        "correctDown": int(((pred < 0) & (y < 0)).sum()),
        "actualUp": int((y > 0).sum()),
        "actualDown": int((y < 0).sum()),
        "signByEpisode": change.sum(0).tolist(),
        "medianPrediction": np.median(pred, axis=0).tolist(),
    }


def paired(traces, a, b):
    return contrast(traces[a], traces[b])


def trial(plasma, target):
    p = m.held(plasma, target)
    y = target.change
    errors = {k: np.abs(p[k] - y).mean(1) for k in m.CHANGE}
    endpoints = {k: p[k] for k in m.END}
    endpoints.update(
        {k: p[k] + target.before for k in ("mean", "glucose", "spot", "both", "panel")}
    )
    terminal = {k: np.abs(q - target.end).mean(1) for k, q in endpoints.items()}
    return {
        "change": {k: stats(p[k], y) for k in m.CHANGE},
        "vsMean": {k: paired(errors, k, "mean") for k in m.CHANGE if k != "mean"},
        "differences": {
            f"{a}-{b}": paired(errors, a, b)
            for a, b in [
                ("glucose", "start"),
                ("glucose", "median"),
                ("blood", "glucose"),
                ("kernel", "glucose"),
                ("hour2", "blood"),
                ("spot", "revert"),
                ("both", "glucose"),
                ("both", "spot"),
                ("panel", "both"),
                ("earlier", "glucose"),
            ]
        },
        "endpoint": {k: stats(q, target.end) for k, q in endpoints.items()},
        "vsEndMean": {
            k: paired(terminal, k, "endMean") for k in endpoints if k != "endMean"
        },
        "observed": {
            "rise": (y > 0).sum(0).tolist(),
            "unchanged": (y == 0).sum(0).tolist(),
            "quartiles": np.percentile(y, [25, 50, 75], axis=0).tolist(),
            "mean": y.mean(0).tolist(),
            "endMean": target.end.mean(0).tolist(),
            "beforeQuartiles": np.percentile(
                target.before, [25, 50, 75], axis=0
            ).tolist(),
        },
    }


def refits(plasma, target):
    delta = []
    for i in range(len(plasma)):
        keep = np.arange(len(plasma)) != i
        sub = target.take(keep)
        p = m.held(plasma[keep], sub)
        delta.append(
            [
                np.abs(sub.change - p[k]).mean() - np.abs(sub.change - p["mean"]).mean()
                for k in ("glucose", "both")
            ]
        )
    return {
        k: {"min": x.min(), "max": x.max(), "below": int((x < 0).sum())}
        for k, x in zip(("glucose", "both"), np.array(delta).T, strict=True)
    }


def identity(plasma, target):
    scores = m.assignments(plasma, target)
    return {
        "loss": {k: v.mean() for k, v in scores.items()},
        "glucose": paired(scores, "own", "other"),
        "both": paired(scores, "bothOwn", "bothOther"),
        "bloodOnlySwap": paired(scores, "bothOwn", "otherBlood"),
    }


def export(visits):
    """Coefficients and group summaries only, no kernel rows or traces."""
    target = visits.outcome("glucose")
    x = m.measurements(visits.plasma, target)
    a = visits.plasma
    return {
        "format": "hwm.urine-signal.fit.v1",
        "people": len(a),
        "target": "log2 change from pre-drink to +4 h in normalized spot urine glucose signal",
        "protocols": list(d.PROTOCOLS),
        "inputs": {
            "blood": ["plasma glucose, mg/dL", "plasma insulin, microU/mL"],
            "u": "log2 pre-drink urine signal relative to geometric day-one fasting reference",
            "insulin": "log2(1 + insulin)",
            "dg": "glucose at one hour minus baseline",
            "di": "transformed insulin at one hour minus transformed baseline",
        },
        "plasmaQuartiles": np.percentile(a, [25, 50, 75], axis=0).tolist(),
        "models": {
            k: m.fit(x[k], target.change).export(k)
            for k in ("start", "glucose", "blood", "hour2", "spot", "both", "panel")
        },
        "penalty": m.RIDGE,
    }


def clean(obj):
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [clean(v) for v in obj]
    if isinstance(obj, float):
        return round(float(obj), 10) + 0.0
    return obj


def encode(obj):
    return (
        json.dumps(clean(obj), sort_keys=True, indent=2, allow_nan=False) + "\n"
    ).encode()


def report(visits):
    plasma = visits.plasma
    y = visits.outcome("glucose")
    matrix = np.stack([visits.outcome(k).change for k in d.SIGNALS])
    cc = matrix - matrix.mean(1, keepdims=True)
    fit = encode(export(visits))
    result = {
        "format": "hwm.urine-signal.v1",
        "plan": d.PLAN,
        "source": d.h.RELEASE,
        "digest": hashlib.sha256(fit).hexdigest(),
        "people": len(plasma),
        "pairs": int(y.change.size),
        "spots": int(visits.spots[:, :, 0].size),
        "protocols": list(d.PROTOCOLS),
        "signals": list(d.SIGNALS),
        "bloodKeys": list(map(list, d.BLOOD)),
        "replicates": REPS,
        "seed": SEED,
        "kernelPenalty": m.KERNEL,
        "results": {k: trial(plasma, visits.outcome(k)) for k in d.SIGNALS},
        "correlation": np.corrcoef(cc.reshape(len(cc), -1)).tolist(),
        "omitOne": refits(plasma, y),
        "assignment": identity(plasma, y),
    }
    return fit, result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--write", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    fit, out = report(d.load(args.folder))
    for path, blob in ((d.FIT, fit), (d.RESULT, encode(out))):
        if args.write:
            path.write_bytes(blob)
        elif path.read_bytes() != blob:
            raise SystemExit(f"Stale {path.name}")
    print(out["people"], "people", out["pairs"], "paired observations")
    print("Primary comparison", clean(out["results"]["glucose"]["vsMean"]["glucose"]))


if __name__ == "__main__":
    main()
