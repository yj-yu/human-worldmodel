"""Apply EXPOSURE_COHORT_TRANSFER_PLAN.md to frozen predictions and aggregates.

In this module all target rates are displayed percentages, errors in pp.
Input rates in the lock are fractions. Negative paired loss favors first.
"""

from __future__ import annotations

import argparse
import json
from hashlib import sha256
from pathlib import Path

from human_worldmodel.trials.response import MM
from human_worldmodel.trials.transfer import MODELS

from . import cohort_transfer as sim
from . import cohort_transfer_outcomes as source
from .cohort_pioneer_score import gap_bounds
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")
PIN = "89f0bfbbe2d54c34aa86caa7e459e3c907a8c65fc0b6cc54b85dd55de810b120"
DATA = "df8246147e1b4efae06ce3f3ab468d4abfff460d4ecee19322134f54dec7887b"
CENTERS = ("simulated", "adjusted", "ensemble")


def percent(r):
    return {k: 100 * x for k, x in r.items()}


def compare(pred, y):
    return {
        "reported": y,
        "forecast": pred,
        "error": {k: x - y for k, x in pred.items()},
        "absolute": {k: abs(x - y) for k, x in pred.items()},
    }


def rates(group, cut):
    return percent(group["rates"][str(cut)])


def sign(l, h):
    return 1 if l > 1e-7 else -1 if h < -1e-7 else 0


def robustness(bounds, target, width):
    """Compare two linear scores at common weights.

    Use outer dual endpoints to prove fixed signs and attained inner
    endpoints to witness a reversal. Never combine incompatible populations.
    """

    def factor(k, y, half):
        p = bounds[k]
        lo = 100 * p["dual_lo"] - y - half
        hi = 100 * p["dual_hi"] - y + half
        # Are both signs attainable for EACH permitted y?
        crosses = 100 * p["lo"] - y + half < -1e-7 and 100 * p["hi"] - y - half > 1e-7
        return {"lower": lo, "upper": hi, "fixed": sign(lo, hi), "crosses": crosses}

    a = factor("difference", 0, 0)
    b = factor("midpoint", target, width)
    product = a["fixed"] * b["fixed"]
    outcome = "unresolved"
    if product:
        outcome = "first" if product < 0 else "second"
    elif (a["fixed"] and b["crosses"]) or (b["fixed"] and a["crosses"]):
        outcome = "reversible"
    return {"rate_gap": a, "midpoint_minus_target": b, "lower_loss": outcome}


def primary(key, arm, observed):
    cut = sim.PRIMARY[key]
    pred = rates(arm["main"]["all"], cut)
    report = compare(pred, observed)
    half = 0.05
    pairs = {}
    for first, second in sim.PAIRS:
        label = first + "__" + second
        u, v = pred[first], pred[second]
        pairs[label] = {
            "difference": abs(u - observed) - abs(v - observed),
            "rounding": gap_bounds(v, u, observed - half, observed + half),
            "common_weights": robustness(
                arm["sensitivity_to_weights"][label], observed, half
            ),
        }
    raw = arm["diagnostics"]
    start = raw["baseline_below"]
    bench = {"unchanged": 100 * start, "noise_only": 100 * raw["unchanged_with_noise"]}
    alternatives = {
        k: compare(rates(v["all"], cut), observed)
        for k, v in arm["sensitivity"].items()
    }
    alternatives.update(
        {k: compare(percent(v), observed) for k, v in raw["rounding"].items()}
    )
    return {
        **report,
        "cut": cut,
        "pairs": pairs,
        "benchmarks": compare(bench, observed),
        "outside_pct": 100 * raw["outside_share"],
        "outside_pp": 100 * raw["outside_contribution"],
        "baseline_tie_pct": 100 * raw["baseline_at"],
        "in_range_rates": percent(raw["in_range"]),
        "sensitivity": alternatives,
    }


def projections(rows, group):
    return {k: group[k] for k in rows}


