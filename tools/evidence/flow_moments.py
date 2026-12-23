"""What can two sets of published uroflow moments tell us? See FLOW_PROTOCOL.md.

Only group statistics. No participant records, simulated subjects, fitted
nomogram curves or app dependencies. Run directly to reproduce flow_results.json.
"""

from __future__ import annotations

import argparse
import json
import math
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "flow_results.json"
OUTCOMES = ("max", "avg")
# Keep trailing zeros to retain printed precision. a = age, v = voided volume.
JAVID = {
    "n": 500,
    "a": "37.70",
    "sa": "10.25",
    "v": "226.88",
    "sv": "49.35",
    "av": "-0.140",
    "max_avg": "0.442",
    "max": {
        "y": "23.49",
        "sy": "9.87",
        "ay": "-0.098",
        "vy": "0.172",
        "i": "18.895",
        "bv": "0.032",
        "p_age": "0.081",
    },
    "avg": {
        "y": "11.47",
        "sy": "3.55",
        "ay": "-0.101",
        "vy": "0.174",
        "i": "9.821",
        "bv": "0.012",
        "p_age": "0.091",
    },
}
# Page 1 reports another set of descriptives. For a labelled sensitivity
# only, pair them with Table 3, holding the published correlations fixed.
ABSTRACT = {
    "a": "37.77",
    "sa": "9.91",
    "v": "229.90",
    "sv": "59",
    "max": {"y": "23.42", "sy": "6.64"},
    "avg": {"y": "11.71", "sy": "3.77"},
}
DISCUSSION = {"y": "23.14", "sy": "6.07"}
THAKUR = {
    "n": 1000,
    "a": "27.26",
    "sa": "6.71",
    "v": "420.93",
    "sv": "97.89",
    "max": {
        "y": "24.32",
        "sy": "3.50",
        "ay": "-0.21",
        "vy": "0.31",
        "i": "22.5",
        "bv": "0.103",
        "ba": "-0.0928",
    },
    "avg": {
        "y": "9.45",
        "sy": "2.55",
        "ay": "-0.013",
        "vy": "0.18",
        "i": "10.2",
        "bv": "0.00536",
        "ba": "-0.0053",
    },
}


@dataclass(frozen=True)
class Span:
    """Conservative arithmetic for rounding checks. No stochastic interpretation."""

    lo: float
    hi: float

    def __post_init__(self):
        if self.lo > self.hi:
            raise ValueError("Empty interval")

    @classmethod
    def enclose(cls, *points):
        return cls(
            math.nextafter(min(points), -math.inf),
            math.nextafter(max(points), math.inf),
        )

    @classmethod
    def printed(cls, s):
        value = Decimal(s)
        half = Decimal(5).scaleb(value.as_tuple().exponent - 1)
        return cls.enclose(float(value - half), float(value + half))

    def __add__(self, other):
        b = span(other)
        return Span.enclose(self.lo + b.lo, self.hi + b.hi)

    __radd__ = __add__

    def __neg__(self):
        return Span(-self.hi, -self.lo)

    def __sub__(self, other):
        return self + (-other)

    def __rsub__(self, other):
        return other + (-self)

    def __mul__(self, other):
        b = span(other)
        return Span.enclose(
            self.lo * b.lo, self.lo * b.hi, self.hi * b.lo, self.hi * b.hi
        )

    __rmul__ = __mul__

    def __truediv__(self, other):
        b = span(other)
        if b.lo <= 0 <= b.hi:
            raise ZeroDivisionError("Indeterminate slope")
        return self * Span.enclose(1 / b.lo, 1 / b.hi)

    def contains(self, x):
        return self.lo <= x <= self.hi

    def overlaps(self, other):
        return other.lo <= self.hi and self.lo <= other.hi


def span(x):
    return x if isinstance(x, Span) else Span(x, x)


def root(x):
    if isinstance(x, Span):
        return Span.enclose(math.sqrt(x.lo), math.sqrt(x.hi))
    return math.sqrt(x)


