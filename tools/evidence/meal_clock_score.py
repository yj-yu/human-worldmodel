"""Test frozen meal weights on Brno with participant-level uncertainty."""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_clock_fit as fit
else:
    import meal_clock_fit as fit

d = fit.data
TARGET = d.HERE / "meal_clock_results.json"
WEIGHTS = "1746c1a529d07c5cecbb1cfa732e18797f555815"
DIGEST = "48f27b760b36c043321955821e265fa6faf4349b8818e03d33d708609141ddad"
FIRST = 122175
REPEAT = 122176
DRAWS = 10000
REFIT = 2000


def interval(x):
    return np.quantile(x, [0.025, 0.975]).tolist()


def group(w, mask):
    good = mask.sum(1) > 0
    people, index = np.unique(w.person[good], return_inverse=True)
    sizes = np.bincount(index)
    nmask = mask[good].sum(1)

    def average(values):
        x = (values[good] * mask[good]).sum(1) / nmask
        if not np.isfinite(x).all():
            raise ValueError("Missing target or forecast")
        return np.bincount(index, weights=x) / sizes

    summary = {
        "people": len(people),
        "origins": int(good.sum()),
        "steps": int(mask.sum()),
        "pre_start": int((mask & ~w.valid).sum()),
    }
    return summary, average


def evaluate(w, pred, mask):
    result, average = group(w, mask)
    n = result["people"]
    if n < 5:
        return result
    errors = {key: average(abs(w.glucose - v)) for key, v in pred.items()}
    result["mae"] = {k: float(v.mean()) for k, v in errors.items()}
    result["mean_observed"] = float(average(w.glucose).mean())
    result["mean_prediction"] = {k: float(average(v).mean()) for k, v in pred.items()}
    draws = np.random.default_rng(FIRST).integers(0, n, (DRAWS, n))
    contrasts = {}
    for other, x in errors.items():
        if other == "elapsed":
            continue
        delta = errors["elapsed"] - x
        jack = (delta.sum() - delta) / (n - 1)
        gap = average(abs(pred["elapsed"] - pred[other]))
        contrasts[other] = {
            "difference": float(delta.mean()),
            "lower": int((delta < 0).sum()),
            "ties": int((delta == 0).sum()),
            "displacement": float(gap.mean()),
            "fixed95": interval(delta[draws].mean(1)),
            "omit_one": [float(jack.min()), float(jack.max())],
        }
    result["elapsed_minus"] = contrasts
    return result


def subsets(w):
    bins = w.elapsed
    scenarios = {
        "primary": w.valid,
        "first15": (bins > 0) & (bins <= 3),
        "next15": (bins > 3) & (bins <= 6),
        "after30": bins > 6,
        "single_known": w.valid & (w.single & w.known)[:, None],
        "early_start": w.valid & (w.first[:, None] <= 3),
        "late_start": w.valid & (w.first[:, None] > 3),
    }
    for j in (3, 6, 12):
        scenarios[f"issue_{j * 5}"] = np.broadcast_to(d.STEPS == j, w.glucose.shape)
    return scenarios


def refits(calibration, w, count=REFIT):
    """Refit only the calibrators. The two original GRUs are held fixed."""
    model = fit.Calibration(calibration)
    rng = np.random.default_rng(REPEAT)
    v = w.valid
    ii, jj = np.where(v)
    offset = w.elapsed[ii, jj] - 1
    _, idx, num = np.unique(w.person, return_inverse=True, return_counts=True)
    entry = idx[ii]
    size = len(num)
    mass = 1.0 / (v.sum(1)[ii] * num[entry])
    diff = w.empty[ii, jj] - w.glucose[ii, jj]
    delta = w.change[ii, jj]
    changes = {k: [] for k in ("shared", "issue", "full", "empty")}
    clocks = {k: [] for k in fit.CLOCKS}
    for _ in range(count):
        n = len(model.people)
        who = np.bincount(rng.integers(0, n, n), minlength=n)
        weights = model.fit(who)
        for k, a in weights.items():
            clocks[k].append(a)
        chosen = np.bincount(rng.integers(0, size, size), minlength=size)
        scalar = mass * chosen[entry] / size

        def error(gate, scalar=scalar):
            return (np.abs(diff + gate * delta) * scalar).sum()

        elapsed = error(weights["elapsed"][offset])
        changes["issue"].append(elapsed - error(weights["issue"][jj]))
        changes["shared"].append(elapsed - error(weights["shared"][0]))
        changes["full"].append(elapsed - error(1.0))
        changes["empty"].append(elapsed - error(0.0))
    return {
        "draws": count,
        "seed": REPEAT,
        "elapsed_minus95": {k: interval(v) for k, v in changes.items()},
        "weight95": {
            k: np.quantile(rows, [0.025, 0.975], axis=0).T.tolist()
            for k, rows in clocks.items()
        },
    }


def apply(w, result):
    pred = fit.predict(w, result["parameters"])
    return {k: evaluate(w, pred, mask) for k, mask in subsets(w).items()}


def scores(root, source):
    raw = fit.FIT.read_bytes()
    if sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Frozen fit")
    params = json.loads(raw)
    if params != fit.fit(root):
        raise ValueError("Duke training changed")
    calibration = d.make(root, "duke")
    target = d.make(root, "brno", source)
    result = {
        "plan": d.PLAN,
        "weights": WEIGHTS,
        "digest": DIGEST,
        "draws": DRAWS,
        "seed": FIRST,
        "target": "Saclova et al., BUT CGM v1.0.0, PhysioNet. doi 10.13026/hv8f-3w60. CC BY 4.0. Matched five-minute bins and aggregate errors by Human Worldmodel.",
        "coverage": target.coverage(),
        "brno": apply(target, params),
    }
    main = result["brno"]["primary"]
    result["feasibility_only"] = main["people"] < 10 or main["origins"] < 200
    if not result["feasibility_only"]:
        result["refit"] = refits(calibration, target)
    return d.f.base.rounded(result)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("brno", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    result = scores(d.d.files.outside(args.root), args.brno)
    if args.check:
        if json.loads(TARGET.read_bytes()) != result:
            raise ValueError("Transfer changed")
    else:
        TARGET.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(result["coverage"])
    print(result["brno"]["primary"].get("elapsed_minus", {}).get("shared"))


if __name__ == "__main__":
    main()
