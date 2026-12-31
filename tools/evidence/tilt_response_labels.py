"""Exploratory postural fit after the failure of the interview pulse rule."""

from __future__ import annotations

import numpy as np

from . import ejection_clock_source as s
from .ejection_clock_fit import frozen
from .tilt_response_model import coefficients, compare


def dataset(windows, target):
    y = []
    for (person, day, phase), early in sorted(windows.items()):
        if phase != "pause" or (person, day, target) not in windows:
            continue
        later = windows[person, day, target]
        y.append([early.interval, early.rate, later.rate, later.interval])
    return np.asarray(y)


def learn(values, slope):
    x = values[:, :3]
    y = values[:, 3]
    return {
        "target": [y.mean(), 0, 0, 0],
        "shift": [(y - x[:, 0]).mean(), 1, 0, 0],
        "rest": [0, 1, 0, 0],
        "frozen": [0, 1, -slope, slope],
        "time": [*coefficients(x[:, :1], y[:, None])[0], 0, 0],
        "timeAndRates": coefficients(x, y[:, None])[0],
    }


def score(values, slope):
    n = len(values)
    errors = []
    for i in range(n):
        model = learn(values[np.arange(n) != i], slope)
        x = np.r_[1, values[i, :3]]
        errors.append({k: abs(x @ v - values[i, 3]) for k, v in model.items()})
    ae = {k: np.array([q[k] for q in errors]) for k in errors[0]}
    return {
        "n": n,
        "coefficients": learn(values, slope),
        "mae": {k: v.mean() for k, v in ae.items()},
        "timeVsRest": compare(ae["time"] - ae["rest"]),
        "ratesVsTime": compare(ae["timeAndRates"] - ae["time"]),
        "median": np.median(values, axis=0),
    }


def analysis(path):
    records = s.read(path, s.GUA)
    result = {}
    model = frozen()["clocks"]
    for clock in ("qb", "rb"):
        windows = s.windows(records, clock)
        slope = model[clock]["models"]["change"]["diffRate"]
        result[clock] = {
            target: score(dataset(windows, target), slope)
            for target in ("tiltup", "tiltlevel")
        }
    return result