def read(study, outcome, rounded=False, changes=None):
    fields = {k: v for k, v in study.items() if isinstance(v, str)}
    fields.update(study[outcome])
    fields.update(changes or {})
    convert = Span.printed if rounded else float
    return {"n": study["n"], **{k: convert(v) for k, v in fields.items()}}


def printed(d):
    return {"i": d["i"], "ba": d.get("ba", 0.0), "bv": d["bv"]}


def mean_error(d, b):
    return b["i"] + b["ba"] * d["a"] + b["bv"] * d["v"] - d["y"]


def fit(d, both):
    # Solve the two standardized normal equations, then restore the units.
    a, v = d["ay"], d["vy"]
    if both:
        r = d["av"]
        a, v = (a - r * v) / (1 - r * r), (v - r * a) / (1 - r * r)
    else:
        a = 0.0
    ba = a * d["sy"] / d["sa"] if both else 0.0
    bv = v * d["sy"] / d["sv"]
    return {"i": d["y"] - ba * d["a"] - bv * d["v"], "ba": ba, "bv": bv}


def partial_p(r, df):
    """Two-sided t test via I_(1-r²)(df/2,1/2), for the odd df here.

    Use the incomplete beta recurrence from a=1/2. The small absolute
    padding on span endpoints is for floating point, separate from rounding.
    """
    if isinstance(r, Span):
        low = 0.0 if r.contains(0) else min(abs(r.lo), abs(r.hi))
        high = max(abs(r.lo), abs(r.hi))
        return Span(
            max(0, partial_p(high, df) - 1e-10), min(1, partial_p(low, df) + 1e-10)
        )
    if df <= 0 or df % 2 == 0 or not -1 <= r <= 1:
        raise ValueError("Expected odd positive df and a partial correlation")
    z = 1 - r * r
    terms = [2 * math.acos(abs(r)) / math.pi]
    term = 2 * abs(r) * math.sqrt(z) / math.pi
    for k in range(1, df, 2):
        terms.append(-term)
        term *= z * (k + 1) / (k + 2)
    return max(0.0, math.fsum(terms))


def tests(d):
    a, v, r = d["ay"], d["vy"], d["av"]

    def p(x, y):
        return partial_p((x - r * y) / root((1 - r * r) * (1 - y * y)), d["n"] - 3)

    return {"p_age": p(a, v), "p_volume": p(v, a)}


def dominance(pair):
    """Strict diagonal dominance is sufficient for positive definiteness."""
    d, e = pair
    rows = [(d["av"], d["ay"], e["ay"]), (d["av"], d["vy"], e["vy"])]
    rows.extend((x["ay"], x["vy"], x["max_avg"]) for x in pair)
    return max(sum(max(abs(span(r).lo), abs(span(r).hi)) for r in row) for row in rows)


def check_javid(key, changes=None):
    d = read(JAVID, key, changes=changes)
    box = read(JAVID, key, True, changes)
    return {
        "bias_print": mean_error(d, printed(d)),
        "bias_rounding": mean_error(box, printed(box)),
        "volume": fit(d, False),
        "volume_rounding": fit(box, False),
        "both": fit(d, True),
        "both_rounding": fit(box, True),
        "tests": tests(d),
        "test_rounding": tests(box),
    }


def witness():
    """Post hoc example for coefficient compatibility and reversed age p order."""
    adjustments = {
        "max": {"ay": "-0.09797", "vy": "0.17210"},
        "avg": {"ay": "-0.10061", "vy": "0.17412"},
    }
    result = {}
    for key, other in (("max", "avg"), ("avg", "max")):
        d = read(JAVID, key, changes=adjustments[key])
        box = read(JAVID, key, True)
        b, p = fit(d, True), tests(d)
        if (
            not all(box[k].contains(d[k]) for k in adjustments[key])
            or not all(box[k].contains(b[k]) for k in ("i", "bv"))
            or not read(JAVID, other, True)["p_age"].contains(p["p_age"])
        ):
            raise ValueError("Witness no longer meets constraints")
        result[key] = {"correlations": adjustments[key], "both": b, "tests": p}
    return result


