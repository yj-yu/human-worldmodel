"""Evaluation of fixed meal pulse forecasts. Only aggregated data leave memory."""

from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np

from .meal_flow import sanitize
from .meal_flow_model import PLAN
from .meal_heart_data import ENERGY, HORIZONS, RECIPES, SHA, panel, read
from .meal_heart_model import by_person, cross, lab, memory, ridge, weights

SEED = 27183
RESAMPLES = 10000
ROOT = Path(__file__).parent
RESULTS = ROOT / "meal_heart_results.json"
FIT = ROOT / "meal_heart_fit.json"


def score(d, estimate):
    error = estimate - d.y
    w = weights(d.person)
    direction = (estimate > 0) == (d.y > 0)
    return {
        "mae": w @ abs(error).mean(axis=1),
        "bias": w @ error.mean(axis=1),
        "direction": w @ direction.mean(axis=1),
        "errorByTime": w @ abs(error),
        "biasByTime": w @ error,
        "directionByTime": w @ direction,
        "change": w @ estimate,
    }


def compare(d, model, reference):
    delta = by_person(d.person, abs(model - d.y) - abs(reference - d.y))
    effect = delta.mean(axis=1)
    index = np.random.default_rng(SEED).integers(
        0, len(effect), (RESAMPLES, len(effect))
    )
    low, high = np.quantile(effect[index].mean(axis=1), [0.025, 0.975])
    return {
        "delta": effect.mean(),
        "interval": [low, high],
        "improved": (effect < 0).sum(),
        "same": (effect == 0).sum(),
        "people": len(effect),
        "time": delta.mean(axis=0),
        "passes": effect.mean() < 0 and high < 0,
    }


def describe(d, models):
    y = d.y
    w = weights(d.person)
    return {
        "n": d.n,
        "episodes": len(d),
        "baseline": w @ d.baseline,
        "change": w @ y,
        "increase": w @ (y > 0),
        "models": {k: score(d, v) for k, v in models.items()},
    }


def meal_contrast(d, out):
    changes = []
    for k in np.unique(d.person):
        lo = (d.person == k) & (d.kcal == 268)
        hi = (d.person == k) & (d.kcal == 712)
        if lo.any() and hi.any():
            changes.append(hi / hi.sum() - lo / lo.sum())
    c = np.array(changes)
    x = c @ d.y

    def stats(v):
        p = c @ v
        return {
            "mae": abs(p - x).mean(),
            "error": abs(p - x).mean(axis=0),
            "bias": (p - x).mean(axis=0),
            "predicted": p.mean(axis=0),
            "direction": ((x > 0) == (p > 0)).mean(axis=0),
        }

    return {
        "people": len(c),
        "change": x.mean(axis=0),
        "increase": (x > 0).mean(axis=0),
        "models": {k: stats(z) for k, z in out.items()},
    }


def stability(stats):
    success, nit = np.asarray(stats).T
    return {
        "converged": success.sum(),
        "runs": len(nit),
        "meanIterations": nit.mean(),
        "maxIterations": nit.max(),
    }


def summarize(d, *, full=True):
    out, pair, gains, stats = cross(d, full=full)
    _, later = d.pairs()
    repeated = d.subset(later)
    comparisons = {
        "doseVsCarry": compare(d, out["dose"], out["carry"]),
        "ridgeVsContext": compare(d, out["ridge"], out["context"]),
        "memoryVsRidge": compare(repeated, pair["memory"], pair["ridge"]),
    }
    extra = {"ridgeVsCarry": compare(d, out["ridge"], out["carry"])}
    if full:
        comparisons["neuralVsRidge"] = compare(d, out["neural"], out["ridge"])
        extra["neuralVsContextNet"] = compare(d, out["neural"], out["neuralContext"])
    return {
        "all": describe(d, out),
        "repeat": describe(repeated, pair),
        "primary": comparisons,
        "exploratory": extra,
        "convergence": {k: stability(v) for k, v in stats.items() if v},
        "earlierGain": {"min": gains.min(), "mean": gains.mean(), "max": gains.max()},
        "contrast": meal_contrast(d, out),
        "recipes": {
            str(k): describe(
                d.subset(d.kcal == k),
                {key: val[d.kcal == k] for key, val in out.items()},
            )
            for k in ENERGY
        },
        "durations": {str(t): score(d, lab(duration=t)[d.recipe]) for t in (0, 5, 20)},
    }


def estimate(d):
    return {
        "plan": PLAN,
        "source": SHA,
        "energy": ENERGY,
        "recipes": RECIPES,
        "horizons": HORIZONS,
        "inputs": [
            "baselineBpm",
            "sinTime",
            "cosTime",
            "kcal",
            "carbG",
            "proteinG",
            "fatG",
        ],
        "context": asdict(ridge(d, context=True)),
        "ridge": asdict(ridge(d)),
        "gain": memory(d),
    }


def run(path):
    episodes, counts = read(path)
    d = panel(episodes)
    primary = summarize(d)
    return sanitize(estimate(d)), sanitize(
        {
            "plan": PLAN,
            "source": SHA,
            "seed": SEED,
            "resamples": RESAMPLES,
            "screen": counts,
            "main": primary,
            "long": summarize(panel(episodes, long=True)),
            "matched": summarize(panel(episodes, matched=True), full=False),
        }
    )


def export(path, row, check):
    text = json.dumps(row, indent=2, sort_keys=True, allow_nan=False) + "\n"
    if check:
        if path.read_text(encoding="utf-8") != text:
            raise SystemExit(f"Out of date: {path.name}")
    else:
        path.write_text(text, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    model, results = run(args.archive)
    export(FIT, model, args.check)
    export(RESULTS, results, args.check)
    for name, item in results["main"]["primary"].items():
        print(name, item["delta"], item["interval"], item["passes"])


if __name__ == "__main__":
    main()
