"""Post-score diagnosis of threshold errors. No fitted model is deployed.

Inputs are published aggregates and frozen predictions. All patient-level
weights refer to synthetic draws. Relative entropy uses natural logarithms.
"""

from __future__ import annotations

import argparse
import json
from math import ceil, floor, log
from pathlib import Path

import numpy as np

from human_worldmodel.trials import margins
from human_worldmodel.trials.transfer import MODELS

from . import cohort_transfer as sim
from . import cohort_transfer_outcomes as obs
from . import cohort_transfer_people as people
from . import cohort_transfer_score as score
from . import cohort_transfer_source as src
from .cohort_korea import same
from .exposure_train import simplify

FILE = Path(__file__).with_suffix(".json")


def counts(n, percent, places):
    """All feasible integer numerators, inclusive of rounding boundaries."""
    if (
        type(n) is not int
        or n <= 0
        or type(places) is not int
        or not 0 <= places <= 8
        or not 0 <= percent <= 100
    ):
        raise ValueError("Invalid displayed rate")
    unit = 0.5 * 10**-places
    lo = max(0, ceil(n * (percent - unit) / 100 - 1e-10))
    hi = min(n, floor(n * (percent + unit) / 100 + 1e-10))
    return list(range(lo, hi + 1))


def recount(b, d, forecast):
    """Only conditional reconstructions. Leave the reported percentages intact."""
    n = d["fas"]
    possible = [
        (a, z)
        for a in counts(n, d["baseline"], 1)
        for z in counts(n, d["six"], 1)
        if z - a == d["gain"] - d["loss"]
    ]
    ((start, end),) = possible
    observed = d["observed"]
    nmiss = n - observed["n"]
    fixed = observed["yes"]

    def tipping(rate):
        needed = n * rate - fixed
        return {
            "expected": needed,
            "first_integer_above": max(0, floor(needed) + 1)
            if needed < nmiss
            else None,
            "in_missing_range": 0 <= needed <= nmiss,
            "percent_missing": 100 * needed / nmiss,
        }

    # Intersect two other partitions with the reconstructed overall count.
    def infer(num, pcts, places):
        out = []
        for size, p, k in zip(num, pcts, places, strict=True):
            (a,) = counts(size, p, k)
            out.append(a)
        if sum(out) != end:
            raise ValueError("Six-month count reconciliation failed")
        return out

    regimen = infer(d["regimen_n"], d["six_month_regimen"], [2, 2])
    bmi = infer(
        [*b["bmi"], n - sum(b["bmi"])],
        [*d["groups"]["bmi"].values(), 29.4],
        [2, 2, 2, 1],
    )
    low, high = (d["groups"]["baseline"][k] for k in ("lower", "higher"))
    totals = [
        (j, num, n - j, end - num)
        for j in range(1, n)
        for num in counts(j, low, 2)
        if end - num in counts(n - j, high, 2)
    ]
    # A single population with Q3=9.90 can't have >76% below 8.50
    # by conventional sample quantiles. Even allow two ranks of slack.
    minimum = (d["six"] - 0.05 - high - 0.005) / (low - high)
    q3 = b["quartiles"]["a1c"][2]
    maximum = (ceil(0.75 * n) + 2) / n if q3 - 0.005 > 8.5 else 1.0
    grid = {k: tipping(p) for k, p in forecast.items()}
    comparison = {
        a + "__" + b: tipping(0.5 * (forecast[a] + forecast[b])) for a, b in sim.PAIRS
    }
    return {
        "baseline_inferred": start,
        "month6_inferred": end,
        "month6_percent": 100 * end / n,
        "month3_feasible": counts(d["three"]["n"], d["three"]["printed"], 2),
        "regimen_successes": regimen,
        "bmi_successes_including_missing": bmi,
        "baseline_split_possible": totals,
        "minimum_lower_percent": 100 * minimum,
        "maximum_lower_percent_from_q3": 100 * maximum,
        "incompatible_common_denominator": minimum > maximum,
        "missing": nmiss,
        "carried_forward_inferred": end - fixed,
        "carried_percent_inferred": 100 * (end - fixed) / nmiss,
        "observed_only": 100 * fixed / observed["n"],
        "all_failure": 100 * fixed / n,
        "all_success": 100 * (fixed + nmiss) / n,
        "target_tipping": grid,
        "ranking_tipping": comparison,
    }


