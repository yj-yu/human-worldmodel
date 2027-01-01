"""Replay two visit schedules on one synthetic profile, never a treatment choice.

The historical cohort did not establish individual causal effects.
Numbers are for comparing forecast methods in a research demo.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

from . import response

FILE = Path(__file__).with_name("followup.json")
# Approximate marginal ranges for the demo. These do not guarantee
# the joint combination was well represented in the trial.
BOUNDS = {
    "age": (21.0, 75.0),
    "bmi": (19.0, 45.0),
    "egfr": (45.0, 135.0),
    "a1c": (7.0, 10.0),
    "duration": (0.0, 33.0),
    "fpg": (75.0, 260.0),
}
VISIT_RANGE = (4.0, 14.0)


@lru_cache(maxsize=1)
def _model():
    model = json.loads(FILE.read_bytes())
    if (
        model["version"] != 1
        or model["source"] != "10.17632/9g3bvkyjzw.1"
        or model["all"]["n"] != 149
        or model["sensitivity"]["n"] != 116
    ):
        raise ValueError("Unexpected trial model")
    return model


def unusual(d, z):
    centered = np.asarray(z) - np.asarray(d["center"])
    n = len(centered)
    mat = np.zeros((n, n))
    mat[np.triu_indices(n)] = d["matrix"]
    mat += np.triu(mat, 1).T
    return bool(centered @ mat @ centered > d["p95"])


def _one(q, key):
    v = np.asarray(q[key])
    if v.shape != (1,):
        raise ValueError("Exactly one synthetic participant required")
    return v[0]


def predict(
    q,
    *,
    week12=None,
    active=True,
    biguanide=True,
    su=False,
    dpp4=False,
    insulin=False,
    smoking="never",
    sensitivity=False,
):
    """24-week HbA1c (%) from synthetic inputs.

    The assignment indicator is an association in an internal regression.
    The two historical amounts have equal weight in the simulated increment.
    Assumed week 12 HbA1c changes only the methods that use a second visit.
    """
    flags = (active, biguanide, su, dpp4, insulin, sensitivity)
    if not all(isinstance(s, (bool, np.bool_)) for s in flags):
        raise TypeError("Boolean study flags expected")
    if week12 is not None:
        week12 = response.number(week12, *VISIT_RANGE, "week 12")
    bg = ("metformin+su" if su else "metformin") if biguanide else "none"
    parts = {k: _one(q, k) for k in (*BOUNDS, "female")}
    # profile() stores validated integer ages in a floating point column.
    age = response.number(parts["age"], *response.LIMITS["age"], "age")
    if not age.is_integer():
        raise ValueError("Integer age required")
    parts["age"] = int(age)
    person = response.profile(**parts)
    p = response.parameters(person, smoking=smoking, background=bg, variable=False)

    def inc(week):
        if not active:
            return 0.0
        return sum(
            float(response.response(p, mg, week)["delta_a1c"][0]) * 0.5
            for mg in (10, 25)
        )

    baseline = float(parts["a1c"])
    first, delta = inc(12), inc(24)
    data = _model()
    outside = [k for k, (lo, hi) in BOUNDS.items() if not lo <= parts[k] <= hi]
    result = {
        "outside": outside,
        "simulated12": baseline + first,
        "simulated": baseline + delta,
        "common": baseline + float(active) * data["common"],
        "last": week12,
        "updated": None if week12 is None else week12 + delta - first,
        "learned": None,
    }
    if outside:
        return result
    model = data["sensitivity" if sensitivity else "all"]
    parts.update(biguanide=biguanide, su=su, dpp4=dpp4, insulin=insulin)
    values = [
        float(parts[k]) / u
        for k, u in zip(data["features"], data["units"], strict=True)
    ] + [float(active)]

    def estimate(name, v):
        return float(np.dot(model[name], [1.0, *v]))

    stats = {
        "n": model["n"],
        "simple": estimate("simple", [baseline, float(active)]),
        "full": estimate("full", values),
        "offset": delta + estimate("offset", values),
        "unusual": unusual(model["baseline_support"], values),
        "visit": None,
        "unusual_visit": None,
    }
    if week12 is not None:
        added = [*values, week12]
        stats["visit"] = estimate("visit", added)
        stats["unusual_visit"] = unusual(model["followup_support"], added)
    result["learned"] = stats
    return result
