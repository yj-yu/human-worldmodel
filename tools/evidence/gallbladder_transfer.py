"""Score repeated-scan forecasts against independent ultrasound group means."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from . import gallbladder_bank as b
from .gallbladder import BARI_CLOCK, load
from .gallbladder_digitize import extract, ultrasound_series
from .gallbladder_study import compact, compare
from .gallbladder_vectors import FAT
from .gallbladder_vectors import load as vectors

OUTPUT = Path(__file__).with_name("gallbladder_transfer.json")


def summarize(studies):
    return {k: float(np.mean([s[k] for s in studies])) for k in b.ESTIMATORS}


def grade(trial, y, sd):
    seen = y[trial.given]
    pred = trial.forecast(seen, sd)
    return {
        "mae": {k: np.mean(abs(z - y[trial.held])) for k, z in pred.estimates.items()},
        "scale": pred.scale,
        "residual": pred.residual_pp,
        "effective": pred.effective,
    }


def condition(model, data, cut, sd=4, offset=0):
    studies = {}
    for key, fat in FAT.items():
        t, y = data[key]
        trial = b.Trial(model, fat, t, cut, offset)
        arms = [grade(trial, a, sd) for a in y]
        studies[key] = {
            "times": trial.times.tolist(),
            "arms": arms,
            "mae": summarize([s["mae"] for s in arms]),
        }
    return {"studies": studies, "mae": summarize([s["mae"] for s in studies.values()])}


def sensitivity(model, data):
    # A small perturbation to each plotted ordinate. This tests extraction
    # and rounding only. Equal weighting of studies even for two arms.
    trials = {k: b.Trial(model, f, data[k][0], 60) for k, f in FAT.items()}
    rng = np.random.default_rng(8716)
    draws = []
    for _ in range(96):
        scores = []
        for k, trial in trials.items():
            y = data[k][1]
            z = y + rng.uniform(-0.5, 0.5, y.shape)
            scores.append(summarize([grade(trial, a, 4.0)["mae"] for a in z]))
        agg = summarize(scores)
        draws.append({k: agg["both"] - agg[k] for k in b.ESTIMATORS[:-1]})
    return {
        k: np.percentile([d[k] for d in draws], [0, 100]).tolist() for k in draws[0]
    }


def run(folder, known):
    data = vectors(folder)
    base = load()

    def check(*, sd=4, offset=0):
        return condition(base, data, 60, sd, offset)["mae"]

    earlier = ultrasound_series(extract(known, False))
    y = 100 * (1 - earlier / earlier[:, 0:1])
    trial = b.Trial(base, 12, BARI_CLOCK, 60)
    return compact(
        {
            "plan": b.FOLLOW,
            "members": len(b.bank(base)),
            "primary": condition(base, data, 60),
            "early": condition(base, data, 30),
            "alternate": {
                "sd2": check(sd=2),
                "sd8": check(sd=8),
                "atMinus5": check(offset=-5),
                "atPlus5": check(offset=5),
                "graphBaseline": condition(
                    base, {**data, "solid": data["solidGraphic"]}, 60
                )["mae"],
            },
            "jitter": sensitivity(base, data),
            "priorBari": [grade(trial, a, 4.0)["mae"] for a in y],
        }
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("known", type=Path)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    result = run(a.folder, a.known)
    if a.check:
        compare(result, json.loads(OUTPUT.read_text()))
        print("Forecast and sensitivity checks agree.")
    else:
        print(json.dumps(result, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
