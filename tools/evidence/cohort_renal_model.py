"""Study-only quantiles for masked same-visit creatinine-based eGFR.

Never use eGFR, serum creatinine, survey category, treatment or a hidden
random effect as input. Not a filtration test or a treatment prediction.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

FILE = Path(__file__).with_suffix(".json")
PROBS = (0.1, 0.5, 0.9)
CENTER, SPAN = 85, 25
BOUNDS = (30, 135)
# Offset, scale, lower, upper for standardized linear predictors.
SCALE = {
    "age": (60, 15, 20, 79),
    "female": (0.5, 1, 0, 1),
    "height": (165, 10, 130, 208),
    "bmi": (30, 7, 18, 48),
    "a1c": (8, 1.5, 6.5, 10.5),
    "duration": (10, 10, 0, 59),
}
BUN_REFERENCE = 15
_DEMO = ("age", "age2", "female")
_LABS = ("height", "bmi", "a1c", "duration")
_BUN = ("log_bun", "positive_log_bun")
SPECS = {
    "demographic": _DEMO,
    "profile": _DEMO + _LABS,
    "bun": _DEMO + _BUN,
    "full": _DEMO + _LABS + _BUN,
}
FEATURES = (*SCALE, "bun")


@lru_cache(maxsize=1)
def model():
    m = json.loads(FILE.read_bytes())
    if (
        m["format"] != "hwm.renal.v1"
        or tuple(m["quantiles"]) != PROBS
        or m["response"] != [CENTER, SPAN]
        or m["bun_reference"] != BUN_REFERENCE
        or {k: tuple(v) for k, v in m["scale"].items()} != SCALE
        or {k: tuple(v) for k, v in m["terms"].items()} != SPECS
        or set(m["weights"]) != set(SPECS)
    ):
        raise ValueError("Unexpected masked eGFR model")
    return m


def design(values, method):
    """Read only permitted 1D arrays. BUN is on the reference survey scale."""
    if method not in SPECS:
        raise ValueError("Unknown renal model")
    terms = SPECS[method]
    raw = {}
    cols = {}
    for k, (offset, scale, lo, hi) in SCALE.items():
        if k not in terms:
            continue
        a = np.asarray(values[k])
        if (
            a.ndim != 1
            or not a.size
            or a.dtype.kind not in ("b" if k == "female" else "iuf")
            or not np.all((a >= lo) & (a <= hi))
            or ("age" in raw and a.shape != raw["age"].shape)
        ):
            raise ValueError(f"Invalid field {k}")
        raw[k] = a.astype(float)
        cols[k] = (raw[k] - offset) / scale
    if np.any(raw["age"] != np.floor(raw["age"])):
        raise ValueError("Expected integer ages")
    cols["age2"] = cols["age"] ** 2
    if "duration" in raw and np.any(raw["duration"] > raw["age"] - 20):
        raise ValueError("Diagnosis before age 20")
    if "log_bun" in terms:
        bun = np.asarray(values["bun"])
        if (
            bun.shape != raw["age"].shape
            or bun.dtype.kind not in "iuf"
            or not np.all(np.isfinite(bun) & (bun > 0))
        ):
            raise ValueError("Expected positive BUN in mg/dL")
        u = np.log(bun.astype(float) / BUN_REFERENCE)
        if not np.isfinite(u).all():
            raise ValueError("Invalid BUN scale")
        cols["log_bun"] = u
        cols["positive_log_bun"] = np.maximum(0, u)
    return np.column_stack([np.ones_like(raw["age"]), *(cols[k] for k in terms)])


def raw(values, method="full"):
    x = design(values, method)
    weights = np.asarray(model()["weights"][method], float)
    if weights.shape != (len(PROBS), x.shape[1]) or not np.all(np.isfinite(weights)):
        raise ValueError("Unexpected renal model dimensions")
    return CENTER + SPAN * (x @ weights.T)


def quantiles(values, method="full"):
    """Report the ordered 10th, 50th and 90th percentiles without clipping."""
    return np.sort(raw(values, method), axis=1)
