"""Post hoc scale dependence of the two models frozen before outcome reading.

This sensitivity varies only the *input* scale of the two 2022 visits.
Multipliers are stress tests. There is no calibration step.
"""

from __future__ import annotations

import argparse
from fractions import Fraction as Q
import json

import numpy as np

from . import occipital as m
from . import occipital_score as score

OUT = m.HERE / "occipital_scale.json"
LO, HI = Q(1), Q(10)


def exact_curve(y, gradual, instant):
    """Vertices and strict sign reversals of an absolute-error difference.

    Use rationals for both ordinate calibration and the printed-scale
    predictions *as stored* (i.e. after rounding to ten decimal places).
    No assumption that the error or its difference is monotone in scale.
    """
    if not y or len(y) != len(gradual) or len(y) != len(instant):
        raise ValueError("Require two predictions for each target")
    triples = list(zip(y, gradual, instant, strict=True))
    knots = {LO, HI}
    for obs, r, i in triples:
        knots.update(obs / p for p in (r, i) if p and LO < obs / p < HI)
    points = [
        (x, sum(abs(x * r - v) - abs(x * i - v) for v, r, i in triples) / len(y)) for x in sorted(knots)
    ]
    roots = {x for x, v in points if not v}
    for (x, u), (z, v) in zip(points, points[1:]):
        if u * v < 0:
            roots.add(x - u * (z - x) / (v - u))
    return points, sorted(roots)


def calibrated(raw, visit):
    axis = raw["brainAxis"]
    y = [(axis["zero"] - value) * axis["max"] / (axis["zero"] - axis["top"]) for value in raw[visit]]
    if len(y) != 13 or raw["brainMin"] != [5, *m.ENDS.tolist()]:
        raise ValueError("Expected the 5-minute observation and twelve later points")
    return {
        "ticks": y[1:],
        "ordinal": y[:-1],
        "first": [y[0], *y[2:]],
        "split": [(y[0] + y[1]) / 2, *y[2:]],
    }


def profile(points, roots):
    def vertex(point):
        return [round(float(x), 12) for x in point]

    return {
        "vertices": list(map(vertex, points)),
        "zeros": [round(float(x), 12) for x in roots],
        "minimum": vertex(min(points, key=lambda p: p[1])),
        "maximum": vertex(max(points, key=lambda p: p[1])),
        "strictly_positive": all(y > 0 for x, y in points),
    }


def sweep(curves, target):
    source = {visit: calibrated(target, visit) for visit in score.VISITS}
    result = {}
    for cohort in (*score.VISITS, "paired"):
        visits = score.VISITS if cohort == "paired" else [cohort]
        predictions = [[y for week in visits for y in curves[name][week]] for name in ("lag", "instant")]
        rows = {}
        for align in score.ALIGNMENTS:
            y = [v for week in visits for v in source[week][align]]
            rows[align] = profile(*exact_curve(y, *predictions))
        result[cohort] = rows
    return result


def draw_min(y, r, i):
    """Floating-point extrema per draw, including every change of slope."""
    if y.shape != r.shape or y.shape != i.shape or y.ndim != 2:
        raise ValueError("Require aligned matrices of draws")
    edge = np.broadcast_to([1.0, 10.0], (len(y), 2))
    with np.errstate(divide="ignore", invalid="ignore"):
        ratio = np.nan_to_num(np.hstack([y / r, y / i]), nan=1.0)
    x = np.hstack([edge, np.clip(ratio, 1.0, 10.0)])[:, :, None]

    def mae(pred):
        return np.abs(pred[:, None, :] * x - y[:, None, :]).mean(axis=2)

    return (mae(r) - mae(i)).min(axis=1)


def stress(raw, target):
    """Repeat the published pixel perturbations without a new random seed."""
    rng = np.random.default_rng(score.SEED)

    def jitter(n):
        return rng.uniform(-2, 2, (score.REPEATS, n))

    train = m.training(raw, jitter)
    test = {
        key: (m.inputs(raw, key, jitter=jitter), score.visit_curves(target, key, jitter))
        for key in score.VISITS
    }
    out = {}
    for clock in m.CLOCKS:
        pars = {k: m.fit(*train, k, clock) for k in ("lag", "instant")}
        lowest = []
        series = {}
        for visit, ((t, p), y) in test.items():
            r, i = (m.predict(t, p, pars[k], k, clock) for k in ("lag", "instant"))
            series[visit] = (y, r, i)
            # For fixed predictions, |r-y| - |i-y| is monotone in y.
            # Thus the smaller value on any mixture of readings at 5 and
            # 10 min occurs at an endpoint. Allow independent scales here.
            lowest.append(np.minimum(draw_min(y["ticks"], r, i), draw_min(y["first"], r, i)))

        def stats(z):
            return {
                "range95": np.percentile(z, [2.5, 97.5]).tolist(),
                "min": float(z.min()),
                "negative": int(np.count_nonzero(z < 0)),
            }

        results = {"independent_visit_minima": stats(np.mean(lowest, axis=0))}
        for align in score.ALIGNMENTS:
            y = np.hstack([v[0][align] for v in series.values()])
            first, second = (np.hstack([v[j] for v in series.values()]) for j in (1, 2))
            results[align] = stats(draw_min(y, first, second))
        out[clock] = results
    return score.rounded(out)


def calculate():
    previous = json.loads(score.RESULTS.read_text(encoding="utf8"))
    if m.digest(m.LOCK) != score.PREDICTIONS or previous["modelSha256"] != score.PREDICTIONS:
        raise ValueError("Use original prediction lock")
    if m.digest(score.TARGETS) != previous["targetSha256"]:
        raise ValueError("Observed means have changed")

    def read(path):
        return json.loads(path.read_text(encoding="utf8"), parse_float=Q, parse_int=Q)

    lock = read(m.LOCK)
    if m.digest(m.PIXELS) != lock["pixelsSha256"]:
        raise ValueError("Training readings have changed")
    target = read(score.TARGETS)
    return {
        "analysis": "exploratory, conditional on the plotted group means",
        "inputScale": [1, 10],
        "points": "plasma multiplier, MAE(gradual) minus MAE(instant) in mmol/L",
        "modelSha256": score.PREDICTIONS,
        "targetSha256": previous["targetSha256"],
        "clock": {clock: sweep(lock["clocks"][clock], target) for clock in m.CLOCKS},
        "sensitivity": {
            "draws": score.REPEATS,
            "seed": score.SEED,
            "offsetPx": 2,
            "minimumContrast": stress(m.read(), json.loads(score.TARGETS.read_text(encoding="utf8"))),
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    m.save(OUT, calculate(), parser.parse_args().check)