def tilt(balance, values):
    """Minimum D(p||w) for one extra expectation to be zero.

    Provide a dual check in addition to the optimizing weights. For a
    feasible distribution p and any multiplier theta,
    D(p||w) >= -log E_w exp(A theta) when p A=0. At an interior optimum
    the log density ratio is affine in the constraints.
    """
    w = balance.weights
    x = np.column_stack((balance.basis, values))
    prob = margins.fit(x, prior=w).weights
    lr = np.log(prob / w)
    # Project the log ratio, excluding the intercept for the dual.
    beta = np.linalg.lstsq(np.column_stack((np.ones(len(w)), x)), lr, rcond=None)[0][1:]
    z = np.log(w) + x @ beta
    dual = -float(z.max() + log(np.exp(z - z.max()).sum()))
    kl = float(prob @ lr)
    gap = float(kl - dual)
    if abs(gap) > 5e-8 or np.max(np.abs(prob @ x)) > 1e-8:
        raise ValueError("Check entropy certificate")
    return {
        "kl": kl,
        "dual": dual,
        "effective": 1 / float(prob @ prob),
        "max_weight": float(prob.max()),
    }, prob


def closer_tie(bal, u, v, y):
    """The closest equal-loss surface is a midpoint or a rate equality."""
    gap = u - v
    mid = (u + v) / 2 - y
    a, wa = tilt(bal, mid)
    if gap.min() < 0 < gap.max():
        b, wb = tilt(bal, gap)
        b["midpoint"] = float(wb @ ((u + v) / 2))
        b["rates"] = [float(wb @ r) for r in (u, v)]
    else:
        # Same sign everywhere implies a tie requires mass only at zeros.
        mass = float(bal.weights @ (gap == 0.0))
        if not 0 < mass < 1 or -log(mass) <= a["kl"]:
            raise ValueError("No bound on rate equality")
        b = {"lower_bound": -log(mass), "zero_mass": mass}
    a["rates"] = [float(wa @ r) for r in (u, v)]
    first = "rate_gap" if b.get("kl", np.inf) < a["kl"] else "midpoint"
    nearest = b if first == "rate_gap" else a
    return {"rate_gap": b, "midpoint": a, "nearest": first, "kl": nearest["kl"]}


def decomposition(pred, w, cut, target):
    """Locate the probability mass gained or lost when changing spread."""
    r = pred.rates(cut)
    delta = r["wide"] - r["adjusted"]
    inside = pred.support
    branch_centers = [pred.baseline + c.adjusted for c in pred.parts]
    lower = sum(
        c.share * (w @ ((mu < cut) & inside))
        for mu, c in zip(branch_centers, pred.parts, strict=True)
    )
    fallback = float(w @ (r["simulated"] * (~inside)))
    if not np.allclose(delta[~inside], 0, rtol=0, atol=1e-12):
        raise ValueError("Check unadjusted fallback")
    return {
        "min_supported_center": min(np.min(mu[inside]) for mu in branch_centers),
        "supported_below_percent": 100 * lower,
        "supported_at_or_above_percent": 100 * (w @ inside - lower),
        "lower_rate_percent": 100 * (w @ (delta < -1e-12)),
        "higher_rate_percent": 100 * (w @ (delta > 1e-12)),
        "upward_pp": 100 * (w @ np.maximum(delta, 0.0)),
        "downward_pp": 100 * (w @ np.minimum(delta, 0.0)),
        "supported_pp": {k: 100 * (w @ (inside * v)) for k, v in r.items()},
        "fallback_pp": 100 * fallback,
        "floor_minus_target_pp": 100 * (fallback - target),
        "needed_inside_percent": 100 * (target - fallback) / (w @ inside),
    }