def check_thakur(key):
    d = read(THAKUR, key)
    box = read(THAKUR, key, True)
    # Additional diagnostic. Solve only the mean identity for one coefficient.
    # This is a necessary condition, not a replacement for the printed rule.
    needed = (box["y"] - box["i"] - box["ba"] * box["a"]) / box["v"]
    return {
        "bias_print": mean_error(d, printed(d)),
        "bias_rounding": mean_error(box, printed(box)),
        "volume_slope_required_by_mean": needed,
        "volume": fit(d, False),
    }


def common_av(rounded=False):
    """Both 3x3 determinants must be non-negative for the same correlation."""
    lo, hi = -1.0, 1.0
    for key in OUTCOMES:
        d = read(THAKUR, key, rounded)
        a, v = d["ay"], d["vy"]
        mid = a * v
        radius = root((1 - a * a) * (1 - v * v))
        lo = max(lo, span(mid - radius).lo)
        hi = min(hi, span(mid + radius).hi)
    return Span(lo, hi)


def score(d, b, av):
    """RMSE from *sample* SDs. Keep the error mean separate from the variance."""
    a, v, y = b["ba"] * d["sa"], b["bv"] * d["sv"], d["sy"]
    var = y * y + a * a + v * v + 2 * a * v * av - 2 * y * (a * d["ay"] + v * d["vy"])
    bias = mean_error(d, b)
    return {"bias": bias, "rmse": root(bias * bias + var * (d["n"] - 1) / d["n"])}


def score_rules(key, changes=None):
    d, e = read(JAVID, key, changes=changes), read(THAKUR, key)
    u, w = read(JAVID, key, True, changes), read(THAKUR, key, True)

    def rules(x):
        return {
            "constant": {"i": x["y"], "ba": 0.0, "bv": 0.0},
            "print": printed(x),
            "volume": fit(x, False),
            "both": fit(x, True),
        }

    results = {}
    for name, b in rules(d).items():
        # Main rules are fixed. Sensitivity also allows rounding of each
        # development statistic or printed coefficient that defines a rule.
        results[name] = {
            "rule": b,
            "development": score(d, b, d["av"]),
            "transfer": score(e, b, common_av() if name == "both" else 0.0),
            "transfer_rounding": score(w, rules(u)[name], common_av(True)),
        }
    return results


def abstract(key):
    changes = {k: v for k, v in ABSTRACT.items() if isinstance(v, str)}
    changes.update(ABSTRACT[key])
    return {"fits": check_javid(key, changes), "scores": score_rules(key, changes)}


def report():
    max_row = dominance([read(JAVID, k, True) for k in OUTCOMES])
    if max_row >= 1:
        raise ValueError("Need a different matrix check")
    return {
        "units": "years, mL, mL/s",
        "javid": {k: check_javid(k) for k in OUTCOMES},
        "off_diagonal_sum_bound": max_row,
        "discussion_sensitivity": check_javid("max", DISCUSSION),
        "abstract_sensitivity": {k: abstract(k) for k in OUTCOMES},
        "witness": witness(),
        "thakur": {k: check_thakur(k) for k in OUTCOMES},
        "age_volume_bound": common_av(),
        "age_volume_rounding": common_av(True),
        "scores": {k: score_rules(k) for k in OUTCOMES},
    }


def snapshot(x):
    # Print interval endpoints outwards, point estimates to nearest.
    if isinstance(x, Span):
        return [math.floor(x.lo * 1e9) / 1e9, math.ceil(x.hi * 1e9) / 1e9]
    if isinstance(x, dict):
        return {k: snapshot(v) for k, v in x.items()}
    return round(x, 9) if isinstance(x, float) else x


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = json.dumps(snapshot(report()), indent=2, allow_nan=False) + "\n"
    if args.check:
        if text != OUT.read_text(encoding="utf-8"):
            raise SystemExit("Regenerate flow_results.json")
    else:
        OUT.write_text(text, encoding="utf-8")
    for k, row in report()["scores"].items():
        for name, r in row.items():
            print(k, name, snapshot(r["transfer"]))


if __name__ == "__main__":
    main()
