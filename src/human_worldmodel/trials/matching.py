"""Matched recruitment contrasts under controlled synthetic measurements.

A and B are recruitment settings. Every pair shares survey innovations and
drug random effects. A fixed measurement is assigned *after* sampling. This
is standardization, with no attempt to estimate an individual's missing labs.
Age and recorded sex enter the published PK and response equations. The US
survey group is only available to the baseline sampler.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass

import numpy as np

from . import generator as g
from . import response as r
from . import threshold as t

OFFSET = 1 << 22
DRAWS = 1024
TRAITS = (*g.TRAITS, "weight")
ENDPOINTS = ("delta_a1c", "delta_fpg", "auc", "a1c", "rate", "control", "gap")


@dataclass(frozen=True, slots=True)
class Stratum:
    """Age in years, recorded sex and an NHANES recruitment category."""

    age: int
    female: bool
    group: str

    def __post_init__(self):
        g.integer(self.age, g.AGE_MIN, g.AGE_MAX, "age")
        if not isinstance(self.female, (bool, np.bool_)):
            raise TypeError("Expected boolean recorded sex")
        if not isinstance(self.group, str) or self.group not in g.GROUPS:
            raise ValueError("Unknown recruitment category")


def _pins(fixed, a, b):
    if fixed is None:
        return {}
    if not isinstance(fixed, Mapping) or set(fixed).difference(g.TRAITS):
        raise ValueError("Specify known simulation inputs by field")
    limits = {"height": g.BOUNDS[0], **r.LIMITS}
    result = {k: r.number(v, *limits[k], k) for k, v in fixed.items()}
    if result.get("duration", 0) > min(a.age, b.age) - 20:
        raise ValueError("Duration must fit both ages")
    return result


def _sample(setting, z, pins, mode):
    size = len(z)
    age = np.full(size, setting.age, dtype=int)
    sex = np.full(size, setting.female, dtype=bool)
    group = np.full(size, g.GROUPS.index(setting.group), dtype=int)
    sampled = g.condition(age, sex, group, z[:, :6], mode)
    for key, value in pins.items():
        sampled[key] = np.full(size, value)
    sampled["weight"] = sampled["bmi"] * (sampled["height"] / 100) ** 2
    return {
        "age": age,
        "female": sex,
        "group": group,
        **sampled,
        "effects": z[:, 6:].copy(),
    }


def pairs(a, b, *, n=DRAWS, seed=1245, mode="joint", fixed=None):
    """Generate two synthetic arrays with paired innovations and optional fixed values.

    Setting a field to a constant leaves the other sampled fields alone.
    The exception is weight, always derived from height and BMI.
    """
    if not isinstance(a, Stratum) or not isinstance(b, Stratum):
        raise TypeError("Provide two recruitment strata")
    n = g.integer(n, 1, 8192, "n")
    pins = _pins(fixed, a, b)
    z = g.normals(g.uniforms(seed, n, offset=OFFSET))
    return _sample(a, z, pins, mode), _sample(b, z, pins, mode)


def _summary(x, y):
    d = y - x
    return {
        "a": float(np.mean(x)),
        "b": float(np.mean(y)),
        "difference": float(np.mean(d)),
        "quantiles": np.quantile(d, [0.1, 0.5, 0.9]).tolist(),
        "higher": float(np.mean(d > 0)),
        "lower": float(np.mean(d < 0)),
    }


def compare(
    a,
    b,
    *,
    fixed=None,
    seed=1245,
    n=DRAWS,
    mode="joint",
    mg=10,
    weeks=24,
    limit=7,
    drift=0,
    sd=0.6,
    background="none",
    smoking="never",
    measured=False,
    variable=True,
):
    """Mean B − A and paired differences. All rate metrics use fractions.

    For each pair, average the age/sex change evaluated at A's measurements
    and at B's measurements. Only use the orders consistent with diagnosis
    from age 20 onward. At least the younger set fits both ages. Attribute
    the remaining difference to the measured traits, including duration.
    No fitted coefficients or clinical recommendations are returned.
    """
    left, right = pairs(a, b, n=n, seed=seed, mode=mode, fixed=fixed)
    weeks = r.number(weeks, 0, 52, "weeks")
    limit, drift, sd = t.settings(limit, drift, sd)
    if not weeks:
        drift = sd = 0.0

    def evaluate(q):
        p = r.parameters(
            q,
            variable=variable,
            background=background,
            smoking=smoking,
            measured=measured,
        )
        y = r.response(p, mg, weeks)
        active = t._below(y["a1c"] + drift, limit, sd)
        control = t._below(q["a1c"] + drift, limit, sd)
        return {**y, "rate": active, "control": control, "gap": active - control}

    l, rgt = evaluate(left), evaluate(right)
    count = np.zeros(n, dtype=int)
    direct = {k: np.zeros(n) for k in ENDPOINTS}
    for values, other, base, sign in ((left, right, l, 1), (right, left, rgt, -1)):
        ok = values["duration"] <= other["age"] - 20
        if not ok.any():
            continue
        count[ok] += 1
        # All numerical inputs and random effects come from one arm.
        # Construct only valid combinations. No clipping or reassignment
        # of a long duration, and no dropping the pair from the analysis.
        mixed = {
            key: (other if key in ("age", "female", "group") else values)[key][ok]
            for key in values
        }
        y = evaluate(mixed)
        for k in ENDPOINTS:
            direct[k][ok] += sign * (y[k] - base[k][ok])
    if np.any(count < 1):
        raise ArithmeticError("Neither substitution order fits the paired ages")
    endpoints = {}
    for k in ENDPOINTS:
        value = _summary(l[k], rgt[k])
        effect = direct[k] / count
        endpoints[k] = {
            **value,
            "direct": float(np.mean(effect)),
            "measurements": float(np.mean((rgt[k] - l[k]) - effect)),
        }
    return {
        "n": int(n),
        "mode": mode,
        "fixed": [k for k in g.TRAITS if fixed is not None and k in fixed],
        "one_order": int(np.count_nonzero(count == 1)),
        "below_four": [int(np.count_nonzero(v["a1c"] < 4)) for v in (l, rgt)],
        "endpoints": endpoints,
        "inputs": {k: _summary(left[k], right[k]) for k in TRAITS},
    }
