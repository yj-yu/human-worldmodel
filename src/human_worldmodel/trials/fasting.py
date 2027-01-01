"""Synthetic baseline FPG scenarios. No FPG, race or latent effects as inputs."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

FILE = Path(__file__).with_suffix(".json")
PROBS = (0.1, 0.5, 0.9)
# offset, scale, minimum and maximum in the units of trials.generator
SCALE = {
    "a1c": (7.5, 1, 6.5, 10.5),
    "age": (60, 15, 20, 79),
    "female": (0.5, 1, 0, 1),
    "height": (170, 10, 130, 208),
    "bmi": (30, 7, 18, 48),
    "egfr": (90, 25, 30, 135),
    "duration": (10, 10, 0, 59),
}
SPECS = {"demographic": ("age", "female"), "a1c": ("a1c",), "profile": tuple(SCALE)}
CENTER = 160
SPAN = 40


@lru_cache(maxsize=1)
def model():
    m = json.loads(FILE.read_bytes())
    if (
        m["format"] != "hwm.fasting.v1"
        or tuple(m["quantiles"]) != PROBS
        or m["response"] != [CENTER, SPAN]
        or any(tuple(m["scale"][k]) != v for k, v in SCALE.items())
        or set(m["terms"]) != set(SPECS)
        or any(tuple(m["terms"][k]) != v for k, v in SPECS.items())
    ):
        raise ValueError("Unexpected fasting scenario coefficients")
    return m


def design(values, method):
    if method not in SPECS:
        raise ValueError("Unknown fasting regression")
    keys = SPECS[method]
    columns = []
    for k in keys:
        a = np.asarray(values[k])
        center, unit, lo, hi = SCALE[k]
        if (
            a.ndim != 1
            or a.size == 0
            or a.dtype.kind not in ("b" if k == "female" else "iuf")
            or not np.all((a >= lo) & (a <= hi))
        ):
            raise ValueError(f"Invalid profile field {k}")
        if k == "age" and np.any(np.floor(a) != a):
            raise ValueError("Expected integer ages")
        columns.append((a.astype(float) - center) / unit)
    if "duration" in keys and np.any(
        np.asarray(values["duration"]) > np.asarray(values["age"]).astype(float) - 20
    ):
        raise ValueError("Duration exceeds support")
    return np.column_stack([np.ones(len(columns[0])), *columns])


def raw(values, method):
    x = design(values, method)
    coef = np.asarray(model()["weights"][method])
    if coef.shape != (len(PROBS), x.shape[1]) or not np.isfinite(coef).all():
        raise ValueError("Unexpected fasting regression dimensions")
    return CENTER + SPAN * (x @ coef.T)


def quantiles(values, method):
    """Approximate conditional percentiles, in mg/dL, on synthetic profiles.

    Sort predictions in case of quantile crossings. Keep predictions outside
    the drug engine's narrower support visible. No automatic substitution.
    """
    return np.sort(raw(values, method), axis=1)