def fdc(arm, data):
    rows = arm["main"]["cells"]
    months = {}
    for m, q in (("3", arm["week13"]["quartiles"]), ("6", arm["quartiles"])):
        glucose = data["fpg_change_mmol"][m]
        months[m] = {
            "change_pp": compare(
                {k: q[k][1] for k in MODELS[:3]}, data["change_pp"][m]
            ),
            "paired_fpg_n": glucose["n"],
            "fpg_change_mg_dl": [
                compare({"simulated": v}, MM * y)
                for v, y in zip(q["fpg"], glucose["q"], strict=True)
            ],
        }
    main = rates(arm["main"]["all"], 7.0)
    groups = {}
    gaps = {}
    for part, reported in data["groups"].items():
        section = {}
        for tag, rate in reported.items():
            pred = rates(rows[part][tag], 7.0)
            section[tag] = {
                "methods": compare(pred, rate),
                "axis_complement": compare(pred, 100 - rate),
            }
        groups[part] = section
        a, b = next(iter(reported)), next(reversed(reported))
        gap = {
            k: section[a]["methods"]["forecast"][k]
            - section[b]["methods"]["forecast"][k]
            for k in MODELS
        }
        gaps[part] = {
            "first": a,
            "second": b,
            "methods": compare(gap, reported[a] - reported[b]),
            "axis_complement": compare(gap, reported[b] - reported[a]),
        }
    return {
        "three": compare(rates(arm["week13"]["all"], 7.0), data["three"]["printed"]),
        "other_sets": {
            k: compare(main, data[k]["printed"]) for k in ("observed", "protocol")
        },
        "fractions_from_counts": {
            k: compare(main, 100 * data[k]["yes"] / data[k]["n"])
            for k in ("observed", "protocol")
        },
        "baseline": compare(
            {"generated": arm["diagnostics"]["baseline_below"] * 100}, data["baseline"]
        ),
        "months": months,
        "groups": groups,
        "gaps": gaps,
    }


def italy(arm, data):
    g = arm["main"]["all"]
    return {
        "product": compare(rates(g, 6.5), data["trial_product"]["target"]),
        "mean": {
            key: compare(projections(CENTERS, g["measures"]), data[key]["change"])
            for key in ("treatment_policy", "trial_product")
        },
    }


def early(arm, data):
    g = arm["main"]["all"]
    m = g["measures"]
    return {
        "rates": {t: compare(rates(g, t), data[t]["printed"]) for t in ("7.0", "6.5")},
        "counts": {
            t: compare(rates(g, t), 100 * data[t]["yes"] / data[t]["n"])
            for t in ("7.0", "6.5")
        },
        "means": {
            k: compare(projections(CENTERS, m), data[k][0])
            for k in (
                "article_change_se",
                "itt_change_se",
                "complete_change_se",
                "unadjusted_change_sd",
            )
        },
        "fpg_mg_dl": compare({"simulated": m["fpg"]}, data["itt_fpg_mmol_se"][0] * MM),
    }


def japan(d, data):
    out = {}
    for metric, names in (("a1c", CENTERS), ("fpg", ("fpg",))):
        rows = data[metric + "_se"]
        y = rows[1][0] - rows[0][0]

        def arm(key, names=names):
            return projections(names, d["arms"][key]["main"]["all"]["measures"])

        raw = {k: arm("jp25")[k] - arm("jp10")[k] for k in names}
        joint = projections(names, d["standardized"]["difference"])
        out[metric] = {
            "standardized": compare(joint, y),
            "arm_specific": compare(raw, y),
            "equal_amount_response_error": abs(y),
            "arms": {
                k: compare(arm(k), r[0])
                for k, r in zip(("jp10", "jp25"), rows, strict=True)
            },
        }
    return out


def score(d, data):
    targets = {
        "fdc": data["fdc"]["six"],
        "italy": data["italy"]["treatment_policy"]["target"],
    }
    arms = d["arms"]
    a = {k: primary(k, arms[k], y) for k, y in targets.items()}
    mean = {k: sum(v["absolute"][k] for v in a.values()) / len(a) for k in MODELS}
    return simplify(
        {
            "lock": PIN,
            "data": DATA,
            "primary": a,
            "mean_absolute_pp": mean,
            "secondary": {
                "fdc": fdc(arms["fdc"], data["fdc"]),
                "italy": italy(arms["italy"], data["italy"]),
                "early": early(arms["early"], data["early"]),
                "japan": japan(d, data["japan"]),
            },
        }
    )


def build():
    for path, pin in ((sim.FILE, PIN), (source.FILE, DATA)):
        if sha256(path.read_bytes()).hexdigest() != pin:
            raise ValueError("Check file against fixed analysis")
    return score(sim.read(), source.read())


def read():
    d = json.loads(FILE.read_bytes())
    if d != build():
        raise ValueError("Recheck scoring")
    return d


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    if args.write:
        with FILE.open("x") as fh:
            json.dump(build(), fh, allow_nan=False, indent=2)
            fh.write("\n")
    d = read()
    for k, v in d["primary"].items():
        print(k, v["error"])
        for label, r in v["pairs"].items():
            print(label, r["difference"], r["common_weights"]["lower_loss"])
    print("Mean absolute error in pp", d["mean_absolute_pp"])
