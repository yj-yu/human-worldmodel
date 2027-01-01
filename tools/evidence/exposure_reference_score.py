"""Score the two locked fasted pairs through hour 24.

Any later extension must be separate. Run with --sources to verify the
converted numeric targets against external public curation files.
"""

from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np

from . import exposure_reference as f
from .exposure_train import simplify

LOCK = "92039685ae75dbdbb636c6b53201f53125a11ecd"
DIGEST = "f6941d7097fc67316779eef9fac8df0594a47b0eb9fa83400842f21d48da8579"
OUT = Path(__file__).with_suffix(".json")
METHODS = ("learned", "half", "fixed", "full", "copy", "scaled", "empirical")
STARTS = (
    "primary_primary",
    "alternative_alternative",
    "alternative_primary",
    "primary_alternative",
)
SHIFT = (0.97, 1.0, 1.03)


def locked(path=f.OUT):
    body = path.read_bytes()
    if hashlib.sha256(body).hexdigest() != DIGEST:
        raise ValueError("Prediction archive changed")
    raw = json.loads(body)
    if (
        raw["plan"] != f.PLAN
        or raw["deviation"] != f.DEVIATION
        or raw["revision"] != f.REV
        or raw["conversion"] != f.SCALE
    ):
        raise ValueError("Protocol changed")
    np.testing.assert_allclose(
        raw["training"]["weight"], f.learn()["weight"], atol=1e-9, rtol=0
    )
    return raw


def observations(folder):
    frozen = locked()
    result = {}
    for k, v in frozen["cases"].items():
        y = {}
        for row in f.rows(folder, k, "test"):
            h = f.source.clock(float(row["time"]))
            if not 0 < h <= 24:
                continue
            if h in y:
                raise ValueError("Duplicate target")
            y[h] = f.marker(row, k, "test") * f.SCALE
        np.testing.assert_allclose(
            [y[h] for h in f.SAMPLES], v["models"]["test"]["early"], atol=1.0e-7, rtol=0
        )
        result[k] = [[float(t), round(z, 10)] for t, z in sorted(y.items())]
    return result


def targets():
    data = json.loads(OUT.read_bytes())
    if data["lock"] != LOCK or data["sha256"] != DIGEST:
        raise ValueError("Score record changed")
    return data["observed"]


def match(clock, draws):
    times = draws[:, 0]
    if (
        np.ndim(clock) != 1
        or not len(clock)
        or not np.isfinite(clock).all()
        or not len(times)
        or not np.isfinite(times).all()
        or len(set(times)) != len(times)
        or not np.all(np.diff(clock) > 0)
        or min(times) <= 0
        or max(times) > 24
        or min(clock) <= 0
        or max(clock) > 24
    ):
        raise ValueError("Invalid sampling times")
    left = {j for j, h in enumerate(times) if h > 2}
    pairs = []
    missed = []
    for i, t in enumerate(clock):
        if t <= 2:
            continue
        radius = 0.06 if t <= 12 else 0.15
        candidates = [j for j in left if abs(times[j] - t) <= radius + 1.0e-10]
        if candidates:
            nearest = min(
                candidates, key=lambda j: (round(abs(times[j] - t), 10), times[j])
            )
            pairs.append((i, nearest))
            left.remove(nearest)
        else:
            missed.append(t)
    return (
        np.asarray(pairs, dtype=int).reshape(-1, 2),
        missed,
        sorted(times[j] for j in left),
    )


def stats(y, pred, peak):
    if (
        not 0 < peak < np.inf
        or len(y) == 0
        or y.shape != pred.shape
        or not np.isfinite([y, pred]).all()
        or min(y) <= 0
        or min(pred) <= 0
    ):
        raise ValueError("Incomplete evaluation")
    e = pred - y
    return {
        "mae": np.mean(abs(e)),
        "bias": np.mean(e),
        "normalized": np.mean(abs(e)) / peak,
        "log": np.mean(abs(np.log(pred / y))),
        "factor": np.exp(np.mean(abs(np.log(pred / y)))),
    }


def measure(clock, target, methods, details=True):
    if (
        target.ndim != 2
        or target.shape[1] != 2
        or not len(target)
        or not np.isfinite(target).all()
        or np.min(target[:, 1]) < 0
    ):
        raise ValueError("Invalid target")
    pairs, missed, unpaired = match(clock, target)
    ix, iy = pairs.T
    keep = target[iy, 1] > 0
    if keep.sum() < 4:
        raise ValueError("Not enough matched later means")
    p, q = ix[keep], iy[keep]
    z = target[q, 1]
    top = target[:, 1].max()
    if sorted(methods) != sorted(METHODS) or any(
        np.shape(row) != np.shape(clock) for row in methods.values()
    ):
        raise ValueError("Incomplete method set")

    def score(mask):
        return {
            k: stats(z[mask], np.asarray(methods[k])[p[mask]], top) for k in METHODS
        }

    all_points = score(np.ones(len(q), dtype=bool))
    if not details:
        return all_points
    h = target[q, 0]
    times = clock[p]
    mid = times <= 6
    return {
        "hours": times,
        "target_hours": h,
        "n": len(times),
        "peak": top,
        "unmatched_reference": missed,
        "unmatched_test": unpaired,
        "zeros": target[target[:, 1] == 0, 0],
        "all": all_points,
        "to6": score(mid) if mid.any() else None,
        "after6": score(~mid) if (~mid).any() else None,
        "mae_with_zeros": {
            k: np.mean(abs(np.asarray(methods[k])[ix] - target[iy, 1])) for k in METHODS
        },
        "residual": {k: np.asarray(methods[k])[p] - z for k in METHODS},
    }


