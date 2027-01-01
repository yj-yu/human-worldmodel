"""Numerical eligibility for fixed *synthetic* adults.

Presets approximate only the numeric restrictions in the retrospective
trial comparison. See tools/evidence/EXPOSURE_COHORT_PLAN.md. They do
not set treatment, determine clinical eligibility, or select on outcomes.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import response as r

KEYS = ("age", "bmi", "egfr", "a1c", "fpg", "duration")
# Clip requested thresholds to the generator's support. Some protocols
# allow HbA1c up to 11%, outside this generator.
PRESETS = {
    "NCT01193218": {"a1c": (7, 10), "egfr": (60, 135), "fpg": (75, 240)},
    "NCT01306214": {"a1c": (7.5, 10), "egfr": (45, 135), "fpg": (75, 240)},
    "NCT01370005": {"a1c": (7, 10), "egfr": (45, 135), "fpg": (75, 240)},
    "NCT01649297": {
        "a1c": (7, 10),
        "egfr": (45, 135),
        "fpg": (75, 240),
        "bmi": (18, 45),
    },
    "NCT01734785": {"a1c": (8, 10.5), "egfr": (45, 135), "bmi": (18, 45)},
    "NCT02453555": {"a1c": (7.5, 10), "egfr": (45, 135), "bmi": (18, 40)},
    "NCT02589639": {
        "a1c": (7.5, 10),
        "egfr": (45, 135),
        "bmi": (22, 40),
        "age": (20, 74),
    },
    "NCT03351478": {"a1c": (7, 10.5), "egfr": (45, 135), "bmi": (20, 45)},
    "NCT04233801": {
        "a1c": (7.5, 10.5),
        "egfr": (45, 135),
        "bmi": (18.5, 45),
        "age": (20, 75),
    },
    "NCT04531462": {
        "a1c": (7, 10),
        "egfr": (45, 135),
        "bmi": (22, 48),
        "age": (65, 79),
    },
}
OPEN = {"NCT02589639", "NCT03351478"}
ROUND = {"bmi": 10, "a1c": 10, "fpg": 1}


@dataclass(frozen=True)
class Rule:
    ranges: tuple[tuple[float, float], ...]
    open_bmi: bool
    reported: bool
    preset: str | None

    def record(self):
        return {
            "ranges": {
                key: list(bounds) for key, bounds in zip(KEYS, self.ranges, strict=True)
            },
            "open_bmi": self.open_bmi,
            "reported": self.reported,
            "preset": self.preset,
        }

    def failures(self, q):
        """Boolean failures by trait on generated profiles, before allocation."""
        n = len(q["age"])
        missed = {}
        for key, (lo, hi) in zip(KEYS, self.ranges, strict=True):
            if key not in q and key == "fpg" and (lo, hi) == r.LIMITS[key]:
                # Exam-only audit never imputes a missing glucose measurement.
                missed[key] = np.zeros(n, bool)
                continue
            x = np.asarray(q[key])
            if x.shape != (n,) or x.dtype.kind not in "iuf" or not np.isfinite(x).all():
                raise ValueError(f"Expected a complete numeric column for {key}")
            if self.reported and key in ROUND:
                unit = ROUND[key]
                x = np.floor(x * unit + 0.5) / unit
            below = x <= lo if key == "bmi" and self.open_bmi else x < lo
            missed[key] = below | (x > hi)
        return missed

    def keep(self, q):
        return ~np.logical_or.reduce(list(self.failures(q).values()))


def make(preset=None, filters=None, *, reported=False, open_bmi=None):
    """Custom ranges replace individual clauses. Lower BMI can be strict."""
    if preset is not None and (not isinstance(preset, str) or preset not in PRESETS):
        raise ValueError("Unknown study screen")
    overrides = {} if filters is None else filters
    if not isinstance(overrides, dict) or not overrides.keys() <= set(KEYS):
        raise ValueError("Unknown screen field")
    if not isinstance(reported, bool) or (
        open_bmi is not None and not isinstance(open_bmi, bool)
    ):
        raise ValueError("Invalid screen options")
    defaults = {**r.LIMITS, **PRESETS.get(preset, {})}
    limits = []
    for k in KEYS:
        pair = overrides.get(k, defaults[k])
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise ValueError(f"Need two screen bounds for {k}")
        lo, hi = [r.number(v, *r.LIMITS[k], k) for v in pair]
        if lo > hi or (
            k in ("age", "duration") and not (lo.is_integer() and hi.is_integer())
        ):
            raise ValueError(f"Invalid screen bounds for {k}")
        limits.append((lo, hi))
    strict = preset in OPEN if open_bmi is None else open_bmi
    exact = all(
        bounds == defaults[k] for k, bounds in zip(KEYS, limits, strict=True)
    ) and strict == (preset in OPEN)
    return Rule(tuple(limits), strict, reported, preset if exact else None)


def audit(rule, q):
    """Each excluded candidate contributes 1/k to each of their k failed rules.

    Equivalently, average the attribution of the first failure over every
    ordering. The tied shares sum to the excluded count, not to a risk.
    """
    failures = rule.failures(q)
    hits = np.sum(list(failures.values()), axis=0)
    keep = hits == 0
    count = int(keep.sum())
    n = len(hits)
    return keep, {
        **rule.record(),
        "candidates": n,
        "eligible": count,
        "fraction": count / n if n else None,
        "overlap": int(np.sum(hits > 1)),
        "reasons": {
            k: {
                "any": int(flag.sum()),
                "only": int(np.sum(flag & (hits == 1))),
                "share": float(np.sum(1 / hits[flag])),
            }
            for k, flag in failures.items()
        },
    }
