# SPDX-License-Identifier: MIT
"""Preserve all time points, nested training sets and noise trials before evaluation."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

import aggregate
import personal_fit as fit
import personal_time as pt


@dataclass
class Predictions:
    point: dict
    adaptive: dict
    learning: np.ndarray
    stress: dict

    def hashes(self):
        return {
            "point": {k: aggregate.numeric(v) for k, v in self.point.items()},
            "adaptive": {
                str(k): aggregate.numeric(v) for k, v in self.adaptive.items()
            },
            "learning": aggregate.numeric(self.learning),
            "stress": {k: aggregate.numeric(v) for k, v in self.stress.items()},
        }


def train_and_predict(a, b, cal, populations):
    s = fit.scales(a)
    w = fit.learn_steps(b)
    original = np.nanmedian(np.where(a.mask, a.y, np.nan), axis=0)
    results = {}
    for name, (_, x, _) in populations.items():
        p = fit.online(x, w)
        p["pooled"] = np.tile(original, (len(x), 1))
        learning = np.empty((fit.PATHS, len(fit.SIZES), len(x), pt.D))
        results[name] = Predictions(p, {}, learning, {})
    for mode in fit.BASES:
        model = fit.point_fit(a, s, mode)
        for name, (_, x, _) in populations.items():
            results[name].point[mode] = fit.point_predict(model, x, s, mode)
    clocks = {}
    for h in pt.HOURS:
        print("Training forecast and uncertainty at hour", h, flush=True)
        predictor = fit.train(a, b, cal, h, s)
        clocks[str(h)] = {
            "constant": predictor.constants,
            "multiplier": predictor.multipliers,
        }
        for name, (_, x, traces) in populations.items():
            center, radius = predictor.predict(x)
            results[name].point[f"learned_{h}"] = center
            results[name].adaptive[h] = radius
            if h == 24:
                results[name].stress = fit.perturb(predictor, x, traces, name)
    for r, n, rows in fit.nested(len(a.x)):
        if n == fit.SIZES[0]:
            print("Nested training set", r + 1, "of", fit.PATHS, flush=True)
        model = fit.point_fit(a, s, 24, rows)
        j = fit.SIZES.index(n)
        for name, (_, x, _) in populations.items():
            results[name].learning[r, j] = fit.point_predict(model, x, s, 24)
    info = {
        "labs": pt.TESTS,
        "units": pt.UNITS,
        "hours": pt.HOURS,
        "source": {
            name: {
                "n": len(panel.x),
                "repeats": panel.mask.sum(0),
                "histories": aggregate.numeric(panel.x),
                "measurements": aggregate.numeric(panel.y),
            }
            for name, panel in (("fit", a), ("feedback", b), ("calibration", cal))
        },
        "training_sizes": fit.SIZES,
        "permutations": fit.PATHS,
        "perturbations": fit.PERTURBATIONS,
        "scales": s,
        "weights": w,
        "clocks": clocks,
        "predictions": {
            name: {
                "order": aggregate.numeric(keys),
                "histories": aggregate.numeric(x),
                "forecasts": results[name].hashes(),
            }
            for name, (keys, x, _) in populations.items()
        },
    }
    return info, results


def forecast(folder, demo, output=None):
    print("Reading source training and two first-day histories", flush=True)
    train = pt.training(folder)
    sites = pt.populations(folder, demo)
    lock, predictions = train_and_predict(*train, sites)
    aggregate.emit("personal_forecast", lock, output)
    return lock, predictions, sites
