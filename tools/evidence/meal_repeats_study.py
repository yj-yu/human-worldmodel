"""Person-balanced errors and sensitivities for the paired meal experiment."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

if __package__:
    from . import meal_repeats as m
    from . import meal_repeats_data as data
    from . import meal_repeats_plot as plot
else:
    import meal_repeats as m
    import meal_repeats_data as data
    import meal_repeats_plot as plot

PROTOCOL = "b5f21111bc299c71793d915a82ea1f25444a74e5"
OUTPUT = Path(__file__).with_name("meal_repeats_results.json")
SEED = 20261221
EPS = 1e-10


def contrast(new, base):
    if len(new) < 2 or new.shape != base.shape or new.ndim != 1:
        raise ValueError("Expected paired scores")
    d = new - base
    rng = np.random.default_rng(SEED)
    draws = rng.choice(d, (10000, len(d)), replace=True).mean(axis=1)
    return {
        "delta": d.mean(),
        "limits": np.quantile(draws, [0.025, 0.975]),
        "improved": np.sum(d < -EPS),
        "tied": np.sum(np.abs(d) <= EPS),
        "people": len(d),
    }


def direction(x, y):
    # Mean difference near zero is ambiguous and receives half credit.
    tie = (np.abs(x) < EPS) | (np.abs(y) < EPS)
    return np.where(tie, 0.5, np.sign(x) == np.sign(y)).mean()


def participant(y, forecasts):
    diff = m.difference(y)
    result = {}
    gaps = {k: m.difference(v) for k, v in forecasts.items()}
    gaps["zero"] = np.zeros_like(diff)
    e = gaps["scale"] - diff
    for k, delta in gaps.items():
        err = delta - diff
        revision = delta - gaps["scale"]
        summary = {
            "mae": np.abs(err).mean(),
            "byMinute": np.abs(err).mean(axis=0),
            "meanGapMAE": np.abs(err.mean(axis=1)).mean(),
            "directionAgreement": direction(delta.mean(axis=1), diff.mean(axis=1)),
            "mse": np.square(err).mean(),
            "revisionMSE": np.square(revision).mean(),
            "crossTerm": 2 * (e * revision).mean(),
            "mseChange": np.square(err).mean() - np.square(e).mean(),
        }
        if k != "zero":
            summary["levelMAE"] = np.abs(forecasts[k] - y).mean()
        if (
            abs(summary["revisionMSE"] + summary["crossTerm"] - summary["mseChange"])
            > 1e-8
        ):
            raise ValueError("Error decomposition")
        result[k] = summary
    return result


def primary(runs):
    def loss(run, method):
        err = run.inputs.predict(run.params[method]) - run.truth
        return np.abs(m.difference(err)).mean()

    return np.mean([loss(r, "both") - loss(r, "scale") for r in runs])


def score(runs):
    if len(runs) < 2:
        raise ValueError("Insufficient pairs")
    table = [participant(r.truth, r.predictions()) for r in runs]
    stats, errors, coef = {}, {}, {}
    for name, entry in table[0].items():
        stats[name] = {k: np.mean([v[name][k] for v in table], axis=0) for k in entry}
        errors[name] = np.array([v[name]["mae"] for v in table])
        if name not in (*m.DEFAULTS, "zero"):
            params = np.array([r.params[name] for r in runs])
            coef[name] = {
                "min": params.min(axis=0),
                "max": params.max(axis=0),
                "mean": params.mean(axis=0),
            }
    # The primary comparison is both minus scale. Others describe
    # changes with respect to the training mean or simple shrinkage.
    paired = {
        k: {b: contrast(v, errors[b]) for b in ["mean", "scale", "shrink"] if b != k}
        for k, v in errors.items()
    }
    return {
        "people": len(runs),
        "pairs": sum(len(r.truth) for r in runs),
        "metrics": stats,
        "minus": paired,
        "coefficients": coef,
    }


def settings(wu, rice, raw, hall):
    # Inputs are panel, folds supplied by, modifiers. Wu and Hall
    # participant labels are never linked. Only three pairs of global
    # slopes travel from Wu to the Hall sensitivity analysis.
    for name, panel in (("wu", wu), ("hall", hall)):
        folds = m.train(panel)
        yield name, panel, folds, {}
        yield name + "Outside", panel, folds, {"outside": True}
        reverse = panel[:, :, ::-1]
        yield name + "Reverse", reverse, m.train(reverse), {}
        if name == "wu":
            yield "rice", rice, folds, {"rice": True}
    yield "wuAbsolute", raw, m.train(raw), {}
    yield "hallTransferred", hall, [m.fit(wu)] * len(hall), {}


def influence(panel):
    vals = []
    for i in range(len(panel)):
        reduced = np.delete(panel, i, axis=0)
        vals.append(primary(m.evaluate(reduced, m.train(reduced))))
    return [min(vals), max(vals)]


def study(wu, rice, raw, hall):
    results = {}
    for name, panel, folds, options in settings(wu, rice, raw, hall):
        results[name] = score(m.evaluate(panel, folds, **options))
    return {
        "protocol": PROTOCOL,
        "times": data.TIMES,
        "results": results,
        "primaryDeletionRange": influence(wu),
        "updateCoefficients": {"wu": m.fit(wu), "hall": m.fit(hall)},
    }


def read(wu, hall):
    plain, rice, raw, meta = data.wu(wu)
    other, hmeta = data.hall(hall)
    return (plain, rice, raw, other), {
        "wu": meta,
        "hall": hmeta,
        "plainFoods": data.PLAIN,
        "riceFoods": data.PRELOAD,
        "hallFoods": data.HALL,
    }


def rounded(x):
    if isinstance(x, (np.ndarray, np.generic)):
        return rounded(x.tolist())
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    if isinstance(x, (tuple, list)):
        return [rounded(v) for v in x]
    if isinstance(x, float):
        return round(x, 10)
    return x


def write(path, content, check):
    if check:
        if content != path.read_text(encoding="utf-8"):
            raise ValueError(f"Stale {path.name}")
    else:
        path.write_text(content, encoding="utf-8")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("wu", type=Path)
    p.add_argument("hall", type=Path)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    panels, sources = read(args.wu, args.hall)
    result = rounded({"sample": sources, **study(*panels)})
    write(
        OUTPUT,
        json.dumps(result, indent=2, sort_keys=True, allow_nan=False) + "\n",
        args.check,
    )
    write(plot.PLOT, plot.render(result), args.check)
    print("MAE of glucose differences, mg/dL")
    print(
        "analysis", "people", "pairs", "zero", "mean", "copy", "scale", "shrink", "both"
    )
    for k, r in result["results"].items():
        print(
            k,
            r["people"],
            r["pairs"],
            *[
                round(r["metrics"][m]["mae"], 4)
                for m in ("zero", "mean", "copy", "scale", "shrink", "both")
            ],
        )
    print("Both minus scale", result["results"]["wu"]["minus"]["both"]["scale"])
    print("After removing each participant", result["primaryDeletionRange"])


if __name__ == "__main__":
    main()