def pool(scores):
    if not scores or any(row is None for row in scores):
        raise ValueError("No pooled evaluation")
    out = {}
    for name in METHODS:
        row = {
            field: np.mean([s[name][field] for s in scores])
            for field in ["mae", "bias", "normalized", "log"]
        }
        row["factor"] = np.exp(row["log"])
        out[name] = row
    return out


def decision(score, name):
    return bool(
        all(
            score[name][field] < score[control][field]
            for field in ["normalized", "log"]
            for control in ["fixed", "copy"]
        )
    )


def predict(row, w, choice, shift=1.0):
    if choice not in STARTS or shift not in SHIFT:
        raise ValueError("Unknown sensitivity")
    use, ref = choice.split("_")
    obs = np.asarray(row["reference"]) * np.where(
        np.array(row["hours"]) > 2, shift, 1.0
    )
    f0 = row["models"]["test"]
    g0 = row["models"]["reference"]
    methods = f.forecasts(
        np.asarray(f0["starts"][use]["plasma"]),
        np.asarray(g0["starts"][ref]["plasma"]),
        obs,
        w,
        row["scale"],
        np.asarray(f0["empirical"]),
    )
    if shift == 1:
        frozen = (
            row["predictions"] if choice == STARTS[0] else row["alternatives"][choice]
        )
        for name, z in methods.items():
            np.testing.assert_allclose(z, frozen[name], rtol=1.0e-9, atol=1.0e-8)
        return frozen
    return methods


def shifted(row, w, target):
    original = np.asarray(target)
    scores = []
    for dr, dt in itertools.product(SHIFT, repeat=2):
        obs = original.copy()
        obs[obs[:, 0] > 2, 1] *= dt
        methods = predict(row, w, STARTS[0], dr)
        scores.append(measure(np.array(row["hours"]), obs, methods, False))
    return scores


def sensitivity(groups):
    out = {}
    combined = [pool(pair) for pair in itertools.product(*groups)]
    for key in ["learned", "half"]:
        margins = np.array(
            [
                [
                    r[key][field] - r[control][field]
                    for control in ["fixed", "copy"]
                    for field in ["normalized", "log"]
                ]
                for r in combined
            ]
        )
        out[key] = {
            "settings": len(combined),
            "pass": int(sum(decision(r, key) for r in combined)),
            "win_counts": (margins < 0).sum(axis=0).tolist(),
            "min": margins.min(axis=0),
            "max": margins.max(axis=0),
        }
    return out


def alternate_reading(row):
    clock, ref = f.d.p.series(4)
    times = np.array(row["hours"])
    j = np.searchsorted(clock, times)
    np.testing.assert_array_equal(times, clock[j])
    delta = ref[j] - row["reference"]
    return {
        "hours": times,
        "difference": delta,
        "mae": np.mean(abs(delta)),
        "max": max(abs(delta)),
    }


def evaluate(values):
    base = locked()
    w = base["training"]["weight"]
    if values.keys() != base["cases"].keys():
        raise ValueError("Study selection")
    scores = {}
    for choice in STARTS:
        cases = {}
        for k, row in base["cases"].items():
            target = np.asarray(values[k])
            for time, y in zip(f.SAMPLES, row["models"]["test"]["early"], strict=True):
                np.testing.assert_allclose(
                    target[target[:, 0] == time, 1], [y], atol=1.0e-8, rtol=0
                )
            cases[k] = measure(
                np.asarray(row["hours"]), target, predict(row, w, choice)
            )
        combined = {
            section: pool([r[section] for r in cases.values()])
            for section in ["all", "to6", "after6"]
        }
        scores[choice] = {
            "cases": cases
            if choice == STARTS[0]
            else {k: v["all"] for k, v in cases.items()},
            "pooled": combined,
            "decision": {
                name: decision(combined["all"], name) for name in ("learned", "half")
            },
        }
    stress = [shifted(row, w, values[k]) for k, row in base["cases"].items()]
    return simplify(
        {
            "lock": LOCK,
            "sha256": DIGEST,
            "source": base["source"],
            "observed": values,
            "weight": w,
            "starts": scores,
            "reading": sensitivity(stress),
            "jiang_reread": alternate_reading(base["cases"]["jiang"]),
        },
        10,
    )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--sources", type=Path)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write and not args.sources:
        cli.error("Writing requires the external curation")
    out = evaluate(observations(args.sources) if args.sources else targets())
    if args.write:
        OUT.write_text(
            json.dumps(out, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        )
    elif args.sources and out["observed"] != targets():
        raise ValueError("Recorded measurements differ")
    for choice, r in out["starts"].items():
        print(choice, r["decision"])
    for k, v in out["starts"][STARTS[0]]["pooled"]["all"].items():
        print(k, v["mae"], v["normalized"], v["factor"])
    print("reading passes", {k: v["pass"] for k, v in out["reading"].items()})


if __name__ == "__main__":
    main()