def shifts(pred, w, cut, goal, change, *, median):
    """An oracle translation to match one summary. Never a forecast."""
    result = {}
    for name in MODELS[:3]:
        shift = cut - pred.quantile(name, w, goal, change=False)
        center = pred.quantile(name, w, 0.5) if median else w @ pred.summary()[name]
        other = change - center
        y = 100 * (w @ pred.rates(cut - other)[name])
        result[name] = {
            "fit_rate_shift": shift,
            "change_after": center + shift,
            "change_error": center + shift - change,
            "fit_change_shift": other,
            "rate_after": y,
            "rate_error": y - 100 * goal,
        }
    return result


def study(key, source, reports, locked):
    b = source["arms"][key]
    d = reports[key]
    q, bal, _ = people.population(key, b)
    w = bal.weights
    pred = sim.predictions(key, q, source)
    cut = sim.PRIMARY[key]
    r = pred.rates(cut)
    arm = locked["arms"][key]
    main = arm["main"]["all"]["rates"][str(cut)]
    if any(abs(w @ v - main[k]) > 1e-8 for k, v in r.items()):
        raise ValueError("Profiles changed")
    combo = key == "fdc"
    y = d["six"] / 100 if combo else d["treatment_policy"]["target"] / 100
    change = d["change_pp"]["6"] if combo else d["treatment_policy"]["change"]
    target, wt = tilt(bal, r["wide"] - y)
    target.update(
        {
            "percent": 100 * (wt @ r["wide"]),
            "support_orig_percent": 100 * (w @ pred.support),
            "support_tilted_percent": 100 * (wt @ pred.support),
            "fpg_gap_by_sex_before": sex_gap(q, w),
            "fpg_gap_by_sex_after": sex_gap(q, wt),
        }
    )
    result = {
        "decomposition": decomposition(pred, w, cut, y),
        "translation": shifts(pred, w, cut, y, change, median=combo),
        "nearest_ties": {
            a + "__" + b: closer_tie(bal, r[a], r[b], y) for a, b in sim.PAIRS
        },
        "wide_hits_endpoint": target,
    }
    if combo:
        result["counts"] = recount(b, d, main)
        fitted = {}
        for k, labels in d["groups"].items():
            for tag, v in labels.items():
                mask = people.cells(q)[k][tag]
                fit, p = tilt(bal, (r["wide"] - v / 100) * mask)
                fitted[tag] = {
                    **fit,
                    "prevalence_before": 100 * (w @ mask),
                    "prevalence_after": 100 * (p @ mask),
                    "overall_after": 100 * (p @ r["wide"]),
                    "rate_after": 100 * (p @ (mask * r["wide"])) / (p @ mask),
                }
        result["one_cell_at_a_time"] = fitted
    else:
        high = arm["sensitivity"]["higher"]["all"]["rates"][str(cut)]
        result["dose_mix"] = {
            flag: {k: 100 * main[k] + d[flag] * (high[k] - main[k]) for k in MODELS}
            for flag in ("initial25", "final25")
        }
    return result


def sex_gap(q, w):
    def fpg(mask):
        return float(w @ (q["fpg"] * mask) / (w @ mask))

    return fpg(q["female"]) - fpg(~q["female"])


def build():
    score.read()
    source = src.read()
    reported = obs.read()
    locked = sim.read()
    out = {k: study(k, source, reported, locked) for k in sim.PRIMARY}
    return simplify(out)


def read():
    return json.loads(FILE.read_bytes())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--write", action="store_true")
    args = cli.parse_args()
    result = build()
    if args.write:
        with FILE.open("x") as fh:
            json.dump(result, fh, allow_nan=False, indent=2)
            fh.write("\n")
    if not same(result, read()):
        raise ValueError("Review diagnostic results")
    for k, v in result.items():
        print(k, v["decomposition"])
        print(k, {p: t["kl"] for p, t in v["nearest_ties"].items()})
        print(k, v["translation"]["wide"])
